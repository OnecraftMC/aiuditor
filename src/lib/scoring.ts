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
  RewriteVerification,
  SensitivityMode,
} from "./types";

function clamp(v: number, min = 0, max = 100): number {
  return Math.max(min, Math.min(max, v));
}

function severityPoints(sev: AuditFinding["severity"]): number {
  if (sev === "kuat") return 26;
  if (sev === "sedang") return 16;
  return 9;
}

export function computeHybridScore(
  heuristics: HeuristicMetrics,
  auditors: AuditorResult[],
  registerUsed: RegisterMode,
  sensitivity: SensitivityMode,
  excludeAuditorId?: 1 | 2 | 3
): {
  finalAiPercentage: number;
  auditorConsensusScore: number | null;
  heuristicWeight: number;
  auditorWeight: number;
  registerAdjustment: number;
  activeAuditorCount: number;
  classification: Classification;
  segSpread: number;
} {
  const isAggressive = sensitivity === "agresif";
  const activeAuditors = auditors.filter(
    (a) =>
      a.status === "ok" &&
      typeof a.aiScoreEstimate === "number" &&
      a.auditorId !== excludeAuditorId
  );

  const auditorConsensusScore =
    activeAuditors.length > 0
      ? Math.round(
          activeAuditors.reduce((sum, a) => sum + (a.aiScoreEstimate ?? 0), 0) /
            activeAuditors.length
        )
      : null;

  let heuristicWeight = 1;
  let auditorWeight = 0;
  if (activeAuditors.length > 0) {
    if (isAggressive) {
      if (heuristics.wordCount < 150) {
        heuristicWeight = 0.35;
        auditorWeight = 0.65;
      } else if (heuristics.wordCount < 300) {
        heuristicWeight = 0.4;
        auditorWeight = 0.6;
      } else {
        heuristicWeight = 0.45;
        auditorWeight = 0.55;
      }
    } else {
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
  }

  let registerAdjustment = 0;
  if (!isAggressive) {
    if (registerUsed === "Akademik") registerAdjustment = -4;
    else if (registerUsed === "Profesional") registerAdjustment = -2;
  }

  const weightedScore =
    heuristics.heuristicScore * heuristicWeight +
    (auditorConsensusScore ?? 0) * auditorWeight;

  // In Agresif mode, never let a 0% heuristic dilute LLM consensus (nor let lenient LLM silence high heuristics)
  const baseScore =
    isAggressive && auditorConsensusScore !== null
      ? Math.max(
          weightedScore,
          auditorConsensusScore * 0.95,
          heuristics.heuristicScore * 0.9
        )
      : weightedScore;

  const finalAiPercentage = Math.round(clamp(baseScore + registerAdjustment));

  const segScores = heuristics.segments.map((s) => s.score);
  const segSpread =
    segScores.length >= 2 ? Math.max(...segScores) - Math.min(...segScores) : 0;
  const maxSeg = segScores.length > 0 ? Math.max(...segScores) : 0;

  let classification: Classification = "Human";
  if (isAggressive) {
    if (finalAiPercentage >= 50) {
      classification = "AI";
    } else if (finalAiPercentage >= 18 || (segSpread >= 25 && maxSeg >= 40)) {
      classification = "Mixed";
    }
  } else {
    if (finalAiPercentage >= 65) {
      classification = "AI";
    } else if (finalAiPercentage >= 32 || (segSpread >= 35 && maxSeg >= 55)) {
      classification = "Mixed";
    }
  }

  return {
    finalAiPercentage,
    auditorConsensusScore,
    heuristicWeight,
    auditorWeight,
    registerAdjustment,
    activeAuditorCount: activeAuditors.length,
    classification,
    segSpread,
  };
}

export function mergeFindings(auditors: AuditorResult[]): AuditFinding[] {
  const seenQuotes = new Set<string>();
  const merged: AuditFinding[] = [];
  for (const auditor of auditors) {
    for (const f of auditor.findings) {
      const key = f.quote.toLowerCase().replace(/\s+/g, " ").trim();
      if (key && !seenQuotes.has(key)) {
        seenQuotes.add(key);
        merged.push(f);
      }
    }
  }
  return merged;
}

export function buildAuditResponse(
  detectedLanguage: "id" | "en",
  registerUsed: RegisterMode,
  sensitivity: SensitivityMode,
  obfuscation: ObfuscationReport,
  heuristics: HeuristicMetrics,
  auditors: AuditorResult[],
  rewriteVerification?: RewriteVerification,
  overrideRewrite?: string
): AuditResponse {
  const isAggressive = sensitivity === "agresif";
  const activeAuditors = auditors.filter(
    (a) => a.status === "ok" && typeof a.aiScoreEstimate === "number"
  );

  const mergedFindings = mergeFindings(auditors);

  const categoryScores: CategoryScore[] = (["A", "B", "C", "D", "E", "F"] as CategoryId[]).map(
    (cat) => {
      const hCat = heuristics.categoryScores.find((c) => c.category === cat);
      const aFindings = mergedFindings.filter((f) => f.category === cat);
      const aScore = aFindings.reduce((sum, f) => sum + severityPoints(f.severity), 0);
      const blended =
        activeAuditors.length > 0
          ? clamp(
              Math.round(
                (hCat?.score ?? 0) * (isAggressive ? 0.45 : 0.35) +
                  Math.min(100, aScore) * (isAggressive ? 0.55 : 0.65)
              )
            )
          : Math.round(hCat?.score ?? 0);
      return {
        category: cat,
        label: CATEGORY_LABELS[cat],
        score: blended,
        hitCount: (hCat?.hitCount ?? 0) + aFindings.length,
      };
    }
  );

  const {
    finalAiPercentage,
    auditorConsensusScore,
    heuristicWeight,
    auditorWeight,
    registerAdjustment,
    activeAuditorCount,
    classification,
    segSpread,
  } = computeHybridScore(heuristics, auditors, registerUsed, sensitivity);

  // Turnitin-style low-confidence masking applies ONLY in Standar mode
  const maskedLowScore = !isAggressive && finalAiPercentage >= 1 && finalAiPercentage <= 19;
  const displayScore = maskedLowScore ? "*%" : `${finalAiPercentage}%`;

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
    riskSummary = isAggressive
      ? "Mode Agresif menandai kepadatan pola AI, keseragaman ritme, atau diksi berprobabilitas tinggi. Disarankan revisi menyeluruh."
      : "Banyak pola struktural, diksi berprobabilitas tinggi, atau transisi khas AI terdeteksi. Disarankan revisi menyeluruh dan verifikasi fakta.";
  } else if (classification === "Mixed") {
    riskLevel = "Sedang";
    riskSummary =
      segSpread >= (isAggressive ? 25 : 35)
        ? "Terdeteksi perbedaan pola yang tajam antar segmen — indikasi tulisan campuran manusia dan bantuan AI."
        : "Terdapat sinyal pola klise/seragam tipis hingga sedang yang patut dirapikan agar lolos detektor ketat.";
  } else if (maskedLowScore) {
    riskSummary =
      "Indikasi berada di rentang rendah (1–19%, disamarkan sebagai *%). Seperti kalibrasi Turnitin, skor serendah ini rawan false positive sehingga tidak disarankan dijadikan dasar kesimpulan.";
  }

  const warnings: string[] = [];
  if (isAggressive) {
    warnings.push(
      "Mode Agresif aktif: penyesuaian register (Akademik/Profesional) dan penyamaran *% dimatikan, dengan ambang Mixed >= 18% & AI >= 50%. Meniru detektor ketat, sehingga risiko false positive pada tulisan formal/non-native lebih tinggi (Liang et al., 2023)."
    );
  }
  if (heuristics.wordCount < 50) {
    warnings.push(
      `Teks sangat pendek (${heuristics.wordCount} kata). Riset menunjukkan akurasi detektor maupun watermark merosot tajam di bawah 50 kata.`
    );
  } else if (heuristics.wordCount < 300) {
    warnings.push(
      `Panjang teks di bawah ambang ideal 300 kata (${heuristics.wordCount} kata). Perlakukan hasil sebagai indikasi awal.`
    );
  }
  if (!isAggressive && (registerUsed === "Akademik" || registerUsed === "Profesional")) {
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

  const voiceRewrite = auditors.find((a) => a.auditorId === 3 && a.rewrite)?.rewrite;
  const fallbackRewrite = auditors.find((a) => a.rewrite)?.rewrite ?? "";
  const combinedRewrite = (overrideRewrite ?? voiceRewrite ?? fallbackRewrite).trim();

  return {
    finalAiPercentage,
    displayScore,
    maskedLowScore,
    sensitivity,
    classification,
    confidenceLevel,
    riskLevel,
    riskSummary,
    registerUsed,
    warnings,
    obfuscation,
    segments: heuristics.segments,
    scoringBreakdown: {
      heuristicScore: heuristics.heuristicScore,
      auditorConsensusScore,
      heuristicWeight,
      auditorWeight,
      registerAdjustment,
      activeAuditorCount,
    },
    detectedLanguage,
    heuristics,
    categoryScores,
    auditors,
    mergedFindings,
    combinedRewrite,
    rewriteVerification,
    auditedAt: new Date().toISOString(),
  };
}
