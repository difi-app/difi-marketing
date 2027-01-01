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
  score?: number;
  numComments?: number;
  source: "pullpush" | "reddit_json" | "tavily" | "reddit_search_fallback";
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

function isLowValueTitle(title: string, subreddit: string): boolean {
  const clean = title.trim().toLowerCase();
  const sub = subreddit.trim().toLowerCase();
  if (clean.length < 20) return true;
  if (
    clean === sub ||
    clean === `r/${sub}` ||
    clean === `${sub} - reddit` ||
    clean === "ios apps" ||
    clean === "android apps" ||
    clean === "side project" ||
    clean === "indie apps" ||
    clean === "movie suggestions" ||
    clean.startsWith("welcome to r/") ||
    clean.includes("weekly megathread") ||
    clean.includes("monthly megathread") ||
    clean.includes("daily discussion thread") ||
    clean.includes("self-promotion saturday") ||
    clean.includes("mod announcement")
  ) {
    return true;
  }
  return false;
}

function buildDirectRedditSearchUrl(subreddit: string, title: string): string {
  const cleanQuery = title
    .replace(/\s*[:\-–|]\s*r\/[a-z0-9_]+$/i, "")
    .replace(/\s*-\s*Reddit$/i, "")
    .replace(/[^\p{L}\p{N}\s?!']/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 90);
  return `https://www.reddit.com/r/${encodeURIComponent(
    subreddit
  )}/search/?q=${encodeURIComponent(cleanQuery)}&restrict_sr=1&sort=new`;
}

async function fetchFromPullpush(
  subreddit: string,
  track: "app_community" | "film_karma"
): Promise<RawRedditPost[]> {
  try {
    const url = `https://api.pullpush.io/reddit/search/submission/?subreddit=${encodeURIComponent(
      subreddit
    )}&size=15&sort=desc&sort_type=created_utc`;
    const res = await fetch(url, {
      signal: AbortSignal.timeout(9000),
      headers: {
        "User-Agent": "DiFiGrowthRadar/3.0 (read-only)",
        Accept: "application/json",
      },
    });
    if (!res.ok) return [];
    const json = (await res.json()) as {
      data?: Array<{
        id?: string;
        title?: string;
        selftext?: string;
        permalink?: string;
        score?: number;
        num_comments?: number;
        author?: string;
        stickied?: boolean;
        over_18?: boolean;
      }>;
    };

    const items = (json.data ?? [])
      .filter((d) => {
        if (!d?.title || !d.id) return false;
        if (d.stickied || d.over_18) return false;
        if (d.author === "AutoModerator" || d.author === "[deleted]") return false;
        const body = String(d.selftext || "").trim();
        if (body === "[removed]" || body === "[deleted]") return false;
        if (isLowValueTitle(d.title, subreddit)) return false;
        return true;
      })
      .map((d) => {
        const permalink = d.permalink
          ? `https://www.reddit.com${d.permalink.startsWith("/") ? "" : "/"}${d.permalink}`
          : `https://www.reddit.com/r/${subreddit}/comments/${d.id}/`;
        return {
          subreddit,
          track,
          title: String(d.title || "").trim(),
          url: permalink,
          snippet: String(d.selftext || "").replace(/\s+/g, " ").trim().slice(0, 320),
          score: typeof d.score === "number" ? d.score : 1,
          numComments: typeof d.num_comments === "number" ? d.num_comments : 0,
          source: "pullpush" as const,
        };
      });

    // Prefer posts with genuine questions/body/engagement rather than empty links
    items.sort((a, b) => {
      const aScore =
        (a.numComments ?? 0) * 3 +
        (a.score ?? 0) +
        (a.title.includes("?") ? 8 : 0) +
        (a.snippet.length > 40 ? 6 : 0);
      const bScore =
        (b.numComments ?? 0) * 3 +
        (b.score ?? 0) +
        (b.title.includes("?") ? 8 : 0) +
        (b.snippet.length > 40 ? 6 : 0);
      return bScore - aScore;
    });

    return items.slice(0, 6);
  } catch {
    return [];
  }
}

async function fetchFromTavily(
  subreddit: string,
  track: "app_community" | "film_karma",
  tavilyKey: string
): Promise<RawRedditPost[]> {
  try {
    const res = await fetch("https://api.tavily.com/search", {
      method: "POST",
      signal: AbortSignal.timeout(8000),
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        api_key: tavilyKey,
        query: `site:reddit.com/r/${subreddit}/comments`,
        search_depth: "basic",
        days: 7,
        max_results: 6,
      }),
    });
    if (!res.ok) return [];
    const data = (await res.json()) as {
      results?: Array<{ title?: string; url?: string; content?: string }>;
    };
    return (data.results ?? [])
      .filter((r) => Boolean(r.url && /reddit\.com\/r\/[^/]+\/comments\//i.test(r.url)))
      .map((r) => ({
        subreddit,
        track,
        title: String(r.title || "")
          .replace(/\s*:\s*r\/[a-z0-9_]+$/i, "")
          .replace(/\s*-\s*Reddit$/i, "")
          .trim(),
        url: String(r.url || ""),
        snippet: String(r.content || "").replace(/\s+/g, " ").trim().slice(0, 300),
        source: "tavily" as const,
      }))
      .filter((p) => !isLowValueTitle(p.title, subreddit));
  } catch {
    return [];
  }
}

async function fetchSubredditPosts(
  subreddit: string,
  track: "app_community" | "film_karma",
  tavilyKey?: string
): Promise<RawRedditPost[]> {
  // 1. Primary: Pullpush Reddit Archive API (direct reddit.com/r/.../comments/... links + selftext + score, works from cloud IPs!)
  const pullpushItems = await fetchFromPullpush(subreddit, track);
  if (pullpushItems.length > 0) {
    console.log(`[reddit-radar] r/${subreddit}: ${pullpushItems.length} direkt gönderi (Pullpush)`);
    return pullpushItems;
  }

  // 2. Optional: Tavily Search if TAVILY_API_KEY is configured (direct reddit.com/r/.../comments/... URLs)
  if (tavilyKey) {
    const tavilyItems = await fetchFromTavily(subreddit, track, tavilyKey);
    if (tavilyItems.length > 0) {
      console.log(`[reddit-radar] r/${subreddit}: ${tavilyItems.length} direkt gönderi (Tavily)`);
      return tavilyItems;
    }
  }

  // 3. Secondary: Reddit public JSON API (works from residential IPs, sometimes 403/429 on cloud)
  try {
    const jsonUrl = `https://www.reddit.com/r/${subreddit}/hot.json?limit=10`;
    const res = await fetch(jsonUrl, {
      signal: AbortSignal.timeout(6000),
      headers: {
        "User-Agent": "script:difi-growth-radar:v3.0 (read-only community monitor)",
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
              score?: number;
              num_comments?: number;
            };
          }>;
        };
      };
      const items = (json.data?.children ?? [])
        .map((c) => c.data)
        .filter(
          (d): d is NonNullable<typeof d> =>
            Boolean(d?.title && !d.stickied && !isLowValueTitle(d.title, subreddit))
        )
        .slice(0, 6)
        .map((d) => ({
          subreddit,
          track,
          title: String(d.title || "").trim(),
          url: d.permalink ? `https://www.reddit.com${d.permalink}` : "",
          snippet: String(d.selftext || "").replace(/\s+/g, " ").trim().slice(0, 300),
          score: d.score,
          numComments: d.num_comments,
          source: "reddit_json" as const,
        }))
        .filter((p) => Boolean(p.url));
      if (items.length > 0) {
        console.log(`[reddit-radar] r/${subreddit}: ${items.length} direkt gönderi (Reddit JSON)`);
        return items;
      }
    }
  } catch {
    // fall through
  }

  // 4. Last-resort fallback: Google News RSS restricted strictly to /comments/ threads,
  //    AND never expose news.google.com redirect links — convert to direct Reddit subreddit search URL!
  try {
    const rssUrl = `https://news.google.com/rss/search?q=site:reddit.com/r/${encodeURIComponent(
      subreddit
    )}/comments+when:7d&hl=en-US&gl=US&ceid=US:en`;
    const res = await fetch(rssUrl, { signal: AbortSignal.timeout(7000) });
    if (!res.ok) return [];
    const xml = await res.text();
    const items = xml.match(/<item>[\s\S]*?<\/item>/g) ?? [];
    const cleaned = items
      .map((item) => {
        const titleMatch = item.match(/<title>([\s\S]*?)<\/title>/);
        const title = decodeXml(titleMatch?.[1] ?? "")
          .replace(/\s*-\s*Reddit$/i, "")
          .replace(/\s*:\s*r\/[a-z0-9_]+$/i, "")
          .trim();
        return {
          subreddit,
          track,
          title,
          url: buildDirectRedditSearchUrl(subreddit, title),
          snippet: "",
          source: "reddit_search_fallback" as const,
        };
      })
      .filter((p) => !isLowValueTitle(p.title, subreddit))
      .slice(0, 5);
    if (cleaned.length > 0) {
      console.log(
        `[reddit-radar] r/${subreddit}: ${cleaned.length} başlık (direkt Reddit arama linki ile)`
      );
    }
    return cleaned;
  } catch {
    return [];
  }
}

async function main() {
  const apiKey = requireGeminiApiKey();
  const model = getOptionalEnv("GEMINI_TEXT_MODEL", DEFAULT_TEXT_MODELS[0])!;
  const studioUrl = getOptionalEnv("STUDIO_PUBLIC_URL");
  const tavilyKey = getOptionalEnv("TAVILY_API_KEY");

  console.log("[reddit-radar] 2 kulvarlı direkt Reddit taraması başlıyor (Uygulama/Indie + Film/Karma)...");

  const [appResults, filmResults] = await Promise.all([
    Promise.all(APP_SUBREDDITS.map((sub) => fetchSubredditPosts(sub, "app_community", tavilyKey))),
    Promise.all(FILM_SUBREDDITS.map((sub) => fetchSubredditPosts(sub, "film_karma", tavilyKey))),
  ]);

  const appPosts = appResults.flat();
  const filmPosts = filmResults.flat();

  if (appPosts.length === 0 && filmPosts.length === 0) {
    console.warn("[reddit-radar] Hiç gönderi alınamadı, çıkılıyor.");
    return;
  }

  console.log(
    `[reddit-radar] Toplanan kaliteli gönderiler: Uygulama/Indie=${appPosts.length}, Film/Dizi=${filmPosts.length}`
  );

  const ai = new GoogleGenAI({ apiKey });
  const prompt = `
You are helping an indie mobile developer (Serif, solo maker of Di-Fi — a clean, ad-free movie & TV picker with Duo Mode, Frame Finder, Scene Finder, Cinema Pharmacy, and Roast Me) build BOTH:
1. Subreddit-specific community standing & comment karma in high-converting app subreddits (r/iosapps, r/androidapps, r/SideProject, r/IndieApps, r/iphone) so Serif meets their strict posting & 9:1 anti-self-promo rules before launching Di-Fi there.
2. Fast organic comment karma in movie/TV subreddits (r/MovieSuggestions, r/ifyoulikeblank, r/tipofmytongue, r/television).

Pick EXACTLY 5 high-value, genuinely comment-worthy posts from the lists below:
- 2 posts with category "app_community" (from APP_POSTS — e.g. r/iosapps, r/androidapps, r/SideProject, r/IndieApps, r/iphone): Pick real feedback requests, indie launches, or genuine app discussions (NEVER generic news, spam, or vague links). Write a thoughtful, specific, peer-to-peer indie dev comment referencing actual details from the title/snippet. ZERO mention of Di-Fi, ZERO links!
- 2 posts with category "karma_boost" (from FILM_POSTS): Pick real people asking for movie/TV recommendations or identifying a movie/scene. Give a spot-on, specific, genuinely helpful answer (with 2-3 exact movie/show titles that match their request!) that earns fast upvotes & comment karma. ZERO mention of Di-Fi!
- 1 post with category "natural_mention" (from EITHER list): Pick the single post where mentioning Di-Fi (or a couples movie picker / frame finder / mood-based movie picker) fits 100% naturally WITHOUT a URL, while STILL answering the OP's question helpfully first. If no post fits naturally, make this a 3rd helpful zero-promo comment instead and set category to "karma_boost".

CRITICAL QUALITY & URL RULES:
- Copy the EXACT "url" string from the chosen item in APP_POSTS / FILM_POSTS. Prefer items where "source" is "pullpush", "reddit_json", or "tavily" (direct /comments/ threads) over "reddit_search_fallback" whenever quality is comparable!
- NEVER pick posts with empty/vague titles, spam, crypto/gambling, or non-relevant hardware ads.
- Replies MUST sound like a real, chill human Reddit user (2–4 casual sentences, specific to OP's actual post, no AI clichés like "Great question!", "As a developer myself...", "Here are some great options:").
- NEVER include URLs or spam.
- Provide a clear, natural Turkish translation ("suggestedReplyTr"), a short Turkish goal label ("goalLabelTr", e.g. "r/iosapps Aktiflik + Karma", "Hızlı Comment Karma", "Doğal Di-Fi Fırsatı"), a 1-sentence Turkish explanation ("whyRelevantTr"), and a 1-sentence Turkish subreddit rule reminder ("ruleTipTr").

ALSO GENERATE "discussionPosts" (EXACTLY 2 zero-promo organic discussion post ideas that Serif can post directly to rapidly earn 30–150+ post & comment karma WITHOUT getting removed):
- Post 1: For a movie/TV subreddit (e.g. "MovieSuggestions", "television", or "movies") — a fresh, engaging, relatable question that sparks lots of comments. ZERO mention of Di-Fi or any app!
- Post 2: For an app/indie subreddit (e.g. "iosapps", "SideProject", or "androidapps") — a thoughtful, genuine community discussion question. ZERO mention of Di-Fi or any link!
- Include "titleEn", short natural "bodyEn" (2–4 casual sentences), full natural Turkish translation "translationTr", and 1-sentence Turkish note "whyWorksTr".

APP_POSTS (for r/iosapps, r/androidapps, r/SideProject, r/IndieApps, r/iphone):
${JSON.stringify(appPosts.slice(0, 24), null, 2)}

FILM_POSTS (for r/MovieSuggestions, r/ifyoulikeblank, r/tipofmytongue, r/television):
${JSON.stringify(filmPosts.slice(0, 24), null, 2)}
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
  const allCollected = [...appPosts, ...filmPosts];
  const opportunities: RedditOpportunity[] = (parsed.picks ?? [])
    .slice(0, 5)
    .map((p, idx) => {
      const cleanSub = String(p.subreddit || "MovieSuggestions").replace(/^r\//i, "").trim();
      const matchedRaw = allCollected.find(
        (raw) =>
          raw.url === p.url ||
          (raw.subreddit.toLowerCase() === cleanSub.toLowerCase() &&
            raw.title.toLowerCase() === String(p.title || "").trim().toLowerCase())
      );
      let safeUrl = matchedRaw?.url || String(p.url || "").trim();
      if (
        !safeUrl ||
        /news\.google\.com/i.test(safeUrl) ||
        !/^https:\/\/(www\.)?reddit\.com\//i.test(safeUrl)
      ) {
        safeUrl = buildDirectRedditSearchUrl(cleanSub, p.title || cleanSub);
      }
      return {
        ...p,
        subreddit: cleanSub,
        url: safeUrl,
        id: `reddit-${Date.now()}-${idx + 1}`,
        foundAt: now,
      };
    });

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
