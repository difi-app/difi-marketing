import fs from "node:fs";
import { GoogleGenAI, Type } from "@google/genai";
import {
  getOptionalEnv,
  requireGeminiApiKey,
  warnOptionalSkipped,
} from "./lib/env.js";
import {
  buildModelChain,
  DEFAULT_TEXT_MODELS,
  withGeminiRetry,
} from "./lib/gemini-retry.js";
import {
  AI_BRAIN_PATH,
  readStudioState,
  writeStudioState,
  type AiBrainState,
  type AnalyzedPostSnapshot,
  type PlatformAnalyticsSummary,
} from "./lib/studio-state.js";
import { sendTelegramMessage } from "./lib/telegram.js";

interface BufferMetric {
  type: string;
  name: string;
  value: number;
  unit: string;
}

interface BufferPostNode {
  id: string;
  channelService: string;
  status: string;
  dueAt: string | null;
  sentAt: string | null;
  text: string | null;
  metrics: BufferMetric[] | null;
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
  if (!orgId) {
    throw new Error("Buffer organizationId alınamadı.");
  }
  return orgId;
}

async function fetchPublishedPosts(
  apiKey: string,
  organizationId: string
): Promise<BufferPostNode[]> {
  const query = `
    query FetchDiFiAnalytics($orgId: OrganizationId!) {
      posts(first: 40, input: { organizationId: $orgId }) {
        edges {
          node {
            id
            channelService
            status
            dueAt
            sentAt
            text
            metrics {
              type
              name
              value
              unit
            }
          }
        }
      }
    }
  `;

  const res = await fetch("https://api.buffer.com/graphql", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ query, variables: { orgId: organizationId } }),
  });

  const json = (await res.json()) as {
    data?: { posts?: { edges?: Array<{ node: BufferPostNode }> } };
    errors?: Array<{ message: string }>;
  };

  if (json.errors?.length) {
    throw new Error(`Buffer analytics hatası: ${json.errors.map((e) => e.message).join("; ")}`);
  }

  return (json.data?.posts?.edges ?? [])
    .map((e) => e.node)
    .filter((n) => n.status === "sent");
}

function getMetric(metrics: BufferMetric[] | null, type: string): number | null {
  if (!metrics) return null;
  const found = metrics.find((m) => m.type === type);
  return found && Number.isFinite(found.value) ? found.value : null;
}

function buildPlatformStats(posts: BufferPostNode[]): {
  platformStats: PlatformAnalyticsSummary[];
  snapshots: AnalyzedPostSnapshot[];
} {
  const byPlatform = new Map<
    string,
    {
      count: number;
      views: number;
      watchSum: number;
      watchCount: number;
      reactions: number;
      shares: number;
      saves: number;
    }
  >();

  const snapshots: AnalyzedPostSnapshot[] = [];

  for (const p of posts) {
    const plat = (p.channelService || "other").toLowerCase();
    const views = getMetric(p.metrics, "views") ?? 0;
    const avgWatch = getMetric(p.metrics, "averageTimeWatched");
    const reactions =
      (getMetric(p.metrics, "reactions") ?? 0) + (getMetric(p.metrics, "likes") ?? 0);
    const shares = getMetric(p.metrics, "shares") ?? 0;
    const saves = getMetric(p.metrics, "saves") ?? 0;

    const bucket = byPlatform.get(plat) ?? {
      count: 0,
      views: 0,
      watchSum: 0,
      watchCount: 0,
      reactions: 0,
      shares: 0,
      saves: 0,
    };

    bucket.count += 1;
    bucket.views += views;
    if (avgWatch !== null && avgWatch > 0) {
      bucket.watchSum += avgWatch;
      bucket.watchCount += 1;
    }
    bucket.reactions += reactions;
    bucket.shares += shares;
    bucket.saves += saves;
    byPlatform.set(plat, bucket);

    snapshots.push({
      platform: plat,
      snippet: (p.text || "").replace(/\s+/g, " ").trim().slice(0, 140),
      views,
      avgWatchSec: avgWatch !== null && avgWatch > 0 ? Number(avgWatch.toFixed(2)) : null,
      reactions,
      shares,
      saves,
      sentAt: p.sentAt || p.dueAt || "",
    });
  }

  const platformStats: PlatformAnalyticsSummary[] = Array.from(byPlatform.entries()).map(
    ([platform, b]) => ({
      platform,
      postCount: b.count,
      totalViews: Math.round(b.views),
      avgViews: b.count > 0 ? Math.round(b.views / b.count) : 0,
      avgWatchSec: b.watchCount > 0 ? Number((b.watchSum / b.watchCount).toFixed(2)) : null,
      totalReactions: Math.round(b.reactions),
      totalShares: Math.round(b.shares),
      totalSaves: Math.round(b.saves),
    })
  );

  return { platformStats, snapshots };
}

async function main() {
  const bufferKey = getOptionalEnv("BUFFER_API_KEY");
  if (!bufferKey) {
    warnOptionalSkipped("BUFFER_API_KEY", "AI Performans Beyni (3 platform analizi)");
    return;
  }

  const geminiKey = requireGeminiApiKey();
  const model = getOptionalEnv("GEMINI_TEXT_MODEL", DEFAULT_TEXT_MODELS[0])!;
  const studioUrl = getOptionalEnv("STUDIO_PUBLIC_URL");

  console.log("[analytics-brain] Buffer üzerinden TikTok, Instagram ve YouTube metrikleri çekiliyor...");
  const orgId = await resolveBufferOrgId(bufferKey);
  const sentPosts = await fetchPublishedPosts(bufferKey, orgId);

  if (sentPosts.length === 0) {
    console.warn("[analytics-brain] Henüz yayınlanmış gönderi yok, analiz atlandı.");
    return;
  }

  const { platformStats, snapshots } = buildPlatformStats(sentPosts);
  console.log(
    `[analytics-brain] ${sentPosts.length} yayınlanmış gönderi toplandı (${platformStats
      .map((s) => `${s.platform}: ${s.postCount}`)
      .join(", ")}).`
  );

  // Rank posts by weighted retention + views score
  const withViews = snapshots.filter((s) => s.views > 0);
  const sortedByPerf = [...withViews].sort((a, b) => {
    const scoreA = a.views + (a.avgWatchSec ?? 0) * 35 + a.reactions * 25 + (a.saves + a.shares) * 40;
    const scoreB = b.views + (b.avgWatchSec ?? 0) * 35 + b.reactions * 25 + (b.saves + b.shares) * 40;
    return scoreB - scoreA;
  });

  const topPosts = sortedByPerf.slice(0, 4);
  const weakPosts = [...withViews]
    .sort((a, b) => {
      const watchA = a.avgWatchSec ?? 99;
      const watchB = b.avgWatchSec ?? 99;
      if (watchA !== watchB) return watchA - watchB;
      return a.views - b.views;
    })
    .slice(0, 3);

  const ai = new GoogleGenAI({ apiKey: geminiKey });
  const prompt = `
Sen Di-Fi (film/dizi öneri mobil uygulaması; gerçek özellikleri: İki Kişilik Mod, Akıllı Bulucu/Kareden Bul/Neydi O Film, Beni Yargıla/İzleme Kimliğim, Sinema Eczanesi) için Kıdemli Sosyal Medya Büyüme & Retention Analistisin.

Aşağıda Di-Fi'nin GERÇEK TikTok, Instagram Reels ve YouTube Shorts performans verileri var.
Özellikle "avgWatchSec" (ortalama izleme süresi — saniye) ve "views" değerlerine bakarak:
1. İzleyicilerin kaçıncı saniyede kaydırdığını (drop-off) teşhis et.
2. Hangi özellik / başlık / kanca tipinin daha çok izlendiğini ve daha uzun süre tuttuğunu tespit et.
3. Bir sonraki 2D çizgi diyalog animasyonlarının (5 replikli: 2 açılış diyaloğu + split ekran kaydı + fullscreen ekran kaydı + outro) senaryosunu yazan AI'ya SOMUT, ÖLÇÜLEBİLİR kurallar üret!

PLATFORM ÖZETLERİ:
${JSON.stringify(platformStats, null, 2)}

TÜM YAYINLANMIŞ GÖNDERİLER (EN YENİDEN ESKİYE):
${JSON.stringify(snapshots.slice(0, 25), null, 2)}

KURALLAR:
- Tamamen Türkçe, dürüst, laf kalabalığı olmadan, doğrudan veriye dayalı konuş.
- Eğer avgWatchSec 1.5 - 5.5 saniye aralığındaysa bu izleyicinin ilk 2-3 saniyede sıkılıp kaydırdığını gösterir -> "openingMaxWords" değerini düşük (ör. 7-10 kelime) tut ve ilk saniyede direkt somut krize/meraka girilmesini emret.
- "recommendedFeatureId" sadece şunlardan biri olabilir: "duo", "finder", "roast", "pharmacy".
- "hookFormulaTr" alanına ASLA tek bir sabit örnek cümle ("Yemek soğurken...") YAZMA! Her özelliğe uyarlanabilecek soyut, yapısal bir kanca formülü yaz (ör: "[Günlük küçük kriz] + [3 saniyede merak sorusu] — ilk 2 saniyede sonuç ipucu ver").
- Asla uygulamada olmayan "sağa/sola kaydır" gibi özellik önerme.
`;

  const response = await withGeminiRetry(
    "analytics-brain",
    (activeModel) =>
      ai.models.generateContent({
        model: activeModel,
        contents: prompt,
        config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              headlineInsightTr: { type: Type.STRING },
              retentionDiagnosisTr: { type: Type.STRING },
              winningPatternsTr: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              dropOffMistakesTr: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              nextVideoDirectives: {
                type: Type.OBJECT,
                properties: {
                  openingMaxWords: { type: Type.INTEGER },
                  hookFormulaTr: { type: Type.STRING },
                  pacingRuleTr: { type: Type.STRING },
                  recommendedFeatureId: {
                    type: Type.STRING,
                    enum: ["duo", "finder", "roast", "pharmacy"],
                  },
                  avoidListTr: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING },
                  },
                  ctaRuleTr: { type: Type.STRING },
                },
                required: [
                  "openingMaxWords",
                  "hookFormulaTr",
                  "pacingRuleTr",
                  "recommendedFeatureId",
                  "avoidListTr",
                  "ctaRuleTr",
                ],
              },
            },
            required: [
              "headlineInsightTr",
              "retentionDiagnosisTr",
              "winningPatternsTr",
              "dropOffMistakesTr",
              "nextVideoDirectives",
            ],
          },
        },
      }),
    buildModelChain(model, DEFAULT_TEXT_MODELS)
  );

  const parsed = JSON.parse(response.text || "{}") as Omit<
    AiBrainState,
    "analyzedAt" | "postsAnalyzedCount" | "platformStats" | "topPosts" | "weakPosts"
  >;

  const brain: AiBrainState = {
    analyzedAt: new Date().toISOString(),
    postsAnalyzedCount: sentPosts.length,
    platformStats,
    headlineInsightTr: parsed.headlineInsightTr,
    retentionDiagnosisTr: parsed.retentionDiagnosisTr,
    winningPatternsTr: parsed.winningPatternsTr ?? [],
    dropOffMistakesTr: parsed.dropOffMistakesTr ?? [],
    nextVideoDirectives: {
      openingMaxWords: Math.min(14, Math.max(5, parsed.nextVideoDirectives?.openingMaxWords || 9)),
      hookFormulaTr: parsed.nextVideoDirectives?.hookFormulaTr || "",
      pacingRuleTr: parsed.nextVideoDirectives?.pacingRuleTr || "",
      recommendedFeatureId: parsed.nextVideoDirectives?.recommendedFeatureId || "finder",
      avoidListTr: parsed.nextVideoDirectives?.avoidListTr ?? [],
      ctaRuleTr: parsed.nextVideoDirectives?.ctaRuleTr || "",
    },
    topPosts,
    weakPosts,
  };

  const state = readStudioState();
  state.aiBrain = brain;
  writeStudioState(state);
  fs.writeFileSync(AI_BRAIN_PATH, JSON.stringify(brain, null, 2), "utf-8");

  console.log(`[analytics-brain] AI Performans Beyni güncellendi: ${AI_BRAIN_PATH}`);

  const esc = (s: string) =>
    String(s || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");

  const statLines = platformStats.map((s) => {
    const watchStr = s.avgWatchSec !== null ? ` · Ort. İzleme: <b>${s.avgWatchSec} sn</b>` : "";
    return `• <b>${esc(s.platform.toUpperCase())}</b> (${s.postCount} video): Ort. <b>${s.avgViews}</b> izlenme${watchStr}`;
  });

  await sendTelegramMessage(
    `🧠 <b>Di-Fi AI Performans Beyni Güncellendi</b>\n` +
      `<i>(${sentPosts.length} yayınlanmış video analiz edildi — sonraki animasyonlar bu kurallarla üretilecek!)</i>\n\n` +
      `${statLines.join("\n")}\n\n` +
      `🎯 <b>Ana Teşhis:</b> ${esc(brain.headlineInsightTr)}\n\n` +
      `⏱️ <b>Nerede Kaydırılıyor?:</b> ${esc(brain.retentionDiagnosisTr)}\n\n` +
      `🎬 <b>Yeni Video Kuralı:</b>\n` +
      `• İlk replik max <b>${brain.nextVideoDirectives.openingMaxWords} kelime</b>\n` +
      `• Kanca: ${esc(brain.nextVideoDirectives.hookFormulaTr)}\n` +
      `• Tempo: ${esc(brain.nextVideoDirectives.pacingRuleTr)}`,
    {
      parseMode: "HTML",
      topic: "brain",
      buttons: studioUrl ? [{ text: "📱 AI Beyin Raporunu Aç", url: studioUrl }] : undefined,
    }
  );
}

main().catch((err) => {
  console.error("[analytics-brain] Hata:", err);
  process.exit(1);
});
