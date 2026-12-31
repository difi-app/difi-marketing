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
  type RedditCategory,
  type RedditDiscussionPost,
  type RedditOpportunity,
} from "./lib/studio-state.js";
import { sendTelegramMessage } from "./lib/telegram.js";

interface RawRedditPost {
  subreddit: string;
  track: "app_community" | "film_karma";
  title: string;
  url: string;
  snippet: string;
}

const APP_SUBREDDITS = ["iosapps", "androidapps", "SideProject", "IndieApps", "iphone"];
const FILM_SUBREDDITS = ["MovieSuggestions", "ifyoulikeblank", "tipofmytongue", "television"];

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

async function fetchSubredditPosts(
  subreddit: string,
  track: "app_community" | "film_karma"
): Promise<RawRedditPost[]> {
  // 1. Primary: Reddit public JSON API (sort by rising/hot for fresh commentable threads)
  try {
    const jsonUrl = `https://www.reddit.com/r/${subreddit}/hot.json?limit=8`;
    const res = await fetch(jsonUrl, {
      signal: AbortSignal.timeout(8000),
      headers: {
        "User-Agent": "script:difi-growth-radar:v2.0 (read-only community monitor)",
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
        .slice(0, 6)
        .map((d) => ({
          subreddit,
          track,
          title: String(d.title || "").trim(),
          url: d.permalink ? `https://www.reddit.com${d.permalink}` : "",
          snippet: String(d.selftext || "").replace(/\s+/g, " ").trim().slice(0, 300),
        }))
        .filter((p) => Boolean(p.url));
      if (items.length > 0) return items;
    } else {
      console.warn(`[reddit-radar] r/${subreddit} JSON HTTP ${res.status}`);
    }
  } catch (err) {
    console.warn(`[reddit-radar] r/${subreddit} JSON hata: ${String(err).slice(0, 80)}`);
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
    return items.slice(0, 5).map((item) => {
      const titleMatch = item.match(/<title>([\s\S]*?)<\/title>/);
      const linkMatch = item.match(/<link>([\s\S]*?)<\/link>/);
      return {
        subreddit,
        track,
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

  console.log("[reddit-radar] 2 kulvarlı Reddit taraması başlıyor (Uygulama/Indie + Film/Karma)...");
  const appPosts: RawRedditPost[] = [];
  const filmPosts: RawRedditPost[] = [];

  for (const sub of APP_SUBREDDITS) {
    const found = await fetchSubredditPosts(sub, "app_community");
    appPosts.push(...found);
    await sleep(500);
  }
  for (const sub of FILM_SUBREDDITS) {
    const found = await fetchSubredditPosts(sub, "film_karma");
    filmPosts.push(...found);
    await sleep(500);
  }

  if (appPosts.length === 0 && filmPosts.length === 0) {
    console.warn("[reddit-radar] Hiç gönderi alınamadı, çıkılıyor.");
    return;
  }

  console.log(
    `[reddit-radar] Toplanan başlıklar: Uygulama/Indie=${appPosts.length}, Film/Dizi=${filmPosts.length}`
  );

  const ai = new GoogleGenAI({ apiKey });
  const prompt = `
You are helping an indie mobile developer (Serif, solo maker of Di-Fi — a clean, ad-free movie & TV picker with Duo Mode, Frame Finder, Scene Finder, Cinema Pharmacy, and Roast Me) build BOTH:
1. Subreddit-specific community standing & comment karma in high-converting app subreddits (r/iosapps, r/androidapps, r/SideProject, r/IndieApps, r/iphone) so Serif meets their strict posting & 9:1 anti-self-promo rules before launching Di-Fi there.
2. Fast organic comment karma in movie/TV subreddits (r/MovieSuggestions, r/ifyoulikeblank, r/tipofmytongue, r/television).

Pick EXACTLY 5 posts from the lists below:
- 2 posts with category "app_community" (from APP_POSTS — e.g. r/iosapps, r/androidapps, r/SideProject, r/IndieApps, r/iphone): Write a genuinely thoughtful, peer-to-peer indie dev feedback or helpful comment. ZERO mention of Di-Fi, ZERO links! This builds real community history & karma in those exact target subreddits.
- 2 posts with category "karma_boost" (from FILM_POSTS): Write a smart, relatable, genuinely helpful movie/TV recommendation or answer that earns fast upvotes & comment karma. ZERO mention of Di-Fi!
- 1 post with category "natural_mention" (from EITHER list): Pick the single post where mentioning Di-Fi (or a couples movie picker / frame finder) fits 100% naturally WITHOUT a URL, while STILL answering the OP's question helpfully first. If no post fits naturally, make this a 3rd helpful zero-promo comment instead and set category to "karma_boost".

STRICT STYLE RULES:
- Replies MUST sound like a real, chill human Reddit user (2–4 casual sentences, lowercase-friendly, no AI clichés like "Great question!", "As a developer myself...", "Here are some great options:").
- NEVER include URLs or spam.
- Provide a clear Turkish translation ("suggestedReplyTr"), a short Turkish goal label ("goalLabelTr", e.g. "r/iosapps Aktiflik + Karma", "Hızlı Comment Karma", "Doğal Di-Fi Fırsatı"), a 1-sentence Turkish explanation ("whyRelevantTr"), and a 1-sentence Turkish subreddit rule reminder ("ruleTipTr", e.g. "Bu yorumda kesinlikle link veya uygulama adı verme; saf destek yorumu r/iosapps 9:1 kuralını doldurur.").

ALSO GENERATE "discussionPosts" (EXACTLY 2 zero-promo organic discussion post ideas that Serif can post directly to rapidly earn 30–150+ post & comment karma WITHOUT getting removed):
- Post 1: For a movie/TV subreddit (e.g. "MovieSuggestions", "television", or "movies") — an engaging, relatable question that sparks lots of comments (e.g. movies couples actually agree on, underrated thrillers, comfort rewatch movies). ZERO mention of Di-Fi or any app!
- Post 2: For an app/indie subreddit (e.g. "iosapps", "SideProject", or "androidapps") — a thoughtful, genuine community discussion question (e.g. what makes users keep vs uninstall a utility app, favorite indie apps with zero ads, solo dev marketing lessons). ZERO mention of Di-Fi or any link!
- Include "titleEn", short natural "bodyEn" (2–4 casual sentences), full Turkish translation "translationTr", and 1-sentence Turkish note "whyWorksTr" explaining why mods love this post and how it builds karma.

APP_POSTS (for r/iosapps, r/androidapps, r/SideProject, r/IndieApps, r/iphone):
${JSON.stringify(appPosts.slice(0, 22), null, 2)}

FILM_POSTS (for r/MovieSuggestions, r/ifyoulikeblank, r/tipofmytongue, r/television):
${JSON.stringify(filmPosts.slice(0, 22), null, 2)}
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
                    category: {
                      type: Type.STRING,
                      enum: ["app_community", "karma_boost", "natural_mention"],
                    },
                    goalLabelTr: { type: Type.STRING },
                    ruleTipTr: { type: Type.STRING },
                    title: { type: Type.STRING },
                    url: { type: Type.STRING },
                    whyRelevantTr: { type: Type.STRING },
                    suggestedReplyEn: { type: Type.STRING },
                    suggestedReplyTr: { type: Type.STRING },
                  },
                  required: [
                    "subreddit",
                    "category",
                    "goalLabelTr",
                    "ruleTipTr",
                    "title",
                    "url",
                    "whyRelevantTr",
                    "suggestedReplyEn",
                    "suggestedReplyTr",
                  ],
                },
              },
              discussionPosts: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    subreddit: { type: Type.STRING },
                    titleEn: { type: Type.STRING },
                    bodyEn: { type: Type.STRING },
                    translationTr: { type: Type.STRING },
                    whyWorksTr: { type: Type.STRING },
                  },
                  required: [
                    "subreddit",
                    "titleEn",
                    "bodyEn",
                    "translationTr",
                    "whyWorksTr",
                  ],
                },
              },
            },
            required: ["picks", "discussionPosts"],
          },
        },
      }),
    buildModelChain(model, DEFAULT_TEXT_MODELS)
  );

  const parsed = JSON.parse(response.text || '{"picks":[],"discussionPosts":[]}') as {
    picks: Array<Omit<RedditOpportunity, "id" | "foundAt"> & { category: RedditCategory }>;
    discussionPosts?: Array<Omit<RedditDiscussionPost, "id" | "foundAt" | "submitUrl">>;
  };

  const now = new Date().toISOString();
  const opportunities: RedditOpportunity[] = (parsed.picks ?? []).slice(0, 5).map((p, idx) => ({
    ...p,
    id: `reddit-${Date.now()}-${idx + 1}`,
    foundAt: now,
  }));

  const discussionPosts: RedditDiscussionPost[] = (parsed.discussionPosts ?? [])
    .slice(0, 2)
    .map((dp, idx) => {
      const cleanSub = String(dp.subreddit || "MovieSuggestions").replace(/^r\//i, "").trim();
      return {
        ...dp,
        subreddit: cleanSub,
        submitUrl: `https://www.reddit.com/r/${encodeURIComponent(cleanSub)}/submit`,
        id: `rpost-${Date.now()}-${idx + 1}`,
        foundAt: now,
      };
    });

  const state = readStudioState();
  state.redditOpportunities = opportunities;
  state.redditDiscussionPosts = discussionPosts;
  writeStudioState(state);

  console.log(
    `[reddit-radar] ${opportunities.length} yorum fırsatı + ${discussionPosts.length} hızlı karma tartışma postu kaydedildi.`
  );

  if (opportunities.length > 0) {
    const esc = (s: string) =>
      String(s || "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;");

    const blocks = opportunities.map((o, i) => {
      const badge =
        o.category === "app_community"
          ? "📱 Uygulama Subreddit Aktifliği"
          : o.category === "natural_mention"
          ? "🎯 Doğal Di-Fi Fırsatı"
          : "⚡ Hızlı Karma";
      return (
        `<b>${i + 1}) r/${esc(o.subreddit)}</b> · <i>${esc(o.goalLabelTr || badge)}</i>\n` +
        `📌 ${esc(o.title.slice(0, 110))}\n` +
        `🔗 ${esc(o.url)}\n` +
        `🇬🇧 <code>${esc(o.suggestedReplyEn.slice(0, 340))}</code>\n` +
        `🇹🇷 ${esc(o.suggestedReplyTr.slice(0, 260))}`
      );
    });

    const header =
      `🧭 <b>Günlük Reddit Karma &amp; Aktiflik Radarı (${opportunities.length} Fırsat)</b>\n` +
      `<i>r/iosapps, r/androidapps, r/SideProject aktifliği + hızlı karma</i>\n\n`;

    // Split into two Telegram messages if > 3600 chars so HTML tags are never truncated mid-tag
    const fullText = header + blocks.join("\n\n━━━━━━━━━━\n\n");
    if (fullText.length <= 3800) {
      await sendTelegramMessage(fullText, {
        parseMode: "HTML",
        topic: "reddit",
        buttons: studioUrl ? [{ text: "📱 Panelde Aç & Kopyala", url: studioUrl }] : undefined,
      });
    } else {
      await sendTelegramMessage(header + blocks.slice(0, 3).join("\n\n━━━━━━━━━━\n\n"), {
        parseMode: "HTML",
        topic: "reddit",
      });
      await sendTelegramMessage(blocks.slice(3).join("\n\n━━━━━━━━━━\n\n"), {
        parseMode: "HTML",
        topic: "reddit",
        buttons: studioUrl ? [{ text: "📱 Panelde Aç & Kopyala", url: studioUrl }] : undefined,
      });
    }
  }
}

main().catch((err) => {
  console.error("[reddit-radar] Hata:", err);
  process.exit(1);
});
