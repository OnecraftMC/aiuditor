import { CATEGORY_LABELS } from "./humanizer-patterns";
import type {
  AuditFinding,
  AuditResponse,
  AuditorResult,
  CategoryId,
  CategoryScore,
  HeuristicMetrics,
} from "./types";

function clamp(v: number, min = 0, max = 100): number {
  return Math.max(min, Math.min(max, v));
}

function severityPoints(sev: AuditFinding["severity"]): number {
  if (sev === "kuat") return 26;
  if (sev === "sedang") return 16;
  return 9;
}

export function buildAuditResponse(
  detectedLanguage: "id" | "en",
  heuristics: HeuristicMetrics,
  auditors: AuditorResult[]
): AuditResponse {
  const activeAuditors = auditors.filter(
    (a) => a.status === "ok" && typeof a.aiScoreEstimate === "number"
  );

  // Merge & deduplicate findings by normalized quote
  const seenQuotes = new Set<string>();
  const mergedFindings: AuditFinding[] = [];
  for (const auditor of auditors) {
    for (const f of auditor.findings) {
      const key = f.quote.toLowerCase().replace(/\s+/g, " ").trim();
      if (key && !seenQuotes.has(key)) {
        seenQuotes.add(key);
        mergedFindings.push(f);
      }
    }
  }

  // Hybrid category scores combining heuristic baseline + auditor findings
  const categoryScores: CategoryScore[] = (["A", "B", "C", "D", "E", "F"] as CategoryId[]).map(
    (cat) => {
      const hCat = heuristics.categoryScores.find((c) => c.category === cat);
      const aFindings = mergedFindings.filter((f) => f.category === cat);
      const aScore = aFindings.reduce((sum, f) => sum + severityPoints(f.severity), 0);
      const blended =
        activeAuditors.length > 0
          ? clamp(Math.round((hCat?.score ?? 0) * 0.4 + Math.min(100, aScore) * 0.6))
          : Math.round(hCat?.score ?? 0);
      return {
        category: cat,
        label: CATEGORY_LABELS[cat],
        score: blended,
        hitCount: (hCat?.hitCount ?? 0) + aFindings.length,
      };
    }
  );

  const auditorConsensusScore =
    activeAuditors.length > 0
      ? Math.round(
          activeAuditors.reduce((sum, a) => sum + (a.aiScoreEstimate ?? 0), 0) /
            activeAuditors.length
        )
      : null;

  const heuristicWeight = activeAuditors.length > 0 ? 0.4 : 1;
  const auditorWeight = activeAuditors.length > 0 ? 0.6 : 0;

  const finalAiPercentage = Math.round(
    clamp(
      heuristics.heuristicScore * heuristicWeight +
        (auditorConsensusScore ?? 0) * auditorWeight
    )
  );

  let riskLevel: AuditResponse["riskLevel"] = "Rendah";
  let riskSummary = "Gaya tulisan cenderung alami dengan sangat sedikit pola mekanis AI.";
  if (finalAiPercentage >= 65) {
    riskLevel = "Tinggi";
    riskSummary =
      "Banyak pola struktural, transisi, atau diksi khas AI terdeteksi. Disarankan revisi menyeluruh.";
  } else if (finalAiPercentage >= 35) {
    riskLevel = "Sedang";
    riskSummary =
      "Terdapat campuran kalimat alami dan beberapa pola klise/seragam yang patut dirapikan.";
  }

  // Prefer Voice Coach (Auditor 3) rewrite, fallback to first available non-empty rewrite
  const voiceRewrite = auditors.find((a) => a.auditorId === 3 && a.rewrite)?.rewrite;
  const fallbackRewrite = auditors.find((a) => a.rewrite)?.rewrite ?? "";

  return {
    finalAiPercentage,
    riskLevel,
    riskSummary,
    scoringBreakdown: {
      heuristicScore: heuristics.heuristicScore,
      auditorConsensusScore,
      heuristicWeight,
      auditorWeight,
      activeAuditorCount: activeAuditors.length,
    },
    detectedLanguage,
    heuristics,
    categoryScores,
    auditors,
    mergedFindings,
    combinedRewrite: voiceRewrite || fallbackRewrite,
    auditedAt: new Date().toISOString(),
  };
}
