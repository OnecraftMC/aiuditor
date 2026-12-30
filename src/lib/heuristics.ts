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
// - Kobak et al. (Science Advances 2025) & Juzek (34 languages, May 2026)
// - Hidayat et al. (LiNGUA 2026) & BAHTERASIA Indonesian LLM corpus studies
// Note: Single viral words like "delve" or isolated em-dashes carry lower
// standalone weight; co-occurrence across categories drives stronger signal.
const PHRASE_RULES: PhraseRule[] = [
  // A: Staging
  { regex: /\b(bukan hanya|bukan sekadar)\b[^.?!]{1,65}\b(melainkan|tetapi|tapi)\b/gi, patternId: 1, category: "A", weight: 7 },
  { regex: /\bnot (?:just|only)\b[^.?!]{1,55}\bbut(?:\s+also)?\b/gi, patternId: 1, category: "A", weight: 7 },
  { regex: /\b(dengan demikian|pada akhirnya|kesimpulannya|itulah kemenangan sebenarnya|renungkan hal itu|let that sink in|that's the real win|in conclusion|ultimately)\b/gi, patternId: 2, category: "A", weight: 5.5 },
  { regex: /\b(pada intinya|apa yang benar-benar penting|at its core|what really matters|the deeper issue)\b/gi, patternId: 3, category: "A", weight: 6 },
  { regex: /\b(di era digital(?:\s+yang terus berkembang pesat)?|di balik semua itu|mari kita bahas|berikut adalah|inilah yang perlu anda ketahui|in today's rapidly evolving|let's dive in|here's the thing|i'm thrilled to announce|excited to announce)\b/gi, patternId: 4, category: "A", weight: 7 },
  { regex: /\b(terdengar mustahil|jangan salah paham|mungkin ada yang berpendapat|di satu sisi[^.?!]{1,40}di sisi lain|some might say|don't get me wrong|i'm not saying)\b/gi, patternId: 5, category: "A", weight: 5.5 },

  // B: Rhythm & Stacked Qualifiers
  { regex: /\b(bisa jadi berpotensi|mungkin berpotensi|berpotensi dapat|could potentially|might arguably|may potentially)\b/gi, patternId: 9, category: "B", weight: 5 },
  { regex: /\b(selain itu|lebih lanjut|namun demikian|oleh karena itu|sehubungan dengan itu|moreover|furthermore|additionally|in addition)\b/gi, patternId: 7, category: "B", weight: 3.5 },

  // C: Inflation, Excess Vocabulary & Indonesian RLHF Calques
  { regex: /\b(lanskap|krusial|signifikan|menyelami|holistik|sinergi|paradigma|ekosistem yang dinamis|transformasi yang mendalam|komprehensif|inovatif|pentingnya|menyoroti|menekankan)\b/gi, patternId: 12, category: "C", weight: 3.8 },
  { regex: /\b(delves?|tapestry|testament|pivotal|crucial|robust|intricate|underscores?|meaningful|landscape|quietly|meticulous|commendable|boasts?|streamline|revolutionize|emphasize)\b/gi, patternId: 12, category: "C", weight: 3.5 },
  { regex: /\b(menavigasi tantangan|memanfaatkan potensi besar|mentransformasi|mengadopsi pendekatan(?: yang seimbang)?|bukti nyata komitmen|tonggak penting|mengubah segalanya|tonggak sejarah|era baru|game changer|groundbreaking|transformative|foster(?:ing)? deeper|unlock(?:ing)? potential|navigate(?:s|d)? the complex|embrace(?:s|d)? a balanced)\b/gi, patternId: 13, category: "C", weight: 6 },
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

  // F: Audience fit
  { regex: /\b(seperti yang kita ketahui bersama|sebagaimana diketahui|penting untuk dicatat bahwa|as you know|as we all know|it is important to note that)\b/gi, patternId: 26, category: "F", weight: 5 },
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

function splitSentences(text: string): string[] {
  return text
    .replace(/\b(et al|sec|hlm|vol|no|fig|eq|e\.g|i\.e|vs|dr|prof|pp|mr|mrs|ms|dkk)\./gi, "$1\u0000")
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.replace(/\u0000/g, "."))
    .map((s) => s.trim())
    .filter((s) => s.length > 3);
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

  return { tokens, wordCount, ttr, sentences, sentenceCount, avg, stdDev, cv, burstinessB };
}

function scoreTextChunk(chunkText: string): {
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
  const score = Math.round(clamp(weight * 1.75 * lengthScale + uniformityPenalty + cooccurrenceBonus));

  return { score, cv: stats.cv, ttr: stats.ttr, hitCount: hits };
}

function computeSegmentScores(rawWords: string[], sensitivity: SensitivityMode): SegmentScore[] {
  const totalWords = rawWords.length;
  const WINDOW = 200;
  const STRIDE = 100;

  if (totalWords <= 240) {
    const chunk = rawWords.join(" ");
    const res = scoreTextChunk(chunk);
    const segScore = sensitivity === "agresif" ? Math.round(clamp(res.score * 1.28 + (res.hitCount > 0 ? 8 : 0))) : res.score;
    const aiCut = sensitivity === "agresif" ? 45 : 60;
    const mixCut = sensitivity === "agresif" ? 18 : 30;
    const label: SegmentScore["label"] =
      segScore >= aiCut ? "Pola AI" : segScore >= mixCut ? "Campuran" : "Alami";
    return [
      {
        index: 1,
        startWord: 1,
        endWord: totalWords,
        wordCount: totalWords,
        score: segScore,
        cv: res.cv,
        ttr: res.ttr,
        hitCount: res.hitCount,
        label,
        preview: rawWords.slice(0, 14).join(" ") + (totalWords > 14 ? "…" : ""),
      },
    ];
  }

  const segments: SegmentScore[] = [];
  let start = 0;
  let idx = 1;
  while (start < totalWords) {
    const end = Math.min(totalWords, start + WINDOW);
    const slice = rawWords.slice(start, end);
    if (slice.length < 40 && segments.length > 0) break;

    const chunk = slice.join(" ");
    const res = scoreTextChunk(chunk);
    const segScore = sensitivity === "agresif" ? Math.round(clamp(res.score * 1.28 + (res.hitCount > 0 ? 8 : 0))) : res.score;
    const aiCut = sensitivity === "agresif" ? 45 : 60;
    const mixCut = sensitivity === "agresif" ? 18 : 30;
    const label: SegmentScore["label"] =
      segScore >= aiCut ? "Pola AI" : segScore >= mixCut ? "Campuran" : "Alami";

    segments.push({
      index: idx++,
      startWord: start + 1,
      endWord: end,
      wordCount: slice.length,
      score: segScore,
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
  // Drop the single longest outlier sentence so 1 citation-packed sentence cannot fake human burstiness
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

export function runHeuristics(cleanText: string, sensitivity: SensitivityMode = "agresif"): HeuristicMetrics {
  const trimmed = cleanText.trim();
  const rawWords = trimmed.split(/\s+/).filter(Boolean);
  const {
    tokens,
    wordCount,
    ttr,
    sentences,
    sentenceCount,
    avg: avgSentenceLength,
    stdDev: burstinessStdDev,
    cv: cvSentenceLength,
    burstinessB,
  } = computeBasicStats(trimmed);

  const sentenceLengths = sentences
    .map((s) => (s.match(/[\p{L}\p{N}]+/gu) || []).length)
    .filter((n) => n > 0);
  const medianSentenceLength = Number(computeMedian(sentenceLengths).toFixed(1));
  const robustCv = computeRobustCv(sentenceLengths);
  const factualReportDensity = computeFactualReportDensity(sentences);

  const mtld = computeMtld(tokens);
  const wordEntropyBits = computeWordEntropyBits(tokens);

  let functionWordCount = 0;
  for (const t of tokens) {
    if (FUNCTION_WORDS.has(t)) functionWordCount++;
  }
  const contentWordCount = Math.max(0, wordCount - functionWordCount);
  const contentFunctionRatio =
    functionWordCount > 0 ? Number((contentWordCount / functionWordCount).toFixed(2)) : contentWordCount;

  // Indonesian-specific research signals (Hidayat et al. 2026 & BAHTERASIA)
  const peNPrefixCount = (trimmed.match(/\bpe[mnrgn][a-z]{3,}an\b/gi) || []).length;
  const namunPivotCount = (trimmed.match(/\bnamun\b/gi) || []).length;
  const causalStackCount = (trimmed.match(/\b(karena itu|sehingga|akibatnya|oleh sebab itu)\b/gi) || []).length;

  // Repeated consecutive sentence openings
  let repeatedOpeners = 0;
  for (let i = 1; i < sentences.length; i++) {
    const prevFirst = sentences[i - 1].toLowerCase().replace(/^[^a-z0-9]+/, "").split(/\s+/)[0];
    const currFirst = sentences[i].toLowerCase().replace(/^[^a-z0-9]+/, "").split(/\s+/)[0];
    if (prevFirst && currFirst && prevFirst === currFirst && prevFirst.length > 2) {
      repeatedOpeners++;
    }
  }

  // Em-dash count (reduced standalone weight per late-2026 LinkedIn shift)
  const emDashCount = (trimmed.match(/[—–]{1}|--/g) || []).length;

  // Passive voice estimate
  const idPassive = (trimmed.match(/\bdi[a-z]{3,}(?:kan|i)?\b/gi) || []).length;
  const enPassive = (trimmed.match(/\b(is|are|was|were|been)\s+[a-z]+ed\b/gi) || []).length;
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

  const isAggressive = sensitivity === "agresif";
  const effectiveCv = isAggressive && sentenceCount >= 4 ? Math.min(cvSentenceLength, robustCv) : cvSentenceLength;

  // Add structural rhythm & Indonesian corpus signals to Category B
  if (sentenceCount >= 3 && effectiveCv < 0.22) {
    categoryBuckets.B.weight += isAggressive ? 18 : 14;
    categoryBuckets.B.hits += 1;
  } else if (sentenceCount >= 3 && effectiveCv < 0.32) {
    categoryBuckets.B.weight += isAggressive ? 12 : 7;
    categoryBuckets.B.hits += 1;
  } else if (isAggressive && sentenceCount >= 3 && effectiveCv < 0.45) {
    categoryBuckets.B.weight += 6;
    categoryBuckets.B.hits += 1;
  }

  // LLM Factual-Report Density fingerprint (catches cliché-free neutral data summaries)
  const factualDensityThreshold = isAggressive ? 0.5 : 0.65;
  if (sentenceCount >= 3 && factualReportDensity >= factualDensityThreshold) {
    const denseBonus = factualReportDensity >= 0.75 ? 14 : 9;
    categoryBuckets.C.weight += isAggressive ? denseBonus : Math.round(denseBonus * 0.65);
    categoryBuckets.C.hits += 1;
  }

  if (sentenceCount >= 3 && burstinessB < (isAggressive ? -0.5 : -0.65)) {
    categoryBuckets.B.weight += isAggressive ? 11 : 8;
    categoryBuckets.B.hits += 1;
  }
  if (repeatedOpeners > 0) {
    categoryBuckets.B.weight += repeatedOpeners * (isAggressive ? 7 : 5);
    categoryBuckets.B.hits += repeatedOpeners;
  }
  // Em-dash sensitivity: aggressive mode flags >=2 occurrences
  if (emDashCount >= (isAggressive ? 2 : 3)) {
    categoryBuckets.B.weight += emDashCount * (isAggressive ? 3.5 : 2.5);
    categoryBuckets.B.hits += 1;
  }
  if (passiveRatio > (isAggressive ? 0.065 : 0.09)) {
    categoryBuckets.B.weight += isAggressive ? 7.5 : 5;
    categoryBuckets.B.hits += 1;
  }
  // Indonesian nominalization / pivot clustering (scaled by text length)
  if (wordCount >= (isAggressive ? 45 : 80) && peNPrefixCount / wordCount > (isAggressive ? 0.025 : 0.035)) {
    categoryBuckets.C.weight += isAggressive ? 8 : 5;
    categoryBuckets.C.hits += 1;
  }
  if (wordCount >= (isAggressive ? 45 : 80) && namunPivotCount >= (isAggressive ? 2 : 3)) {
    categoryBuckets.B.weight += isAggressive ? 8 : 5;
    categoryBuckets.B.hits += 1;
  }
  if (wordCount >= (isAggressive ? 45 : 80) && causalStackCount >= (isAggressive ? 2 : 3)) {
    categoryBuckets.B.weight += isAggressive ? 8 : 5;
    categoryBuckets.B.hits += 1;
  }
  // Extra aggressive signal: long uniform average sentence length typical of LLM prose
  if (isAggressive && sentenceCount >= 3 && avgSentenceLength >= 20 && avgSentenceLength <= 29 && effectiveCv < 0.45) {
    categoryBuckets.B.weight += 6;
    categoryBuckets.B.hits += 1;
  }

  const cooccurrenceCategories = Object.values(categoryBuckets).filter((b) => b.hits > 0).length;
  const cooccurrenceBonus = isAggressive
    ? cooccurrenceCategories >= 2
      ? (cooccurrenceCategories - 1) * 7.5
      : 0
    : cooccurrenceCategories >= 3
    ? (cooccurrenceCategories - 2) * 5.5
    : 0;

  const lengthScale = isAggressive
    ? Math.max(0.75, Math.min(1.6, 145 / Math.max(40, wordCount)))
    : Math.max(0.65, Math.min(1.45, 130 / Math.max(45, wordCount)));

  const catMultiplier = isAggressive ? 3.5 : 2.9;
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
    : sentenceCount >= 3 && effectiveCv < 0.22
    ? 14
    : sentenceCount >= 3 && effectiveCv < 0.35
    ? 6
    : 0;

  const factualReportPenalty =
    sentenceCount >= 3 && factualReportDensity >= factualDensityThreshold
      ? isAggressive
        ? Math.round(factualReportDensity * 20)
        : Math.round(factualReportDensity * 10)
      : 0;

  // Aggressive mode also flags moderately low lexical diversity
  const mtldPenalty = isAggressive
    ? wordCount >= 60 && mtld > 0 && mtld < 52
      ? 10
      : 0
    : wordCount >= 100 && mtld > 0 && mtld < 42
    ? 7
    : 0;

  // Single-hit boost in aggressive mode so subtle AI clichés aren't zeroed out
  const singleHitFloor = isAggressive && clicheHits.length > 0 ? Math.min(12, clicheHits.length * 4) : 0;

  const rawMultiplier = isAggressive ? 2.15 : 1.75;
  const rawScore =
    totalRawWeight * rawMultiplier * lengthScale +
    uniformityPenalty +
    cooccurrenceBonus +
    mtldPenalty +
    singleHitFloor +
    factualReportPenalty;

  const segments = computeSegmentScores(rawWords, sensitivity);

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
    categoryScores,
    segments,
  };
}
