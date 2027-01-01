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
  createdUtc?: number;
  source: "pullpush" | "reddit_json" | "tavily" | "reddit_search_fallback";
}

// Developer & App Launch Subreddits (PRIMARY FOCUS — min 10 opportunities per scan)
const APP_SUBREDDITS = [
  "iosapps",
  "androidapps",
  "SideProject",
  "IndieApps",
  "AppHookup",
  "IMadeThis",
  "reactnative",
  "alphaandbetausers",
  "iphone",
];

// Film & TV Subreddits (SECONDARY — fast karma & natural movie-picker mentions)
const FILM_SUBREDDITS = [
  "MovieSuggestions",
  "ifyoulikeblank",
  "tipofmytongue",
  "television",
];

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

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
    clean.includes("mod announcement") ||
    clean.includes("rules update")
  ) {
    return true;
  }
  return false;
}

function isDirectRedditCommentUrl(url: string): boolean {
  return /^https:\/\/(www\.|old\.)?reddit\.com\/r\/[^/]+\/comments\/[a-z0-9]+/i.test(
    String(url || "").trim()
  );
}

function normalizeRedditUrl(url: string): string {
  return String(url || "")
    .trim()
    .toLowerCase()
    .replace(/\?.*$/, "")
    .replace(/\/+$/, "");
}

async function fetchFromPullpush(
  subreddit: string,
  track: "app_community" | "film_karma"
): Promise<RawRedditPost[]> {
  const url = `https://api.pullpush.io/reddit/search/submission/?subreddit=${encodeURIComponent(
    subreddit
  )}&size=35&sort=desc&sort_type=created_utc`;

  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const res = await fetch(url, {
        signal: AbortSignal.timeout(12000),
        headers: {
          "User-Agent": "DiFiGrowthRadar/4.1 (read-only)",
          Accept: "application/json",
        },
      });
      if (res.status === 429 && attempt === 1) {
        console.warn(`[reddit-radar] Pullpush 429 (r/${subreddit}), 4 sn beklenip tekrar deneniyor...`);
        await sleep(4000);
        continue;
      }
      if (!res.ok) return [];

      const json = (await res.json()) as {
        data?: Array<{
          id?: string;
          title?: string;
          selftext?: string;
          permalink?: string;
          score?: number;
          num_comments?: number;
          created_utc?: number;
          author?: string;
          stickied?: boolean;
          over_18?: boolean;
          locked?: boolean;
          archived?: boolean;
          removed_by_category?: string | null;
          is_robot_indexable?: boolean;
        }>;
      };

      const nowSec = Math.floor(Date.now() / 1000);
      const maxAgeSec = 4 * 86400; // last 4 days max

      const items = (json.data ?? [])
        .filter((d) => {
          if (!d?.title || !d.id) return false;
          // STRICT ALIVE CHECK: eliminates the ~60% AutoMod/mod-removed posts!
          if (d.removed_by_category) return false;
          if (d.is_robot_indexable === false) return false;
          if (d.stickied || d.over_18 || d.locked || d.archived) return false;
          if (!d.author || d.author === "AutoModerator" || d.author === "[deleted]") return false;
          const body = String(d.selftext || "").trim();
          if (body === "[removed]" || body === "[deleted]") return false;
          if (d.created_utc && nowSec - d.created_utc > maxAgeSec) return false;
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
            createdUtc: typeof d.created_utc === "number" ? d.created_utc : undefined,
            source: "pullpush" as const,
          };
        })
        .filter((p) => isDirectRedditCommentUrl(p.url));

      // Strongly prioritize posts that have survived AutoMod (comments >= 1 or score >= 2) and are fresh!
      items.sort((a, b) => {
        const ageHoursA = a.createdUtc ? Math.max(0.2, (nowSec - a.createdUtc) / 3600) : 24;
        const ageHoursB = b.createdUtc ? Math.max(0.2, (nowSec - b.createdUtc) / 3600) : 24;
        const survivedA = (a.numComments ?? 0) >= 1 || (a.score ?? 0) >= 2 ? 20 : 0;
        const survivedB = (b.numComments ?? 0) >= 1 || (b.score ?? 0) >= 2 ? 20 : 0;
        const freshA = ageHoursA <= 6 ? 12 : ageHoursA <= 24 ? 6 : 0;
        const freshB = ageHoursB <= 6 ? 12 : ageHoursB <= 24 ? 6 : 0;
        const scoreA =
          survivedA +
          freshA +
          Math.min(15, (a.numComments ?? 0) * 2) +
          Math.min(12, a.score ?? 0) +
          (a.title.includes("?") ? 6 : 0) +
          (a.snippet.length > 40 ? 5 : 0);
        const scoreB =
          survivedB +
          freshB +
          Math.min(15, (b.numComments ?? 0) * 2) +
          Math.min(12, b.score ?? 0) +
          (b.title.includes("?") ? 6 : 0) +
          (b.snippet.length > 40 ? 5 : 0);
        return scoreB - scoreA;
      });

      return items.slice(0, 6);
    } catch {
      if (attempt === 1) await sleep(1500);
    }
  }
  return [];
}

async function fetchFromArcticShift(
  subreddit: string,
  track: "app_community" | "film_karma"
): Promise<RawRedditPost[]> {
  try {
    const url = `https://arctic-shift.photon-reddit.com/api/posts/search?subreddit=${encodeURIComponent(
      subreddit
    )}&limit=30&sort=desc`;
    const res = await fetch(url, {
      signal: AbortSignal.timeout(8000),
      headers: { "User-Agent": "DiFiGrowthRadar/4.1", Accept: "application/json" },
    });
    if (!res.ok) return [];
    const json = (await res.json()) as { data?: Array<any> };
    return (json.data ?? [])
      .filter((d) => {
        if (!d?.title || !d.id) return false;
        if (d.removed_by_category || d.is_robot_indexable === false) return false;
        if (d.stickied || d.over_18 || d.locked || d.archived) return false;
        if (!d.author || d.author === "AutoModerator" || d.author === "[deleted]") return false;
        if (isLowValueTitle(d.title, subreddit)) return false;
        return true;
      })
      .map((d) => ({
        subreddit,
        track,
        title: String(d.title || "").trim(),
        url: d.permalink
          ? `https://www.reddit.com${d.permalink.startsWith("/") ? "" : "/"}${d.permalink}`
          : `https://www.reddit.com/r/${subreddit}/comments/${d.id}/`,
        snippet: String(d.selftext || "").replace(/\s+/g, " ").trim().slice(0, 320),
        score: typeof d.score === "number" ? d.score : 1,
        numComments: typeof d.num_comments === "number" ? d.num_comments : 0,
        createdUtc: typeof d.created_utc === "number" ? d.created_utc : undefined,
        source: "pullpush" as const,
      }))
      .filter((p) => isDirectRedditCommentUrl(p.url))
      .slice(0, 6);
  } catch {
    return [];
  }
}

/**
 * Batched Tavily search: fetches 15-20 live, unremoved direct Reddit /comments/ threads
 * for an entire track (all dev subreddits OR all film subreddits) in ONLY 1 API call!
 * (2 calls/run stays well under Tavily's 1,000 FREE monthly credits!)
 */
async function fetchTrackViaTavilyBatch(
  subs: string[],
  track: "app_community" | "film_karma",
  tavilyKey: string
): Promise<RawRedditPost[]> {
  try {
    const subQuery = subs.map((s) => `site:reddit.com/r/${s}/comments`).join(" OR ");
    const topicHint =
      track === "app_community"
        ? "app feedback launch built made indie"
        : "movie film show recommend suggestion";
    const res = await fetch("https://api.tavily.com/search", {
      method: "POST",
      signal: AbortSignal.timeout(12000),
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        api_key: tavilyKey,
        query: `(${subQuery}) ${topicHint}`,
        search_depth: "basic",
        days: 7,
        max_results: 20,
      }),
    });
    if (!res.ok) return [];
    const data = (await res.json()) as {
      results?: Array<{ title?: string; url?: string; content?: string }>;
    };
    const items: RawRedditPost[] = [];
    for (const r of data.results ?? []) {
      const url = String(r.url || "").trim();
      if (!isDirectRedditCommentUrl(url)) continue;
      const subMatch = url.match(/reddit\.com\/r\/([^/]+)\/comments\//i);
      const sub = subMatch?.[1] || subs[0];
      const title = String(r.title || "")
        .replace(/\s*:\s*r\/[a-z0-9_]+$/i, "")
        .replace(/\s*-\s*Reddit$/i, "")
        .trim();
      if (isLowValueTitle(title, sub)) continue;
      items.push({
        subreddit: sub,
        track,
        title,
        url,
        snippet: String(r.content || "").replace(/\s+/g, " ").trim().slice(0, 320),
        source: "tavily",
      });
    }
    if (items.length > 0) {
      console.log(`[reddit-radar] Tavily toplu tarama (${track}): ${items.length} direkt canlı gönderi`);
    }
    return items;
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
        days: 5,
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
  // 1. Primary: Pullpush with strict removed_by_category & is_robot_indexable filtering (100% direct /comments/ URLs)
  const pullpushItems = await fetchFromPullpush(subreddit, track);
  if (pullpushItems.length > 0) {
    console.log(
      `[reddit-radar] r/${subreddit}: ${pullpushItems.length} direkt canlı gönderi (Pullpush)`
    );
    return pullpushItems;
  }

  // 2. Optional: Tavily Search if configured (100% direct /comments/ URLs, zero 429s)
  if (tavilyKey) {
    const tavilyItems = await fetchFromTavily(subreddit, track, tavilyKey);
    if (tavilyItems.length > 0) {
      console.log(`[reddit-radar] r/${subreddit}: ${tavilyItems.length} direkt gönderi (Tavily)`);
      return tavilyItems;
    }
  }

  // 3. Secondary: Arctic Shift Reddit Archive (100% direct /comments/ URLs)
  const arcticItems = await fetchFromArcticShift(subreddit, track);
  if (arcticItems.length > 0) {
    console.log(`[reddit-radar] r/${subreddit}: ${arcticItems.length} direkt canlı gönderi (Arctic Shift)`);
    return arcticItems;
  }

  // 4. Tertiary: Reddit public JSON API (100% direct /comments/ URLs)
  try {
    const jsonUrl = `https://www.reddit.com/r/${subreddit}/hot.json?limit=12`;
    const res = await fetch(jsonUrl, {
      signal: AbortSignal.timeout(6000),
      headers: {
        "User-Agent": "script:difi-growth-radar:v4.1 (read-only community monitor)",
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
              locked?: boolean;
              archived?: boolean;
              removed_by_category?: string | null;
              score?: number;
              num_comments?: number;
              created_utc?: number;
            };
          }>;
        };
      };
      const items = (json.data?.children ?? [])
        .map((c) => c.data)
        .filter(
          (d): d is NonNullable<typeof d> =>
            Boolean(
              d?.title &&
                !d.stickied &&
                !d.locked &&
                !d.archived &&
                !d.removed_by_category &&
                !isLowValueTitle(d.title, subreddit)
            )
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
          createdUtc: d.created_utc,
          source: "reddit_json" as const,
        }))
        .filter((p) => isDirectRedditCommentUrl(p.url));
      if (items.length > 0) {
        console.log(`[reddit-radar] r/${subreddit}: ${items.length} direkt canlı gönderi (Reddit JSON)`);
        return items;
      }
    }
  } catch {
    // fall through
  }

  // NEVER return /search/?q=... fallback URLs — return empty so we only show real direct post links!
  console.warn(`[reddit-radar] r/${subreddit}: direkt gönderi alınamadı, arama linki üretilmeden atlandı.`);
  return [];
}

async function fetchBatch(
  subs: string[],
  track: "app_community" | "film_karma",
  tavilyKey?: string
): Promise<RawRedditPost[]> {
  const out: RawRedditPost[] = [];
  // Sequential with 1.4s spacing so Pullpush NEVER returns HTTP 429 on fresh GitHub Actions IPs
  for (let i = 0; i < subs.length; i++) {
    const items = await fetchSubredditPosts(subs[i], track, tavilyKey);
    out.push(...items);
    if (i + 1 < subs.length) {
      await sleep(1400);
    }
  }
  return out;
}

/**
 * Live-verify direct Reddit post URLs via reddit.com/oembed:
 * returns false if the post was deleted/banned/private (404/403 or [deleted] author).
 */
async function verifyPostAliveViaOembed(url: string): Promise<boolean> {
  if (!/reddit\.com\/r\/[^/]+\/comments\//i.test(url)) return true;
  try {
    const res = await fetch(
      `https://www.reddit.com/oembed?url=${encodeURIComponent(url)}`,
      { signal: AbortSignal.timeout(5000) }
    );
    if (res.status === 404 || res.status === 403 || res.status === 410) {
      return false;
    }
    if (!res.ok) return true; // rate-limit/transient -> keep
    const data = (await res.json()) as { author_name?: string; html?: string };
    const author = String(data.author_name || "").trim().toLowerCase();
    if (author === "[deleted]" || author === "deleted") return false;
    return true;
  } catch {
    return true; // network timeout -> keep rather than falsely drop
  }
}

async function main() {
  const apiKey = requireGeminiApiKey();
  const model = getOptionalEnv("GEMINI_TEXT_MODEL", DEFAULT_TEXT_MODELS[0])!;
  const studioUrl = getOptionalEnv("STUDIO_PUBLIC_URL");
  const tavilyKey = getOptionalEnv("TAVILY_API_KEY");

  console.log(
    "[reddit-radar] Geliştirici öncelikli + silinmemiş canlı Reddit taraması başlıyor..."
  );

  let appPosts: RawRedditPost[] = [];
  let filmPosts: RawRedditPost[] = [];

  // Fast 2-call Tavily primary tier when TAVILY_API_KEY is configured (100% direct /comments/ URLs, zero 429s!)
  if (tavilyKey) {
    const [tApp, tFilm] = await Promise.all([
      fetchTrackViaTavilyBatch(APP_SUBREDDITS, "app_community", tavilyKey),
      fetchTrackViaTavilyBatch(FILM_SUBREDDITS, "film_karma", tavilyKey),
    ]);
    appPosts = tApp;
    filmPosts = tFilm;
  }

  // Fallback / supplement via Pullpush + Arctic Shift + Reddit JSON when Tavily isn't configured or returned few items
  if (appPosts.length < 10) {
    const extraApp = await fetchBatch(APP_SUBREDDITS, "app_community");
    appPosts = [...appPosts, ...extraApp];
  }
  if (filmPosts.length < 5) {
    const extraFilm = await fetchBatch(FILM_SUBREDDITS, "film_karma");
    filmPosts = [...filmPosts, ...extraFilm];
  }

  if (appPosts.length === 0 && filmPosts.length === 0) {
    console.warn("[reddit-radar] Hiç direkt gönderi alınamadı (Pullpush/Arctic Shift geçici yoğun).");
    if (process.env.GITHUB_EVENT_NAME === "workflow_dispatch") {
      await sendTelegramMessage(
        `⚠️ <b>Reddit Taraması Geçici Yoğunluğa Takıldı</b>\n` +
          `Pullpush ve Arctic Shift şu an yanıt vermediği için yeni direkt link çekilemedi (eski fırsatlar korundu).\n` +
          `<i>Kalıcı %100 çözüm: Ücretsiz tavily.com anahtarını GitHub Secrets'a <code>TAVILY_API_KEY</code> olarak eklemen yeterli.</i>`,
        { parseMode: "HTML", topic: "reddit" }
      );
    }
    return;
  }

  // Exclude URLs we already have in state so every 2-hour scan brings FRESH opportunities!
  const existingState = readStudioState();
  const existingUrlSet = new Set(
    (existingState.redditOpportunities ?? []).map((o) => normalizeRedditUrl(o.url))
  );

  const freshAppPosts = appPosts.filter((p) => !existingUrlSet.has(normalizeRedditUrl(p.url)));
  const freshFilmPosts = filmPosts.filter((p) => !existingUrlSet.has(normalizeRedditUrl(p.url)));

  const candidateAppPosts = freshAppPosts.length >= 10 ? freshAppPosts : appPosts;
  const candidateFilmPosts = freshFilmPosts.length >= 5 ? freshFilmPosts : filmPosts;

  console.log(
    `[reddit-radar] Silinmemiş canlı adaylar: Geliştirici/Uygulama=${candidateAppPosts.length}, Film/Dizi=${candidateFilmPosts.length}`
  );

  const ai = new GoogleGenAI({ apiKey });
  const prompt = `
You are helping an indie mobile developer (Serif, solo maker of Di-Fi — a clean, ad-free iOS & Android movie/TV picker with Duo Mode, Frame Finder, Scene Finder, Cinema Pharmacy, and Roast Me) grow his Reddit developer standing so he can launch Di-Fi across major developer & app subreddits WITHOUT getting posts removed by AutoMod or 9:1 self-promo rules.

PRIMARY PRIORITY — DEVELOPER & APP SUBREDDITS (MINIMUM 10 PICKS!):
Pick EXACTLY 15 high-value, alive, genuinely comment-worthy posts from the lists below:
- **10 posts with category "app_community" (from APP_POSTS):**
  Spread across as many DIFFERENT developer/app subreddits as available (r/iosapps, r/androidapps, r/SideProject, r/IndieApps, r/AppHookup, r/IMadeThis, r/reactnative, r/alphaandbetausers, r/iphone).
  Pick real indie app launches, feedback requests, UI/UX showcases, solo-dev lessons, or mobile engineering questions.
  Write a genuinely thoughtful, specific, peer-to-peer indie dev comment referencing actual concrete details from OP's title/snippet (e.g. a specific feature, onboarding detail, performance/design question).
  ZERO mention of Di-Fi, ZERO links! Every comment here directly builds subreddit history & karma needed to safely post Di-Fi later.
- **3 posts with category "karma_boost" (from FILM_POSTS):**
  Pick real people asking for movie/TV recommendations or identifying a movie/scene. Give a spot-on, specific, genuinely helpful answer (with 2-3 exact movie/show titles that match their request!) that earns fast upvotes & comment karma. ZERO mention of Di-Fi!
- **2 posts with category "natural_mention" (from EITHER list, preferring FILM_POSTS):**
  Pick posts where mentioning a couples/mood movie picker or Di-Fi fits 100% naturally WITHOUT any URL, while STILL answering the OP's question helpfully first. If fewer than 2 posts fit naturally, turn the remainder into pure helpful zero-promo "karma_boost" or "app_community" comments instead!

CRITICAL QUALITY & URL RULES:
- Copy the EXACT "url" string from the chosen item in APP_POSTS / FILM_POSTS. Never modify or invent URLs.
- Prefer items where "source" is "pullpush", "reddit_json", or "tavily" (direct /comments/ threads) over "reddit_search_fallback".
- NEVER pick posts with empty/vague titles, spam, crypto scams, or deleted content.
- Replies MUST sound like a real, chill human Reddit user (2–4 casual sentences, specific to OP's actual post, no AI clichés like "Great question!", "As a developer myself...", "Here are some great options:").
- NEVER include URLs or spam.
- Provide a natural, clean Turkish translation ("suggestedReplyTr"), a short Turkish goal label ("goalLabelTr", e.g. "r/iosapps Geliştirici Aktifliği", "r/SideProject Destek + Karma", "Hızlı Film Karması", "Doğal Di-Fi Fırsatı"), a 1-sentence Turkish explanation ("whyRelevantTr"), and a 1-sentence Turkish anti-removal rule tip ("ruleTipTr").

ALSO GENERATE "discussionPosts" (EXACTLY 2 zero-promo organic discussion post ideas that Serif can post directly to rapidly earn 30–150+ post & comment karma WITHOUT getting removed):
- Post 1: For a developer/app subreddit (e.g. "iosapps", "SideProject", "androidapps", or "IndieApps") — a thoughtful, genuine community discussion question that indie devs & app fans love replying to. ZERO mention of Di-Fi or any link!
- Post 2: For a movie/TV subreddit (e.g. "MovieSuggestions" or "television") — an engaging, relatable question that sparks lots of comments. ZERO mention of Di-Fi or any app!
- Include "titleEn", short natural "bodyEn" (2–4 casual sentences), full natural Turkish translation "translationTr", and 1-sentence Turkish note "whyWorksTr".

APP_POSTS (DEVELOPER & APP SUBREDDITS — pick 10 from here!):
${JSON.stringify(candidateAppPosts.slice(0, 42), null, 2)}

FILM_POSTS (MOVIE & TV SUBREDDITS — pick 5 from here!):
${JSON.stringify(candidateFilmPosts.slice(0, 22), null, 2)}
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

  const nowIso = new Date().toISOString();
  const allCollected = [...appPosts, ...filmPosts];

  const mappedPicks: RedditOpportunity[] = (parsed.picks ?? [])
    .slice(0, 16)
    .map((p, idx) => {
      const cleanSub = String(p.subreddit || "iosapps").replace(/^r\//i, "").trim();
      const matchedRaw = allCollected.find(
        (raw) =>
          normalizeRedditUrl(raw.url) === normalizeRedditUrl(p.url) ||
          (raw.subreddit.toLowerCase() === cleanSub.toLowerCase() &&
            raw.title.toLowerCase() === String(p.title || "").trim().toLowerCase())
      );
      const safeUrl = matchedRaw?.url || String(p.url || "").trim();
      if (!isDirectRedditCommentUrl(safeUrl)) {
        return null;
      }
      return {
        ...p,
        subreddit: cleanSub,
        url: safeUrl,
        createdUtc: matchedRaw?.createdUtc,
        score: matchedRaw?.score,
        numComments: matchedRaw?.numComments,
        id: `reddit-${Date.now()}-${idx + 1}`,
        foundAt: nowIso,
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  // Live oEmbed check on final picks to drop any deleted/banned thread
  const aliveChecks = await Promise.all(
    mappedPicks.map(async (item) => ({
      item,
      alive: await verifyPostAliveViaOembed(item.url),
    }))
  );
  const newVerified = aliveChecks.filter((x) => x.alive).map((x) => x.item);
  const droppedCount = mappedPicks.length - newVerified.length;
  if (droppedCount > 0) {
    console.log(`[reddit-radar] Canlı doğrulamada ${droppedCount} silinmiş gönderi elendi.`);
  }

  // Rolling merge: keep newest verified posts on top + retain recent (<36h) non-duplicate posts up to 24 total
  const cutoffMs = Date.now() - 36 * 3600 * 1000;
  const seenUrls = new Set<string>();
  const mergedOpportunities: RedditOpportunity[] = [];

  for (const item of [...newVerified, ...(existingState.redditOpportunities ?? [])]) {
    if (!isDirectRedditCommentUrl(item.url)) continue;
    const key = normalizeRedditUrl(item.url);
    if (!key || seenUrls.has(key)) continue;
    const foundMs = Date.parse(item.foundAt || "");
    if (Number.isFinite(foundMs) && foundMs < cutoffMs) continue;
    seenUrls.add(key);
    mergedOpportunities.push(item);
    if (mergedOpportunities.length >= 24) break;
  }

  // Sort app_community first when recency is close, or keep newest first
  const devCount = mergedOpportunities.filter((o) => o.category === "app_community").length;
  const filmCount = mergedOpportunities.length - devCount;

  const discussionPosts: RedditDiscussionPost[] = (parsed.discussionPosts ?? [])
    .slice(0, 2)
    .map((dp, idx) => {
      const cleanSub = String(dp.subreddit || "iosapps").replace(/^r\//i, "").trim();
      return {
        ...dp,
        subreddit: cleanSub,
        submitUrl: `https://www.reddit.com/r/${encodeURIComponent(cleanSub)}/submit`,
        id: `rpost-${Date.now()}-${idx + 1}`,
        foundAt: nowIso,
      };
    });

  const state = readStudioState();
  state.redditOpportunities = mergedOpportunities;
  if (discussionPosts.length > 0) {
    state.redditDiscussionPosts = discussionPosts;
  }
  writeStudioState(state);

  console.log(
    `[reddit-radar] ${newVerified.length} yeni + toplam ${mergedOpportunities.length} canlı fırsat kaydedildi (Geliştirici/Uygulama: ${devCount}, Film/Dizi: ${filmCount}).`
  );

  // Send Telegram digest twice a day (10:00 TR = 07 UTC, 18:00 TR = 15 UTC) or on manual dispatch
  const utcHour = new Date().getUTCHours();
  const isManualRun =
    process.env.GITHUB_EVENT_NAME === "workflow_dispatch" || !process.env.GITHUB_ACTIONS;
  const shouldNotifyTelegram = isManualRun || utcHour === 7 || utcHour === 15;

  if (shouldNotifyTelegram && newVerified.length > 0) {
    const esc = (s: string) =>
      String(s || "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;");

    const topDev = newVerified.filter((o) => o.category === "app_community").slice(0, 4);
    const topFilm = newVerified.filter((o) => o.category !== "app_community").slice(0, 2);
    const previewList = [...topDev, ...topFilm];

    const lines = previewList.map((o, i) => {
      const icon = o.category === "app_community" ? "📱" : o.category === "natural_mention" ? "🎯" : "⚡";
      return (
        `<b>${i + 1}) ${icon} r/${esc(o.subreddit)}</b>\n` +
        `📌 ${esc(o.title.slice(0, 95))}\n` +
        `🔗 ${esc(o.url)}`
      );
    });

    const msg =
      `🧭 <b>Reddit Geliştirici &amp; Film Radarı Güncellendi</b>\n` +
      `📱 <b>${devCount} Geliştirici/Uygulama</b> · 🎬 <b>${filmCount} Film/Dizi</b> canlı fırsat panelde hazır (silinmiş gönderiler elendi).\n\n` +
      lines.join("\n\n") +
      `\n\n<i>Tüm hazır EN/TR cevapları ve tek tıkla kopyalama için paneli aç.</i>`;

    await sendTelegramMessage(msg, {
      parseMode: "HTML",
      topic: "reddit",
      buttons: studioUrl ? [{ text: "📱 Panelde Aç & Yorum At", url: studioUrl }] : undefined,
    });
  }
}

main().catch((err) => {
  console.error("[reddit-radar] Hata:", err);
  process.exit(1);
});
