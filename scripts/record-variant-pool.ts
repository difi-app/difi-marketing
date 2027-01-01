import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { chromium, type Browser, type Page } from "playwright-core";
import { APP_RECORDINGS_DIR, ensureDir, OUTPUT_DIR } from "./lib/env.js";

const BASE_URL = "http://localhost:8081";
const SCREENS_OUT_DIR = path.join(APP_RECORDINGS_DIR, "screens");
const TMP_DIR = path.join(OUTPUT_DIR, "tmp-variant-pool");

const POSTERS = {
  knivesOut: "https://image.tmdb.org/t/p/w500/tZ6ABcJr1GeGff7fyEsReWXnXN.jpg",
  intouchables: "https://image.tmdb.org/t/p/w500/tiyHlhIS4Tm6HK8XdwRZX4cc4tS.jpg",
  parasite: "https://image.tmdb.org/t/p/w500/7IiTTgloJzvGI1TAYymCfbfl3vT.jpg",
  prestige: "https://image.tmdb.org/t/p/w500/tRNlZbgNCNOpLpbPEz5L8G8A0JN.jpg",
  goneGirl: "https://image.tmdb.org/t/p/w500/ukTOTpF1KK2L4qURnFsGtWpjYO.jpg",
  invisibleGuest: "https://image.tmdb.org/t/p/w500/pppmnzEYHLKsvAxToHOR0J69xnp.jpg",
  truman: "https://image.tmdb.org/t/p/w500/vuza0WqY239yBXOadKlGwJsZJFE.jpg",
  eternalSunshine: "https://image.tmdb.org/t/p/w500/zZl2T3yj80dwaWBeOWZQoFOJwGe.jpg",
  matrix: "https://image.tmdb.org/t/p/w500/dXNAPwY7VrqMAo51EKhhCJfaGb5.jpg",
  bladeRunner: "https://image.tmdb.org/t/p/w500/yTk0pkcjIRTbbAfJ12ZVW0Cebk0.jpg",
  soul: "https://image.tmdb.org/t/p/w500/nEnPHSZlr0zOqW1LVyFrkvbyhpr.jpg",
  forrestGump: "https://image.tmdb.org/t/p/w500/Cw4hIUIAmSYfK9QfaUW5igp9La.jpg",
  laLaLand: "https://image.tmdb.org/t/p/w500/xDBZNak6HyOEjKIbrjqDxllWXRn.jpg",
  catchMe: "https://image.tmdb.org/t/p/w500/pMuNEWOF5Rio9PA7ZblZMkoaN2W.jpg",
};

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

async function waitForServer(url: string, timeoutMs = 120_000): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // booting
    }
    await new Promise((r) => setTimeout(r, 1500));
  }
  throw new Error(`Expo Web sunucusu zaman aşımına uğradı: ${url}`);
}

/**
 * Preloads movie poster URLs into the browser cache so posters appear instantly with zero flicker.
 */
async function preloadImages(page: Page, urls: string[]) {
  await page.evaluate(async (imgUrls: string[]) => {
    await Promise.all(
      imgUrls.map(
        (u) =>
          new Promise<void>((resolve) => {
            const img = new Image();
            img.onload = () => resolve();
            img.onerror = () => resolve();
            img.src = u;
          })
      )
    );
  }, urls);
}

/**
 * Silky-smooth 60fps cubic ease-in-out scroll on the active scrollable container (zero wheel stutter!).
 */
async function butterScroll(page: Page, deltaY: number, durationMs = 1600) {
  await page.evaluate(
    `new Promise((resolve) => {
      const all = Array.from(document.querySelectorAll("*"));
      let best = null;
      let maxOverflow = 0;
      for (const el of all) {
        const oy = window.getComputedStyle(el).overflowY;
        if (oy === "auto" || oy === "scroll") {
          const diff = el.scrollHeight - el.clientHeight;
          if (diff > maxOverflow) { maxOverflow = diff; best = el; }
        }
      }
      const scroller = best || document.scrollingElement || document.documentElement;
      const startTop = scroller.scrollTop;
      const startTime = performance.now();
      const dy = ${Number(deltaY)};
      const dur = ${Number(durationMs)};
      function tick(now) {
        const t = Math.min(1, (now - startTime) / dur);
        const eased = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
        scroller.scrollTop = startTop + dy * eased;
        if (t < 1) requestAnimationFrame(tick);
        else resolve();
      }
      requestAnimationFrame(tick);
    })`
  );
}

function buildBaseSeed(): Record<string, string> {
  const watched = [
    {
      id: "movie:546554",
      tmdbId: "546554",
      title: "Bıçaklar Çekildi",
      posterUrl: POSTERS.knivesOut,
      mediaType: "movie",
      rating: 7.8,
      releaseYear: "2019",
      overview: "Zeki bir dedektifin gizemli malikane cinayetini çözdüğü tempolu polisiye.",
    },
    {
      id: "movie:77338",
      tmdbId: "77338",
      title: "Can Dostum",
      posterUrl: POSTERS.intouchables,
      mediaType: "movie",
      rating: 8.3,
      releaseYear: "2011",
      overview: "İki zıt karakterin hayatı değiştiren sıcacık dostluk hikayesi.",
    },
    {
      id: "movie:496243",
      tmdbId: "496243",
      title: "Parazit",
      posterUrl: POSTERS.parasite,
      mediaType: "movie",
      rating: 8.5,
      releaseYear: "2019",
      overview: "İki ailenin kesişen dünyasında gerilim ve kara mizah dolu başyapıt.",
    },
    {
      id: "movie:1124",
      tmdbId: "1124",
      title: "Prestij",
      posterUrl: POSTERS.prestige,
      mediaType: "movie",
      rating: 8.2,
      releaseYear: "2006",
      overview: "İki rakip sihirbazın nihai illüzyon uğruna girdiği takıntılı rekabet.",
    },
    {
      id: "movie:210577",
      tmdbId: "210577",
      title: "Kayıp Kız",
      posterUrl: POSTERS.goneGirl,
      mediaType: "movie",
      rating: 7.9,
      releaseYear: "2014",
      overview: "Beşinci evlilik yıl dönümünde kaybolan bir eşin ardından patlayan şok edici sırlar.",
    },
    {
      id: "movie:37165",
      tmdbId: "37165",
      title: "Truman Show",
      posterUrl: POSTERS.truman,
      mediaType: "movie",
      rating: 8.2,
      releaseYear: "1998",
      overview: "Tüm hayatı dev bir televizyon setinde geçen adamın uyanışı.",
    },
    {
      id: "movie:603",
      tmdbId: "603",
      title: "Matrix",
      posterUrl: POSTERS.matrix,
      mediaType: "movie",
      rating: 8.3,
      releaseYear: "1999",
      overview: "Gerçeklik simülasyonundan uyanan Neo'nun efsanevi mücadelesi.",
    },
    {
      id: "movie:508442",
      tmdbId: "508442",
      title: "Soul",
      posterUrl: POSTERS.soul,
      mediaType: "movie",
      rating: 8.1,
      releaseYear: "2020",
      overview: "Hayatın kıvılcımını arayan bir caz öğretmeninin dokunaklı yolculuğu.",
    },
  ];

  const reactions: Record<string, string> = {
    "movie:546554": "love",
    "movie:77338": "love",
    "movie:496243": "love",
    "movie:1124": "love",
    "movie:210577": "love",
    "movie:37165": "love",
    "movie:603": "love",
    "movie:508442": "like",
  };

  return {
    "@difi_language": "tr",
    "@difi_theme": "dark",
    "@guest_watched_list": JSON.stringify(watched),
    "@watchlist_later": JSON.stringify([]),
    "@difi_user_reactions_v1": JSON.stringify(reactions),
  };
}

async function recordVariant(
  browser: Browser,
  extraSeed: Record<string, string>,
  preloadPosterUrls: string[],
  fileName: string,
  route: string,
  runActions: (page: Page) => Promise<void>
): Promise<string> {
  const scenarioTmp = path.join(TMP_DIR, fileName.replace(/\.mp4$/, ""));
  ensureDir(scenarioTmp);

  const seed = { ...buildBaseSeed(), ...extraSeed };

  // Match recordVideo.size to viewport so Playwright fills 100% edge-to-edge with ZERO grey margins!
  const context = await browser.newContext({
    viewport: { width: 430, height: 764 },
    deviceScaleFactor: 2,
    locale: "tr-TR",
    colorScheme: "dark",
    recordVideo: {
      dir: scenarioTmp,
      size: { width: 430, height: 764 },
    },
  });

  const page = await context.newPage();
  await page.addInitScript((entries: Record<string, string>) => {
    try {
      for (const [k, v] of Object.entries(entries)) {
        window.localStorage.setItem(k, v);
      }
    } catch {
      // ignore
    }
  }, seed);

  console.log(`\n[variant-rec] Başlıyor: ${fileName} -> ${route}`);
  const tStart = Date.now();
  try {
    await page.goto(`${BASE_URL}${route}`, { waitUntil: "networkidle", timeout: 45_000 });
  } catch {
    await page.waitForTimeout(1500);
  }

  // Preload all posters BEFORE recording starts so results snap in instantly!
  await preloadImages(page, preloadPosterUrls);
  await page.waitForTimeout(300);

  const trimStartSec = Number(((Date.now() - tStart) / 1000).toFixed(2));

  await runActions(page);

  const rawVideoPath = await page.video()?.path();
  await context.close();

  if (!rawVideoPath || !fs.existsSync(rawVideoPath)) {
    throw new Error(`${fileName} ham videosu bulunamadı.`);
  }

  const outMp4 = path.join(SCREENS_OUT_DIR, fileName);
  execFileSync(
    "ffmpeg",
    [
      "-y",
      "-ss",
      String(trimStartSec),
      "-i",
      rawVideoPath,
      "-vf",
      "scale=1080:1920:flags=lanczos,fps=30",
      "-c:v",
      "libx264",
      "-pix_fmt",
      "yuv420p",
      "-preset",
      "medium",
      "-crf",
      "18",
      "-movflags",
      "+faststart",
      "-an",
      outMp4,
    ],
    { stdio: "ignore" }
  );

  try {
    fs.rmSync(scenarioTmp, { recursive: true, force: true });
  } catch {
    // ignore
  }

  const sizeKb = Math.round(fs.statSync(outMp4).size / 1024);
  console.log(`[variant-rec] TAMAM: ${fileName} (${sizeKb} KB, trim=${trimStartSec}s)`);
  return outMp4;
}

async function main() {
  ensureDir(SCREENS_OUT_DIR);
  ensureDir(TMP_DIR);

  console.log(`[variant-rec] Expo Web bekleniyor (${BASE_URL})...`);
  await waitForServer(BASE_URL);
  console.log("[variant-rec] Expo Web hazır! 8 yeni pürüzsüz ekran kaydı başlıyor...");

  const browser = await chromium.launch({
    headless: true,
    executablePath: findChromeExecutable(),
  });

  try {
    // =========================================================================
    // 1. DUO VARIANT B — Komedi & Zeki Polisiye (%91 Zevk Uyumu)
    // =========================================================================
    await recordVariant(
      browser,
      {
        "@difi_demo_duo": JSON.stringify({
          compatibilityScore: 91,
          sharedVibe:
            "Biri sıcak mizah diğeri sürükleyici gizem seviyor; zeki, temposu hiç düşmeyen filmlerde buluşuyorsunuz.",
          overlapGenres: [35, 9648, 18],
          items: [
            {
              id: "movie:546554",
              tmdbId: "546554",
              title: "Bıçaklar Çekildi",
              posterUrl: POSTERS.knivesOut,
              mediaType: "movie",
              rating: 7.8,
              releaseYear: "2019",
              providers: ["Prime Video"],
              geminiPitch: "Hem bol kahkahalı hem de son dakikaya kadar katili tahmin ettiren modern polisiye.",
            },
            {
              id: "movie:77338",
              tmdbId: "77338",
              title: "Can Dostum",
              posterUrl: POSTERS.intouchables,
              mediaType: "movie",
              rating: 8.3,
              releaseYear: "2011",
              providers: ["Netflix"],
              geminiPitch: "İkinizin de yüzünde kocaman bir gülümseme bırakacak samimi ve akıcı klasik.",
            },
            {
              id: "movie:496243",
              tmdbId: "496243",
              title: "Parazit",
              posterUrl: POSTERS.parasite,
              mediaType: "movie",
              rating: 8.5,
              releaseYear: "2019",
              providers: ["Prime Video", "MUBI"],
              geminiPitch: "Kara mizahla gerilimi kusursuz harmanlayan, tek an bile sıkmayan başyapıt.",
            },
          ],
        }),
      },
      [POSTERS.knivesOut, POSTERS.intouchables, POSTERS.parasite],
      "02b-iki-kisilik-komedi.mp4",
      "/duo?demo=1",
      async (page) => {
        await page.getByText("Aynı Telefondan", { exact: false }).waitFor({ timeout: 20_000 });
        await page.waitForTimeout(450);
        await page.getByText("Aynı Telefondan", { exact: false }).click();
        await page.waitForTimeout(400);
        const inputs = page.locator("input, textarea");
        await inputs.nth(0).click();
        await inputs.nth(0).type("Komedi ve zeki gizem karışımı olsun", { delay: 22 });
        await page.waitForTimeout(250);
        await inputs.nth(1).click();
        await inputs.nth(1).type("Bıçaklar Çekildi, Parazit, Can Dostum", { delay: 22 });
        await page.waitForTimeout(350);
        await page.getByText("Ortak Önerileri Getir", { exact: false }).click();
        await page.getByText("%91", { exact: false }).waitFor({ timeout: 15_000 });
        await page.waitForTimeout(1300);
        await butterScroll(page, 460, 2200);
        await page.waitForTimeout(1400);
      }
    );

    // =========================================================================
    // 2. DUO VARIANT C — Ters Köşe Gerilim Gecesi (%96 Zevk Uyumu)
    // =========================================================================
    await recordVariant(
      browser,
      {
        "@difi_demo_duo": JSON.stringify({
          compatibilityScore: 96,
          sharedVibe:
            "İkiniz de finalde ağzı açık bırakan ters köşe gerilim ve zihin oyunlarında zirve uyum yakalıyorsunuz.",
          overlapGenres: [53, 9648, 80],
          items: [
            {
              id: "movie:1124",
              tmdbId: "1124",
              title: "Prestij",
              posterUrl: POSTERS.prestige,
              mediaType: "movie",
              rating: 8.2,
              releaseYear: "2006",
              providers: ["Prime Video", "Apple TV"],
              geminiPitch: "İki sihirbazın rekabeti üzerinden finalde tüm taşları yerinden oynatan başyapıt.",
            },
            {
              id: "movie:210577",
              tmdbId: "210577",
              title: "Kayıp Kız",
              posterUrl: POSTERS.goneGirl,
              mediaType: "movie",
              rating: 7.9,
              releaseYear: "2014",
              providers: ["Disney+"],
              geminiPitch: "İzledikten sonra saatlerce tartışacağınız, ters köşesiyle şok eden psikolojik gerilim.",
            },
            {
              id: "movie:411088",
              tmdbId: "411088",
              title: "Görünmeyen Misafir",
              posterUrl: POSTERS.invisibleGuest,
              mediaType: "movie",
              rating: 8.1,
              releaseYear: "2016",
              providers: ["Netflix"],
              geminiPitch: "İlk 10 dakikada kilitleyip finalde koltuktan zıplatan İspanyol gizem gerilimi.",
            },
          ],
        }),
      },
      [POSTERS.prestige, POSTERS.goneGirl, POSTERS.invisibleGuest],
      "02c-iki-kisilik-gerilim.mp4",
      "/duo?demo=1",
      async (page) => {
        await page.getByText("Aynı Telefondan", { exact: false }).waitFor({ timeout: 20_000 });
        await page.waitForTimeout(450);
        await page.getByText("Aynı Telefondan", { exact: false }).click();
        await page.waitForTimeout(400);
        const inputs = page.locator("input, textarea");
        await inputs.nth(0).click();
        await inputs.nth(0).type("Finali ters köşe gerilim olsun", { delay: 22 });
        await page.waitForTimeout(250);
        await inputs.nth(1).click();
        await inputs.nth(1).type("Prestij, Kayıp Kız, Zindan Adası", { delay: 22 });
        await page.waitForTimeout(350);
        await page.getByText("Ortak Önerileri Getir", { exact: false }).click();
        await page.getByText("%96", { exact: false }).waitFor({ timeout: 15_000 });
        await page.waitForTimeout(1300);
        await butterScroll(page, 460, 2200);
        await page.waitForTimeout(1400);
      }
    );

    // =========================================================================
    // 3. FINDER VARIANT B — Truman Show Sahne Arama
    // =========================================================================
    await recordVariant(
      browser,
      {
        "@difi_demo_finder": JSON.stringify({
          resultNote:
            "Tüm hayatının dev bir stüdyoda gizli kameralarla yayınlandığını fark eden adam sahnesi doğrudan bu klasiğe işaret ediyor.",
          matches: [
            {
              item: {
                id: "movie:37165",
                tmdbId: "37165",
                title: "Truman Show",
                posterUrl: POSTERS.truman,
                mediaType: "movie",
                rating: 8.2,
                releaseYear: "1998",
                providers: ["Prime Video", "Apple TV"],
                overview: "Doğduğu günden beri 24 saat canlı yayınlanan dev bir sette yaşadığını keşfeden Truman'ın özgürlük kaçışı.",
              },
              matchReason: "Gizli kameralar, yapay kasaba ve gökyüzü duvarına çarpan tekne sahnesi bu filme ait.",
            },
            {
              item: {
                id: "movie:38",
                tmdbId: "38",
                title: "Sil Baştan",
                posterUrl: POSTERS.eternalSunshine,
                mediaType: "movie",
                rating: 8.1,
                releaseYear: "2004",
                providers: ["Prime Video"],
                overview: "Ayrılık sonrası hafızasından anılarını sildiren çiftin zihin içi yolculuğu.",
              },
              matchReason: "Jim Carrey'nin dramatik başrolü ve gerçeklik sorgulayan atmosferiyle sıkça karıştırılır.",
            },
          ],
        }),
      },
      [POSTERS.truman, POSTERS.eternalSunshine],
      "05b-akilli-bulucu-truman.mp4",
      "/finder?demo=1",
      async (page) => {
        await page.getByText("Neydi O Film?", { exact: false }).waitFor({ timeout: 20_000 });
        await page.waitForTimeout(550);
        await page.getByText("Neydi O Film?", { exact: false }).click();
        await page.waitForTimeout(450);
        const sceneInput = page.locator("textarea, input").first();
        await sceneInput.click();
        await sceneInput.type(
          "Hayatı gizli kameralarla 24 saat yayınlanan adam gerçeği fark ediyor",
          { delay: 22 }
        );
        await page.waitForTimeout(400);
        await page.getByText("Yapımı Bul", { exact: false }).click();
        await page.getByText("Truman Show", { exact: false }).waitFor({ timeout: 15_000 });
        await page.waitForTimeout(1300);
        await butterScroll(page, 420, 2100);
        await page.waitForTimeout(1300);
      }
    );

    // =========================================================================
    // 4. FINDER VARIANT C — Matrix Kırmızı Hap / Mermi Sahnesi
    // =========================================================================
    await recordVariant(
      browser,
      {
        "@difi_demo_finder": JSON.stringify({
          resultNote:
            "Kırmızı hap mı mavi hap mı seçimi ve ağır çekimde mermilerden eğilerek kaçma sahnesi doğrudan 1999 bilimkurgu efsanesine ait.",
          matches: [
            {
              item: {
                id: "movie:603",
                tmdbId: "603",
                title: "Matrix",
                posterUrl: POSTERS.matrix,
                mediaType: "movie",
                rating: 8.3,
                releaseYear: "1999",
                providers: ["Prime Video", "Apple TV"],
                overview: "Gerçek sandığı dünyanın bir simülasyon olduğunu öğrenen Neo'nun uyanış hikayesi.",
              },
              matchReason: "Kırmızı/mavi hap sahnesi ve ikonik bullet-time mermilerden kaçış sahnesi bu filmdedir.",
            },
            {
              item: {
                id: "movie:335984",
                tmdbId: "335984",
                title: "Blade Runner 2049: Bıçak Sırtı",
                posterUrl: POSTERS.bladeRunner,
                mediaType: "movie",
                rating: 7.6,
                releaseYear: "2017",
                providers: ["Netflix"],
                overview: "Distopik gelecekte eski bir sırrın peşine düşen dedektifin atmosferik yolculuğu.",
              },
              matchReason: "Benzer cyberpunk distopya atmosferi nedeniyle alternatif olarak önerildi.",
            },
          ],
        }),
      },
      [POSTERS.matrix, POSTERS.bladeRunner],
      "05c-akilli-bulucu-matrix.mp4",
      "/finder?demo=1",
      async (page) => {
        await page.getByText("Neydi O Film?", { exact: false }).waitFor({ timeout: 20_000 });
        await page.waitForTimeout(550);
        await page.getByText("Neydi O Film?", { exact: false }).click();
        await page.waitForTimeout(450);
        const sceneInput = page.locator("textarea, input").first();
        await sceneInput.click();
        await sceneInput.type(
          "Kırmızı hap mı mavi hap mı diye soruyorlar, mermilerden eğilerek kaçıyor",
          { delay: 22 }
        );
        await page.waitForTimeout(400);
        await page.getByText("Yapımı Bul", { exact: false }).click();
        await page.getByText("Matrix", { exact: false }).waitFor({ timeout: 15_000 });
        await page.waitForTimeout(1300);
        await butterScroll(page, 420, 2100);
        await page.waitForTimeout(1300);
      }
    );

    // =========================================================================
    // 5. ROAST VARIANT B — Konfor Alanı Müptelası (Aynı Dizileri 7. Kez Açanlar)
    // =========================================================================
    await recordVariant(
      browser,
      {
        "@difi_identity_card_v1": JSON.stringify({
          language: "tr",
          watchedCount: 8,
          data: {
            archetypeTitle: "Konfor Alanı Müptelası",
            identityEssay:
              "Yeni bir diziye başlamanın verdiği stresten kaçıp tanıdık karakterlerin kucağına sığınan gerçek bir nostalji koruyucususun.",
            signatureTraits: ["Klasik Komedi Tutkunu", "Tekrar İzleme Ustası", "Sıcak Atmosfer Avcısı"],
            topGenres: ["Komedi", "Dram", "Romantik"],
            eraVibe: "2000'ler Altın Nostalji",
            shareQuote: "Bildiğim bölümü 7. kez açmak en güvenli limandır.",
          },
        }),
        "@difi_roast_card_v1": JSON.stringify({
          language: "tr",
          watchedCount: 8,
          data: {
            roastHeadline: "Aynı 3 Diziyi 7. Kez Açıp Yeni Bir Şey İzledim Sananlar Kulübü",
            roastEssay:
              "Yeni film seçmek için 40 dakika fragman izleyip sonunda yine ezbere bildiğin dizinin 3. sezonunu açan o efsane kişisin.",
            guiltyClues: [
              "Fragman izleme süren film izleme sürenden uzun",
              "Yeni diziye başlamaya korkup 10 dakikada klasiklere dönüyorsun",
              "Listende 2015 sonrası yapım görünce hafif panikliyorsun",
            ],
            redemptionNote: "Yine de moralin bozukken ne açacağını senden iyi bilen yok.",
            shareQuote: "Risk alacağıma konfor dizimi açarım.",
          },
        }),
      },
      [],
      "08b-beni-yargila-nostalji.mp4",
      "/identity",
      async (page) => {
        await page.getByText("Konfor Alanı Müptelası", { exact: false }).waitFor({ timeout: 20_000 });
        await page.waitForTimeout(1600);
        await butterScroll(page, 260, 1400);
        await page.waitForTimeout(450);
        await butterScroll(page, -260, 700);
        await page.getByText("Beni Yargıla", { exact: false }).click();
        await page.waitForTimeout(1500);
        await butterScroll(page, 380, 2200);
        await page.waitForTimeout(1500);
      }
    );

    // =========================================================================
    // 6. ROAST VARIANT C — Gece 2'de Işık Açık Gerilimci
    // =========================================================================
    await recordVariant(
      browser,
      {
        "@difi_identity_card_v1": JSON.stringify({
          language: "tr",
          watchedCount: 8,
          data: {
            archetypeTitle: "Gece 2'de Işık Açık Gerilimci",
            identityEssay:
              "Karanlık gizemler, güvenilmez anlatıcılar ve nabzı 120'ye çıkaran ters köşeler senin doğal yaşam alanın.",
            signatureTraits: ["Psikolojik Gerilim Tutkunu", "Ters Köşe Dedektifi", "Gece Maratoncusu"],
            topGenres: ["Gerilim", "Gizem", "Suç"],
            eraVibe: "Karanlık Modern Gerilim",
            shareQuote: "Mutlu sonlu film izleyince kendimi kandırılmış hissediyorum.",
          },
        }),
        "@difi_roast_card_v1": JSON.stringify({
          language: "tr",
          watchedCount: 8,
          data: {
            roastHeadline: "Mutlu Son Görünce Göz Deviren Psikolojik Gerilim Bağımlısı",
            roastEssay:
              "Arkadaş grubuna 'hafif bir şey açalım' deyip herkesi travmaya sokan o tehlikeli sinema küratörüsün.",
            guiltyClues: [
              "Sıcak bir aile filmi açınca ters köşe bekleyip geriliyorsun",
              "Finalde herkes hayatta kalırsa filme 4 puan kırıyorsun",
              "Gece yarısı gerilim izleyip koridor ışığını açık bırakıyorsun",
            ],
            redemptionNote: "Kabul edelim, senin önerdiğin hiçbir filmde kimse uyuyakalmıyor.",
            shareQuote: "Gerilmiyorsam o film bitmemiştir.",
          },
        }),
      },
      [],
      "08c-beni-yargila-gerilim.mp4",
      "/identity",
      async (page) => {
        await page.getByText("Gece 2'de Işık Açık Gerilimci", { exact: false }).waitFor({ timeout: 20_000 });
        await page.waitForTimeout(1600);
        await butterScroll(page, 260, 1400);
        await page.waitForTimeout(450);
        await butterScroll(page, -260, 700);
        await page.getByText("Beni Yargıla", { exact: false }).click();
        await page.waitForTimeout(1500);
        await butterScroll(page, 380, 2200);
        await page.waitForTimeout(1500);
      }
    );

    // =========================================================================
    // 7. PHARMACY VARIANT B — Aileyle Ortam Kalkanı + Sıcak Sinema Reçetesi
    // =========================================================================
    await recordVariant(
      browser,
      {
        "@difi_demo_mood": JSON.stringify({
          prescription:
            "Ailece oturulduğunda garip sahne riski olmadan herkesin yüzünü güldürecek, hem sıcak hem akıcı 3 sinema reçetesi hazırladım.",
          items: [
            {
              id: "movie:77338",
              tmdbId: "77338",
              title: "Can Dostum",
              posterUrl: POSTERS.intouchables,
              mediaType: "movie",
              rating: 8.3,
              releaseYear: "2011",
              providers: ["Netflix"],
              overview: "Farklı dünyalardan iki insanın kahkaha ve duygu dolu gerçek dostluk öyküsü.",
              geminiPitch: "Anne-babadan gençlere kadar salondaki herkesi tek ekranda gülümseten klasik.",
            },
            {
              id: "movie:508442",
              tmdbId: "508442",
              title: "Soul",
              posterUrl: POSTERS.soul,
              mediaType: "movie",
              rating: 8.1,
              releaseYear: "2020",
              providers: ["Disney+"],
              overview: "Hayatın küçük anlarındaki anlamı keşfeden müzik öğretmeninin büyüleyici serüveni.",
              geminiPitch: "Aile boyu hem keyifli hem de üzerine güzel sohbet açtıran Pixar başyapıtı.",
            },
            {
              id: "movie:13",
              tmdbId: "13",
              title: "Forrest Gump",
              posterUrl: POSTERS.forrestGump,
              mediaType: "movie",
              rating: 8.5,
              releaseYear: "1994",
              providers: ["Netflix", "Prime Video"],
              overview: "Temiz kalpli Forrest'ın tarihe tanıklık eden unutulmaz yaşam yolculuğu.",
              geminiPitch: "Her kuşaktan izleyicinin bayıldığı, sıfır riskli zamansız aile klasiği.",
            },
          ],
        }),
      },
      [POSTERS.intouchables, POSTERS.soul, POSTERS.forrestGump],
      "03b-sinema-eczanesi-aile.mp4",
      "/mood?demo=1",
      async (page) => {
        await page.getByText("Durumuma Göre", { exact: false }).waitFor({ timeout: 20_000 });
        await page.waitForTimeout(450);
        await page.getByText("Film", { exact: true }).first().click();
        await page.waitForTimeout(300);
        await page.getByText("Sinema Eczanesi Modu", { exact: false }).click();
        await page.waitForTimeout(350);
        await page.getByText("Aileyle", { exact: false }).click();
        await page.waitForTimeout(350);
        const textarea = page.locator("textarea, input").first();
        await textarea.click();
        await textarea.type(
          "Ailece oturduk, garip sahnesi olmayan sıcak ve gülümseten bir film arıyoruz",
          { delay: 20 }
        );
        await page.waitForTimeout(350);
        await butterScroll(page, 340, 700);
        const submitBtn = page.getByText("Reçetemi Hazırla", { exact: false });
        if (await submitBtn.isVisible()) await submitBtn.click();
        else await page.getByText("Öneri Getir", { exact: false }).click();
        await page.getByText("Can Dostum", { exact: false }).waitFor({ timeout: 15_000 });
        await page.waitForTimeout(1300);
        await butterScroll(page, 460, 2200);
        await page.waitForTimeout(1300);
      }
    );

    // =========================================================================
    // 8. PHARMACY VARIANT C — İlk Buluşma Ortam Kalkanı + Zeki & Akıcı Reçete
    // =========================================================================
    await recordVariant(
      browser,
      {
        "@difi_demo_mood": JSON.stringify({
          prescription:
            "İlk film gecesinde ortamı germeyen, temposu yüksek ve bittikten sonra keyifli sohbet başlatan 3 özel sinema reçetesi hazırladım.",
          items: [
            {
              id: "movie:546554",
              tmdbId: "546554",
              title: "Bıçaklar Çekildi",
              posterUrl: POSTERS.knivesOut,
              mediaType: "movie",
              rating: 7.8,
              releaseYear: "2019",
              providers: ["Prime Video"],
              overview: "Ünlü yazarın gizemli ölümünü soruşturan eksantrik dedektifin esprili gizemi.",
              geminiPitch: "Birlikte katili tahmin ederken hiç sessizlik yaşanmayan en güvenli ilk buluşma filmi.",
            },
            {
              id: "movie:313369",
              tmdbId: "313369",
              title: "Aşıklar Şehri",
              posterUrl: POSTERS.laLaLand,
              mediaType: "movie",
              rating: 7.9,
              releaseYear: "2016",
              providers: ["Prime Video"],
              overview: "Hayallerinin peşinden giden iki sanatçının renkli ve müzik dolu Los Angeles hikayesi.",
              geminiPitch: "Görsel büyüsü ve müzikleriyle romantik ama klişeye düşmeyen modern klasik.",
            },
            {
              id: "movie:640",
              tmdbId: "640",
              title: "Sıkıysa Yakala",
              posterUrl: POSTERS.catchMe,
              mediaType: "movie",
              rating: 8.0,
              releaseYear: "2002",
              providers: ["Netflix"],
              overview: "Genç bir dolandırıcı ile peşindeki FBI ajanının eğlenceli kedi-fare kovalamacası.",
              geminiPitch: "Zeki, şık ve her dakikası akan temposuyla ortamın enerjisini anında yükseltir.",
            },
          ],
        }),
      },
      [POSTERS.knivesOut, POSTERS.laLaLand, POSTERS.catchMe],
      "03c-sinema-eczanesi-ilkbulusma.mp4",
      "/mood?demo=1",
      async (page) => {
        await page.getByText("Durumuma Göre", { exact: false }).waitFor({ timeout: 20_000 });
        await page.waitForTimeout(450);
        await page.getByText("Film", { exact: true }).first().click();
        await page.waitForTimeout(300);
        await page.getByText("Sinema Eczanesi Modu", { exact: false }).click();
        await page.waitForTimeout(350);
        await page.getByText("İlk Buluşma", { exact: false }).click();
        await page.waitForTimeout(350);
        const textarea = page.locator("textarea, input").first();
        await textarea.click();
        await textarea.type(
          "İlk film gecemiz, ortamı germeyen ama zeki ve konuşulacak bir film lazım",
          { delay: 20 }
        );
        await page.waitForTimeout(350);
        await butterScroll(page, 340, 700);
        const submitBtn = page.getByText("Reçetemi Hazırla", { exact: false });
        if (await submitBtn.isVisible()) await submitBtn.click();
        else await page.getByText("Öneri Getir", { exact: false }).click();
        await page.getByText("Bıçaklar Çekildi", { exact: false }).waitFor({ timeout: 15_000 });
        await page.waitForTimeout(1300);
        await butterScroll(page, 460, 2200);
        await page.waitForTimeout(1300);
      }
    );
  } finally {
    await browser.close();
    try {
      fs.rmSync(TMP_DIR, { recursive: true, force: true });
    } catch {
      // ignore
    }
  }

  console.log("\n=== 8 YENİ PÜRÜZSÜZ EKRAN KAYDI TAMAMLANDI ===");
}

main().catch((err) => {
  console.error("[variant-rec] Hata:", err);
  process.exit(1);
});
