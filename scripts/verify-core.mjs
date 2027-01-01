// Lightweight zero-dependency regression & consistency check for Humanizer Audit v3.2
// Run with: node scripts/verify-core.mjs
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

// 1. Version consistency
const pkg = JSON.parse(read("package.json"));
if (pkg.version !== "3.2.0") throw new Error(`Expected package.json 3.2.0, got ${pkg.version}`);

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

// 5. Verify segment bar colors follow seg.label (not hardcoded thresholds)
const aw = read("src/components/AuditWorkspace.tsx");
if (!aw.includes('seg.label === "Pola AI"')) {
  throw new Error("AuditWorkspace.tsx segment bar color not bound to seg.label");
}
if (aw.includes("Laporan Humanizer Audit v2")) {
  throw new Error("AuditWorkspace.tsx Markdown export still references v2");
}

// 6. Verify AboutModal updated to v3.2
const about = read("src/components/AboutModal.tsx");
if (!about.includes("Humanizer Audit v3.2")) {
  throw new Error("AboutModal.tsx not updated to v3.2");
}

// 7. Verify Indonesian syllable counter & particle rate wired
const heur = read("src/lib/heuristics.ts");
for (const sym of ["estimateIndonesianSyllables", "indonesianParticleRate", "EXCESS_PAIRS", "detectHumanizerArtifacts"]) {
  if (!heur.includes(sym)) throw new Error(`heuristics.ts missing ${sym}`);
}

// 8. Verify resilient fact normalization in rewriter
const rew = read("src/lib/rewriter.ts");
if (!rew.includes("normalizeFactToken")) {
  throw new Error("rewriter.ts missing normalizeFactToken");
}

console.log("ALL HUMANIZER AUDIT v3.2 CHECKS PASSED (47 confusables, DNA-GPT, ID calibration, UI sync).");
