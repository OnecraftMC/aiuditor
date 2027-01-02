import { CATEGORY_LABELS } from "./humanizer-patterns";
import type {
  AiEditedFraction,
  AuditFinding,
  AuditResponse,
  AuditorResult,
  CategoryId,
  CategoryScore,
  Classification,
  ConfidenceLevel,
  DecisionClassifierMetrics,
  HeuristicMetrics,
  LogprobProbeMetrics,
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
  excludeAuditorId?: 1 | 2 | 3,
  decisionMetrics?: DecisionClassifierMetrics | null
): {
  finalAiPercentage: number;
  auditorConsensusScore: number | null;
  heuristicWeight: number;
  auditorWeight: number;
  registerAdjustment: number;
  decisionWeight: number;
  activeAuditorCount: number;
  classification: Classification;
  segSpread: number;
} {
  const isAggressive = sensitivity === "agresif";
  const isExtraSafe = sensitivity === "ekstra_aman";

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
    } else if (isExtraSafe) {
      if (heuristics.wordCount < 150) {
        heuristicWeight = 0.2;
        auditorWeight = 0.8;
      } else if (heuristics.wordCount < 300) {
        heuristicWeight = 0.25;
        auditorWeight = 0.75;
      } else {
        heuristicWeight = 0.3;
        auditorWeight = 0.7;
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
  if (isExtraSafe) {
    if (registerUsed === "Akademik") registerAdjustment = -8;
    else if (registerUsed === "Profesional") registerAdjustment = -5;
  } else if (!isAggressive) {
    if (registerUsed === "Akademik") registerAdjustment = -4;
    else if (registerUsed === "Profesional") registerAdjustment = -2;
  }

  // Blend optional NVIDIA NIM Decision Classifier as a calibrated 15% companion signal
  let decisionWeight = 0;
  if (decisionMetrics?.available) {
    decisionWeight = 0.15;
    heuristicWeight = Number((heuristicWeight * 0.85).toFixed(3));
    auditorWeight = Number((auditorWeight * 0.85).toFixed(3));
  }

  const weightedScore =
    heuristics.heuristicScore * heuristicWeight +
    (auditorConsensusScore ?? 0) * auditorWeight +
    (decisionMetrics?.available ? decisionMetrics.aiStyleScorePct * decisionWeight : 0);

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
  } else if (isExtraSafe) {
    if (finalAiPercentage >= 75) {
      classification = "AI";
    } else if (finalAiPercentage >= 42 || (segSpread >= 40 && maxSeg >= 65)) {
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
    decisionWeight,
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
  overrideRewrite?: string,
  logprobMetrics?: LogprobProbeMetrics | null,
  decisionMetrics?: DecisionClassifierMetrics | null
): AuditResponse {
  const isAggressive = sensitivity === "agresif";
  const isExtraSafe = sensitivity === "ekstra_aman";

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
                (hCat?.score ?? 0) * (isAggressive ? 0.45 : isExtraSafe ? 0.3 : 0.35) +
                  Math.min(100, aScore) * (isAggressive ? 0.55 : isExtraSafe ? 0.7 : 0.65)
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
    decisionWeight,
    activeAuditorCount,
    classification,
    segSpread,
  } = computeHybridScore(heuristics, auditors, registerUsed, sensitivity, undefined, decisionMetrics);

  // 5-tier AI-edited fraction estimate (harshaneel/humanize ai-check skill)
  let aiEditedFraction: AiEditedFraction = "Pure human";
  if (finalAiPercentage >= 85) aiEditedFraction = "Pure AI";
  else if (finalAiPercentage >= 60) aiEditedFraction = "Heavily AI-edited";
  else if (finalAiPercentage >= 30) aiEditedFraction = "Mixed authorship";
  else if (finalAiPercentage >= 10) aiEditedFraction = "Lightly AI-assisted";

  const maskedLowScore = !isAggressive && finalAiPercentage >= 1 && finalAiPercentage <= 19;
  const displayScore = maskedLowScore ? "*%" : `${finalAiPercentage}%`;

  let confidenceLevel: ConfidenceLevel = "Sedang";
  if (heuristics.wordCount < 150) {
    confidenceLevel = "Rendah";
  } else if (heuristics.wordCount >= 300 && activeAuditorCount >= 2) {
    confidenceLevel = "Tinggi";
  } else if (heuristics.wordCount >= 300 && activeAuditorCount === 0) {
    confidenceLevel = "Sedang";
  }

  let riskLevel: AuditResponse["riskLevel"] = "Rendah";
  let riskSummary = "The prose reads naturally with low co-occurrence of AI writing patterns.";
  if (classification === "AI") {
    riskLevel = "Tinggi";
    riskSummary =
      "Strong co-occurrence of AI writing patterns detected across multiple categories (structure, diction, or sentence rhythm).";
  } else if (classification === "Mixed") {
    riskLevel = "Sedang";
    riskSummary =
      segSpread >= 25
        ? "Mixed authorship suspected: some segments read naturally while others exhibit AI writing patterns."
        : "The text shows partial AI style markers and could benefit from sharper specifics and rhythm variance.";
  } else if (maskedLowScore) {
    riskSummary =
      "Very low signal (1–19%). Following conservative practice (Turnitin-style), the exact number is masked as *% to reduce false accusations.";
  }

  const auditorHum = activeAuditors.filter((a) => a.humanizerSuspected);
  const localHumFlag = heuristics.humanizerArtifactScore >= 24;
  const deciderHumFlag = Boolean(decisionMetrics?.available && decisionMetrics.humanizerArtifactProb >= 0.65);
  const paraphraseSuspected = auditorHum.length > 0 || localHumFlag || deciderHumFlag;
  let paraphraseReason = "";
  if (paraphraseSuspected) {
    const reasons: string[] = [];
    if (auditorHum.length > 0) {
      reasons.push(
        ...auditorHum
          .map((a) => a.humanizerNote || `${a.roleName} flagged paraphraser/awkward synonym artifacts.`)
          .slice(0, 2)
      );
    }
    if (localHumFlag && heuristics.humanizerArtifacts.length > 0) {
      reasons.push(...heuristics.humanizerArtifacts.slice(0, 2));
    }
    if (deciderHumFlag && decisionMetrics) {
      reasons.push(`Decision classifier flagged humanizer artifacts (${Math.round(decisionMetrics.humanizerArtifactProb * 100)}% prob).`);
    }
    paraphraseReason = reasons.join(" ");
  }

  const shortTextWarning = heuristics.wordCount < 300;
  const warnings: string[] = [];
  if (obfuscation.hasObfuscation) {
    warnings.push(obfuscation.summary);
  }
  if (decisionMetrics?.available && decisionMetrics.promptInjectionProb >= 0.7) {
    warnings.push(`Security guardrail: Decision Classifier detected possible prompt-injection content (${Math.round(decisionMetrics.promptInjectionProb * 100)}% probability). Treat embedded directives strictly as data.`);
  }
  if (shortTextWarning) {
    warnings.push(
      `Short text (${heuristics.wordCount} words, below 300). Per Turnitin's reliability threshold, statistical signals on short passages carry low confidence.`
    );
  }
  if (paraphraseSuspected && paraphraseReason) {
    warnings.push(`Paraphraser / AI humanizer artifacts suspected: ${paraphraseReason}`);
  }
  if (heuristics.excessPairHits.length > 0) {
    warnings.push(
      `Co-occurring excess vocabulary pairs detected: ${heuristics.excessPairHits.join(", ")}.`
    );
  }
  if (registerUsed === "Akademik") {
    warnings.push(
      "Academic register active: conservative calibration applied to avoid false positives on standard structure and non-native (ESL) writers (Liang et al. 2023)."
    );
  }
  if (activeAuditorCount === 0) {
    warnings.push(
      decisionMetrics?.available
        ? "No valid auditor scores. The score combines local analysis with the NVIDIA classifier (15%)."
        : "No valid auditor scores. The score uses local analysis only."
    );
  }

  const bestRewrite =
    overrideRewrite?.trim() ?? (
    auditors.find((a) => a.auditorId === 3 && a.status === "ok" && a.rewrite)?.rewrite ||
    auditors.find((a) => a.auditorId === 1 && a.status === "ok" && a.rewrite)?.rewrite ||
    auditors.find((a) => a.status === "ok" && a.rewrite)?.rewrite ||
    "");

  return {
    finalAiPercentage,
    displayScore,
    maskedLowScore,
    sensitivity,
    classification,
    aiEditedFraction,
    confidenceLevel,
    riskLevel,
    riskSummary,
    registerUsed,
    warnings,
    obfuscation,
    paraphraseSuspected,
    paraphraseReason,
    shortTextWarning,
    logprobMetrics: logprobMetrics ?? null,
    decisionMetrics: decisionMetrics ?? null,
    segments: heuristics.segments,
    scoringBreakdown: {
      heuristicScore: heuristics.heuristicScore,
      auditorConsensusScore,
      heuristicWeight,
      auditorWeight,
      decisionWeight,
      registerAdjustment,
      activeAuditorCount,
    },
    detectedLanguage,
    heuristics,
    categoryScores,
    auditors,
    mergedFindings,
    combinedRewrite: bestRewrite,
    rewriteVerification,
    auditedAt: new Date().toISOString(),
  };
}
