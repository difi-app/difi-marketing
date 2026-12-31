import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import {
  APP_RECORDINGS_DIR,
  ensureDir,
  LATEST_OUTPUT_DIR,
  PUBLIC_RUNTIME_DIR,
} from "./lib/env.js";
import type {
  GeneratedCartoonScript,
  GeneratedVideoScript,
  PipelineMode,
} from "./generate-script.js";
import type { TimedCaption } from "./generate-tts.js";
import type { CartoonDialogueLine } from "../src/remotion/types.js";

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

function findAppRecording(preferredName?: string): string | null {
  if (!fs.existsSync(APP_RECORDINGS_DIR)) return null;
  if (preferredName) {
    const candidate = path.isAbsolute(preferredName)
      ? preferredName
      : path.join(APP_RECORDINGS_DIR, preferredName);
    if (fs.existsSync(candidate)) return candidate;
  }

  const files = fs
    .readdirSync(APP_RECORDINGS_DIR)
    .filter((f) => /\.(mp4|mov|webm)$/i.test(f))
    .sort();

  return files.length > 0 ? path.join(APP_RECORDINGS_DIR, files[0]) : null;
}

function stageAppRecording(recordingName?: string): string | null {
  const recordingPath = findAppRecording(recordingName);
  if (!recordingPath) {
    console.log(
      "[render-video] assets/app-recordings/ içinde kayıt bulunamadı; yerleşik Di-Fi İki Kişilik Mod önizlemesi kullanılacak."
    );
    return null;
  }

  const publicRecording = path.join(PUBLIC_RUNTIME_DIR, "app-recording.mp4");
  console.log(`[render-video] Ekran kaydı normalize ediliyor: ${path.basename(recordingPath)}`);
  execFileSync(
    "ffmpeg",
    [
      "-y",
      "-i",
      recordingPath,
      "-vf",
      "scale=1080:1920:force_original_aspect_ratio=decrease,pad=1080:1920:(ow-iw)/2:(oh-ih)/2:color=#060812,fps=30",
      "-c:v",
      "libx264",
      "-pix_fmt",
      "yuv420p",
      "-preset",
      "fast",
      "-crf",
      "20",
      "-an",
      publicRecording,
    ],
    { stdio: "inherit" }
  );
  return "runtime/app-recording.mp4";
}

export interface RenderVideoOptions {
  mode?: PipelineMode;
  recordingName?: string;
  outputFile?: string;
}

export function renderVideo(options: RenderVideoOptions = {}): string {
  const mode: PipelineMode = options.mode ?? "cartoon";
  ensureDir(LATEST_OUTPUT_DIR);
  ensureDir(PUBLIC_RUNTIME_DIR);

  const cartoonScriptPath = path.join(LATEST_OUTPUT_DIR, "cartoon-script.json");
  const preloadedCartoonScript: Partial<GeneratedCartoonScript> =
    mode === "cartoon" && fs.existsSync(cartoonScriptPath)
      ? JSON.parse(fs.readFileSync(cartoonScriptPath, "utf-8"))
      : {};

  const selectedRecording =
    options.recordingName || preloadedCartoonScript.recordingRelativePath;
  const appRecordingSrc = stageAppRecording(selectedRecording);
  const outputFile = options.outputFile || path.join(LATEST_OUTPUT_DIR, "final-9x16.mp4");
  const isWin = process.platform === "win32";
  const npxCmd = isWin ? "npx.cmd" : "npx";

  if (mode === "cartoon") {
    const script = preloadedCartoonScript;
    const timelinePath = path.join(LATEST_OUTPUT_DIR, "cartoon-timeline.json");

    let lines: CartoonDialogueLine[] = [];
    if (fs.existsSync(timelinePath)) {
      const timeline = JSON.parse(fs.readFileSync(timelinePath, "utf-8")) as {
        lines?: CartoonDialogueLine[];
      };
      lines = timeline.lines ?? [];
    } else if (script.lines?.length) {
      // Fallback timing estimation if --skip-tts was used
      lines = script.lines.map((l) => {
        const wordCount = Math.max(4, l.text.trim().split(/\s+/).length);
        return {
          ...l,
          durationSec: Number(Math.max(2.6, wordCount * 0.34).toFixed(2)),
          audioSrc: null,
        };
      });
    }

    const renderProps = {
      hookTitle: script.hookTitle || 'CUMA AKŞAMI "NE İZLESEK?" KRİZİ',
      character1Name: script.character1Name || "Kerem",
      character2Name: script.character2Name || "Selin",
      ...(script.character1Style ? { character1Style: script.character1Style } : {}),
      ...(script.character2Style ? { character2Style: script.character2Style } : {}),
      ...(script.backgroundScene ? { backgroundScene: script.backgroundScene } : {}),
      ctaLabel: script.ctaLabel || "DI-FI — APP STORE & GOOGLE PLAY'DE",
      appRecordingSrc,
      ...(lines.length > 0 ? { lines } : {}),
    };

    const propsPath = path.join(LATEST_OUTPUT_DIR, "cartoon-render-props.json");
    fs.writeFileSync(propsPath, JSON.stringify(renderProps, null, 2), "utf-8");

    console.log(`[render-video] Remotion DiFiCartoonReel render başlıyor -> ${outputFile}`);
    execFileSync(
      npxCmd,
      [
        "remotion",
        "render",
        "src/remotion/index.ts",
        "DiFiCartoonReel",
        outputFile,
        `--props=${propsPath}`,
      ],
      { stdio: "inherit", shell: isWin }
    );

    const metadataPath = path.join(LATEST_OUTPUT_DIR, "publish-metadata.json");
    fs.writeFileSync(
      metadataPath,
      JSON.stringify(
        {
          mode: "cartoon",
          featureId: script.featureId || "duo",
          featureNameTr: script.featureNameTr || "İki Kişilik Mod",
          character1Name: renderProps.character1Name,
          character2Name: renderProps.character2Name,
          backgroundScene: script.backgroundScene || "living_room",
          createdAt: new Date().toISOString(),
          hookTitle: renderProps.hookTitle,
          socialCaptionTr: script.socialCaptionTr || "",
          hashtags: script.hashtags || [],
          finalVideoPath: outputFile,
        },
        null,
        2
      ),
      "utf-8"
    );

    console.log(`[render-video] Cartoon render tamamlandı: ${outputFile}`);
    return outputFile;
  }

  // --- VEO MODE (optional) ---
  const scriptPath = path.join(LATEST_OUTPUT_DIR, "script.json");
  const script: Partial<GeneratedVideoScript> = fs.existsSync(scriptPath)
    ? JSON.parse(fs.readFileSync(scriptPath, "utf-8"))
    : {};

  const captionsPath = path.join(LATEST_OUTPUT_DIR, "captions.json");
  let captions: TimedCaption[] = [];
  let audioDurationSec = script.demoDurationSec || 10;

  if (fs.existsSync(captionsPath)) {
    const data = JSON.parse(fs.readFileSync(captionsPath, "utf-8")) as {
      durationSec?: number;
      captions?: TimedCaption[];
    };
    captions = data.captions ?? [];
    if (data.durationSec) {
      audioDurationSec = Math.min(12, Math.max(8, Math.ceil(data.durationSec)));
    }
  }

  const latestHook = path.join(LATEST_OUTPUT_DIR, "hook.mp4");
  const publicHook = path.join(PUBLIC_RUNTIME_DIR, "hook.mp4");
  let hookVideoSrc: string | null = null;
  if (fs.existsSync(latestHook)) {
    fs.copyFileSync(latestHook, publicHook);
    hookVideoSrc = "runtime/hook.mp4";
  } else if (fs.existsSync(publicHook)) {
    hookVideoSrc = "runtime/hook.mp4";
  }

  const latestVoiceover = path.join(LATEST_OUTPUT_DIR, "voiceover.mp3");
  const publicVoiceover = path.join(PUBLIC_RUNTIME_DIR, "voiceover.mp3");
  let voiceoverSrc: string | null = null;
  if (fs.existsSync(latestVoiceover)) {
    fs.copyFileSync(latestVoiceover, publicVoiceover);
    voiceoverSrc = "runtime/voiceover.mp3";
  } else if (fs.existsSync(publicVoiceover)) {
    voiceoverSrc = "runtime/voiceover.mp3";
  }

  const renderProps = {
    hookDurationSec: Math.min(8, Math.max(4, script.hookDurationSec || 5)),
    demoDurationSec: Math.min(12, Math.max(8, audioDurationSec)),
    ctaDurationSec: 3,
    hookOverlayText:
      script.hookOverlayText || "Yemek soğudu, siz hâlâ film mi arıyorsunuz?",
    hookVideoSrc,
    appRecordingSrc,
    voiceoverSrc,
    captions,
    ctaTitle: script.ctaTitle || "Akşamı kurtar, Di-Fi'ı indir",
    ctaSubtitle: script.ctaSubtitle || "İki Kişilik Mod ile 30 saniyede ortak film bul",
  };

  const propsPath = path.join(LATEST_OUTPUT_DIR, "render-props.json");
  fs.writeFileSync(propsPath, JSON.stringify(renderProps, null, 2), "utf-8");

  console.log(`[render-video] Remotion DiFiVerticalReel render başlıyor -> ${outputFile}`);
  execFileSync(
    npxCmd,
    [
      "remotion",
      "render",
      "src/remotion/index.ts",
      "DiFiVerticalReel",
      outputFile,
      `--props=${propsPath}`,
    ],
    { stdio: "inherit", shell: isWin }
  );

  console.log(`[render-video] Veo modu render tamamlandı: ${outputFile}`);
  return outputFile;
}

const isMain = process.argv[1]?.endsWith("render-video.ts");
if (isMain) {
  const mode = (getArgValue("--mode") === "veo" ? "veo" : "cartoon") as PipelineMode;
  const recordingName = getArgValue("--recording");
  const outputFile = getArgValue("--out");
  try {
    renderVideo({ mode, recordingName, outputFile });
  } catch (err) {
    console.error("[render-video] Hata:", err);
    process.exit(1);
  }
}
