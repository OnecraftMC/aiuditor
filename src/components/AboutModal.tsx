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
              <h2 className="text-lg font-semibold text-ink">Tentang Humanizer Audit v2</h2>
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
          <strong className="text-ink">Humanizer Audit v2</strong> memadukan arsitektur
          deteksi 4-lapis berbasis riset forensik teks AI 2026 dan skill{" "}
          <span className="font-mono text-xs bg-[#F1EFEA] px-1.5 py-0.5 rounded text-ink">
            blader/humanizer v5.0.2
          </span>{" "}
          (26 pola kategori A–F).
        </p>

        <ul className="space-y-1.5 text-xs text-muted list-disc pl-5 leading-relaxed">
          <li>
            <strong className="text-ink">Lapis 1 (Sanitasi &amp; Anti-Bypasser):</strong>{" "}
            mendeteksi dan menormalisasi <em>zero-width space</em>, <em>homoglyph</em> Unicode,
            serta kontrol <em>bidi</em> sebelum analisis.
          </li>
          <li>
            <strong className="text-ink">Lapis 2 (Stilometri &amp; Sliding Window):</strong>{" "}
            menghitung <code>CV</code>, Goh–Barabási (<code>B</code>), <code>TTR</code>,{" "}
            <code>MTLD</code>, <em>Shannon entropy</em>, sinyal korpus Indonesia, serta peta
            segmen tumpang-tindih (~200 kata).
          </li>
          <li>
            <strong className="text-ink">Lapis 3 (3 AI Auditor Paralel):</strong> menilai
            ko-okurensi pola, menjaga akurasi terhadap bias ESL/akademik, dan mendeteksi
            artefak parafraser/humanizer.
          </li>
          <li>
            <strong className="text-ink">Lapis 4 (Kalibrasi 3-Kelas):</strong> keluaran{" "}
            <code>Human / Mixed / AI</code>, bobot adaptif per panjang &amp; register, serta
            penyamaran <code>*%</code> untuk indikasi rendah (1–19%).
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
          Catatan transparansi: skor persentase mengukur kemiripan statistik dan pola gaya
          tulis AI, bukan bukti forensik mutlak. Jangan gunakan sebagai satu-satunya dasar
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
