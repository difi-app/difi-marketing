import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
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
  type OutreachDraftLogItem,
} from "./lib/studio-state.js";
import { sendTelegramMessage } from "./lib/telegram.js";

type TargetLangMode = "mixed" | "tr" | "en";

interface GmailOAuthConfig {
  clientId: string;
  clientSecret: string;
  refreshToken: string;
}

interface DiscoveredCreator {
  creatorName: string;
  channelTitle: string;
  platform: string;
  language: "tr" | "en";
  email: string;
  latestTopic: string;
  latestSummary?: string;
  channelUrl: string;
}

const BLOCKED_EMAIL_DOMAINS = [
  "anchor.fm",
  "spotify.com",
  "megaphone.fm",
  "podbean.com",
  "buzzsprout.com",
  "transistor.fm",
  "acast.com",
  "spreaker.com",
  "libsyn.com",
  "simplecast.com",
  "omnycontent.com",
  "art19.com",
  "soundcloud.com",
  "redcircle.com",
  "captivate.fm",
  "feedburner.com",
  "podomatic.com",
  "castos.com",
  "rss.com",
  "podigee.com",
  "audioboom.com",
  "iheartmedia.com",
  "wondery.com",
  "npr.org",
  "bbc.co.uk",
  "nytimes.com",
  "example.com",
  "sentry.io",
  "wixpress.com",
];

const BLOCKED_EMAIL_PREFIXES = [
  "noreply",
  "no-reply",
  "donotreply",
  "privacy",
  "legal",
  "dmca",
  "copyright",
  "abuse",
  "postmaster",
  "mailer-daemon",
  "support",
  "billing",
  "security",
  "help",
  "podcasts",
  "podcast+",
  "feeds",
  "rss",
];

function getArgValue(flag: string): string | undefined {
  const eqPrefix = `${flag}=`;
  const eqMatch = process.argv.find((a) => a.startsWith(eqPrefix));
  if (eqMatch) return eqMatch.slice(eqPrefix.length);
  const idx = process.argv.indexOf(flag);
  if (idx !== -1 && process.argv[idx + 1]) return process.argv[idx + 1];
  return undefined;
}

function hashEmail(email: string): string {
  return crypto
    .createHash("sha256")
    .update(email.trim().toLowerCase())
    .digest("hex")
    .slice(0, 20);
}

function maskEmail(email: string): string {
  const [local, domain] = email.trim().toLowerCase().split("@");
  if (!local || !domain) return "***";
  const prefix = local.slice(0, Math.min(2, local.length));
  return `${prefix}***@${domain}`;
}

function isValidCreatorEmail(raw: string): boolean {
  const email = raw.trim().toLowerCase();
  if (!/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,12}$/.test(email)) return false;
  if (email.length > 80) return false;
  const [local, domain] = email.split("@");
  if (!local || !domain) return false;
  if (BLOCKED_EMAIL_DOMAINS.some((d) => domain === d || domain.endsWith("." + d))) return false;
  if (BLOCKED_EMAIL_PREFIXES.some((p) => local === p || local.startsWith(p + "+") || local.startsWith(p + "."))) {
    return false;
  }
  if (email === "difidestek@gmail.com") return false;
  return true;
}

function decodeXml(s: string): string {
  return s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function escHtml(s: string): string {
  return String(s || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function resolveGmailOAuth(): GmailOAuthConfig | null {
  const envClientId = getOptionalEnv("GMAIL_CLIENT_ID");
  const envClientSecret = getOptionalEnv("GMAIL_CLIENT_SECRET");
  const envRefreshToken = getOptionalEnv("GMAIL_REFRESH_TOKEN");

  if (envClientId && envClientSecret && envRefreshToken) {
    return {
      clientId: envClientId,
      clientSecret: envClientSecret,
      refreshToken: envRefreshToken,
    };
  }

  const dir = path.join(os.homedir(), ".gmail-mcp");
  const keysPath = path.join(dir, "gcp-oauth.keys.json");
  const credsPath = path.join(dir, "credentials.json");
  if (fs.existsSync(keysPath) && fs.existsSync(credsPath)) {
    try {
      const keysJson = JSON.parse(fs.readFileSync(keysPath, "utf-8")) as {
        installed?: { client_id: string; client_secret: string };
        web?: { client_id: string; client_secret: string };
      };
      const credsJson = JSON.parse(fs.readFileSync(credsPath, "utf-8")) as {
        refresh_token?: string;
      };
      const client = keysJson.installed || keysJson.web;
      if (client?.client_id && client?.client_secret && credsJson.refresh_token) {
        return {
          clientId: client.client_id,
          clientSecret: client.client_secret,
          refreshToken: credsJson.refresh_token,
        };
      }
    } catch {
      return null;
    }
  }
  return null;
}

async function getAccessToken(oauth: GmailOAuthConfig): Promise<string> {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: oauth.clientId,
      client_secret: oauth.clientSecret,
      refresh_token: oauth.refreshToken,
      grant_type: "refresh_token",
    }),
  });
  const data = (await res.json()) as { access_token?: string; error?: string };
  if (!res.ok || !data.access_token) {
    throw new Error(`Gmail OAuth access token hatası: ${data.error || res.status}`);
  }
  return data.access_token;
}

/**
 * Fetches recipient emails from existing Gmail Sent & Drafts so we NEVER contact someone twice.
 */
async function fetchAlreadyContactedEmails(accessToken: string): Promise<Set<string>> {
  const contacted = new Set<string>();
  try {
    const query = encodeURIComponent("in:sent OR in:drafts");
    const listRes = await fetch(
      `https://gmail.googleapis.com/gmail/v1/users/me/messages?q=${query}&maxResults=80`,
      { headers: { Authorization: `Bearer ${accessToken}` } }
    );
    if (!listRes.ok) return contacted;
    const listData = (await listRes.json()) as { messages?: Array<{ id: string }> };

    // Fetch headers in small batches of 10
    const ids = (listData.messages ?? []).map((m) => m.id);
    for (let i = 0; i < ids.length; i += 10) {
      const batch = ids.slice(i, i + 10);
      await Promise.all(
        batch.map(async (id) => {
          try {
            const res = await fetch(
              `https://gmail.googleapis.com/gmail/v1/users/me/messages/${id}?format=metadata&metadataHeaders=To`,
              { headers: { Authorization: `Bearer ${accessToken}` } }
            );
            if (!res.ok) return;
            const msg = (await res.json()) as {
              payload?: { headers?: Array<{ name: string; value: string }> };
            };
            const toVal =
              msg.payload?.headers?.find((h) => h.name.toLowerCase() === "to")?.value || "";
            const matches = toVal.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g) ?? [];
            for (const em of matches) contacted.add(em.toLowerCase());
          } catch {
            // ignore individual metadata error
          }
        })
      );
    }
  } catch (err) {
    console.warn(`[outreach] Gmail mevcut alıcı taraması uyarı: ${String(err)}`);
  }
  return contacted;
}

async function createGmailOutreachDraft(
  accessToken: string,
  to: string,
  subject: string,
  body: string
): Promise<{ ok: boolean; draftId?: string }> {
  const rawMime = [
    `To: ${to}`,
    `Subject: =?UTF-8?B?${Buffer.from(subject, "utf-8").toString("base64")}?=`,
    "Content-Type: text/plain; charset=UTF-8",
    "",
    body,
  ].join("\r\n");

  const encoded = Buffer.from(rawMime, "utf-8")
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");

  const res = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/drafts", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ message: { raw: encoded } }),
  });
  if (!res.ok) return { ok: false };
  try {
    const json = (await res.json()) as { id?: string };
    return { ok: true, draftId: json.id };
  } catch {
    return { ok: true };
  }
}

function detectActualFeedLanguage(xml: string, title: string, latestTopic: string): "tr" | "en" | "other" {
  const langTag = (xml.match(/<language>\s*([^<]+)\s*<\/language>/i)?.[1] || "").trim().toLowerCase();
  const sample = `${title} ${latestTopic}`;
  const hasTurkishChars = /[çğıöşüÇĞİÖŞÜ]/.test(sample);
  const hasTurkishWords = /\b(sinema|film|dizi|bölüm|inceleme|öneri|sohbet|üzerine|hakkında|izle|eleştiri|ve|ile|bir)\b/i.test(
    sample
  );

  if (langTag.startsWith("tr")) return "tr";
  if (langTag.startsWith("en")) {
    // Only treat as Turkish if title/episode clearly written in Turkish
    return hasTurkishChars && hasTurkishWords ? "tr" : "en";
  }
  if (hasTurkishChars || hasTurkishWords) return "tr";
  return "en";
}

/**
 * Discovers real movie/TV creators & podcasters with verified public emails via Apple's free iTunes Search API + RSS feeds.
 */
async function discoverFromApplePodcasts(
  lang: "tr" | "en",
  seenHashes: Set<string>,
  contactedEmails: Set<string>,
  targetCount: number
): Promise<DiscoveredCreator[]> {
  const trTerms = [
    "sinema",
    "film öneri",
    "film inceleme",
    "dizi film",
    "sinema sohbet",
    "film eleştiri",
    "kültür sanat sinema",
  ];
  const enTerms = [
    "movie recommendations",
    "film review podcast",
    "what to watch movies",
    "indie cinema review",
    "movie night podcast",
    "couples movie podcast",
  ];

  // Rotate search terms daily so every run explores fresh creators
  const pool = lang === "tr" ? trTerms : enTerms;
  const daySeed = Math.floor(Date.now() / (24 * 60 * 60 * 1000));
  const rotated = [...pool.slice(daySeed % pool.length), ...pool.slice(0, daySeed % pool.length)];

  const found: DiscoveredCreator[] = [];
  const usedInRun = new Set<string>();

  for (const term of rotated) {
    if (found.length >= targetCount) break;
    const country = lang === "tr" ? "TR" : "US";
    const url = `https://itunes.apple.com/search?term=${encodeURIComponent(
      term
    )}&country=${country}&media=podcast&limit=25`;

    let results: Array<{
      collectionName?: string;
      artistName?: string;
      feedUrl?: string;
      collectionViewUrl?: string;
      primaryGenreName?: string;
    }> = [];

    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(10_000) });
      if (!res.ok) continue;
      const data = (await res.json()) as { results?: typeof results };
      results = data.results ?? [];
    } catch {
      continue;
    }

    for (const item of results) {
      if (found.length >= targetCount) break;
      if (!item.feedUrl) continue;

      const title = (item.collectionName || "").trim();
      const artist = (item.artistName || title).trim();
      const genre = (item.primaryGenreName || "").toLowerCase();

      // Keep movie/TV/arts/entertainment relevant channels
      const relevanceText = `${title} ${artist} ${genre}`.toLowerCase();
      const looksRelevant =
        lang === "tr"
          ? /film|sinema|dizi|izle|beyazperde|kültür|sanat|tv|komedi|kurgu|eleştiri/.test(
              relevanceText
            )
          : /film|movie|cinema|watch|tv|show|screen|reel|flick|review/.test(relevanceText);
      if (!looksRelevant) continue;

      try {
        const rssRes = await fetch(item.feedUrl, {
          signal: AbortSignal.timeout(6_000),
          headers: { "User-Agent": "DiFi-Growth-Studio/1.0" },
        });
        if (!rssRes.ok) continue;
        const xml = await rssRes.text();

        const emailMatch = xml.match(
          /<itunes:email>\s*([^<\s]+@[^<\s]+)\s*<\/itunes:email>/i
        );
        const rawEmail = emailMatch?.[1]?.trim().toLowerCase() || "";
        if (!rawEmail || !isValidCreatorEmail(rawEmail)) continue;

        const h = hashEmail(rawEmail);
        if (seenHashes.has(h) || contactedEmails.has(rawEmail) || usedInRun.has(rawEmail)) {
          continue;
        }

        // Extract latest episode title & short description for genuine personalization
        const firstItemXml = xml.match(/<item>[\s\S]*?<\/item>/i)?.[0] || "";
        const epMatch = firstItemXml.match(/<title>([\s\S]*?)<\/title>/i);
        const latestTopic = epMatch ? decodeXml(epMatch[1]).slice(0, 120) : title;
        const descMatch = firstItemXml.match(/<description>([\s\S]*?)<\/description>/i);
        const latestSummary = descMatch ? decodeXml(descMatch[1]).slice(0, 220) : "";

        // Strict language verification — NEVER send Turkish email to an English US podcast listed in TR store!
        const actualLang = detectActualFeedLanguage(xml, title, latestTopic);
        if (actualLang !== lang) continue;

        usedInRun.add(rawEmail);
        found.push({
          creatorName: artist,
          channelTitle: title,
          platform: "Podcast & Sinema Kanalı",
          language: lang,
          email: rawEmail,
          latestTopic: latestTopic || title,
          latestSummary,
          channelUrl: item.collectionViewUrl || item.feedUrl,
        });
      } catch {
        // skip slow/broken feed
      }
    }
  }

  return found;
}

/**
 * Optional bonus discovery via Tavily API (if TAVILY_API_KEY is configured) for YouTube/TikTok/Instagram movie creators.
 */
async function discoverFromTavilyIfConfigured(
  lang: "tr" | "en",
  seenHashes: Set<string>,
  contactedEmails: Set<string>,
  maxCount: number
): Promise<DiscoveredCreator[]> {
  const tavilyKey = getOptionalEnv("TAVILY_API_KEY");
  if (!tavilyKey || maxCount <= 0) return [];

  const query =
    lang === "tr"
      ? '"film öneri" OR "sinema" iletişim "@gmail.com" (youtube OR instagram OR tiktok OR blog)'
      : '"movie recommendations" OR "film review" contact "@gmail.com" (youtube OR tiktok OR blog)';

  try {
    const res = await fetch("https://api.tavily.com/search", {
      method: "POST",
      signal: AbortSignal.timeout(12_000),
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        api_key: tavilyKey,
        query,
        max_results: 10,
        include_raw_content: false,
      }),
    });
    if (!res.ok) return [];
    const data = (await res.json()) as {
      results?: Array<{ title?: string; url?: string; content?: string }>;
    };

    const found: DiscoveredCreator[] = [];
    for (const r of data.results ?? []) {
      if (found.length >= maxCount) break;
      const text = `${r.title || ""} ${r.content || ""}`;
      const emails = text.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g) ?? [];
      const valid = emails.map((e) => e.toLowerCase()).find((e) => isValidCreatorEmail(e));
      if (!valid) continue;

      const h = hashEmail(valid);
      if (seenHashes.has(h) || contactedEmails.has(valid)) continue;

      found.push({
        creatorName: (r.title || "İçerik Üreticisi").split(/[|\-–]/)[0].trim().slice(0, 60),
        channelTitle: (r.title || "").slice(0, 90),
        platform: r.url?.includes("youtube")
          ? "YouTube"
          : r.url?.includes("instagram")
          ? "Instagram"
          : r.url?.includes("tiktok")
          ? "TikTok"
          : "Sinema Bloğu",
        language: lang,
        email: valid,
        latestTopic: (r.content || r.title || "").slice(0, 120),
        channelUrl: r.url || "",
      });
    }
    return found;
  } catch {
    return [];
  }
}

const SMART_DOWNLOAD_URL = "https://difi-app.github.io/difi-marketing/go/";

const FEATURE_ANGLES_TR = [
  {
    name: "Sinema Eczanesi & Ortam Kalkanı",
    pitch: "Ruh haline göre kişisel sinema reçetesi çıkaran Sinema Eczanesi ve kiminle/hangi ortamda izleyeceğine göre güvenli filtre yapan Ortam Kalkanı",
  },
  {
    name: "İzleme Kimliğim & Beni Yargıla",
    pitch: "İzlediğin filmlere göre sinema karakterini çıkaran İzleme Kimliğim kartı ve film zevkini esprili şekilde eleştiren Beni Yargıla özelliği",
  },
  {
    name: "İki Kişilik Mod",
    pitch: "İki kişinin film zevkini saniyeler içinde karşılaştırıp yüzde uyum skoruyla ortak film bulan İki Kişilik Mod",
  },
  {
    name: "Akıllı Bulucu (Kareden Bul & Neydi O Film?)",
    pitch: "Tek bir ekran görüntüsünden ya da aklında kalan tek bir sahneden filmin adını saniyeler içinde bulan Akıllı Bulucu",
  },
];

const FEATURE_ANGLES_EN = [
  {
    name: "Cinema Pharmacy & Mood Filter",
    pitch: "Cinema Pharmacy, which writes a custom movie prescription based on your exact mood, plus a Vibe Shield so you never pick the wrong movie for the room",
  },
  {
    name: "Watch Identity & Roast Me",
    pitch: "a Watch Identity profile and a playful 'Roast Me' feature that hilariously critiques your movie taste based on what you've watched",
  },
  {
    name: "Duo Mode",
    pitch: "Duo Mode, which compares two people's tastes in seconds and finds shared picks with a compatibility score",
  },
  {
    name: "Frame Finder & Scene Finder",
    pitch: "Frame Finder and Scene Finder, letting you drop a screenshot or describe a half-remembered scene to identify any movie in seconds",
  },
];

async function generatePersonalizedEmail(
  ai: GoogleGenAI,
  model: string,
  _brandGuide: string,
  creator: DiscoveredCreator
): Promise<{ subject: string; body: string; previewTr: string }> {
  const isTr = creator.language === "tr";
  // Pick a varied primary angle based on creator hash so every email feels genuinely tailored, not copy-pasted!
  const angleIdx =
    Math.abs(
      creator.channelTitle.split("").reduce((acc, ch) => acc + ch.charCodeAt(0), 0)
    ) % 4;
  const primaryAngle = isTr ? FEATURE_ANGLES_TR[angleIdx] : FEATURE_ANGLES_EN[angleIdx];
  const secondaryAngle = isTr
    ? FEATURE_ANGLES_TR[(angleIdx + 2) % 4]
    : FEATURE_ANGLES_EN[(angleIdx + 2) % 4];

  const summaryHint = creator.latestSummary
    ? `\n- Bölüm Özeti: "${creator.latestSummary}"`
    : "";

  const prompt = isTr
    ? `
Sen Di-Fi (bağımsız, reklamsız film ve dizi keşif uygulaması — geliştirici: Şerif Demir) için gerçek bir solo geliştirici gibi sade, doğal, yazım kuralları kusursuz bir iş birliği e-postası yazıyorsun.

ALICI BİLGİLERİ:
- Kişi / Kanal: ${creator.creatorName} (${creator.channelTitle})
- Platform: ${creator.platform}
- Son Bölüm Başlığı: "${creator.latestTopic}"${summaryHint}

BU MAİLDE ÖNE ÇIKARACAĞIN Dİ-Fİ AÇISI (hep aynı kalıpları tekrar etmemek için özellikle bunu vurgula):
- Ana Özellik: ${primaryAngle.name} — ${primaryAngle.pitch}
- Kısa Yan Özellik (istersen tek cümlede değin): ${secondaryAngle.name}

KESİN YAZIM VE KALİTE KURALLARI:
1. Türkçe yazım, imla, ek ve noktalama kuralları %100 kusursuz olsun. Çeviri gibi duran veya kurumsal kokan ifadeler ("büyük bir keyifle ve ilhamla dinledim", "...uygulamasıdır", "sizlerle paylaşmak isterim") KESİNLİKLE YASAK!
2. Gerçek bir insan arkadaşına yazar gibi doğal, sıcak, kısa ve samimi yaz.
3. Mail içinde ASLA "Tinder", "sağa kaydır", "sola kaydır" kelimelerini kullanma.
4. Link veya imza YAZMA — bunları sistem otomatik temiz satır boşluklarıyla ekleyecek.
5. Şu 4 ayrı alanı doldur:
   - "greeting": Doğal selamlama (kişinin gerçek ilk adını biliyorsan "Selam Burak,", kanal/ekip ise "Merhaba Sinema Kültürü ekibi,").
   - "openingParagraph": 1–2 doğal cümle. Son bölümün ("${creator.latestTopic}") içeriğine gerçekten dinlemiş bir sinemasever gibi somut, abartısız ve özgün bir değinme yap.
   - "productParagraph": 2 akıcı cümle. Bağımsız ve reklamsız geliştirdiğin Di-Fi'ı tanıt ve özellikle "${primaryAngle.name}" özelliğinin neden onların kitlesinin hoşuna gideceğini doğal biçimde anlat.
   - "giftParagraph": 1–2 samimi cümle. Hiçbir paylaşım zorunluluğu olmadan denemesi için ömür boyu ücretsiz Di-Fi Pro hediye etmek istediğini yaz.
6. "previewTr": 1 cümlelik Türkçe özet.
`
    : `
You are writing a genuinely human, crisp, zero-fluff indie developer outreach email on behalf of Serif Demir (solo creator of Di-Fi — an ad-free movie & TV discovery app).

RECIPIENT:
- Creator / Show: ${creator.creatorName} (${creator.channelTitle})
- Platform: ${creator.platform}
- Recent Episode: "${creator.latestTopic}"${summaryHint}

PRIMARY DI-FI ANGLE FOR THIS SPECIFIC CREATOR (keep outreach fresh and tailored — don't repeat the same generic pitch):
- Lead Feature: ${primaryAngle.name} — ${primaryAngle.pitch}
- Optional Secondary Mention: ${secondaryAngle.name}

STRICT RULES:
1. Natural, relaxed human English. Zero corporate fluff or AI clichés ("I hope this email finds you well", "with great inspiration", "I'd love to introduce you to...").
2. Never mention "Tinder" or "swiping" anywhere.
3. Do NOT include URLs or sign-off — the system appends them cleanly.
4. Fill these 4 separate fields:
   - "greeting": Natural greeting using their real first name or show name (e.g. "Hey Akshay," or "Hi Bad Movie Night team,").
   - "openingParagraph": 1–2 specific, down-to-earth sentences referencing their recent episode ("${creator.latestTopic}").
   - "productParagraph": 2 crisp sentences introducing Di-Fi (clean, ad-free solo indie app) focusing specifically on ${primaryAngle.name} and why their movie-loving audience would enjoy it.
   - "giftParagraph": 1–2 warm, zero-pressure sentences offering a free lifetime Di-Fi Pro pass just to try it out.
5. "previewTr": A 1-sentence Turkish summary.
`;

  const res = await withGeminiRetry(
    "outreach-email",
    (activeModel) =>
      ai.models.generateContent({
        model: activeModel,
        contents: prompt,
        config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              subject: { type: Type.STRING },
              greeting: { type: Type.STRING },
              openingParagraph: { type: Type.STRING },
              productParagraph: { type: Type.STRING },
              giftParagraph: { type: Type.STRING },
              previewTr: { type: Type.STRING },
            },
            required: [
              "subject",
              "greeting",
              "openingParagraph",
              "productParagraph",
              "giftParagraph",
              "previewTr",
            ],
          },
        },
      }),
    buildModelChain(model, DEFAULT_TEXT_MODELS)
  );

  const parsed = JSON.parse(res.text || "{}") as {
    subject?: string;
    greeting?: string;
    openingParagraph?: string;
    productParagraph?: string;
    giftParagraph?: string;
    previewTr?: string;
  };

  const clean = (s?: string) => (s || "").replace(/\s+/g, " ").trim();
  const paragraphs = [
    clean(parsed.greeting) || (isTr ? "Merhaba," : "Hi there,"),
    clean(parsed.openingParagraph),
    clean(parsed.productParagraph),
    clean(parsed.giftParagraph),
    isTr
      ? `Uygulamaya göz atmak istersen (iOS & Android):\n${SMART_DOWNLOAD_URL}`
      : `If you'd like to check it out (iOS & Android):\n${SMART_DOWNLOAD_URL}`,
    isTr
      ? "Sevgiler,\nŞerif Demir\nDi-Fi Geliştiricisi"
      : "Best,\nSerif Demir\nCreator of Di-Fi",
  ].filter(Boolean);

  return {
    subject:
      clean(parsed.subject) ||
      (isTr
        ? "Di-Fi — Sinemasever bir geliştiriciden selam"
        : "Quick hello from a solo movie-app dev (Di-Fi)"),
    body: paragraphs.join("\r\n\r\n"),
    previewTr:
      clean(parsed.previewTr) ||
      `${creator.channelTitle} için kişiselleştirilmiş iş birliği taslağı.`,
  };
}

async function main() {
  const oauth = resolveGmailOAuth();
  if (!oauth) {
    warnOptionalSkipped(
      "GMAIL_CLIENT_ID / GMAIL_CLIENT_SECRET / GMAIL_REFRESH_TOKEN",
      "Otomatik İçerik Üreticisi Keşfi & Gmail Taslak Oluşturma"
    );
    return;
  }

  const geminiKey = requireGeminiApiKey();
  const model = getOptionalEnv("GEMINI_TEXT_MODEL", DEFAULT_TEXT_MODELS[0])!;
  const studioUrl = getOptionalEnv("STUDIO_PUBLIC_URL");
  const brandGuide = readBrandGuide();

  const langArg = (getArgValue("--lang") || process.env.OUTREACH_LANG || "mixed").toLowerCase();
  const langMode: TargetLangMode =
    langArg === "tr" ? "tr" : langArg === "en" ? "en" : "mixed";

  const rawLimit = Number.parseInt(
    getArgValue("--limit") || process.env.OUTREACH_LIMIT || "5",
    10
  );
  const limit = Number.isFinite(rawLimit) ? Math.min(10, Math.max(1, rawLimit)) : 5;

  console.log(`[outreach] Mod: ${langMode} | Hedef yeni taslak sayısı: ${limit}`);

  const accessToken = await getAccessToken(oauth);
  const contactedEmails = await fetchAlreadyContactedEmails(accessToken);
  const state = readStudioState();
  const seenHashes = new Set<string>(state.outreachEmailHashes ?? []);

  console.log(
    `[outreach] Dedupe hazır: Gmail'de ${contactedEmails.size} alıcı, geçmişte ${seenHashes.size} kayıt koruma altında.`
  );

  const trQuota = langMode === "tr" ? limit : langMode === "en" ? 0 : Math.ceil(limit * 0.6);
  const enQuota = limit - trQuota;

  const discovered: DiscoveredCreator[] = [];

  if (trQuota > 0) {
    const trTavily = await discoverFromTavilyIfConfigured("tr", seenHashes, contactedEmails, Math.min(2, trQuota));
    discovered.push(...trTavily);
    const remTr = trQuota - trTavily.length;
    if (remTr > 0) {
      const trPods = await discoverFromApplePodcasts("tr", seenHashes, contactedEmails, remTr);
      discovered.push(...trPods);
    }
  }

  if (enQuota > 0) {
    const enTavily = await discoverFromTavilyIfConfigured("en", seenHashes, contactedEmails, Math.min(2, enQuota));
    discovered.push(...enTavily);
    const remEn = enQuota - enTavily.length;
    if (remEn > 0) {
      const enPods = await discoverFromApplePodcasts("en", seenHashes, contactedEmails, remEn);
      discovered.push(...enPods);
    }
  }

  // Dedupe within this batch
  const uniqueBatch: DiscoveredCreator[] = [];
  const batchEmails = new Set<string>();
  for (const c of discovered) {
    if (batchEmails.has(c.email)) continue;
    batchEmails.add(c.email);
    uniqueBatch.push(c);
  }

  if (uniqueBatch.length === 0) {
    console.warn("[outreach] Yeni doğrulanmış e-postalı içerik üreticisi bulunamadı.");
    return;
  }

  console.log(`[outreach] ${uniqueBatch.length} yeni doğrulanmış içerik üreticisi bulundu; kişiselleştirilmiş taslaklar hazırlanıyor...`);

  const ai = new GoogleGenAI({ apiKey: geminiKey });
  const createdLogs: OutreachDraftLogItem[] = [];

  for (const creator of uniqueBatch) {
    const draft = await generatePersonalizedEmail(ai, model, brandGuide, creator);
    if (!draft.body.trim()) continue;

    const { ok, draftId } = await createGmailOutreachDraft(
      accessToken,
      creator.email,
      draft.subject,
      draft.body
    );
    const h = hashEmail(creator.email);
    seenHashes.add(h);

    const logItem: OutreachDraftLogItem = {
      id: `outreach-${Date.now()}-${createdLogs.length + 1}`,
      createdAt: new Date().toISOString(),
      creatorName: creator.creatorName,
      channelTitle: creator.channelTitle,
      platform: creator.platform,
      language: creator.language,
      maskedEmail: maskEmail(creator.email),
      latestTopic: creator.latestTopic,
      subject: draft.subject,
      previewTr: draft.previewTr,
      draftCreated: ok,
      draftId,
      status: ok ? "draft" : undefined,
    };

    createdLogs.push(logItem);
    console.log(
      `[outreach] ${ok ? "✓ Gmail Taslak oluşturuldu" : "✗ Taslak başarısız"}: ${creator.channelTitle} (${logItem.maskedEmail})`
    );
  }

  state.outreachDrafts = [...createdLogs, ...(state.outreachDrafts ?? [])].slice(0, 40);
  state.outreachEmailHashes = Array.from(seenHashes).slice(-500);
  writeStudioState(state);

  const okCount = createdLogs.filter((l) => l.draftCreated).length;
  if (okCount > 0) {
    const lines = createdLogs
      .filter((l) => l.draftCreated)
      .map(
        (l, i) =>
          `<b>${i + 1}) ${escHtml(l.channelTitle)}</b> (${l.language.toUpperCase()})\n` +
          `📧 ${escHtml(l.maskedEmail)} · <i>${escHtml(l.subject)}</i>\n` +
          `💡 ${escHtml(l.previewTr)}`
      );

    await sendTelegramMessage(
      `✉️ <b>${okCount} Yeni İş Birliği Mail Taslağı Gmail'de Hazır!</b>\n` +
        `<i>Otomatik gönderilmedi — Gmail → Taslaklar'ı açıp tek tıkla onaylayıp gönderebilirsin.</i>\n\n` +
        `${lines.join("\n\n")}`,
      {
        parseMode: "HTML",
        topic: "mail",
        buttons: [
          { text: "📬 Gmail Taslakları Aç", url: "https://mail.google.com/mail/u/0/#drafts" },
          ...(studioUrl ? [{ text: "📱 Panelde Gör", url: studioUrl }] : []),
        ],
      }
    );
  }
}

main().catch((err) => {
  console.error("[outreach] Hata:", err);
  process.exit(1);
});
