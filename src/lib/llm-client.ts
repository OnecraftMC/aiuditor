import { getPatternById } from "./humanizer-patterns";
import type { AuditFinding, AuditorResult, CategoryId, Severity } from "./types";
import type { AuditorPromptConfig } from "./auditor-prompts";

function buildChatCompletionsUrl(baseUrl: string): string {
  const trimmed = baseUrl.trim().replace(/\/+$/, "");
  if (trimmed.endsWith("/chat/completions")) return trimmed;
  return `${trimmed}/chat/completions`;
}

function extractJsonObject(raw: string): Record<string, unknown> | null {
  const withoutThink = raw
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .replace(/<reasoning>[\s\S]*?<\/reasoning>/gi, "")
    .trim();

  const cleaned = withoutThink
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  const tryParse = (s: string): Record<string, unknown> | null => {
    try {
      return JSON.parse(s);
    } catch {
      try {
        return JSON.parse(s.replace(/,\s*([}\]])/g, "$1"));
      } catch {
        return null;
      }
    }
  };

  const direct = tryParse(cleaned);
  if (direct) return direct;

  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start !== -1 && end > start) {
    return tryParse(cleaned.slice(start, end + 1));
  }
  return null;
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
      modelId: modelId || "Not configured",
      status: "not_configured",
      summary: "Environment variables for this auditor are not configured in Vercel / .env.local.",
      aiScoreEstimate: null,
      findings: [],
      rewrite: "",
      errorMessage: "API key or Model ID is missing.",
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
        ...(process.env.AI_MAX_TOKENS ? { max_tokens: Math.max(1024, Number(process.env.AI_MAX_TOKENS) || 4096) } : {}),
        messages: [
          { role: "system", content: config.systemPrompt },
          {
            role: "user",
            content: `Audit the following text and return structured JSON as instructed:\n\n"""\n${text}\n"""`,
          },
        ],
      }),
    });

    if (!res.ok) {
      return failedAudit("Auditor request failed (HTTP " + res.status + ").");
    }

    const data = await res.json();
    const content: string = data?.choices?.[0]?.message?.content ?? "";
    const parsed = extractJsonObject(content);

    if (!parsed) {
      return failedAudit("Auditor returned invalid JSON.");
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
          issue: String(obj.issue || "AI writing pattern detected.").trim(),
          suggestion: String(obj.suggestion || "Rewrite to sound more direct and natural.").trim(),
          auditorId: config.id,
          auditorName: config.roleName,
        };
      })
      .filter((f): f is AuditFinding => f !== null);

    const rawScore = parsed.aiScoreEstimate;
    if (typeof rawScore !== "number" || !Number.isFinite(rawScore) || rawScore < 0 || rawScore > 100) {
      return failedAudit("Auditor returned an invalid or missing AI score.");
    }
    const aiScoreEstimate = Math.round(rawScore);

    const humanizerSuspected = parsed.humanizerSuspected === true || parsed.humanizerSuspected === "true";
    const humanizerNote = String(parsed.humanizerNote || "").trim();

    return {
      auditorId: config.id,
      roleName: config.roleName,
      personaTitle: config.personaTitle,
      focusCategories: config.focusCategories,
      modelId,
      status: "ok",
      summary: String(parsed.summary || "Audit complete.").trim(),
      aiScoreEstimate,
      confidence: normalizeConfidence(parsed.confidence),
      humanizerSuspected,
      humanizerNote,
      findings,
      rewrite: String(parsed.rewrite || "").trim(),
      latencyMs: Date.now() - startedAt,
    };
  } catch (err) {
    return failedAudit(
      err instanceof Error && err.name === "AbortError"
        ? `Timed out after ${Math.round(timeoutMs / 1000)} seconds.`
        : "Failed to read the auditor response."
    );
  } finally {
    clearTimeout(timer);
  }

  function failedAudit(message: string): AuditorResult {
    return {
      auditorId: config.id,
      roleName: config.roleName,
      personaTitle: config.personaTitle,
      focusCategories: config.focusCategories,
      modelId,
      status: "error",
      summary: "This auditor failed to process the text. The other auditors and local heuristics remain available.",
      aiScoreEstimate: null,
      findings: [],
      rewrite: "",
      errorMessage: message,
      latencyMs: Date.now() - startedAt,
    };
  }
}
