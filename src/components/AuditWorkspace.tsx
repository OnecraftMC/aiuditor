"use client";

import { useEffect, useRef, useState } from "react";
import {
  Check,
  Copy,
  Download,
  FileText,
  Github,
  Info,
  Loader2,
  RotateCcw,
  Sparkles,
  Upload,
} from "lucide-react";
import { AboutModal } from "./AboutModal";
import { AnnotatedText } from "./AnnotatedText";
import { AuditorCards } from "./AuditorCards";
import { ScoreGauge } from "./ScoreGauge";
import type {
  AuditResponse,
  EnvStatus,
  LanguageMode,
  RegisterMode,
} from "@/lib/types";

const SAMPLE_TEXT = `Mengetik di papan ketik sangatlah mudah, mencari tahu suatu hal di AI memang mempermudah. Hanya hitungan beberapa detik, jawaban telah di dapat. Namun, di balik semua itu ada banyak komputer besar bekerja keras yang membutuhkan energi dan air terus menerus. Terdengar mustahil karena kompter membutuhkan air, namun semua itu nyata. Air dibutuhkan untuk mendinginkan mesin computer yang menghasilkan panas (Sandalow et al. 15-30), sedangkan energi digunakan untuk mengoperasikan perangkat TI di pusat data yang nanti menghasilkan panas. Karena itu, air dan energi harus saling mengimbangi agar suhu tetap stabil (Gröger et al. sec. 2.2.1). Dengan demikian, walau AI memberi kemudahan dan efisiensi yang hebat, pengguna harus bijak dalam menggunakannya agar seimbang dengan teknologi yang ramah lingkungan.`;

export function AuditWorkspace() {
  const [inputTab, setInputTab] = useState<"text" | "file">("text");
  const [text, setText] = useState(SAMPLE_TEXT);
  const [register, setRegister] = useState<RegisterMode>("Akademik");
  const [language, setLanguage] = useState<LanguageMode>("auto");
  const [fileName, setFileName] = useState<string | null>(null);
  const [isParsingFile, setIsParsingFile] = useState(false);

  const [envStatus, setEnvStatus] = useState<EnvStatus | null>(null);
  const [isAuditing, setIsAuditing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<AuditResponse | null>(null);

  const [copiedRewrite, setCopiedRewrite] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    fetch("/api/status")
      .then((res) => (res.ok ? res.json() : null))
      .then((data: EnvStatus | null) => {
        if (data) setEnvStatus(data);
      })
      .catch(() => null);
  }, []);

  const wordCount = text.trim() ? text.trim().split(/\s+/).filter(Boolean).length : 0;
  const charCount = text.length;

  async function handleFileUpload(file: File) {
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
      if (!res.ok) throw new Error(data.error || "Gagal membaca file.");
      setText(data.text);
      setFileName(data.fileName);
      setInputTab("text");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memproses file.");
    } finally {
      setIsParsingFile(false);
    }
  }

  async function handleRunAudit() {
    setError(null);
    if (text.trim().length < 20) {
      setError("Masukkan minimal 20 karakter teks sebelum menjalankan audit.");
      return;
    }
    setIsAuditing(true);
    try {
      const res = await fetch("/api/audit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, register, language }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Audit gagal diproses.");
      setResult(data as AuditResponse);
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
            `- **Pola #${f.patternId} (${f.category}, ${f.severity})** — "${f.quote}"\n  - Catatan (${f.auditorName}): ${f.issue}\n  - Saran: ${f.suggestion}`
        )
        .join("\n");
      content = `# Laporan Humanizer Audit\n> app by hapis · https://github.com/OnecraftMC · blader/humanizer v5.0.2\n\n- **Indikasi Gaya AI:** ${result.finalAiPercentage}% (${result.riskLevel})\n- **Heuristik Teks:** ${result.scoringBreakdown.heuristicScore}%\n- **Konsensus Auditor:** ${result.scoringBreakdown.auditorConsensusScore ?? "N/A"}%\n\n## Temuan\n${findingsMd || "Tidak ada temuan signifikan."}\n\n## Versi Perbaikan\n${result.combinedRewrite || "(Belum tersedia — pastikan 3 env model sudah diatur di Vercel)"}\n`;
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
                <span className="hidden sm:inline-block text-[10px] font-medium px-2 py-0.5 rounded-full bg-[#F1EFEA] text-muted">
                  v5.0.2
                </span>
              </div>
              <p className="text-[11px] text-muted truncate">app by hapis</p>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setAboutOpen(true)}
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
                  : "Mode Heuristik (Env Belum Diatur)"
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
          <section className="lg:col-span-5 rounded-2xl border border-border bg-surface p-5 space-y-4">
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
                    onChange={(e) => setRegister(e.target.value as RegisterMode)}
                    className="rounded-lg border border-border bg-[#FCFBFA] px-2 py-1 text-xs font-medium text-ink focus:outline-none focus:border-emerald"
                  >
                    <option value="Akademik">Akademik</option>
                    <option value="Profesional">Profesional</option>
                    <option value="Santai/Blog">Santai/Blog</option>
                    <option value="Bebas">Bebas</option>
                  </select>
                </label>

                <label className="text-xs text-muted flex items-center gap-1.5">
                  Bahasa:
                  <select
                    value={language}
                    onChange={(e) => setLanguage(e.target.value as LanguageMode)}
                    className="rounded-lg border border-border bg-[#FCFBFA] px-2 py-1 text-xs font-medium text-ink focus:outline-none focus:border-emerald"
                  >
                    <option value="auto">Auto</option>
                    <option value="id">Indonesia</option>
                    <option value="en">English</option>
                  </select>
                </label>
              </div>

              <span className="text-[11px] text-muted">
                {wordCount} kata · {charCount.toLocaleString("id-ID")} karakter
              </span>
            </div>

            {fileName && (
              <div className="flex items-center justify-between gap-2 rounded-lg bg-emerald-soft border border-emerald/20 px-3 py-1.5 text-xs text-emerald-dark">
                <span className="truncate">File aktif: {fileName}</span>
                <button
                  type="button"
                  onClick={() => setFileName(null)}
                  className="text-[11px] underline shrink-0"
                >
                  Hapus label
                </button>
              </div>
            )}

            {inputTab === "text" ? (
              <textarea
                value={text}
                onChange={(e) => setText(e.target.value)}
                rows={14}
                placeholder="Tempel paragraf, artikel, atau draf yang ingin diaudit di sini..."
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
                      Mengekstrak teks dari file...
                    </p>
                  </>
                ) : (
                  <>
                    <div className="h-12 w-12 rounded-2xl bg-emerald-soft flex items-center justify-center text-emerald">
                      <Upload className="h-6 w-6" />
                    </div>
                    <div className="space-y-1">
                      <p className="text-sm font-medium text-ink">
                        Tarik file ke sini atau klik untuk memilih
                      </p>
                      <p className="text-xs text-muted">
                        Mendukung .txt, .md, .docx, dan .pdf (maks. 5 MB)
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
                    Audit Sekarang
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => {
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
          </section>

          {/* Right Panel: Results */}
          <section className="lg:col-span-7 rounded-2xl border border-border bg-surface p-5 space-y-6">
            {!result && !isAuditing && (
              <div className="py-16 px-4 text-center space-y-3">
                <div className="mx-auto h-12 w-12 rounded-2xl bg-emerald-soft flex items-center justify-center text-emerald">
                  <Sparkles className="h-6 w-6" />
                </div>
                <h2 className="text-base font-semibold text-ink">
                  Siap mengaudit tulisanmu
                </h2>
                <p className="text-sm text-muted max-w-md mx-auto leading-relaxed">
                  Tekan <strong className="text-ink">Audit Sekarang</strong> untuk
                  mendapatkan persentase indikasi gaya AI, penandaan{" "}
                  <span className="font-mono text-xs">[kurung siku]</span>, dan kritik
                  dari 3 AI auditor berbasis skill humanizer.
                </p>
                {envStatus && configuredCount === 0 && (
                  <p className="text-xs text-[#9A5B0E] bg-amber-soft border border-amber/20 rounded-xl px-4 py-2.5 max-w-md mx-auto">
                    Env API belum diatur — audit tetap berjalan dengan mesin heuristik
                    lokal. Atur <span className="font-mono">AI_API_URL</span>,{" "}
                    <span className="font-mono">AI_API_KEY</span>, dan{" "}
                    <span className="font-mono">AI_MODEL_1..3</span> di Vercel untuk
                    mengaktifkan 3 auditor AI.
                  </p>
                )}
              </div>
            )}

            {isAuditing && (
              <div className="py-20 px-4 text-center space-y-3">
                <Loader2 className="h-8 w-8 text-emerald animate-spin mx-auto" />
                <p className="text-sm font-medium text-ink">
                  Menjalankan pemindai heuristik & 3 AI auditor secara paralel...
                </p>
                <p className="text-xs text-muted">
                  Biasanya selesai dalam 5–20 detik tergantung kecepatan model.
                </p>
              </div>
            )}

            {result && !isAuditing && (
              <>
                <ScoreGauge
                  percentage={result.finalAiPercentage}
                  riskLevel={result.riskLevel}
                  riskSummary={result.riskSummary}
                  categoryScores={result.categoryScores}
                  heuristicScore={result.scoringBreakdown.heuristicScore}
                  auditorConsensusScore={result.scoringBreakdown.auditorConsensusScore}
                  activeAuditorCount={result.scoringBreakdown.activeAuditorCount}
                />

                <AnnotatedText
                  originalText={text}
                  findings={result.mergedFindings}
                />

                <AuditorCards auditors={result.auditors} />

                <div className="pt-4 border-t border-border space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-ink">
                      Versi Perbaikan (Rekomendasi Auditor)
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
                              Tersalin
                            </>
                          ) : (
                            <>
                              <Copy className="h-3.5 w-3.5" />
                              Salin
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
                    <div className="rounded-xl border border-emerald/25 bg-emerald-soft/40 p-4 text-sm leading-relaxed text-ink whitespace-pre-wrap">
                      {result.combinedRewrite}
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
              <strong className="text-ink font-medium">Humanizer Audit</strong> · app by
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
          <span>Berdasarkan pola gaya tulis blader/humanizer v5.0.2</span>
        </div>
      </footer>

      <AboutModal open={aboutOpen} onClose={() => setAboutOpen(false)} />
    </div>
  );
}
