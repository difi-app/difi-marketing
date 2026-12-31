import fs from "node:fs";
import path from "node:path";
import { ensureDir, getOptionalEnv, LATEST_OUTPUT_DIR, ROOT_DIR } from "./lib/env.js";
import { computeTurkeyPrimeTimeSlot } from "./lib/feature-rotation.js";
import { readStudioState, writeStudioState } from "./lib/studio-state.js";
import { sendTelegramVideo } from "./lib/telegram.js";

async function main() {
  const metaPath = path.join(LATEST_OUTPUT_DIR, "publish-metadata.json");
  const videoPath = path.join(LATEST_OUTPUT_DIR, "final-9x16.mp4");

  if (!fs.existsSync(metaPath) || !fs.existsSync(videoPath)) {
    throw new Error("Finalize edilecek video veya publish-metadata.json bulunamadı.");
  }

  const meta = JSON.parse(fs.readFileSync(metaPath, "utf-8")) as {
    featureId?: string;
    featureNameTr?: string;
    character1Name?: string;
    character2Name?: string;
    backgroundScene?: string;
    hookTitle?: string;
    socialCaptionTr?: string;
    hashtags?: string[];
  };

  // Stage rendered MP4 into studio/media/latest-video.mp4 for GitHub Pages preview + Buffer fetch
  const studioMediaDir = path.join(ROOT_DIR, "studio", "media");
  ensureDir(studioMediaDir);
  const stagedVideoPath = path.join(studioMediaDir, "latest-video.mp4");
  fs.copyFileSync(videoPath, stagedVideoPath);

  const studioBaseUrl = getOptionalEnv("STUDIO_PUBLIC_URL", "")!.replace(/\/$/, "");
  const versionStamp = Date.now();
  const publicVideoUrl = studioBaseUrl
    ? `${studioBaseUrl}/media/latest-video.mp4?v=${versionStamp}`
    : "";

  const primeSlot = computeTurkeyPrimeTimeSlot();
  const hashtags = (meta.hashtags ?? ["#DiFi", "#FilmÖnerisi", "#Neİzlesek"]).map((h) =>
    h.startsWith("#") ? h : `#${h}`
  );

  const state = readStudioState();
  state.pendingVideo = {
    id: `vid-${versionStamp}`,
    createdAt: new Date().toISOString(),
    featureId: meta.featureId || "duo",
    featureNameTr: meta.featureNameTr || "İki Kişilik Mod",
    characters: `${meta.character1Name || "Karakter 1"} & ${meta.character2Name || "Karakter 2"}`,
    backgroundScene: meta.backgroundScene || "living_room",
    hookTitle: meta.hookTitle || "Di-Fi 9:16 Video",
    socialCaptionTr: meta.socialCaptionTr || "",
    hashtags,
    recommendedScheduleUtc: primeSlot.isoUtc,
    recommendedScheduleTr: primeSlot.labelTr,
    recommendedReasonTr: primeSlot.reasonTr,
    videoUrl: publicVideoUrl,
    status: "pending_approval",
  };
  writeStudioState(state);

  const caption =
    `🎬 Yeni Di-Fi 9:16 Video Hazır!\n\n` +
    `✨ Özellik: ${state.pendingVideo.featureNameTr}\n` +
    `👥 İkili: ${state.pendingVideo.characters}\n` +
    `📅 Önerilen Yayın (TR): ${primeSlot.labelTr}\n\n` +
    `📝 ${state.pendingVideo.socialCaptionTr}\n` +
    `${hashtags.join(" ")}`;

  await sendTelegramVideo(stagedVideoPath, caption, {
    buttons: studioBaseUrl
      ? [{ text: "✅ Onayla & 3 Platformda Planla (Studio)", url: studioBaseUrl }]
      : undefined,
  });

  console.log(
    `[finalize-daily-video] Video stüdyoya kaydedildi ve Telegram'a gönderildi: ${stagedVideoPath}`
  );
}

main().catch((err) => {
  console.error("[finalize-daily-video] Hata:", err);
  process.exit(1);
});
