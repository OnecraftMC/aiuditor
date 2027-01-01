import { CATEGORY_LABELS } from "./humanizer-patterns";
import type {
  CategoryId,
  CategoryScore,
  HeuristicMetrics,
  SegmentScore,
  SensitivityMode,
} from "./types";

interface PhraseRule {
  regex: RegExp;
  patternId: number;
  category: CategoryId;
  weight: number;
}

// Expanded phrase rules grounded in:
// - blader/humanizer v5.0.2 & Wikipedia Signs of AI Writing (WP:AISIGNS)
// - Kobak et al. (Science Advances 2025) & Liang et al. (ICML 2024)
// - Kousha & Thelwall (2025/2026) & Juzek & Ward (COLING/BIAS 2025)
// - Juzek (34 languages incl. Indonesian, 2026)
// - Hidayat et al. (LiNGUA 2026) & BAHTERASIA Indonesian LLM corpus studies
const PHRASE_RULES: PhraseRule[] = [
  // A: Staging
  { regex: /\b(bukan hanya|bukan sekadar)\b[^.?!]{1,65}\b(melainkan|tetapi|tapi)\b/gi, patternId: 1, category: "A", weight: 7 },
  { regex: /\bnot (?:just|only|about)\b[^.?!]{1,55}\b(?:but(?:\s+also)?|it'?s about)\b/gi, patternId: 1, category: "A", weight: 7 },
  { regex: /\b(dengan demikian|pada akhirnya|kesimpulannya|itulah kemenangan sebenarnya|renungkan hal itu|let that sink in|that's the real win|in conclusion|ultimately)\b/gi, patternId: 2, category: "A", weight: 5.5 },
  { regex: /\b(pada intinya|apa yang benar-benar penting|at its core|what really matters|the deeper issue)\b/gi, patternId: 3, category: "A", weight: 6 },
  { regex: /\b(di era digital(?:\s+yang terus berkembang pesat)?|di tengah dinamika|di balik semua itu|mari kita bahas|berikut adalah|inilah yang perlu anda ketahui|in today's rapidly evolving|let's dive in|here's the thing|i'm thrilled to announce|excited to announce)\b/gi, patternId: 4, category: "A", weight: 7 },
  { regex: /\b(terdengar mustahil|jangan salah paham|mungkin ada yang berpendapat|di satu sisi[^.?!]{1,40}di sisi lain|some might say|don't get me wrong|i'm not saying)\b/gi, patternId: 5, category: "A", weight: 5.5 },

  // B: Rhythm & Stacked Qualifiers
  { regex: /\b(bisa jadi berpotensi|mungkin berpotensi|berpotensi dapat|could potentially|might arguably|may potentially)\b/gi, patternId: 9, category: "B", weight: 5 },
  { regex: /\b(selain itu|lebih lanjut|namun demikian|oleh karena itu|sehubungan dengan itu|pertama-tama|sebagai tambahan|terlebih lagi|yang jelas|singkatnya|sebaliknya|moreover|furthermore|additionally|in addition|firstly|secondly|certainly|notably|importantly|crucially|essentially|clearly|undoubtedly|indeed|consequently|conversely|specifically)\b/gi, patternId: 7, category: "B", weight: 3.5 },

  // C: Inflation, Excess Vocabulary & Indonesian RLHF Calques
  { regex: /\b(lanskap|krusial|signifikan|menyelami|holistik|sinergi|paradigma|ekosistem yang dinamis|transformasi yang mendalam|komprehensif|inovatif|pentingnya|menyoroti|menekankan|menggarisbawahi|bernuansa|terobosan)\b/gi, patternId: 12, category: "C", weight: 3.8 },
  { regex: /\b(delves?|delving|tapestry|testament|pivotal|crucial|robust|intricate|underscores?|meaningful|landscape|quietly|meticulous(?:ly)?|commendable|boasts?|streamline|revolutionize|revitalize|personalize|emphasize|nuanced?|necessitates?|versatile|noteworthy|interplay|bolster(?:s|ed|ing)?|foster(?:s|ed|ing)?|unveil(?:s|ed|ing)?|heighten(?:s|ed|ing)?|realm|vibrant|leverage(?:s|d|ing)?|facilitate(?:s|d)?|utilize(?:s|d)?|synergy|holistic|beacon|embark(?:s|ed|ing)?|spearhead(?:s|ed)?|curate(?:s|d)?|elevate(?:s|d)?|amplify|harness(?:es|ed)?|catalyst|cornerstone|linchpin|multifaceted|ever-evolving|game-changing|unparalleled|bustling|nestled)\b/gi, patternId: 12, category: "C", weight: 3.5 },
  { regex: /\b(menavigasi tantangan|memanfaatkan potensi besar|mentransformasi|mengadopsi pendekatan(?: yang seimbang)?|bukti nyata komitmen|membuka peluang baru|memperkuat posisi|tonggak penting|mengubah segalanya|tonggak sejarah|era baru|game changer|groundbreaking|transformative|foster(?:ing)? deeper|unlock(?:ing)? potential|navigate(?:s|d)? the complex|embrace(?:s|d)? a balanced)\b/gi, patternId: 13, category: "C", weight: 6 },
  { regex: /\b(saling mengimbangi|memiliki keterkaitan erat|memainkan peran(?: yang)? (?:krusial|penting|vital)|plays? a (?:crucial|pivotal|vital) role|associated with|connected to|linked to)\b/gi, patternId: 14, category: "C", weight: 4.5 },
  { regex: /\b(yang mencerminkan|yang menegaskan|yang menyoroti|yang menggambarkan|highlighting|underscoring|reflecting|symbolizing|showcasing|demonstrating)\b/gi, patternId: 15, category: "C", weight: 4.5 },
  { regex: /\b(efisiensi yang hebat|luar biasa|revolusioner|tak tertandingi|optimal dan berkelanjutan|breathtaking|nestled in the heart of|must-visit|unmatched|seamless(?:ly)?|cutting-edge)\b/gi, patternId: 16, category: "C", weight: 4.8 },
  { regex: /\b(para ahli mengatakan|banyak pakar sepakat|sebagian pengamat menilai|penelitian menunjukkan bahwa|experts say|industry experts say|studies show|observers note)\b/gi, patternId: 17, category: "C", weight: 5 },
  { regex: /\b(berfungsi sebagai|hadir dengan|berdiri sebagai|merupakan bukti nyata|serves as|stands as|stands as a testament|boasts)\b/gi, patternId: 18, category: "C", weight: 4.2 },

  // D: Formatting
  { regex: /\*\*[A-Z][^*]{1,28}:\*\*/g, patternId: 19, category: "D", weight: 4 },
  { regex: /^#{1,4}\s*[\u{1F300}-\u{1FAFF}]/gmu, patternId: 20, category: "D", weight: 5 },

  // E: Leftovers
  { regex: /\b(pertanyaan yang bagus|semoga membantu|tentu! berikut|beri tahu saya jika|great question|i hope this helps|you're absolutely right|let me know if you'd like|certainly! here)\b/gi, patternId: 22, category: "E", weight: 10 },
  { regex: /\b(berdasarkan data pelatihan|sebagai ai|tidak tersedia secara publik|as an ai|as a language model|knowledge cutoff)\b/gi, patternId: 23, category: "E", weight: 10 },
  { regex: /\b(tabel di bawah|bagian ini akan membahas|artikel ini akan mengulas|the table below compares|compiled from)\b/gi, patternId: 25, category: "E", weight: 4 },

  // F: Audience fit & neutrality hedging
  { regex: /\b(seperti yang kita ketahui bersama|sebagaimana diketahui|penting untuk dicatat bahwa|penting untuk diingat|as you know|as we all know|it is important to note that|it is worth noting|important to remember|both sides)\b/gi, patternId: 26, category: "F", weight: 5 },
];

// High-signal excess vocabulary co-occurrence pairs (Kousha & Thelwall 2025/2026)
const EXCESS_PAIRS: Array<{ a: RegExp; b: RegExp; label: string }> = [
  { a: /\bunderscores?\b/i, b: /\bpivotal\b/i, label: "underscore + pivotal" },
  { a: /\bdelv(?:e|es|ed|ing)\b/i, b: /\bintricate\b/i, label: "delve + intricate" },
  { a: /\bdelv(?:e|es|ed|ing)\b/i, b: /\bunderscores?\b/i, label: "delve + underscore" },
  { a: /\btapestry\b/i, b: /\btestament\b/i, label: "tapestry + testament" },
  { a: /\bcrucial\b/i, b: /\bcomprehensive\b/i, label: "crucial + comprehensive" },
  { a: /\bmeticulous(?:ly)?\b/i, b: /\bcommendable\b/i, label: "meticulous + commendable" },
  { a: /\bmenyoroti\b/i, b: /\bkrusial\b/i, label: "menyoroti + krusial" },
  { a: /\bmenekankan\b/i, b: /\bpentingnya\b/i, label: "menekankan + pentingnya" },
  { a: /\bsignifikan\b/i, b: /\bkomprehensif\b/i, label: "signifikan + komprehensif" },
  { a: /\bmenggarisbawahi\b/i, b: /\btransformasi\b/i, label: "menggarisbawahi + transformasi" },
];

const FUNCTION_WORDS = new Set([
  // Indonesian
  "yang", "dan", "di", "ke", "dari", "dengan", "untuk", "pada", "adalah",
  "tidak", "bisa", "dapat", "karena", "namun", "tetapi", "tapi", "akan",
  "telah", "sudah", "ini", "itu", "dalam", "atau", "juga", "sebagai",
  "oleh", "saat", "ketika", "jika", "bila", "agar", "supaya", "sehingga",
  "bahwa", "pun", "nya", "mereka", "kita", "kami", "saya", "anda", "ia",
  "dia", "sebuah", "suatu", "para", "tersebut", "masih", "lebih", "sangat",
  "hanya", "bahkan", "serta", "antara", "tanpa", "melalui", "terhadap",
  // English
  "the", "and", "of", "to", "in", "is", "that", "for", "it", "with", "as",
  "was", "on", "are", "be", "this", "have", "from", "but", "not", "or",
  "by", "an", "at", "which", "we", "they", "you", "he", "she", "their",
  "its", "been", "has", "had", "will", "would", "can", "could", "should",
  "may", "might", "do", "does", "did", "if", "when", "than", "then", "so",
  "about", "into", "over", "after", "under", "between", "through", "during",
]);

const EN_CONTRACTIONS_RE = /\b(?:don't|can't|won't|isn't|aren't|wasn't|weren't|haven't|hasn't|hadn't|didn't|doesn't|couldn't|wouldn't|shouldn't|it's|that's|there's|here's|what's|who's|we're|they're|you're|i'm|i've|we've|they've|you've|i'll|we'll|you'll|they'll|let's)\b/gi;
const ID_PARTICLES_RE = /\b(?:sih|kok|deh|aja|banget|nih|dong|gak|enggak|kayak|bikin|emang|cuma|tuh|yah|kan)\b/gi;

export function detectLanguage(text: string): "id" | "en" {
  const sample = text.toLowerCase();
  const idMarkers = /\b(yang|dan|di|ke|dari|dengan|untuk|pada|adalah|tidak|bisa|karena|namun|akan|telah|ini|itu|dalam)\b/g;
  const enMarkers = /\b(the|and|of|to|in|is|that|for|it|with|as|was|on|are|be|this|have|from|but)\b/g;
  const idCount = (sample.match(idMarkers) || []).length;
  const enCount = (sample.match(enMarkers) || []).length;
  return idCount >= enCount ? "id" : "en";
}

function clamp(value: number, min = 0, max = 100): number {
  return Math.max(min, Math.min(max, value));
}

function tokenizeWords(text: string): string[] {
  return (text.toLowerCase().match(/[\p{L}\p{N}]+/gu) || []).filter(Boolean);
}

/**
 * Turnitin-style continuous prose extractor: skips Markdown headings, fenced code blocks,
 * table rows, and very short bullet labels so non-narrative elements don't skew burstiness.
 */
function extractContinuousProse(text: string): { prose: string; ratio: number } {
  const withoutCode = text.replace(/```[\s\S]*?```/g, " ");
  const lines = withoutCode.split(/\r?\n/);
  const kept: string[] = [];

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      kept.push("");
      continue;
    }
    if (/^#{1,6}\s+/.test(line)) continue;
    if (/^\|.*\|$/.test(line)) continue;
    if (/^[-*_]{3,}$/.test(line)) continue;
    if (/^[-*+•]\s+/.test(line) && tokenizeWords(line).length < 10) continue;
    if (/^\d+[.)]\s+/.test(line) && tokenizeWords(line).length < 8) continue;
    kept.push(line);
  }

  const prose = kept.join("\n").replace(/\n{3,}/g, "\n\n").trim();
  const origWords = Math.max(1, tokenizeWords(text).length);
  const proseWords = tokenizeWords(prose).length;
  if (proseWords < 20 && origWords >= 20) {
    return { prose: text.trim(), ratio: 1 };
  }
  return { prose: prose || text.trim(), ratio: Number(clamp(proseWords / origWords, 0, 1).toFixed(3)) };
}

function splitSentences(text: string): string[] {
  return text
    .replace(/\b(et al|sec|hlm|vol|no|fig|eq|e\.g|i\.e|vs|dr|prof|pp|mr|mrs|ms|dkk)\./gi, "$1\u0000")
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.replace(/\u0000/g, "."))
    .map((s) => s.trim())
    .filter((s) => s.length > 3);
}

function estimateSyllables(word: string): number {
  const w = word.toLowerCase().replace(/[^a-z]/g, "");
  if (w.length <= 3) return 1;
  const cleaned = w.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, "").replace(/^y/, "");
  const matches = cleaned.match(/[aeiouy]{1,2}/g);
  return Math.max(1, matches ? matches.length : 1);
}

function estimateIndonesianSyllables(word: string): number {
  const w = word.toLowerCase().replace(/[^a-z]/g, "");
  if (w.length <= 3) return 1;
  // Diphthongs ai/au/oi/ei count as single nucleus in Indonesian
  const normalized = w.replace(/(?:ai|au|oi|ei)/g, "a");
  const vowels = normalized.match(/[aeiou]+/g);
  return Math.max(1, vowels ? vowels.length : 1);
}

function computeFleschReadingEase(tokens: string[], sentenceCount: number, lang: "id" | "en" = "en"): number {
  if (tokens.length === 0 || sentenceCount === 0) return 0;
  const totalSyllables = tokens.reduce(
    (sum, t) => sum + (lang === "id" ? estimateIndonesianSyllables(t) : estimateSyllables(t)),
    0
  );
  const asl = tokens.length / sentenceCount;
  const asw = totalSyllables / tokens.length;
  // Slightly recalibrated syllable weight for Indonesian agglutinative morphology
  const fre = lang === "id" ? 206.835 - 1.015 * asl - 58.0 * asw : 206.835 - 1.015 * asl - 84.6 * asw;
  return Number(Math.max(-20, Math.min(120, fre)).toFixed(1));
}

function computeMtldOnePass(tokens: string[], threshold = 0.72): number {
  if (tokens.length < 10) return tokens.length;
  let factors = 0;
  let types = new Set<string>();
  let tokenCount = 0;

  for (const token of tokens) {
    tokenCount++;
    types.add(token);
    const ttr = types.size / tokenCount;
    if (ttr <= threshold) {
      factors++;
      types = new Set<string>();
      tokenCount = 0;
    }
  }

  if (tokenCount > 0) {
    const partialTtr = types.size / tokenCount;
    const remainder = (1 - partialTtr) / (1 - threshold);
    factors += Math.max(0, Math.min(1, remainder));
  }

  return factors > 0 ? tokens.length / factors : tokens.length;
}

function computeMtld(tokens: string[]): number {
  if (tokens.length < 20) {
    const unique = new Set(tokens).size;
    return tokens.length > 0 ? Number(((unique / tokens.length) * 60).toFixed(1)) : 0;
  }
  const forward = computeMtldOnePass(tokens);
  const backward = computeMtldOnePass([...tokens].reverse());
  return Number(((forward + backward) / 2).toFixed(1));
}

function computeWordEntropyBits(tokens: string[]): number {
  if (tokens.length === 0) return 0;
  const freq = new Map<string, number>();
  for (const t of tokens) {
    freq.set(t, (freq.get(t) ?? 0) + 1);
  }
  let entropy = 0;
  const n = tokens.length;
  for (const count of freq.values()) {
    const p = count / n;
    entropy -= p * Math.log2(p);
  }
  return Number(entropy.toFixed(3));
}

function computeParagraphCv(text: string): number {
  const paras = text
    .split(/\n\s*\n+/)
    .map((p) => tokenizeWords(p).length)
    .filter((len) => len >= 12);
  if (paras.length < 3) return 0;
  const avg = paras.reduce((a, b) => a + b, 0) / paras.length;
  if (avg <= 0) return 0;
  const variance = paras.reduce((a, b) => a + (b - avg) ** 2, 0) / paras.length;
  return Number((Math.sqrt(variance) / avg).toFixed(3));
}

function computeBasicStats(text: string) {
  const tokens = tokenizeWords(text);
  const wordCount = tokens.length;
  const uniqueCount = new Set(tokens).size;
  const ttr = wordCount > 0 ? Number((uniqueCount / wordCount).toFixed(3)) : 0;

  const sentences = splitSentences(text);
  const sentenceCount = Math.max(1, sentences.length);
  const sentenceLengths = sentences.map((s) => Math.max(1, tokenizeWords(s).length));
  const avg = sentenceLengths.reduce((sum, len) => sum + len, 0) / sentenceLengths.length;
  const variance =
    sentenceLengths.reduce((sum, len) => sum + Math.pow(len - avg, 2), 0) / sentenceLengths.length;
  const stdDev = Math.sqrt(variance);
  const cv = avg > 0 ? Number((stdDev / avg).toFixed(3)) : 0;
  const burstinessB = stdDev + avg > 0 ? Number(((stdDev - avg) / (stdDev + avg)).toFixed(3)) : -1;

  return { tokens, wordCount, ttr, sentences, sentenceCount, sentenceLengths, avg, stdDev, cv, burstinessB };
}

function detectHumanizerArtifacts(
  rawText: string,
  sentences: string[],
  sentenceLengths: number[]
): { score: number; artifacts: string[] } {
  const artifacts: string[] = [];
  let score = 0;

  // 1. Punctuation spacing anomalies (e.g. "word ,", "word .", missing space after period)
  const spaceBeforePunct = (rawText.match(/[a-zA-Z]\s+[,.;!?]/g) || []).length;
  const missingSpaceAfterPeriod = (rawText.match(/[a-z]{3}\.[A-Z][a-z]{2}/g) || []).length;
  if (spaceBeforePunct >= 2 || missingSpaceAfterPeriod >= 2) {
    score += 22;
    artifacts.push(
      `Punctuation spacing anomalies (${spaceBeforePunct + missingSpaceAfterPeriod} hits — bypasser/injector artifact).`
    );
  }

  // 2. Choppy single-clause splitting (Ghost AI / naive burstiness injection artifact)
  if (sentences.length >= 6) {
    const shortRun = sentenceLengths.filter((l) => l >= 3 && l <= 8).length;
    const shortRatio = shortRun / sentences.length;
    if (shortRatio >= 0.55 && sentenceLengths.every((l) => l <= 18)) {
      score += 24;
      artifacts.push(
        `Monotonous choppy sentence splitting (${Math.round(shortRatio * 100)}% of sentences ≤8 words).`
      );
    }
  }

  // 3. Lowercase sentence starts (casualizer/paraphraser punctuation drop)
  const lowercaseStarts = sentences.filter((s, idx) => idx > 0 && /^[a-z]/.test(s)).length;
  if (lowercaseStarts >= 2) {
    score += 18;
    artifacts.push(`${lowercaseStarts} sentences start with a lowercase letter after a period.`);
  }

  // 4. Placeholder / garbled artifacts documented by DAMAGE 2025
  if (/\(\?{3,}\)/.test(rawText)) {
    score += 35;
    artifacts.push("Contains garbled '(???)' artifact typical of broken humanizer tools.");
  }

  // 5. Sudden readability drop across paragraphs (register shift artifact)
  const paras = rawText
    .split(/\n\s*\n+/)
    .map((p) => p.trim())
    .filter((p) => tokenizeWords(p).length >= 25);
  if (paras.length >= 2) {
    const lang = detectLanguage(rawText);
    const freValues = paras.map((p) => {
      const s = computeBasicStats(p);
      return computeFleschReadingEase(s.tokens, s.sentenceCount, lang);
    });
    const spread = Math.max(...freValues) - Math.min(...freValues);
    if (spread >= 42) {
      score += 20;
      artifacts.push(
        `Sharp readability jump across paragraphs (${spread.toFixed(0)}-point FRE spread — inconsistent paraphrasing signal).`
      );
    }
  }

  return { score: Math.round(clamp(score)), artifacts };
}

function scoreTextChunk(chunkText: string, sensitivity: SensitivityMode): {
  score: number;
  cv: number;
  ttr: number;
  hitCount: number;
} {
  const stats = computeBasicStats(chunkText);
  let weight = 0;
  let hits = 0;
  const cats = new Set<CategoryId>();

  for (const rule of PHRASE_RULES) {
    const matches = chunkText.match(rule.regex);
    if (matches) {
      hits += matches.length;
      weight += matches.length * rule.weight;
      cats.add(rule.category);
    }
  }

  const lengthScale = Math.max(0.65, Math.min(1.5, 130 / Math.max(45, stats.wordCount)));
  const uniformityPenalty =
    stats.sentenceCount >= 3 && stats.cv < 0.22
      ? 16
      : stats.sentenceCount >= 3 && stats.cv < 0.35
      ? 8
      : 0;
  const cooccurrenceBonus = cats.size >= 3 ? (cats.size - 2) * 5 : 0;
  const base = weight * 1.75 * lengthScale + uniformityPenalty + cooccurrenceBonus;

  let adjusted = base;
  if (sensitivity === "agresif") {
    adjusted = base * 1.25 + (hits > 0 ? 8 : 0);
  } else if (sensitivity === "ekstra_aman") {
    adjusted = base * 0.85;
  }

  return { score: Math.round(clamp(adjusted)), cv: stats.cv, ttr: stats.ttr, hitCount: hits };
}

function segmentThresholds(sensitivity: SensitivityMode): { aiCut: number; mixCut: number } {
  if (sensitivity === "agresif") return { aiCut: 45, mixCut: 18 };
  if (sensitivity === "ekstra_aman") return { aiCut: 70, mixCut: 38 };
  return { aiCut: 60, mixCut: 30 };
}

/**
 * Overlapping sentence-window segmentation (6 sentences, stride 3) modeled on Turnitin AIW
 * (5-10 overlapping sentences) when enough sentences exist; word-window fallback otherwise.
 */
function computeSegmentScores(proseText: string, sensitivity: SensitivityMode): SegmentScore[] {
  const sentences = splitSentences(proseText);
  const rawWords = proseText.split(/\s+/).filter(Boolean);
  const totalWords = rawWords.length;
  const { aiCut, mixCut } = segmentThresholds(sensitivity);

  if (sentences.length >= 8) {
    const SENT_WINDOW = 6;
    const SENT_STRIDE = 3;
    const segments: SegmentScore[] = [];
    let sStart = 0;
    let runningWord = 1;
    let idx = 1;

    while (sStart < sentences.length) {
      const sEnd = Math.min(sentences.length, sStart + SENT_WINDOW);
      const sliceSentences = sentences.slice(sStart, sEnd);
      if (sliceSentences.length < 3 && segments.length > 0) break;

      const chunk = sliceSentences.join(" ");
      const chunkWords = chunk.split(/\s+/).filter(Boolean);
      const res = scoreTextChunk(chunk, sensitivity);
      const label: SegmentScore["label"] =
        res.score >= aiCut ? "Pola AI" : res.score >= mixCut ? "Campuran" : "Alami";

      segments.push({
        index: idx++,
        startWord: runningWord,
        endWord: runningWord + chunkWords.length - 1,
        wordCount: chunkWords.length,
        score: res.score,
        cv: res.cv,
        ttr: res.ttr,
        hitCount: res.hitCount,
        label,
        preview: chunkWords.slice(0, 12).join(" ") + (chunkWords.length > 12 ? "…" : ""),
        sentenceRange: `Sentences ${sStart + 1}–${sEnd}`,
      });

      if (sEnd >= sentences.length) break;
      const strideWords = sentences.slice(sStart, sStart + SENT_STRIDE).join(" ").split(/\s+/).filter(Boolean).length;
      runningWord += strideWords;
      sStart += SENT_STRIDE;
    }
    return segments;
  }

  // Fallback for shorter texts (<8 sentences)
  if (totalWords <= 240) {
    const res = scoreTextChunk(proseText, sensitivity);
    const label: SegmentScore["label"] =
      res.score >= aiCut ? "Pola AI" : res.score >= mixCut ? "Campuran" : "Alami";
    return [
      {
        index: 1,
        startWord: 1,
        endWord: totalWords,
        wordCount: totalWords,
        score: res.score,
        cv: res.cv,
        ttr: res.ttr,
        hitCount: res.hitCount,
        label,
        preview: rawWords.slice(0, 14).join(" ") + (totalWords > 14 ? "…" : ""),
        sentenceRange: `Sentences 1–${Math.max(1, sentences.length)}`,
      },
    ];
  }

  const WINDOW = 200;
  const STRIDE = 100;
  const segments: SegmentScore[] = [];
  let start = 0;
  let idx = 1;
  while (start < totalWords) {
    const end = Math.min(totalWords, start + WINDOW);
    const slice = rawWords.slice(start, end);
    if (slice.length < 40 && segments.length > 0) break;

    const chunk = slice.join(" ");
    const res = scoreTextChunk(chunk, sensitivity);
    const label: SegmentScore["label"] =
      res.score >= aiCut ? "Pola AI" : res.score >= mixCut ? "Campuran" : "Alami";

    segments.push({
      index: idx++,
      startWord: start + 1,
      endWord: end,
      wordCount: slice.length,
      score: res.score,
      cv: res.cv,
      ttr: res.ttr,
      hitCount: res.hitCount,
      label,
      preview: slice.slice(0, 12).join(" ") + (slice.length > 12 ? "…" : ""),
    });

    if (end >= totalWords) break;
    start += STRIDE;
  }

  return segments;
}

function computeMedian(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

function computeRobustCv(lengths: number[]): number {
  if (lengths.length === 0) return 0;
  if (lengths.length < 4) {
    const avg = lengths.reduce((a, b) => a + b, 0) / lengths.length;
    if (avg <= 0) return 0;
    const variance = lengths.reduce((a, b) => a + (b - avg) ** 2, 0) / lengths.length;
    return Number((Math.sqrt(variance) / avg).toFixed(3));
  }
  const sorted = [...lengths].sort((a, b) => a - b);
  const trimmed = sorted.slice(0, sorted.length - 1);
  const avg = trimmed.reduce((a, b) => a + b, 0) / trimmed.length;
  if (avg <= 0) return 0;
  const variance = trimmed.reduce((a, b) => a + (b - avg) ** 2, 0) / trimmed.length;
  return Number((Math.sqrt(variance) / avg).toFixed(3));
}

const REPORTING_VERB_RE =
  /\b(mencatat|diperkirakan|menunjukkan|mencapai|berasal dari|naik|meningkat|lonjakannya|terkonsentrasi|perlu dibaca|mempercepat|memaksimalkan|mengindikasikan|ditemukan|dilaporkan|noted|estimated|projected|reached|indicates|shows|demonstrates|highlights|suggests|reported|concentrated|accelerated|optimizes)\b/i;

const DATA_SIGNAL_RE =
  /(\d+(?:[.,]\d+)?\s*(?:miliar|juta|ribu|%|TWh|GW|MW|GWh|liter|ton|kali|tahun)?|\b20\d{2}\b|\([^()]*\d+[^()]*\)|et al\.)/i;

function computeFactualReportDensity(sentences: string[]): number {
  if (sentences.length === 0) return 0;
  let flagged = 0;
  for (const s of sentences) {
    const hasReporting = REPORTING_VERB_RE.test(s);
    const hasData = DATA_SIGNAL_RE.test(s);
    if (hasReporting && hasData) {
      flagged++;
    } else if (hasData && (s.match(/\d+/g) || []).length >= 2) {
      flagged += 0.7;
    } else if (hasReporting && /\b(juga|sekitar|hampir|lebih|antara lain|untuk)\b/i.test(s)) {
      flagged += 0.5;
    }
  }
  return Number(clamp(flagged / sentences.length, 0, 1).toFixed(3));
}

export function runHeuristics(cleanText: string, sensitivity: SensitivityMode = "standar"): HeuristicMetrics {
  const trimmed = cleanText.trim();
  const { prose, ratio: proseFilteredRatio } = extractContinuousProse(trimmed);

  const {
    tokens,
    wordCount,
    ttr,
    sentences,
    sentenceCount,
    sentenceLengths,
    avg: avgSentenceLength,
    stdDev: burstinessStdDev,
    cv: cvSentenceLength,
    burstinessB,
  } = computeBasicStats(prose);

  const medianSentenceLength = Number(computeMedian(sentenceLengths).toFixed(1));
  const robustCv = computeRobustCv(sentenceLengths);
  const factualReportDensity = computeFactualReportDensity(sentences);

  const mtld = computeMtld(tokens);
  const wordEntropyBits = computeWordEntropyBits(tokens);
  const paragraphCv = computeParagraphCv(prose);
  const detectedLang = detectLanguage(prose);
  const fleschReadingEase = computeFleschReadingEase(tokens, sentenceCount, detectedLang);

  // Deep syntax & lexical length markers (Liu 2026 & Paneru 2026)
  const questionMarks = (prose.match(/\?/g) || []).length;
  const parentheticals = (prose.match(/\([^)]{2,}\)/g) || []).length;
  const questionMarkRate = wordCount > 0 ? Number(((questionMarks / wordCount) * 100).toFixed(2)) : 0;
  const parentheticalRate = wordCount > 0 ? Number(((parentheticals / wordCount) * 100).toFixed(2)) : 0;

  const shortWords = tokens.filter((t) => t.length <= 5).length;
  const shortWordRatio = wordCount > 0 ? Number((shortWords / wordCount).toFixed(3)) : 0;
  const totalChars = tokens.reduce((sum, t) => sum + t.length, 0);
  const avgWordLength = wordCount > 0 ? Number((totalChars / wordCount).toFixed(2)) : 0;
  const contractions = (prose.match(EN_CONTRACTIONS_RE) || []).length;
  const contractionRate = wordCount > 0 ? Number(((contractions / wordCount) * 100).toFixed(2)) : 0;
  const idParticles = (prose.match(ID_PARTICLES_RE) || []).length;
  const indonesianParticleRate = wordCount > 0 ? Number(((idParticles / wordCount) * 100).toFixed(2)) : 0;

  let functionWordCount = 0;
  for (const t of tokens) {
    if (FUNCTION_WORDS.has(t)) functionWordCount++;
  }
  const contentWordCount = Math.max(0, wordCount - functionWordCount);
  const contentFunctionRatio =
    functionWordCount > 0 ? Number((contentWordCount / functionWordCount).toFixed(2)) : contentWordCount;

  // Indonesian-specific research signals (Hidayat et al. 2026 & BAHTERASIA)
  const peNPrefixCount = (prose.match(/\bpe[mnrgn][a-z]{3,}an\b/gi) || []).length;
  const namunPivotCount = (prose.match(/\bnamun\b/gi) || []).length;
  const causalStackCount = (prose.match(/\b(karena itu|sehingga|akibatnya|oleh sebab itu)\b/gi) || []).length;

  // Repeated consecutive sentence openings
  let repeatedOpeners = 0;
  for (let i = 1; i < sentences.length; i++) {
    const prevFirst = sentences[i - 1].toLowerCase().replace(/^[^a-z0-9]+/, "").split(/\s+/)[0];
    const currFirst = sentences[i].toLowerCase().replace(/^[^a-z0-9]+/, "").split(/\s+/)[0];
    if (prevFirst && currFirst && prevFirst === currFirst && prevFirst.length > 2) {
      repeatedOpeners++;
    }
  }

  const emDashCount = (trimmed.match(/[—–]{1}|--/g) || []).length;
  // v4.0 punctuation tells (harshaneel/humanize Lever 8 & jalaalrd/anti-ai-slop-writing)
  const semicolonCount = (prose.match(/;/g) || []).length;
  const midColonCount = (prose.match(/[a-z]{2,}:\s+[a-z]/g) || []).length;
  const exclamationCount = (prose.match(/!/g) || []).length;
  const ellipsisCount = (prose.match(/\.{3,}|…/g) || []).length;
  const hashtagStackCount = (trimmed.match(/(?:#\w+\s+){2,}#\w+/g) || []).length;
  // Lever 2 burstiness rule: runs of 3 consecutive sentences within 5 words of each other
  let consecutiveUniformRuns = 0;
  for (let i = 2; i < sentenceLengths.length; i++) {
    const trio = [sentenceLengths[i - 2], sentenceLengths[i - 1], sentenceLengths[i]];
    if (Math.max(...trio) - Math.min(...trio) <= 5) {
      consecutiveUniformRuns++;
    }
  }
  const idPassive = (prose.match(/\bdi[a-z]{3,}(?:kan|i)?\b/gi) || []).length;
  const enPassive = (prose.match(/\b(is|are|was|were|been)\s+[a-z]+ed\b/gi) || []).length;
  const passiveRatio = clamp((idPassive + enPassive) / Math.max(1, wordCount), 0, 1);

  const clicheHits: HeuristicMetrics["clicheHits"] = [];
  const categoryBuckets: Record<CategoryId, { weight: number; hits: number }> = {
    A: { weight: 0, hits: 0 },
    B: { weight: 0, hits: 0 },
    C: { weight: 0, hits: 0 },
    D: { weight: 0, hits: 0 },
    E: { weight: 0, hits: 0 },
    F: { weight: 0, hits: 0 },
  };

  for (const rule of PHRASE_RULES) {
    const matches = trimmed.match(rule.regex);
    if (matches) {
      for (const m of matches) {
        clicheHits.push({
          phrase: m.trim(),
          patternId: rule.patternId,
          category: rule.category,
        });
        categoryBuckets[rule.category].weight += rule.weight;
        categoryBuckets[rule.category].hits += 1;
      }
    }
  }

  // Excess vocabulary co-occurrence pairs (Kousha & Thelwall 2025/2026)
  const excessPairHits: string[] = [];
  for (const pair of EXCESS_PAIRS) {
    if (pair.a.test(trimmed) && pair.b.test(trimmed)) {
      excessPairHits.push(pair.label);
      categoryBuckets.C.weight += 6;
      categoryBuckets.C.hits += 1;
    }
  }

  // Humanizer / bypasser local artifacts (DAMAGE 2025 & Paneru 2026)
  const { score: humanizerArtifactScore, artifacts: humanizerArtifacts } =
    detectHumanizerArtifacts(trimmed, sentences, sentenceLengths);

  const isAggressive = sensitivity === "agresif";
  const isExtraSafe = sensitivity === "ekstra_aman";
  const effectiveCv = isAggressive && sentenceCount >= 4 ? Math.min(cvSentenceLength, robustCv) : cvSentenceLength;

  // Rhythm & burstiness signals
  if (sentenceCount >= 3 && effectiveCv < 0.22) {
    categoryBuckets.B.weight += isAggressive ? 18 : isExtraSafe ? 10 : 14;
    categoryBuckets.B.hits += 1;
  } else if (sentenceCount >= 3 && effectiveCv < 0.32) {
    categoryBuckets.B.weight += isAggressive ? 12 : isExtraSafe ? 4 : 7;
    categoryBuckets.B.hits += 1;
  } else if (isAggressive && sentenceCount >= 3 && effectiveCv < 0.45) {
    categoryBuckets.B.weight += 6;
    categoryBuckets.B.hits += 1;
  }

  // Uniform paragraph length penalty (when >= 3 substantive paragraphs)
  if (paragraphCv > 0 && paragraphCv < 0.18) {
    categoryBuckets.A.weight += isAggressive ? 8 : isExtraSafe ? 3 : 5;
    categoryBuckets.A.hits += 1;
  }

  // Deep-syntax & word-length uniformity bonus (only when text is long enough & no questions)
  if (wordCount >= 120 && questionMarks === 0 && parentheticals === 0 && shortWordRatio < 0.50 && avgWordLength >= 5.6) {
    categoryBuckets.B.weight += isAggressive ? 7 : isExtraSafe ? 2 : 4;
    categoryBuckets.B.hits += 1;
  }

  // Factual-report density fingerprint
  const factualDensityThreshold = isAggressive ? 0.5 : isExtraSafe ? 0.72 : 0.65;
  if (sentenceCount >= 3 && factualReportDensity >= factualDensityThreshold) {
    const denseBonus = factualReportDensity >= 0.75 ? 14 : 9;
    categoryBuckets.C.weight += isAggressive ? denseBonus : isExtraSafe ? Math.round(denseBonus * 0.45) : Math.round(denseBonus * 0.65);
    categoryBuckets.C.hits += 1;
  }

  if (sentenceCount >= 3 && burstinessB < (isAggressive ? -0.5 : isExtraSafe ? -0.72 : -0.65)) {
    categoryBuckets.B.weight += isAggressive ? 11 : isExtraSafe ? 5 : 8;
    categoryBuckets.B.hits += 1;
  }
  if (repeatedOpeners > 0) {
    categoryBuckets.B.weight += repeatedOpeners * (isAggressive ? 7 : isExtraSafe ? 3.5 : 5);
    categoryBuckets.B.hits += repeatedOpeners;
  }
  if (emDashCount >= (isAggressive ? 2 : isExtraSafe ? 4 : 3)) {
    categoryBuckets.B.weight += emDashCount * (isAggressive ? 3.5 : isExtraSafe ? 1.5 : 2.5);
    categoryBuckets.B.hits += 1;
  }
  // Lever 8: semicolons & mid-sentence colons (harshaneel/humanize)
  if (semicolonCount >= (isAggressive ? 2 : isExtraSafe ? 4 : 3)) {
    categoryBuckets.B.weight += semicolonCount * (isAggressive ? 2.5 : 1.5);
    categoryBuckets.B.hits += 1;
  }
  if (midColonCount >= (isAggressive ? 2 : isExtraSafe ? 4 : 3)) {
    categoryBuckets.B.weight += midColonCount * (isAggressive ? 2.5 : 1.5);
    categoryBuckets.B.hits += 1;
  }
  // Lever 2: 3 consecutive sentences within 5 words of each other
  if (consecutiveUniformRuns > 0) {
    categoryBuckets.B.weight += Math.min(12, consecutiveUniformRuns * (isAggressive ? 3.5 : 2));
    categoryBuckets.B.hits += 1;
  }
  // Anti-slop formatting tells (jalaalrd/anti-ai-slop-writing)
  if (hashtagStackCount > 0 || exclamationCount >= (isAggressive ? 4 : 6) || ellipsisCount >= (isAggressive ? 3 : 5)) {
    categoryBuckets.D.weight += (hashtagStackCount * 5) + (exclamationCount >= 4 ? 3 : 0) + (ellipsisCount >= 3 ? 3 : 0);
    categoryBuckets.D.hits += 1;
  }
  if (passiveRatio > (isAggressive ? 0.065 : isExtraSafe ? 0.12 : 0.09)) {
    categoryBuckets.B.weight += isAggressive ? 7.5 : isExtraSafe ? 3 : 5;
    categoryBuckets.B.hits += 1;
  }
  // Indonesian nominalization / pivot clustering
  if (wordCount >= (isAggressive ? 45 : 80) && peNPrefixCount / wordCount > (isAggressive ? 0.025 : isExtraSafe ? 0.045 : 0.035)) {
    categoryBuckets.C.weight += isAggressive ? 8 : isExtraSafe ? 3 : 5;
    categoryBuckets.C.hits += 1;
  }
  if (wordCount >= (isAggressive ? 45 : 80) && namunPivotCount >= (isAggressive ? 2 : isExtraSafe ? 4 : 3)) {
    categoryBuckets.B.weight += isAggressive ? 8 : isExtraSafe ? 3 : 5;
    categoryBuckets.B.hits += 1;
  }
  if (wordCount >= (isAggressive ? 45 : 80) && causalStackCount >= (isAggressive ? 2 : isExtraSafe ? 4 : 3)) {
    categoryBuckets.B.weight += isAggressive ? 8 : isExtraSafe ? 3 : 5;
    categoryBuckets.B.hits += 1;
  }
  if (isAggressive && sentenceCount >= 3 && avgSentenceLength >= 20 && avgSentenceLength <= 29 && effectiveCv < 0.45) {
    categoryBuckets.B.weight += 6;
    categoryBuckets.B.hits += 1;
  }

  const cooccurrenceCategories = Object.values(categoryBuckets).filter((b) => b.hits > 0).length;
  const cooccurrenceBonus = isAggressive
    ? cooccurrenceCategories >= 2
      ? (cooccurrenceCategories - 1) * 7.5
      : 0
    : isExtraSafe
    ? cooccurrenceCategories >= 3
      ? (cooccurrenceCategories - 2) * 4.5
      : 0
    : cooccurrenceCategories >= 3
    ? (cooccurrenceCategories - 2) * 5.5
    : 0;

  const lengthScale = isAggressive
    ? Math.max(0.75, Math.min(1.6, 145 / Math.max(40, wordCount)))
    : isExtraSafe
    ? Math.max(0.6, Math.min(1.25, 115 / Math.max(55, wordCount)))
    : Math.max(0.65, Math.min(1.45, 130 / Math.max(45, wordCount)));

  const catMultiplier = isAggressive ? 3.5 : isExtraSafe ? 2.4 : 2.9;
  const categoryScores: CategoryScore[] = (["A", "B", "C", "D", "E", "F"] as CategoryId[]).map(
    (cat) => ({
      category: cat,
      label: CATEGORY_LABELS[cat],
      score: Math.round(clamp(categoryBuckets[cat].weight * catMultiplier * lengthScale)),
      hitCount: categoryBuckets[cat].hits,
    })
  );

  const totalRawWeight = Object.values(categoryBuckets).reduce((acc, b) => acc + b.weight, 0);
  const uniformityPenalty = isAggressive
    ? sentenceCount >= 3 && effectiveCv < 0.22
      ? 18
      : sentenceCount >= 3 && effectiveCv < 0.34
      ? 12
      : sentenceCount >= 3 && effectiveCv < 0.45
      ? 6
      : 0
    : isExtraSafe
    ? sentenceCount >= 3 && effectiveCv < 0.2
      ? 10
      : 0
    : sentenceCount >= 3 && effectiveCv < 0.22
    ? 14
    : sentenceCount >= 3 && effectiveCv < 0.35
    ? 6
    : 0;

  const factualReportPenalty =
    sentenceCount >= 3 && factualReportDensity >= factualDensityThreshold
      ? isAggressive
        ? Math.round(factualReportDensity * 20)
        : isExtraSafe
        ? Math.round(factualReportDensity * 6)
        : Math.round(factualReportDensity * 10)
      : 0;

  const mtldPenalty = isAggressive
    ? wordCount >= 60 && mtld > 0 && mtld < 52
      ? 10
      : 0
    : isExtraSafe
    ? wordCount >= 120 && mtld > 0 && mtld < 36
      ? 5
      : 0
    : wordCount >= 100 && mtld > 0 && mtld < 42
    ? 7
    : 0;

  const singleHitFloor = isAggressive && clicheHits.length > 0 ? Math.min(12, clicheHits.length * 4) : 0;
  const pairBonus = excessPairHits.length * (isAggressive ? 7 : isExtraSafe ? 3 : 5);

  const rawMultiplier = isAggressive ? 2.15 : isExtraSafe ? 1.45 : 1.75;
  const rawScore =
    totalRawWeight * rawMultiplier * lengthScale +
    uniformityPenalty +
    cooccurrenceBonus +
    mtldPenalty +
    singleHitFloor +
    pairBonus +
    factualReportPenalty;

  const segments = computeSegmentScores(prose, sensitivity);

  return {
    heuristicScore: Math.round(clamp(rawScore)),
    wordCount,
    sentenceCount,
    avgSentenceLength: Number(avgSentenceLength.toFixed(1)),
    burstinessStdDev: Number(burstinessStdDev.toFixed(1)),
    cvSentenceLength,
    robustCv,
    medianSentenceLength,
    factualReportDensity,
    burstinessB,
    ttr,
    mtld,
    wordEntropyBits,
    contentFunctionRatio,
    cooccurrenceCategories,
    clicheHits,
    emDashCount,
    repeatedOpeners,
    passiveRatio: Number(passiveRatio.toFixed(3)),
    peNPrefixCount,
    namunPivotCount,
    causalStackCount,
    questionMarkRate,
    parentheticalRate,
    shortWordRatio,
    avgWordLength,
    contractionRate,
    indonesianParticleRate,
    fleschReadingEase,
    paragraphCv,
    excessPairHits,
    humanizerArtifactScore,
    humanizerArtifacts,
    semicolonCount,
    midColonCount,
    exclamationCount,
    ellipsisCount,
    hashtagStackCount,
    consecutiveUniformRuns,
    proseFilteredRatio,
    categoryScores,
    segments,
  };
}
