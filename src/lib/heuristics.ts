import { CATEGORY_LABELS } from "./humanizer-patterns";
import type { CategoryId, CategoryScore, HeuristicMetrics } from "./types";

interface PhraseRule {
  regex: RegExp;
  patternId: number;
  category: CategoryId;
  weight: number;
}

const PHRASE_RULES: PhraseRule[] = [
  // A: Staging
  { regex: /\b(bukan hanya|bukan sekadar)\b[^.?!]{1,60}\b(melainkan|tetapi|tapi)\b/gi, patternId: 1, category: "A", weight: 7 },
  { regex: /\bnot just\b[^.?!]{1,50}\bbut\b/gi, patternId: 1, category: "A", weight: 7 },
  { regex: /\b(dengan demikian|pada akhirnya|itulah kemenangan sebenarnya|renungkan hal itu|let that sink in|that's the real win)\b/gi, patternId: 2, category: "A", weight: 6 },
  { regex: /\b(pada intinya|apa yang benar-benar penting|at its core|what really matters|the deeper issue)\b/gi, patternId: 3, category: "A", weight: 6 },
  { regex: /\b(di balik semua itu|mari kita bahas|berikut adalah|inilah yang perlu anda ketahui|let's dive in|here's the thing|i'm thrilled to announce|excited to announce)\b/gi, patternId: 4, category: "A", weight: 7 },
  { regex: /\b(terdengar mustahil|jangan salah paham|mungkin ada yang berpendapat|some might say|don't get me wrong|i'm not saying)\b/gi, patternId: 5, category: "A", weight: 6 },

  // B: Rhythm
  { regex: /\b(bisa jadi berpotensi|mungkin berpotensi|could potentially|might arguably)\b/gi, patternId: 9, category: "B", weight: 5 },

  // C: Inflation & AI diction
  { regex: /\b(lanskap|krusial|signifikan|menyelami|holistik|sinergi|paradigma|ekosistem yang dinamis|transformasi yang mendalam|komprehensif)\b/gi, patternId: 12, category: "C", weight: 4.5 },
  { regex: /\b(delve|tapestry|testament|pivotal|crucial|robust|intricate|underscore|underscores|additionally|furthermore|moreover|meaningful|landscape|quietly)\b/gi, patternId: 12, category: "C", weight: 4.5 },
  { regex: /\b(mengubah segalanya|tonggak sejarah|era baru|game changer|groundbreaking|transformative)\b/gi, patternId: 13, category: "C", weight: 6 },
  { regex: /\b(saling mengimbangi|memiliki keterkaitan erat|associated with|connected to|linked to)\b/gi, patternId: 14, category: "C", weight: 4 },
  { regex: /\b(yang mencerminkan|yang menegaskan|yang menyoroti|highlighting|underscoring|reflecting|symbolizing|showcasing)\b/gi, patternId: 15, category: "C", weight: 5 },
  { regex: /\b(efisiensi yang hebat|luar biasa|revolusioner|tak tertandingi|breathtaking|nestled in the heart of|must-visit|unmatched)\b/gi, patternId: 16, category: "C", weight: 5 },
  { regex: /\b(para ahli mengatakan|banyak pakar sepakat|experts say|industry experts say|studies show)\b/gi, patternId: 17, category: "C", weight: 5 },
  { regex: /\b(berfungsi sebagai|hadir dengan|serves as|stands as|boasts)\b/gi, patternId: 18, category: "C", weight: 4 },

  // D: Formatting
  { regex: /\*\*[A-Z][^*]{1,28}:\*\*/g, patternId: 19, category: "D", weight: 4 },
  { regex: /^#{1,4}\s*[\u{1F300}-\u{1FAFF}]/gmu, patternId: 20, category: "D", weight: 5 },

  // E: Leftovers
  { regex: /\b(pertanyaan yang bagus|semoga membantu|tentu! berikut|beri tahu saya jika|great question|i hope this helps|you're absolutely right|let me know if you'd like)\b/gi, patternId: 22, category: "E", weight: 10 },
  { regex: /\b(berdasarkan data pelatihan|sebagai ai|tidak tersedia secara publik|as an ai|knowledge cutoff)\b/gi, patternId: 23, category: "E", weight: 10 },
  { regex: /\b(tabel di bawah|bagian ini akan membahas|the table below compares|compiled from)\b/gi, patternId: 25, category: "E", weight: 4 },

  // F: Audience fit
  { regex: /\b(seperti yang kita ketahui bersama|sebagaimana diketahui|as you know|as we all know)\b/gi, patternId: 26, category: "F", weight: 5 },
];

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

export function runHeuristics(text: string): HeuristicMetrics {
  const cleanText = text.trim();
  const words = cleanText.split(/\s+/).filter(Boolean);
  const wordCount = words.length;

  const sentences = cleanText
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 3);
  const sentenceCount = Math.max(1, sentences.length);

  const sentenceLengths = sentences.map((s) => s.split(/\s+/).filter(Boolean).length);
  const avgSentenceLength =
    sentenceLengths.reduce((sum, len) => sum + len, 0) / sentenceLengths.length;

  const variance =
    sentenceLengths.reduce((sum, len) => sum + Math.pow(len - avgSentenceLength, 2), 0) /
    sentenceLengths.length;
  const burstinessStdDev = Math.sqrt(variance);

  // Repeated consecutive sentence openings
  let repeatedOpeners = 0;
  for (let i = 1; i < sentences.length; i++) {
    const prevFirst = sentences[i - 1].toLowerCase().replace(/^[^a-z0-9]+/, "").split(/\s+/)[0];
    const currFirst = sentences[i].toLowerCase().replace(/^[^a-z0-9]+/, "").split(/\s+/)[0];
    if (prevFirst && currFirst && prevFirst === currFirst && prevFirst.length > 2) {
      repeatedOpeners++;
    }
  }

  // Em-dash count
  const emDashCount = (cleanText.match(/[—–]{1}|--/g) || []).length;

  // Passive voice estimate (ID: di- verbs, EN: was/were/is/are + past participle)
  const idPassive = (cleanText.match(/\bdi[a-z]{3,}(?:kan|i)?\b/gi) || []).length;
  const enPassive = (cleanText.match(/\b(is|are|was|were|been)\s+[a-z]+ed\b/gi) || []).length;
  const passiveRatio = clamp((idPassive + enPassive) / Math.max(1, wordCount), 0, 1);

  // Subtle human imperfections (double spaces, missing spaces, common ID quick-typing typos)
  const doubleSpaces = (cleanText.match(/ {2,}/g) || []).length;
  const commonTypos = (cleanText.match(/\b(di dapat|di buat|di gunakan|kompter|terus menerus|yg|dgn|bgt|gak|nggak)\b/gi) || []).length;
  const naturalTypoBonus = Math.min(12, doubleSpaces * 2 + commonTypos * 3.5);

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
    const matches = cleanText.match(rule.regex);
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

  // Add structural rhythm signals to Category B
  if (sentenceCount >= 3 && burstinessStdDev < 4.5) {
    categoryBuckets.B.weight += 12;
    categoryBuckets.B.hits += 1;
  }
  if (repeatedOpeners > 0) {
    categoryBuckets.B.weight += repeatedOpeners * 6;
    categoryBuckets.B.hits += repeatedOpeners;
  }
  if (emDashCount >= 2) {
    categoryBuckets.B.weight += emDashCount * 4;
    categoryBuckets.B.hits += 1;
  }
  if (passiveRatio > 0.08) {
    categoryBuckets.B.weight += 6;
    categoryBuckets.B.hits += 1;
  }

  const lengthScale = Math.max(0.65, Math.min(1.6, 120 / Math.max(40, wordCount)));

  const categoryScores: CategoryScore[] = (["A", "B", "C", "D", "E", "F"] as CategoryId[]).map(
    (cat) => ({
      category: cat,
      label: CATEGORY_LABELS[cat],
      score: Math.round(clamp(categoryBuckets[cat].weight * 3.1 * lengthScale)),
      hitCount: categoryBuckets[cat].hits,
    })
  );

  const totalRawWeight = Object.values(categoryBuckets).reduce((acc, b) => acc + b.weight, 0);
  const uniformityPenalty = sentenceCount >= 3 && burstinessStdDev < 4.2 ? 12 : burstinessStdDev < 6.5 ? 5 : 0;
  const rawScore = totalRawWeight * 1.9 * lengthScale + uniformityPenalty - naturalTypoBonus;

  return {
    heuristicScore: Math.round(clamp(rawScore)),
    wordCount,
    sentenceCount,
    avgSentenceLength: Number(avgSentenceLength.toFixed(1)),
    burstinessStdDev: Number(burstinessStdDev.toFixed(1)),
    clicheHits,
    emDashCount,
    repeatedOpeners,
    passiveRatio: Number(passiveRatio.toFixed(3)),
    naturalTypoBonus: Number(naturalTypoBonus.toFixed(1)),
    categoryScores,
  };
}
