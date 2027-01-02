import { NextResponse } from "next/server";
import { AUDITOR_META } from "@/lib/humanizer-patterns";
import type { EnvStatus } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET() {
  const apiUrl = process.env.AI_API_URL?.trim() || "";
  const apiKey = process.env.AI_API_KEY?.trim() || "";
  const models = [
    process.env.AI_MODEL_1?.trim() || "",
    process.env.AI_MODEL_2?.trim() || "",
    process.env.AI_MODEL_3?.trim() || "",
  ];

  const apiConfigured = Boolean(apiUrl && apiKey);
  const auditors = AUDITOR_META.map((meta, idx) => ({
    id: meta.id,
    roleName: meta.roleName,
    configured: apiConfigured && Boolean(models[idx]),
    modelLabel: models[idx] || "Not configured",
  }));

  const payload: EnvStatus = {
    apiConfigured,
    auditors,
    configuredCount: auditors.filter((a) => a.configured).length,
    decisionConfigured: apiConfigured && models.some(Boolean) && Boolean(process.env.NVIDIA_API_KEY?.trim()),
    apiUrl,
  };

  return NextResponse.json(payload);
}
