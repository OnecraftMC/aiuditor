import { getPatternById } from "./humanizer-patterns";
import type { AuditFinding, AuditorResult, CategoryId, Severity } from "./types";
import type { AuditorPromptConfig } from "./auditor-prompts";

function buildChatCompletionsUrl(baseUrl: string): string {
  const trimmed = baseUrl.trim().replace(/\/+$/, "");
  if (trimmed.endsWith("/chat/completions")) return trimmed;
  return `${trimmed}/chat/completions`;
}

function extractJsonObject(raw: string): Record<string, unknown> | null {
  const cleaned = raw
    .trim()
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start !== -1 && end > start) {
      try {
        return JSON.parse(cleaned.slice(start, end + 1));
      } catch {
        return null;
      }
    }
    return null;
  }
}

function normalizeSeverity(val: unknown): Severity {
  const s = String(val || "").toLowerCase();
  if (s === "kuat" || s === "high" || s === "strong") return "kuat";
  if (s === "ringan" || s === "low" || s === "weak") return "ringan";
  return "sedang";
}

function normalizeConfidence(val: unknown): "rendah" | "sedang" | "tinggi" {
  const s = String(val || "").toLowerCase();
  if (s === "tinggi" || s === "high") return "tinggi";
  if (s === "rendah" || s === "low") return "rendah";
  return "sedang";
}

function normalizeCategory(val: unknown, patternId: number): CategoryId {
  const s = String(val || "").toUpperCase();
  if (["A", "B", "C", "D", "E", "F"].includes(s)) return s as CategoryId;
  return getPatternById(patternId)?.category ?? "A";
}

export async function callAuditor(
  config: AuditorPromptConfig,
  modelId: string,
  text: string,
  apiUrl: string,
  apiKey: string,
  timeoutMs: number
): Promise<AuditorResult> {
  if (!apiUrl || !apiKey || !modelId) {
    return {
      auditorId: config.id,
      roleName: config.roleName,
      personaTitle: config.personaTitle,
      focusCategories: config.focusCategories,
      modelId: modelId || "Belum dikonfigurasi",
      status: "not_configured",
      summary: "Environment variable untuk auditor ini belum lengkap di Vercel / .env.local.",
      aiScoreEstimate: null,
      findings: [],
      rewrite: "",
      errorMessage: "Env API atau Model ID belum diisi.",
    };
  }

  const startedAt = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const endpoint = buildChatCompletionsUrl(apiUrl);
    const res = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      signal: controller.signal,
      body: JSON.stringify({
        model: modelId,
        temperature: 0.2,
        messages: [
          { role: "system", content: config.systemPrompt },
          {
            role: "user",
            content: `Audit teks berikut dan kembalikan JSON terstruktur sesuai instruksi:\n\n"""\n${text}\n"""`,
          },
        ],
      }),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      throw new Error(`HTTP ${res.status}: ${errText.slice(0, 180) || res.statusText}`);
    }

    const data = await res.json();
    const content: string = data?.choices?.[0]?.message?.content ?? "";
    const parsed = extractJsonObject(content);

    if (!parsed) {
      throw new Error("Respons model bukan JSON valid.");
    }

    const rawFindings = Array.isArray(parsed.findings) ? parsed.findings : [];
    const findings: AuditFinding[] = rawFindings
      .map((item: unknown, idx: number) => {
        const obj = (item && typeof item === "object" ? item : {}) as Record<string, unknown>;
        const patternId = Math.min(26, Math.max(1, Number(obj.patternId) || 12));
        const quote = String(obj.quote || "").trim();
        if (!quote) return null;
        return {
          id: `a${config.id}-${idx}-${patternId}`,
          patternId,
          category: normalizeCategory(obj.category, patternId),
          quote,
          severity: normalizeSeverity(obj.severity),
          issue: String(obj.issue || "Terdeteksi pola tulisan AI.").trim(),
          suggestion: String(obj.suggestion || "Tulis ulang agar lebih langsung dan alami.").trim(),
          auditorId: config.id,
          auditorName: config.roleName,
        };
      })
      .filter((f): f is AuditFinding => f !== null);

    const rawScore = Number(parsed.aiScoreEstimate);
    const aiScoreEstimate = Number.isFinite(rawScore)
      ? Math.round(Math.max(0, Math.min(100, rawScore)))
      : Math.min(100, findings.length * 18);

    const humanizerSuspected = Boolean(parsed.humanizerSuspected);
    const humanizerNote = String(parsed.humanizerNote || "").trim();

    return {
      auditorId: config.id,
      roleName: config.roleName,
      personaTitle: config.personaTitle,
      focusCategories: config.focusCategories,
      modelId,
      status: "ok",
      summary: String(parsed.summary || "Audit selesai dijalankan.").trim(),
      aiScoreEstimate,
      confidence: normalizeConfidence(parsed.confidence),
      humanizerSuspected,
      humanizerNote,
      findings,
      rewrite: String(parsed.rewrite || "").trim(),
      latencyMs: Date.now() - startedAt,
    };
  } catch (err) {
    const message =
      err instanceof Error
        ? err.name === "AbortError"
          ? `Timeout setelah ${Math.round(timeoutMs / 1000)} detik.`
          : err.message
        : "Gagal menghubungi API model.";

    return {
      auditorId: config.id,
      roleName: config.roleName,
      personaTitle: config.personaTitle,
      focusCategories: config.focusCategories,
      modelId,
      status: "error",
      summary: "Auditor gagal memproses teks. Dua auditor lain dan skor heuristik tetap ditampilkan.",
      aiScoreEstimate: null,
      findings: [],
      rewrite: "",
      errorMessage: message,
      latencyMs: Date.now() - startedAt,
    };
  } finally {
    clearTimeout(timer);
  }
}
