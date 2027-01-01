import fs from "node:fs";
import path from "node:path";
import { ensureDir, getOptionalEnv, LATEST_OUTPUT_DIR, ROOT_DIR } from "./lib/env.js";
import { computeSmartScheduleSlot } from "./lib/feature-rotation.js";
import { readStudioState, writeStudioState } from "./lib/studio-state.js";
import { sendTelegramVideo } from "./lib/telegram.js";

async function main() {
  const metaPath = path.join(LATEST_OUTPUT_DIR, "publish-metadata.json");
  const videoPath = path.join(LATEST_OUTPUT_DIR, "final-9x16.mp4");

  if (!fs.existsSync(metaPath) || !fs.existsSync(videoPath)) {
    throw new Error("Finalize edilecek video veya publish-metadata.json bulunamadı.");
  }

  const meta = JSON.parse(fs.readFileSync(metaPath, "utf-8")) as {
    mode?: "cartoon" | "list";
    featureId?: string;
    featureNameTr?: string;
    character1Name?: string;
    character2Name?: string;
    backgroundScene?: string;
    hookTitle?: string;
    socialCaptionTr?: string;
    firstCommentTr?: string;
    hashtags?: string[];
  };

  // Stage rendered MP4 both as latest-video.mp4 and versioned archive copy (keep max 6 archived MP4s)
  const studioMediaDir = path.join(ROOT_DIR, "studio", "media");
  ensureDir(studioMediaDir);
  const versionStamp = Date.now();
  const stagedVideoPath = path.join(studioMediaDir, "latest-video.mp4");
  const archiveFileName = `vid-${versionStamp}.mp4`;
  const archiveVideoPath = path.join(studioMediaDir, archiveFileName);
  fs.copyFileSync(videoPath, stagedVideoPath);
  fs.copyFileSync(videoPath, archiveVideoPath);

  // Prune older archived MP4s beyond the latest 6 to keep repo lightweight
  const archivedMp4s = fs
    .readdirSync(studioMediaDir)
    .filter((f) => /^vid-.*\.mp4$/i.test(f))
    .sort()
    .reverse();
  for (const oldFile of archivedMp4s.slice(6)) {
    try {
      fs.unlinkSync(path.join(studioMediaDir, oldFile));
    } catch {
      // ignore
    }
  }

  const studioBaseUrl = getOptionalEnv("STUDIO_PUBLIC_URL", "")!.replace(/\/$/, "");
  const publicVideoUrl = studioBaseUrl
    ? `${studioBaseUrl}/media/${archiveFileName}`
    : "";

  const slotMode = meta.mode === "list" || meta.featureId === "list" ? "list" : "cartoon";
  const primeSlot = await computeSmartScheduleSlot(slotMode);
  const hashtags = (meta.hashtags ?? ["#DiFi", "#FilmÖnerisi", "#Neİzlesek"]).map((h) =>
    h.startsWith("#") ? h : `#${h}`
  );

  const state = readStudioState();
  // Move previous pending video into videoArchive so old videos don't get lost or stuck
  if (state.pendingVideo) {
    const exists = state.videoArchive.some((v) => v.id === state.pendingVideo!.id);
    if (!exists) {
      state.videoArchive.unshift(state.pendingVideo);
    }
    state.videoArchive = state.videoArchive.slice(0, 12);
  }

  state.pendingVideo = {
    id: `vid-${versionStamp}`,
    createdAt: new Date().toISOString(),
    featureId: meta.featureId || "duo",
    featureNameTr: meta.featureNameTr || "İki Kişilik Mod",
    characters: `${meta.character1Name || "Karakter 1"} & ${meta.character2Name || "Karakter 2"}`,
    backgroundScene: meta.backgroundScene || "living_room",
    hookTitle: meta.hookTitle || "Di-Fi 9:16 Video",
    socialCaptionTr: meta.socialCaptionTr || "",
    firstCommentTr: meta.firstCommentTr || undefined,
    hashtags,
    recommendedScheduleUtc: primeSlot.isoUtc,
    recommendedScheduleTr: primeSlot.labelTr,
    recommendedReasonTr: primeSlot.reasonTr,
    videoUrl: publicVideoUrl,
    mediaRelPath: `./media/${archiveFileName}`,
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
    topic: "video",
    buttons: studioBaseUrl
      ? [{ text: "📱 Panelde Aç & Onayla", url: studioBaseUrl }]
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
