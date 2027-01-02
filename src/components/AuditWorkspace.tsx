"use client";

import { useEffect, useRef, useState } from "react";
import { RevisionReview } from "./RevisionReview";
import {
  AlertTriangle,
  Check,
  Copy,
  Download,
  FileText,
  Github,
  Info,
  Loader2,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Upload,
} from "lucide-react";
import { AboutModal } from "./AboutModal";
import { ModelPickerModal } from "./ModelPickerModal";
import { AnnotatedText } from "./AnnotatedText";
import { AuditorCards } from "./AuditorCards";
import {
  INITIAL_PROGRESS_STEPS,
  ProgressTracker,
  type ProgressStepState,
} from "./ProgressTracker";
import { ScoreGauge } from "./ScoreGauge";
import type {
  AuditProgressEvent,
  AuditResponse,
  EnvStatus,
  LanguageMode,
  RegisterMode,
  SensitivityMode,
} from "@/lib/types";

const SAMPLE_TEXT = `In today's rapidly evolving digital landscape, leveraging artificial intelligence is not just about boosting productivity, but also about fostering sustainable practices. Moreover, behind every instant response lies a vast network of servers that requires both electricity and water continuously. Water plays a crucial role in cooling heat-generating hardware (Sandalow et al. 15-30), while electricity powers the core infrastructure inside modern data centers. Consequently, these resources must remain intricately balanced to ensure optimal performance (Gröger et al. sec. 2.2.1). In conclusion, by adopting a meticulous and holistic approach, organizations can navigate these challenges and unlock the full potential of responsible AI.`;

export function AuditWorkspace() {
  const [inputTab, setInputTab] = useState<"text" | "file">("text");
  const [text, setText] = useState(SAMPLE_TEXT);
  const [previousDraft, setPreviousDraft] = useState<{ text: string; fileName: string | null } | null>(null);
  const [register, setRegister] = useState<RegisterMode>("Akademik");
  const [language, setLanguage] = useState<LanguageMode>("en");
  const [sensitivity, setSensitivity] = useState<SensitivityMode>("agresif");
  const [styleSample, setStyleSample] = useState("");
  const [preserveOpening, setPreserveOpening] = useState(false);
  const [fileName, setFileName] = useState<string | null>(null);
  const [isParsingFile, setIsParsingFile] = useState(false);

  const [envStatus, setEnvStatus] = useState<EnvStatus | null>(null);
  const [isAuditing, setIsAuditing] = useState(false);
  const [progressSteps, setProgressSteps] = useState<ProgressStepState[]>(INITIAL_PROGRESS_STEPS);
  const [progressPercent, setProgressPercent] = useState(0);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<AuditResponse | null>(null);

  const [copiedRewrite, setCopiedRewrite] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [modelPickerOpen, setModelPickerOpen] = useState(false);
  const [selectedModels, setSelectedModels] = useState<string[]>(["", "", ""]);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    fetch("/api/status")
      .then((res) => (res.ok ? res.json() : null))
      .then((data: EnvStatus | null) => {
        if (data) setEnvStatus(data);
      })
      .catch(() => null);
  }, []);

  useEffect(() => {
    try {
      const stored = JSON.parse(localStorage.getItem("humanizer-audit-models") || "[]");
      if (Array.isArray(stored)) setSelectedModels([0, 1, 2].map(index => typeof stored[index] === "string" ? stored[index] : ""));
    } catch { /* Ignore unavailable or invalid local preferences. */ }
  }, []);

  useEffect(() => {
    if (!isAuditing) return;
    setElapsedSec(0);
    const id = setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(id);
  }, [isAuditing]);

  const wordCount = text.trim() ? text.trim().split(/\s+/).filter(Boolean).length : 0;
  const charCount = text.length;

  async function handleFileUpload(file: File) {
    setResult(null);
    setError(null);
    setIsParsingFile(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch("/api/parse-file", {
        method: "POST",
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to read file.");
      setText(data.text);
      setPreviousDraft(null);
      setFileName(data.fileName);
      setInputTab("text");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to process file.");
    } finally {
      setIsParsingFile(false);
    }
  }

  async function handleRunAudit() {
    setResult(null);
    setError(null);
    if (text.trim().length < 20) {
      setError("Please enter at least 20 characters before running the audit.");
      return;
    }

    setProgressSteps(INITIAL_PROGRESS_STEPS.map((s) => ({ ...s })));
    setProgressPercent(2);
    setIsAuditing(true);

    try {
      const res = await fetch("/api/audit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, register, language, sensitivity, styleSample: styleSample.trim() || undefined, preserveOpening, models: selectedModels }),
      });

      const contentType = res.headers.get("content-type") || "";
      if (!res.ok || contentType.includes("application/json")) {
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || "Failed to process audit.");
        setResult(data as AuditResponse);
        return;
      }

      if (!res.body) {
        throw new Error("Your browser does not support streaming responses.");
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let gotResult = false;

      const processEvent = (ev: AuditProgressEvent) => {
        if (ev.type === "progress" && ev.step) {
          if (typeof ev.percent === "number") setProgressPercent(ev.percent);
          setProgressSteps((prev) =>
            prev.map((step) =>
              step.id === ev.step
                ? {
                    ...step,
                    status: ev.status || step.status,
                    detail: ev.detail || step.detail,
                  }
                : step
            )
          );
        } else if (ev.type === "result" && ev.payload) {
          gotResult = true;
          setProgressPercent(100);
          setResult(ev.payload);
          setIsAuditing(false);
        } else if (ev.type === "error") {
          throw new Error(ev.error || "Terjadi kesalahan saat memproses audit.");
        }
      };

      const parseAndHandleLine = (rawLine: string) => {
        const trimmedLine = rawLine.trim();
        if (!trimmedLine) return;
        let ev: AuditProgressEvent;
        try {
          ev = JSON.parse(trimmedLine) as AuditProgressEvent;
        } catch {
          console.warn("Baris stream NDJSON dilewati:", trimmedLine.slice(0, 120));
          return;
        }
        processEvent(ev);
      };

      while (true) {
        const { value, done } = await reader.read();
        if (value) {
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split(/\r?\n/);
          buffer = lines.pop() || "";
          for (const line of lines) {
            parseAndHandleLine(line);
          }
        }
        if (done) {
          buffer += decoder.decode();
          break;
        }
      }

      if (buffer.trim()) {
        for (const line of buffer.split(/\r?\n/)) {
          parseAndHandleLine(line);
        }
      }

      if (!gotResult) {
        throw new Error(
          "Server connection closed before the final result arrived (likely a model/Vercel timeout). Retry or shorten the text."
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Terjadi kesalahan koneksi.");
    } finally {
      setIsAuditing(false);
    }
  }

  function handleCopyRewrite() {
    if (!result?.combinedRewrite) return;
    navigator.clipboard.writeText(result.combinedRewrite);
    setCopiedRewrite(true);
    setTimeout(() => setCopiedRewrite(false), 1800);
  }

  function handleDownloadReport(format: "md" | "json") {
    if (!result) return;
    let content = "";
    let mime = "text/plain";
    if (format === "json") {
      content = JSON.stringify(result, null, 2);
      mime = "application/json";
    } else {
      const findingsMd = result.mergedFindings
        .map(
          (f) =>
            `- **Pattern #${f.patternId} (${f.category}, ${f.severity})** — "${f.quote}"\n  - Note (${f.auditorName}): ${f.issue}\n  - Suggestion: ${f.suggestion}`
        )
        .join("\n");
      const segmentsMd = result.segments
        .map(
          (s) =>
            `- Segment ${s.index} (words ${s.startWord}–${s.endWord}): **${s.score}%** (${s.label}, CV ${s.cv.toFixed(2)}, TTR ${s.ttr.toFixed(2)})`
        )
        .join("\n");
      const warningsMd = result.warnings.map((w) => `- ${w}`).join("\n");

      const rv = result.rewriteVerification;
      const count = rv?.reauditAuditors.filter(
        (a) => a.status === "ok" && typeof a.aiScoreEstimate === "number" && a.auditorId !== rv.excludedSelfAuditorId
      ).length ?? 0;
      const rvMd = rv
        ? `\n## Rewrite Verification\n- **Verdict:** ${rv.cleanVerdict} (${rv.method}, ${rv.iterationsUsed} iterasi)\n- **Score Before → After:** ${rv.originalScore}% → ${rv.rewriteScore}% (${rv.scoreDelta > 0 ? "+" : ""}${rv.scoreDelta} poin, kelas: ${rv.rewriteClassification})\n- **Sentence Length CV:** ${rv.beforeMetrics.cvSentenceLength.toFixed(2)} → ${rv.afterMetrics.cvSentenceLength.toFixed(2)}\n- **Goh–Barabási (B):** ${rv.beforeMetrics.burstinessB.toFixed(2)} → ${rv.afterMetrics.burstinessB.toFixed(2)}\n- **Remaining Clichés:** ${rv.remainingCliches.length > 0 ? rv.remainingCliches.join(", ") : "None"}\n- **Fact & Citation Preservation:** ${rv.factCheck.preservedCount}/${rv.factCheck.totalFacts} utuh${rv.factCheck.missingFacts.length > 0 ? ` (hilang: ${rv.factCheck.missingFacts.join(", ")})` : ""}\n- **Re-Audit Consensus (${count} valid):** ${rv.reauditConsensusScore === null ? "N/A" : rv.reauditConsensusScore + "%"}\n`
        : "";
      const decMd = result.decisionMetrics?.available ? `\n- Decision Classifier (${result.decisionMetrics.modelId}): AI style ${result.decisionMetrics.aiStyleScorePct}% (${result.decisionMetrics.aiStyleLevel.toFixed(2)}/4) · Neutrality ${result.decisionMetrics.neutralityScore.toFixed(2)}/3 · Humanizer prob ${Math.round(result.decisionMetrics.humanizerArtifactProb * 100)}% · Injection prob ${Math.round(result.decisionMetrics.promptInjectionProb * 100)}% · Located spans ${result.decisionMetrics.locatedSpans.length}` : "";
      const dnaMd = result.logprobMetrics?.available ? `\n- DNA-GPT Black-Box Overlap: ${result.logprobMetrics.dnaOverlapScore}% (3-gram ${result.logprobMetrics.overlap3Pct}%, 4-gram ${result.logprobMetrics.overlap4Pct}%, ${result.logprobMetrics.matchedNgrams} matches)` : "";
      content = `# Humanizer Audit v4.0 Report\n> app by hapis · https://github.com/OnecraftMC · blader/humanizer v5.0.2 + harshaneel/humanize + jalaalrd/anti-ai-slop-writing\n\n- **Mode Sensitivity:** ${result.sensitivity}\n- **Classification:** ${result.classification} (${result.displayScore} · risk: ${result.riskLevel})\n- **AI-Edited Fraction (ai-check):** ${result.aiEditedFraction}\n- **Humanizer / Paraphrase Suspected:** ${result.paraphraseSuspected ? `Ya (${result.paraphraseReason || "terdeteksi artefak"})` : "Tidak"}\n- **Confidence:** ${result.confidenceLevel}${result.shortTextWarning ? " (Warning: text <300 words)" : ""}\n- **Register:** ${result.registerUsed} (adjustment ${result.scoringBreakdown.registerAdjustment})\n- **Stylometry & Heuristics:** ${result.scoringBreakdown.heuristicScore}% (weight ${Math.round(result.scoringBreakdown.heuristicWeight * 100)}%)\n- **Auditor Consensus:** ${result.scoringBreakdown.auditorConsensusScore ?? "N/A"}% (weight ${Math.round(result.scoringBreakdown.auditorWeight * 100)}%)\n- **Sanitization / Anti-Bypasser:** ${result.obfuscation.summary}\n\n## Stylometry & Forensic Metrics v4.0\n- Sentence length CV: ${result.heuristics.cvSentenceLength.toFixed(3)} · Paragraph CV: ${result.heuristics.paragraphCv.toFixed(3)}\n- Goh–Barabási (B): ${result.heuristics.burstinessB.toFixed(3)}\n- TTR: ${result.heuristics.ttr.toFixed(3)} · MTLD: ${result.heuristics.mtld.toFixed(1)}\n- Shannon Word Entropy: ${result.heuristics.wordEntropyBits.toFixed(3)} bits\n- Deep Syntax (?/100k · kurung/100k): ${result.heuristics.questionMarkRate.toFixed(2)} · ${result.heuristics.parentheticalRate.toFixed(2)}\n- Flesch Reading Ease: ${result.heuristics.fleschReadingEase.toFixed(1)} · Words ≤5 chars: ${Math.round(result.heuristics.shortWordRatio * 100)}%\n- Kontraksi EN / ID particles: ${result.heuristics.contractionRate.toFixed(2)} / ${result.heuristics.indonesianParticleRate.toFixed(2)} per 100 kata\n- Humanizer Artifacts Lokal: ${result.heuristics.humanizerArtifactScore}/100 · Excess pairs: ${result.heuristics.excessPairHits.join(", ") || "none"}\n- Lever 2 & 8 (3-kalimat datar / ; / : / ! / ... / #): ${result.heuristics.consecutiveUniformRuns} / ${result.heuristics.semicolonCount} / ${result.heuristics.midColonCount} / ${result.heuristics.exclamationCount} / ${result.heuristics.ellipsisCount} / ${result.heuristics.hashtagStackCount}\n- ID markers (peN-...-an / namun / causal): ${result.heuristics.peNPrefixCount} / ${result.heuristics.namunPivotCount} / ${result.heuristics.causalStackCount}${dnaMd}${decMd}\n\n## Segment Map\n${segmentsMd}\n\n## Calibration Notes\n${warningsMd || "- None peringatan."}\n\n## Findings\n${findingsMd || "None temuan signifikan."}\n\n## Revised Text\n${result.combinedRewrite || "(Unavailable — configure the 3 model env vars in Vercel)"}\n${rvMd}`;
      mime = "text/markdown";
    }

    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `humanizer-audit-report.${format}`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const configuredCount = envStatus?.configuredCount ?? 0;

  return (
    <div className="min-h-screen flex flex-col bg-canvas">
      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-border bg-surface/95 backdrop-blur">
        <div className="max-w-[1400px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src="/logo.png"
              alt="Humanizer Audit logo"
              className="h-9 w-9 rounded-xl border border-border object-cover bg-white shrink-0"
            />
            <div className="leading-tight min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="text-base font-bold text-ink truncate">
                  Humanizer Audit
                </h1>
                <span className="hidden sm:inline-block text-[10px] font-medium px-2 py-0.5 rounded-full bg-emerald-soft text-emerald border border-emerald/20">
                  v4.1 · Anti-Bias + Robust CV
                </span>
              </div>
              <p className="text-[11px] text-muted truncate">app by hapis</p>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setModelPickerOpen(true)}
              className={`hidden md:inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium border transition ${
                configuredCount === 3
                  ? "bg-emerald-soft text-emerald border-emerald/20"
                  : configuredCount > 0
                  ? "bg-amber-soft text-amber border-amber/20"
                  : "bg-[#F2F0EB] text-muted border-border"
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  configuredCount === 3
                    ? "bg-emerald"
                    : configuredCount > 0
                    ? "bg-amber"
                    : "bg-muted"
                }`}
              />
              {envStatus
                ? configuredCount === 3
                  ? "3 Auditor Aktif"
                  : configuredCount > 0
                  ? `${configuredCount}/3 Auditor Aktif`
                  : "Local Stylometry Mode"
                : "Mengecek Env..."}
            </button>

            <a
              href="https://github.com/OnecraftMC"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-border bg-surface text-xs font-medium text-ink hover:bg-[#F3F1EC] transition"
              title="GitHub OnecraftMC"
            >
              <Github className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">GitHub</span>
            </a>

            <button
              type="button"
              onClick={() => setAboutOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border bg-surface text-xs font-medium text-ink hover:bg-[#F3F1EC] transition"
            >
              <Info className="h-3.5 w-3.5" />
              About
            </button>
          </div>
        </div>
      </header>

      {/* Main Split Workspace */}
      <main className="flex-1 max-w-[1400px] w-full mx-auto px-4 sm:px-6 py-6">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left Panel: Input */}
          <fieldset disabled={isAuditing || isParsingFile} className="min-w-0 lg:col-span-5 lg:sticky lg:top-20 lg:self-start lg:max-h-[calc(100vh-6rem)] lg:overflow-y-auto rounded-2xl border border-border bg-surface p-5 space-y-4">
            <div className="flex items-center gap-1 p-1 rounded-xl bg-[#F3F1EC] w-fit">
              <button
                type="button"
                onClick={() => setInputTab("text")}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition ${
                  inputTab === "text"
                    ? "bg-surface text-ink shadow-sm"
                    : "text-muted hover:text-ink"
                }`}
              >
                <FileText className="h-3.5 w-3.5" />
                Teks / Paragraf
              </button>
              <button
                type="button"
                onClick={() => setInputTab("file")}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition ${
                  inputTab === "file"
                    ? "bg-surface text-ink shadow-sm"
                    : "text-muted hover:text-ink"
                }`}
              >
                <Upload className="h-3.5 w-3.5" />
                Upload File
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <label className="text-xs text-muted flex items-center gap-1.5">
                  Register:
                  <select
                    value={register}
                    onChange={(e) => { setResult(null); setRegister(e.target.value as RegisterMode); }}
                    className="rounded-lg border border-border bg-[#FCFBFA] px-2 py-1 text-xs font-medium text-ink focus:outline-none focus:border-emerald"
                  >
                    <option value="Akademik">Academic</option>
                    <option value="Profesional">Professional</option>
                    <option value="Santai/Blog">Casual / Blog</option>
                    <option value="Bebas">Freeform</option>
                  </select>
                </label>

                <label className="text-xs text-muted flex items-center gap-1.5">
                  Language:
                  <select
                    value={language}
                    onChange={(e) => { setResult(null); setLanguage(e.target.value as LanguageMode); }}
                    className="rounded-lg border border-border bg-[#FCFBFA] px-2 py-1 text-xs font-medium text-ink focus:outline-none focus:border-emerald"
                  >
                    <option value="auto">Auto</option>
                    <option value="id">Indonesian</option>
                    <option value="en">English</option>
                  </select>
                </label>

                <label className="text-xs text-muted flex items-center gap-1.5">
                  Sensitivity:
                  <select
                    value={sensitivity}
                    onChange={(e) => { setResult(null); setSensitivity(e.target.value as SensitivityMode); }}
                    className={`rounded-lg border px-2 py-1 text-xs font-semibold focus:outline-none ${
                      sensitivity === "agresif"
                        ? "border-rose-300 bg-rose-50 text-rose-700"
                        : sensitivity === "ekstra_aman"
                        ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                        : "border-border bg-[#FCFBFA] text-ink focus:border-emerald"
                    }`}
                  >
                    <option value="ekstra_aman">Extra Safe (Low FPR)</option>
                    <option value="standar">Balanced (Standard)</option>
                    <option value="agresif">Aggressive (Strict)</option>
                  </select>
                </label>
              </div>

              <span className="text-[11px] text-muted">
                {wordCount} words · {charCount.toLocaleString("en-US")} chars
              </span>
            </div>

            <details className="rounded-lg border border-border/80 bg-[#F9F8F5] px-3 py-2 text-xs">
              <summary className="cursor-pointer font-medium text-ink select-none">
                Author Voice Sample (Optional · HyPerAlign Few-Shot)
              </summary>
              <div className="mt-2.5 space-y-2">
                <textarea
                  value={styleSample}
                  onChange={(e) => { setResult(null); setStyleSample(e.target.value); }}
                  rows={3}
                  maxLength={1800}
                  placeholder="Paste 1–2 paragraphs of your own authentic writing (any topic). The synthesizer will mirror your cadence and diction without AI clichés."
                  className="w-full rounded-lg border border-border bg-white px-2.5 py-2 text-xs text-ink placeholder:text-muted/70 focus:border-emerald focus:outline-none"
                />
                <label className="flex items-center gap-2 text-[11px] text-muted cursor-pointer">
                  <input
                    type="checkbox"
                    checked={preserveOpening}
                    onChange={(e) => { setResult(null); setPreserveOpening(e.target.checked); }}
                    className="rounded border-border text-emerald focus:ring-emerald"
                  />
                  Preserve the original opening sentence (+Snippet)
                </label>
              </div>
            </details>

            {fileName && (
              <div className="flex items-center justify-between gap-2 rounded-lg bg-emerald-soft border border-emerald/20 px-3 py-1.5 text-xs text-emerald-dark">
                <span className="truncate">Active file: {fileName}</span>
                <button
                  type="button"
                  onClick={() => setFileName(null)}
                  className="text-[11px] underline shrink-0"
                >
                  Clear label
                </button>
              </div>
            )}

            {inputTab === "text" ? (
              <textarea
                value={text}
                onChange={(e) => { setResult(null); setText(e.target.value); }}
                rows={14}
                placeholder="Paste a paragraph, article, or draft to audit here..."
                className="w-full rounded-xl border border-border bg-[#FCFBFA] p-4 text-sm leading-relaxed text-ink placeholder:text-muted/70 focus:outline-none focus:border-emerald focus:ring-2 focus:ring-emerald/15 resize-y"
              />
            ) : (
              <div
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  const dropped = e.dataTransfer.files?.[0];
                  if (dropped) handleFileUpload(dropped);
                }}
                onClick={() => fileInputRef.current?.click()}
                className="h-[320px] rounded-xl border-2 border-dashed border-border bg-[#FCFBFA] hover:border-emerald/50 hover:bg-emerald-soft/20 transition cursor-pointer flex flex-col items-center justify-center p-6 text-center gap-3"
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".txt,.md,.docx,.pdf"
                  className="hidden"
                  onChange={(e) => {
                    const selected = e.target.files?.[0];
                    if (selected) handleFileUpload(selected);
                  }}
                />
                {isParsingFile ? (
                  <>
                    <Loader2 className="h-8 w-8 text-emerald animate-spin" />
                    <p className="text-sm font-medium text-ink">
                      Extracting text from file...
                    </p>
                  </>
                ) : (
                  <>
                    <div className="h-12 w-12 rounded-2xl bg-emerald-soft flex items-center justify-center text-emerald">
                      <Upload className="h-6 w-6" />
                    </div>
                    <div className="space-y-1">
                      <p className="text-sm font-medium text-ink">
                        Drag and drop a file here, or click to browse
                      </p>
                      <p className="text-xs text-muted">
                        Supports .txt, .md, .docx, and .pdf (max 5 MB)
                      </p>
                    </div>
                  </>
                )}
              </div>
            )}

            {error && (
              <div className="rounded-xl border border-crimson/25 bg-crimson-soft px-3.5 py-2.5 text-xs text-crimson">
                {error}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <button
                type="button"
                onClick={handleRunAudit}
                disabled={isAuditing || isParsingFile}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-dark disabled:opacity-60 disabled:cursor-not-allowed transition shadow-sm"
              >
                {isAuditing ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Mengaudit...
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4" />
                    Audit Now
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  setPreviousDraft(null);
                  setText("");
                  setFileName(null);
                  setResult(null);
                  setError(null);
                }}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-muted hover:text-ink transition"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset
              </button>
            </div>
            {previousDraft && (
              <button type="button" className="text-sm font-medium text-emerald underline" onClick={() => {
                setText(previousDraft.text);
                setFileName(previousDraft.fileName);
                setPreviousDraft(null);
                setInputTab("text");
                setResult(null);
                setError(null);
              }}>Urungkan revisi terakhir</button>
            )}
          </fieldset>

          {/* Right Panel: Results */}
          <section className="lg:col-span-7 rounded-2xl border border-border bg-surface p-5 space-y-6">
            {isAuditing && (
              <ProgressTracker
                steps={progressSteps}
                percent={progressPercent}
                elapsedSec={elapsedSec}
                sensitivity={sensitivity}
              />
            )}

            {!result && !isAuditing && error && (
              <div className="rounded-2xl border border-crimson/25 bg-crimson-soft/70 p-5 space-y-3">
                <div className="flex items-center gap-2 text-crimson font-semibold text-sm">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  <span>Audit Failed</span>
                </div>
                <p className="text-xs text-crimson/90 leading-relaxed">{error}</p>
                <button
                  type="button"
                  onClick={handleRunAudit}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-crimson px-3.5 py-1.5 text-xs font-semibold text-white hover:opacity-90 transition"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Retry Audit
                </button>
              </div>
            )}

            {!result && !isAuditing && !error && (
              <div className="py-16 px-4 text-center space-y-3">
                <div className="mx-auto h-12 w-12 rounded-2xl bg-emerald-soft flex items-center justify-center text-emerald">
                  <Sparkles className="h-6 w-6" />
                </div>
                <h2 className="text-base font-semibold text-ink">
                  Siap mengaudit tulisanmu
                </h2>
                <p className="text-sm text-muted max-w-md mx-auto leading-relaxed">
                  Click <strong className="text-ink">Audit Now</strong> to run
                  menjalankan sanitasi anti-bypasser, stilometri 2026 (
                  <span className="font-mono text-xs">CV, B, TTR, MTLD, Entropy</span>),
                  segment map, and 3 parallel AI auditors.
                </p>
                {envStatus && configuredCount === 0 && (
                  <p className="text-xs text-[#9A5B0E] bg-amber-soft border border-amber/20 rounded-xl px-4 py-2.5 max-w-md mx-auto">
                    API environment variables are not configured — running local sanitization &amp;
                    stilometri lokal. Atur <span className="font-mono">AI_API_URL</span>,{" "}
                    <span className="font-mono">AI_API_KEY</span>, dan{" "}
                    <span className="font-mono">AI_MODEL_1..3</span> in Vercel to enable
                    mengaktifkan 3 auditor AI.
                  </p>
                )}
              </div>
            )}



            {result && !isAuditing && (
              <>
                <ScoreGauge
                  percentage={result.finalAiPercentage}
                  displayScore={result.displayScore}
                  maskedLowScore={result.maskedLowScore}
                  classification={result.classification}
                  confidenceLevel={result.confidenceLevel}
                  riskLevel={result.riskLevel}
                  riskSummary={result.riskSummary}
                  categoryScores={result.categoryScores}
                  heuristicScore={result.scoringBreakdown.heuristicScore}
                  auditorConsensusScore={result.scoringBreakdown.auditorConsensusScore}
                  heuristicWeight={result.scoringBreakdown.heuristicWeight}
                  auditorWeight={result.scoringBreakdown.auditorWeight}
                  registerAdjustment={result.scoringBreakdown.registerAdjustment}
                  activeAuditorCount={result.scoringBreakdown.activeAuditorCount}
                />

                {/* Calibration Warnings & Anti-Bypasser Status */}
                {(result.obfuscation.hasObfuscation || result.warnings.length > 0) && (
                  <div className="space-y-2">
                    {result.obfuscation.hasObfuscation && (
                      <div className="rounded-xl border border-crimson/25 bg-crimson-soft px-3.5 py-2.5 text-xs text-crimson space-y-1">
                        <div className="flex items-center gap-1.5 font-semibold">
                          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                          <span>
                            Obfuscation / Anti-Bypasser Detected (Risk{" "}
                            {result.obfuscation.obfuscationRiskScore}%)
                          </span>
                        </div>
                        <p>{result.obfuscation.summary}</p>
                        {result.obfuscation.samples.length > 0 && (
                          <p className="font-mono text-[10px] opacity-90">
                            Samples: {result.obfuscation.samples.join(" · ")}
                          </p>
                        )}
                      </div>
                    )}

                    {result.warnings.length > 0 && (
                      <div className="rounded-xl border border-amber/20 bg-amber-soft/70 px-3.5 py-2.5 text-xs text-[#8E530A] space-y-1">
                        <div className="flex items-center gap-1.5 font-semibold">
                          <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                          <span>Catatan Kalibrasi &amp; Pengaman False Positive</span>
                        </div>
                        <ul className="list-disc pl-4 space-y-0.5 leading-relaxed">
                          {result.warnings.map((w, i) => (
                            <li key={i}>{w}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                )}

                {/* Stylometric Diagnostics */}
                <div className="pt-4 border-t border-border space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-ink">
                      Diagnostik Stilometri (Riset 2026)
                    </h3>
                    <span className="text-[11px] text-muted">
                      {result.heuristics.wordCount} words · {result.heuristics.sentenceCount} sentences ·{" "}
                      {result.heuristics.cooccurrenceCategories}/6 kategori aktif
                    </span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                    <StatTile
                      label="CV / Robust CV"
                      value={`${result.heuristics.cvSentenceLength.toFixed(2)} / ${result.heuristics.robustCv.toFixed(2)}`}
                      hint={`Median ${result.heuristics.medianSentenceLength.toFixed(0)} words · ${
                        Math.min(result.heuristics.cvSentenceLength, result.heuristics.robustCv) < 0.32
                          ? "Seragam (ciri AI)"
                          : Math.min(result.heuristics.cvSentenceLength, result.heuristics.robustCv) < 0.45
                          ? "Cukup datar"
                          : "Fluktuatif alami"
                      }`}
                    />
                    <StatTile
                      label="Goh–Barabási (B)"
                      value={result.heuristics.burstinessB.toFixed(2)}
                      hint={
                        result.heuristics.burstinessB < -0.65
                          ? "Periodik / datar"
                          : "Ritme alami (→0)"
                      }
                    />
                    <StatTile
                      label="TTR / MTLD"
                      value={`${result.heuristics.ttr.toFixed(2)} / ${result.heuristics.mtld.toFixed(0)}`}
                      hint="Keragaman leksikal"
                    />
                    <StatTile
                      label="Shannon Entropy"
                      value={`${result.heuristics.wordEntropyBits.toFixed(2)} bits`}
                      hint="Ketidakpastian diksi"
                    />
                    <StatTile
                      label="Kepadatan Laporan Faktual"
                      value={`${Math.round(result.heuristics.factualReportDensity * 100)}%`}
                      hint={
                        result.heuristics.factualReportDensity >= 0.5
                          ? "LLM data-summary pattern"
                          : "Wajar"
                      }
                    />
                    <StatTile
                      label={
                        result.detectedLanguage === "id"
                          ? "Sinyal ID (peN / namun / kausal)"
                          : "Em-Dash / Pasif"
                      }
                      value={
                        result.detectedLanguage === "id"
                          ? `${result.heuristics.peNPrefixCount} / ${result.heuristics.namunPivotCount} / ${result.heuristics.causalStackCount}`
                          : `${result.heuristics.emDashCount} / ${(result.heuristics.passiveRatio * 100).toFixed(1)}%`
                      }
                      hint={
                        result.detectedLanguage === "id"
                          ? "Hidayat 2026 & BAHTERASIA"
                          : "Struktur & tanda pisah"
                      }
                    />
                  </div>
                </div>

                {/* Forensic Research Signals v3.0 */}
                <div className="pt-4 border-t border-border space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-ink">
                      Forensic Research Signals (Deep Syntax &amp; Humanizer)
                    </h3>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="inline-flex items-center rounded-full border border-border bg-[#F4F3EF] px-2.5 py-0.5 text-[11px] font-medium text-ink">
                        {result.aiEditedFraction}
                      </span>
                      {result.paraphraseSuspected && (
                        <span className="inline-flex items-center rounded-full border border-rose-300 bg-rose-50 px-2.5 py-0.5 text-[11px] font-semibold text-rose-700">
                          Humanizer / Paraphrase Suspected
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    <div className="rounded-lg border border-border/80 bg-[#F9F8F5] px-3 py-2">
                      <p className="text-[11px] text-muted">Deep Syntax (?/100w)</p>
                      <p className="text-sm font-semibold text-ink mt-0.5">
                        {result.heuristics.questionMarkRate.toFixed(1)} · Parens {result.heuristics.parentheticalRate.toFixed(1)}
                      </p>
                      <p className="text-[10px] text-muted mt-0.5">Liu 2026</p>
                    </div>
                    <div className="rounded-lg border border-border/80 bg-[#F9F8F5] px-3 py-2">
                      <p className="text-[11px] text-muted">Flesch Reading Ease</p>
                      <p className="text-sm font-semibold text-ink mt-0.5">
                        {result.heuristics.fleschReadingEase.toFixed(1)}
                      </p>
                      <p className="text-[10px] text-muted mt-0.5">
                        Words ≤5 chars: {Math.round(result.heuristics.shortWordRatio * 100)}%
                      </p>
                    </div>
                    <div className="rounded-lg border border-border/80 bg-[#F9F8F5] px-3 py-2">
                      <p className="text-[11px] text-muted">Paragraph CV</p>
                      <p className="text-sm font-semibold text-ink mt-0.5">
                        {result.heuristics.paragraphCv > 0 ? result.heuristics.paragraphCv.toFixed(2) : "—"}
                      </p>
                      <p className="text-[10px] text-muted mt-0.5">
                        {result.detectedLanguage === "id"
                          ? `ID particles: ${result.heuristics.indonesianParticleRate.toFixed(1)}`
                          : `EN contractions: ${result.heuristics.contractionRate.toFixed(1)}`}
                      </p>
                    </div>
                    <div className="rounded-lg border border-border/80 bg-[#F9F8F5] px-3 py-2">
                      <p className="text-[11px] text-muted">Humanizer Artifacts</p>
                      <p className={`text-sm font-semibold mt-0.5 ${result.heuristics.humanizerArtifactScore >= 24 ? "text-rose-700" : "text-ink"}`}>
                        {result.heuristics.humanizerArtifactScore}/100
                      </p>
                      <p className="text-[10px] text-muted mt-0.5">
                        ; {result.heuristics.semicolonCount} · : {result.heuristics.midColonCount} · 3-sent flat: {result.heuristics.consecutiveUniformRuns}
                      </p>
                    </div>
                  </div>
                  {result.decisionMetrics?.available && (
                    <div className="rounded-lg border border-border/80 bg-[#F9F8F5] px-3 py-2 space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                        <span className="font-medium text-ink">
                          Decision Classifier ({result.decisionMetrics.modelId})
                        </span>
                        <span className="font-semibold text-ink">
                          AI Style {result.decisionMetrics.aiStyleScorePct}% ({result.decisionMetrics.aiStyleLevel.toFixed(2)}/4)
                        </span>
                      </div>
                      <p className="text-[10px] text-muted">
                        Neutrality/hedging: {result.decisionMetrics.neutralityScore.toFixed(2)}/3 · Humanizer prob: {Math.round(result.decisionMetrics.humanizerArtifactProb * 100)}% · Prompt-injection prob: {Math.round(result.decisionMetrics.promptInjectionProb * 100)}% · Located spans: {result.decisionMetrics.locatedSpans.length}
                      </p>
                    </div>
                  )}
                  {result.logprobMetrics?.available && (
                    <div className="rounded-lg border border-border/80 bg-[#F9F8F5] px-3 py-2 space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                        <span className="font-medium text-ink">
                          DNA-GPT Black-Box Divergence ({result.logprobMetrics.modelId})
                        </span>
                        <span className="font-semibold text-ink">
                          Overlap {result.logprobMetrics.dnaOverlapScore}%
                        </span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-[#ECEAE3]">
                        <div
                          className={result.logprobMetrics.dnaOverlapScore >= 30 ? "h-full bg-crimson" : result.logprobMetrics.dnaOverlapScore >= 12 ? "h-full bg-amber" : "h-full bg-emerald"}
                          style={{ width: `${Math.min(100, result.logprobMetrics.dnaOverlapScore)}%` }}
                        />
                      </div>
                      <p className="text-[10px] text-muted">
                        3-gram: {result.logprobMetrics.overlap3Pct}% · 4-gram: {result.logprobMetrics.overlap4Pct}% ({result.logprobMetrics.matchedNgrams} n-gram matches vs. actual continuation)
                      </p>
                    </div>
                  )}
                </div>

                {/* Sliding Window Segment Map */}
                {result.segments.length > 0 && (
                  <div className="pt-4 border-t border-border space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-sm font-semibold text-ink">
                        Segment Map (6-Sentence / ~200-Word Sliding Window)
                      </h3>
                      <span className="text-[11px] text-muted">
                        {result.segments.length} segments
                      </span>
                    </div>

                    <div className="space-y-2">
                      {result.segments.map((seg) => {
                        const barColor =
                          seg.label === "Pola AI"
                            ? "bg-crimson"
                            : seg.label === "Campuran"
                            ? "bg-amber"
                            : "bg-emerald";
                        return (
                          <div
                            key={seg.index}
                            className="rounded-lg border border-border/80 bg-[#F9F8F5] px-3 py-2 space-y-1.5"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                              <span className="font-medium text-ink">
                                Segment {seg.index}{" "}
                                <span className="text-muted font-normal">
                                  ({seg.sentenceRange ? `${seg.sentenceRange} · ` : ""}words {seg.startWord}–{seg.endWord})
                                </span>
                              </span>
                              <span className="text-muted">
                                CV {seg.cv.toFixed(2)} · TTR {seg.ttr.toFixed(2)} ·{" "}
                                <strong className="text-ink">
                                  {seg.score}% ({seg.label})
                                </strong>
                              </span>
                            </div>
                            <div className="h-1.5 w-full rounded-full bg-[#ECEAE3] overflow-hidden">
                              <div
                                className={`h-full rounded-full ${barColor}`}
                                style={{ width: `${Math.max(seg.score > 0 ? 4 : 0, seg.score)}%` }}
                              />
                            </div>
                            <p className="text-[10.5px] text-muted truncate">
                              “{seg.preview}”
                            </p>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                <AnnotatedText
                  originalText={text}
                  findings={result.mergedFindings}
                />

                <AuditorCards auditors={result.auditors} />

                {/* False-Positive Defense Protocol */}
                {(result.riskLevel !== "Rendah" || result.registerUsed === "Akademik") && (
                  <details className="rounded-xl border border-border bg-[#F9F8F5] px-4 py-3 text-xs text-muted">
                    <summary className="font-semibold text-ink cursor-pointer">
                      Protokol Pembelaan Terhadap False Positive (5 Langkah)
                    </summary>
                    <ol className="list-decimal pl-5 mt-2 space-y-1 leading-relaxed">
                      <li>
                        Do not overwrite the submitted file, and{" "}
                        <strong className="text-ink">jangan memasukkan tulisan asli ke AI humanizer</strong>{" "}
                        karena berisk: menanamkan sidik jari statistik baru.
                      </li>
                      <li>
                        Check whether the score falls in the false-positive zone ({" "}
                        <code>*%</code> &lt;20%, teks &lt;300 words, or clustered only in
                        formulaic intro/conclusion lines).
                      </li>
                      <li>
                        Ekspor <strong className="text-ink">version history</strong> Google Docs
                        or Word <strong className="text-ink">Track Changes</strong> showing
                        merekam sesi penulisan bertahap beserta catatan riset.
                      </li>
                      <li>
                        Susun linimasa penulisan 1 halaman (tanggal topik, referensi utama,
                        initial outline, drafting revisions, and citations).
                      </li>
                      <li>
                        Share prior writing samples and offer a brief live walkthrough
                        to explain your sources and reasoning directly.
                      </li>
                    </ol>
                  </details>
                )}

                <div className="pt-4 border-t border-border space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-ink">
                      Human-Centric Rewrite (Auditor Synthesis)
                    </h3>
                    <div className="flex items-center gap-2">
                      {result.combinedRewrite && (
                        <button
                          type="button"
                          onClick={handleCopyRewrite}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-border text-xs font-medium text-ink hover:bg-[#F3F1EC] transition"
                        >
                          {copiedRewrite ? (
                            <>
                              <Check className="h-3.5 w-3.5 text-emerald" />
                              Copied
                            </>
                          ) : (
                            <>
                              <Copy className="h-3.5 w-3.5" />
                              Copy
                            </>
                          )}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleDownloadReport("md")}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-border text-xs font-medium text-ink hover:bg-[#F3F1EC] transition"
                      >
                        <Download className="h-3.5 w-3.5" />
                        .md
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDownloadReport("json")}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-border text-xs font-medium text-ink hover:bg-[#F3F1EC] transition"
                      >
                        <Download className="h-3.5 w-3.5" />
                        .json
                      </button>
                    </div>
                  </div>

                  {result.combinedRewrite ? (
                    <div className="space-y-3">
                      {result.rewriteVerification && (
                        <div className="rounded-xl border border-border bg-[#F9F8F5] p-3.5 space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
                                  result.rewriteVerification.cleanVerdict === "Bersih"
                                    ? "bg-emerald-soft text-emerald border-emerald/30"
                                    : result.rewriteVerification.cleanVerdict === "Hampir Bersih"
                                    ? "bg-amber-soft text-amber border-amber/30"
                                    : "bg-rose-50 text-rose-700 border-rose-200"
                                }`}
                              >
                                Uji Ulang: {result.rewriteVerification.cleanVerdict}
                              </span>
                              <span className="text-[11px] text-muted">
                                {result.rewriteVerification.selectedCandidateLabel
                                  ? `${result.rewriteVerification.selectedCandidateLabel}${
                                      result.rewriteVerification.candidateCount
                                        ? ` (best of ${result.rewriteVerification.candidateCount} candidates)`
                                        : ""
                                    }`
                                  : result.rewriteVerification.method === "synthesizer"
                                  ? "Synthesizer Human-Centric"
                                  : "Fallback Auditor 3"}{" "}
                                · {result.rewriteVerification.iterationsUsed} iterasi
                              </span>
                            </div>

                            <div className="flex items-center gap-1.5 font-mono text-xs">
                              <span className="text-muted">
                                {result.rewriteVerification.originalScore}%
                              </span>
                              <span className="text-muted">→</span>
                              <span className="font-bold text-ink">
                                {result.rewriteVerification.rewriteScore}%
                              </span>
                              <span
                                className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                                  result.rewriteVerification.scoreDelta < 0
                                    ? "bg-emerald-soft text-emerald"
                                    : "bg-rose-50 text-rose-700"
                                }`}
                              >
                                {result.rewriteVerification.scoreDelta > 0 ? "+" : ""}
                                {result.rewriteVerification.scoreDelta} poin
                              </span>
                            </div>
                          </div>

                          {result.rewriteVerification.isRegression ? (
                            <div className="rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-xs text-rose-800 leading-relaxed flex items-start gap-2">
                              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-rose-600" />
                              <span>{result.rewriteVerification.reauditNote}</span>
                            </div>
                          ) : (
                            <p className="text-xs text-muted leading-relaxed">
                              {result.rewriteVerification.reauditNote}
                            </p>
                          )}

                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                            <div className="rounded-lg border border-border/70 bg-surface px-2.5 py-1.5">
                              <div className="text-[10px] text-muted">CV Ritme</div>
                              <div className="text-xs font-mono font-semibold text-ink">
                                {result.rewriteVerification.beforeMetrics.cvSentenceLength.toFixed(2)}{" "}
                                →{" "}
                                {result.rewriteVerification.afterMetrics.cvSentenceLength.toFixed(2)}
                              </div>
                            </div>
                            <div className="rounded-lg border border-border/70 bg-surface px-2.5 py-1.5">
                              <div className="text-[10px] text-muted">Burstiness (B)</div>
                              <div className="text-xs font-mono font-semibold text-ink">
                                {result.rewriteVerification.beforeMetrics.burstinessB.toFixed(2)} →{" "}
                                {result.rewriteVerification.afterMetrics.burstinessB.toFixed(2)}
                              </div>
                            </div>
                            <div className="rounded-lg border border-border/70 bg-surface px-2.5 py-1.5">
                              <div className="text-[10px] text-muted">Klise Tersisa</div>
                              <div className="text-xs font-mono font-semibold text-ink">
                                {result.rewriteVerification.beforeMetrics.clicheCount} →{" "}
                                {result.rewriteVerification.afterMetrics.clicheCount}
                              </div>
                            </div>
                            <div className="rounded-lg border border-border/70 bg-surface px-2.5 py-1.5">
                              <div className="text-[10px] text-muted">Citations &amp; Numbers</div>
                              <div
                                className={`text-xs font-mono font-semibold ${
                                  result.rewriteVerification.factCheck.missingFacts.length === 0
                                    ? "text-emerald"
                                    : "text-amber"
                                }`}
                              >
                                {result.rewriteVerification.factCheck.preservedCount}/
                                {result.rewriteVerification.factCheck.totalFacts} utuh
                              </div>
                            </div>
                          </div>

                          {/* Mini 3-auditor re-audit breakdown */}
                          <p className="text-[10px] text-muted italic">
                            Catatan: skor di atas mengukur pola gaya, struktur &amp; penilaian LLM — bukan skor perplexity token-level seperti ZeroGPT/GPTZero.
                          </p>
                          {result.rewriteVerification.reauditAuditors.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-[10.5px] font-medium text-muted mr-1">
                              Re-Audit:
                            </span>
                            {result.rewriteVerification.reauditAuditors.map((ra) => {
                              const isSelfExcluded =
                                result.rewriteVerification?.excludedSelfAuditorId === ra.auditorId;
                              return (
                                <span
                                  key={ra.auditorId}
                                  title={
                                    isSelfExcluded
                                      ? "Author of the winning candidate — excluded from consensus to avoid circular self-audit"
                                      : undefined
                                  }
                                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-mono border ${
                                    isSelfExcluded
                                      ? "bg-[#F2F0EB] text-muted border-dashed border-border line-through"
                                      : ra.status !== "ok"
                                      ? "bg-[#F2F0EB] text-muted border-border"
                                      : (ra.aiScoreEstimate ?? 0) < 20
                                      ? "bg-emerald-soft text-emerald border-emerald/25"
                                      : (ra.aiScoreEstimate ?? 0) < 40
                                      ? "bg-amber-soft text-amber border-amber/25"
                                      : "bg-rose-50 text-rose-700 border-rose-200"
                                  }`}
                                >
                                  A{ra.auditorId}:{" "}
                                  {ra.status === "ok" ? `${ra.aiScoreEstimate ?? 0}%` : ra.status}
                                  {isSelfExcluded ? " (penulis)" : ""}
                                </span>
                              );
                            })}
                          </div>
                          )}

                          {result.rewriteVerification.factCheck.missingFacts.length > 0 && (
                            <div className="rounded-lg border border-amber/30 bg-amber-soft/50 px-2.5 py-1.5 text-[11px] text-amber">
                              Review required: these citations/numbers were not matched verbatim in the rewrite:{" "}
                              <span className="font-mono">
                                {result.rewriteVerification.factCheck.missingFacts.join(", ")}
                              </span>
                            </div>
                          )}

                          {result.rewriteVerification.remainingCliches.length > 0 && (
                            <div className="text-[11px] text-muted">
                              Remaining flagged clichés:{" "}
                              <span className="font-medium text-ink">
                                {result.rewriteVerification.remainingCliches.join(", ")}
                              </span>
                            </div>
                          )}

                          {result.rewriteVerification.manualEditTips &&
                            result.rewriteVerification.manualEditTips.length > 0 && (
                              <div className="rounded-lg border border-border/80 bg-surface px-3 py-2 text-[11px] text-muted space-y-1">
                                <div className="font-semibold text-ink">
                                  Langkah Edit Bedah Disarankan:
                                </div>
                                <ul className="list-disc pl-4 space-y-0.5 leading-relaxed">
                                  {result.rewriteVerification.manualEditTips.map((tip, idx) => (
                                    <li key={idx}>{tip}</li>
                                  ))}
                                </ul>
                              </div>
                            )}
                        </div>
                      )}

                      <RevisionReview original={text} revision={result.combinedRewrite} onApply={() => {
                        setPreviousDraft({ text, fileName });
                        setText(result.combinedRewrite);
                        setResult(null);
                        setFileName(null);
                        setInputTab("text");
                        window.scrollTo(0, 0);
                      }} />
                    </div>
                  ) : (
                    <div className="rounded-xl border border-border bg-[#F9F8F5] p-3.5 text-xs text-muted">
                      Rekomendasi rewrite akan muncul setelah minimal satu model AI
                      auditor aktif lewat Environment Variables Vercel.
                    </div>
                  )}
                </div>
              </>
            )}
          </section>
        </div>
      </main>

      {/* Footer */}
      <footer className="border-t border-border bg-surface/60">
        <div className="max-w-[1400px] mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span>
              <strong className="text-ink font-medium">Humanizer Audit v2</strong> · app by
              hapis
            </span>
            <span>·</span>
            <a
              href="https://github.com/OnecraftMC"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-ink/80 hover:text-emerald transition"
            >
              <Github className="h-3 w-3" />
              OnecraftMC
            </a>
          </div>
          <span>blader/humanizer v5.0.2 · Stilometri &amp; Anti-Bypasser 2026</span>
        </div>
      </footer>

      <AboutModal open={aboutOpen} onClose={() => setAboutOpen(false)} />
      <ModelPickerModal open={modelPickerOpen} onClose={() => setModelPickerOpen(false)} status={envStatus} selectedModels={selectedModels} onSave={models => { setSelectedModels(models); localStorage.setItem("humanizer-audit-models", JSON.stringify(models)); }} />
    </div>
  );
}

function StatTile({
  label,
  value,
  hint,
}: {
  label: string;
  value: string;
  hint: string;
}) {
  return (
    <div className="rounded-xl border border-border/80 bg-[#F9F8F5] p-2.5 space-y-0.5">
      <div className="text-[10.5px] text-muted truncate">{label}</div>
      <div className="text-sm font-bold text-ink font-mono">{value}</div>
      <div className="text-[10px] text-muted truncate">{hint}</div>
    </div>
  );
}
