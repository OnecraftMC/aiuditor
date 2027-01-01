# Humanizer Audit v4.0 (English Edition)

> **app by hapis** · GitHub: [OnecraftMC](https://github.com/OnecraftMC)

A **Next.js 14** web application ready for **Vercel** deployment that detects AI-generated writing patterns, paraphrase/humanizer artifacts, and Unicode obfuscation using a 4-layer hybrid architecture grounded in 2019–2026 AI forensics research and three open-source skill specifications:

- **`blader/humanizer` v5.0.2** (26 patterns across categories A–F)
- **`harshaneel/humanize`** (9 humanization levers, Lever 2 & 8 punctuation/burstiness rules, Lever 9 RLHF voice strip, HyPerAlign voice distillation, and 5-tier `ai-check` authorship estimate)
- **`jalaalrd/anti-ai-slop-writing`** (expanded banned vocabulary, sentence openers, formatting leaks, and strict anti-fabrication accuracy guardrails)

## Architecture

1. **Layer 1 — Sanitization & Anti-Bypasser (`src/lib/text-sanitizer.ts`):**
   - 47-pair curated confusables table (Cyrillic/Greek → Latin) + `NFKC` normalization, zero-width space stripping, bidi control removal, and exotic Unicode space cleanup (SilverSpeak 2025; Shill & Nandi 2026).
   - Obfuscation risk is reported separately and **never** inflates the AI style score directly.
2. **Layer 2 — Stylometry & 6-Sentence Windowing (`src/lib/heuristics.ts`):**
   - Turnitin-style continuous prose filtering (excludes Markdown headings, tables, fenced code blocks, and short bullet items).
   - Overlapping **6-sentence sliding window (stride 3)** for longer texts (~200-word fallback for shorter passages).
   - Burstiness (`CV`, `robustCv`, Goh–Barabási `B`, 3-consecutive-sentence flat-run check), `TTR`, `MTLD`, Shannon word entropy, deep syntax (Liu 2026: question marks, parentheticals, ≤5-char words), readability, `paragraphCv`, excess-vocabulary co-occurrence pairs (Kousha & Thelwall 2025/2026), Lever 8 punctuation tells (`—`, `;`, `:`, `!`, `...`, hashtag stacks), and local humanizer artifact detection (DAMAGE 2025).
3. **Layer 3 — 3 Parallel AI Auditors + DNA-GPT Black-Box Probe (`src/lib/auditor-prompts.ts`, `src/lib/logprob-probe.ts`):**
   - **DNA-GPT black-box:** splits input at $\gamma = 0.5$ and measures weighted 3-gram & 4-gram overlap against the model's continuation of the first half (Yang et al. 2023).
   - **Auditor 1 (Structural Skeptic):** Categories A & B + paragraph-reshuffle immunity (`avoid-ai-writing`) + Levers 2 & 8.
   - **Auditor 2 (Rhetoric Analyst):** Categories C & D + excess vocabulary + DAMAGE 2025 paraphraser artifacts.
   - **Auditor 3 (Voice Coach):** Categories E & F + Lever 9 RLHF voice strip + neutrality-bias check (Abdulhai et al. 2026).
   - **Surgical Human-Centric Rewriter (`src/lib/rewriter.ts`):** Best-of-N candidate tournament, resilient fact/citation preservation, optional HyPerAlign **Author Voice Sample** & `+Snippet` opening preservation, dynamic `temperature`/`top_p: 0.95`, and paired em-dash → parenthesis cleanup.
4. **Layer 4 — 3-Tier Calibration (`src/lib/scoring.ts`):**
   - **Extra Safe**, **Balanced**, and **Aggressive** sensitivity modes (aligned with Copyleaks V11 operating points).
   - Outputs `Human / Mixed / AI`, 5-tier **`aiEditedFraction`**, `<300`-word low-confidence warning, and `*%` masking for low scores (1–19%).

## Deploy to Vercel

1. Push this folder to a GitHub repository.
2. Import the repository at [Vercel](https://vercel.com/new).
3. Add these Environment Variables under **Project Settings → Environment Variables**:

```env
AI_API_URL=https://your-api-provider/v1
AI_API_KEY=sk-...
AI_MODEL_1=auditor-model-1
AI_MODEL_2=auditor-model-2
AI_MODEL_3=auditor-model-3
```

*(Optional: `AI_TIMEOUT_MS=45000`)*

4. Click **Deploy**. If API env vars are omitted, the app still runs cleanly in **local sanitization & stylometry mode**.

## Local Development

```bash
npm install
cp .env.example .env.local
npm run dev
```

Verify core consistency checks anytime with:

```bash
node scripts/verify-core.mjs
```

## Supported File Formats

- `.txt`, `.md`
- `.docx` (`mammoth`)
- `.pdf` (`pdf-parse`)

## Credits

- **app by hapis** — [https://github.com/OnecraftMC](https://github.com/OnecraftMC)
- Adapted from `blader/humanizer` v5.0.2, `harshaneel/humanize`, and `jalaalrd/anti-ai-slop-writing`.
