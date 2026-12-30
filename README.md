# Humanizer Audit v2.0

> **app by hapis** · GitHub: [OnecraftMC](https://github.com/OnecraftMC)

Aplikasi web **Next.js 14** siap deploy ke **Vercel** untuk mendeteksi indikasi teks AI secara terstruktur menggunakan arsitektur hybrid 4-lapis (berbasis `blader/humanizer` v5.0.2 dan riset forensik teks AI 2026):

1. **Lapis 1 — Sanitasi & Anti-Bypasser (`src/lib/text-sanitizer.ts`):**
   - Mendeteksi & menormalisasi *zero-width space* (`U+200B`–`U+200D`, `U+FEFF`, `U+2060`), *homoglyph* Unicode (Sirilik/Yunani → Latin), kontrol *bidi*, dan *soft hyphen* sebelum dianalisis.
2. **Lapis 2 — Stilometri 2026 & Sliding Window (`src/lib/heuristics.ts`):**
   - Menghitung `CV` panjang kalimat, parameter **Goh–Barabási ($B$)**, `TTR`, `MTLD`, **Shannon Word Entropy**, rasio *content/function words*, ko-okurensi kategori, serta sinyal korpus Indonesia (**Hidayat et al. 2026**, **Juzek 34 bahasa 2026**, **BAHTERASIA**).
   - Analisis **overlapping sliding window (~200 kata, stride 100 kata)** untuk mendeteksi teks campuran manusia dan AI (*Mixed*).
3. **Lapis 3 — 3 AI Auditor Paralel (`src/lib/auditor-prompts.ts`):**
   - **Auditor 1: Structural Skeptic** (`AI_MODEL_1`) — Kategori A & B (Staging & Rhythm) + sinyal struktur Indonesia.
   - **Auditor 2: Rhetoric Analyst** (`AI_MODEL_2`) — Kategori C & D (Inflation & Formatting) + *excess vocabulary* & deteksi sinonim canggung (*humanizer*).
   - **Auditor 3: Voice Coach** (`AI_MODEL_3`) — Kategori E & F (Leftovers & Audience Fit) + konsistensi register & *rewrite human-centric*.
4. **Lapis 4 — Kalibrasi Skoring 3-Kelas (`src/lib/scoring.ts`):**
   - Klasifikasi **`Human` / `Mixed` / `AI`**, level keyakinan (`Rendah` / `Sedang` / `Tinggi`), bobot adaptif per panjang teks & ketersediaan auditor, koreksi konservatif untuk register `Akademik`/`Profesional`, serta penyamaran **`*%`** untuk indikasi rendah (1–19%).

## Deploy ke Vercel

1. Upload/push isi folder `humanizer-audit` ke repository GitHub Anda.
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
- Katalog pola gaya tulis berbasis `blader/humanizer` v5.0.2
