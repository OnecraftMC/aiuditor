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
              <h2 className="text-lg font-semibold text-ink">Tentang Humanizer Audit v4.0</h2>
              <p className="text-sm font-medium text-emerald mt-0.5">app by hapis</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-muted hover:bg-[#F2F0EB] hover:text-ink transition"
            aria-label="Tutup dialog"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="text-sm text-muted leading-relaxed">
          <strong className="text-ink">Humanizer Audit v4.0</strong> memadukan arsitektur
          deteksi 4-lapis berbasis riset forensik teks AI 2019–2026, probe{" "}
          <span className="font-mono text-xs bg-[#F1EFEA] px-1.5 py-0.5 rounded text-ink">
            DNA-GPT black-box
          </span>
          , dan skill{" "}
          <span className="font-mono text-xs bg-[#F1EFEA] px-1.5 py-0.5 rounded text-ink">
            blader/humanizer v5.0.2
          </span>
          ,{" "}
          <span className="font-mono text-xs bg-[#F1EFEA] px-1.5 py-0.5 rounded text-ink">
            harshaneel/humanize
          </span>{" "}
          (9 levers &amp; 5-tier <code>ai-check</code>), serta{" "}
          <span className="font-mono text-xs bg-[#F1EFEA] px-1.5 py-0.5 rounded text-ink">
            jalaalrd/anti-ai-slop-writing
          </span>
          .
        </p>

        <ul className="space-y-1.5 text-xs text-muted list-disc pl-5 leading-relaxed">
          <li>
            <strong className="text-ink">Lapis 1 (Sanitasi &amp; Anti-Bypasser):</strong>{" "}
            tabel kurasi 47 pasangan <em>confusables</em> (Sirilik/Yunani → Latin), normalisasi{" "}
            <code>NFKC</code>, serta pembersihan <em>zero-width space</em> dan kontrol{" "}
            <em>bidi</em> tanpa otomatis menaikkan skor AI (Shill &amp; Nandi 2026).
          </li>
          <li>
            <strong className="text-ink">Lapis 2 (Stilometri &amp; Segmentasi 6-Kalimat):</strong>{" "}
            filter prosa kontinu ala Turnitin <code>AIW</code>, <code>CV</code>, Goh–Barabási (
            <code>B</code>), <code>MTLD</code>, <em>Deep Syntax</em> (Liu 2026),{" "}
            <em>Flesch Reading Ease</em> adaptif ID/EN, partikel wacana Indonesia, ko-okurensi
            pasangan kata berlebih, dan deteksi artefak humanizer lokal (DAMAGE 2025).
          </li>
          <li>
            <strong className="text-ink">Lapis 3 (3 AI Auditor + DNA-GPT):</strong> menilai
            ko-okurensi pola, uji <em>paragraph-reshuffle</em>, bias netralitas, artefak
            parafrasa, serta dukungan <em>few-shot style anchor</em> &amp;{" "}
            <code>+Snippet</code> pada tahap edit bedah.
          </li>
          <li>
            <strong className="text-ink">Lapis 4 (Kalibrasi 3-Tier Copyleaks-style):</strong>{" "}
            pilihan mode <code>Ekstra Aman</code>, <code>Standar</code>, dan{" "}
            <code>Agresif</code>; keluaran <code>Human / Mixed / AI</code>; peringatan teks
            pendek (&lt;300 kata); dan penyamaran <code>*%</code> untuk indikasi 1–19%.
          </li>
        </ul>

        <div className="rounded-xl border border-border bg-[#F9F8F5] p-3.5 space-y-2 text-xs">
          <p className="font-semibold text-ink">Konfigurasi Environment Variables (Vercel)</p>
          <p className="text-muted">
            Semua kunci API disimpan aman di sisi server. Tambahkan variabel berikut di{" "}
            <strong className="text-ink">Project Settings → Environment Variables</strong>:
          </p>
          <pre className="rounded-lg bg-[#1E2220] text-[#E6F4EE] p-3 overflow-x-auto font-mono text-[11px] leading-relaxed">
{`AI_API_URL=https://api-provider-kamu/v1
AI_API_KEY=sk-...
AI_MODEL_1=id-model-auditor-1
AI_MODEL_2=id-model-auditor-2
AI_MODEL_3=id-model-auditor-3`}
          </pre>
        </div>

        <p className="text-xs text-muted leading-relaxed">
          Catatan transparansi (learned-classifier ceiling): penyuntingan berbasis aturan
          meningkatkan keterbacaan manusia dan menekan sinyal stilometri/perplexity, namun
          classifier neural komersial tetap membaca bobot RLHF tingkat model. Skor ini
          bukan bukti forensik mutlak. Jangan gunakan sebagai satu-satunya dasar
          keputusan akademik atau profesional.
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
            Tutup
          </button>
        </div>
      </div>
    </div>
  );
}
