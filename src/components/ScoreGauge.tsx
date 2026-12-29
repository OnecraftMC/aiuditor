"use client";

import type { CategoryScore } from "@/lib/types";

interface ScoreGaugeProps {
  percentage: number;
  riskLevel: "Rendah" | "Sedang" | "Tinggi";
  riskSummary: string;
  categoryScores: CategoryScore[];
  heuristicScore: number;
  auditorConsensusScore: number | null;
  activeAuditorCount: number;
}

export function ScoreGauge({
  percentage,
  riskLevel,
  riskSummary,
  categoryScores,
  heuristicScore,
  auditorConsensusScore,
  activeAuditorCount,
}: ScoreGaugeProps) {
  const clamped = Math.max(0, Math.min(100, percentage));
  const radius = 38;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (clamped / 100) * circumference;

  const toneColor =
    riskLevel === "Tinggi"
      ? "#C0392B"
      : riskLevel === "Sedang"
      ? "#C97A1A"
      : "#0F7A5A";

  const badgeClasses =
    riskLevel === "Tinggi"
      ? "bg-crimson-soft text-crimson border-crimson/20"
      : riskLevel === "Sedang"
      ? "bg-amber-soft text-amber border-amber/20"
      : "bg-emerald-soft text-emerald border-emerald/20";

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center gap-4 pb-5 border-b border-border">
        <div className="relative h-24 w-24 shrink-0">
          <svg className="h-24 w-24 -rotate-90" viewBox="0 0 96 96">
            <circle
              cx="48"
              cy="48"
              r={radius}
              fill="none"
              stroke="#EAE8E1"
              strokeWidth="9"
            />
            <circle
              cx="48"
              cy="48"
              r={radius}
              fill="none"
              stroke={toneColor}
              strokeWidth="9"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={dashOffset}
              className="transition-all duration-700 ease-out"
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="text-xl font-bold tracking-tight text-ink">
              {clamped}%
            </span>
          </div>
        </div>

        <div className="space-y-1.5 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-semibold text-ink">Indikasi Gaya AI</h2>
            <span
              className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border ${badgeClasses}`}
            >
              {riskLevel}
            </span>
          </div>
          <p className="text-sm text-muted leading-relaxed">{riskSummary}</p>
          <div className="flex flex-wrap gap-x-4 gap-y-1 pt-1 text-xs text-muted">
            <span>
              Heuristik teks:{" "}
              <strong className="text-ink font-medium">{heuristicScore}%</strong>
            </span>
            <span>
              Konsensus auditor ({activeAuditorCount}/3):{" "}
              <strong className="text-ink font-medium">
                {auditorConsensusScore !== null ? `${auditorConsensusScore}%` : "Mode offline"}
              </strong>
            </span>
          </div>
        </div>
      </div>

      <div>
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-semibold text-ink">
            Analisis Pola Humanizer (A–F)
          </h3>
          <span className="text-xs text-muted">26 pola gaya tulis</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3">
          {categoryScores.map((cat) => {
            const barColor =
              cat.score >= 60
                ? "bg-crimson"
                : cat.score >= 30
                ? "bg-amber"
                : "bg-emerald";
            const textColor =
              cat.score >= 60
                ? "text-crimson"
                : cat.score >= 30
                ? "text-amber"
                : "text-emerald";

            return (
              <div key={cat.category} className="space-y-1">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="text-ink font-medium truncate">
                    Pola {cat.category}: {cat.label}
                  </span>
                  <span className={`font-semibold shrink-0 ${textColor}`}>
                    {cat.score}%
                  </span>
                </div>
                <div className="h-2 w-full rounded-full bg-[#ECEAE3] overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-500 ${barColor}`}
                    style={{ width: `${Math.max(cat.score > 0 ? 4 : 0, cat.score)}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
