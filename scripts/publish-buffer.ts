import fs from "node:fs";
import path from "node:path";
import { getOptionalEnv, ROOT_DIR, warnOptionalSkipped } from "./lib/env.js";
import { computeSmartScheduleSlot } from "./lib/feature-rotation.js";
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

async function resolveBufferOrgId(apiKey: string): Promise<string> {
  const fromEnv = getOptionalEnv("BUFFER_ORG_ID");
  if (fromEnv) return fromEnv;

  const res = await fetch("https://api.buffer.com/graphql", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ query: "{ account { organizations { id } } }" }),
  });
  const json = (await res.json()) as {
    data?: { account?: { organizations?: Array<{ id: string }> } };
    errors?: Array<{ message: string }>;
  };
  const orgId = json.data?.account?.organizations?.[0]?.id;
  if (!orgId) {
    throw new Error(
      `Buffer organizationId alınamadı: ${JSON.stringify(json.errors ?? json)}`
    );
  }
  return orgId;
}

/**
 * Uploads the MP4 video to Buffer's 2026 tus upload service (https://uploads.buffer.com/uploads)
 * and returns the resulting Asset ID.
 */
async function uploadVideoToBuffer(
  apiKey: string,
  organizationId: string,
  localVideoPath: string
): Promise<string> {
  const fileBuffer = fs.readFileSync(localVideoPath);
  const fileName = path.basename(localVideoPath);
  const encodedFilename = Buffer.from(fileName, "utf-8").toString("base64");
  const encodedOrgId = Buffer.from(organizationId, "utf-8").toString("base64");
  const metadataHeader = `filename ${encodedFilename},organizationId ${encodedOrgId}`;

  console.log(
    `[buffer-upload] Video Buffer'a yükleniyor (${fileName}, ${(
      fileBuffer.byteLength /
      (1024 * 1024)
    ).toFixed(2)} MB)...`
  );

  // Try tus creation-with-upload in a single POST first
  const postRes = await fetch("https://uploads.buffer.com/uploads", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Tus-Resumable": "1.0.0",
      "Content-Type": "application/offset+octet-stream",
      "Upload-Length": String(fileBuffer.byteLength),
      "Upload-Metadata": metadataHeader,
    },
    body: fileBuffer,
  });

  const postBodyText = await postRes.text();
  if (postRes.ok) {
    try {
      const parsed = JSON.parse(postBodyText) as { id?: string; asset?: { id?: string } };
      const assetId = parsed.id || parsed.asset?.id;
      if (assetId) {
        console.log(`[buffer-upload] Yükleme başarılı! Asset ID: ${assetId}`);
        return assetId;
      }
    } catch {
      // May need second step PATCH if server only created the tus session
    }

    const location = postRes.headers.get("location");
    if (location) {
      const patchUrl = location.startsWith("http")
        ? location
        : new URL(location, "https://uploads.buffer.com").toString();

      const patchRes = await fetch(patchUrl, {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Tus-Resumable": "1.0.0",
          "Content-Type": "application/offset+octet-stream",
          "Upload-Offset": "0",
        },
        body: fileBuffer,
      });

      const patchText = await patchRes.text();
      if (!patchRes.ok) {
        throw new Error(`Buffer tus PATCH hatası (${patchRes.status}): ${patchText.slice(0, 300)}`);
      }
      try {
        const parsed = JSON.parse(patchText) as { id?: string; asset?: { id?: string } };
        const assetId = parsed.id || parsed.asset?.id;
        if (assetId) {
          console.log(`[buffer-upload] Yükleme başarılı (PATCH)! Asset ID: ${assetId}`);
          return assetId;
        }
      } catch {
        // Fallback: extract trailing segment from Location URL
        const trailing = location.split("/").filter(Boolean).pop();
        if (trailing) {
          console.log(`[buffer-upload] Asset ID Location'dan alındı: ${trailing}`);
          return trailing;
        }
      }
    }
  }

  throw new Error(
    `Buffer video yükleme başarısız (HTTP ${postRes.status}): ${postBodyText.slice(0, 300)}`
  );
}

async function createBufferVideoPost(
  apiKey: string,
  channelId: string,
  service: "tiktok" | "instagram" | "youtube",
  text: string,
  videoTitle: string,
  assetId: string,
  dueAtIsoUtc: string,
  firstComment?: string
): Promise<BufferScheduleResult> {
  // YouTube on Buffer Free plan requires notification scheduling; TikTok & IG support automatic
  const schedulingType = service === "youtube" ? "notification" : "automatic";

  const metadata =
    service === "instagram"
      ? {
          instagram: {
            type: "reel",
            shouldShareToFeed: true,
            ...(firstComment?.trim() ? { firstComment: firstComment.trim() } : {}),
          },
        }
      : service === "youtube"
      ? {
          youtube: {
            type: "short",
            title: videoTitle.slice(0, 95),
          },
        }
      : {
          tiktok: {
            title: videoTitle.slice(0, 90),
          },
        };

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
        ... on NotFoundError { message }
        ... on UnauthorizedError { message }
        ... on UnexpectedError { message }
        ... on RestProxyError { message }
        ... on LimitReachedError { message }
        ... on InvalidInputError { message }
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
      needsApproval: false,
      assets: [
        {
          video: {
            id: assetId,
            metadata: {
              thumbnailOffset: 2000,
              title: videoTitle.slice(0, 90),
            },
          },
        },
      ],
      metadata,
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

async function resolveLocalVideoPath(videoUrl?: string): Promise<string> {
  const studioMediaPath = path.join(ROOT_DIR, "studio", "media", "latest-video.mp4");
  if (fs.existsSync(studioMediaPath) && fs.statSync(studioMediaPath).size > 10_000) {
    return studioMediaPath;
  }

  const latestOutputPath = path.join(ROOT_DIR, "output", "latest", "final-9x16.mp4");
  if (fs.existsSync(latestOutputPath) && fs.statSync(latestOutputPath).size > 10_000) {
    return latestOutputPath;
  }

  if (videoUrl) {
    const dlPath = path.join(ROOT_DIR, "output", "latest", "downloaded-buffer-video.mp4");
    fs.mkdirSync(path.dirname(dlPath), { recursive: true });
    const res = await fetch(videoUrl);
    if (!res.ok) throw new Error(`Video indirilemedi (${res.status}): ${videoUrl}`);
    fs.writeFileSync(dlPath, Buffer.from(await res.arrayBuffer()));
    return dlPath;
  }

  throw new Error(
    "Paylaşılacak MP4 video bulunamadı (studio/media/latest-video.mp4 yok). Önce günlük video üretimi çalışmalı."
  );
}

async function main() {
  const apiKey = getOptionalEnv("BUFFER_API_KEY");
  if (!apiKey) {
    warnOptionalSkipped("BUFFER_API_KEY", "Buffer 3 platform zamanlama");
    return;
  }

  const state = readStudioState();
  const pending = state.pendingVideo;
  const forceRepublish = process.argv.includes("--force") || process.env.FORCE_REPUBLISH === "true";

  if (pending && pending.status === "published" && !forceRepublish) {
    console.log(
      `[buffer-publish] Bu video (${pending.id}) zaten 3 platformda planlanmış. Çift paylaşım önlendi.`
    );
    return;
  }

  const videoUrl = getArgValue("--video-url") || pending?.videoUrl;
  const localVideoPath = await resolveLocalVideoPath(videoUrl);

  const customCaption = getArgValue("--caption") || process.env.CUSTOM_CAPTION?.trim();
  const baseCaption =
    customCaption ||
    pending?.socialCaptionTr ||
    "Di-Fi ile bu akşam ne izleyeceğini saniyeler içinde bul!";
  const hashtags = (pending?.hashtags ?? ["#DiFi", "#FilmÖnerisi", "#Neİzlesek"])
    .map((h) => (h.startsWith("#") ? h : `#${h}`))
    .join(" ");
  // Avoid duplicating hashtags if user kept them in customCaption
  const fullText = baseCaption.includes("#DiFi") ? baseCaption : `${baseCaption}\n\n${hashtags}`;
  const firstComment = pending?.firstCommentTr?.trim() || "";
  // On TikTok & YouTube (no native firstComment API), include the 5-movie summary right inside the description!
  const richDescriptionText = firstComment
    ? `${baseCaption}\n\n${firstComment}\n\n${hashtags}`
    : fullText;
  const videoTitle = pending?.hookTitle || "Di-Fi — Akşam Ne İzlesek?";

  const slotMode = pending?.featureId === "list" ? "list" : "cartoon";
  const primeSlot = await computeSmartScheduleSlot(slotMode);
  const customDue = getArgValue("--due-at") || process.env.CUSTOM_DUE_AT?.trim();
  const dueAtIso = customDue || pending?.recommendedScheduleUtc || primeSlot.isoUtc;
  const dueAtLabelTr = customDue
    ? new Date(customDue).toLocaleString("tr-TR", {
        timeZone: "Europe/Istanbul",
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      }) + " (TR)"
    : pending?.recommendedScheduleTr || primeSlot.labelTr;

  const orgId = await resolveBufferOrgId(apiKey);
  const assetId = await uploadVideoToBuffer(apiKey, orgId, localVideoPath);

  const channels: Array<{ service: "tiktok" | "instagram" | "youtube"; id?: string }> = [
    { service: "tiktok", id: getOptionalEnv("BUFFER_TIKTOK_CHANNEL_ID") },
    { service: "instagram", id: getOptionalEnv("BUFFER_INSTAGRAM_CHANNEL_ID") },
    { service: "youtube", id: getOptionalEnv("BUFFER_YOUTUBE_CHANNEL_ID") },
  ];

  // Buffer Free plan does not allow metadata.instagram.firstComment (paid-only feature).
  // Use richDescriptionText (which embeds the 5-movie summary cleanly into Instagram's caption — boosting 'more' taps & watch time!)
  const usePaidFirstComment = process.env.BUFFER_PAID_PLAN === "true" && Boolean(firstComment);
  const results: BufferScheduleResult[] = [];
  for (const ch of channels) {
    if (!ch.id) {
      results.push({ service: ch.service, status: "skipped", message: "Channel ID tanımlı değil" });
      continue;
    }
    console.log(`[buffer-publish] ${ch.service.toUpperCase()} zamanlanıyor (${dueAtLabelTr})...`);
    const postText =
      ch.service === "instagram" && usePaidFirstComment ? fullText : richDescriptionText;
    let r = await createBufferVideoPost(
      apiKey,
      ch.id,
      ch.service,
      postText,
      videoTitle,
      assetId,
      dueAtIso,
      ch.service === "instagram" && usePaidFirstComment ? firstComment : undefined
    );
    // Automatic safety fallback if Buffer rejects firstComment due to plan tier
    if (
      ch.service === "instagram" &&
      r.status === "error" &&
      /first comment|paid plan/i.test(r.message || "")
    ) {
      console.warn("[buffer-publish] Instagram firstComment ücretli plan istedi; açıklama içine ekleyip tekrar deneniyor...");
      r = await createBufferVideoPost(
        apiKey,
        ch.id,
        "instagram",
        richDescriptionText,
        videoTitle,
        assetId,
        dueAtIso,
        undefined
      );
    }
    results.push(r);
    console.log(`[buffer-publish] ${ch.service}: ${r.status}${r.message ? ` (${r.message})` : ""}`);
  }

  const anySuccess = results.some(
    (r) => r.status === "scheduled" || r.status === "notify_scheduled"
  );

  // Update studio state: move published video into videoArchive and clear pendingVideo so old videos don't stay stuck at top!
  if (pending) {
    if (anySuccess) {
      pending.status = "published";
      const archivedCopy = { ...pending };
      const idx = state.videoArchive.findIndex((v) => v.id === archivedCopy.id);
      if (idx >= 0) {
        state.videoArchive[idx] = archivedCopy;
      } else {
        state.videoArchive.unshift(archivedCopy);
      }
      state.videoArchive = state.videoArchive.slice(0, 12);
      state.pendingVideo = null;
    }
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
      `🎬 <b>Başlık:</b> ${videoTitle}\n\n` +
      `${lines.join("\n")}`,
    { parseMode: "HTML", topic: "video" }
  );
}

main().catch((err) => {
  console.error("[buffer-publish] Hata:", err);
  process.exit(1);
});
