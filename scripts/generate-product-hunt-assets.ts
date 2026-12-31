import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { chromium, type Browser } from "playwright-core";
import { ensureDir, ROOT_DIR } from "./lib/env.js";

const BASE_URL = "http://localhost:8081";
const PH_ASSETS_DIR = path.join(ROOT_DIR, "product-hunt", "assets");
const RAW_SHOTS_DIR = path.join(PH_ASSETS_DIR, "_raw");

function findChromeExecutable(): string | undefined {
  const candidates = [
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return undefined;
}

function getCurrentIsoWeekKey(): string {
  const now = new Date();
  const date = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
  );
  const dayNum = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(
    ((date.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7
  );
  return `${date.getUTCFullYear()}-W${String(weekNo).padStart(2, "0")}`;
}

function buildEnglishSeed(): Record<string, string> {
  const weekKey = getCurrentIsoWeekKey();

  const watched = [
    {
      id: "movie:157336",
      tmdbId: "157336",
      title: "Interstellar",
      posterUrl: "https://image.tmdb.org/t/p/w500/gEU2QniE6E77NI6lCU6MxlNBvIx.jpg",
      mediaType: "movie",
      rating: 8.5,
      releaseYear: "2014",
    },
    {
      id: "movie:27205",
      tmdbId: "27205",
      title: "Inception",
      posterUrl: "https://image.tmdb.org/t/p/w500/oYuLEt3zVCKq57qu2F8dT7NIa6f.jpg",
      mediaType: "movie",
      rating: 8.4,
      releaseYear: "2010",
    },
    {
      id: "movie:693134",
      tmdbId: "693134",
      title: "Dune: Part Two",
      posterUrl: "https://image.tmdb.org/t/p/w500/1pdfLvkbY9ohJlCjQH2CZjjYVvJ.jpg",
      mediaType: "movie",
      rating: 8.3,
      releaseYear: "2024",
    },
    {
      id: "movie:1124",
      tmdbId: "1124",
      title: "The Prestige",
      posterUrl: "https://image.tmdb.org/t/p/w500/tRNlZbgNCNOpLpbPEz5L8G8A0JN.jpg",
      mediaType: "movie",
      rating: 8.2,
      releaseYear: "2006",
    },
    {
      id: "movie:11324",
      tmdbId: "11324",
      title: "Shutter Island",
      posterUrl: "https://image.tmdb.org/t/p/w500/nrmXQ0zcZUL8jFLrakWc90IR8z9.jpg",
      mediaType: "movie",
      rating: 8.2,
      releaseYear: "2010",
    },
    {
      id: "tv:70523",
      tmdbId: "70523",
      title: "Dark",
      posterUrl: "https://image.tmdb.org/t/p/w500/apbrbWs8M9lyOpJYU5WXrpFbk1Z.jpg",
      mediaType: "tv",
      rating: 8.4,
      releaseYear: "2017",
    },
    {
      id: "tv:95396",
      tmdbId: "95396",
      title: "Severance",
      posterUrl: "https://image.tmdb.org/t/p/w500/pPHpeI2X1qEd1CS1SeyrdhZ4qnT.jpg",
      mediaType: "tv",
      rating: 8.4,
      releaseYear: "2022",
    },
  ];

  const reactions = {
    "movie:157336": "love",
    "movie:27205": "love",
    "movie:693134": "love",
    "movie:1124": "love",
    "tv:70523": "love",
    "tv:95396": "love",
  };

  const weeklyGem = {
    weekKey,
    language: "en",
    item: {
      id: "movie:329865",
      tmdbId: "329865",
      title: "Arrival",
      posterUrl: "https://image.tmdb.org/t/p/w500/x2FJsf1ElAgr63Y3PNPtJrcmpoe.jpg",
      mediaType: "movie",
      rating: 7.6,
      releaseYear: "2016",
      providers: ["Netflix"],
      overview:
        "A linguist works with the military to communicate with alien lifeforms after twelve mysterious spacecraft appear.",
      geminiPitch: "Thoughtful, deeply human sci-fi for fans of Interstellar and Dark.",
    },
    curatorNote: "Quietly breathtaking sci-fi that stays with you long after the credits roll.",
    whyMissed: "Often overshadowed by louder blockbusters, yet one of the smartest films of the decade.",
  };

  const identityCache = {
    language: "en",
    watchedCount: watched.length,
    data: {
      archetypeTitle: "Midnight Plot-Twist Hunter",
      identityEssay:
        "You don't watch movies to zone out — you want credits that leave you staring at the ceiling for 10 minutes. High-concept sci-fi and psychological thrillers are your natural habitat.",
      signatureTraits: ["Twist Obsessed", "Atmospheric Sci-Fi", "Nolan & Villeneuve Fan"],
      topGenres: ["Sci-Fi", "Thriller", "Mystery"],
      eraVibe: "2010s Modern Cinema",
      shareQuote: "If a movie doesn't break my brain a little, did I even watch it?",
    },
  };

  const roastCache = {
    language: "en",
    watchedCount: watched.length,
    data: {
      roastHeadline: "President of the 'Needs Time Travel to Feel Alive' Club",
      roastEssay:
        "Your watchlist reads like a starter pack for the friend who refuses to watch a normal comedy and insists on explaining the ending of Inception at 2 AM.",
      guiltyClues: [
        "Christopher Nolan basically pays rent in your library",
        "You unwind from a 3-hour sci-fi epic by starting Dark",
        "You watch 'Ending Explained' YouTube videos like a sport",
      ],
      redemptionNote: "To be fair, nobody ever regrets handing you the remote on movie night.",
      shareQuote: "My comfort genre is existential dread with a Hans Zimmer score.",
    },
  };

  return {
    "@difi_language": "en",
    "@difi_theme": "dark",
    "@guest_watched_list": JSON.stringify(watched),
    "@difi_user_reactions_v1": JSON.stringify(reactions),
    "@difi_weekly_hidden_gem_v1": JSON.stringify(weeklyGem),
    "@difi_identity_card_v1": JSON.stringify(identityCache),
    "@difi_roast_card_v1": JSON.stringify(roastCache),
  };
}

async function waitForServer(url: string, timeoutMs = 90_000): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // booting
    }
    await new Promise((r) => setTimeout(r, 1200));
  }
  throw new Error(`Expo Web server timed out: ${url}`);
}

function toDataUri(filePath: string): string {
  const buf = fs.readFileSync(filePath);
  return `data:image/png;base64,${buf.toString("base64")}`;
}

async function captureAppScreenshots(browser: Browser): Promise<Record<string, string>> {
  const seed = buildEnglishSeed();
  const context = await browser.newContext({
    viewport: { width: 430, height: 764 },
    deviceScaleFactor: 2,
    locale: "en-US",
    colorScheme: "dark",
  });

  const page = await context.newPage();
  await page.addInitScript((entries: Record<string, string>) => {
    for (const [k, v] of Object.entries(entries)) {
      window.localStorage.setItem(k, v);
    }
  }, seed);

  const paths: Record<string, string> = {};

  // 1. Home
  console.log("[ph-assets] Capturing Home (EN)...");
  await page.goto(`${BASE_URL}/profile`, { waitUntil: "networkidle", timeout: 45_000 });
  await page.getByText("Home", { exact: false }).first().click();
  await page.waitForTimeout(1600);
  paths.home = path.join(RAW_SHOTS_DIR, "home-en.png");
  await page.screenshot({ path: paths.home });

  // 2. Duo Mode (%94 match)
  console.log("[ph-assets] Capturing Duo Mode (EN)...");
  await page.goto(`${BASE_URL}/duo?demo=1`, { waitUntil: "networkidle", timeout: 45_000 });
  await page.getByText("Same Phone", { exact: true }).first().waitFor({ timeout: 20_000 });
  await page.getByText("Same Phone", { exact: true }).first().click();
  await page.waitForTimeout(400);
  await page.getByText("Find Shared Picks", { exact: true }).first().click();
  await page.getByText("94", { exact: false }).first().waitFor({ timeout: 15_000 });
  await page.waitForTimeout(1200);
  paths.duo = path.join(RAW_SHOTS_DIR, "duo-en.png");
  await page.screenshot({ path: paths.duo });

  // 3. Smart Finder (Scene Finder -> Inception)
  console.log("[ph-assets] Capturing Smart Finder (EN)...");
  await page.goto(`${BASE_URL}/finder?demo=1`, { waitUntil: "networkidle", timeout: 45_000 });
  await page.getByText("Scene Finder", { exact: true }).first().waitFor({ timeout: 20_000 });
  await page.getByText("Scene Finder", { exact: true }).first().click();
  await page.waitForTimeout(400);
  const sceneInput = page.locator("textarea, input").first();
  await sceneInput.fill("Dream within a dream heist with a spinning top at the end");
  await page.getByText("Find Title", { exact: true }).first().click();
  await page.getByText("Inception", { exact: false }).first().waitFor({ timeout: 15_000 });
  await page.waitForTimeout(1200);
  paths.finder = path.join(RAW_SHOTS_DIR, "finder-en.png");
  await page.screenshot({ path: paths.finder });

  // 4. Viewing Identity & Roast Me
  console.log("[ph-assets] Capturing Viewing Identity & Roast Me (EN)...");
  await page.goto(`${BASE_URL}/identity`, { waitUntil: "networkidle", timeout: 45_000 });
  await page.getByText("Midnight Plot-Twist Hunter", { exact: false }).first().waitFor({ timeout: 20_000 });
  await page.waitForTimeout(900);
  paths.identity = path.join(RAW_SHOTS_DIR, "identity-en.png");
  await page.screenshot({ path: paths.identity });

  await page.getByText("Roast Me", { exact: true }).first().click();
  await page.waitForTimeout(900);
  paths.roast = path.join(RAW_SHOTS_DIR, "roast-en.png");
  await page.screenshot({ path: paths.roast });

  // 5. Cinema Pharmacy & Context Shield
  console.log("[ph-assets] Capturing Cinema Pharmacy (EN)...");
  await page.goto(`${BASE_URL}/mood?demo=1`, { waitUntil: "networkidle", timeout: 45_000 });
  await page.getByText("Cinema Pharmacy Mode", { exact: false }).first().waitFor({ timeout: 20_000 });
  await page.getByText("Movie", { exact: true }).first().click();
  await page.getByText("Cinema Pharmacy Mode", { exact: false }).first().click();
  await page.waitForTimeout(300);
  const moodInput = page.locator("textarea, input").first();
  await moodInput.fill("Long day of meetings, need something smart and comforting");
  await page.getByText("Write My Prescription", { exact: true }).first().click();
  await page.getByText("Grand Budapest", { exact: false }).first().waitFor({ timeout: 15_000 });
  await page.waitForTimeout(1200);
  paths.pharmacy = path.join(RAW_SHOTS_DIR, "pharmacy-en.png");
  await page.screenshot({ path: paths.pharmacy });

  await context.close();
  return paths;
}

interface SlideSpec {
  fileName: string;
  bgGradient: string;
  glowColor: string;
  eyebrow: string;
  eyebrowColor: string;
  titleHtml: string;
  subtitle: string;
  bullets: string[];
  phones: Array<{ src: string; tiltDeg?: number; scale?: number; offsetY?: number }>;
  footerBadges?: string[];
}

function buildSlideHtml(spec: SlideSpec, iconDataUri: string): string {
  const isDualPhone = spec.phones.length === 2;

  const phonesHtml = spec.phones
    .map((p, idx) => {
      const width = isDualPhone ? 268 : 346;
      const height = Math.round((width * 764) / 430);
      const tilt = p.tiltDeg ?? 0;
      const oy = p.offsetY ?? 0;
      const z = idx === 0 ? 10 : 5;
      const marginLeft = isDualPhone && idx === 1 ? -32 : 0;

      return `
        <div style="
          width: ${width}px;
          height: ${height}px;
          border-radius: 36px;
          padding: 9px;
          background: linear-gradient(145deg, #2D354C 0%, #101420 100%);
          box-shadow: 0 32px 80px rgba(0,0,0,0.68), 0 0 0 1px rgba(255,255,255,0.14);
          transform: translateY(${oy}px) rotate(${tilt}deg);
          position: relative;
          z-index: ${z};
          margin-left: ${marginLeft}px;
          flex-shrink: 0;
        ">
          <div style="
            width: 100%;
            height: 100%;
            border-radius: 28px;
            overflow: hidden;
            background: #0A0D16;
          ">
            <img src="${p.src}" style="width: 100%; height: 100%; object-fit: cover; display: block;" />
          </div>
        </div>
      `;
    })
    .join("");

  const bulletsHtml = spec.bullets
    .map(
      (b) => `
      <div style="display: flex; align-items: flex-start; gap: 12px; margin-bottom: 14px;">
        <span style="
          width: 24px; height: 24px; border-radius: 999px;
          background: ${spec.eyebrowColor}24;
          border: 1.5px solid ${spec.eyebrowColor};
          color: ${spec.eyebrowColor};
          font-size: 13px; font-weight: 900;
          display: flex; align-items: center; justify-content: center;
          flex-shrink: 0; margin-top: 2px;
        ">✓</span>
        <span style="color: #E2E8F0; font-size: 20px; font-weight: 500; line-height: 1.4;">${b}</span>
      </div>
    `
    )
    .join("");

  const badgesHtml = (spec.footerBadges ?? [])
    .map(
      (b) => `
      <span style="
        background: rgba(255,255,255,0.07);
        border: 1px solid rgba(255,255,255,0.14);
        color: #F8FAFC;
        padding: 9px 18px;
        border-radius: 999px;
        font-size: 15px;
        font-weight: 700;
      ">${b}</span>
    `
    )
    .join("");

  return `<!DOCTYPE html>
  <html>
    <head>
      <meta charset="utf-8" />
      <style>
        * { box-sizing: border-box; margin: 0; padding: 0; }
        body {
          width: 1270px;
          height: 760px;
          overflow: hidden;
          font-family: 'Segoe UI', -apple-system, BlinkMacSystemFont, 'Inter', sans-serif;
          background: ${spec.bgGradient};
          color: #FFFFFF;
          position: relative;
        }
      </style>
    </head>
    <body>
      <!-- Ambient Glow -->
      <div style="
        position: absolute;
        width: 680px; height: 680px;
        border-radius: 999px;
        right: -60px; top: 40px;
        background: radial-gradient(circle, ${spec.glowColor} 0%, rgba(0,0,0,0) 70%);
        pointer-events: none;
      "></div>

      <div style="
        width: 100%; height: 100%;
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 54px 66px;
        gap: 44px;
        position: relative;
        z-index: 2;
      ">
        <!-- Left Copy Column -->
        <div style="flex: 1; max-width: ${isDualPhone ? "560px" : "660px"}; display: flex; flex-direction: column; justify-content: center;">
          <!-- Brand Header -->
          <div style="display: flex; align-items: center; gap: 14px; margin-bottom: 28px;">
            <img src="${iconDataUri}" style="width: 44px; height: 44px; border-radius: 12px; box-shadow: 0 6px 18px rgba(0,0,0,0.4);" />
            <span style="font-size: 24px; font-weight: 900; letter-spacing: -0.4px; color: #FFFFFF;">Di-Fi</span>
            <span style="
              margin-left: 8px;
              background: ${spec.eyebrowColor}22;
              border: 1px solid ${spec.eyebrowColor}66;
              color: ${spec.eyebrowColor};
              padding: 6px 16px;
              border-radius: 999px;
              font-size: 14px;
              font-weight: 800;
              letter-spacing: 0.8px;
              text-transform: uppercase;
            ">${spec.eyebrow}</span>
          </div>

          <h1 style="
            font-size: ${isDualPhone ? "48px" : "52px"};
            font-weight: 900;
            line-height: 1.12;
            letter-spacing: -1.1px;
            color: #FFFFFF;
            margin-bottom: 20px;
          ">${spec.titleHtml}</h1>

          <p style="
            font-size: 21px;
            font-weight: 400;
            line-height: 1.48;
            color: #94A3B8;
            margin-bottom: 28px;
          ">${spec.subtitle}</p>

          <div>${bulletsHtml}</div>

          ${
            badgesHtml
              ? `<div style="display: flex; flex-wrap: wrap; gap: 12px; margin-top: 16px;">${badgesHtml}</div>`
              : ""
          }
        </div>

        <!-- Right Device Showcase Column -->
        <div style="display: flex; align-items: center; justify-content: center; flex-shrink: 0;">
          ${phonesHtml}
        </div>
      </div>
    </body>
  </html>`;
}

async function main() {
  ensureDir(PH_ASSETS_DIR);
  ensureDir(RAW_SHOTS_DIR);

  const iconSource = path.join(ROOT_DIR, "difi-projedosyaları", "assets", "images", "difi-logo.png");
  const thumbOut = path.join(PH_ASSETS_DIR, "00-thumbnail-240x240.png");

  // Wait for Expo Web
  console.log(`[ph-assets] Expo Web bekleniyor (${BASE_URL})...`);
  await waitForServer(BASE_URL);

  const browser = await chromium.launch({
    headless: true,
    executablePath: findChromeExecutable(),
  });

  try {
    // 1. Render crisp 240x240 Product Hunt thumbnail from real Di-Fi icon
    const iconUri = toDataUri(iconSource);
    const thumbPage = await browser.newPage({
      viewport: { width: 240, height: 240 },
      deviceScaleFactor: 1,
    });
    await thumbPage.setContent(
      `<!DOCTYPE html><html><body style="margin:0;width:240px;height:240px;overflow:hidden;background:#1D1D1F;"><img src="${iconUri}" style="width:240px;height:240px;display:block;object-fit:cover;" /></body></html>`,
      { waitUntil: "load" }
    );
    await thumbPage.screenshot({ path: thumbOut });
    await thumbPage.close();
    console.log(`[ph-assets] Thumbnail hazır (240x240): ${thumbOut}`);

    // 2. Capture real English mobile screenshots from live Expo Web
    const raw = await captureAppScreenshots(browser);

    const slides: SlideSpec[] = [
      {
        fileName: "01-hero.png",
        bgGradient: "linear-gradient(135deg, #070B18 0%, #101935 52%, #080B14 100%)",
        glowColor: "rgba(245, 158, 11, 0.24)",
        eyebrow: "Indie Movie & TV Picker",
        eyebrowColor: "#F59E0B",
        titleHtml: `End the 40-minute <span style="color:#FBBF24">"What should we watch?"</span> debate.`,
        subtitle:
          "Built by a solo indie developer to replace endless scrolling with Duo Mode, Frame Finder, Taste Roasts, and Cinema Prescriptions.",
        bullets: [],
        phones: [
          { src: toDataUri(raw.duo), tiltDeg: -3, offsetY: -8 },
          { src: toDataUri(raw.home), tiltDeg: 4, offsetY: 22 },
        ],
        footerBadges: ["iOS & Android", "Zero Banner Ads", "No Forced Pop-ups", "Free to Start"],
      },
      {
        fileName: "02-duo-mode.png",
        bgGradient: "linear-gradient(135deg, #0A0D1A 0%, #1A1438 55%, #070912 100%)",
        glowColor: "rgba(56, 189, 248, 0.25)",
        eyebrow: "Duo Mode",
        eyebrowColor: "#38BDF8",
        titleHtml: `Blend two tastes into a <span style="color:#38BDF8">94% match</span> in seconds.`,
        subtitle:
          "One wants sci-fi, the other wants comedy. Stop compromising before dinner gets cold.",
        bullets: [
          "Join with a room code (DF-XXXX) or match instantly on the same phone",
          "Calculates your real Taste Compatibility score and shared vibe",
          "Picks movies & shows you will BOTH actually want to watch",
        ],
        phones: [{ src: toDataUri(raw.duo), tiltDeg: -2 }],
      },
      {
        fileName: "03-frame-finder.png",
        bgGradient: "linear-gradient(135deg, #080F17 0%, #0E2532 55%, #060B12 100%)",
        glowColor: "rgba(45, 212, 191, 0.24)",
        eyebrow: "Smart Finder",
        eyebrowColor: "#2DD4BF",
        titleHtml: `Name any movie from a <span style="color:#2DD4BF">single screenshot</span> or vague memory.`,
        subtitle:
          "Stop asking 'What movie is this?' in TikTok and Reels comments.",
        bullets: [
          "Frame Finder: upload a scene screenshot for instant title matching",
          "Scene Finder: describe a fuzzy scene in your own words",
          "Privacy-first — screenshots are never stored on servers",
        ],
        phones: [{ src: toDataUri(raw.finder), tiltDeg: 2 }],
      },
      {
        fileName: "04-roast-and-identity.png",
        bgGradient: "linear-gradient(135deg, #160A10 0%, #2B101D 52%, #0B060B 100%)",
        glowColor: "rgba(251, 113, 133, 0.28)",
        eyebrow: "Roast Me & Identity",
        eyebrowColor: "#FB7185",
        titleHtml: `Get your film taste <span style="color:#FB7185">brutally roasted</span> & share it.`,
        subtitle:
          "Di-Fi reads your watch history to craft your Cinema Identity archetype — or judge your guilty pleasures.",
        bullets: [
          "Shareable poster-style cards built for Stories, Reels & X",
          "Spot your signature genres, era vibe & director obsessions",
        ],
        phones: [
          { src: toDataUri(raw.roast), tiltDeg: -3, offsetY: -6 },
          { src: toDataUri(raw.identity), tiltDeg: 3, offsetY: 20 },
        ],
      },
      {
        fileName: "05-cinema-pharmacy.png",
        bgGradient: "linear-gradient(135deg, #091214 0%, #102A26 55%, #070C0E 100%)",
        glowColor: "rgba(52, 211, 153, 0.24)",
        eyebrow: "Cinema Pharmacy & Shields",
        eyebrowColor: "#34D399",
        titleHtml: `A tailored <span style="color:#34D399">Cinema Prescription</span> for your exact mood.`,
        subtitle:
          "Tell Di-Fi how your day went — and protect the vibe with one-tap Context Shields.",
        bullets: [
          "Cinema Pharmacy turns your real day into comforting film picks",
          "Context Shields: Family-Safe, Mealtime, First Date & Group Night",
          "Break Out of Comfort Zone mode when you want something fresh",
        ],
        phones: [{ src: toDataUri(raw.pharmacy), tiltDeg: -2 }],
      },
    ];

    const renderPage = await browser.newPage({
      viewport: { width: 1270, height: 760 },
      deviceScaleFactor: 1,
    });

    for (const slide of slides) {
      const html = buildSlideHtml(slide, iconUri);
      await renderPage.setContent(html, { waitUntil: "load" });
      await renderPage.waitForTimeout(200);
      const outPath = path.join(PH_ASSETS_DIR, slide.fileName);
      await renderPage.screenshot({ path: outPath });
      console.log(`[ph-assets] Slide hazır (1270x760): ${outPath}`);
    }

    await renderPage.close();
  } finally {
    await browser.close();
    try {
      fs.rmSync(RAW_SHOTS_DIR, { recursive: true, force: true });
    } catch {
      // ignore
    }
  }

  console.log("\n=== PRODUCT HUNT GÖRSELLERİ TAMAMLANDI ===");
}

main().catch((err) => {
  console.error("[ph-assets] Hata:", err);
  process.exit(1);
});
