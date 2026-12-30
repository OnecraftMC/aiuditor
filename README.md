# Humanizer Audit

> **app by hapis** · GitHub: [OnecraftMC](https://github.com/OnecraftMC)

Aplikasi web siap deploy ke **Vercel** untuk mendeteksi persentase indikasi pola tulisan AI menggunakan:
1. **Mesin Heuristik Lokal (40% bobot)** — menghitung variasi panjang kalimat (*burstiness*), pengulangan pembuka, kepadatan *em-dash*, diksi klise ID/EN, rasio pasif, dan indikator alami.
2. **3 AI Auditor Paralel (60% bobot)** — ditenagai katalog 26 pola `blader/humanizer` v5.0.2 (Kategori A–F):
   - **Auditor 1: Structural Skeptic** (`AI_MODEL_1`) — Kategori A & B (Staging & Rhythm).
   - **Auditor 2: Rhetoric Analyst** (`AI_MODEL_2`) — Kategori C & D (Inflation & Formatting).
   - **Auditor 3: Voice Coach** (`AI_MODEL_3`) — Kategori E & F (Leftovers & Audience Fit) + saran rewrite.

## Deploy ke Vercel

1. Upload/push folder proyek ini ke repository GitHub kamu.
2. Import repository tersebut di [Vercel](https://vercel.com/new).
3. Tambahkan Environment Variables di **Project Settings → Environment Variables**:

```env
AI_API_URL=https://api-provider-kamu/v1
AI_API_KEY=sk-...
AI_MODEL_1=id-model-auditor-1
AI_MODEL_2=id-model-auditor-2
AI_MODEL_3=id-model-auditor-3
```

*(Opsional: `AI_TIMEOUT_MS=45000` untuk batas waktu per auditor.)*

4. Klik **Deploy**. Tidak ada konfigurasi API key yang perlu dimasukkan dari dalam website.

## Menjalankan Secara Lokal

```bash
npm install
cp .env.example .env.local
# Edit .env.local dengan API URL, API Key, dan 3 Model ID kamu
npm run dev
```

Buka `http://localhost:3000`.

## Format File yang Didukung

- `.txt`, `.md`
- `.docx` (ekstraksi via `mammoth`)
- `.pdf` (ekstraksi via `pdf-parse`)

## Catatan

Skor persentase yang ditampilkan mengukur kemiripan terhadap pola gaya tulis AI (`blader/humanizer` v5.0.2), bukan bukti forensik mutlak asal-usul suatu teks.

## Credit

- **app by hapis** — [https://github.com/OnecraftMC](https://github.com/OnecraftMC)
- Pola audit berbasis `blader/humanizer` v5.0.2
