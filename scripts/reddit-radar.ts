import { GoogleGenAI, Type } from "@google/genai";
import { getOptionalEnv, requireGeminiApiKey } from "./lib/env.js";
import {
  buildModelChain,
  DEFAULT_TEXT_MODELS,
  withGeminiRetry,
} from "./lib/gemini-retry.js";
import {
  readStudioState,
  writeStudioState,
  type RedditOpportunity,
} from "./lib/studio-state.js";
import { sendTelegramMessage } from "./lib/telegram.js";

interface RawRedditPost {
  subreddit: string;
  title: string;
  url: string;
  snippet: string;
}

const SUBREDDITS = ["MovieSuggestions", "tipofmytongue", "iosapps", "SideProject"];

function decodeXml(str: string): string {
  return str
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchSubredditPosts(subreddit: string): Promise<RawRedditPost[]> {
  // 1. Primary: Reddit public JSON API with descriptive User-Agent & 8s timeout
  try {
    const jsonUrl = `https://www.reddit.com/r/${subreddit}/hot.json?limit=8`;
    const res = await fetch(jsonUrl, {
      signal: AbortSignal.timeout(8000),
      headers: {
        "User-Agent": "script:difi-growth-radar:v1.0 (read-only community monitor)",
        Accept: "application/json",
      },
    });
    if (res.ok) {
      const json = (await res.json()) as {
        data?: {
          children?: Array<{
            data?: {
              title?: string;
              permalink?: string;
              selftext?: string;
              stickied?: boolean;
            };
          }>;
        };
      };
      const items = (json.data?.children ?? [])
        .map((c) => c.data)
        .filter((d): d is NonNullable<typeof d> => Boolean(d?.title && !d.stickied))
        .map((d) => ({
          subreddit,
          title: String(d.title || "").trim(),
          url: d.permalink ? `https://www.reddit.com${d.permalink}` : "",
          snippet: String(d.selftext || "").replace(/\s+/g, " ").trim().slice(0, 320),
        }))
        .filter((p) => Boolean(p.url));
      if (items.length > 0) return items;
    } else {
      console.warn(`[reddit-radar] r/${subreddit} JSON HTTP ${res.status}`);
    }
  } catch (err) {
    console.warn(`[reddit-radar] r/${subreddit} JSON hata: ${String(err).slice(0, 100)}`);
  }

  // 2. Fallback: Google News RSS indexing fresh Reddit threads (never 429s)
  try {
    const rssUrl = `https://news.google.com/rss/search?q=site:reddit.com/r/${encodeURIComponent(
      subreddit
    )}+when:7d&hl=en-US&gl=US&ceid=US:en`;
    const res = await fetch(rssUrl, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) return [];
    const xml = await res.text();
    const items = xml.match(/<item>[\s\S]*?<\/item>/g) ?? [];
    return items.slice(0, 6).map((item) => {
      const titleMatch = item.match(/<title>([\s\S]*?)<\/title>/);
      const linkMatch = item.match(/<link>([\s\S]*?)<\/link>/);
      return {
        subreddit,
        title: decodeXml(titleMatch?.[1] ?? "").replace(/\s*-\s*Reddit$/i, ""),
        url: decodeXml(linkMatch?.[1] ?? ""),
        snippet: "",
      };
    });
  } catch {
    return [];
  }
}

async function main() {
  const apiKey = requireGeminiApiKey();
  const model = getOptionalEnv("GEMINI_TEXT_MODEL", DEFAULT_TEXT_MODELS[0])!;
  const studioUrl = getOptionalEnv("STUDIO_PUBLIC_URL");

  console.log("[reddit-radar] Herkese açık Reddit başlıkları taranıyor (salt-okunur)...");
  const posts: RawRedditPost[] = [];
  for (const sub of SUBREDDITS) {
    const subPosts = await fetchSubredditPosts(sub);
    posts.push(...subPosts);
    await sleep(800);
  }

  if (posts.length === 0) {
    console.warn("[reddit-radar] RSS'ten gönderi alınamadı, çıkılıyor.");
    return;
  }

  const ai = new GoogleGenAI({ apiKey });
  const prompt = `
You are helping an indie mobile developer (Serif, maker of Di-Fi — an ad-free movie & TV picker with Duo Mode for couples, Frame Finder, Scene Finder, Cinema Pharmacy, and Roast Me) build genuine, organic Reddit karma and helpful community conversations WITHOUT spamming.

Below are recent public Reddit posts. Pick the TOP 3 posts where Serif can leave a genuinely helpful, human, zero-spam English comment.

STRICT RULES:
1. Prioritize posts asking for movie/show recommendations (especially couples/date-night/mood picks), "what movie is this?" questions, or indie app feedback discussions.
2. Each English reply MUST be 100% helpful FIRST (e.g. give 2-3 real, thoughtful movie recommendations or genuinely answer the OP's question).
3. DO NOT include any URLs or spammy ads! Only softly mention Di-Fi (without a link) if it genuinely fits 100% naturally; for pure karma-building posts, don't mention Di-Fi at all — just be a cool, knowledgeable movie fan!
4. Keep each English reply short (2-4 natural, casual sentences, no AI clichés like "Great question!").
5. Provide a clear Turkish translation ("suggestedReplyTr") and a 1-sentence Turkish explanation of why this post is a good match ("whyRelevantTr").

POSTS:
${JSON.stringify(posts.slice(0, 32), null, 2)}
`;

  const response = await withGeminiRetry(
    "reddit-radar",
    (activeModel) =>
      ai.models.generateContent({
        model: activeModel,
        contents: prompt,
        config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              picks: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    subreddit: { type: Type.STRING },
                    title: { type: Type.STRING },
                    url: { type: Type.STRING },
                    whyRelevantTr: { type: Type.STRING },
                    suggestedReplyEn: { type: Type.STRING },
                    suggestedReplyTr: { type: Type.STRING },
                  },
                  required: [
                    "subreddit",
                    "title",
                    "url",
                    "whyRelevantTr",
                    "suggestedReplyEn",
                    "suggestedReplyTr",
                  ],
                },
              },
            },
            required: ["picks"],
          },
        },
      }),
    buildModelChain(model, DEFAULT_TEXT_MODELS)
  );

  const parsed = JSON.parse(response.text || '{"picks":[]}') as {
    picks: Array<Omit<RedditOpportunity, "id" | "foundAt">>;
  };

  const now = new Date().toISOString();
  const opportunities: RedditOpportunity[] = (parsed.picks ?? []).slice(0, 3).map((p, idx) => ({
    ...p,
    id: `reddit-${Date.now()}-${idx + 1}`,
    foundAt: now,
  }));

  const state = readStudioState();
  state.redditOpportunities = opportunities;
  writeStudioState(state);

  console.log(`[reddit-radar] ${opportunities.length} fırsat kaydedildi.`);

  if (opportunities.length > 0) {
    const blocks = opportunities.map(
      (o, i) =>
        `<b>${i + 1}) r/${o.subreddit}</b>\n` +
        `📌 ${o.title}\n` +
        `🔗 ${o.url}\n` +
        `💡 <i>${o.whyRelevantTr}</i>\n\n` +
        `🇬🇧 <code>${o.suggestedReplyEn}</code>\n` +
        `🇹🇷 ${o.suggestedReplyTr}`
    );

    await sendTelegramMessage(
      `🧭 <b>Günlük Reddit Fırsat Radarı</b> (Kopyala & Yapıştır)\n\n${blocks.join(
        "\n\n━━━━━━━━━━\n\n"
      )}`,
      {
        parseMode: "HTML",
        buttons: studioUrl ? [{ text: "📱 Web Panelinde Aç", url: studioUrl }] : undefined,
      }
    );
  }
}

main().catch((err) => {
  console.error("[reddit-radar] Hata:", err);
  process.exit(1);
});
