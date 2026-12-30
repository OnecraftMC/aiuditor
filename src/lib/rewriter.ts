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

  const normalizedRewrite = rewrittenText.replace(/\s+/g, " ");
  const missingFacts: string[] = [];
  let preservedCount = 0;

  for (const fact of facts) {
    const normFact = fact.replace(/\s+/g, " ");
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
 * - Removes invisible/zero-width/homoglyph artifacts
 * - Replaces dense em-dash (—/–) usage (>=2) with commas so it doesn't trip rhythm detectors
 * - Normalizes whitespace without changing wording or facts
 */
export function polishRewriteLocally(rawText: string): string {
  let out = sanitizeText(rawText).cleanText.trim();
  const emDashCount = (out.match(/[—–]/g) || []).length;
  if (emDashCount >= 2) {
    // Convert spaced em-dashes carefully to commas
    out = out.replace(/\s*[—–]\s*/g, ", ");
    // Clean accidental double punctuation like ", ." or ",,"
    out = out.replace(/,\s*,+/g, ",").replace(/,\s*\./g, ".");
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
 * Best-of-N candidate tournament combining aggressive heuristic score,
 * leftover clichés, missing citation/number penalty, burstiness rhythm,
 * and length-drift protection.
 */
export function rankRewriteCandidates(
  originalText: string,
  candidates: RewriteCandidate[],
  sensitivity: SensitivityMode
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

    const effCv = metrics.sentenceCount >= 4 ? Math.min(metrics.cvSentenceLength, metrics.robustCv) : metrics.cvSentenceLength;
    const rhythmPenalty =
      metrics.sentenceCount >= 3 && effCv < 0.32
        ? 14
        : metrics.sentenceCount >= 3 && effCv < 0.45
        ? 6
        : 0;

    const factPenalty = factCheck.missingFacts.length * 14;
    const clichePenalty = metrics.clicheHits.length * 7;

    const fitnessPenalty =
      metrics.heuristicScore +
      clichePenalty +
      factPenalty +
      rhythmPenalty +
      lengthDriftPenalty;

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
  if (metrics.clicheHits.length > 0) {
    const unique = Array.from(new Set(metrics.clicheHits.map((c) => c.phrase))).slice(0, 6);
    tips.push(
      `Hapus atau ganti langsung frasa klise ini (jangan diganti sinonim rumit): "${unique.join('", "')}".`
    );
  }
  if (metrics.sentenceCount >= 3 && metrics.cvSentenceLength < 0.42) {
    tips.push(
      `Variasi panjang kalimat masih terlalu rata (CV ${metrics.cvSentenceLength.toFixed(2)}). Sisipkan 1–2 kalimat pendek tegas (3–7 kata) di sebelah kalimat panjang (18–26 kata).`
    );
  }
  if (metrics.peNPrefixCount >= 2) {
    tips.push(
      `Ubah ${metrics.peNPrefixCount} kata nominalisasi "peN-...-an" menjadi kata kerja aktif dengan subjek yang jelas.`
    );
  }
  if (metrics.namunPivotCount >= 2 || metrics.causalStackCount >= 2) {
    tips.push(
      `Pecah rangkaian transisi "namun" (${metrics.namunPivotCount}x) dan "karena itu/sehingga/akibatnya" (${metrics.causalStackCount}x) menjadi kalimat terpisah tanpa konjungsi pembuka.`
    );
  }
  if (remainingFindings.length > 0 && tips.length < 4) {
    const top = remainingFindings[0];
    tips.push(`Audit ulang masih menyorot: "${top.quote}" — ${top.suggestion}`);
  }
  if (tips.length === 0) {
    tips.push(
      "Tambahkan satu detail spesifik atau sudut pandang pribadi yang hanya diketahui penulis agar ritme dan pilihan kata tidak terbaca generik."
    );
  }

  return tips.slice(0, 5);
}

function buildSynthesizerSystemPrompt(
  register: RegisterMode,
  responseLang: "Bahasa Indonesia" | "English"
): string {
  return `Kamu adalah Editor Bedah Human-Centric dalam ${responseLang}.
Tugasmu mengurangi jejak pola LLM dengan EDIT BEDAH minimal — bukan menulis ulang total — karena penulisan ulang menyeluruh (ala DIPPER/parafraser otomatis, arXiv:2610.18151v1) justru menciptakan "sidik jari AI baru".

ATURAN WAJIB (Berdasarkan Riset Forensik 2025–2026):
1. EDIT BEDAH, BUKAN TULIS ULANG TOTAL:
   - Kalimat yang sudah terasa langsung, alami, dan spesifik WAJIB DIPERTAHANKAN.
   - Hanya ubah kalimat yang disorot auditor, berirama monoton, mengandung klise, atau terlalu penuh transisi.
2. LARANGAN SUBSTITUSI KLISE (ANTI-IRONIC EFFECT):
   - JANGAN mengganti satu transisi AI dengan transisi AI lain!
   - Jika menghapus "namun", JANGAN ganti jadi "akan tetapi", "meskipun demikian", "di sisi lain", atau "walaupun demikian". Cukup pisahkan jadi dua kalimat tegas atau langsung mulai dengan fakta kontrasnya.
   - Jika menghapus "krusial / signifikan / crucial / pivotal", JANGAN ganti jadi "vital / esensial / fundamental / indispensable". Hapus kata sifat itu atau sebut angkanya/dampaknya secara konkret.
   - JANGAN melakukan spin sinonim canggung ("disonansi kamus"), jangan merusak register "${register}", dan jangan membuat typo buatan.
3. OPERASI STRUKTUR BAHASA INDONESIA (Hidayat et al., 2026 & BAHTERASIA):
   - Ubah nominalisasi "peN-...-an" menjadi verba aktif yang jelas subjeknya (contoh: "pelaksanaan pemantauan" → "operator memantau").
   - Hapus pembuka/penutup seremonial ("Di era digital...", "Penting untuk dicatat...", "Dengan demikian...", "Kesimpulannya...", "In today's...", "In conclusion...").
   - Pecah tumpukan konjungsi kausal (karena itu / sehingga / akibatnya / oleh sebab itu) menjadi kalimat berdiri sendiri.
4. RITME MANUSIA (Target CV >= 0.45 & Burstiness mendekati 0):
   - Sisipkan minimal 1 kalimat pendek tajam (3–7 kata) di dekat kalimat penjelasan panjang (17–28 kata).
   - Jangan buat dua kalimat berturut-turut diawali kata pertama yang sama.
   - Hindari tanda em-dash (—) berlebih; pakai titik atau koma biasa.
5. INTEGRITAS FAKTA 100%:
   - Salin PERSIS semua sitasi dalam kurung (contoh: (Sandalow et al. 15-30)), nama, tahun, dan angka.

OUTPUT:
Kembalikan HANYA teks hasil edit bedah final tanpa pengantar, tanpa judul, dan tanpa tanda kutip pembungkus.`.trim();
}

export interface SynthesizerInput {
  originalText: string;
  draftToRefine?: string;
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

  const findingsSummary =
    input.findings.length > 0
      ? input.findings
          .slice(0, 12)
          .map(
            (f, i) =>
              `${i + 1}. [${f.category}/${f.severity}] "${f.quote}" — ${f.issue}`
          )
          .join("\n")
      : "- Tidak ada kutipan spesifik; cukup pecah kalimat yang terlalu rata/simetris.";

  const clicheList =
    input.metrics.clicheHits.length > 0
      ? Array.from(new Set(input.metrics.clicheHits.map((c) => c.phrase)))
          .slice(0, 15)
          .join(", ")
      : "tidak ada";

  const styleIssues: string[] = [];
  if (input.metrics.sentenceCount >= 3 && input.metrics.cvSentenceLength < 0.45) {
    styleIssues.push(
      `CV panjang kalimat terlalu datar (${input.metrics.cvSentenceLength.toFixed(2)} — target >= 0.45). Pecah 1 kalimat panjang jadi 1 kalimat sangat pendek (3–7 kata) + sisanya.`
    );
  }
  if (input.metrics.peNPrefixCount >= 2) {
    styleIssues.push(
      `Kurangi nominalisasi peN-...-an (${input.metrics.peNPrefixCount}x) → ubah ke kata kerja aktif.`
    );
  }
  if (input.metrics.namunPivotCount >= 2) {
    styleIssues.push(
      `Hapus pengulangan "namun" (${input.metrics.namunPivotCount}x) → pisah kalimat tanpa menggantinya dengan "akan tetapi/di sisi lain".`
    );
  }
  if (input.metrics.causalStackCount >= 2) {
    styleIssues.push(
      `Pecah tumpukan kausal karena itu/sehingga/akibatnya (${input.metrics.causalStackCount}x) jadi kalimat langsung terpisah.`
    );
  }
  if (input.metrics.emDashCount >= 2) {
    styleIssues.push(`Ganti tanda em-dash (—) yang berulang (${input.metrics.emDashCount}x) dengan koma/titik.`);
  }
  if (input.missingFacts && input.missingFacts.length > 0) {
    styleIssues.push(
      `WAJIB KEMBALIKAN fakta/sitasi yang hilang ini PERSIS: ${input.missingFacts.join(", ")}`
    );
  }

  const userPrompt =
    input.iteration === 1
      ? `Lakukan EDIT BEDAH (pertahankan kalimat yang sudah alami) pada teks berikut agar skor detektor turun tanpa menciptakan gaya parafraser baru.

TEKS ASLI:
"""
${input.originalText}
"""

BAGIAN YANG PERLU DIBEDAH (dari 3 auditor):
${findingsSummary}

DIAGNOSTIK HEURISTIK (Skor ${input.metrics.heuristicScore}%):
- Klise yang wajib dihapus (bukan diganti sinonim klise): ${clicheList}
${styleIssues.length > 0 ? styleIssues.map((s) => `- ${s}`).join("\n") : "- Jaga suara penulis asli, hanya perkuat variasi panjang kalimat."}

Keluarkan HANYA teks final.`
      : `PUTARAN EDIT BEDAH #2: Draf sebelumnya masih mencetak skor heuristik ${input.metrics.heuristicScore}% (belum bersih).
Jangan menulis ulang total. HANYA perbaiki sisa pola di bawah ini dari draf sebelumnya sambil menjaga semua fakta dari TEKS ASLI.

TEKS ASLI (rujukan fakta & sitasi):
"""
${input.originalText}
"""

DRAF SEBELUMNYA:
"""
${input.draftToRefine || input.originalText}
"""

SISA MASALAH SAJA:
- Klise tersisa: ${clicheList}
${styleIssues.length > 0 ? styleIssues.map((s) => `- ${s}`).join("\n") : "- Tambah kontras panjang kalimat: 1 kalimat 3–6 kata di samping kalimat panjang 18–26 kata."}

Keluarkan HANYA teks final.`;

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
        temperature: input.iteration === 1 ? 0.5 : 0.62,
        messages: [
          { role: "system", content: buildSynthesizerSystemPrompt(input.register, responseLang) },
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
