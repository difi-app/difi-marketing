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
  type MicroDmLead,
} from "./lib/studio-state.js";
import { sendTelegramMessage } from "./lib/telegram.js";

type LangMode = "mixed" | "tr" | "en";

const MIN_SUBS = 500;
const MAX_SUBS = 30_000;

interface CandidateCreator {
  creatorName: string;
  handle: string;
  subscriberCount: number;
  subscriberLabel: string;
  language: "tr" | "en";
  latestVideoTitle: string;
  latestVideoUrl: string;
  youtubeUrl: string;
  instagramHandle?: string;
  tiktokHandle?: string;
}

const YT_HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  "Accept-Language": "en-US,en;q=0.9",
  Cookie: "SOCS=CAI; PREF=hl=en",
};

const INVALID_SOCIAL_HANDLES = new Set([
  "p",
  "reel",
  "reels",
  "stories",
  "explore",
  "accounts",
  "about",
  "share",
  "direct",
  "channel",
  "video",
  "music",
  "tag",
  "discover",
  "login",
  "signup",
]);

function getArgValue(flag: string): string | undefined {
  const eqPrefix = `${flag}=`;
  const eqMatch = process.argv.find((a) => a.startsWith(eqPrefix));
  if (eqMatch) return eqMatch.slice(eqPrefix.length);
  const idx = process.argv.indexOf(flag);
  if (idx !== -1 && process.argv[idx + 1]) return process.argv[idx + 1];
  return undefined;
}

function escHtml(s: string): string {
  return String(s || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function parseSubscriberCount(text: string): number | null {
  const clean = text.replace(/,/g, "").trim().toLowerCase();
  const match = clean.match(/([0-9]+(?:\.[0-9]+)?)\s*(thousand|million|billion|k|m|b)?\s*subscrib/i);
  if (!match) return null;
  const num = Number.parseFloat(match[1]);
  if (!Number.isFinite(num)) return null;
  const unit = (match[2] || "").toLowerCase();
  if (unit === "k" || unit === "thousand") return Math.round(num * 1000);
  if (unit === "m" || unit === "million") return Math.round(num * 1_000_000);
  if (unit === "b" || unit === "billion") return Math.round(num * 1_000_000_000);
  return Math.round(num);
}

function formatSubscriberLabel(count: number): string {
  if (count >= 1000) {
    return `${(count / 1000).toFixed(1).replace(/\.0$/, "")}K abone`;
  }
  return `${count} abone`;
}

function extractSocialHandles(html: string): {
  instagramHandle?: string;
  tiktokHandle?: string;
} {
  let instagramHandle: string | undefined;
  let tiktokHandle: string | undefined;

  const igMatches = html.matchAll(
    /instagram\.com(?:\/|%2F)([a-zA-Z0-9_.]{2,30})(?:\/|%2F|\?|%3F|"|&|\s|$)/gi
  );
  for (const m of igMatches) {
    const h = m[1].replace(/\.$/, "");
    if (h && !INVALID_SOCIAL_HANDLES.has(h.toLowerCase())) {
      instagramHandle = h;
      break;
    }
  }

  const ttMatches = html.matchAll(
    /tiktok\.com(?:\/|%2F)(?:@|%40)([a-zA-Z0-9_.]{2,30})(?:\/|%2F|\?|%3F|"|&|\s|$)/gi
  );
  for (const m of ttMatches) {
    const h = m[1].replace(/\.$/, "");
    if (h && !INVALID_SOCIAL_HANDLES.has(h.toLowerCase())) {
      tiktokHandle = h;
      break;
    }
  }

  return { instagramHandle, tiktokHandle };
}

async function inspectChannel(
  channelPath: string,
  creatorName: string,
  latestVideoTitle: string,
  latestVideoUrl: string,
  language: "tr" | "en"
): Promise<CandidateCreator | null> {
  const youtubeUrl = `https://www.youtube.com${channelPath}`;
  try {
    const res = await fetch(youtubeUrl, {
      signal: AbortSignal.timeout(8000),
      headers: YT_HEADERS,
    });
    if (!res.ok) return null;
    const html = await res.text();

    // Parse exact subscriber count from rendered accessibility / metadata strings
    const subMatch = html.match(
      /"([0-9.,]+\s*(?:thousand|million|billion|K|M|B)?\s*subscribers[^"]{0,30})"/i
    );
    const subCount = subMatch ? parseSubscriberCount(subMatch[1]) : null;
    if (subCount === null) return null;
    if (subCount < MIN_SUBS || subCount > MAX_SUBS) return null;

    const { instagramHandle, tiktokHandle } = extractSocialHandles(html);
    const cleanHandle = channelPath.replace(/^\/+/, "");

    return {
      creatorName,
      handle: cleanHandle,
      subscriberCount: subCount,
      subscriberLabel: formatSubscriberLabel(subCount),
      language,
      latestVideoTitle,
      latestVideoUrl,
      youtubeUrl,
      instagramHandle,
      tiktokHandle,
    };
  } catch {
    return null;
  }
}

async function searchActiveMovieCreators(
  lang: "tr" | "en",
  seenHandles: Set<string>,
  targetCount: number
): Promise<CandidateCreator[]> {
  const trQueries = [
    "film önerisi",
    "dizi önerisi",
    "izlenmesi gereken filmler",
    "ne izlesem film",
    "netflix film önerileri",
    "film inceleme",
    "bilim kurgu film önerisi",
  ];
  const enQueries = [
    "movie recommendations to watch",
    "hidden gem movies",
    "best movies to watch tonight",
    "underrated thriller movies",
    "tv show recommendations",
    "date night movie recommendations",
  ];

  const pool = lang === "tr" ? trQueries : enQueries;
  const daySeed = Math.floor(Date.now() / (24 * 60 * 60 * 1000));
  const rotated = [...pool.slice(daySeed % pool.length), ...pool.slice(0, daySeed % pool.length)];

  const found: CandidateCreator[] = [];
  const checkedPaths = new Set<string>();

  // Try this-week filter (EgIIAw==) first, then this-month (EgIIBA==) if needed
  const timeFilters = ["EgIIAw%3D%3D", "EgIIBA%3D%3D"];

  for (const sp of timeFilters) {
    if (found.length >= targetCount) break;

    for (const query of rotated) {
      if (found.length >= targetCount) break;

      const searchUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(
        query
      )}&sp=${sp}`;

      let html = "";
      try {
        const res = await fetch(searchUrl, {
          signal: AbortSignal.timeout(10_000),
          headers: YT_HEADERS,
        });
        if (!res.ok) continue;
        html = await res.text();
      } catch {
        continue;
      }

      const initMatch = html.match(/var ytInitialData = (\{[\s\S]*?\});<\/script>/);
      if (!initMatch) continue;

      let items: any[] = [];
      try {
        const data = JSON.parse(initMatch[1]);
        const sections =
          data?.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer
            ?.contents ?? [];
        for (const sec of sections) {
          const list = sec?.itemSectionRenderer?.contents ?? [];
          items.push(...list);
        }
      } catch {
        continue;
      }

      // Extract video owners (both standard videoRenderer and shorts)
      const videoCandidates: Array<{
        channelPath: string;
        creatorName: string;
        videoTitle: string;
        videoUrl: string;
      }> = [];

      for (const item of items) {
        const vr = item?.videoRenderer;
        if (!vr) continue;
        const ownerRun = vr?.ownerText?.runs?.[0];
        const chPath: string | undefined =
          ownerRun?.navigationEndpoint?.browseEndpoint?.canonicalBaseUrl;
        const chName: string = ownerRun?.text || "";
        const videoTitle: string = vr?.title?.runs?.[0]?.text || "";
        const videoId: string = vr?.videoId || "";
        if (!chPath || !chName || !videoTitle || !videoId) continue;

        const normHandle = chPath.replace(/^\/+/, "").toLowerCase();
        if (seenHandles.has(normHandle) || checkedPaths.has(normHandle)) continue;
        checkedPaths.add(normHandle);

        videoCandidates.push({
          channelPath: chPath,
          creatorName: chName,
          videoTitle,
          videoUrl: `https://www.youtube.com/watch?v=${videoId}`,
        });
      }

      // Inspect in small concurrent batches of 4
      for (let i = 0; i < videoCandidates.length && found.length < targetCount; i += 4) {
        const batch = videoCandidates.slice(i, i + 4);
        const results = await Promise.all(
          batch.map((c) =>
            inspectChannel(c.channelPath, c.creatorName, c.videoTitle, c.videoUrl, lang)
          )
        );
        for (const r of results) {
          if (r && found.length < targetCount) {
            found.push(r);
            console.log(
              `[micro-dm] ✓ Aday bulundu (${lang.toUpperCase()}): ${r.creatorName} (${r.subscriberLabel})${
                r.instagramHandle ? ` · IG:@${r.instagramHandle}` : ""
              }${r.tiktokHandle ? ` · TT:@${r.tiktokHandle}` : ""}`
            );
          }
        }
      }
    }
  }

  return found;
}

async function generateCustomDm(
  ai: GoogleGenAI,
  model: string,
  creator: CandidateCreator
): Promise<{ suggestedDm: string; suggestedDmTr?: string; whyFitTr: string }> {
  const isTr = creator.language === "tr";
  const prompt = isTr
    ? `
Sen Di-Fi (bağımsız film/dizi keşif mobil uygulaması, geliştirici: Şerif) için Instagram / TikTok / YouTube DM mesajı yazıyorsun.

HEDEF MİKRO ÜRETİCİ (${creator.subscriberLabel}, bu hafta aktif!):
- Kanal / İsim: ${creator.creatorName} (${creator.handle})
- Bu haftaki videosu: "${creator.latestVideoTitle}"

Dİ-Fİ GERÇEK ÖZELLİKLERİ (ASLA olmayan özellik uydurma, Tinder sağa/sola kaydırma YOK!):
- Reklamsız, bağımsız yerli film & dizi keşif uygulaması (iOS & Android).
- İki Kişilik Mod (çiftler/arkadaşlar için % zevk uyumu + ortak film listesi), Kareden Bul (ekran görüntüsünden 3 sn'de film bulma), Sinema Eczanesi, Beni Yargıla kartı.

KURALLAR:
1. TAM BİR DM MESAJI OLSUN: Kısa, samimi, 3–4 cümle, asla resmi e-posta gibi "Sayın / Merhabalar" veya yapay reklam dili olmasın!
2. İlk cümlede doğrudan bu haftaki videosuna ("${creator.latestVideoTitle}") sıcak, doğal bir selam/yorum yap.
3. "Reklamsız yerli bir film keşif uygulaması geliştirdim (Di-Fi), özellikle İki Kişilik Mod ve ekran görüntüsünden film bulma kısmını seveceğini düşündüm. İstersen denemen için ömür boyu ücretsiz Pro tanımlayayım, hiç zorunluluk yok" tadında çok rahat, baskısız bir teklif yaz.
4. "isRelevantMovieCreator": true ONLY if this channel is genuinely about movies, TV shows, or cinema recommendations (false for politicians, news networks, reaction spam, or unrelated channels).
5. "whyFitTr": Neden bu kanalın Di-Fi için iyi bir mikro iş birliği adayı olduğunu 1 kısa Türkçe cümleyle yaz.
`
    : `
You are writing a super casual, genuinely friendly Instagram / TikTok / YouTube DM on behalf of Serif (solo indie dev behind Di-Fi — an ad-free movie & TV picker app).

TARGET MICRO CREATOR (${creator.subscriberLabel}, active this week!):
- Creator / Channel: ${creator.creatorName} (${creator.handle})
- Their video this week: "${creator.latestVideoTitle}"

REAL DI-FI FEATURES (NEVER invent features — NO Tinder swiping!):
- Clean, ad-free movie & TV picker app (iOS & Android).
- Duo Mode (matches two people's tastes in 10s with a compatibility %), Frame Finder (find any movie from a single screenshot), Cinema Pharmacy, playful Roast Me card.

RULES:
1. Write like a REAL DM — short (3–4 casual sentences max), lowercase-friendly, zero corporate fluff or "Hope you're doing well!".
2. Open with a genuine 1-line nod to their recent video ("${creator.latestVideoTitle}").
3. Offer a free lifetime Di-Fi Pro pass with zero strings attached ("would love to gift you lifetime Pro just to try it out — zero obligation to post!").
4. Set "isRelevantMovieCreator": true ONLY if this channel is genuinely about movies, TV shows, or cinema recommendations (false for politicians, news networks, music/gaming, or unrelated channels).
5. Provide "suggestedDmTr" (natural Turkish translation of the DM) and "whyFitTr" (1 short Turkish sentence explaining why this creator is a great micro fit).
`;

  const res = await withGeminiRetry(
    "micro-dm-copy",
    (activeModel) =>
      ai.models.generateContent({
        model: activeModel,
        contents: prompt,
        config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              isRelevantMovieCreator: { type: Type.BOOLEAN },
              suggestedDm: { type: Type.STRING },
              suggestedDmTr: { type: Type.STRING },
              whyFitTr: { type: Type.STRING },
            },
            required: ["isRelevantMovieCreator", "suggestedDm", "whyFitTr"],
          },
        },
      }),
    buildModelChain(model, DEFAULT_TEXT_MODELS)
  );

  const parsed = JSON.parse(res.text || "{}") as {
    isRelevantMovieCreator?: boolean;
    suggestedDm?: string;
    suggestedDmTr?: string;
    whyFitTr?: string;
  };
  if (parsed.isRelevantMovieCreator === false) {
    return { suggestedDm: "", whyFitTr: "" };
  }
  return {
    suggestedDm: parsed.suggestedDm || "",
    suggestedDmTr: isTr ? undefined : parsed.suggestedDmTr,
    whyFitTr: parsed.whyFitTr || "Aktif film/dizi öneri paylaşımı yapan yükselen mikro üretici.",
  };
}

async function main() {
  const apiKey = requireGeminiApiKey();
  const model = getOptionalEnv("GEMINI_TEXT_MODEL", DEFAULT_TEXT_MODELS[0])!;
  const studioUrl = getOptionalEnv("STUDIO_PUBLIC_URL");

  const langArg = (getArgValue("--lang") || process.env.MICRO_DM_LANG || "mixed").toLowerCase();
  const langMode: LangMode = langArg === "tr" ? "tr" : langArg === "en" ? "en" : "mixed";

  const rawLimit = Number.parseInt(
    getArgValue("--limit") || process.env.MICRO_DM_LIMIT || "6",
    10
  );
  const limit = Number.isFinite(rawLimit) ? Math.min(10, Math.max(1, rawLimit)) : 6;

  console.log(
    `[micro-dm] Aktif ${MIN_SUBS}–${MAX_SUBS} arası mikro film/dizi üreticileri aranıyor (mod: ${langMode}, hedef: ${limit})...`
  );

  const state = readStudioState();
  const seenHandles = new Set<string>((state.seenMicroHandles ?? []).map((h) => h.toLowerCase()));

  const trQuota = langMode === "tr" ? limit : langMode === "en" ? 0 : Math.ceil(limit * 0.65);
  const enQuota = limit - trQuota;

  const candidates: CandidateCreator[] = [];
  if (trQuota > 0) {
    const trList = await searchActiveMovieCreators("tr", seenHandles, trQuota);
    candidates.push(...trList);
  }
  if (enQuota > 0) {
    const enList = await searchActiveMovieCreators("en", seenHandles, enQuota);
    candidates.push(...enList);
  }

  if (candidates.length === 0) {
    console.warn("[micro-dm] 500–30K aralığında yeni aktif üretici bulunamadı.");
    return;
  }

  console.log(`[micro-dm] ${candidates.length} mikro üretici için kişiselleştirilmiş DM yazılıyor...`);
  const ai = new GoogleGenAI({ apiKey });
  const now = new Date().toISOString();
  const newLeads: MicroDmLead[] = [];

  for (const c of candidates) {
    const copy = await generateCustomDm(ai, model, c);
    if (!copy.suggestedDm.trim()) continue;

    seenHandles.add(c.handle.toLowerCase());
    newLeads.push({
      id: `dm-${Date.now()}-${newLeads.length + 1}`,
      foundAt: now,
      creatorName: c.creatorName,
      handle: c.handle,
      subscriberCount: c.subscriberCount,
      subscriberLabel: c.subscriberLabel,
      language: c.language,
      latestVideoTitle: c.latestVideoTitle,
      latestVideoUrl: c.latestVideoUrl,
      youtubeUrl: c.youtubeUrl,
      instagramHandle: c.instagramHandle,
      tiktokHandle: c.tiktokHandle,
      suggestedDm: copy.suggestedDm,
      suggestedDmTr: copy.suggestedDmTr,
      whyFitTr: copy.whyFitTr,
    });
  }

  state.microDmLeads = [...newLeads, ...(state.microDmLeads ?? [])].slice(0, 40);
  state.seenMicroHandles = Array.from(seenHandles).slice(-500);
  writeStudioState(state);

  console.log(`[micro-dm] ${newLeads.length} mikro üretici & özel DM kaydedildi.`);

  if (newLeads.length > 0) {
    const blocks = newLeads.slice(0, 5).map((l, i) => {
      const socials = [
        l.instagramHandle ? `IG: @${l.instagramHandle}` : "",
        l.tiktokHandle ? `TT: @${l.tiktokHandle}` : "",
      ]
        .filter(Boolean)
        .join(" · ");
      return (
        `<b>${i + 1}) ${escHtml(l.creatorName)}</b> (${escHtml(l.subscriberLabel)})\n` +
        (socials ? `📱 ${escHtml(socials)}\n` : "") +
        `🎬 Son video: <i>${escHtml(l.latestVideoTitle.slice(0, 80))}</i>\n` +
        `💬 <code>${escHtml(l.suggestedDm.slice(0, 320))}</code>`
      );
    });

    await sendTelegramMessage(
      `🎯 <b>${newLeads.length} Yeni Mikro Üretici (500–30K) &amp; Özel DM Hazır!</b>\n\n` +
        `${blocks.join("\n\n━━━━━━━━━━\n\n")}`,
      {
        parseMode: "HTML",
        topic: "microdm",
        buttons: studioUrl ? [{ text: "📱 Mikro DM Sekmesini Aç", url: studioUrl }] : undefined,
      }
    );
  }
}

main().catch((err) => {
  console.error("[micro-dm] Hata:", err);
  process.exit(1);
});
