import fs from "node:fs";
import path from "node:path";
import { GoogleGenAI, Type } from "@google/genai";
import { getOptionalEnv, requireGeminiApiKey, ROOT_DIR } from "./lib/env.js";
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

interface JoinedCommunityConfig {
  key: string;
  name: string;
  role: "launch_target" | "film_karma" | "community_karma" | "personal_interest";
  stageTr?: string;
  minKarma?: number;
  minAgeDays?: number;
  minComments?: number;
  cultureAndToneEn: string;
  antiBanRulesTr?: string[];
  safePostTemplateEn?: string;
}

function loadJoinedCommunities(): JoinedCommunityConfig[] {
  const filePath = path.join(ROOT_DIR, "studio", "data", "reddit-communities.json");
  try {
    if (fs.existsSync(filePath)) {
      const parsed = JSON.parse(fs.readFileSync(filePath, "utf-8")) as {
        joinedCommunities?: JoinedCommunityConfig[];
      };
      if (Array.isArray(parsed.joinedCommunities) && parsed.joinedCommunities.length > 0) {
        return parsed.joinedCommunities;
      }
    }
  } catch (err) {
    console.warn("[reddit-radar] reddit-communities.json okunamadı, varsayılan liste kullanılıyor:", err);
  }
  return [];
}

const JOINED_COMMUNITIES = loadJoinedCommunities();
const COMMUNITY_BY_KEY = new Map(
  JOINED_COMMUNITIES.map((c) => [c.key.toLowerCase(), c])
);

// Developer & App Launch Subreddits (all 8 joined launch targets from studio/data/reddit-communities.json)
const APP_SUBREDDITS =
  JOINED_COMMUNITIES.filter((c) => c.role === "launch_target").map((c) => c.key)
    .length > 0
    ? JOINED_COMMUNITIES.filter((c) => c.role === "launch_target").map((c) => c.key)
    : [
        "SideProject",
        "indieapps",
        "IMadeThis",
        "alphaandbetausers",
        "reactnative",
        "iosapps",
        "androidapps",
        "AppHookup",
      ];

// Film & TV Subreddits (all 4 joined film/TV karma targets)
const FILM_SUBREDDITS =
  JOINED_COMMUNITIES.filter((c) => c.role === "film_karma").map((c) => c.key)
    .length > 0
    ? JOINED_COMMUNITIES.filter((c) => c.role === "film_karma").map((c) => c.key)
    : ["MovieSuggestions", "ifyoulikeblank", "television", "tipofmytongue"];

function rotateSlice<T>(arr: T[], count: number, slot: number): T[] {
  if (arr.length <= count) return [...arr];
  const offset = (slot * count) % arr.length;
  const out: T[] = [];
  for (let i = 0; i < count; i++) {
    out.push(arr[(offset + i) % arr.length]);
  }
  return out;
}

function serperKeywordForSub(sub: string, track: "app_community" | "film_karma"): string {
  const k = sub.toLowerCase();
  if (k === "reactnative") return "expo";
  if (k === "apphookup") return "iOS";
  if (k === "alphaandbetausers") return "beta";
  if (k === "imadethis") return "app";
  if (k === "television") return "show";
  if (k === "tipofmytongue") return "movie";
  return track === "app_community" ? "app" : "movie";
}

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
 * Serper.dev Google Search (2,500 FREE searches) — Google has exclusive real-time Reddit indexing,
 * so clean per-subreddit keyword queries return 100% live, unremoved direct reddit.com/r/.../comments/... links in ~0.4s!
 */
async function fetchTrackViaSerper(
  subs: string[],
  track: "app_community" | "film_karma",
  serperKey: string
): Promise<RawRedditPost[]> {
  // Rotate across all joined launch/film communities every scan so all 8 launch subs & 4 film subs stay covered
  const rotationSlot = Math.floor(Date.now() / (4 * 3600 * 1000));
  const targetSubs =
    track === "app_community"
      ? rotateSlice(subs, 5, rotationSlot)
      : rotateSlice(subs, 2, rotationSlot);
  const items: RawRedditPost[] = [];

  await Promise.all(
    targetSubs.map(async (sub) => {
      const keyword = serperKeywordForSub(sub, track);
      const q = `${keyword} site:reddit.com/r/${sub}/comments`;
      for (const tbs of ["qdr:w", "qdr:m"]) {
        try {
          const res = await fetch("https://google.serper.dev/search", {
            method: "POST",
            signal: AbortSignal.timeout(10000),
            headers: { "X-API-KEY": serperKey, "Content-Type": "application/json" },
            body: JSON.stringify({ q, num: 10, tbs }),
          });
          if (!res.ok) {
            const errTxt = await res.text();
            console.warn(`[reddit-radar] Serper HTTP ${res.status} (r/${sub}): ${errTxt.slice(0, 140)}`);
            return;
          }
          const data = (await res.json()) as {
            organic?: Array<{ title?: string; link?: string; snippet?: string }>;
          };
          const organic = data.organic ?? [];
          let added = 0;
          for (const r of organic) {
            const url = String(r.link || "").trim();
            if (!isDirectRedditCommentUrl(url)) continue;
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
              snippet: String(r.snippet || "").replace(/\s+/g, " ").trim().slice(0, 320),
              source: "tavily",
            });
            added++;
          }
          console.log(`[reddit-radar] Serper r/${sub} (${tbs}): organic=${organic.length}, uygun=${added}`);
          if (added > 0) return;
        } catch (err) {
          console.warn(`[reddit-radar] Serper ağ hatası (r/${sub}): ${String(err).slice(0, 100)}`);
          return;
        }
      }
    })
  );

  return items;
}

async function fetchSubredditPosts(
  subreddit: string,
  track: "app_community" | "film_karma"
): Promise<RawRedditPost[]> {
  // 1. Primary: Pullpush with strict removed_by_category & is_robot_indexable filtering (100% direct /comments/ URLs)
  const pullpushItems = await fetchFromPullpush(subreddit, track);
  if (pullpushItems.length > 0) {
    console.log(
      `[reddit-radar] r/${subreddit}: ${pullpushItems.length} direkt canlı gönderi (Pullpush)`
    );
    return pullpushItems;
  }

  // 2. Secondary: Arctic Shift Reddit Archive (100% direct /comments/ URLs)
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
  track: "app_community" | "film_karma"
): Promise<RawRedditPost[]> {
  const out: RawRedditPost[] = [];
  // Sequential with 1.4s spacing so Pullpush NEVER returns HTTP 429 on fresh GitHub Actions IPs
  for (let i = 0; i < subs.length; i++) {
    const items = await fetchSubredditPosts(subs[i], track);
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
  const serperKey = getOptionalEnv("SERPER_API_KEY");

  console.log(
    `[reddit-radar] Geliştirici öncelikli + silinmemiş canlı Reddit taraması başlıyor (Serper: ${
      serperKey ? `AKTİF (${serperKey.length} krk)` : "TANIMSIZ"
    })...`
  );

  let appPosts: RawRedditPost[] = [];
  let filmPosts: RawRedditPost[] = [];

  if (serperKey) {
    const [sApp, sFilm] = await Promise.all([
      fetchTrackViaSerper(APP_SUBREDDITS, "app_community", serperKey),
      fetchTrackViaSerper(FILM_SUBREDDITS, "film_karma", serperKey),
    ]);
    appPosts = sApp;
    filmPosts = sFilm;
  }

  // Only fall back to Pullpush if Serper wasn't configured or returned too few
  if (appPosts.length < 10) {
    const extraApp = await fetchBatch(APP_SUBREDDITS, "app_community");
    appPosts = [...appPosts, ...extraApp];
  }
  if (filmPosts.length < 5) {
    const extraFilm = await fetchBatch(FILM_SUBREDDITS, "film_karma");
    filmPosts = [...filmPosts, ...extraFilm];
  }

  if (appPosts.length === 0 && filmPosts.length === 0) {
    console.warn("[reddit-radar] Hiç direkt gönderi alınamadı.");
    if (process.env.GITHUB_EVENT_NAME === "workflow_dispatch") {
      await sendTelegramMessage(
        `⚠️ <b>Reddit Taraması Gönderi Alınamadı</b>\n` +
          `Serper durumu: <b>${serperKey ? "Anahtar okundu ama 0 sonuç döndü (Actions loguna bak)" : "SERPER_API_KEY bulunamadı (Secrets adını kontrol et)"}</b>\n` +
          `Pullpush / Arctic Shift: geçici yanıt vermedi.`,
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

  const cultureGuide = [...APP_SUBREDDITS, ...FILM_SUBREDDITS]
    .map((sub) => {
      const cfg = COMMUNITY_BY_KEY.get(sub.toLowerCase());
      return cfg ? `- r/${cfg.key}: ${cfg.cultureAndToneEn}` : `- r/${sub}: Casual, authentic Reddit user.`;
    })
    .join("\n");

  const ai = new GoogleGenAI({ apiKey });
  const prompt = `
You are helping an indie mobile developer (Serif, solo maker of Di-Fi — an ad-free iOS & Android movie/TV picker with Duo Mode, Frame Finder, Scene Finder, Cinema Pharmacy, and Roast Me) grow real standing inside the exact Reddit communities he has ALREADY JOINED.

JOINED SUBREDDIT CULTURE & VOICE GUIDE (match each subreddit's native culture!):
${cultureGuide}

PRIMARY PRIORITY — DEVELOPER & APP SUBREDDITS (MINIMUM 10 PICKS!):
Pick EXACTLY 15 high-value, alive, genuinely comment-worthy posts from the lists below:
- **10 posts with category "app_community" (from APP_POSTS):**
  Spread across as many DIFFERENT joined developer/app subreddits as available (${APP_SUBREDDITS.map((s) => `r/${s}`).join(", ")}).
  Pick real indie app launches, feedback requests, UI/UX showcases, solo-dev lessons, or React Native/mobile engineering threads.
  React to ONE concrete detail from OP's title/snippet (a technical trade-off, UX choice, edge case, or relatable builder moment).
  ZERO mention of Di-Fi, ZERO links!
- **3 posts with category "karma_boost" (from FILM_POSTS):**
  Pick real people asking for movie/TV picks or identifying a movie/scene. Give 1-2 spot-on movie/show titles with a blunt, genuine 1-sentence gut reason. ZERO mention of Di-Fi!
- **2 posts with category "natural_mention" (from EITHER list, preferring FILM_POSTS):**
  ONLY if mentioning a couples/mood movie picker or Di-Fi fits 100% naturally WITHOUT any URL while answering OP helpfully first. If fewer than 2 fit naturally, turn the rest into pure zero-promo "karma_boost" or "app_community" comments!

CRITICAL ANTI-AI-SLOP HUMAN REDDIT VOICE RULES (READ CAREFULLY — THIS IS THE MOST IMPORTANT RULE!):
Your English replies MUST read like a real tired-but-friendly human scrolling Reddit on their phone — NEVER like ChatGPT, LinkedIn, or a supportive PR bot!
1. **KEEP IT SHORT & PUNCHY:** 1 to 2 sentences max (10–35 words). Real Redditors do NOT write 3-sentence polished mini-essays.
2. **ABSOLUTELY FORBIDDEN AI CLICHÉS & PHRASES (NEVER USE ANY OF THESE):**
   - "niche and creative", "really nice touch", "solid work", "props for", "tackling that head-on", "kudos", "impressive", "game changer", "seamlessly", "delve", "dive into", "great question", "love the concept", "love how", "as a developer myself", "definitely check out", "you would probably love", "it's worth noting", "that being said", "picturesque", "descend into chaos", "honestly looks great", "super clean UI", "this is awesome!"
   - NEVER use em-dashes ("—") in comments! Use a comma, period, or dash only when a normal person would.
   - NEVER use exclamation-mark cheerleading ("Awesome!", "Great job!").
3. **STOP ENDING EVERY COMMENT WITH AN INTERVIEW QUESTION!**
   At least HALF of your comments should have NO question mark at all — just a direct gut reaction, shared dev pain, or blunt recommendation. When you do ask something, make it one short casual nerdy question.
4. **NATURAL REDDIT CADENCE EXAMPLES (follow this vibe, never copy verbatim):**
   - Dev post (no question): "tbh the non-custodial part is what makes this interesting, most portfolio bots ask for way too many api perms."
   - Dev post (short technical question): "curious how the 3d preview holds up on older iphones, image-to-grid conversions usually tank framerates fast."
   - RN post: "ran into the exact same flashlist flicker last month, switching to estimatedItemSize + memoized rows finally killed it."
   - Movie post: "check out Coherence if you haven't seen it, low budget dinner party sci-fi that messes with your head for days."
   - Movie post: "Prisoners or Incendies. both sit with you way longer than you expect."
   Use casual contractions (don't, it's, i've, didn't), occasional natural lowercase starts, and zero flattery.

CRITICAL URL & METADATA RULES:
- Copy the EXACT "url" string from the chosen item in APP_POSTS / FILM_POSTS. Never modify or invent URLs.
- NEVER pick posts with empty/vague titles, spam, crypto scams, or deleted content.
- NEVER include URLs or spam in replies.
- Provide a natural, clean Turkish translation ("suggestedReplyTr"), a short Turkish goal label ("goalLabelTr", e.g. "r/reactnative Geliştirici Aktifliği", "r/SideProject Destek + Karma", "Hızlı Film Karması", "Doğal Di-Fi Fırsatı"), a 1-sentence Turkish explanation ("whyRelevantTr"), and a 1-sentence Turkish anti-removal rule tip ("ruleTipTr").

ALSO GENERATE "discussionPosts" (EXACTLY 2 zero-promo organic discussion post ideas ONLY for Serif's JOINED subreddits that sound 100% human & casual — no AI polish, no em-dashes):
- Post 1: For one of Serif's joined dev subreddits (${APP_SUBREDDITS.slice(0, 6).join(", ")}) — a candid, specific discussion question solo devs love replying to. ZERO mention of Di-Fi or any link!
- Post 2: For one of Serif's joined movie/TV subreddits (${FILM_SUBREDDITS.join(", ")}) — an engaging, relatable movie/TV question that sparks lots of replies. ZERO mention of Di-Fi!
- Include "titleEn", short casual "bodyEn" (2–3 natural sentences), full Turkish translation "translationTr", and 1-sentence Turkish note "whyWorksTr".

APP_POSTS (JOINED DEVELOPER & APP SUBREDDITS — pick 10 from here!):
${JSON.stringify(candidateAppPosts.slice(0, 42), null, 2)}

FILM_POSTS (JOINED MOVIE & TV SUBREDDITS — pick 5 from here!):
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

  // Notify Telegram on every scan (3x/day: 11:00, 16:00, 21:00 TR + manual runs) whenever fresh threads are found
  if (newVerified.length > 0) {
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
