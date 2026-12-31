import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { GoogleGenAI } from "@google/genai";
import {
  ensureDir,
  getOptionalEnv,
  LATEST_OUTPUT_DIR,
  PUBLIC_RUNTIME_DIR,
  requireGeminiApiKey,
} from "./lib/env.js";
import {
  buildModelChain,
  DEFAULT_TTS_MODELS,
  withGeminiRetry,
} from "./lib/gemini-retry.js";
import type {
  GeneratedCartoonScript,
  GeneratedVideoScript,
  PipelineMode,
} from "./generate-script.js";
import type { CartoonDialogueLine } from "../src/remotion/types.js";

export interface TimedCaption {
  text: string;
  highlightWord: string;
  startSec: number;
  endSec: number;
}

export interface GeneratedTtsResult {
  audioPath: string;
  durationSec: number;
  captions: TimedCaption[];
}

export interface GeneratedCartoonTtsResult {
  lines: CartoonDialogueLine[];
  totalDurationSec: number;
}

function getArgValue(flag: string): string | undefined {
  const eqPrefix = `${flag}=`;
  const eqMatch = process.argv.find((a) => a.startsWith(eqPrefix));
  if (eqMatch) return eqMatch.slice(eqPrefix.length);

  const idx = process.argv.indexOf(flag);
  if (idx !== -1 && process.argv[idx + 1]) {
    return process.argv[idx + 1];
  }
  return undefined;
}

function probeDurationSec(mediaPath: string): number {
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

async function synthesizeToMp3(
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
              prebuiltVoiceConfig: {
                voiceName,
              },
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

  const mimeType = audioPart.mimeType;
  const audioBuffer = Buffer.from(audioPart.data, "base64");
  const baseNoExt = mp3OutputPath.replace(/\.mp3$/i, "");

  if (mimeType.toLowerCase().includes("pcm") || mimeType.toLowerCase().includes("l16")) {
    const pcmPath = `${baseNoExt}-raw.pcm`;
    fs.writeFileSync(pcmPath, audioBuffer);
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
    fs.unlinkSync(pcmPath);
  } else {
    const rawExt = mimeType.includes("wav") ? "wav" : "bin";
    const rawPath = `${baseNoExt}-raw.${rawExt}`;
    fs.writeFileSync(rawPath, audioBuffer);
    execFileSync(
      "ffmpeg",
      ["-y", "-i", rawPath, "-ar", "44100", "-ac", "2", "-b:a", "192k", mp3OutputPath],
      { stdio: "ignore" }
    );
    fs.unlinkSync(rawPath);
  }

  return probeDurationSec(mp3OutputPath);
}

export async function generateCartoonTts(
  options: { resume?: boolean } = {}
): Promise<GeneratedCartoonTtsResult> {
  const apiKey = requireGeminiApiKey();
  const ttsModel = getOptionalEnv("GEMINI_TTS_MODEL", DEFAULT_TTS_MODELS[0])!;
  const mertVoice = getOptionalEnv("GEMINI_TTS_VOICE_CHAR1", "Puck")!;
  const eceVoice = getOptionalEnv("GEMINI_TTS_VOICE_CHAR2", "Kore")!;

  const scriptPath = path.join(LATEST_OUTPUT_DIR, "cartoon-script.json");
  if (!fs.existsSync(scriptPath)) {
    throw new Error(
      `Cartoon senaryosu bulunamadı: ${scriptPath}. Önce generate-script.ts çalıştırın.`
    );
  }

  const script = JSON.parse(fs.readFileSync(scriptPath, "utf-8")) as GeneratedCartoonScript;
  ensureDir(LATEST_OUTPUT_DIR);
  ensureDir(PUBLIC_RUNTIME_DIR);

  const ai = new GoogleGenAI({ apiKey });
  const timedLines: CartoonDialogueLine[] = [];
  let totalDurationSec = 0;

  for (const line of script.lines) {
    const isChar1 = line.speaker === "char1" || line.speaker === "mert";
    const voice = isChar1 ? mertVoice : eceVoice;
    const toneHint =
      line.expression === "angry"
        ? "hafif sitemli, enerjik ve doğal Türkçe diyalog tonuyla"
        : line.expression === "shocked"
        ? "şaşırmış, heyecanlı ve samimi Türkçe diyalog tonuyla"
        : line.expression === "happy" || line.expression === "smug"
        ? "keyifli, gülümseyen ve doğal Türkçe diyalog tonuyla"
        : "samimi, doğal günlük İstanbul Türkçesiyle";

    const fileName = `${line.id}.mp3`;
    const latestMp3 = path.join(LATEST_OUTPUT_DIR, fileName);
    const publicMp3 = path.join(PUBLIC_RUNTIME_DIR, fileName);

    let measuredSec: number;
    if (options.resume && fs.existsSync(latestMp3) && fs.statSync(latestMp3).size > 1000) {
      console.log(`[generate-tts] ${line.id} mevcut ses dosyası kullanılıyor (--resume).`);
      measuredSec = probeDurationSec(latestMp3);
    } else {
      console.log(
        `[generate-tts] ${line.id} (${line.speaker} / ${voice}) seslendiriliyor...`
      );
      measuredSec = await synthesizeToMp3(
        ai,
        ttsModel,
        voice,
        line.text,
        latestMp3,
        toneHint
      );
    }
    fs.copyFileSync(latestMp3, publicMp3);

    // Add 0.25s natural beat after each spoken line
    const paddedSec = Number((measuredSec + 0.25).toFixed(2));
    totalDurationSec += paddedSec;

    timedLines.push({
      ...line,
      durationSec: paddedSec,
      audioSrc: `runtime/${fileName}`,
    });
  }

  const timelinePath = path.join(LATEST_OUTPUT_DIR, "cartoon-timeline.json");
  fs.writeFileSync(
    timelinePath,
    JSON.stringify({ totalDurationSec: Number(totalDurationSec.toFixed(2)), lines: timedLines }, null, 2),
    "utf-8"
  );

  console.log(
    `[generate-tts] Çift sesli diyalog tamamlandı (${timedLines.length} replik, toplam ${totalDurationSec.toFixed(2)} sn): ${timelinePath}`
  );

  return {
    lines: timedLines,
    totalDurationSec: Number(totalDurationSec.toFixed(2)),
  };
}

function buildTimedCaptions(
  segments: Array<{ text: string; highlightWord: string }>,
  totalDurationSec: number
): TimedCaption[] {
  if (segments.length === 0) return [];
  const weights = segments.map((s) => Math.max(1, s.text.trim().split(/\s+/).length));
  const totalWeight = weights.reduce((acc, w) => acc + w, 0);

  let cursor = 0;
  return segments.map((seg, idx) => {
    const share = (weights[idx] / totalWeight) * totalDurationSec;
    const startSec = Number(cursor.toFixed(2));
    const endSec =
      idx === segments.length - 1
        ? Number(totalDurationSec.toFixed(2))
        : Number((cursor + share).toFixed(2));
    cursor += share;
    return { text: seg.text, highlightWord: seg.highlightWord, startSec, endSec };
  });
}

export async function generateTts(customText?: string): Promise<GeneratedTtsResult> {
  const apiKey = requireGeminiApiKey();
  const ttsModel = getOptionalEnv("GEMINI_TTS_MODEL", DEFAULT_TTS_MODELS[0])!;
  const voiceName = getOptionalEnv("GEMINI_TTS_VOICE", "Kore")!;

  const scriptPath = path.join(LATEST_OUTPUT_DIR, "script.json");
  let script: GeneratedVideoScript | null = null;
  if (fs.existsSync(scriptPath)) {
    script = JSON.parse(fs.readFileSync(scriptPath, "utf-8")) as GeneratedVideoScript;
  }

  const text =
    customText ||
    script?.voiceoverTextTr ||
    "Di-Fi'da İki Kişilik Modu açıyorsun. İkiniz de kendi telefonunuzdan beğendiklerinizi kaydırıyorsunuz. Aynı filmde buluştuğunuz an ekrana düşüyor.";

  ensureDir(LATEST_OUTPUT_DIR);
  ensureDir(PUBLIC_RUNTIME_DIR);

  const ai = new GoogleGenAI({ apiKey });
  const mp3Path = path.join(LATEST_OUTPUT_DIR, "voiceover.mp3");
  const publicMp3Path = path.join(PUBLIC_RUNTIME_DIR, "voiceover.mp3");

  console.log(`[generate-tts] Veo modu seslendirme üretiliyor (${ttsModel}, ses: ${voiceName})...`);
  const durationSec = await synthesizeToMp3(ai, ttsModel, voiceName, text, mp3Path);
  fs.copyFileSync(mp3Path, publicMp3Path);

  const rawSegments =
    script?.captionSegments && script.captionSegments.length > 0
      ? script.captionSegments
      : text
          .split(/(?<=[.!?])\s+/)
          .filter(Boolean)
          .map((sentence) => ({
            text: sentence,
            highlightWord: sentence.split(/\s+/)[0] || "",
          }));

  const captions = buildTimedCaptions(rawSegments, durationSec);
  const captionsPath = path.join(LATEST_OUTPUT_DIR, "captions.json");
  fs.writeFileSync(captionsPath, JSON.stringify({ durationSec, captions }, null, 2), "utf-8");

  console.log(`[generate-tts] Seslendirme (${durationSec.toFixed(2)} sn) hazır: ${mp3Path}`);
  return { audioPath: mp3Path, durationSec, captions };
}

const isMain = process.argv[1]?.endsWith("generate-tts.ts");
if (isMain) {
  const mode = (getArgValue("--mode") === "veo" ? "veo" : "cartoon") as PipelineMode;
  const resume = process.argv.includes("--resume");
  const run =
    mode === "veo" ? generateTts(getArgValue("--text")) : generateCartoonTts({ resume });
  run.catch((err) => {
    console.error("[generate-tts] Hata:", err);
    process.exit(1);
  });
}
