export type CategoryId = "A" | "B" | "C" | "D" | "E" | "F";

export type Severity = "ringan" | "sedang" | "kuat";

export type RegisterMode = "Akademik" | "Profesional" | "Santai/Blog" | "Bebas";

export type LanguageMode = "auto" | "id" | "en";

// 3-tier operating points aligned with Copyleaks V11 (Extra Safe / Balanced / Extra Sensitive)
export type SensitivityMode = "ekstra_aman" | "standar" | "agresif";

export type Classification = "Human" | "Mixed" | "AI";

// 5-tier authorship estimate from harshaneel/humanize (ai-check skill)
export type AiEditedFraction =
  | "Pure human"
  | "Lightly AI-assisted"
  | "Mixed authorship"
  | "Heavily AI-edited"
  | "Pure AI";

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
  obfuscationRiskScore: number; // 0-100 (kept strictly separate from AI style score per Shill & Nandi 2026)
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
  sentenceRange?: string; // e.g. "Kalimat 1–7" (Turnitin-style overlapping windows)
}

export interface DecisionLocatedSpan {
  start: number;
  end: number;
  text: string;
  score: number;
}

export interface DecisionClassifierMetrics {
  available: boolean;
  modelId: string;
  promptInjectionProb: number; // 0-1
  humanizerArtifactProb: number; // 0-1
  neutralityScore: number; // 0-3
  aiStyleLevel: number; // 0-4
  aiStyleScorePct: number; // 0-100
  confidence: number; // 0-1
  locatedSpans: DecisionLocatedSpan[];
  note: string;
}

export interface LogprobProbeMetrics {
  available: boolean;
  mode: "dna_gpt_blackbox";
  modelId: string;
  tokenCount: number;
  dnaOverlapScore: number; // 0-100 weighted 3-gram & 4-gram overlap vs actual continuation
  matchedNgrams: number;
  overlap3Pct: number;
  overlap4Pct: number;
  note: string;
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
  // v3.0 research-grounded stylometric & forensic signals
  questionMarkRate: number; // question marks per 100 words (Liu 2026: drops 92% under AI collapse)
  parentheticalRate: number; // parentheticals per 100 words (Liu 2026: drops 56.8%)
  shortWordRatio: number; // share of tokens <= 5 letters (AI ~47% vs human ~64%)
  avgWordLength: number; // mean chars per word (Paneru 2026)
  contractionRate: number; // EN contractions per 100 words (Paneru 2026)
  indonesianParticleRate: number; // ID casual discourse particles per 100 words (sih/kok/deh/aja/dll.)
  fleschReadingEase: number; // Flesch Reading Ease proxy (Paneru 2026: AI ~14.1 vs human ~46.1)
  paragraphCv: number; // CV of paragraph word counts (uniformity detector)
  excessPairHits: string[]; // Kousha & Thelwall 2025/2026 excess vocabulary co-occurrence pairs
  humanizerArtifactScore: number; // 0-100 local paraphrase/bypasser artifact score (DAMAGE 2025)
  humanizerArtifacts: string[]; // detected local artifacts (punctuation anomalies, choppy bursts, etc.)
  // v4.0 signals from harshaneel/humanize (Lever 2 & 8) & jalaalrd/anti-ai-slop-writing
  semicolonCount: number; // independent-clause semicolons
  midColonCount: number; // mid-sentence clause-injector colons
  exclamationCount: number; // exclamation mark spam check
  ellipsisCount: number; // ellipsis abuse check
  hashtagStackCount: number; // >=3 consecutive hashtags
  consecutiveUniformRuns: number; // runs of 3 consecutive sentences within 5 words of each other
  proseFilteredRatio: number; // fraction of input kept after excluding headers/lists/tables/code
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
  displayScore: string; // e.g. "62%" or "*%" when masked (1-19% in ekstra_aman/standar mode)
  maskedLowScore: boolean;
  sensitivity: SensitivityMode;
  classification: Classification; // Human / Mixed / AI
  aiEditedFraction: AiEditedFraction; // 5-tier estimate (harshaneel/humanize ai-check)
  confidenceLevel: ConfidenceLevel;
  riskLevel: "Rendah" | "Sedang" | "Tinggi";
  riskSummary: string;
  registerUsed: RegisterMode;
  warnings: string[];
  obfuscation: ObfuscationReport;
  paraphraseSuspected: boolean;
  paraphraseReason: string;
  shortTextWarning: boolean;
  logprobMetrics?: LogprobProbeMetrics | null;
  decisionMetrics?: DecisionClassifierMetrics | null;
  segments: SegmentScore[];
  scoringBreakdown: {
    heuristicScore: number;
    auditorConsensusScore: number | null;
    heuristicWeight: number;
    auditorWeight: number;
    decisionWeight?: number;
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
  decisionConfigured?: boolean;
  apiUrl: string;
}

export type AuditProgressStepId =
  | "sanitize"
  | "heuristics"
  | "logprobs"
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
