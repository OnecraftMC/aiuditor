import { NextRequest, NextResponse } from "next/server";
import { buildAuditorPrompts } from "@/lib/auditor-prompts";
import { detectLanguage, runHeuristics } from "@/lib/heuristics";
import { callAuditor } from "@/lib/llm-client";
import { buildAuditResponse } from "@/lib/scoring";
import type { AuditorResult, LanguageMode, RegisterMode } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 60;

const MAX_TEXT_CHARS = 20000;

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => null);
    const rawText = typeof body?.text === "string" ? body.text.trim() : "";
    const register: RegisterMode = ["Akademik", "Profesional", "Santai/Blog", "Bebas"].includes(
      body?.register
    )
      ? body.register
      : "Akademik";
    const language: LanguageMode = ["auto", "id", "en"].includes(body?.language)
      ? body.language
      : "auto";

    if (rawText.length < 20) {
      return NextResponse.json(
        { error: "Masukkan minimal 20 karakter teks agar audit bermakna." },
        { status: 400 }
      );
    }

    if (rawText.length > MAX_TEXT_CHARS) {
      return NextResponse.json(
        { error: `Panjang teks melebihi batas ${MAX_TEXT_CHARS.toLocaleString("id-ID")} karakter.` },
        { status: 400 }
      );
    }

    const detectedLang = language === "auto" ? detectLanguage(rawText) : language;
    const heuristics = runHeuristics(rawText);

    const apiUrl = process.env.AI_API_URL?.trim() || "";
    const apiKey = process.env.AI_API_KEY?.trim() || "";
    const modelIds = [
      process.env.AI_MODEL_1?.trim() || "",
      process.env.AI_MODEL_2?.trim() || "",
      process.env.AI_MODEL_3?.trim() || "",
    ];
    const timeoutMs = Math.max(
      10000,
      Math.min(55000, Number(process.env.AI_TIMEOUT_MS) || 45000)
    );

    const promptConfigs = buildAuditorPrompts(register, language, detectedLang);

    const settled = await Promise.allSettled(
      promptConfigs.map((cfg, idx) =>
        callAuditor(cfg, modelIds[idx], rawText, apiUrl, apiKey, timeoutMs)
      )
    );

    const auditors: AuditorResult[] = settled.map((res, idx) => {
      if (res.status === "fulfilled") return res.value;
      const cfg = promptConfigs[idx];
      return {
        auditorId: cfg.id,
        roleName: cfg.roleName,
        personaTitle: cfg.personaTitle,
        focusCategories: cfg.focusCategories,
        modelId: modelIds[idx] || "Belum dikonfigurasi",
        status: "error",
        summary: "Gagal memanggil auditor ini.",
        aiScoreEstimate: null,
        findings: [],
        rewrite: "",
        errorMessage: res.reason instanceof Error ? res.reason.message : "Error tidak diketahui",
      };
    });

    const response = buildAuditResponse(detectedLang, heuristics, auditors);
    return NextResponse.json(response);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Terjadi kesalahan saat memproses audit.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
