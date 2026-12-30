import { CATEGORY_LABELS } from "./humanizer-patterns";
import type {
  AuditFinding,
  AuditResponse,
  AuditorResult,
  CategoryId,
  CategoryScore,
  Classification,
  ConfidenceLevel,
  HeuristicMetrics,
  ObfuscationReport,
  RegisterMode,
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
  registerUsed: RegisterMode,
  obfuscation: ObfuscationReport,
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
          ? clamp(Math.round((hCat?.score ?? 0) * 0.35 + Math.min(100, aScore) * 0.65))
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

  // Adaptive weights: when auditors are active, shift weight based on text length
  // (short texts rely slightly more on contextual LLM auditors than surface metrics)
  let heuristicWeight = 1;
  let auditorWeight = 0;
  if (activeAuditors.length > 0) {
    if (heuristics.wordCount < 100) {
      heuristicWeight = 0.25;
      auditorWeight = 0.75;
    } else if (heuristics.wordCount < 300) {
      heuristicWeight = 0.3;
      auditorWeight = 0.7;
    } else {
      heuristicWeight = 0.35;
      auditorWeight = 0.65;
    }
  }

  // Register-aware false-positive calibration (grounded in RAID Table 8)
  let registerAdjustment = 0;
  if (registerUsed === "Akademik") registerAdjustment = -4;
  else if (registerUsed === "Profesional") registerAdjustment = -2;

  const baseScore =
    heuristics.heuristicScore * heuristicWeight +
    (auditorConsensusScore ?? 0) * auditorWeight;

  const finalAiPercentage = Math.round(clamp(baseScore + registerAdjustment));

  // Turnitin-style low-confidence masking for 1-19%
  const maskedLowScore = finalAiPercentage >= 1 && finalAiPercentage <= 19;
  const displayScore = maskedLowScore ? "*%" : `${finalAiPercentage}%`;

  // 3-class classification (Human / Mixed / AI), aware of sliding-window variance
  const segments = heuristics.segments;
  const segScores = segments.map((s) => s.score);
  const segSpread =
    segScores.length >= 2 ? Math.max(...segScores) - Math.min(...segScores) : 0;

  let classification: Classification = "Human";
  if (finalAiPercentage >= 65) {
    classification = "AI";
  } else if (finalAiPercentage >= 32 || (segSpread >= 35 && Math.max(...segScores) >= 55)) {
    classification = "Mixed";
  }

  // Confidence level based on sample length & active auditor count
  let confidenceLevel: ConfidenceLevel = "Sedang";
  if (heuristics.wordCount < 50 || (heuristics.wordCount < 120 && activeAuditors.length === 0)) {
    confidenceLevel = "Rendah";
  } else if (heuristics.wordCount >= 300 && activeAuditors.length >= 2) {
    confidenceLevel = "Tinggi";
  } else if (heuristics.wordCount >= 200 && activeAuditors.length >= 1) {
    confidenceLevel = "Sedang";
  } else if (activeAuditors.length === 0) {
    confidenceLevel = heuristics.wordCount >= 250 ? "Sedang" : "Rendah";
  }

  let riskLevel: AuditResponse["riskLevel"] = "Rendah";
  let riskSummary = "Gaya tulisan cenderung alami dengan sangat sedikit pola mekanis AI.";
  if (classification === "AI") {
    riskLevel = "Tinggi";
    riskSummary =
      "Banyak pola struktural, diksi berprobabilitas tinggi, atau transisi khas AI terdeteksi. Disarankan revisi menyeluruh dan verifikasi fakta.";
  } else if (classification === "Mixed") {
    riskLevel = "Sedang";
    riskSummary =
      segSpread >= 35
        ? "Terdeteksi perbedaan pola yang tajam antar segmen — indikasi tulisan campuran manusia dan bantuan AI."
        : "Terdapat campuran kalimat alami dan beberapa pola klise/seragam yang patut dirapikan.";
  } else if (maskedLowScore) {
    riskSummary =
      "Indikasi berada di rentang rendah (1–19%, disamarkan sebagai *%). Seperti kalibrasi Turnitin, skor serendah ini rawan false positive sehingga tidak disarankan dijadikan dasar kesimpulan.";
  }

  // Structured warnings for transparency & false-positive protection
  const warnings: string[] = [];
  if (heuristics.wordCount < 50) {
    warnings.push(
      `Teks sangat pendek (${heuristics.wordCount} kata). Riset menunjukkan akurasi detektor maupun watermark merosot tajam di bawah 50 kata.`
    );
  } else if (heuristics.wordCount < 300) {
    warnings.push(
      `Panjang teks di bawah ambang ideal 300 kata (${heuristics.wordCount} kata). Perlakukan hasil sebagai indikasi awal.`
    );
  }
  if (registerUsed === "Akademik" || registerUsed === "Profesional") {
    warnings.push(
      `Mode register ${registerUsed} menerapkan koreksi konservatif (${registerAdjustment} poin) karena gaya formal/teknis baku dan penulis non-native (ESL) rentan memicu false positive.`
    );
  }
  if (obfuscation.hasObfuscation) {
    warnings.push(obfuscation.summary);
  }
  const humanizerFlagged = activeAuditors.filter((a) => a.humanizerSuspected);
  if (humanizerFlagged.length > 0) {
    warnings.push(
      `${humanizerFlagged.length} auditor mendeteksi gejala artefak parafraser/humanizer otomatis (mis. substitusi sinonim canggung atau pergeseran register mendadak).`
    );
  }
  if (activeAuditors.length === 0) {
    warnings.push(
      "Berjalan dalam mode stilometri lokal (tanpa LLM auditor). Hasil hanya mencerminkan fitur statistik & pola leksikal."
    );
  }

  // Prefer Voice Coach (Auditor 3) rewrite, fallback to first available non-empty rewrite
  const voiceRewrite = auditors.find((a) => a.auditorId === 3 && a.rewrite)?.rewrite;
  const fallbackRewrite = auditors.find((a) => a.rewrite)?.rewrite ?? "";

  return {
    finalAiPercentage,
    displayScore,
    maskedLowScore,
    classification,
    confidenceLevel,
    riskLevel,
    riskSummary,
    registerUsed,
    warnings,
    obfuscation,
    segments,
    scoringBreakdown: {
      heuristicScore: heuristics.heuristicScore,
      auditorConsensusScore,
      heuristicWeight,
      auditorWeight,
      registerAdjustment,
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
