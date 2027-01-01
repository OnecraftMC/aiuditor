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

  const nums = text.match(/\b\d+(?:[.,]\d+)?%?\b/g) || [];
  for (const n of nums) {
    if (n.length >= 2 || n.includes("%")) {
      facts.add(n.trim());
    }
  }

  return Array.from(facts).slice(0, 30);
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

  const normalizedRewrite = normalizeFactToken(rewrittenText);
  const missingFacts: string[] = [];
  let preservedCount = 0;

  for (const fact of facts) {
    const normFact = normalizeFactToken(fact);
    if (normalizedRewrite.includes(normFact)) {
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
  detectedLang: "id" | "en" = "id"
): RankedCandidate[] {
  const origWords = Math.max(1, originalText.trim().split(/\s+/).filter(Boolean).length);
  const seen = new Set<string>();
  const ranked: RankedCandidate[] = [];

  for (const cand of candidates) {
    const cleaned = polishRewriteLocally(cand.text);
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
      `Kembalikan fakta/sitasi yang hilang persis seperti teks asli: ${factCheck.missingFacts.join(", ")}.`
    );
  }
  if (metrics.humanizerArtifactScore >= 24 && metrics.humanizerArtifacts.length > 0) {
    tips.push(
      `Perbaiki artefak parafrasa lokal (skor ${metrics.humanizerArtifactScore}/100): ${metrics.humanizerArtifacts[0]}`
    );
  }
  if (metrics.excessPairHits.length > 0) {
    tips.push(
      `Pisahkan atau ganti pasangan kosakata berlebih LLM: ${metrics.excessPairHits.join(", ")}.`
    );
  }
  if (metrics.clicheHits.length > 0) {
    const unique = Array.from(new Set(metrics.clicheHits.map((c) => c.phrase))).slice(0, 5);
    tips.push(
      `Ganti frasa generik ini dengan kata kerja aktif atau fakta spesifik: "${unique.join('", "')}".`
    );
  }
  if (metrics.sentenceCount >= 3 && metrics.cvSentenceLength < 0.42) {
    tips.push(
      `Variasi panjang kalimat masih rata (CV ${metrics.cvSentenceLength.toFixed(2)}). Selipkan 1–2 kalimat pendek tegas (3–7 kata) di dekat kalimat panjang (18–26 kata).`
    );
  }
  if (metrics.consecutiveUniformRuns > 0) {
    tips.push(
      `Terdapat ${metrics.consecutiveUniformRuns} deret 3 kalimat berurutan yang panjangnya hampir sama (selisih ≤5 kata). Sisipkan 1 kalimat ≤6 kata (Lever 2).`
    );
  }
  if (metrics.semicolonCount >= 2 || metrics.midColonCount >= 2) {
    tips.push(
      `Kurangi titik koma (${metrics.semicolonCount}x) dan titik dua tengah kalimat (${metrics.midColonCount}x) — ganti dengan titik (Lever 8).`
    );
  }
  if (metrics.paragraphCv > 0 && metrics.paragraphCv < 0.18) {
    tips.push(
      `Panjang paragraf terlalu seragam (CV paragraf ${metrics.paragraphCv.toFixed(2)}). Pecah satu paragraf menjadi poin fokus singkat atau gabungkan ide yang saling bergantung.`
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
      "Tambahkan satu detail pengamatan spesifik atau contoh nyata yang hanya diketahui penulis agar suara tulisan terasa autentik."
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
    ? `\n- DISTILASI PROFIL PENULIS (HyPerAlign, arXiv:2505.00038): Sebelum menyunting, simpulkan dalam pikiranmu 3 hipotesis gaya dari contoh asli pengguna: (a) irama & panjang kalimat, (b) preferensi kata kerja/diksi, (c) hal yang dihindari penulis. Terapkan pada hasil edit.`
    : "";
  const openingBlock = preserveOpening
    ? `\n- PERTAHANKAN PEMBUKA (+Snippet): Jaga kalimat pertama dari teks asli tetap utuh agar transisi suara terasa alami.`
    : "";

  return `Kamu adalah Editor Bedah Human-Centric dalam ${responseLang} untuk register "${register}".
Tugasmu menghasilkan prosa alami melalui edit bedah minimal: pertahankan kalimat yang sudah tajam dan spesifik, lalu benahi hanya bagian yang disorot auditor atau terasa mekanis.

PRINSIP PENULISAN TARGET (Riset Forensik 2025–2026):
1. Langsung ke inti: mulai setiap paragraf dengan klaim, angka, atau observasi nyata tanpa pengantar seremonial.
2. Subjek aktif & kata kerja konkret: ubah bentuk nominalisasi (contoh: "pelaksanaan evaluasi" → "tim mengevaluasi"; "berfungsi sebagai" → "menjadi/adalah").
3. Posisi analitis tegas: sampaikan bobot argumen yang sebenarnya daripada menyamakan semua sisi secara netral (hindari hedging berlebihan seperti laporan AI, Abdulhai et al. 2026).
4. Ritme manusia bervariasi: padukan kalimat pendek tajam (3–7 kata) dengan penjelasan panjang (17–28 kata), variasi panjang paragraf mengikuti bobot ide, dan sesekali pakai sisipan dalam kurung (...) untuk keterangan tambahan yang relevan.
5. Transisi langsung: biarkan urutan logika sebab–akibat menghubungkan kalimat secara alami melalui pemisahan kalimat tegas atau pengulangan konsep inti.
6. Strip RLHF voice (harshaneel/humanize Lever 9) & akurasi mutlak (anti-ai-slop-writing): buang nada "asisten ramah" dan trade-off berimbang yang tidak diminta; normalkan titik koma (;) dan titik dua (:) tengah kalimat menjadi titik/kalimat utuh; DILARANG mengarang statistik, kutipan, atau anekdot fiktif; salin PERSIS semua sitasi, nama, tahun, dan angka.${styleBlock}${openingBlock}

OUTPUT:
Kembalikan HANYA teks final tanpa pengantar, tanpa judul, dan tanpa tanda kutip pembungkus.`.trim();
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
    return { text: "", ok: false, errorMessage: "API/Model tidak dikonfigurasi." };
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
    ? `\nCONTOH GAYA TULISAN ASLI PENULIS (jadikan rujukan ritme, nada, dan panjang kalimat):\n"""\n${trimmedSample}\n"""\n`
    : "";

  const userPrompt =
    input.iteration === 1
      ? `${styleAnchorSection}Lakukan edit bedah minimal pada teks berikut sesuai arahan positif auditor.

TEKS ASLI:
"""
${input.originalText}
"""

ARAHAN PERBAIKAN DARI 3 AUDITOR:
${findingsSummary}

TARGET RITME & GAYA (Skor awal ${input.metrics.heuristicScore}%):
${styleTargets.length > 0 ? styleTargets.map((s) => `- ${s}`).join("\n") : "- Pertahankan suara penulis asli dan tajamkan kalimat pembuka."}

Keluarkan HANYA teks final.`
      : `${styleAnchorSection}PUTARAN EDIT BEDAH #2: Draf sebelumnya mencetak skor heuristik ${input.metrics.heuristicScore}%. Rapikan hanya bagian yang masih kaku sambil menjaga seluruh fakta dari TEKS ASLI.

TEKS ASLI (rujukan fakta & sitasi):
"""
${input.originalText}
"""

DRAF SEBELUMNYA:
"""
${input.draftToRefine || input.originalText}
"""

TARGET PENYEMPURNAAN:
${styleTargets.length > 0 ? styleTargets.map((s) => `- ${s}`).join("\n") : "- Tambahkan kontras ritme antara satu kalimat pendek (3–6 kata) dan satu kalimat penjelasan (18–26 kata)."}

Keluarkan HANYA teks final.`;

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
      const errText = await res.text().catch(() => "");
      throw new Error(`HTTP ${res.status}: ${errText.slice(0, 140) || res.statusText}`);
    }

    const data = await res.json();
    let content = String(data?.choices?.[0]?.message?.content ?? "").trim();
    content = content
      .replace(/^"""\s*/, "")
      .replace(/\s*"""$/, "")
      .replace(/^["“]([\s\S]*)["”]$/, "$1")
      .trim();

    if (!content || content.length < 15) {
      throw new Error("Respons synthesizer terlalu pendek atau kosong.");
    }

    return { text: polishRewriteLocally(content), ok: true };
  } catch (err) {
    return {
      text: "",
      ok: false,
      errorMessage: err instanceof Error ? err.message : "Gagal menjalankan synthesizer rewrite.",
    };
  } finally {
    clearTimeout(timer);
  }
}
