"use client";

import { ExternalLink, Github, X } from "lucide-react";

interface AboutModalProps {
  open: boolean;
  onClose: () => void;
}

export function AboutModal({ open, onClose }: AboutModalProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4 backdrop-blur-[1px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-2xl border border-border bg-surface p-6 shadow-xl space-y-4 max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <img
              src="/logo.png"
              alt="Humanizer Audit logo"
              className="h-10 w-10 rounded-xl border border-border object-cover bg-white shrink-0"
            />
            <div>
              <h2 className="text-lg font-semibold text-ink">About Humanizer Audit v4.2</h2>
              <p className="text-sm font-medium text-emerald mt-0.5">app by hapis</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-muted hover:bg-[#F2F0EB] hover:text-ink transition"
            aria-label="Close dialog"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="text-sm text-muted leading-relaxed">
          <strong className="text-ink">Humanizer Audit v4.2</strong> combines a 4-layer
          detection architecture grounded in 2019–2026 AI forensics research, a{" "}
          <span className="font-mono text-xs bg-[#F1EFEA] px-1.5 py-0.5 rounded text-ink">
            DNA-GPT black-box
          </span>{" "}
          divergence probe, and rule sets adapted from{" "}
          <span className="font-mono text-xs bg-[#F1EFEA] px-1.5 py-0.5 rounded text-ink">
            blader/humanizer v5.0.2
          </span>
          ,{" "}
          <span className="font-mono text-xs bg-[#F1EFEA] px-1.5 py-0.5 rounded text-ink">
            harshaneel/humanize
          </span>{" "}
          (9 levers &amp; 5-tier <code>ai-check</code>), and{" "}
          <span className="font-mono text-xs bg-[#F1EFEA] px-1.5 py-0.5 rounded text-ink">
            jalaalrd/anti-ai-slop-writing
          </span>
          .
        </p>

        <ul className="space-y-1.5 text-xs text-muted list-disc pl-5 leading-relaxed">
          <li>
            <strong className="text-ink">Layer 1 (Sanitization &amp; Anti-Bypasser):</strong>{" "}
            47-pair curated confusables table (Cyrillic/Greek to Latin), <code>NFKC</code>{" "}
            normalization, zero-width space stripping, and bidi control removal without
            inflating the AI score (Shill &amp; Nandi 2026).
          </li>
          <li>
            <strong className="text-ink">Layer 2 (Stylometry &amp; 6-Sentence Windowing):</strong>{" "}
            Turnitin-style continuous prose filtering, <code>CV</code>, Goh–Barabási (
            <code>B</code>), <code>MTLD</code>, deep syntax (Liu 2026), readability, Lever 8
            punctuation tells (<code>—</code>, <code>;</code>, <code>:</code>), excess
            vocabulary co-occurrence pairs, and local humanizer artifact detection (DAMAGE 2025).
          </li>
          <li>
            <strong className="text-ink">Layer 3 (3 AI Auditors + DNA-GPT):</strong> evaluates
            pattern co-occurrence, paragraph-reshuffle immunity, neutrality bias, paraphrase
            artifacts, and HyPerAlign voice-sample matching during surgical rewrites.
          </li>
          <li>
            <strong className="text-ink">Layer 4 (3-Tier Calibration):</strong>{" "}
            <code>Extra Safe</code>, <code>Balanced</code>, and <code>Aggressive</code> modes;{" "}
            <code>Human / Mixed / AI</code> + 5-tier <code>aiEditedFraction</code>; short-text
            warning (&lt;300 words); and <code>*%</code> masking for low scores (1–19%).
          </li>
        </ul>

        <div className="rounded-xl border border-border bg-[#F9F8F5] p-3.5 space-y-2 text-xs">
          <p className="font-semibold text-ink">Environment Variables (Vercel)</p>
          <p className="text-muted">
            API keys remain strictly server-side. Configure these in{" "}
            <strong className="text-ink">Project Settings → Environment Variables</strong>:
          </p>
          <pre className="rounded-lg bg-[#1E2220] text-[#E6F4EE] p-3 overflow-x-auto font-mono text-[11px] leading-relaxed">
{`AI_API_URL=https://your-api-provider/v1
AI_API_KEY=sk-...
AI_MODEL_1=auditor-model-1
AI_MODEL_2=auditor-model-2
AI_MODEL_3=auditor-model-3
# Optional NVIDIA NIM Decision Classifier
NVIDIA_API_KEY=
NVIDIA_DECIDER_MODEL=perplexity-ai/pplx-decider-v1.3`}
          </pre>
        </div>

        <p className="text-xs text-muted leading-relaxed">
          Transparency note (learned-classifier ceiling): rule-based edits improve human
          readability and lower stylometric/perplexity signals, while commercial neural
          classifiers still read weight-level RLHF artifacts. Do not use this score as the
          sole basis for academic or employment decisions.
        </p>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-border">
          <a
            href="https://github.com/OnecraftMC"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-ink hover:text-emerald transition"
          >
            <Github className="h-3.5 w-3.5" />
            github.com/OnecraftMC
            <ExternalLink className="h-3 w-3 opacity-60" />
          </a>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg bg-emerald text-white text-sm font-medium hover:bg-emerald-dark transition"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
