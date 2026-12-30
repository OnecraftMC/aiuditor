import type {
  AuditFinding,
  FactCheckReport,
  HeuristicMetrics,
  LanguageMode,
  RegisterMode,
  RewriteMetricsSnapshot,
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

  // Parenthetical citations like (Sandalow et al. 15-30) or (Smith, 2024)
  const citations = text.match(/\([^()]{3,60}\)/g) || [];
  for (const c of citations) {
    if (/\d|et al\.|sec\.|hlm\.|p\./i.test(c)) {
      facts.add(c.trim());
    }
  }

  // Standalone numbers, decimals, percentages, years (>= 2 digits or with %/x)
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

function buildSynthesizerSystemPrompt(
  register: RegisterMode,
  responseLang: "Bahasa Indonesia" | "English"
): string {
  return `Kamu adalah Editor Akhir Human-Centric (Master Synthesizer) kelas dunia dalam ${responseLang}.
Tugasmu menulis ulang teks pengguna agar LOLOS detektor AI ketat (mode agresif), tanpa terlihat seperti hasil alat parafraser/humanizer otomatis.

PRINSIP UTAMA (berbasis riset forensik teks 2025–2026 & arXiv:2610.18151v1):
1. DILARANG melakukan substitusi sinonim canggung ("disonansi kamus" ala DIPPER/QuillBot). Gunakan kata sederhana yang wajar sesuai register "${register}".
2. DILARANG merusak register (mis. kalimat akademik tiba-tiba menjadi bahasa gaul) dan DILARANG menyisipkan typo buatan atau karakter aneh.
3. WAJIB menyalin 100% kutipan langsung, sitasi dalam kurung (contoh: (Sandalow et al. 15-30)), nama tokoh/lembaga, angka, dan tahun PERSIS seperti teks asli.
4. CIPTAKAN VARIASI RITME ALAMI (Target CV >= 0.45 & Burstiness tinggi):
   - Padukan kalimat pendek yang tajam (4–9 kata) dengan kalimat analitis yang lebih panjang (16–28 kata).
   - Jangan buat tiga kalimat berturut-turut dengan panjang atau pola pembuka yang sama.
   - Pecah kalimat yang berbelit; langsung masuk ke klaim utama tanpa pembuka/penutup seremonial ("Di era digital...", "Dengan demikian...", "Kesimpulannya...", "In conclusion...").
5. HAPUS JEJAK LLM LINTAS BAHASA:
   - Pangkas excess vocabulary (ID: krusial, signifikan, menekankan, menyoroti, pentingnya, inovatif, bukti nyata; EN: delve, underscore, crucial, intricate, tapestry, testament, boast, revolutionize, streamline).
   - Kurangi nominalisasi padat "peN-...-an" dengan mengubahnya menjadi kata kerja aktif yang konkret.
   - Hapus pengulangan pivot "namun" yang mekanis dan hindari penumpukan konjungsi kausal (karena itu / sehingga / akibatnya / oleh sebab itu).
   - Kurangi tanda em-dash (—) berlebih; ganti dengan titik atau koma biasa yang lebih natural.

OUTPUT:
Kembalikan HANYA teks hasil perbaikan final tanpa pengantar, tanpa judul, tanpa tanda kutip pembungkus, dan tanpa penjelasan tambahan.`.trim();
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
          .slice(0, 14)
          .map(
            (f, i) =>
              `${i + 1}. [${f.category}/${f.severity}] "${f.quote}" — ${f.issue} (Saran: ${f.suggestion})`
          )
          .join("\n")
      : "- Tidak ada kutipan spesifik; fokuskan pada peningkatan variasi ritme kalimat dan kealamian diksi.";

  const clicheList =
    input.metrics.clicheHits.length > 0
      ? Array.from(new Set(input.metrics.clicheHits.map((c) => c.phrase)))
          .slice(0, 18)
          .join(", ")
      : "tidak ada";

  const styleIssues: string[] = [];
  if (input.metrics.cvSentenceLength < 0.45) {
    styleIssues.push(
      `CV panjang kalimat terlalu rendah (${input.metrics.cvSentenceLength.toFixed(2)} — target >= 0.45). Variasikan kalimat pendek (4–9 kata) dan panjang (16–28 kata).`
    );
  }
  if (input.metrics.burstinessB < -0.5) {
    styleIssues.push(
      `Burstiness Goh–Barabási rendah (${input.metrics.burstinessB.toFixed(2)} — target lebih mendekati 0 atau positif).`
    );
  }
  if (input.metrics.peNPrefixCount >= 2) {
    styleIssues.push(
      `Nominalisasi peN-...-an muncul ${input.metrics.peNPrefixCount}x — ubah sebagian jadi verba aktif.`
    );
  }
  if (input.metrics.namunPivotCount >= 2) {
    styleIssues.push(
      `Kata "namun" muncul ${input.metrics.namunPivotCount}x — pangkas atau ganti struktur kalimat langsung.`
    );
  }
  if (input.metrics.causalStackCount >= 2) {
    styleIssues.push(
      `Konjungsi kausal (karena itu/sehingga/akibatnya) menumpuk ${input.metrics.causalStackCount}x — pecah jadi kalimat terpisah.`
    );
  }
  if (input.metrics.emDashCount >= 2) {
    styleIssues.push(`Em-dash (—) muncul ${input.metrics.emDashCount}x — ganti dengan koma/titik biasa.`);
  }
  if (input.missingFacts && input.missingFacts.length > 0) {
    styleIssues.push(
      `PERINGATAN FAKTA HILANG: pastikan sitasi/angka berikut KEMBALI muncul persis: ${input.missingFacts.join(", ")}`
    );
  }

  const userPrompt =
    input.iteration === 1
      ? `Tulis ulang teks asli berikut agar lolos uji detektor AI mode agresif dengan tetap menjaga 100% fakta, angka, dan sitasi.

TEKS ASLI:
"""
${input.originalText}
"""

TEMUAN GABUNGAN 3 AUDITOR:
${findingsSummary}

HASIL DETEKTOR HEURISTIK (Skor ${input.metrics.heuristicScore}%):
- Klise/excess vocabulary terdeteksi: ${clicheList}
${styleIssues.length > 0 ? styleIssues.map((s) => `- ${s}`).join("\n") : "- Ritme dasar sudah cukup baik; poles agar makin terasa ditulis manusia."}

Keluarkan HANYA teks perbaikan final.`
      : `INI PUTARAN REVISI #2. Draf perbaikan sebelumnya MASIH terdeteksi ${input.metrics.heuristicScore}% oleh detektor mode agresif.
Lakukan perbaikan terarah agar benar-benar bersih tanpa merusak makna, fakta, atau sitasi dari TEKS ASLI.

TEKS ASLI (rujukan fakta & sitasi):
"""
${input.originalText}
"""

DRAF PERBAIKAN SEBELUMNYA (yang perlu dipoles ulang):
"""
${input.draftToRefine || input.originalText}
"""

SISA MASALAH YANG MASIH TERDETEKSI:
- Klise tersisa: ${clicheList}
${styleIssues.length > 0 ? styleIssues.map((s) => `- ${s}`).join("\n") : "- Masih terasa terlalu rapi/simetris. Buat kalimat jauh lebih bervariasi panjangnya dan lebih langsung."}

Keluarkan HANYA teks perbaikan final.`;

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
        temperature: input.iteration === 1 ? 0.65 : 0.72,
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

    return { text: content, ok: true };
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
