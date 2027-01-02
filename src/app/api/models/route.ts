import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const baseUrl = process.env.AI_API_URL?.trim().replace(/\/+$/, "") || "";
  const apiKey = process.env.AI_API_KEY?.trim() || "";
  if (!baseUrl || !apiKey) {
    return NextResponse.json({ error: "Konfigurasi provider AI belum tersedia." }, { status: 503 });
  }

  const endpoint = baseUrl.endsWith("/models") ? baseUrl : `${baseUrl}/models`;
  try {
    const response = await fetch(endpoint, {
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(12000),
    });
    if (!response.ok) {
      return NextResponse.json({ error: `Provider gagal mengambil daftar model (HTTP ${response.status}).` }, { status: 502 });
    }
    const payload = await response.json();
    const models = Array.isArray(payload?.data)
      ? payload.data.flatMap((item: unknown) => {
          if (!item || typeof item !== "object") return [];
          const model = item as Record<string, unknown>;
          return typeof model.id === "string" ? [{ id: model.id, ownedBy: typeof model.owned_by === "string" ? model.owned_by : null }] : [];
        })
      : [];
    return NextResponse.json({ models });
  } catch {
    return NextResponse.json({ error: "Tidak dapat terhubung ke provider untuk mengambil daftar model." }, { status: 502 });
  }
}
