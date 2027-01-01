// Lightweight zero-dependency regression & consistency check for Humanizer Audit v4.0
// Run with: node scripts/verify-core.mjs
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

// 1. Version consistency
const pkg = JSON.parse(read("package.json"));
if (pkg.version !== "4.0.0") throw new Error(`Expected package.json 4.0.0, got ${pkg.version}`);

// 2. Sanitizer: 47 unique confusable pairs (Shill & Nandi 2026)
const san = read("src/lib/text-sanitizer.ts");
const homoglyphKeys = [...san.matchAll(/"\\u([0-9A-Fa-f]{4})":\s*"([^"]+)"/g)].map((m) => m[1]);
if (homoglyphKeys.length !== 47 || new Set(homoglyphKeys).size !== 47) {
  throw new Error(`Expected 47 unique homoglyph pairs, got ${homoglyphKeys.length}`);
}

// 3. No stale GLTR self-logprob fields left in UI/types
for (const rel of ["src/lib/types.ts", "src/lib/logprob-probe.ts", "src/components/AuditWorkspace.tsx"]) {
  const txt = read(rel);
  for (const stale of ["gltrTop10Pct", "perplexityProxy", "tokenEntropyBits"]) {
    if (txt.includes(stale)) throw new Error(`Stale field "${stale}" found in ${rel}`);
  }
}

// 4. Verify DNA-GPT black-box probe checks actual continuation
const probe = read("src/lib/logprob-probe.ts");
if (!probe.includes("dna_gpt_blackbox") || !probe.includes("actualContinuation")) {
  throw new Error("logprob-probe.ts missing real DNA-GPT actualContinuation overlap check");
}

// 5. Verify v4.0 harshaneel/humanize & jalaalrd/anti-ai-slop-writing integration
const heur = read("src/lib/heuristics.ts");
for (const sym of [
  "estimateIndonesianSyllables",
  "indonesianParticleRate",
  "EXCESS_PAIRS",
  "detectHumanizerArtifacts",
  "semicolonCount",
  "midColonCount",
  "exclamationCount",
  "ellipsisCount",
  "hashtagStackCount",
  "consecutiveUniformRuns",
  "unparalleled",
  "cornerstone",
]) {
  if (!heur.includes(sym)) throw new Error(`heuristics.ts missing ${sym}`);
}

const score = read("src/lib/scoring.ts");
if (!score.includes("aiEditedFraction")) throw new Error("scoring.ts missing aiEditedFraction");

const rew = read("src/lib/rewriter.ts");
for (const sym of ["normalizeFactToken", "punctPenalty", "HyPerAlign", "anti-ai-slop-writing"]) {
  if (!rew.includes(sym)) throw new Error(`rewriter.ts missing ${sym}`);
}

const aw = read("src/components/AuditWorkspace.tsx");
if (!aw.includes('seg.label === "Pola AI"')) {
  throw new Error("AuditWorkspace.tsx segment bar color not bound to seg.label");
}
if (!aw.includes("Laporan Humanizer Audit v4.0")) {
  throw new Error("AuditWorkspace.tsx Markdown export not updated to v4.0");
}
if (!aw.includes("aiEditedFraction")) {
  throw new Error("AuditWorkspace.tsx missing aiEditedFraction display");
}

const about = read("src/components/AboutModal.tsx");
for (const sym of ["Humanizer Audit v4.0", "harshaneel/humanize", "jalaalrd/anti-ai-slop-writing"]) {
  if (!about.includes(sym)) throw new Error(`AboutModal.tsx missing ${sym}`);
}

console.log("ALL HUMANIZER AUDIT v4.0 CHECKS PASSED (47 confusables, DNA-GPT, harshaneel/humanize, anti-ai-slop-writing).");
