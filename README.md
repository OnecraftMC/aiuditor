# Humanizer Audit v3.0

> **app by hapis** · GitHub: [OnecraftMC](https://github.com/OnecraftMC)

Aplikasi web **Next.js 14** siap deploy ke **Vercel** untuk mendeteksi indikasi teks generatif AI, pola parafrasa/humanizer, dan obfuskasi karakter secara terstruktur dengan arsitektur hibrida berbasis riset forensik teks AI 2019–2026:

1. **Lapis 1 — Sanitasi & Anti-Bypasser (`src/lib/text-sanitizer.ts`):**
   - Menggunakan **tabel kurasi 47 pasangan *confusables*** (Sirilik & Yunani → Latin) serta normalisasi `NFKC`, penghapusan *zero-width space* (`U+200B`–`U+200D`, `U+FEFF`, `U+2060`), kontrol *bidi*, *soft hyphen*, dan spasi Unicode non-standar (berbasis **SilverSpeak 2025** & **Shill & Nandi 2026, arXiv:2610.18151v1**).
   - Skor risiko obfuskasi **dipisahkan** dari skor gaya AI agar teks manusia yang tersisipi karakter tersembunyi tidak otomatis dituduh AI.
2. **Lapis 2 — Stilometri Riset 2026 & Segmentasi 6-Kalimat (`src/lib/heuristics.ts`):**
   - Filter prosa kontinu ala Turnitin `AIW` (mengabaikan heading, tabel, blok kode, dan daftar poin pendek).
   - Segmentasi **overlapping sliding window 6 kalimat (stride 3)** untuk teks panjang (fallback ~200 kata untuk teks pendek).
   - Sinyal *excess vocabulary* & **ko-okurensi pasangan** (**Kobak et al. 2025**, **Liang et al. 2024**, **Kousha & Thelwall 2025/2026**, **Juzek 34 bahasa incl. Indonesia 2026**).
   - Indikator *Deep Syntax* (**Liu 2026**: tanda tanya, parentetikal, kata ≤5 huruf), *Flesch Reading Ease*, rasio kontraksi (**Paneru 2026**), `paragraphCv`, serta deteksi artefak lokal *humanizer/bypasser* (**DAMAGE 2025**).
3. **Lapis 3 — Proksi *Log-Probability* Opsional & 3 AI Auditor Paralel (`src/lib/logprob-probe.ts`, `src/lib/auditor-prompts.ts`):**
   - Jika endpoint API mendukung `logprobs`, modul `logprob-probe.ts` menghitung proksi *log-perplexity*, entropi token, dan pita distribusi **GLTR** (Top-10 / Top-100 / Top-1.000 / Tail); jika tidak didukung, otomatis dilewati tanpa error.
   - **Auditor 1 (Structural Skeptic):** Pola A & B + uji *paragraph-reshuffle immunity* (`avoid-ai-writing`) & *deep syntax*.
   - **Auditor 2 (Rhetoric & Humanizer Analyst):** Pola C & D + *excess vocabulary* + artefak bypasser/sinonim canggung (**DAMAGE 2025**).
   - **Auditor 3 (Voice Coach):** Pola E & F + deteksi bias netralitas/hedging berlebih (**Abdulhai et al. 2026**) + revisi *human-centric*.
4. **Lapis 4 — Kalibrasi Skoring 3-Tier (`src/lib/scoring.ts`):**
   - 3 mode sensitivitas selaras **Copyleaks V11**: **`Ekstra Aman`** (FPR rendah), **`Standar`** (seimbang), dan **`Agresif`** (ketat terhadap bypasser).
   - Klasifikasi **`Human` / `Mixed` / `AI`**, konsolidasi flag **`paraphraseSuspected`**, peringatan otomatis **teks pendek (<300 kata)**, serta penyamaran **`*%`** (1%–19%) pada mode `Ekstra Aman`/`Standar`.

## Deploy ke Vercel

1. Upload/push isi folder ini ke repository GitHub Anda.
2. Import repository di [Vercel](https://vercel.com/new).
3. Tambahkan Environment Variables di **Project Settings → Environment Variables**:

```env
AI_API_URL=https://api-provider-kamu/v1
AI_API_KEY=sk-...
AI_MODEL_1=id-model-auditor-1
AI_MODEL_2=id-model-auditor-2
AI_MODEL_3=id-model-auditor-3
```

*(Opsional: `AI_TIMEOUT_MS=45000` untuk batas waktu per auditor.)*

4. Klik **Deploy**. Jika Env API belum diisi, aplikasi tetap berjalan normal dalam **mode sanitasi & stilometri lokal**.

## Menjalankan Secara Lokal

```bash
npm install
cp .env.example .env.local
npm run dev
```

Buka `http://localhost:3000`.

## Format File yang Didukung

- `.txt`, `.md`
- `.docx` (ekstraksi via `mammoth`)
- `.pdf` (ekstraksi via `pdf-parse`)

## Credit

- **app by hapis** — [https://github.com/OnecraftMC](https://github.com/OnecraftMC)
- Katalog pola gaya tulis berbasis `blader/humanizer` v5.0.2 & literatur forensik teks AI 2019–2026.
