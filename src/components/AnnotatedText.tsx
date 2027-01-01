"use client";

import { useState } from "react";
import { getPatternById } from "@/lib/humanizer-patterns";
import type { AuditFinding } from "@/lib/types";

interface AnnotatedTextProps {
  originalText: string;
  findings: AuditFinding[];
}

interface TextSegment {
  text: string;
  finding?: AuditFinding;
}

function buildSegments(originalText: string, findings: AuditFinding[]): TextSegment[] {
  if (!findings.length) return [{ text: originalText }];

  const lower = originalText.toLowerCase();
  const ranges: Array<{ start: number; end: number; finding: AuditFinding }> = [];

  for (const finding of findings) {
    const target = finding.quote.trim().toLowerCase();
    if (!target || target.length < 3) continue;
    const idx = lower.indexOf(target);
    if (idx === -1) continue;
    const end = idx + target.length;
    const overlaps = ranges.some((r) => idx < r.end && end > r.start);
    if (!overlaps) {
      ranges.push({ start: idx, end, finding });
    }
  }

  if (!ranges.length) return [{ text: originalText }];

  ranges.sort((a, b) => a.start - b.start);

  const segments: TextSegment[] = [];
  let cursor = 0;

  for (const range of ranges) {
    if (range.start > cursor) {
      segments.push({ text: originalText.slice(cursor, range.start) });
    }
    segments.push({
      text: originalText.slice(range.start, range.end),
      finding: range.finding,
    });
    cursor = range.end;
  }

  if (cursor < originalText.length) {
    segments.push({ text: originalText.slice(cursor) });
  }

  return segments;
}

export function AnnotatedText({ originalText, findings }: AnnotatedTextProps) {
  const [selected, setSelected] = useState<AuditFinding | null>(findings[0] ?? null);
  const segments = buildSegments(originalText, findings);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-ink">
          Annotated Text <span className="font-mono text-xs text-muted">[flagged spans]</span>
        </h3>
        <span className="text-xs text-muted">
          {findings.length} {findings.length === 1 ? "finding" : "findings"} · click a highlight for details
        </span>
      </div>

      <div className="rounded-xl border border-border bg-[#FCFBFA] p-4 text-sm leading-7 text-ink whitespace-pre-wrap">
        {segments.map((seg, i) => {
          if (!seg.finding) return <span key={i}>{seg.text}</span>;
          const isSelected = selected?.id === seg.finding.id;
          const colorCls =
            seg.finding.severity === "kuat"
              ? "bg-crimson-soft text-crimson border-crimson/35"
              : seg.finding.severity === "sedang"
              ? "bg-amber-soft text-[#9A5B0E] border-amber/35"
              : "bg-emerald-soft text-emerald-dark border-emerald/30";

          return (
            <button
              key={seg.finding.id}
              type="button"
              onClick={() => setSelected(seg.finding!)}
              className={`inline text-left rounded px-1 py-0.5 mx-0.5 border transition ${colorCls} ${
                isSelected ? "ring-2 ring-offset-1 ring-ink/20 font-medium" : "hover:opacity-85"
              }`}
              title={`Pattern #${seg.finding.patternId} (${seg.finding.auditorName})`}
            >
              [{seg.text}]
            </button>
          );
        })}
      </div>

      {selected && (
        <div className="rounded-xl border border-border bg-surface p-3.5 text-xs space-y-1.5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-ink">
              Pattern #{selected.patternId} ({selected.category}):{" "}
              {getPatternById(selected.patternId)?.name ?? "AI Style Pattern"}
            </span>
            <span className="text-[11px] px-2 py-0.5 rounded-full bg-[#F1EFEA] text-muted font-medium">
              {selected.auditorName}
            </span>
          </div>
          <p className="text-muted leading-relaxed">
            <strong className="text-ink font-medium">Note:</strong> {selected.issue}
          </p>
          <p className="text-emerald-dark leading-relaxed">
            <strong className="font-medium">Suggestion:</strong> {selected.suggestion}
          </p>
        </div>
      )}
    </div>
  );
}
