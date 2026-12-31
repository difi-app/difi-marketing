import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { GoogleGenAI } from "@google/genai";
import {
  ensureDir,
  getOptionalEnv,
  LATEST_OUTPUT_DIR,
  PUBLIC_RUNTIME_DIR,
  requireEnv,
} from "./lib/env.js";
import type { GeneratedVideoScript } from "./generate-script.js";

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getArgValue(flag: string): string | undefined {
  const idx = process.argv.indexOf(flag);
  if (idx !== -1 && process.argv[idx + 1]) {
    return process.argv[idx + 1];
  }
  return undefined;
}

export async function generateVeoHook(customPrompt?: string): Promise<string> {
  const apiKey = requireEnv("GEMINI_API_KEY");
  const veoModel = getOptionalEnv("VEO_MODEL", "veo-3.0-generate-preview")!;

  let prompt = customPrompt;
  let durationSeconds = 6;

  const scriptPath = path.join(LATEST_OUTPUT_DIR, "script.json");
  if (!prompt && fs.existsSync(scriptPath)) {
    const script = JSON.parse(fs.readFileSync(scriptPath, "utf-8")) as GeneratedVideoScript;
    prompt = script.veoPromptEn;
    durationSeconds = Math.min(8, Math.max(4, script.hookDurationSec || 6));
  }

  if (!prompt) {
    prompt =
      "Vertical 9:16 realistic handheld smartphone footage of a young Turkish couple on a cozy living room couch at night, takeout food boxes cooling on the coffee table, both looking mildly frustrated while scrolling endless movie thumbnails on a glowing TV screen, warm ambient lamp lighting, natural cinematic realism, no text on screen.";
  }

  const ai = new GoogleGenAI({ apiKey });
  console.log(`[generate-veo-hook] Veo isteği gönderiliyor (${veoModel})...`);

  let operation = await ai.models.generateVideos({
    model: veoModel,
    prompt,
    config: {
      aspectRatio: "9:16",
      numberOfVideos: 1,
      durationSeconds,
    },
  });

  let attempts = 0;
  while (!operation.done) {
    attempts += 1;
    console.log(`[generate-veo-hook] Video üretiliyor... (kontrol #${attempts})`);
    await sleep(10_000);
    operation = await ai.operations.getVideosOperation({ operation });
    if (attempts > 60) {
      throw new Error("Veo video üretimi zaman aşımına uğradı (10 dk).");
    }
  }

  const generatedVideo = operation.response?.generatedVideos?.[0]?.video;
  if (!generatedVideo) {
    throw new Error("Veo yanıtında video bulunamadı.");
  }

  ensureDir(LATEST_OUTPUT_DIR);
  ensureDir(PUBLIC_RUNTIME_DIR);

  const rawPath = path.join(LATEST_OUTPUT_DIR, "hook-raw.mp4");
  const normalizedPath = path.join(LATEST_OUTPUT_DIR, "hook.mp4");
  const publicHookPath = path.join(PUBLIC_RUNTIME_DIR, "hook.mp4");

  await ai.files.download({
    file: generatedVideo,
    downloadPath: rawPath,
  });

  // Normalize with FFmpeg to 1080x1920 30fps H.264 for deterministic Remotion rendering
  execFileSync(
    "ffmpeg",
    [
      "-y",
      "-i",
      rawPath,
      "-vf",
      "scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,fps=30",
      "-c:v",
      "libx264",
      "-pix_fmt",
      "yuv420p",
      "-preset",
      "fast",
      "-crf",
      "20",
      "-an",
      normalizedPath,
    ],
    { stdio: "inherit" }
  );

  fs.copyFileSync(normalizedPath, publicHookPath);
  console.log(`[generate-veo-hook] Kanca videosu hazır: ${normalizedPath}`);
  return normalizedPath;
}

const isMain = process.argv[1]?.endsWith("generate-veo-hook.ts");
if (isMain) {
  const promptArg = getArgValue("--prompt");
  generateVeoHook(promptArg).catch((err) => {
    console.error("[generate-veo-hook] Hata:", err);
    process.exit(1);
  });
}
