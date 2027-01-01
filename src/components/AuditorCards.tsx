"use client";

import { AlertCircle, AlertTriangle, CheckCircle2, Clock } from "lucide-react";
import { getPatternById } from "@/lib/humanizer-patterns";
import type { AuditorResult } from "@/lib/types";

interface AuditorCardsProps {
  auditors: AuditorResult[];
}

function severityLabel(sev: "ringan" | "sedang" | "kuat") {
  if (sev === "kuat") return "strong";
  if (sev === "sedang") return "moderate";
  return "minor";
}

function confidenceLabel(conf?: string) {
  if (conf === "tinggi") return "high";
  if (conf === "sedang") return "medium";
  if (conf === "rendah") return "low";
  return conf || "";
}

export function AuditorCards({ auditors }: AuditorCardsProps) {
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-ink">3 AI Auditor Evaluation</h3>
        <span className="text-xs text-muted">Parallel critique &amp; humanizer artifact detection</span>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-3">
        {auditors.map((auditor) => {
          const isOk = auditor.status === "ok";
          return (
            <div
              key={auditor.auditorId}
              className="rounded-xl border border-border bg-surface p-4 flex flex-col gap-3"
            >
              <div className="space-y-1">
                <div className="flex items-start justify-between gap-2">
                  <h4 className="text-sm font-semibold text-ink leading-snug">
                    {auditor.roleName}
                  </h4>
                  {isOk ? (
                    <CheckCircle2 className="h-4 w-4 text-emerald shrink-0 mt-0.5" />
                  ) : (
                    <AlertCircle className="h-4 w-4 text-amber shrink-0 mt-0.5" />
                  )}
                </div>
                <p className="text-[11px] text-muted">{auditor.personaTitle}</p>
                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  <span className="inline-block font-mono text-[10px] px-2 py-0.5 rounded bg-[#2B302D] text-white truncate max-w-full">
                    {auditor.modelId}
                  </span>
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#F1EFEA] text-muted font-medium">
                    Categories {auditor.focusCategories.join(" & ")}
                  </span>
                  {auditor.confidence && isOk && (
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-soft text-emerald font-medium capitalize">
                      {confidenceLabel(auditor.confidence)}
                    </span>
                  )}
                  {auditor.latencyMs !== undefined && isOk && (
                    <span className="inline-flex items-center gap-0.5 text-[10px] text-muted">
                      <Clock className="h-2.5 w-2.5" />
                      {(auditor.latencyMs / 1000).toFixed(1)}s
                    </span>
                  )}
                </div>
              </div>

              <p className="text-xs text-ink/90 leading-relaxed">{auditor.summary}</p>

              {isOk && auditor.humanizerSuspected && (
                <div className="rounded-lg bg-crimson-soft border border-crimson/20 p-2 text-[11px] text-crimson flex items-start gap-1.5 leading-relaxed">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                  <span>
                    <strong>Paraphraser / humanizer suspected:</strong>{" "}
                    {auditor.humanizerNote ||
                      "Awkward synonym swaps or abrupt register shifts detected."}
                  </span>
                </div>
              )}

              {isOk && auditor.aiScoreEstimate !== null && (
                <div className="flex items-center justify-between text-xs pt-1 border-t border-border/80">
                  <span className="text-muted">Focus-area estimate</span>
                  <span className="font-semibold text-ink">
                    {auditor.aiScoreEstimate}%
                  </span>
                </div>
              )}

              {auditor.status === "ok" && auditor.findings.length > 0 && (
                <ul className="space-y-2 pt-1">
                  {auditor.findings.slice(0, 4).map((f) => (
                    <li
                      key={f.id}
                      className="rounded-lg bg-[#F9F8F5] border border-border/70 p-2 text-[11px] leading-relaxed"
                    >
                      <div className="flex items-center justify-between gap-2 mb-0.5">
                        <span className="font-medium text-ink">
                          #{f.patternId} · {getPatternById(f.patternId)?.name ?? "Pattern"}
                        </span>
                        <span
                          className={`uppercase text-[9px] font-semibold px-1.5 py-0.5 rounded ${
                            f.severity === "kuat"
                              ? "bg-crimson-soft text-crimson"
                              : f.severity === "sedang"
                              ? "bg-amber-soft text-amber"
                              : "bg-emerald-soft text-emerald"
                          }`}
                        >
                          {severityLabel(f.severity)}
                        </span>
                      </div>
                      <p className="text-muted line-clamp-2">{f.issue}</p>
                    </li>
                  ))}
                  {auditor.findings.length > 4 && (
                    <li className="text-[11px] text-muted">
                      +{auditor.findings.length - 4} more findings highlighted in the annotated text above.
                    </li>
                  )}
                </ul>
              )}

              {auditor.status !== "ok" && auditor.errorMessage && (
                <div className="rounded-lg bg-amber-soft border border-amber/20 p-2.5 text-[11px] text-[#8E530A]">
                  {auditor.errorMessage}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
