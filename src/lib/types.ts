export type CategoryId = "A" | "B" | "C" | "D" | "E" | "F";

export type Severity = "ringan" | "sedang" | "kuat";

export type RegisterMode = "Akademik" | "Profesional" | "Santai/Blog" | "Bebas";

export type LanguageMode = "auto" | "id" | "en";

export type SensitivityMode = "agresif" | "standar";

export type Classification = "Human" | "Mixed" | "AI";

export type ConfidenceLevel = "Rendah" | "Sedang" | "Tinggi";

export interface HumanizerPattern {
  id: number;
  category: CategoryId;
  categoryName: string;
  name: string;
  nameId: string;
  weakAlone?: boolean;
  summary: string;
}

export interface AuditFinding {
  id: string;
  patternId: number;
  category: CategoryId;
  quote: string;
  severity: Severity;
  issue: string;
  suggestion: string;
  auditorId: 1 | 2 | 3;
  auditorName: string;
}

export interface AuditorResult {
  auditorId: 1 | 2 | 3;
  roleName: string;
  personaTitle: string;
  focusCategories: CategoryId[];
  modelId: string;
  status: "ok" | "error" | "not_configured";
  summary: string;
  aiScoreEstimate: number | null;
  confidence?: "rendah" | "sedang" | "tinggi";
  humanizerSuspected?: boolean;
  humanizerNote?: string;
  findings: AuditFinding[];
  rewrite: string;
  errorMessage?: string;
  latencyMs?: number;
}

export interface CategoryScore {
  category: CategoryId;
  label: string;
  score: number; // 0-100 AI pattern density
  hitCount: number;
}

export interface ObfuscationReport {
  hasObfuscation: boolean;
  obfuscationRiskScore: number; // 0-100
  zeroWidthCount: number;
  homoglyphCount: number;
  softHyphenCount: number;
  bidiControlCount: number;
  extraSpaceCount: number;
  curlyQuoteCount: number;
  samples: string[];
  summary: string;
}

export interface SegmentScore {
  index: number;
  startWord: number;
  endWord: number;
  wordCount: number;
  score: number; // 0-100
  cv: number;
  ttr: number;
  hitCount: number;
  label: "Alami" | "Campuran" | "Pola AI";
  preview: string;
}

export interface HeuristicMetrics {
  heuristicScore: number; // 0-100
  wordCount: number;
  sentenceCount: number;
  avgSentenceLength: number;
  burstinessStdDev: number;
  cvSentenceLength: number; // sigma / mu
  robustCv: number; // trimmed CV excluding longest outlier sentence when >=4 sentences
  medianSentenceLength: number;
  factualReportDensity: number; // 0-1 ratio of neutral LLM-style factual reporting sentences
  burstinessB: number; // Goh-Barabasi: (sigma - mu) / (sigma + mu) in [-1, 1]
  ttr: number; // Type-Token Ratio
  mtld: number; // Measure of Textual Lexical Diversity
  wordEntropyBits: number; // Shannon entropy in bits
  contentFunctionRatio: number; // content words / function words
  cooccurrenceCategories: number; // how many distinct categories A-F fired
  clicheHits: Array<{ phrase: string; patternId: number; category: CategoryId }>;
  emDashCount: number;
  repeatedOpeners: number;
  passiveRatio: number;
  peNPrefixCount: number; // ID nominalization peN- (Hidayat et al., 2026)
  namunPivotCount: number; // recurring "namun" pivot (Hidayat et al., 2026)
  causalStackCount: number; // karena/sehingga/akibatnya stacking (BAHTERASIA)
  categoryScores: CategoryScore[];
  segments: SegmentScore[];
}

export interface FactCheckReport {
  totalFacts: number;
  preservedCount: number;
  missingFacts: string[];
}

export interface RewriteMetricsSnapshot {
  heuristicScore: number;
  cvSentenceLength: number;
  robustCv: number;
  factualReportDensity: number;
  burstinessB: number;
  mtld: number;
  clicheCount: number;
  peNPrefixCount: number;
  namunPivotCount: number;
  causalStackCount: number;
}

export interface RewriteVerification {
  method: "synthesizer" | "auditor_fallback" | "none";
  iterationsUsed: number;
  originalScore: number;
  rewriteScore: number; // calibrated hybrid score using the same sensitivity mode
  scoreDelta: number; // rewriteScore - originalScore (negative = improved)
  rewriteClassification: Classification;
  cleanVerdict: "Bersih" | "Hampir Bersih" | "Perlu Poles Manual";
  isRegression?: boolean; // true if rewriteScore >= originalScore
  candidateCount?: number; // how many candidates competed in Best-of-N selection
  selectedCandidateLabel?: string; // e.g. "Synthesizer #2", "Auditor 3 (Voice Coach)"
  excludedSelfAuditorId?: 1 | 2 | 3; // auditor excluded from re-audit consensus to prevent circular self-audit
  manualEditTips?: string[]; // surgical human edit tips if not yet clean
  beforeMetrics: RewriteMetricsSnapshot;
  afterMetrics: RewriteMetricsSnapshot;
  remainingCliches: string[];
  remainingFindings: AuditFinding[];
  factCheck: FactCheckReport;
  reauditConsensusScore: number | null;
  reauditAuditors: AuditorResult[];
  reauditNote: string;
}

export interface AuditResponse {
  finalAiPercentage: number; // 0-100 calibrated hybrid score
  displayScore: string; // e.g. "62%" or "*%" when masked (1-19% in standar mode)
  maskedLowScore: boolean;
  sensitivity: SensitivityMode;
  classification: Classification; // Human / Mixed / AI
  confidenceLevel: ConfidenceLevel;
  riskLevel: "Rendah" | "Sedang" | "Tinggi";
  riskSummary: string;
  registerUsed: RegisterMode;
  warnings: string[];
  obfuscation: ObfuscationReport;
  segments: SegmentScore[];
  scoringBreakdown: {
    heuristicScore: number;
    auditorConsensusScore: number | null;
    heuristicWeight: number;
    auditorWeight: number;
    registerAdjustment: number;
    activeAuditorCount: number;
  };
  detectedLanguage: "id" | "en";
  heuristics: HeuristicMetrics;
  categoryScores: CategoryScore[];
  auditors: AuditorResult[];
  mergedFindings: AuditFinding[];
  combinedRewrite: string;
  rewriteVerification?: RewriteVerification;
  auditedAt: string;
}

export interface EnvStatus {
  apiConfigured: boolean;
  auditors: Array<{
    id: 1 | 2 | 3;
    roleName: string;
    configured: boolean;
    modelLabel: string;
  }>;
  configuredCount: number;
}

export type AuditProgressStepId =
  | "sanitize"
  | "heuristics"
  | "auditors"
  | "scoring"
  | "rewrite"
  | "rewrite_check"
  | "reaudit";

export interface AuditProgressEvent {
  type: "progress" | "result" | "error";
  step?: AuditProgressStepId;
  status?: "running" | "done" | "skipped";
  message?: string;
  detail?: string;
  percent?: number;
  payload?: AuditResponse;
  error?: string;
}
