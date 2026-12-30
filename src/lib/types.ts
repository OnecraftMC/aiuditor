export type CategoryId = "A" | "B" | "C" | "D" | "E" | "F";

export type Severity = "ringan" | "sedang" | "kuat";

export type RegisterMode = "Akademik" | "Profesional" | "Santai/Blog" | "Bebas";

export type LanguageMode = "auto" | "id" | "en";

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

export interface HeuristicMetrics {
  heuristicScore: number; // 0-100
  wordCount: number;
  sentenceCount: number;
  avgSentenceLength: number;
  burstinessStdDev: number;
  clicheHits: Array<{ phrase: string; patternId: number; category: CategoryId }>;
  emDashCount: number;
  repeatedOpeners: number;
  passiveRatio: number;
  naturalTypoBonus: number;
  categoryScores: CategoryScore[];
}

export interface AuditResponse {
  finalAiPercentage: number; // 0-100 hybrid score
  riskLevel: "Rendah" | "Sedang" | "Tinggi";
  riskSummary: string;
  scoringBreakdown: {
    heuristicScore: number;
    auditorConsensusScore: number | null;
    heuristicWeight: number;
    auditorWeight: number;
    activeAuditorCount: number;
  };
  detectedLanguage: "id" | "en";
  heuristics: HeuristicMetrics;
  categoryScores: CategoryScore[];
  auditors: AuditorResult[];
  mergedFindings: AuditFinding[];
  combinedRewrite: string;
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
