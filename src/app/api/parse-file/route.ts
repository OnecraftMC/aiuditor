import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";

const MAX_FILE_BYTES = 5 * 1024 * 1024; // 5 MB

export async function POST(req: NextRequest) {
  try {
    const maxRequestBytes = MAX_FILE_BYTES + 64 * 1024; // Multipart headers and boundaries
    const tooLarge = () => NextResponse.json({ error: "Upload exceeds the 5 MB file limit." }, { status: 413 });
    if (Number(req.headers.get("content-length")) > maxRequestBytes) return tooLarge();
    if (!req.body) return NextResponse.json({ error: "No file uploaded." }, { status: 400 });

    const reader = req.body.getReader();
    const chunks: Uint8Array[] = [];
    let bytes = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > maxRequestBytes) {
        await reader.cancel().catch(() => {});
        return tooLarge();
      }
      chunks.push(value);
    }
    const formData = await new Response(Buffer.concat(chunks), {
      headers: { "Content-Type": req.headers.get("content-type") || "" },
    }).formData();
    const file = formData.get("file");

    if (!file || !(file instanceof File)) {
      return NextResponse.json({ error: "No file uploaded." }, { status: 400 });
    }

    if (file.size > MAX_FILE_BYTES) {
      return NextResponse.json(
        { error: "File size exceeds the 5 MB limit." },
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
        { error: "Unsupported format. Please upload a .txt, .md, .docx, or .pdf file." },
        { status: 400 }
      );
    }

    const cleaned = text.replace(/\r\n/g, "\n").trim();
    if (!cleaned) {
      return NextResponse.json(
        { error: "The file was read successfully, but it contains no auditable text." },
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
    const message = err instanceof Error ? err.message : "Failed to read file.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
