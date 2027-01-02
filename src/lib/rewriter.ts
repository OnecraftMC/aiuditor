import { runHeuristics } from "./heuristics";
import { sanitizeText } from "./text-sanitizer";
import type {
  AuditFinding,
  FactCheckReport,
  HeuristicMetrics,
  LanguageMode,
  RegisterMode,
  RewriteMetricsSnapshot,
  SensitivityMode,
} from "./types";

function buildChatCompletionsUrl(baseUrl: string): string {
  const trimmed = baseUrl.trim().replace(/\/+$/, "");
  if (trimmed.endsWith("/chat/completions")) return trimmed;
  return `${trimmed}/chat/completions`;
}

export function snapshotMetrics(h: HeuristicMetrics): RewriteMetricsSnapshot {
  return {
    heuristicScore: h.heuristicScore,
    cvSentenceLength: h.cvSentenceLength,
    robustCv: h.robustCv,
    factualReportDensity: h.factualReportDensity,
    burstinessB: h.burstinessB,
    mtld: h.mtld,
    clicheCount: h.clicheHits.length,
    peNPrefixCount: h.peNPrefixCount,
    namunPivotCount: h.namunPivotCount,
    causalStackCount: h.causalStackCount,
  };
}

/**
 * Extracts parenthetical citations and notable numbers/years to verify
 * that the rewritten version does not silently drop or alter key facts.
 */
export function extractProtectedFacts(text: string): string[] {
  const facts = new Set<string>();

  const citations = text.match(/\([^()]{3,60}\)/g) || [];
  for (const c of citations) {
    if (/\d|et al\.|sec\.|hlm\.|p\./i.test(c)) {
      facts.add(c.trim());
    }
  }

  const nums = text.match(/(?<![\p{L}\p{N}])[-+\u2212]?\d+(?:[.,]\d+)*%?(?![\p{L}\p{N}])/gu) || [];
  for (const n of nums) facts.add(n);

  return Array.from(facts);

}

export function checkFactPreservation(originalText: string, rewrittenText: string): FactCheckReport {
  const facts = extractProtectedFacts(originalText);
  if (facts.length === 0) {
    return { totalFacts: 0, preservedCount: 0, missingFacts: [] };
  }

  const normalizeFactToken = (s: string) =>
    s
      .toLowerCase()
      .replace(/\s+/g, " ")
      .replace(/(\d),(\d)/g, "$1.$2")
      .replace(/et\s+al\.,/g, "et al.")
      .replace(/\s+([,.;:)])/g, "$1")
      .trim();

  const revisedFacts = new Set(extractProtectedFacts(rewrittenText).map(normalizeFactToken));
  const missingFacts: string[] = [];
  let preservedCount = 0;

  for (const fact of facts) {
    const normFact = normalizeFactToken(fact);
    if (revisedFacts.has(normFact)) {
      preservedCount++;
    } else {
      missingFacts.push(fact);
    }
  }

  return {
    totalFacts: facts.length,
    preservedCount,
    missingFacts,
  };
}

/**
 * Deterministic lightweight cleanup applied before scoring candidates:
 * - Removes invisible/zero-width/homoglyph artifacts (curated 47-pair table)
 * - Converts paired em-dash inserts (`— aside —`) into natural parentheses `(...)`
 *   to avoid comma splices and restore parenthetical syntax (Liu 2026)
 * - Normalizes any remaining dense em-dashes (>=2) cleanly
 */
export function polishRewriteLocally(rawText: string): string {
  let out = sanitizeText(rawText).cleanText.trim();
  const emDashCount = (out.match(/[—–]/g) || []).length;
  if (emDashCount >= 2) {
    // Paired parenthetical em-dashes → (...)
    out = out.replace(/\s+[—–]\s+([^—–\n.!?]{3,70}?)\s+[—–](?=\s|[,.;:!?]|$)/g, " ($1)");
    // Any remaining dense em-dashes → commas
    const remainingDashes = (out.match(/[—–]/g) || []).length;
    if (remainingDashes >= 2) {
      out = out.replace(/\s*[—–]\s*/g, ", ");
    }
    out = out
      .replace(/,\s*,+/g, ",")
      .replace(/,\s*\./g, ".")
      .replace(/\(\s+/g, "(")
      .replace(/\s+\)/g, ")");
  }
  out = out.replace(/[ \t]{2,}/g, " ").replace(/\n{3,}/g, "\n\n").trim();
  return out;
}

export interface RewriteCandidate {
  label: string;
  text: string;
  source: "synthesizer" | "auditor_fallback";
  authorAuditorId?: 1 | 2 | 3;
}

export interface RankedCandidate {
  label: string;
  text: string;
  source: "synthesizer" | "auditor_fallback";
  authorAuditorId?: 1 | 2 | 3;
  metrics: HeuristicMetrics;
  factCheck: FactCheckReport;
  fitnessPenalty: number; // lower is better
}

/**
 * Best-of-N candidate tournament aligned with Humanizer Audit v3.0 signals:
 * - heuristicScore, leftover clichés, missing citations/numbers, burstiness rhythm, length drift
 * - DAMAGE 2025 humanizerArtifactScore penalty
 * - Kousha & Thelwall 2025/2026 excessPairHits penalty
 * - paragraphCv uniformity penalty
 * - Modest Paneru 2026 EN contraction bonus for casual/blog/free registers
 */
export function rankRewriteCandidates(
  originalText: string,
  candidates: RewriteCandidate[],
  sensitivity: SensitivityMode,
  register: RegisterMode = "Akademik",
  detectedLang: "id" | "en" = "id",
  preserveOpening = false
): RankedCandidate[] {
  const opening = preserveOpening ? originalText.trim().split(/(?<=[.!?])\s+|\n/)[0] : "";
  const origWords = Math.max(1, originalText.trim().split(/\s+/).filter(Boolean).length);
  const seen = new Set<string>();
  const ranked: RankedCandidate[] = [];

  for (const cand of candidates) {
    const draft = cand.text.trim();
    if (opening && (!draft.startsWith(opening) || draft.slice(opening.length, opening.length + 1).trim())) {
      continue;
    }
    const cleaned = opening
      ? [opening, polishRewriteLocally(draft.slice(opening.length))].filter(Boolean).join(" ")
      : polishRewriteLocally(draft);
    if (!cleaned || cleaned.length < 20) continue;
    const dedupKey = cleaned.toLowerCase().replace(/\s+/g, " ");
    if (seen.has(dedupKey)) continue;
    seen.add(dedupKey);

    const metrics = runHeuristics(cleaned, sensitivity);
    const factCheck = checkFactPreservation(originalText, cleaned);

    const ratio = metrics.wordCount / origWords;
    const lengthDriftPenalty =
      ratio < 0.55 ? (0.55 - ratio) * 40 : ratio > 1.45 ? (ratio - 1.45) * 35 : 0;

    const effCv =
      metrics.sentenceCount >= 4
        ? Math.min(metrics.cvSentenceLength, metrics.robustCv)
        : metrics.cvSentenceLength;
    const rhythmPenalty =
      metrics.sentenceCount >= 3 && effCv < 0.32
        ? 14
        : metrics.sentenceCount >= 3 && effCv < 0.45
        ? 6
        : 0;

    const factPenalty = factCheck.missingFacts.length * 14;
    const clichePenalty = metrics.clicheHits.length * 7;

    // v3.0 research-grounded penalties & bonus
    const humanizerPenalty = metrics.humanizerArtifactScore * 0.45;
    const excessPairPenalty = metrics.excessPairHits.length * 9;
    const punctPenalty =
      (metrics.semicolonCount >= 2 ? metrics.semicolonCount * 2 : 0) +
      (metrics.midColonCount >= 2 ? metrics.midColonCount * 2 : 0) +
      (metrics.consecutiveUniformRuns > 0 ? Math.min(8, metrics.consecutiveUniformRuns * 2.5) : 0);
    const paragraphUniformPenalty =
      metrics.paragraphCv > 0 && metrics.paragraphCv < 0.18 ? 6 : 0;
    const isCasualReg = register === "Santai/Blog" || register === "Bebas";
    const contractionBonus =
      isCasualReg && detectedLang === "en" && metrics.contractionRate >= 0.4
        ? Math.min(4, metrics.contractionRate * 2)
        : isCasualReg && detectedLang === "id" && metrics.indonesianParticleRate >= 0.4
        ? Math.min(4, metrics.indonesianParticleRate * 1.5)
        : 0;

    const fitnessPenalty =
      metrics.heuristicScore +
      clichePenalty +
      factPenalty +
      rhythmPenalty +
      lengthDriftPenalty +
      humanizerPenalty +
      excessPairPenalty +
      punctPenalty +
      paragraphUniformPenalty -
      contractionBonus;

    ranked.push({
      label: cand.label,
      text: cleaned,
      source: cand.source,
      authorAuditorId: cand.authorAuditorId,
      metrics,
      factCheck,
      fitnessPenalty: Number(fitnessPenalty.toFixed(2)),
    });
  }

  return ranked.sort((a, b) => a.fitnessPenalty - b.fitnessPenalty);
}

export function buildManualEditTips(
  metrics: HeuristicMetrics,
  factCheck: FactCheckReport,
  remainingFindings: AuditFinding[]
): string[] {
  const tips: string[] = [];

  if (factCheck.missingFacts.length > 0) {
    tips.push(
      `Restore missing citations/numbers verbatim from the original: ${factCheck.missingFacts.join(", ")}.`
    );
  }
  if (metrics.humanizerArtifactScore >= 24 && metrics.humanizerArtifacts.length > 0) {
    tips.push(
      `Fix local paraphraser artifact (score ${metrics.humanizerArtifactScore}/100): ${metrics.humanizerArtifacts[0]}`
    );
  }
  if (metrics.excessPairHits.length > 0) {
    tips.push(
      `Break up co-occurring excess AI vocabulary pairs: ${metrics.excessPairHits.join(", ")}.`
    );
  }
  if (metrics.clicheHits.length > 0) {
    const unique = Array.from(new Set(metrics.clicheHits.map((c) => c.phrase))).slice(0, 5);
    tips.push(
      `Replace these generic phrases with concrete verbs or specifics: "${unique.join('", "')}".`
    );
  }
  if (metrics.sentenceCount >= 3 && metrics.cvSentenceLength < 0.42) {
    tips.push(
      `Sentence length is too uniform (CV ${metrics.cvSentenceLength.toFixed(2)}). Insert 1–2 punchy short sentences (3–7 words) beside longer ones (18–26 words).`
    );
  }
  if (metrics.consecutiveUniformRuns > 0) {
    tips.push(
      `Found ${metrics.consecutiveUniformRuns} run(s) of 3 consecutive sentences within 5 words of each other. Break one into ≤6 words (Lever 2).`
    );
  }
  if (metrics.semicolonCount >= 2 || metrics.midColonCount >= 2) {
    tips.push(
      `Reduce semicolons (${metrics.semicolonCount}x) and mid-sentence colons (${metrics.midColonCount}x) — replace with periods (Lever 8).`
    );
  }
  if (metrics.paragraphCv > 0 && metrics.paragraphCv < 0.18) {
    tips.push(
      `Paragraph lengths are too uniform (paragraph CV ${metrics.paragraphCv.toFixed(2)}). Split one paragraph or combine dependent points for natural asymmetry.`
    );
  }
  if (metrics.peNPrefixCount >= 2) {
    tips.push(
      `Ubah ${metrics.peNPrefixCount} kata nominalisasi "peN-...-an" menjadi kata kerja aktif dengan subjek yang jelas.`
    );
  }
  if (metrics.namunPivotCount >= 2 || metrics.causalStackCount >= 2) {
    tips.push(
      `Pecah rangkaian transisi "namun" (${metrics.namunPivotCount}x) dan "karena itu/sehingga/akibatnya" (${metrics.causalStackCount}x) menjadi kalimat terpisah.`
    );
  }
  if (remainingFindings.length > 0 && tips.length < 5) {
    const top = remainingFindings[0];
    tips.push(`Audit ulang masih menyorot: "${top.quote}" — ${top.suggestion}`);
  }
  if (tips.length === 0) {
    tips.push(
      "Add one concrete observation, named example, or real-world detail only the author knows to anchor the voice."
    );
  }

  return tips.slice(0, 5);
}

/**
 * Computes register- and iteration-aware sampling parameters grounded in
 * Holtzman et al. (ICLR 2020) nucleus sampling & TempParaphraser (EMNLP 2025).
 */
function pickSamplingParams(
  register: RegisterMode,
  iteration: number
): { temperature: number; top_p: number } {
  const isCasual = register === "Santai/Blog" || register === "Bebas";
  if (isCasual) {
    return {
      temperature: iteration === 1 ? 0.72 : 0.82,
      top_p: 0.95,
    };
  }
  return {
    temperature: iteration === 1 ? 0.55 : 0.65,
    top_p: 0.95,
  };
}

/**
 * Positive-framed surgical editor system prompt.
 * Minimizes "pink elephant" negative priming (Paech et al. 2025; VisionForge 2025)
 * by instructing concrete target prose behaviors rather than long banned-word lists.
 */
function buildSynthesizerSystemPrompt(
  register: RegisterMode,
  responseLang: "Bahasa Indonesia" | "English",
  hasStyleSample: boolean,
  preserveOpening: boolean
): string {
  const styleBlock = hasStyleSample
    ? `\n- AUTHOR VOICE DISTILLATION (HyPerAlign, arXiv:2505.00038): Before editing, silently infer 3 style hypotheses from the user's writing sample: (a) sentence rhythm & length, (b) preferred verbs & diction, (c) patterns the author avoids. Apply them consistently.`
    : "";
  const openingBlock = preserveOpening
    ? `\n- PRESERVE OPENING (+Snippet): Keep the first sentence of the original text intact so the voice transition feels natural.`
    : "";

  return `You are a Human-Centric Surgical Editor writing in ${responseLang} for the "${register}" register.
Your task is to make prose read authentically human through minimal surgical edits: keep crisp, specific sentences intact and fix only the spans flagged by the auditors or showing mechanical cadence.

TARGET WRITING PRINCIPLES (2025–2026 AI Forensics):
1. Lead with the point: open every paragraph with a concrete claim, number, or observation without ceremonial throat-clearing.
2. Active subjects & plain verbs: turn nominalizations into direct action (e.g., "conducted an evaluation" -> "evaluated"; "serves as" -> "is").
3. Clear analytical stance: give arguments their real weight instead of defaulting to overly neutral hedging (Abdulhai et al. 2026).
4. Varied human rhythm: mix short punchy sentences (3–7 words) with fuller explanations (17–28 words), vary paragraph lengths, and use occasional parentheses (...) for natural asides.
5. Direct transitions: let cause-and-effect order carry the reader without robotic discourse markers.
6. Strip RLHF voice (harshaneel/humanize Lever 9) & strict accuracy (anti-ai-slop-writing): remove "helpful assistant" phrasing and unprompted balanced tradeoffs; replace independent-clause semicolons (;) and mid-sentence colons (:) with periods; NEVER invent statistics, fabricated quotes, or fake anecdotes; preserve all citations, names, years, and numbers verbatim.${styleBlock}${openingBlock}

OUTPUT:
Return ONLY the final edited text with no preamble, title, or surrounding quotes.`.trim();
}

export interface SynthesizerInput {
  originalText: string;
  draftToRefine?: string;
  styleSample?: string;
  preserveOpening?: boolean;
  register: RegisterMode;
  language: LanguageMode;
  detectedLang: "id" | "en";
  findings: AuditFinding[];
  metrics: HeuristicMetrics;
  missingFacts?: string[];
  modelId: string;
  apiUrl: string;
  apiKey: string;
  timeoutMs: number;
  iteration: number;
}

export async function runSynthesizerRewrite(
  input: SynthesizerInput
): Promise<{ text: string; ok: boolean; errorMessage?: string }> {
  if (!input.apiUrl || !input.apiKey || !input.modelId) {
    return { text: "", ok: false, errorMessage: "API/Model not configured." };
  }

  const responseLang =
    input.language === "auto"
      ? input.detectedLang === "id"
        ? "Bahasa Indonesia"
        : "English"
      : input.language === "id"
      ? "Bahasa Indonesia"
      : "English";

  const trimmedSample = (input.styleSample || "").trim().slice(0, 1800);
  const hasStyleSample = trimmedSample.length >= 40;
  const preserveOpening = Boolean(input.preserveOpening);

  const findingsSummary =
    input.findings.length > 0
      ? input.findings
          .slice(0, 10)
          .map(
            (f, i) =>
              `${i + 1}. [${f.category}/${f.severity}] "${f.quote}" → ${f.suggestion}`
          )
          .join("\n")
      : "- Fokuskan pada variasi ritme kalimat dan kejelasan subjek aktif.";

  const styleTargets: string[] = [];
  if (input.metrics.sentenceCount >= 3 && input.metrics.cvSentenceLength < 0.45) {
    styleTargets.push(
      `Variasikan panjang kalimat (CV saat ini ${input.metrics.cvSentenceLength.toFixed(2)}, target ≥0.45) dengan menyisipkan 1–2 kalimat pendek tegas (3–7 kata).`
    );
  }
  if (input.metrics.paragraphCv > 0 && input.metrics.paragraphCv < 0.18) {
    styleTargets.push(
      `Buat panjang antar paragraf lebih asimetris sesuai bobot argumen (CV paragraf saat ini ${input.metrics.paragraphCv.toFixed(2)}).`
    );
  }
  if (input.metrics.peNPrefixCount >= 2) {
    styleTargets.push(
      `Ubah ${input.metrics.peNPrefixCount} kata nominalisasi peN-...-an menjadi kata kerja aktif.`
    );
  }
  if (input.metrics.namunPivotCount >= 2) {
    styleTargets.push(
      `Kurangi ketergantungan pada transisi kontras di awal kalimat (${input.metrics.namunPivotCount}x); pisah menjadi kalimat tegas.`
    );
  }
  if (input.metrics.causalStackCount >= 2) {
    styleTargets.push(
      `Pecah rangkaian sebab–akibat panjang (${input.metrics.causalStackCount}x) agar lebih langsung.`
    );
  }
  if (input.metrics.consecutiveUniformRuns > 0) {
    styleTargets.push(
      `Ada ${input.metrics.consecutiveUniformRuns} deret 3 kalimat berurutan yang panjangnya nyaris sama (≤5 kata selisih, Lever 2). Pecah salah satunya menjadi ≤6 kata.`
    );
  }
  if (input.metrics.semicolonCount >= 2 || input.metrics.midColonCount >= 2) {
    styleTargets.push(
      `Ganti titik koma (${input.metrics.semicolonCount}x) dan titik dua tengah klausa (${input.metrics.midColonCount}x) menjadi titik atau kalimat lengkap (Lever 8).`
    );
  }
  if (input.metrics.excessPairHits.length > 0) {
    styleTargets.push(
      `Ganti pasangan kata bernada generik (${input.metrics.excessPairHits.join(", ")}) dengan istilah teknis/konkret yang spesifik.`
    );
  }
  if (input.metrics.humanizerArtifactScore >= 24) {
    styleTargets.push(
      `Pulihkan alur kalimat alami dan konsistensi register (detektor artefak lokal: ${input.metrics.humanizerArtifactScore}/100).`
    );
  }
  if (input.missingFacts && input.missingFacts.length > 0) {
    styleTargets.push(
      `WAJIB KEMBALIKAN fakta/sitasi yang hilang ini PERSIS: ${input.missingFacts.join(", ")}`
    );
  }

  const styleAnchorSection = hasStyleSample
    ? `\nAUTHOR WRITING SAMPLE (match its rhythm, tone, and sentence variance):\n"""\n${trimmedSample}\n"""\n`
    : "";

  const userPrompt =
    input.iteration === 1
      ? `${styleAnchorSection}Apply minimal surgical edits to the text below following the auditors' feedback.

ORIGINAL TEXT:
"""
${input.originalText}
"""

AUDITOR NOTES:
${findingsSummary}

STYLE & RHYTHM TARGETS (Initial heuristic score ${input.metrics.heuristicScore}%):
${styleTargets.length > 0 ? styleTargets.map((s) => `- ${s}`).join("\n") : "- Preserve the author's voice and sharpen the opening claim."}

Output ONLY the final text.`
      : `${styleAnchorSection}SURGICAL EDIT PASS #2: The previous draft scored ${input.metrics.heuristicScore}%. Tighten only the remaining rigid spans while preserving every fact from the ORIGINAL TEXT.

ORIGINAL TEXT (facts & citations reference):
"""
${input.originalText}
"""

PREVIOUS DRAFT:
"""
${input.draftToRefine || input.originalText}
"""

REFINEMENT TARGETS:
${styleTargets.length > 0 ? styleTargets.map((s) => `- ${s}`).join("\n") : "- Add rhythm contrast between one short sentence (3–6 words) and one fuller explanation (18–26 words)."}

Output ONLY the final text.`;

  const { temperature, top_p } = pickSamplingParams(input.register, input.iteration);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), input.timeoutMs);

  try {
    const res = await fetch(buildChatCompletionsUrl(input.apiUrl), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${input.apiKey}`,
      },
      signal: controller.signal,
      body: JSON.stringify({
        model: input.modelId,
        temperature,
        top_p,
        messages: [
          {
            role: "system",
            content: buildSynthesizerSystemPrompt(
              input.register,
              responseLang,
              hasStyleSample,
              preserveOpening
            ),
          },
          { role: "user", content: userPrompt },
        ],
      }),
    });

    if (!res.ok) {
      return { text: "", ok: false, errorMessage: `Synthesizer request failed (HTTP ${res.status}).` };
    }

    const data = await res.json();
    let content = String(data?.choices?.[0]?.message?.content ?? "").trim();
    content = content
      .replace(/^"""\s*/, "")
      .replace(/\s*"""$/, "")
      .replace(/^["“]([\s\S]*)["”]$/, "$1")
      .trim();

    if (!content || content.length < 15) {
      throw new Error("Synthesizer returned empty or too-short text.");
    }

    return { text: preserveOpening ? content.trim() : polishRewriteLocally(content), ok: true };
  } catch (err) {
    return {
      text: "",
      ok: false,
      errorMessage: err instanceof Error && err.name === "AbortError" ? "Synthesizer timed out." : "Failed to run synthesizer rewrite.",
    };
  } finally {
    clearTimeout(timer);
  }
}
