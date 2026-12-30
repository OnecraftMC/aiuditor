import type { ObfuscationReport } from "./types";

// Common Cyrillic & Greek homoglyphs mapped back to ASCII Latin letters.
// Grounded in SilverSpeak (COLING 2025) & arXiv:2610.18151v1.
const HOMOGLYPH_MAP: Record<string, string> = {
  // Cyrillic lowercase
  "\u0430": "a", // а
  "\u0435": "e", // е
  "\u043E": "o", // о
  "\u0440": "p", // р
  "\u0441": "c", // с
  "\u0443": "y", // у
  "\u0445": "x", // х
  "\u0455": "s", // ѕ
  "\u0456": "i", // і
  "\u0458": "j", // ј
  // Cyrillic uppercase
  "\u0410": "A", // А
  "\u0412": "B", // В
  "\u0415": "E", // Е
  "\u041A": "K", // К
  "\u041C": "M", // М
  "\u041D": "H", // Н
  "\u041E": "O", // О
  "\u0420": "P", // Р
  "\u0421": "C", // С
  "\u0422": "T", // Т
  "\u0425": "X", // Х
  // Greek homoglyphs
  "\u0391": "A", // Α
  "\u0392": "B", // Β
  "\u0395": "E", // Ε
  "\u0396": "Z", // Ζ
  "\u0397": "H", // Η
  "\u0399": "I", // Ι
  "\u039A": "K", // Κ
  "\u039C": "M", // Μ
  "\u039D": "N", // Ν
  "\u039F": "O", // Ο
  "\u03A1": "P", // Ρ
  "\u03A4": "T", // Τ
  "\u03A7": "X", // Χ
  "\u03BF": "o", // ο
  "\u03B1": "a", // α
  "\u03B5": "e", // ε
};

const ZERO_WIDTH_REGEX = /[\u200B-\u200D\u2060\uFEFF]/g;
const BIDI_CONTROL_REGEX = /[\u200E\u200F\u202A-\u202E\u2066-\u2069]/g;
const SOFT_HYPHEN_REGEX = /\u00AD/g;
const EXTRA_SPACE_REGEX = / {2,}/g;
const CURLY_QUOTE_REGEX = /[\u201C\u201D\u2018\u2019]/g;

export interface SanitizationResult {
  cleanText: string;
  report: ObfuscationReport;
}

export function sanitizeText(rawText: string): SanitizationResult {
  const zeroWidthMatches = rawText.match(ZERO_WIDTH_REGEX) || [];
  const bidiMatches = rawText.match(BIDI_CONTROL_REGEX) || [];
  const softHyphenMatches = rawText.match(SOFT_HYPHEN_REGEX) || [];
  const extraSpaceMatches = rawText.match(EXTRA_SPACE_REGEX) || [];
  const curlyQuoteMatches = rawText.match(CURLY_QUOTE_REGEX) || [];

  let homoglyphCount = 0;
  const sampleSet = new Set<string>();

  // Replace homoglyphs while recording unique examples
  let normalized = "";
  for (const ch of rawText) {
    if (HOMOGLYPH_MAP[ch]) {
      homoglyphCount++;
      if (sampleSet.size < 6) {
        sampleSet.add(`'${ch}' (U+${ch.codePointAt(0)!.toString(16).toUpperCase().padStart(4, "0")}) → '${HOMOGLYPH_MAP[ch]}'`);
      }
      normalized += HOMOGLYPH_MAP[ch];
    } else {
      normalized += ch;
    }
  }

  if (zeroWidthMatches.length > 0 && sampleSet.size < 8) {
    sampleSet.add(`${zeroWidthMatches.length} karakter zero-width (U+200B/FEFF/dll.)`);
  }
  if (bidiMatches.length > 0 && sampleSet.size < 8) {
    sampleSet.add(`${bidiMatches.length} karakter kontrol arah teks (bidi)`);
  }
  if (softHyphenMatches.length > 0 && sampleSet.size < 8) {
    sampleSet.add(`${softHyphenMatches.length} soft hyphen (U+00AD)`);
  }

  const cleanText = normalized
    .normalize("NFKC")
    .replace(ZERO_WIDTH_REGEX, "")
    .replace(BIDI_CONTROL_REGEX, "")
    .replace(SOFT_HYPHEN_REGEX, "")
    .replace(/[\u00A0\u2000-\u200A\u202F\u205F\u3000]/g, " ")
    .replace(/[ \t]{2,}/g, " ")
    .trim();

  const rawRisk =
    zeroWidthMatches.length * 14 +
    homoglyphCount * 16 +
    bidiMatches.length * 18 +
    softHyphenMatches.length * 8 +
    (extraSpaceMatches.length >= 4 ? Math.min(12, extraSpaceMatches.length) : 0);

  const obfuscationRiskScore = Math.max(0, Math.min(100, Math.round(rawRisk)));
  const hasObfuscation =
    zeroWidthMatches.length > 0 ||
    homoglyphCount > 0 ||
    bidiMatches.length > 0 ||
    softHyphenMatches.length > 0;

  let summary = "Tidak ditemukan karakter tersembunyi atau obfuskasi homoglyph Unicode.";
  if (hasObfuscation) {
    const parts: string[] = [];
    if (zeroWidthMatches.length > 0) parts.push(`${zeroWidthMatches.length} zero-width space`);
    if (homoglyphCount > 0) parts.push(`${homoglyphCount} huruf homoglyph`);
    if (bidiMatches.length > 0) parts.push(`${bidiMatches.length} kontrol bidi`);
    if (softHyphenMatches.length > 0) parts.push(`${softHyphenMatches.length} soft hyphen`);
    summary = `Terdeteksi potensi obfuskasi/bypasser (${parts.join(", ")}). Teks telah dinormalisasi sebelum analisis.`;
  }

  return {
    cleanText,
    report: {
      hasObfuscation,
      obfuscationRiskScore,
      zeroWidthCount: zeroWidthMatches.length,
      homoglyphCount,
      softHyphenCount: softHyphenMatches.length,
      bidiControlCount: bidiMatches.length,
      extraSpaceCount: extraSpaceMatches.length,
      curlyQuoteCount: curlyQuoteMatches.length,
      samples: Array.from(sampleSet),
      summary,
    },
  };
}
