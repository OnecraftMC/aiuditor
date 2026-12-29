import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";

const MAX_FILE_BYTES = 5 * 1024 * 1024; // 5 MB

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();
    const file = formData.get("file");

    if (!file || !(file instanceof File)) {
      return NextResponse.json({ error: "Tidak ada file yang diunggah." }, { status: 400 });
    }

    if (file.size > MAX_FILE_BYTES) {
      return NextResponse.json(
        { error: "Ukuran file melebihi batas 5 MB." },
        { status: 400 }
      );
    }

    const name = file.name.toLowerCase();
    const buffer = Buffer.from(await file.arrayBuffer());
    let text = "";

    if (name.endsWith(".txt") || name.endsWith(".md")) {
      text = buffer.toString("utf-8");
    } else if (name.endsWith(".docx")) {
      const mammoth = await import("mammoth");
      const result = await mammoth.extractRawText({ buffer });
      text = result.value || "";
    } else if (name.endsWith(".pdf")) {
      // Import internal parser directly to avoid pdf-parse test file lookup during bundling
      const pdfParseModule = await import("pdf-parse/lib/pdf-parse.js");
      const pdfParse = pdfParseModule.default || pdfParseModule;
      const result = await pdfParse(buffer);
      text = result?.text || "";
    } else {
      return NextResponse.json(
        { error: "Format tidak didukung. Gunakan file .txt, .md, .docx, atau .pdf." },
        { status: 400 }
      );
    }

    const cleaned = text.replace(/\r\n/g, "\n").trim();
    if (!cleaned) {
      return NextResponse.json(
        { error: "File berhasil dibaca tetapi tidak berisi teks yang dapat diaudit." },
        { status: 400 }
      );
    }

    return NextResponse.json({
      fileName: file.name,
      charCount: cleaned.length,
      wordCount: cleaned.split(/\s+/).filter(Boolean).length,
      text: cleaned,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Gagal membaca file.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
