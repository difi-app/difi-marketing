import fs from "node:fs";
import { execFileSync } from "node:child_process";
import type { GoogleGenAI } from "@google/genai";
import {
  buildModelChain,
  DEFAULT_TTS_MODELS,
  withGeminiRetry,
} from "./gemini-retry.js";

export interface BatchedTtsSegment {
  id: string;
  text: string;
  outputMp3Path: string;
}

export function probeAudioDurationSec(mediaPath: string): number {
  const out = execFileSync(
    "ffprobe",
    [
      "-v",
      "error",
      "-show_entries",
      "format=duration",
      "-of",
      "default=noprint_wrappers=1:nokey=1",
      mediaPath,
    ],
    { encoding: "utf-8" }
  ).trim();
  const parsed = Number.parseFloat(out);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 3.5;
}

function encodePcmSliceToMp3(pcmSlice: Buffer, mp3OutputPath: string): number {
  const baseNoExt = mp3OutputPath.replace(/\.mp3$/i, "");
  const pcmPath = `${baseNoExt}-slice.pcm`;
  fs.writeFileSync(pcmPath, pcmSlice);
  try {
    execFileSync(
      "ffmpeg",
      [
        "-y",
        "-f",
        "s16le",
        "-ar",
        "24000",
        "-ac",
        "1",
        "-i",
        pcmPath,
        "-ar",
        "44100",
        "-ac",
        "2",
        "-b:a",
        "192k",
        mp3OutputPath,
      ],
      { stdio: "ignore" }
    );
  } finally {
    if (fs.existsSync(pcmPath)) fs.unlinkSync(pcmPath);
  }
  return probeAudioDurationSec(mp3OutputPath);
}

/**
 * Decodes any Gemini TTS audio payload into raw 24kHz 16-bit mono PCM buffer.
 */
function ensurePcm24kMono(audioBuffer: Buffer, mimeType: string, tempPrefix: string): Buffer {
  if (mimeType.toLowerCase().includes("pcm") || mimeType.toLowerCase().includes("l16")) {
    return audioBuffer;
  }
  const ext = mimeType.includes("wav") ? "wav" : "bin";
  const inPath = `${tempPrefix}-in.${ext}`;
  const outPath = `${tempPrefix}-out.pcm`;
  fs.writeFileSync(inPath, audioBuffer);
  try {
    execFileSync(
      "ffmpeg",
      ["-y", "-i", inPath, "-f", "s16le", "-ar", "24000", "-ac", "1", outPath],
      { stdio: "ignore" }
    );
    return fs.readFileSync(outPath);
  } finally {
    if (fs.existsSync(inPath)) fs.unlinkSync(inPath);
    if (fs.existsSync(outPath)) fs.unlinkSync(outPath);
  }
}

interface SilenceGap {
  startSec: number;
  endSec: number;
  midSec: number;
  durSec: number;
}

/**
 * Analyzes 24kHz s16le mono PCM to locate silent pauses and speech bounds.
 */
function detectSilencesAndBounds(pcm: Buffer): {
  speechStartSec: number;
  speechEndSec: number;
  gaps: SilenceGap[];
} {
  const sampleRate = 24000;
  const totalSamples = Math.floor(pcm.length / 2);
  const windowSamples = 600; // 25ms window
  const windowSec = windowSamples / sampleRate;
  const numWindows = Math.floor(totalSamples / windowSamples);

  const rmsList: number[] = new Array(numWindows);
  for (let w = 0; w < numWindows; w++) {
    let sumSq = 0;
    const base = w * windowSamples * 2;
    for (let i = 0; i < windowSamples; i++) {
      const s = pcm.readInt16LE(base + i * 2);
      sumSq += s * s;
    }
    rmsList[w] = Math.sqrt(sumSq / windowSamples);
  }

  // Silence threshold (~ -38 dBFS for 16-bit PCM)
  const SILENCE_RMS = 380;

  let firstSpeechW = 0;
  while (firstSpeechW < numWindows && rmsList[firstSpeechW] < SILENCE_RMS) {
    firstSpeechW++;
  }
  let lastSpeechW = numWindows - 1;
  while (lastSpeechW > firstSpeechW && rmsList[lastSpeechW] < SILENCE_RMS) {
    lastSpeechW--;
  }

  const speechStartSec = Math.max(0, firstSpeechW * windowSec - 0.06);
  const speechEndSec = Math.min(totalSamples / sampleRate, (lastSpeechW + 1) * windowSec + 0.08);

  const gaps: SilenceGap[] = [];
  let inGap = false;
  let gapStartW = 0;

  for (let w = firstSpeechW; w <= lastSpeechW; w++) {
    const isSilent = rmsList[w] < SILENCE_RMS;
    if (isSilent && !inGap) {
      inGap = true;
      gapStartW = w;
    } else if (!isSilent && inGap) {
      inGap = false;
      const durSec = (w - gapStartW) * windowSec;
      if (durSec >= 0.35) {
        const startSec = gapStartW * windowSec;
        const endSec = w * windowSec;
        gaps.push({
          startSec,
          endSec,
          midSec: (startSec + endSec) / 2,
          durSec,
        });
      }
    }
  }

  return { speechStartSec, speechEndSec, gaps };
}

/**
 * Picks the best K=N-1 silence gaps out of M>=K candidates using DP:
 * balances longest pause duration with closeness to expected character-length proportions.
 */
function pickOptimalBoundaries(
  gaps: SilenceGap[],
  speechStartSec: number,
  speechEndSec: number,
  texts: string[]
): SilenceGap[] | null {
  const n = texts.length;
  const k = n - 1;
  if (gaps.length < k) return null;
  if (gaps.length === k) return gaps;

  // Expected cumulative split times based on character count
  const weights = texts.map((t) => Math.max(8, t.replace(/\s+/g, " ").trim().length));
  const totalWeight = weights.reduce((a, b) => a + b, 0);
  const totalSpan = Math.max(1, speechEndSec - speechStartSec);

  const expectedTimes: number[] = [];
  let acc = 0;
  for (let i = 0; i < k; i++) {
    acc += weights[i];
    expectedTimes.push(speechStartSec + (acc / totalWeight) * totalSpan);
  }

  const m = gaps.length;
  const INF = 1e9;
  // dp[i][j] = min cost choosing i+1 gaps where the (i+1)-th gap is gaps[j]
  const dp: number[][] = Array.from({ length: k }, () => new Array(m).fill(INF));
  const prev: number[][] = Array.from({ length: k }, () => new Array(m).fill(-1));

  const maxDur = Math.max(...gaps.map((g) => g.durSec), 0.5);
  const gapCost = (i: number, j: number) => {
    const timeDiff = Math.abs(gaps[j].midSec - expectedTimes[i]) / totalSpan;
    // Reward longer deliberate pauses heavily
    const durBonus = (gaps[j].durSec / maxDur) * 0.32;
    return timeDiff * 1.4 - durBonus;
  };

  for (let j = 0; j < m; j++) {
    dp[0][j] = gapCost(0, j);
  }

  for (let i = 1; i < k; i++) {
    for (let j = i; j < m; j++) {
      let bestVal = INF;
      let bestP = -1;
      for (let p = i - 1; p < j; p++) {
        // Ensure at least 0.65s between boundaries
        if (gaps[j].midSec - gaps[p].midSec < 0.65) continue;
        const val = dp[i - 1][p] + gapCost(i, j);
        if (val < bestVal) {
          bestVal = val;
          bestP = p;
        }
      }
      dp[i][j] = bestVal;
      prev[i][j] = bestP;
    }
  }

  let lastIdx = -1;
  let bestTotal = INF;
  for (let j = k - 1; j < m; j++) {
    if (dp[k - 1][j] < bestTotal) {
      bestTotal = dp[k - 1][j];
      lastIdx = j;
    }
  }

  if (lastIdx === -1 || bestTotal >= INF / 2) return null;

  const chosen: SilenceGap[] = new Array(k);
  let cur = lastIdx;
  for (let i = k - 1; i >= 0; i--) {
    chosen[i] = gaps[cur];
    cur = prev[i][cur];
  }
  return chosen;
}

/**
 * Single-call TTS synthesis (used for 1-segment calls and automatic fallback).
 */
export async function synthesizeSingleTtsToMp3(
  ai: GoogleGenAI,
  ttsModel: string,
  voiceName: string,
  text: string,
  mp3OutputPath: string,
  toneHint = "samimi, doğal günlük İstanbul Türkçesiyle, akıcı bir tempoda"
): Promise<number> {
  const audioPart = await withGeminiRetry(
    `tts-${voiceName}`,
    async (activeModel) => {
      const response = await ai.models.generateContent({
        model: activeModel,
        contents: [
          {
            role: "user",
            parts: [
              {
                text: `Aşağıdaki repliği ${toneHint} seslendir. Sadece metni oku, ek açıklama yapma:\n\n${text}`,
              },
            ],
          },
        ],
        config: {
          responseModalities: ["AUDIO"],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName },
            },
          },
        },
      });
      const parts = response.candidates?.[0]?.content?.parts ?? [];
      const found = parts.find((p) => p.inlineData?.data);
      if (!found?.inlineData?.data) {
        throw new Error(
          `Gemini TTS yanıtında ses verisi bulunamadı (model: ${activeModel}, ses: ${voiceName}).`
        );
      }
      return {
        data: found.inlineData.data,
        mimeType: found.inlineData.mimeType || "audio/L16;codec=pcm;rate=24000",
      };
    },
    buildModelChain(ttsModel, DEFAULT_TTS_MODELS),
    3
  );

  const audioBuffer = Buffer.from(audioPart.data, "base64");
  const baseNoExt = mp3OutputPath.replace(/\.mp3$/i, "");
  const pcm = ensurePcm24kMono(audioBuffer, audioPart.mimeType, baseNoExt);
  return encodePcmSliceToMp3(pcm, mp3OutputPath);
}

/**
 * Synthesizes N segments for the same voice in 1 SINGLE Gemini TTS API call (4x-7x quota savings!),
 * then splits the 24kHz PCM precisely at the silent pauses into N individual MP3s.
 * Automatically falls back to individual calls if pause detection doesn't cleanly validate all N slices.
 */
export async function synthesizeBatchedTtsToMp3s(
  ai: GoogleGenAI,
  ttsModel: string,
  voiceName: string,
  segments: BatchedTtsSegment[],
  toneHint = "samimi, doğal günlük İstanbul Türkçesiyle, akıcı bir tempoda"
): Promise<Map<string, number>> {
  const durations = new Map<string, number>();
  if (segments.length === 0) return durations;

  if (segments.length === 1) {
    const seg = segments[0];
    const dur = await synthesizeSingleTtsToMp3(
      ai,
      ttsModel,
      voiceName,
      seg.text,
      seg.outputMp3Path,
      toneHint
    );
    durations.set(seg.id, dur);
    return durations;
  }

  console.log(
    `[batched-tts] ${segments.length} replik TEK TTS isteğinde birleştiriliyor (${voiceName})...`
  );

  const joinedBody = segments.map((s) => s.text.trim()).join("\n\n...\n\n");
  const prompt = [
    `Aşağıda aralarında "..." ile ayrılmış ${segments.length} ayrı Türkçe cümle var.`,
    `Her cümleyi ${toneHint} sırayla seslendir.`,
    `ÇOK ÖNEMLİ KURALLAR:`,
    `- Sadece cümlelerin kendisini oku; kesinlikle numara, "bir", "iki", "nokta" veya açıklama ekleme.`,
    `- Her cümle bittiğinde bir sonrakine geçmeden önce NET 1.5 SANİYE tam sessizlik bırak.`,
    ``,
    joinedBody,
  ].join("\n");

  try {
    const audioPart = await withGeminiRetry(
      `batched-tts-${voiceName}`,
      async (activeModel) => {
        const response = await ai.models.generateContent({
          model: activeModel,
          contents: [{ role: "user", parts: [{ text: prompt }] }],
          config: {
            responseModalities: ["AUDIO"],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName },
              },
            },
          },
        });
        const parts = response.candidates?.[0]?.content?.parts ?? [];
        const found = parts.find((p) => p.inlineData?.data);
        if (!found?.inlineData?.data) {
          throw new Error(`Gemini batched TTS yanıtında ses verisi yok (${activeModel}).`);
        }
        return {
          data: found.inlineData.data,
          mimeType: found.inlineData.mimeType || "audio/L16;codec=pcm;rate=24000",
        };
      },
      buildModelChain(ttsModel, DEFAULT_TTS_MODELS),
      3
    );

    const rawBuf = Buffer.from(audioPart.data, "base64");
    const tempPrefix = segments[0].outputMp3Path.replace(/\.mp3$/i, "-batch");
    const pcm = ensurePcm24kMono(rawBuf, audioPart.mimeType, tempPrefix);

    const { speechStartSec, speechEndSec, gaps } = detectSilencesAndBounds(pcm);
    const chosen = pickOptimalBoundaries(
      gaps,
      speechStartSec,
      speechEndSec,
      segments.map((s) => s.text)
    );

    if (chosen && chosen.length === segments.length - 1) {
      const sampleRate = 24000;
      const bytesPerSec = sampleRate * 2;
      const sliceBounds: Array<{ startSec: number; endSec: number }> = [];

      for (let i = 0; i < segments.length; i++) {
        const startSec = i === 0 ? speechStartSec : Math.max(0, chosen[i - 1].endSec - 0.06);
        const endSec =
          i === segments.length - 1
            ? speechEndSec
            : Math.min(pcm.length / bytesPerSec, chosen[i].startSec + 0.08);
        sliceBounds.push({ startSec, endSec });
      }

      const allSane = sliceBounds.every((b) => b.endSec - b.startSec >= 0.65 && b.endSec - b.startSec <= 18);
      if (allSane) {
        for (let i = 0; i < segments.length; i++) {
          const b = sliceBounds[i];
          const byteStart = Math.max(0, Math.floor(b.startSec * sampleRate) * 2);
          const byteEnd = Math.min(pcm.length, Math.floor(b.endSec * sampleRate) * 2);
          const slice = pcm.subarray(byteStart, byteEnd);
          const dur = encodePcmSliceToMp3(slice, segments[i].outputMp3Path);
          durations.set(segments[i].id, dur);
        }
        console.log(
          `[batched-tts] BAŞARILI! ${segments.length} replik 1 tek API isteğiyle kusursuz bölündü (${gaps.length} duraklama tespit edildi, ${segments.length - 1} kesim noktası seçildi).`
        );
        return durations;
      }
    }

    console.warn(
      `[batched-tts] Duraklama sayısı uyuşmadı (bulunan=${gaps.length}, gereken=${segments.length - 1}); tekli güvenli yedeğe geçiliyor...`
    );
  } catch (err) {
    console.warn(
      `[batched-tts] Toplu çağrı uyarısı (${String(err).slice(0, 120)}); tekli güvenli yedeğe geçiliyor...`
    );
  }

  // Safe automatic fallback: synthesize each segment individually
  for (const seg of segments) {
    const dur = await synthesizeSingleTtsToMp3(
      ai,
      ttsModel,
      voiceName,
      seg.text,
      seg.outputMp3Path,
      toneHint
    );
    durations.set(seg.id, dur);
  }
  return durations;
}
