import { NextRequest, NextResponse } from "next/server";
import { buildAuditorPrompts } from "@/lib/auditor-prompts";
import { detectLanguage, runHeuristics } from "@/lib/heuristics";
import { callAuditor } from "@/lib/llm-client";
import { buildAuditResponse } from "@/lib/scoring";
import { sanitizeText } from "@/lib/text-sanitizer";
import type { AuditorResult, LanguageMode, RegisterMode } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 60;

const MAX_TEXT_CHARS = 25000;

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => null);
    const rawText = typeof body?.text === "string" ? body.text : "";
    const trimmedRaw = rawText.trim();
    const register: RegisterMode = ["Akademik", "Profesional", "Santai/Blog", "Bebas"].includes(
      body?.register
    )
      ? body.register
      : "Akademik";
    const language: LanguageMode = ["auto", "id", "en"].includes(body?.language)
      ? body.language
      : "auto";

    if (trimmedRaw.length < 20) {
      return NextResponse.json(
        { error: "Masukkan minimal 20 karakter teks agar audit bermakna." },
        { status: 400 }
      );
    }

    if (trimmedRaw.length > MAX_TEXT_CHARS) {
      return NextResponse.json(
        { error: `Panjang teks melebihi batas ${MAX_TEXT_CHARS.toLocaleString("id-ID")} karakter.` },
        { status: 400 }
      );
    }

    // Layer 1: Unicode sanitization & anti-bypasser inspection
    const { cleanText, report: obfuscation } = sanitizeText(rawText);

    // Layer 2: Language detection, stylometry, expanded ID/EN patterns & sliding window
    const detectedLang = language === "auto" ? detectLanguage(cleanText) : language;
    const heuristics = runHeuristics(cleanText);

    // Layer 3: Parallel 3 AI Auditors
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
        callAuditor(cfg, modelIds[idx], cleanText, apiUrl, apiKey, timeoutMs)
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

    // Layer 4: Adaptive calibrated 3-class scoring & false-positive protection
    const response = buildAuditResponse(
      detectedLang,
      register,
      obfuscation,
      heuristics,
      auditors
    );
    return NextResponse.json(response);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Terjadi kesalahan saat memproses audit.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
