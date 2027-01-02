# Humanizer Audit v4.2.1

> **App by hapis** · GitHub: [OnecraftMC](https://github.com/OnecraftMC)

Humanizer Audit is a Next.js 14 application for examining AI-style writing patterns, paraphrase and humanizer artifacts, Unicode obfuscation, and potential AI-assisted editing. It combines local stylometry with optional AI auditors and an optional NVIDIA NIM decision classifier.

The application is an analysis aid. Its scores are signals for review, not proof of authorship.

## Features

- Unicode normalization and anti-bypass inspection for homoglyphs, zero-width characters, bidi controls, and unusual spaces.
- Stylometric analysis with sentence-length variation, burstiness, vocabulary diversity, entropy, readability, syntax markers, paragraph variation, and humanizer artifact checks.
- Three parallel AI auditor roles for structure, rhetoric, and voice.
- Optional DNA-GPT-style black-box continuation probe.
- Optional NVIDIA NIM Decision Classifier companion signal.
- Best-of-N rewrite selection with fact and citation preservation checks.
- Optional preservation of the original opening sentence and author voice sample.
- Sensitivity modes for Extra Safe, Balanced, and Aggressive calibration.
- Local-only operation when AI service variables are absent.

## Architecture

1. **Sanitization** — `src/lib/text-sanitizer.ts` normalizes text and reports obfuscation risk separately from the AI-style score.
2. **Stylometry** — `src/lib/heuristics.ts` filters non-prose content and evaluates overlapping sentence windows plus local writing signals.
3. **AI analysis** — `src/lib/auditor-prompts.ts`, `src/lib/llm-client.ts`, `src/lib/logprob-probe.ts`, and `src/lib/decision-classifier.ts` run optional external analysis. Invalid or incomplete model responses are excluded from scoring.
4. **Scoring and rewriting** — `src/lib/scoring.ts` combines valid signals. `src/lib/rewriter.ts` ranks rewrite candidates, checks protected facts, and supports a second refinement pass.

## Requirements and limits

- Node.js with npm
- Text input of 20 to 25,000 characters
- File uploads up to 5 MB
- Supported files: `.txt`, `.md`, `.docx`, and `.pdf`

Short passages below 300 words receive a low-confidence warning. External model availability, rate limits, and provider behavior affect AI-assisted results.

## Configuration

Copy `.env.example` to `.env.local` for local development. The main auditor settings are:

```env
AI_API_URL=https://your-api-provider/v1
AI_API_KEY=sk-...
AI_MODEL_1=auditor-model-1
AI_MODEL_2=auditor-model-2
AI_MODEL_3=auditor-model-3
```

Optional settings include:

```env
AI_TIMEOUT_MS=45000
AI_DEADLINE_MS=55000
AI_MAX_TOKENS=4096

NVIDIA_API_KEY=
NVIDIA_DECIDER_URL=https://integrate.api.nvidia.com/v1/decisions
NVIDIA_DECIDER_MODEL=perplexity-ai/pplx-decider-v1.3
```

The NVIDIA classifier is used only when at least one primary auditor is configured. Its response must contain a valid AI-style score before it can affect the result. If it is unavailable or incomplete, the application continues with the remaining valid signals.

## Local development

```bash
npm install
copy .env.example .env.local
npm run dev
```

Open `http://localhost:3000` in a browser.

## Verification

Run the repository consistency checks with:

```bash
node scripts/verify-core.mjs
```

The current checks cover sanitizer consistency, DNA-GPT probe wiring, heuristic integrations, scoring fields, rewrite safeguards, timeout guards, and UI bindings. Local regression simulations also cover invalid auditor scores, boolean parsing, NVIDIA fallback behavior, protected numeric facts, stale-result clearing, opening preservation, upload limits, and long-text probe context.

## Deployment

Push the repository to GitHub, import it into [Vercel](https://vercel.com/new), and add the required environment variables under **Project Settings → Environment Variables**. Without AI variables, the app remains usable in local sanitization and stylometry mode.

## Credits

- **App by hapis** — [OnecraftMC](https://github.com/OnecraftMC)
- Adapted from `blader/humanizer` v5.0.2, `harshaneel/humanize`, and `jalaalrd/anti-ai-slop-writing`.
