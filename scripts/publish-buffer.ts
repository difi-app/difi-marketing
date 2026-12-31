import { getOptionalEnv, warnOptionalSkipped } from "./lib/env.js";
import { computeTurkeyPrimeTimeSlot } from "./lib/feature-rotation.js";
import { readStudioState, writeStudioState } from "./lib/studio-state.js";
import { sendTelegramMessage } from "./lib/telegram.js";

function getArgValue(flag: string): string | undefined {
  const eqPrefix = `${flag}=`;
  const eqMatch = process.argv.find((a) => a.startsWith(eqPrefix));
  if (eqMatch) return eqMatch.slice(eqPrefix.length);
  const idx = process.argv.indexOf(flag);
  if (idx !== -1 && process.argv[idx + 1]) return process.argv[idx + 1];
  return undefined;
}

interface BufferScheduleResult {
  service: string;
  status: "scheduled" | "notify_scheduled" | "skipped" | "error";
  postId?: string;
  message?: string;
}

async function createBufferVideoPost(
  apiKey: string,
  channelId: string,
  service: "tiktok" | "instagram" | "youtube",
  text: string,
  videoUrl: string,
  dueAtIsoUtc: string
): Promise<BufferScheduleResult> {
  // YouTube on Buffer Free plan requires notification scheduling; TikTok & IG support automatic
  const schedulingType = service === "youtube" ? "notification" : "automatic";

  const mutation = `
    mutation CreateDiFiVideoPost($input: CreatePostInput!) {
      createPost(input: $input) {
        ... on PostActionSuccess {
          post {
            id
            dueAt
            status
          }
        }
        ... on MutationError {
          message
        }
      }
    }
  `;

  const variables = {
    input: {
      text,
      channelId,
      schedulingType,
      mode: "customScheduled",
      dueAt: dueAtIsoUtc,
      assets: {
        videos: [{ url: videoUrl }],
      },
    },
  };

  try {
    const res = await fetch("https://api.buffer.com/graphql", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ query: mutation, variables }),
    });

    const json = (await res.json()) as {
      data?: {
        createPost?: {
          post?: { id?: string; dueAt?: string; status?: string };
          message?: string;
        };
      };
      errors?: Array<{ message: string }>;
    };

    if (json.errors?.length) {
      return {
        service,
        status: "error",
        message: json.errors.map((e) => e.message).join("; "),
      };
    }

    const result = json.data?.createPost;
    if (result?.post?.id) {
      return {
        service,
        status: schedulingType === "notification" ? "notify_scheduled" : "scheduled",
        postId: result.post.id,
      };
    }

    return {
      service,
      status: "error",
      message: result?.message || "Bilinmeyen Buffer yanıtı",
    };
  } catch (err) {
    return {
      service,
      status: "error",
      message: String(err),
    };
  }
}

async function main() {
  const apiKey = getOptionalEnv("BUFFER_API_KEY");
  if (!apiKey) {
    warnOptionalSkipped("BUFFER_API_KEY", "Buffer 3 platform zamanlama");
    return;
  }

  const state = readStudioState();
  const pending = state.pendingVideo;

  const videoUrl = getArgValue("--video-url") || pending?.videoUrl;
  if (!videoUrl) {
    throw new Error(
      "Paylaşılacak public video URL'si bulunamadı. Önce günlük video üretimi çalışmalı veya --video-url verilmelidir."
    );
  }

  const customCaption = getArgValue("--caption");
  const baseCaption = customCaption || pending?.socialCaptionTr || "Di-Fi ile bu akşam ne izleyeceğini saniyeler içinde bul!";
  const hashtags = (pending?.hashtags ?? ["#DiFi", "#FilmÖnerisi", "#Neİzlesek"])
    .map((h) => (h.startsWith("#") ? h : `#${h}`))
    .join(" ");
  const fullText = `${baseCaption}\n\n${hashtags}`;

  const primeSlot = computeTurkeyPrimeTimeSlot();
  const dueAtIso = getArgValue("--due-at") || pending?.recommendedScheduleUtc || primeSlot.isoUtc;
  const dueAtLabelTr = pending?.recommendedScheduleTr || primeSlot.labelTr;

  const channels: Array<{ service: "tiktok" | "instagram" | "youtube"; id?: string }> = [
    { service: "tiktok", id: getOptionalEnv("BUFFER_TIKTOK_CHANNEL_ID") },
    { service: "instagram", id: getOptionalEnv("BUFFER_INSTAGRAM_CHANNEL_ID") },
    { service: "youtube", id: getOptionalEnv("BUFFER_YOUTUBE_CHANNEL_ID") },
  ];

  const results: BufferScheduleResult[] = [];
  for (const ch of channels) {
    if (!ch.id) {
      results.push({ service: ch.service, status: "skipped", message: "Channel ID tanımlı değil" });
      continue;
    }
    console.log(`[buffer-publish] ${ch.service.toUpperCase()} zamanlanıyor (${dueAtLabelTr})...`);
    const r = await createBufferVideoPost(apiKey, ch.id, ch.service, fullText, videoUrl, dueAtIso);
    results.push(r);
    console.log(`[buffer-publish] ${ch.service}: ${r.status}${r.message ? ` (${r.message})` : ""}`);
  }

  // Update studio state
  if (pending) {
    pending.status = "published";
    state.publishedHistory.unshift({
      id: pending.id,
      publishedAt: new Date().toISOString(),
      featureNameTr: pending.featureNameTr,
      hookTitle: pending.hookTitle,
      scheduledForTr: dueAtLabelTr,
      channels: results.map((r) => ({
        service: r.service,
        status: r.status,
        message: r.message,
      })),
    });
    state.publishedHistory = state.publishedHistory.slice(0, 30);
    writeStudioState(state);
  }

  const lines = results.map((r) => {
    const icon =
      r.status === "scheduled"
        ? "✅ Otomatik Planlandı"
        : r.status === "notify_scheduled"
        ? "🔔 Mobil Bildirim Planlandı"
        : r.status === "skipped"
        ? "⏭️ Atlandı"
        : `⚠️ Hata (${r.message})`;
    return `• <b>${r.service.toUpperCase()}:</b> ${icon}`;
  });

  await sendTelegramMessage(
    `🚀 <b>Di-Fi Video Planlama Raporu</b>\n\n` +
      `📅 <b>Hedef Saat (TR):</b> ${dueAtLabelTr}\n` +
      `🎬 <b>Başlık:</b> ${pending?.hookTitle || "Di-Fi Reel"}\n\n` +
      `${lines.join("\n")}`,
    { parseMode: "HTML" }
  );
}

main().catch((err) => {
  console.error("[buffer-publish] Hata:", err);
  process.exit(1);
});
