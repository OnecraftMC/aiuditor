import { NextRequest, NextResponse } from "next/server";
import { buildAuditorPrompts } from "@/lib/auditor-prompts";
import { detectLanguage, runHeuristics } from "@/lib/heuristics";
import { callAuditor } from "@/lib/llm-client";
import {
  checkFactPreservation,
  runSynthesizerRewrite,
  snapshotMetrics,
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
export const maxDuration = 60;

const MAX_TEXT_CHARS = 25000;

function pickBestRewriteModel(modelIds: string[]): string {
  // Prefer Auditor 3's model (Voice Coach), otherwise any configured model
  return modelIds[2] || modelIds[1] || modelIds[0] || "";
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
    : "auto";
  const sensitivity: SensitivityMode =
    body?.sensitivity === "standar" ? "standar" : "agresif";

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

  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      const startedAt = Date.now();
      const DEADLINE_MS = 52000; // stay safely inside Vercel 60s maxDuration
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
          message: "Memeriksa teks Anda",
          detail: "Sanitasi Unicode, deteksi karakter zero-width & homoglyph…",
          percent: 6,
        });
        const { cleanText, report: obfuscation } = sanitizeText(rawText);
        emit({
          type: "progress",
          step: "sanitize",
          status: "done",
          message: "Memeriksa teks Anda",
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
          message: "Mendeteksi pola AI dalam teks Anda",
          detail: `Menjalankan stilometri mode ${sensitivity} (CV, Goh–Barabási, MTLD, entropi, windowing)…`,
          percent: 18,
        });
        const detectedLang = language === "auto" ? detectLanguage(cleanText) : language;
        const heuristics = runHeuristics(cleanText, sensitivity);
        emit({
          type: "progress",
          step: "heuristics",
          status: "done",
          message: "Mendeteksi pola AI dalam teks Anda",
          detail: `Skor heuristik lokal: ${heuristics.heuristicScore}% · ${heuristics.clicheHits.length} pola terdeteksi · ${heuristics.segments.length} segmen.`,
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
        const hasAnyLlm = Boolean(apiUrl && apiKey && modelIds.some(Boolean));
        const baseTimeoutMs = Math.max(
          8000,
          Math.min(22000, Number(process.env.AI_TIMEOUT_MS) || 18000)
        );

        const promptConfigs = buildAuditorPrompts(register, language, detectedLang, sensitivity);

        // STEP 3: Call 3 AI Auditors in parallel (emitting as each finishes)
        emit({
          type: "progress",
          step: "auditors",
          status: "running",
          message: "Meminta 3 model AI untuk mengaudit",
          detail: hasAnyLlm
            ? "Auditor 1, 2, dan 3 sedang menganalisis secara paralel…"
            : "Environment API belum lengkap — melewati panggilan LLM.",
          percent: 30,
        });

        let initialCompleted = 0;
        const auditors: AuditorResult[] = await Promise.all(
          promptConfigs.map(async (cfg, idx) => {
            let res: AuditorResult;
            try {
              res = await callAuditor(
                cfg,
                modelIds[idx],
                cleanText,
                apiUrl,
                apiKey,
                boundedTimeout(baseTimeoutMs, 18000)
              );
            } catch (err) {
              res = {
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
                errorMessage: err instanceof Error ? err.message : "Error tidak diketahui",
              };
            }
            initialCompleted++;
            const pct = 30 + Math.round((initialCompleted / 3) * 20);
            emit({
              type: "progress",
              step: "auditors",
              status: initialCompleted < 3 ? "running" : "done",
              message: "Meminta 3 model AI untuk mengaudit",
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
        const initialHybrid = computeHybridScore(heuristics, auditors, register, sensitivity);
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

        const synthModelId = pickBestRewriteModel(modelIds);
        const fallbackRewrite =
          auditors.find((a) => a.auditorId === 3 && a.rewrite)?.rewrite ||
          auditors.find((a) => a.rewrite)?.rewrite ||
          "";

        if (hasAnyLlm && synthModelId && remainingMs() > 9000) {
          // STEP 5: Draft rewrite via Master Synthesizer
          emit({
            type: "progress",
            step: "rewrite",
            status: "running",
            message: "Menyusun versi perbaikan human-centric",
            detail: "Menggabungkan semua temuan auditor ke Synthesizer anti-pola AI…",
            percent: 62,
          });

          let method: RewriteVerification["method"] = "synthesizer";
          let iterationsUsed = 1;
          const synth1 = await runSynthesizerRewrite({
            originalText: cleanText,
            register,
            language,
            detectedLang,
            findings: initialMergedFindings,
            metrics: heuristics,
            modelId: synthModelId,
            apiUrl,
            apiKey,
            timeoutMs: boundedTimeout(16000, 12000),
            iteration: 1,
          });

          if (synth1.ok && synth1.text) {
            finalRewriteText = synth1.text;
          } else {
            method = "auditor_fallback";
            finalRewriteText = fallbackRewrite;
          }

          emit({
            type: "progress",
            step: "rewrite",
            status: "done",
            message: "Menyusun versi perbaikan human-centric",
            detail:
              method === "synthesizer"
                ? "Draf perbaikan Synthesizer selesai dibuat."
                : "Menggunakan fallback rekomendasi Auditor 3.",
            percent: 70,
          });

          if (finalRewriteText) {
            // STEP 6: Heuristic Self-Check & Optional Refinement Iteration #2
            emit({
              type: "progress",
              step: "rewrite_check",
              status: "running",
              message: "Menguji versi perbaikan terhadap detektor stilometri",
              detail: "Mengecek skor heuristik mode agresif, CV kalimat & keutuhan sitasi/angka…",
              percent: 73,
            });

            const sanitizedDraft1 = sanitizeText(finalRewriteText).cleanText;
            let draftMetrics = runHeuristics(sanitizedDraft1, sensitivity);
            let draftFacts = checkFactPreservation(cleanText, sanitizedDraft1);

            const needsRefine =
              draftMetrics.heuristicScore > 20 ||
              draftMetrics.clicheHits.length > 0 ||
              draftMetrics.cvSentenceLength < 0.4 ||
              draftFacts.missingFacts.length > 0;

            if (needsRefine && remainingMs() > 17000) {
              emit({
                type: "progress",
                step: "rewrite_check",
                status: "running",
                message: "Menguji versi perbaikan terhadap detektor stilometri",
                detail: `Skor draf #1 masih ${draftMetrics.heuristicScore}% — menjalankan revisi terarah #2…`,
                percent: 77,
              });

              const synth2 = await runSynthesizerRewrite({
                originalText: cleanText,
                draftToRefine: sanitizedDraft1,
                register,
                language,
                detectedLang,
                findings: initialMergedFindings,
                metrics: draftMetrics,
                missingFacts: draftFacts.missingFacts,
                modelId: synthModelId,
                apiUrl,
                apiKey,
                timeoutMs: boundedTimeout(14000, 10000),
                iteration: 2,
              });

              if (synth2.ok && synth2.text) {
                const sanitizedDraft2 = sanitizeText(synth2.text).cleanText;
                const metrics2 = runHeuristics(sanitizedDraft2, sensitivity);
                const facts2 = checkFactPreservation(cleanText, sanitizedDraft2);
                // Keep iteration 2 if score improved OR facts recovered without hurting score much
                const improvedScore = metrics2.heuristicScore < draftMetrics.heuristicScore;
                const recoveredFacts =
                  facts2.missingFacts.length < draftFacts.missingFacts.length &&
                  metrics2.heuristicScore <= draftMetrics.heuristicScore + 5;
                if (improvedScore || recoveredFacts) {
                  finalRewriteText = sanitizedDraft2;
                  draftMetrics = metrics2;
                  draftFacts = facts2;
                } else {
                  finalRewriteText = sanitizedDraft1;
                }
                iterationsUsed = 2;
              } else {
                finalRewriteText = sanitizedDraft1;
              }
            } else {
              finalRewriteText = sanitizedDraft1;
            }

            emit({
              type: "progress",
              step: "rewrite_check",
              status: "done",
              message: "Menguji versi perbaikan terhadap detektor stilometri",
              detail: `Heuristik perbaikan: ${draftMetrics.heuristicScore}% (${iterationsUsed} iterasi) · Sitasi/angka utuh: ${draftFacts.preservedCount}/${draftFacts.totalFacts}.`,
              percent: 82,
            });

            // STEP 7: Full 3-Auditor Re-Audit on the final rewritten text (with timeout budget guard)
            let reauditAuditors: AuditorResult[] = [];
            if (remainingMs() > 8000) {
              emit({
                type: "progress",
                step: "reaudit",
                status: "running",
                message: "Mengaudit ulang versi perbaikan dengan 3 model AI",
                detail: "Memverifikasi apakah versi perbaikan benar-benar bersih di mata 3 auditor…",
                percent: 84,
              });

              const reauditTimeout = boundedTimeout(16000, 3000);
              let reauditCompleted = 0;
              reauditAuditors = await Promise.all(
                promptConfigs.map(async (cfg, idx) => {
                  let res: AuditorResult;
                  try {
                    res = await callAuditor(
                      cfg,
                      modelIds[idx],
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
                      modelId: modelIds[idx] || "Belum dikonfigurasi",
                      status: "error",
                      summary: "Gagal mengaudit ulang versi perbaikan.",
                      aiScoreEstimate: null,
                      findings: [],
                      rewrite: "",
                      errorMessage: err instanceof Error ? err.message : "Error tidak diketahui",
                    };
                  }
                  reauditCompleted++;
                  emit({
                    type: "progress",
                    step: "reaudit",
                    status: reauditCompleted < 3 ? "running" : "done",
                    message: "Mengaudit ulang versi perbaikan dengan 3 model AI",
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
                message: "Mengaudit ulang versi perbaikan dengan 3 model AI",
                detail: "Waktu server hampir habis — hasil verifikasi heuristik & sitasi tetap ditampilkan.",
                percent: 96,
              });
            }

            const reauditHybrid = computeHybridScore(
              draftMetrics,
              reauditAuditors,
              register,
              sensitivity
            );
            const remainingFindings = mergeFindings(reauditAuditors);
            const remainingCliches = Array.from(
              new Set(draftMetrics.clicheHits.map((c) => c.phrase))
            );

            const cleanVerdict: RewriteVerification["cleanVerdict"] =
              reauditHybrid.finalAiPercentage < 20 && remainingCliches.length === 0
                ? "Bersih"
                : reauditHybrid.finalAiPercentage < 35
                ? "Hampir Bersih"
                : "Perlu Poles Manual";

            rewriteVerification = {
              method,
              iterationsUsed,
              originalScore: initialHybrid.finalAiPercentage,
              rewriteScore: reauditHybrid.finalAiPercentage,
              scoreDelta: reauditHybrid.finalAiPercentage - initialHybrid.finalAiPercentage,
              rewriteClassification: reauditHybrid.classification,
              cleanVerdict,
              beforeMetrics: snapshotMetrics(heuristics),
              afterMetrics: snapshotMetrics(draftMetrics),
              remainingCliches,
              remainingFindings,
              factCheck: draftFacts,
              reauditConsensusScore: reauditHybrid.auditorConsensusScore,
              reauditAuditors,
              reauditNote:
                cleanVerdict === "Bersih"
                  ? "Versi perbaikan berhasil lolos uji ulang detektor heuristik & 3 auditor AI di mode " +
                    sensitivity +
                    "."
                  : cleanVerdict === "Hampir Bersih"
                  ? "Skor sudah turun tajam, tetapi masih ada sedikit sinyal halus. Pertimbangkan memoles kalimat yang disorot secara manual."
                  : "Detektor mode ketat masih menangkap beberapa pola tersisa. Gunakan daftar sisa temuan di bawah untuk menambahkan sentuhan suara pribadi.",
            };
          } else {
            emit({
              type: "progress",
              step: "rewrite_check",
              status: "skipped",
              message: "Menguji versi perbaikan terhadap detektor stilometri",
              detail: "Tidak ada teks perbaikan yang tersedia.",
              percent: 88,
            });
            emit({
              type: "progress",
              step: "reaudit",
              status: "skipped",
              message: "Mengaudit ulang versi perbaikan dengan 3 model AI",
              detail: "Dilewati karena tidak ada teks perbaikan.",
              percent: 96,
            });
          }
        } else {
          emit({
            type: "progress",
            step: "rewrite",
            status: "skipped",
            message: "Menyusun versi perbaikan human-centric",
            detail: "Membutuhkan API LLM di Environment Variables Vercel.",
            percent: 72,
          });
          emit({
            type: "progress",
            step: "rewrite_check",
            status: "skipped",
            message: "Menguji versi perbaikan terhadap detektor stilometri",
            detail: "Dilewati (mode stilometri lokal).",
            percent: 84,
          });
          emit({
            type: "progress",
            step: "reaudit",
            status: "skipped",
            message: "Mengaudit ulang versi perbaikan dengan 3 model AI",
            detail: "Dilewati (mode stilometri lokal).",
            percent: 96,
          });
        }

        const response = buildAuditResponse(
          detectedLang,
          register,
          sensitivity,
          obfuscation,
          heuristics,
          auditors,
          rewriteVerification,
          finalRewriteText || undefined
        );

        emit({
          type: "result",
          percent: 100,
          payload: response,
        });
      } catch (err) {
        const message =
          err instanceof Error ? err.message : "Terjadi kesalahan saat memproses audit.";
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
