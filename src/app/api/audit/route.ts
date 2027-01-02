import { NextRequest, NextResponse } from "next/server";
import { buildAuditorPrompts } from "@/lib/auditor-prompts";
import { detectLanguage, runHeuristics } from "@/lib/heuristics";
import { callAuditor } from "@/lib/llm-client";
import { runDecisionClassifier } from "@/lib/decision-classifier";
import { probeLogprobs } from "@/lib/logprob-probe";
import {
  buildManualEditTips,
  checkFactPreservation,
  rankRewriteCandidates,
  runSynthesizerRewrite,
  snapshotMetrics,
  type RewriteCandidate,
} from "@/lib/rewriter";
import { buildAuditResponse, computeHybridScore, mergeFindings } from "@/lib/scoring";
import { sanitizeText } from "@/lib/text-sanitizer";
import type {
  AuditProgressEvent,
  AuditorResult,
  LanguageMode,
  RegisterMode,
  RewriteVerification,
  SensitivityMode,
} from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 120;

const MAX_TEXT_CHARS = 25000;

function pickBestRewriteModel(modelIds: string[], failedModelId?: string): string {
  // Prefer Auditor 3 (Voice Coach) unless it just timed out/errored, then fall back cleanly
  const ordered = [modelIds[2], modelIds[1], modelIds[0]].filter(Boolean);
  return ordered.find((m) => m !== failedModelId) || ordered[0] || "";
}

export async function POST(req: NextRequest) {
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
    : "en";
  const sensitivity: SensitivityMode =
    body?.sensitivity === "ekstra_aman" || body?.sensitivity === "standar" || body?.sensitivity === "agresif"
      ? body.sensitivity
      : "agresif";
  const styleSample =
    typeof body?.styleSample === "string" ? body.styleSample.trim().slice(0, 1800) : "";
  const preserveOpening = Boolean(body?.preserveOpening);

  if (trimmedRaw.length < 20) {
    return NextResponse.json(
      { error: "Please enter at least 20 characters for a meaningful audit." },
      { status: 400 }
    );
  }

  if (trimmedRaw.length > MAX_TEXT_CHARS) {
    return NextResponse.json(
      { error: `Text exceeds the ${MAX_TEXT_CHARS.toLocaleString("en-US")}-character limit.` },
      { status: 400 }
    );
  }

  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      const startedAt = Date.now();
      const DEADLINE_MS = Math.max(30000, Math.min(115000, Number(process.env.AI_DEADLINE_MS) || 55000)); // set AI_DEADLINE_MS=105000 on Vercel Pro/Fluid
      const remainingMs = () => DEADLINE_MS - (Date.now() - startedAt);
      const boundedTimeout = (preferredMs: number, reserveMs = 6000) =>
        Math.max(4000, Math.min(preferredMs, remainingMs() - reserveMs));

      const emit = (event: AuditProgressEvent) => {
        try {
          controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
        } catch {
          // Stream closed by client
        }
      };

      try {
        // STEP 1: Sanitize & anti-bypasser inspection
        emit({
          type: "progress",
          step: "sanitize",
          status: "running",
          message: "Scanning & sanitizing input text",
          detail: "Sanitasi Unicode, deteksi karakter zero-width & homoglyph…",
          percent: 6,
        });
        const { cleanText, report: obfuscation } = sanitizeText(rawText);
        emit({
          type: "progress",
          step: "sanitize",
          status: "done",
          message: "Scanning & sanitizing input text",
          detail: obfuscation.hasObfuscation
            ? `Ditemukan risiko obfuskasi (${obfuscation.obfuscationRiskScore}%) — dibersihkan.`
            : "Teks bersih dari karakter manipulasi tersembunyi.",
          percent: 12,
        });

        // STEP 2: Language detection, stylometry & sliding window
        emit({
          type: "progress",
          step: "heuristics",
          status: "running",
          message: "Analyzing stylometric & AI patterns",
          detail: `Running ${sensitivity} stylometry (CV, Goh–Barabási, MTLD, deep syntax, 6-sentence windowing)…`,
          percent: 18,
        });
        const detectedLang = language === "auto" ? detectLanguage(cleanText) : language;
        const heuristics = runHeuristics(cleanText, sensitivity);
        emit({
          type: "progress",
          step: "heuristics",
          status: "done",
          message: "Analyzing stylometric & AI patterns",
          detail: `Local heuristic score: ${heuristics.heuristicScore}% · ${heuristics.clicheHits.length} pattern hits · ${heuristics.segments.length} segments.`,
          percent: 25,
        });

        // Setup LLM config
        const apiUrl = process.env.AI_API_URL?.trim() || "";
        const apiKey = process.env.AI_API_KEY?.trim() || "";
        const modelIds = [
          process.env.AI_MODEL_1?.trim() || "",
          process.env.AI_MODEL_2?.trim() || "",
          process.env.AI_MODEL_3?.trim() || "",
        ];
        const requestedModels = Array.isArray(body?.models) ? body.models : [];
        const selectedModelIds = modelIds.map((configuredModel, index) => {
          const requested = requestedModels[index];
          return typeof requested === "string" && requested.trim() ? requested.trim().slice(0, 200) : configuredModel;
        });
        const hasAnyLlm = Boolean(apiUrl && apiKey && selectedModelIds.some(Boolean));
        const baseTimeoutMs = Math.max(
          10000,
          Math.min(45000, Number(process.env.AI_TIMEOUT_MS) || 30000)
        );

        const promptConfigs = buildAuditorPrompts(register, language, detectedLang, sensitivity);

        // STEP 3: Call 3 AI Auditors in parallel (emitting as each finishes)
        emit({
          type: "progress",
          step: "auditors",
          status: "running",
          message: "Running 3 parallel AI auditors",
          detail: hasAnyLlm
            ? "Auditors 1, 2, and 3 are analyzing in parallel…"
            : "API environment variables not set — skipping LLM calls.",
          percent: 30,
        });

        // Optional zero-shot logprob/GLTR probe (runs in parallel, fails gracefully if unsupported)
        const probeModelId = selectedModelIds.find(Boolean) || "";
        const logprobPromise = hasAnyLlm && probeModelId
          ? probeLogprobs(apiUrl, apiKey, probeModelId, cleanText)
          : Promise.resolve(null);
        const decisionPromise = hasAnyLlm && process.env.NVIDIA_API_KEY?.trim()
          ? runDecisionClassifier(cleanText, boundedTimeout(12000, 3000))
          : Promise.resolve(null);

        let initialCompleted = 0;
        const auditors: AuditorResult[] = await Promise.all(
          promptConfigs.map(async (cfg, idx) => {
            let res: AuditorResult;
            try {
              res = await callAuditor(
                cfg,
                selectedModelIds[idx],
                cleanText,
                apiUrl,
                apiKey,
                boundedTimeout(baseTimeoutMs, 12000)
              );
            } catch (err) {
              res = {
                auditorId: cfg.id,
                roleName: cfg.roleName,
                personaTitle: cfg.personaTitle,
                focusCategories: cfg.focusCategories,
                modelId: selectedModelIds[idx] || "Not configured",
                status: "error",
                summary: "Gagal memanggil auditor ini.",
                aiScoreEstimate: null,
                findings: [],
                rewrite: "",
                errorMessage: "Auditor request failed.",
              };
            }
            initialCompleted++;
            const pct = 30 + Math.round((initialCompleted / 3) * 20);
            emit({
              type: "progress",
              step: "auditors",
              status: initialCompleted < 3 ? "running" : "done",
              message: "Running 3 parallel AI auditors",
              detail: `${initialCompleted}/3 selesai — ${cfg.roleName} (${
                res.status === "ok" ? `${res.aiScoreEstimate ?? 0}%` : res.status
              })`,
              percent: pct,
            });
            return res;
          })
        );

        // STEP 4: Scoring aggregation
        emit({
          type: "progress",
          step: "scoring",
          status: "running",
          message: "Menghitung skor gabungan & klasifikasi",
          detail: "Menggabungkan temuan 3 auditor dan metrik stilometri…",
          percent: 54,
        });
        const initialMergedFindings = mergeFindings(auditors);
        const decisionMetrics = await decisionPromise;
        const initialHybrid = computeHybridScore(heuristics, auditors, register, sensitivity, undefined, decisionMetrics);
        emit({
          type: "progress",
          step: "scoring",
          status: "done",
          message: "Menghitung skor gabungan & klasifikasi",
          detail: `Skor awal: ${initialHybrid.finalAiPercentage}% (${initialHybrid.classification}).`,
          percent: 58,
        });

        // STEP 5–7: Synthesizer Rewrite, Self-Check Loop & Full 3-Auditor Re-Audit
        let finalRewriteText = "";
        let rewriteVerification: RewriteVerification | undefined;

        const failedAuditor3 = auditors.find((a) => a.auditorId === 3 && a.status !== "ok")?.modelId;
        const synthModelId = pickBestRewriteModel(selectedModelIds, failedAuditor3);
        // Gather existing rewrites from the 3 auditors as free tournament candidates
        const candidates: RewriteCandidate[] = [];
        for (const a of auditors) {
          if (a.status === "ok" && a.rewrite && a.rewrite.trim().length >= 20) {
            candidates.push({
              label: `Auditor ${a.auditorId} (${a.roleName.split(": ")[1] || a.roleName})`,
              text: a.rewrite,
              source: "auditor_fallback",
              authorAuditorId: a.auditorId,
            });
          }
        }

        if (hasAnyLlm && synthModelId && remainingMs() > 9000) {
          // STEP 5: Draft surgical rewrite via Master Synthesizer
          emit({
            type: "progress",
            step: "rewrite",
            status: "running",
            message: "Drafting human-centric surgical rewrite",
            detail: "Integrating findings from all 3 auditors…",
            percent: 62,
          });

          let iterationsUsed = 1;
          const synth1 = await runSynthesizerRewrite({
            originalText: cleanText,
            styleSample,
            preserveOpening,
            register,
            language,
            detectedLang,
            findings: initialMergedFindings,
            metrics: heuristics,
            modelId: synthModelId,
            apiUrl,
            apiKey,
            timeoutMs: boundedTimeout(24000, 8000),
            iteration: 1,
          });

          if (synth1.ok && synth1.text) {
            candidates.push({
              label: "Synthesizer #1",
              text: synth1.text,
              source: "synthesizer",
            });
          }

          emit({
            type: "progress",
            step: "rewrite",
            status: "done",
            message: "Drafting human-centric surgical rewrite",
            detail: synth1.ok
              ? `Draf Synthesizer siap — dibandingkan dengan ${candidates.length - 1} kandidat auditor.`
              : `Synthesizer gagal (${synth1.errorMessage || "error"}) — memakai kandidat auditor.`,
            percent: 70,
          });

          // STEP 6: Best-of-N Tournament & optional refinement #2
          emit({
            type: "progress",
            step: "rewrite_check",
            status: "running",
            message: "Testing rewrite against stylometry detector",
            detail: `Menilai ${candidates.length} kandidat dengan detektor mode ${sensitivity} & cek sitasi…`,
            percent: 73,
          });

          let ranked = rankRewriteCandidates(cleanText, candidates, sensitivity, register, detectedLang, preserveOpening);
          let best = ranked[0];

          const needsRefine =
            best &&
            (best.metrics.heuristicScore > 20 ||
              best.metrics.clicheHits.length > 0 ||
              (best.metrics.sentenceCount >= 3 && best.metrics.cvSentenceLength < 0.4) ||
              best.factCheck.missingFacts.length > 0);

          if (best && needsRefine && remainingMs() > 17000) {
            emit({
              type: "progress",
              step: "rewrite_check",
              status: "running",
              message: "Testing rewrite against stylometry detector",
              detail: `Kandidat terbaik (${best.label}) masih ${best.metrics.heuristicScore}% — menjalankan Edit Bedah #2…`,
              percent: 77,
            });

            const synth2 = await runSynthesizerRewrite({
              originalText: cleanText,
              draftToRefine: best.text,
              styleSample,
              preserveOpening,
              register,
              language,
              detectedLang,
              findings: initialMergedFindings,
              metrics: best.metrics,
              missingFacts: best.factCheck.missingFacts,
              modelId: synthModelId,
              apiUrl,
              apiKey,
              timeoutMs: boundedTimeout(22000, 8000),
              iteration: 2,
            });

            if (synth2.ok && synth2.text) {
              candidates.push({
                label: "Synthesizer #2",
                text: synth2.text,
                source: "synthesizer",
              });
              ranked = rankRewriteCandidates(cleanText, candidates, sensitivity, register, detectedLang, preserveOpening);
              best = ranked[0];
              iterationsUsed = 2;
            }
          }

          if (best) {
            finalRewriteText = best.text;
            const draftMetrics = best.metrics;
            const draftFacts = best.factCheck;

            emit({
              type: "progress",
              step: "rewrite_check",
              status: "done",
              message: "Testing rewrite against stylometry detector",
              detail: `Pemenang dari ${ranked.length} kandidat: ${best.label} (${draftMetrics.heuristicScore}% · sitasi ${draftFacts.preservedCount}/${draftFacts.totalFacts}).`,
              percent: 82,
            });

            // STEP 7: Full 3-Auditor Re-Audit on the BEST tournament winner
            let reauditAuditors: AuditorResult[] = [];
            if (remainingMs() > 8000) {
              emit({
                type: "progress",
                step: "reaudit",
                status: "running",
                message: "Re-auditing final rewrite with AI auditors",
                detail: `Memverifikasi kandidat terbaik (${best.label}) di mata 3 auditor…`,
                percent: 84,
              });

              const reauditTimeout = boundedTimeout(24000, 3000);
              let reauditCompleted = 0;
              reauditAuditors = await Promise.all(
                promptConfigs.map(async (cfg, idx) => {
                  let res: AuditorResult;
                  try {
                    res = await callAuditor(
                      cfg,
                      selectedModelIds[idx],
                      finalRewriteText,
                      apiUrl,
                      apiKey,
                      reauditTimeout
                    );
                  } catch (err) {
                    res = {
                      auditorId: cfg.id,
                      roleName: cfg.roleName,
                      personaTitle: cfg.personaTitle,
                      focusCategories: cfg.focusCategories,
                      modelId: selectedModelIds[idx] || "Not configured",
                      status: "error",
                      summary: "Gagal mengaudit ulang versi perbaikan.",
                      aiScoreEstimate: null,
                      findings: [],
                      rewrite: "",
                      errorMessage: "Auditor request failed.",
                    };
                  }
                  reauditCompleted++;
                  emit({
                    type: "progress",
                    step: "reaudit",
                    status: reauditCompleted < 3 ? "running" : "done",
                    message: "Re-auditing final rewrite with AI auditors",
                    detail: `${reauditCompleted}/3 selesai — ${cfg.roleName} (${
                      res.status === "ok" ? `${res.aiScoreEstimate ?? 0}%` : res.status
                    })`,
                    percent: 84 + Math.round((reauditCompleted / 3) * 14),
                  });
                  return res;
                })
              );
            } else {
              emit({
                type: "progress",
                step: "reaudit",
                status: "skipped",
                message: "Re-auditing final rewrite with AI auditors",
                detail: "Waktu server hampir habis — hasil verifikasi heuristik & sitasi tetap ditampilkan.",
                percent: 96,
              });
            }

            // Prevent circular self-audit: exclude the auditor who authored the winning candidate
            const excludedSelfAuditorId = best.authorAuditorId;
            const reauditHybrid = computeHybridScore(
              draftMetrics,
              reauditAuditors,
              register,
              sensitivity,
              excludedSelfAuditorId
            );
            const remainingFindings = mergeFindings(reauditAuditors);
            const remainingCliches = Array.from(
              new Set(draftMetrics.clicheHits.map((c) => c.phrase))
            );
            const scoreDelta = reauditHybrid.finalAiPercentage - initialHybrid.finalAiPercentage;
            const isRegression = scoreDelta >= 0 && initialHybrid.finalAiPercentage > 10;

            const verified = reauditHybrid.activeAuditorCount > 0;
            const missingFacts = draftFacts.missingFacts.length > 0;
            const cleanVerdict: RewriteVerification["cleanVerdict"] = !verified || missingFacts || isRegression
              ? "Perlu Poles Manual"
              : reauditHybrid.finalAiPercentage < 20 && remainingCliches.length === 0
              ? "Bersih"
              : reauditHybrid.finalAiPercentage < 35
              ? "Hampir Bersih"
              : "Perlu Poles Manual";

            const manualEditTips =
              cleanVerdict === "Bersih"
                ? []
                : buildManualEditTips(draftMetrics, draftFacts, remainingFindings);

            rewriteVerification = {
              method: best.source,
              iterationsUsed,
              originalScore: initialHybrid.finalAiPercentage,
              rewriteScore: reauditHybrid.finalAiPercentage,
              scoreDelta,
              rewriteClassification: reauditHybrid.classification,
              cleanVerdict,
              isRegression,
              candidateCount: ranked.length,
              selectedCandidateLabel: best.label,
              excludedSelfAuditorId,
              manualEditTips,
              beforeMetrics: snapshotMetrics(heuristics),
              afterMetrics: snapshotMetrics(draftMetrics),
              remainingCliches,
              remainingFindings,
              factCheck: draftFacts,
              reauditConsensusScore: reauditHybrid.auditorConsensusScore,
              reauditAuditors,
              reauditNote: !verified
                ? "Skor revisi hanya berdasarkan stilometri lokal. Audit ulang AI dilewati atau gagal. Periksa teks secara manual."
                : missingFacts
                ? "Ada fakta atau sitasi yang hilang. Periksa kembali teks asli."
                : isRegression
                ? `Peringatan regresi: versi perbaikan otomatis (${best.label}) justru menaikkan/menyamai skor AI (${initialHybrid.finalAiPercentage}% → ${reauditHybrid.finalAiPercentage}%). Ini fenomena umum parafraser LLM ("new fingerprint"). Jangan pakai mentah-mentah — terapkan langkah edit bedah di bawah.`
                : cleanVerdict === "Bersih"
                ? `Best candidate (${best.label} of ${ranked.length}) passed both local stylometry and AI re-audit in ${sensitivity} mode.`
                : cleanVerdict === "Hampir Bersih"
                ? `Kandidat terbaik (${best.label}) sudah menurunkan skor secara signifikan (${initialHybrid.finalAiPercentage}% → ${reauditHybrid.finalAiPercentage}%), tinggal memoles sedikit sinyal tersisa.`
                : `Best candidate (${best.label}) did not fully clear ${sensitivity} mode. Use the targeted manual edit tips below to inject authentic voice.`,
            };
          } else {
            emit({
              type: "progress",
              step: "rewrite_check",
              status: "skipped",
              message: "Testing rewrite against stylometry detector",
              detail: preserveOpening && candidates.length > 0
                ? "Tidak ada draf yang mempertahankan kalimat pembuka."
                : "Tidak ada teks perbaikan yang tersedia.",
              percent: 88,
            });
            emit({
              type: "progress",
              step: "reaudit",
              status: "skipped",
              message: "Re-auditing final rewrite with AI auditors",
              detail: "Dilewati karena tidak ada teks perbaikan.",
              percent: 96,
            });
          }
        } else {
          emit({
            type: "progress",
            step: "rewrite",
            status: "skipped",
            message: "Drafting human-centric surgical rewrite",
            detail: "Membutuhkan API LLM di Environment Variables Vercel.",
            percent: 72,
          });
          emit({
            type: "progress",
            step: "rewrite_check",
            status: "skipped",
            message: "Testing rewrite against stylometry detector",
            detail: "Dilewati karena waktu atau konfigurasi auditor.",
            percent: 84,
          });
          emit({
            type: "progress",
            step: "reaudit",
            status: "skipped",
            message: "Re-auditing final rewrite with AI auditors",
            detail: "Dilewati karena waktu atau konfigurasi auditor.",
            percent: 96,
          });
        }

        const waitMs = Math.max(400, remainingMs() - 1000);
        const logprobMetrics = await Promise.race([
          logprobPromise,
          new Promise<null>((resolve) => setTimeout(() => resolve(null), waitMs)),
        ]);

        const response = buildAuditResponse(
          detectedLang,
          register,
          sensitivity,
          obfuscation,
          heuristics,
          auditors,
          rewriteVerification,
          preserveOpening ? finalRewriteText : finalRewriteText || undefined,
          logprobMetrics,
          decisionMetrics
        );

        emit({
          type: "result",
          percent: 100,
          payload: response,
        });
      } catch (err) {
        const message =
          "An unexpected error occurred while running the audit.";
        emit({ type: "error", error: message });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
