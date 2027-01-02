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
  type TwitterOpportunity,
} from "./lib/studio-state.js";
import { sendTelegramMessage } from "./lib/telegram.js";

interface RawTweetCandidate {
  language: "tr" | "en";
  authorHandle: string;
  authorName: string;
  tweetText: string;
  url: string;
  queryTag: string;
}

const BLOCKED_HANDLES = new Set([
  "netflix",
  "netflixturkiye",
  "netflixuk",
  "netflixfilm",
  "disneyplus",
  "disneyplustr",
  "primevideo",
  "primevideotr",
  "hbomax",
  "streamonmax",
  "blutv",
  "gainmedya",
  "exxen",
  "todtv",
  "mubi",
  "mubiturkiye",
  "letterboxd",
  "imdb",
  "rottentomatoes",
  "beyazperde",
  "sinemalar",
  "boxofficeturk",
  "boxofficetr",
  "filmloverss",
  "episodedergi",
  "raninitv",
  "variety",
  "deadline",
  "thr",
  "ign",
  "discussingfilm",
  "filmupdates",
  "culturecrave",
  "popbase",
  "popcrave",
  "difi_app",
  "difiapp",
]);

function parseDirectTweetUrl(rawUrl: string): { handle: string; statusId: string; cleanUrl: string } | null {
  const m = String(rawUrl || "")
    .trim()
    .match(/^https?:\/\/(?:www\.|mobile\.)?(?:x|twitter)\.com\/([a-zA-Z0-9_]{1,20})\/status\/(\d{10,25})/i);
  if (!m) return null;
  const handle = m[1];
  const statusId = m[2];
  if (handle.toLowerCase() === "i" || handle.toLowerCase() === "intent" || handle.toLowerCase() === "search") {
    return null;
  }
  if (BLOCKED_HANDLES.has(handle.toLowerCase())) return null;
  return {
    handle,
    statusId,
    cleanUrl: `https://x.com/${handle}/status/${statusId}`,
  };
}

function cleanTweetSnippet(title: string, snippet: string): { authorName: string; text: string } {
  const titleStr = String(title || "").trim();
  const authorMatch = titleStr.match(/^([^:(\n]{2,40})\s*(?:on X|X'te|\(@)/i);
  const authorName = authorMatch ? authorMatch[1].trim() : "";

  const quotedInTitle = titleStr.match(/:\s*["“](.+?)["”]\s*(?:\/\s*X)?$/);
  const body = (quotedInTitle ? quotedInTitle[1] : snippet || titleStr)
    .replace(/Log in or sign up for X\.[\s\S]*$/i, "")
    .replace(/\d{1,2}:\d{2}\s*(?:AM|PM)\s*·[\s\S]*$/i, "")
    .replace(/\d+\s+repl(?:y|ies),?\s*\d+\s+likes?[\s\S]*$/i, "")
    .replace(/\s+/g, " ")
    .replace(/\s*\/\s*X$/i, "")
    .trim();

  return { authorName, text: body.slice(0, 320) };
}

interface SearchQuerySpec {
  lang: "tr" | "en";
  gl: string;
  hl: string;
  tag: string;
  q: string;
}

const SERPER_QUERIES: SearchQuerySpec[] = [
  // Turkish "what should I watch" high-intent pain-point queries (3 queries)
  {
    lang: "tr",
    gl: "tr",
    hl: "tr",
    tag: "TR ne izlesem",
    q: `"ne izlesem" (film OR dizi) site:x.com/*/status/`,
  },
  {
    lang: "tr",
    gl: "tr",
    hl: "tr",
    tag: "TR izleyecek bir şey bulamıyorum",
    q: `("izleyecek bir şey bulamıyorum" OR "izleyecek bisey bulamiyorum" OR "izleyecek film bulamıyorum" OR "film seçemiyorum") site:x.com/*/status/`,
  },
  {
    lang: "tr",
    gl: "tr",
    hl: "tr",
    tag: "TR film/dizi önerisi",
    q: `("film önerisi" OR "dizi önerisi" OR "ne izleyeceğime karar veremiyorum") site:x.com/*/status/`,
  },
  // English "can't decide what to watch" high-intent pain-point queries (3 queries)
  {
    lang: "en",
    gl: "us",
    hl: "en",
    tag: "EN can't decide what to watch",
    q: `("can't decide what to watch" OR "cant decide what to watch" OR "what should i watch tonight") site:x.com/*/status/`,
  },
  {
    lang: "en",
    gl: "us",
    hl: "en",
    tag: "EN nothing to watch",
    q: `("nothing to watch" OR "scrolling netflix") (movie OR show) site:x.com/*/status/`,
  },
  {
    lang: "en",
    gl: "us",
    hl: "en",
    tag: "EN couples picking a movie",
    q: `("what should we watch" OR "picking a movie" OR "pick a movie") (partner OR girlfriend OR boyfriend OR wife OR husband) site:x.com/*/status/`,
  },
];

async function fetchViaSerper(serperKey: string): Promise<RawTweetCandidate[]> {
  const out: RawTweetCandidate[] = [];
  const seen = new Set<string>();

  await Promise.all(
    SERPER_QUERIES.map(async (spec) => {
      for (const tbs of ["qdr:d", "qdr:w"]) {
        try {
          const res = await fetch("https://google.serper.dev/search", {
            method: "POST",
            signal: AbortSignal.timeout(10000),
            headers: { "X-API-KEY": serperKey, "Content-Type": "application/json" },
            body: JSON.stringify({ q: spec.q, num: 10, gl: spec.gl, hl: spec.hl, tbs }),
          });
          if (!res.ok) {
            const errTxt = await res.text();
            console.warn(`[twitter-radar] Serper HTTP ${res.status} (${spec.tag}): ${errTxt.slice(0, 120)}`);
            return;
          }
          const data = (await res.json()) as {
            organic?: Array<{ title?: string; link?: string; snippet?: string }>;
          };
          let added = 0;
          for (const r of data.organic ?? []) {
            const parsed = parseDirectTweetUrl(r.link || "");
            if (!parsed) continue;
            if (seen.has(parsed.cleanUrl)) continue;
            const { authorName, text } = cleanTweetSnippet(r.title || "", r.snippet || "");
            if (text.length < 18) continue;
            seen.add(parsed.cleanUrl);
            out.push({
              language: spec.lang,
              authorHandle: `@${parsed.handle}`,
              authorName: authorName || `@${parsed.handle}`,
              tweetText: text,
              url: parsed.cleanUrl,
              queryTag: spec.tag,
            });
            added++;
          }
          console.log(`[twitter-radar] Serper ${spec.tag} (${tbs}): uygun=${added}`);
          if (added >= 3) return;
        } catch (err) {
          console.warn(`[twitter-radar] Serper ağ hatası (${spec.tag}): ${String(err).slice(0, 100)}`);
          return;
        }
      }
    })
  );

  return out;
}

async function fetchViaTavily(tavilyKey: string): Promise<RawTweetCandidate[]> {
  const out: RawTweetCandidate[] = [];
  const seen = new Set<string>();
  const queries: Array<{ lang: "tr" | "en"; tag: string; q: string }> = [
    { lang: "tr", tag: "Tavily TR ne izlesem", q: `"ne izlesem" OR "izleyecek bir şey bulamıyorum" film dizi` },
    { lang: "en", tag: "Tavily EN what to watch", q: `"can't decide what to watch" OR "nothing to watch" movie show` },
  ];

  await Promise.all(
    queries.map(async (spec) => {
      try {
        const res = await fetch("https://api.tavily.com/search", {
          method: "POST",
          signal: AbortSignal.timeout(12000),
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            api_key: tavilyKey,
            query: spec.q,
            include_domains: ["x.com", "twitter.com"],
            time_range: "week",
            max_results: 10,
          }),
        });
        if (!res.ok) return;
        const data = (await res.json()) as {
          results?: Array<{ url?: string; title?: string; content?: string }>;
        };
        for (const r of data.results ?? []) {
          const parsed = parseDirectTweetUrl(r.url || "");
          if (!parsed || seen.has(parsed.cleanUrl)) continue;
          const { authorName, text } = cleanTweetSnippet(r.title || "", r.content || "");
          if (text.length < 18) continue;
          seen.add(parsed.cleanUrl);
          out.push({
            language: spec.lang,
            authorHandle: `@${parsed.handle}`,
            authorName: authorName || `@${parsed.handle}`,
            tweetText: text,
            url: parsed.cleanUrl,
            queryTag: spec.tag,
          });
        }
      } catch {
        // ignore fallback failure
      }
    })
  );

  return out;
}

async function main() {
  const apiKey = requireGeminiApiKey();
  const model = getOptionalEnv("GEMINI_TEXT_MODEL", DEFAULT_TEXT_MODELS[0])!;
  const studioUrl = getOptionalEnv("STUDIO_PUBLIC_URL");
  const serperKey = getOptionalEnv("SERPER_API_KEY");
  const tavilyKey = getOptionalEnv("TAVILY_API_KEY");

  console.log(
    `[twitter-radar] X (Twitter) "Ne İzlesem?" TR+EN taraması başlıyor (Serper: ${
      serperKey ? "AKTİF" : "YOK"
    }, Tavily yedek: ${tavilyKey ? "AKTİF" : "YOK"})...`
  );

  let candidates: RawTweetCandidate[] = [];
  if (serperKey) {
    candidates = await fetchViaSerper(serperKey);
  }
  if (candidates.length < 6 && tavilyKey) {
    const extra = await fetchViaTavily(tavilyKey);
    const seen = new Set(candidates.map((c) => c.url));
    for (const c of extra) {
      if (!seen.has(c.url)) {
        seen.add(c.url);
        candidates.push(c);
      }
    }
  }

  if (candidates.length === 0) {
    console.warn("[twitter-radar] Uygun canlı tweet adayı bulunamadı.");
    if (process.env.GITHUB_EVENT_NAME === "workflow_dispatch") {
      await sendTelegramMessage(
        `⚠️ <b>X (Twitter) Radarı Sonuç Bulamadı</b>\nSon 24 saat–1 haftada uygun yeni tweet yakalanamadı.`,
        { parseMode: "HTML", topic: "twitter" }
      );
    }
    return;
  }

  const existingState = readStudioState();
  const existingUrls = new Set(
    (existingState.twitterOpportunities ?? []).map((t) => t.url.toLowerCase())
  );
  const freshCandidates = candidates.filter((c) => !existingUrls.has(c.url.toLowerCase()));
  const pool = freshCandidates.length >= 6 ? freshCandidates : candidates;

  console.log(`[twitter-radar] ${pool.length} gerçek tweet adayı Gemini süzgecine gönderiliyor...`);

  const ai = new GoogleGenAI({ apiKey });
  const prompt = `
You are helping Şerif, the solo indie developer of **Di-Fi** (a clean, ad-free iOS & Android movie/TV discovery app with Duo Mode for couples, Frame/Scene Finder, Cinema Pharmacy mood picks, and Roast Me), reply naturally to REAL everyday people on X (Twitter) who are genuinely complaining they can't decide what to watch or asking for movie/TV recommendations.

TASK:
From CANDIDATE_TWEETS below, pick up to **12 BEST, REAL HUMAN tweets** (aim for **7–8 Turkish + 4–5 English**, depending on what's available).

STRICT FILTERING:
- SKIP brand/promo accounts, news/entertainment portals, giveaway bots, betting/crypto spam, movie quote bots, or tweets that aren't actually asking/complaining about what to watch.
- ONLY pick tweets from real individuals expressing genuine "what should I watch / can't decide / scrolling forever / need a movie or show" frustration.
- Copy the EXACT "url" and "authorHandle" from CANDIDATE_TWEETS. NEVER invent or modify URLs.

REPLY STYLE RULES (CRITICAL — ZERO BOT/AI VIBES!):
- **STRICT LANGUAGE MATCH:** ALWAYS write "suggestedReply" in the EXACT SAME LANGUAGE as the tweet! Turkish tweet -> natural Turkish reply (and set "language": "tr", "suggestedReplyTr": ""). English tweet -> natural English reply (and set "language": "en", plus Turkish translation in "suggestedReplyTr"). NEVER mismatch languages!
- X replies MUST be **ultra-short, natural, human Twitter style** (1–2 sentences, max 220 characters).
- **NEVER include clickable URLs ("http://", "https://", ".io", ".com")** — X algorithm heavily throttles replies with external links and hides them as spam!
- **NEVER use AI/corporate clichés:**
  - Turkish BANNED: "Merhaba!", "Kesinlikle izlemelisin!", "Harika bir soru!", "Muhteşem bir deneyim", "Şiddetle tavsiye ederim", "Oyun değiştirici".
  - English BANNED: "Definitely check out", "You would probably love", "Great question", "Game changer", "Solid pick", em-dashes ("—"), exclamation-mark hype.
- **MIX NATURALLY (~70% soft Di-Fi + Store mention / ~30% pure cinephile reply):**
  - On EVERY tweet, FIRST solve their exact mood/request with 1–2 genuinely great, specific movie/show titles.
  - On ~7–8 of the 12 tweets (the ones expressing *"ne izlesem / karar veremiyorum / bulamıyorum / can't decide / nothing to watch"*), add ONE casual, zero-URL solo-dev side note mentioning **Di-Fi** AND clearly noting it's on **App Store & Google Play** (or **iOS & Android**) — VARY the wording every single time so X never flags repeated text!
    - Turkish examples (vary naturally!):
      - *"akşama Coherence ya da Prisoners akar. bi de bu ne izlesem krizinden bıkıp Di-Fi diye reklamsız bi uygulama yaptım (App Store ve Play Store'da), moduna göre 10 sn'de seçiyor aklında olsun"*
      - *"cipsler hazırsa Knives Out aç direkt akar. bu arada sırf bu dert için Di-Fi'yi yaptım, iOS ve Android'de reklamsız, zevkine göre nokta atışı çıkarıyor"*
    - English examples (vary naturally!):
      - *"put on Coherence or Game Night. also built a tiny ad-free app called Di-Fi (on App Store & Google Play) after wasting 40 mins scrolling every night, might save you next time"*
      - *"watch The Menu if you haven't yet. btw made Di-Fi on iOS/Android for these exact nothing-to-watch nights, picks something in 10 secs with no ads"*
  - On the remaining ~3–4 tweets, write a pure, witty, zero-promo cinephile reply (keeps the account authentic and drives profile bio clicks!).
- Keep "painPointTr" short (3–5 words, e.g. "Ne izlesem kararsızlığı", "Çift film seçimi", "Dizi önerisi arayışı", "Netflix'te kaydırma yorgunluğu").
- Keep "strategyTipTr" 1 short practical sentence.

CANDIDATE_TWEETS:
${JSON.stringify(pool.slice(0, 45), null, 2)}
`;

  const response = await withGeminiRetry(
    "twitter-radar",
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
                    language: { type: Type.STRING, enum: ["tr", "en"] },
                    authorHandle: { type: Type.STRING },
                    authorName: { type: Type.STRING },
                    tweetText: { type: Type.STRING },
                    url: { type: Type.STRING },
                    painPointTr: { type: Type.STRING },
                    suggestedReply: { type: Type.STRING },
                    suggestedReplyTr: { type: Type.STRING },
                    strategyTipTr: { type: Type.STRING },
                  },
                  required: [
                    "language",
                    "authorHandle",
                    "tweetText",
                    "url",
                    "painPointTr",
                    "suggestedReply",
                    "strategyTipTr",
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
    picks: Array<Omit<TwitterOpportunity, "id" | "foundAt">>;
  };

  const nowIso = new Date().toISOString();
  const mapped: TwitterOpportunity[] = [];
  const seenPickUrls = new Set<string>();

  for (let i = 0; i < (parsed.picks ?? []).length; i++) {
    const p = parsed.picks[i];
    const verifiedUrl = parseDirectTweetUrl(p.url);
    if (!verifiedUrl) continue;
    const key = verifiedUrl.cleanUrl.toLowerCase();
    if (seenPickUrls.has(key)) continue;
    // Must come from our actual search candidates (prevent fabricated URLs)
    const matched = candidates.find((c) => c.url.toLowerCase() === key);
    if (!matched) continue;
    seenPickUrls.add(key);

    mapped.push({
      id: `tw-${Date.now()}-${i + 1}`,
      language: p.language === "en" ? "en" : "tr",
      authorHandle: `@${verifiedUrl.handle}`,
      authorName: p.authorName || matched.authorName,
      tweetText: String(p.tweetText || matched.tweetText).trim(),
      url: verifiedUrl.cleanUrl,
      painPointTr: String(p.painPointTr || "Ne izlesem arayışı").trim(),
      suggestedReply: String(p.suggestedReply || "").trim(),
      suggestedReplyTr: p.language === "en" ? String(p.suggestedReplyTr || "").trim() : undefined,
      strategyTipTr: String(p.strategyTipTr || "").trim(),
      foundAt: nowIso,
    });
    if (mapped.length >= 12) break;
  }

  // Rolling 48-hour merge (up to 24 live tweets)
  const cutoffMs = Date.now() - 48 * 3600 * 1000;
  const merged: TwitterOpportunity[] = [];
  const seenAll = new Set<string>();

  for (const item of [...mapped, ...(existingState.twitterOpportunities ?? [])]) {
    const key = String(item.url || "").toLowerCase();
    if (!key || seenAll.has(key)) continue;
    const foundMs = Date.parse(item.foundAt || "");
    if (Number.isFinite(foundMs) && foundMs < cutoffMs) continue;
    seenAll.add(key);
    merged.push(item);
    if (merged.length >= 24) break;
  }

  const state = readStudioState();
  state.twitterOpportunities = merged;
  writeStudioState(state);

  const trCount = mapped.filter((t) => t.language === "tr").length;
  const enCount = mapped.filter((t) => t.language === "en").length;
  console.log(
    `[twitter-radar] ${mapped.length} yeni (TR: ${trCount}, EN: ${enCount}) · toplam ${merged.length} canlı tweet kaydedildi.`
  );

  if (mapped.length > 0) {
    const esc = (s: string) =>
      String(s || "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;");

    const preview = mapped.slice(0, 5).map((t, i) => {
      const flag = t.language === "tr" ? "🇹🇷" : "🌍";
      return (
        `<b>${i + 1}) ${flag} ${esc(t.authorHandle)}</b> · <i>${esc(t.painPointTr)}</i>\n` +
        `💬 "${esc(t.tweetText.slice(0, 100))}"\n` +
        `🔗 ${esc(t.url)}`
      );
    });

    const msg =
      `𝕏 <b>X (Twitter) "Ne İzlesem?" Radarı Güncellendi</b>\n` +
      `🇹🇷 <b>${trCount} Türkçe</b> · 🌍 <b>${enCount} İngilizce</b> yeni gerçek paylaşım yakalandı (toplam ${merged.length} aktif).\n\n` +
      preview.join("\n\n") +
      `\n\n<i>Doğal insan diliyle hazır yanıtları tek tıkla kopyalamak için paneli aç.</i>`;

    await sendTelegramMessage(msg, {
      parseMode: "HTML",
      topic: "twitter",
      buttons: studioUrl ? [{ text: "𝕏 Panelde Aç & Yanıtla", url: studioUrl }] : undefined,
    });
  }
}

main().catch((err) => {
  console.error("[twitter-radar] Hata:", err);
  process.exit(1);
});
