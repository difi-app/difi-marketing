import { GoogleGenAI, Type } from "@google/genai";
import {
  getOptionalEnv,
  readBrandGuide,
  requireGeminiApiKey,
  warnOptionalSkipped,
} from "./lib/env.js";
import {
  buildModelChain,
  DEFAULT_TEXT_MODELS,
  withGeminiRetry,
} from "./lib/gemini-retry.js";
import {
  readStudioState,
  writeStudioState,
  type SocialCommentItem,
} from "./lib/studio-state.js";
import { sendTelegramMessage } from "./lib/telegram.js";

function escHtml(s: string): string {
  return String(s || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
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
  };
  const orgId = json.data?.account?.organizations?.[0]?.id;
  if (!orgId) throw new Error("Buffer organizationId alınamadı.");
  return orgId;
}

async function main() {
  const bufferKey = getOptionalEnv("BUFFER_API_KEY");
  if (!bufferKey) {
    warnOptionalSkipped("BUFFER_API_KEY", "Sosyal Medya Yorum Asistanı");
    return;
  }

  const channelIds = [
    getOptionalEnv("BUFFER_TIKTOK_CHANNEL_ID"),
    getOptionalEnv("BUFFER_INSTAGRAM_CHANNEL_ID"),
    getOptionalEnv("BUFFER_YOUTUBE_CHANNEL_ID"),
  ].filter((x): x is string => Boolean(x));

  if (channelIds.length === 0) {
    warnOptionalSkipped("BUFFER_*_CHANNEL_ID", "Sosyal Medya Yorum Asistanı");
    return;
  }

  const geminiKey = requireGeminiApiKey();
  const model = getOptionalEnv("GEMINI_TEXT_MODEL", DEFAULT_TEXT_MODELS[0])!;
  const studioUrl = getOptionalEnv("STUDIO_PUBLIC_URL");
  const brandGuide = readBrandGuide();
  const orgId = await resolveBufferOrgId(bufferKey);

  console.log("[social-comments] TikTok, Instagram ve YouTube yorumları kontrol ediliyor...");

  const query = `
    query FetchDiFiComments($orgId: OrganizationId!, $channelIds: [ChannelId!]!) {
      engagementInboxByChannelIds(
        first: 20
        input: {
          organizationId: $orgId
          channelIds: $channelIds
          engagementType: comment
        }
      ) {
        edges {
          node {
            id
            serviceType
            text
            publishedAt
            publicUrl
            isOwnEngagement
            repliedAt
            author {
              name
              username
            }
          }
        }
      }
    }
  `;

  const res = await fetch("https://api.buffer.com/graphql", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${bufferKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ query, variables: { orgId, channelIds } }),
  });

  const json = (await res.json()) as {
    data?: {
      engagementInboxByChannelIds?: {
        edges?: Array<{
          node: {
            id: string;
            serviceType: string;
            text?: string | null;
            publishedAt?: string | null;
            publicUrl?: string | null;
            isOwnEngagement?: boolean;
            repliedAt?: string | null;
            author?: { name?: string; username?: string } | null;
          };
        }>;
      };
    };
    errors?: Array<{ message: string }>;
  };

  if (json.errors?.length) {
    throw new Error(`Buffer yorum çekme hatası: ${json.errors.map((e) => e.message).join("; ")}`);
  }

  const nodes = (json.data?.engagementInboxByChannelIds?.edges ?? [])
    .map((e) => e.node)
    .filter((n) => !n.isOwnEngagement && !n.repliedAt && Boolean(n.text?.trim()));

  const state = readStudioState();
  const seen = new Set(state.processedCommentIds ?? []);
  const fresh = nodes.filter((n) => !seen.has(n.id));

  if (fresh.length === 0) {
    console.log("[social-comments] Yeni yanıtlanmamış sosyal medya yorumu yok.");
    return;
  }

  console.log(`[social-comments] ${fresh.length} yeni yorum bulundu, cevap taslakları hazırlanıyor...`);
  const ai = new GoogleGenAI({ apiKey: geminiKey });

  let added = 0;
  for (const n of fresh.slice(0, 10)) {
    const commentText = (n.text || "").trim();
    const authorName = n.author?.name || n.author?.username || "İzleyici";
    const authorUsername = n.author?.username || "";

    const prompt = `
Sen Di-Fi (reklamsız film & dizi keşif uygulaması — iOS & Android) sosyal medya yöneticisisin.
Aşağıdaki ${n.serviceType} yorumuna kısa, çok samimi, doğal ve indirmeye yönlendiren 1–2 cümlelik bir cevap yaz.

GERÇEK Dİ-Fİ BİLGİLERİ:
${brandGuide.slice(0, 1200)}
- Uygulama hem App Store hem Google Play'de ücretsiz (temel özellikler ücretsiz, tamamen reklamsız).
- Akıllı indirme linki profil biyografisinde (bio'da).

GELEN YORUM (${n.serviceType}, @${authorUsername || authorName}):
"${commentText}"

KURALLAR:
1. Yorum Türkçeyse doğal samimi Türkçe, İngilizceyse doğal samimi İngilizce cevap yaz.
2. En fazla 1–2 kısa cümle, yapay kurumsal ton yok.
3. Yorum yabancı dildeyse "translationTr" alanına Türkçe çevirisini yaz; Türkçeyse boş bırak.
`;

    const aiRes = await withGeminiRetry(
      "social-comment-reply",
      (activeModel) =>
        ai.models.generateContent({
          model: activeModel,
          contents: prompt,
          config: {
            responseMimeType: "application/json",
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                translationTr: { type: Type.STRING },
                suggestedReply: { type: Type.STRING },
              },
              required: ["suggestedReply"],
            },
          },
        }),
      buildModelChain(model, DEFAULT_TEXT_MODELS)
    );

    const parsed = JSON.parse(aiRes.text || "{}") as {
      translationTr?: string;
      suggestedReply?: string;
    };

    seen.add(n.id);
    const item: SocialCommentItem = {
      id: n.id,
      service: (n.serviceType || "social").toLowerCase(),
      authorName,
      authorUsername,
      text: commentText,
      publishedAt: n.publishedAt || new Date().toISOString(),
      publicUrl: n.publicUrl || "",
      translationTr: parsed.translationTr?.trim() || undefined,
      suggestedReply: parsed.suggestedReply?.trim() || "Çok teşekkürler! Di-Fi hem App Store hem Google Play'de ücretsiz, bio'daki linkten hemen deneyebilirsin 🎬",
      status: "pending",
    };

    state.socialComments.unshift(item);
    state.socialComments = state.socialComments.slice(0, 30);
    added += 1;

    await sendTelegramMessage(
      `💬 <b>Yeni ${escHtml(item.service.toUpperCase())} Yorumu!</b>\n` +
        `👤 <b>${escHtml(item.authorName)}</b>${item.authorUsername ? ` (@${escHtml(item.authorUsername)})` : ""}\n` +
        `📝 "${escHtml(item.text)}"\n` +
        (item.translationTr ? `🇹🇷 <i>${escHtml(item.translationTr)}</i>\n` : "") +
        `\n✨ <b>Önerilen Cevap:</b>\n<code>${escHtml(item.suggestedReply)}</code>`,
      {
        parseMode: "HTML",
        topic: "comments",
        buttons: [
          ...(item.publicUrl ? [{ text: "🔗 Yoruma Git", url: item.publicUrl }] : []),
          ...(studioUrl ? [{ text: "📱 Panelden Tek Tıkla Yanıtla", url: studioUrl }] : []),
        ],
      }
    );
  }

  state.processedCommentIds = Array.from(seen).slice(-300);
  writeStudioState(state);
  console.log(`[social-comments] ${added} yeni yorum işlendi.`);
}

main().catch((err) => {
  console.error("[social-comments] Hata:", err);
  process.exit(1);
});
