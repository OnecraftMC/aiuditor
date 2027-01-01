"use client";

import { CheckCircle2, Circle, Loader2, MinusCircle } from "lucide-react";
import type { AuditProgressStepId, SensitivityMode } from "@/lib/types";

export interface ProgressStepState {
  id: AuditProgressStepId;
  label: string;
  status: "pending" | "running" | "done" | "skipped";
  detail: string;
}

export const INITIAL_PROGRESS_STEPS: ProgressStepState[] = [
  {
    id: "sanitize",
    label: "Scanning & sanitizing input text",
    status: "pending",
    detail: "Unicode normalization, zero-width space & homoglyph detection",
  },
  {
    id: "heuristics",
    label: "Analyzing stylometric & AI patterns",
    status: "pending",
    detail: "Burstiness (CV, Goh–Barabási), MTLD, deep syntax & 6-sentence windowing",
  },
  {
    id: "auditors",
    label: "Running 3 parallel AI auditors",
    status: "pending",
    detail: "Structural Skeptic, Rhetoric Analyst & Voice Coach",
  },
  {
    id: "scoring",
    label: "Calculating final score & classification",
    status: "pending",
    detail: "Aggregating auditor consensus with adaptive length weighting",
  },
  {
    id: "rewrite",
    label: "Drafting human-centric surgical rewrite",
    status: "pending",
    detail: "Synthesizer integrates findings from all 3 auditors",
  },
  {
    id: "rewrite_check",
    label: "Testing rewrite against stylometry detector",
    status: "pending",
    detail: "Checks citations, numbers, punctuation tells & optional iteration #2",
  },
  {
    id: "reaudit",
    label: "Re-auditing final rewrite with AI auditors",
    status: "pending",
    detail: "Final verification that the revised prose reads cleanly",
  },
];

interface ProgressTrackerProps {
  steps: ProgressStepState[];
  percent: number;
  elapsedSec: number;
  sensitivity: SensitivityMode;
}

export function ProgressTracker({
  steps,
  percent,
  elapsedSec,
  sensitivity,
}: ProgressTrackerProps) {
  const modeLabel =
    sensitivity === "ekstra_aman"
      ? "Extra Safe"
      : sensitivity === "standar"
      ? "Balanced"
      : "Aggressive";

  return (
    <div className="rounded-2xl border border-emerald/25 bg-surface p-5 space-y-4 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <Loader2 className="h-4.5 w-4.5 text-emerald animate-spin shrink-0" />
          <div>
            <h2 className="text-sm font-semibold text-ink">
              Audit &amp; Verification in Progress
            </h2>
            <p className="text-[11px] text-muted">
              Real-time server progress · Mode{" "}
              <span className="font-medium text-ink">{modeLabel}</span>
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-[11px] font-mono text-muted">{elapsedSec}s</span>
          <span className="px-2 py-0.5 rounded-full bg-emerald-soft text-emerald text-xs font-semibold font-mono border border-emerald/20">
            {percent}%
          </span>
        </div>
      </div>

      {/* Progress Bar */}
      <div className="h-2 rounded-full bg-[#EFECE6] overflow-hidden">
        <div
          className="h-full rounded-full bg-emerald transition-all duration-300 ease-out"
          style={{ width: `${Math.max(4, Math.min(100, percent))}%` }}
        />
      </div>

      {/* Step List */}
      <ol className="space-y-2">
        {steps.map((step) => {
          const isRunning = step.status === "running";
          const isDone = step.status === "done";
          const isSkipped = step.status === "skipped";

          return (
            <li
              key={step.id}
              className={`flex items-start gap-2.5 rounded-xl px-3 py-2 border transition ${
                isRunning
                  ? "bg-emerald-soft/45 border-emerald/30"
                  : isDone
                  ? "bg-[#FAF9F6] border-border/70"
                  : isSkipped
                  ? "bg-[#F6F5F1] border-border/40 opacity-65"
                  : "bg-transparent border-transparent opacity-55"
              }`}
            >
              <div className="mt-0.5 shrink-0">
                {isRunning ? (
                  <Loader2 className="h-4 w-4 text-emerald animate-spin" />
                ) : isDone ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald" />
                ) : isSkipped ? (
                  <MinusCircle className="h-4 w-4 text-muted" />
                ) : (
                  <Circle className="h-4 w-4 text-border" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <div
                  className={`text-xs font-medium ${
                    isRunning || isDone ? "text-ink" : "text-muted"
                  }`}
                >
                  {step.label}
                </div>
                <div className="text-[11px] text-muted leading-snug break-words">
                  {step.detail}
                </div>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
