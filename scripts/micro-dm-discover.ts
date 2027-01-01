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
  channelBio?: string;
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
  "netflixturkiye",
  "netflix",
  "disneyplustr",
  "primevideotr",
  "blutv",
  "exxen",
  "mubiturkiye",
  "tv8",
  "nowtvturkiye",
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

/**
 * Source 1 (PRIMARY when TAVILY_API_KEY is configured):
 * Directly discovers REAL, active, DM-able Instagram Reels movie & TV creators!
 */
async function discoverInstagramReelsCreatorsViaTavily(
  lang: "tr" | "en",
  tavilyKey: string,
  seenHandles: Set<string>,
  targetCount: number
): Promise<CandidateCreator[]> {
  const trQueries = [
    "film önerisi dizi önerisi sinema reels",
    "ne izlesem film önerileri netflix reels",
    "gerilim bilimkurgu film inceleme reels",
    "izlenmesi gereken filmler sinema sayfası reels",
  ];
  const enQueries = [
    "movie recommendations to watch tonight reels",
    "underrated thriller sci-fi movie recommendations reels",
    "hidden gem films cinema review reels",
  ];

  const pool = lang === "tr" ? trQueries : enQueries;
  const daySeed = Math.floor(Date.now() / (24 * 60 * 60 * 1000));
  const rotated = [...pool.slice(daySeed % pool.length), ...pool.slice(0, daySeed % pool.length)];

  const found: CandidateCreator[] = [];

  for (const query of rotated) {
    if (found.length >= targetCount) break;
    try {
      const res = await fetch("https://api.tavily.com/search", {
        method: "POST",
        signal: AbortSignal.timeout(12_000),
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          api_key: tavilyKey,
          query,
          include_domains: ["instagram.com"],
          time_range: "month",
          search_depth: "basic",
          max_results: 15,
        }),
      });
      if (!res.ok) continue;
      const data = (await res.json()) as {
        results?: Array<{ title?: string; url?: string; content?: string }>;
      };

      for (const r of data.results ?? []) {
        if (found.length >= targetCount) break;
        const url = String(r.url || "").trim();
        const content = String(r.content || "");
        const title = String(r.title || "");

        // Tavily Instagram Reels metadata format: "- Author: @handle (Display Name)"
        const authorMatch = content.match(/-\s*Author:\s*@([a-zA-Z0-9_.]{2,30})\s*(?:\(([^)]+)\))?/i);
        const igHandle = authorMatch?.[1]?.trim();
        if (!igHandle || INVALID_SOCIAL_HANDLES.has(igHandle.toLowerCase())) continue;

        const key = `ig:@${igHandle.toLowerCase()}`;
        if (seenHandles.has(key) || seenHandles.has(igHandle.toLowerCase())) continue;

        // Filter out huge viral/celebrity accounts by Likes (> 2500 likes on a single reel usually means >100K mega account)
        const likesMatch = content.match(/-\s*Likes:\s*([0-9,]+)/i);
        const likes = likesMatch ? Number.parseInt(likesMatch[1].replace(/,/g, ""), 10) : 0;
        if (Number.isFinite(likes) && likes > 2500) continue;

        const displayName = (authorMatch?.[2] || igHandle).trim();
        // Clean reel caption snippet for latestVideoTitle
        const quotedTitle = title.match(/on Instagram:\s*"([^"]+)"/i)?.[1] || title;
        const cleanCaption = quotedTitle.replace(/\s+/g, " ").trim().slice(0, 130);
        if (!cleanCaption) continue;

        seenHandles.add(key);
        found.push({
          creatorName: displayName,
          handle: `@${igHandle}`,
          subscriberCount: Math.max(500, likes * 40),
          subscriberLabel: likes > 0 ? `Instagram Reels · ${likes} beğeni` : "Instagram Reels",
          language: lang,
          latestVideoTitle: cleanCaption,
          latestVideoUrl: url,
          youtubeUrl: `https://www.instagram.com/${encodeURIComponent(igHandle)}/`,
          channelBio: content.slice(0, 320),
          instagramHandle: igHandle,
        });
        console.log(
          `[micro-dm] ✓ Instagram Reels adayı (${lang.toUpperCase()}): @${igHandle} (${displayName}) | Beğeni: ${likes}`
        );
      }
    } catch {
      continue;
    }
  }

  return found;
}

/**
 * Source 2: YouTube 500-30K active creators — STRICTLY REQUIRES a verified Instagram or TikTok handle
 * (zero YouTube-only accounts where DM is impossible!).
 */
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

    const subMatch = html.match(
      /"([0-9.,]+\s*(?:thousand|million|billion|K|M|B)?\s*subscribers[^"]{0,30})"/i
    );
    const subCount = subMatch ? parseSubscriberCount(subMatch[1]) : null;
    if (subCount === null) return null;
    if (subCount < MIN_SUBS || subCount > MAX_SUBS) return null;

    const { instagramHandle, tiktokHandle } = extractSocialHandles(html);
    // CRITICAL: Skip YouTube-only channels with NO Instagram or TikTok DM link!
    if (!instagramHandle && !tiktokHandle) return null;

    const descMatch = html.match(/<meta\s+name="description"\s+content="([^"]{0,300})"/i);
    const channelBio = descMatch?.[1] || "";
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
      channelBio,
      instagramHandle,
      tiktokHandle,
    };
  } catch {
    return null;
  }
}

async function searchActiveYoutubeWithSocials(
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

      for (let i = 0; i < videoCandidates.length && found.length < targetCount; i += 4) {
        const batch = videoCandidates.slice(i, i + 4);
        const results = await Promise.all(
          batch.map((c) =>
            inspectChannel(c.channelPath, c.creatorName, c.videoTitle, c.videoUrl, lang)
          )
        );
        for (const r of results) {
          if (!r) continue;
          const igKey = r.instagramHandle ? `ig:@${r.instagramHandle.toLowerCase()}` : "";
          if (igKey && seenHandles.has(igKey)) continue;
          if (found.length < targetCount) {
            found.push(r);
            console.log(
              `[micro-dm] ✓ YouTube+Sosyal adayı (${lang.toUpperCase()}): ${r.creatorName} (${r.subscriberLabel})${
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
): Promise<{ suggestedDm: string; suggestedDmTr?: string; whyFitTr: string; isRelevant: boolean }> {
  const isTr = creator.language === "tr";
  const prompt = isTr
    ? `
Sen Di-Fi (reklamsız, bağımsız film ve dizi keşif mobil uygulaması, geliştirici: Şerif Demir) adına içerik üreticisine gönderilecek kısa, nazik ve profesyonel bir Instagram / TikTok DM mesajı yazıyorsun.

HEDEF İÇERİK ÜRETİCİSİ:
- Hesap / İsim: ${creator.creatorName} (${creator.handle})
- Erişim: ${creator.subscriberLabel}
- Son paylaşımı: "${creator.latestVideoTitle}"
${creator.channelBio ? `- Hesap özeti / bağlam: "${creator.channelBio.slice(0, 260)}"` : ""}

Dİ-Fİ GERÇEK ÖZELLİKLERİ (ASLA olmayan özellik uydurma — Tinder veya sağa/sola kaydırma YOK!):
- Reklamsız, bağımsız film ve dizi keşif mobil uygulaması (iOS & Android).
- İki Kişilik Mod (ortak zevk uyumu), Akıllı Bulucu (sahne veya ekran görüntüsünden film bulma), Sinema Eczanesi, İzleme Kimliğim & Beni Yargıla.

ÇOK ÖNEMLİ FİLTRELEME KURALI:
- "isRelevantMovieCreator": SADECE bu hesap gerçekten düzenli olarak film/dizi önerisi, incelemesi veya sinema içeriği üreten bir içerik üreticisiyse true döndür.
- Haber/magazin sayfaları, televizyon kanalları, korsan film/dublaj/kısa dizi reklam sayfaları, müzik/oyun/teknoloji/vlog/siyaset veya filmle alakasız hesaplar için KESİNLİKLE false döndür!

SES TONU VE KURUMSALLIK KURALLARI:
1. Belirli bir kurumsal nezaket ve marka duruşu olsun: "Merhaba ${creator.creatorName} ekibi," veya kişi adı netse "Merhaba [İsim] Bey/Hanım," şeklinde nazik "siz" diliyle hitap et.
2. ASLA laubali arkadaş/kanka ağzı ("selam bro", "harika olmuş yaa", "kanka", "abi", aşırı emoji) KULLANMA!
3. Kısa, akıcı ve saygılı olsun (3–4 cümle, tek nefeste okunan DM formatı):
   - 1. cümle: Son paylaşımına ("${creator.latestVideoTitle}") ölçülü ve samimi bir tebrik/referans.
   - 2. cümle: "Ben bağımsız ve reklamsız film/dizi keşif uygulaması Di-Fi'ın geliştiricisi Şerif Demir." diyerek kısaca uygulamadan ve hedef kitlelerine uyan 1-2 gerçek özelliğinden bahset.
   - 3. cümle: Hiçbir tanıtım/paylaşım zorunluluğu olmadan deneyimlemeleri için ömür boyu ücretsiz Di-Fi Pro hesabı tanımlamaktan memnuniyet duyacağını belirt ve ilgilenirlerse dönüş yapmalarını rica et.
4. Dilbilgisi ve yazım kuralları kusursuz olsun; asla devrik veya çeviri kokan cümle kurma.
5. "whyFitTr": Bu hesabın Di-Fi için neden doğru bir sinema üreticisi olduğunu 1 kısa Türkçe cümleyle açıkla.
`
    : `
You are writing a concise, polite, founder-grade Instagram / TikTok DM on behalf of Serif Demir, creator of Di-Fi (a clean, ad-free iOS & Android movie and TV discovery app).

TARGET CREATOR:
- Account / Name: ${creator.creatorName} (${creator.handle})
- Reach: ${creator.subscriberLabel}
- Recent post: "${creator.latestVideoTitle}"
${creator.channelBio ? `- Account context: "${creator.channelBio.slice(0, 260)}"` : ""}

REAL DI-FI FEATURES (NEVER invent features — NO Tinder swiping!):
- Ad-free indie movie & TV discovery app (iOS & Android).
- Duo Mode (shared movie matching), Frame & Scene Finder, Cinema Pharmacy, Viewing Identity & Roast Me.

STRICT RELEVANCE FILTER:
- Set "isRelevantMovieCreator": true ONLY if this account genuinely creates movie/TV recommendations, reviews, or cinema content.
- Set false for news networks, pirate/clip spam, music, gaming, tech, celebrities, or unrelated accounts.

BRAND TONE RULES:
1. Keep a polished, respectful, warm-yet-professional brand voice ("Hello [Name]," — polite founder tone, never overly slangy or buddy-casual, no emoji overload).
2. Keep it concise for DM (3–4 sentences max):
   - Reference their recent post specifically.
   - Briefly introduce yourself as Serif Demir, creator of Di-Fi, and mention 1–2 relevant real features.
   - Offer complimentary lifetime Di-Fi Pro access with zero posting obligation.
3. Provide "suggestedDmTr" (natural Turkish translation) and "whyFitTr" (1 short Turkish sentence).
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
    return { suggestedDm: "", whyFitTr: "", isRelevant: false };
  }
  return {
    suggestedDm: parsed.suggestedDm || "",
    suggestedDmTr: isTr ? undefined : parsed.suggestedDmTr,
    whyFitTr: parsed.whyFitTr || "Aktif film ve dizi içeriği üreten sinema hesabı.",
    isRelevant: true,
  };
}

async function main() {
  const apiKey = requireGeminiApiKey();
  const model = getOptionalEnv("GEMINI_TEXT_MODEL", DEFAULT_TEXT_MODELS[0])!;
  const studioUrl = getOptionalEnv("STUDIO_PUBLIC_URL");
  const tavilyKey = getOptionalEnv("TAVILY_API_KEY");

  const langArg = (getArgValue("--lang") || process.env.MICRO_DM_LANG || "mixed").toLowerCase();
  const langMode: LangMode = langArg === "tr" ? "tr" : langArg === "en" ? "en" : "mixed";

  const rawLimit = Number.parseInt(
    getArgValue("--limit") || process.env.MICRO_DM_LIMIT || "6",
    10
  );
  const limit = Number.isFinite(rawLimit) ? Math.min(10, Math.max(1, rawLimit)) : 6;

  console.log(
    `[micro-dm] Sadece DM atılabilir (IG/TikTok) aktif sinema üreticileri aranıyor (mod: ${langMode}, hedef: ${limit}, Tavily: ${tavilyKey ? "AKTİF" : "YOK"})...`
  );

  const state = readStudioState();
  const seenHandles = new Set<string>((state.seenMicroHandles ?? []).map((h) => h.toLowerCase()));

  const trQuota = langMode === "tr" ? limit : langMode === "en" ? 0 : Math.ceil(limit * 0.65);
  const enQuota = limit - trQuota;

  const candidates: CandidateCreator[] = [];

  // 1. Primary: Direct Instagram Reels discovery via Tavily (if TAVILY_API_KEY is set)
  if (tavilyKey) {
    if (trQuota > 0) {
      const igTr = await discoverInstagramReelsCreatorsViaTavily("tr", tavilyKey, seenHandles, trQuota);
      candidates.push(...igTr);
    }
    if (enQuota > 0) {
      const igEn = await discoverInstagramReelsCreatorsViaTavily("en", tavilyKey, seenHandles, enQuota);
      candidates.push(...igEn);
    }
  }

  // 2. Supplement via YouTube 500-30K channels that have verified IG/TikTok handles
  const trRem = Math.max(0, trQuota - candidates.filter((c) => c.language === "tr").length);
  const enRem = Math.max(0, enQuota - candidates.filter((c) => c.language === "en").length);

  if (trRem > 0) {
    const ytTr = await searchActiveYoutubeWithSocials("tr", seenHandles, trRem + 2);
    candidates.push(...ytTr);
  }
  if (enRem > 0) {
    const ytEn = await searchActiveYoutubeWithSocials("en", seenHandles, enRem + 2);
    candidates.push(...ytEn);
  }

  if (candidates.length === 0) {
    console.warn("[micro-dm] Yeni uygun DM adayı bulunamadı.");
    return;
  }

  console.log(`[micro-dm] ${candidates.length} aday filtrelenip kurumsal-nazik DM yazılıyor...`);
  const ai = new GoogleGenAI({ apiKey });
  const now = new Date().toISOString();
  const newLeads: MicroDmLead[] = [];

  for (const c of candidates) {
    if (newLeads.length >= limit) break;
    // Always record scanned handle in memory (even if rejected!) so irrelevant channels are NEVER re-checked!
    seenHandles.add(c.handle.toLowerCase());
    if (c.instagramHandle) seenHandles.add(`ig:@${c.instagramHandle.toLowerCase()}`);
    if (c.tiktokHandle) seenHandles.add(`tt:@${c.tiktokHandle.toLowerCase()}`);

    const copy = await generateCustomDm(ai, model, c);
    if (!copy.isRelevant || !copy.suggestedDm.trim()) {
      console.log(`[micro-dm] ✗ Alakasız hesap elendi ve hafızaya alındı: ${c.creatorName}`);
      continue;
    }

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

  // Also purge any old YouTube-only leads (no IG and no TikTok) from existing list
  const cleanedExisting = (state.microDmLeads ?? []).filter((l) =>
    Boolean(l.instagramHandle || l.tiktokHandle)
  );
  state.microDmLeads = [...newLeads, ...cleanedExisting].slice(0, 40);
  state.seenMicroHandles = Array.from(seenHandles).slice(-800);
  writeStudioState(state);

  console.log(
    `[micro-dm] ${newLeads.length} doğrulanmış IG/TikTok mikro üretici & profesyonel DM kaydedildi (hafıza: ${state.seenMicroHandles.length} hesap).`
  );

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
        `🎬 Son içerik: <i>${escHtml(l.latestVideoTitle.slice(0, 80))}</i>\n` +
        `💬 <code>${escHtml(l.suggestedDm.slice(0, 320))}</code>`
      );
    });

    await sendTelegramMessage(
      `🎯 <b>${newLeads.length} Yeni IG/TikTok Mikro Üretici &amp; Profesyonel DM Hazır!</b>\n\n` +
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
