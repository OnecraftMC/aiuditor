import type { LogprobProbeMetrics } from "./types";

function buildChatCompletionsUrl(baseUrl: string): string {
  const trimmed = baseUrl.trim().replace(/\/+$/, "");
  if (trimmed.endsWith("/chat/completions")) return trimmed;
  return `${trimmed}/chat/completions`;
}

function tokenizeSimple(text: string): string[] {
  return (text.toLowerCase().match(/[\p{L}\p{N}]+/gu) || []).filter(Boolean);
}

function buildNgrams(tokens: string[], n: number): Set<string> {
  const set = new Set<string>();
  for (let i = 0; i <= tokens.length - n; i++) {
    set.add(tokens.slice(i, i + n).join(" "));
  }
  return set;
}

/**
 * Black-Box DNA-GPT Divergent N-Gram Probe (Yang et al., 2023, arXiv:2305.17359v2).
 * Fixes the v3.0 flaw where continuation logprobs only measured model output itself:
 * instead, splits the user's actual text at ratio gamma = 0.5 into prefix X and real
 * continuation Y_0, regenerates continuation Y_1 from X via the API model, and computes
 * actual 3-gram & 4-gram overlap against Y_0 (plus optional logprobs when returned).
 */
export async function probeLogprobs(
  apiUrl: string,
  apiKey: string,
  modelId: string,
  text: string,
  timeoutMs = 12000
): Promise<LogprobProbeMetrics | null> {
  if (!apiUrl || !apiKey || !modelId) return null;

  const words = text.trim().split(/\s+/).filter(Boolean);
  // Need enough words for a meaningful split (gamma = 0.5)
  if (words.length < 60) return null;

  const splitIdx = Math.floor(words.length * 0.5);
  const prefix = words.slice(0, splitIdx).join(" ").slice(0, 1400);
  const actualContinuation = words.slice(splitIdx).join(" ").slice(0, 1000);
  const actualTokens = tokenizeSimple(actualContinuation);
  if (actualTokens.length < 20) return null;

  const targetMaxTokens = Math.min(180, Math.max(45, Math.round(actualTokens.length * 1.15)));
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(buildChatCompletionsUrl(apiUrl), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      signal: controller.signal,
      body: JSON.stringify({
        model: modelId,
        temperature: 0.7,
        max_tokens: targetMaxTokens,
        messages: [
          {
            role: "system",
            content:
              "Continue the provided passage naturally in the exact same language, tone, and topic. Output only the continuation text without repeating the prefix or adding commentary.",
          },
          {
            role: "user",
            content: prefix,
          },
        ],
      }),
    });

    if (!res.ok) return null;
    const data = await res.json();
    const generatedText = String(data?.choices?.[0]?.message?.content ?? "").trim();
    const genTokens = tokenizeSimple(generatedText);
    if (genTokens.length < 15) return null;

    // Weighted divergent n-gram overlap (n=3 and n=4, aligned with DNA-GPT f(n)=n*log(n))
    const actual3 = buildNgrams(actualTokens, 3);
    const gen3 = buildNgrams(genTokens, 3);
    let matches3 = 0;
    for (const ng of gen3) {
      if (actual3.has(ng)) matches3++;
    }

    const actual4 = buildNgrams(actualTokens, 4);
    const gen4 = buildNgrams(genTokens, 4);
    let matches4 = 0;
    for (const ng of gen4) {
      if (actual4.has(ng)) matches4++;
    }

    const overlap3 = actual3.size > 0 ? matches3 / Math.max(1, Math.min(actual3.size, gen3.size)) : 0;
    const overlap4 = actual4.size > 0 ? matches4 / Math.max(1, Math.min(actual4.size, gen4.size)) : 0;
    const weightedOverlap = Math.min(1, overlap3 * 0.45 + overlap4 * 0.55);
    const dnaOverlapScore = Math.round(weightedOverlap * 100);

    return {
      available: true,
      mode: "dna_gpt_blackbox",
      modelId,
      tokenCount: genTokens.length,
      dnaOverlapScore,
      matchedNgrams: matches3 + matches4,
      overlap3Pct: Math.round(overlap3 * 100),
      overlap4Pct: Math.round(overlap4 * 100),
      note: "DNA-GPT black-box: mengukur irisan 3-gram & 4-gram antara lanjutan teks asli pengguna dan regenerasi model dari separuh awal teks.",
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
