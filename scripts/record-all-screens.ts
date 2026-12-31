import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { chromium, type Browser, type Page } from "playwright-core";
import { APP_RECORDINGS_DIR, ensureDir, OUTPUT_DIR } from "./lib/env.js";

const BASE_URL = "http://localhost:8081";
const SCREENS_OUT_DIR = path.join(APP_RECORDINGS_DIR, "screens");
const TMP_DIR = path.join(OUTPUT_DIR, "tmp-all-screens");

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

function buildSeedLocalStorage(): Record<string, string> {
  const weekKey = getCurrentIsoWeekKey();

  const watched = [
    {
      id: "movie:157336",
      tmdbId: "157336",
      title: "Yıldızlararası",
      posterUrl: "https://image.tmdb.org/t/p/w500/gEU2QniE6E77NI6lCU6MxlNBvIx.jpg",
      mediaType: "movie",
      rating: 8.5,
      releaseYear: "2014",
      overview:
        "İnsanlığın geleceği için solucan deliğinden geçen bir keşif ekibinin epik uzay yolculuğu.",
    },
    {
      id: "movie:27205",
      tmdbId: "27205",
      title: "Başlangıç",
      posterUrl: "https://image.tmdb.org/t/p/w500/oYuLEt3zVCKq57qu2F8dT7NIa6f.jpg",
      mediaType: "movie",
      rating: 8.4,
      releaseYear: "2010",
      overview: "Rüyaların derinliklerine inerek fikir yerleştiren bir ekibin nefes kesen hikayesi.",
    },
    {
      id: "movie:693134",
      tmdbId: "693134",
      title: "Dune: Çöl Gezegeni Bölüm İki",
      posterUrl: "https://image.tmdb.org/t/p/w500/1pdfLvkbY9ohJlCjQH2CZjjYVvJ.jpg",
      mediaType: "movie",
      rating: 8.3,
      releaseYear: "2024",
      overview: "Paul Atreides, Fremenlerle birleşerek Arrakis'in kaderini değiştirir.",
    },
    {
      id: "movie:1124",
      tmdbId: "1124",
      title: "Prestij",
      posterUrl: "https://image.tmdb.org/t/p/w500/tRNlZbgNCNOpLpbPEz5L8G8A0JN.jpg",
      mediaType: "movie",
      rating: 8.2,
      releaseYear: "2006",
      overview: "İki rakip sihirbazın nihai illüzyon uğruna girdiği takıntılı rekabet.",
    },
    {
      id: "movie:11324",
      tmdbId: "11324",
      title: "Zindan Adası",
      posterUrl: "https://image.tmdb.org/t/p/w500/nrmXQ0zcZUL8jFLrakWc90IR8z9.jpg",
      mediaType: "movie",
      rating: 8.2,
      releaseYear: "2010",
      overview: "Uzak bir adadaki akıl hastanesinde kaybolan hastayı arayan iki dedektifin hikayesi.",
    },
    {
      id: "movie:120467",
      tmdbId: "120467",
      title: "Büyük Budapeşte Oteli",
      posterUrl: "https://image.tmdb.org/t/p/w500/eWdyYQreja6JGCzqHWXpWHDrrPo.jpg",
      mediaType: "movie",
      rating: 8.1,
      releaseYear: "2014",
      overview: "Efsanevi bir otel görevlisinin çalınan tablo etrafındaki renkli macerası.",
    },
    {
      id: "tv:1396",
      tmdbId: "1396",
      title: "Breaking Bad",
      posterUrl: "https://image.tmdb.org/t/p/w500/ztkUQFLlC19CCMYHW9o1zWhJRNq.jpg",
      mediaType: "tv",
      rating: 8.9,
      releaseYear: "2008",
      overview: "Bir kimya öğretmeninin yeraltı dünyasına uzanan sürükleyici dönüşümü.",
    },
    {
      id: "tv:70523",
      tmdbId: "70523",
      title: "Dark",
      posterUrl: "https://image.tmdb.org/t/p/w500/apbrbWs8M9lyOpJYU5WXrpFbk1Z.jpg",
      mediaType: "tv",
      rating: 8.4,
      releaseYear: "2017",
      overview: "Küçük bir Alman kasabasında kaybolan çocuklar dört ailenin zaman ötesi sırrını açığa çıkarır.",
    },
    {
      id: "tv:95396",
      tmdbId: "95396",
      title: "Severance",
      posterUrl: "https://image.tmdb.org/t/p/w500/pPHpeI2X1qEd1CS1SeyrdhZ4qnT.jpg",
      mediaType: "tv",
      rating: 8.4,
      releaseYear: "2022",
      overview: "İş ve özel hayat hafızaları cerrahi olarak ayrılan ofis çalışanlarının gizemli dünyası.",
    },
  ];

  const watchLater = [
    {
      id: "movie:329865",
      tmdbId: "329865",
      title: "Geliş",
      posterUrl: "https://image.tmdb.org/t/p/w500/x2FJsf1ElAgr63Y3PNPtJrcmpoe.jpg",
      mediaType: "movie",
      rating: 7.6,
      releaseYear: "2016",
    },
    {
      id: "movie:496243",
      tmdbId: "496243",
      title: "Parazit",
      posterUrl: "https://image.tmdb.org/t/p/w500/7IiTTgloJzvGI1TAYymCfbfl3vT.jpg",
      mediaType: "movie",
      rating: 8.5,
      releaseYear: "2019",
    },
  ];

  const reactions = {
    "movie:157336": "love",
    "movie:27205": "love",
    "movie:693134": "love",
    "movie:1124": "love",
    "tv:1396": "love",
    "tv:70523": "love",
    "movie:11324": "like",
    "movie:120467": "like",
    "tv:95396": "love",
  };

  const weeklyGem = {
    weekKey,
    language: "tr",
    item: {
      id: "movie:329865",
      tmdbId: "329865",
      title: "Geliş",
      posterUrl: "https://image.tmdb.org/t/p/w500/x2FJsf1ElAgr63Y3PNPtJrcmpoe.jpg",
      mediaType: "movie",
      rating: 7.6,
      releaseYear: "2016",
      providers: ["Netflix"],
      overview:
        "Dünyaya inen gizemli uzay gemilerinin dilini çözmeye çalışan bir dilbilimcinin zamana bakışını değiştiren öyküsü.",
      geminiPitch: "Yıldızlararası ve Dark sevenlerin mutlaka kaçırmaması gereken derin bilimkurgu.",
    },
    curatorNote: "Sakin temposuyla zihnini büyüleyen, finaliyle günlerce düşündüren modern bilimkurgu.",
    whyMissed: "Büyük gişe filmlerinin gölgesinde kaldı ama atmosferiyle türünün en iyilerinden.",
  };

  const identityCache = {
    language: "tr",
    watchedCount: watched.length,
    data: {
      archetypeTitle: "Gece Yarısı Kurgu Avcısı",
      identityEssay:
        "Sen sıradan mutlu sonların değil, jenerik akarken ekrana 5 dakika boş boş baktıran ters köşelerin izleyicisisin. Bilimkurgu ve psikolojik gerilim sende hem adrenalin hem kafa yorma alanı demek.",
      signatureTraits: ["Ters Köşe Tutkunu", "Atmosferik Bilimkurgu", "Nolan & Villeneuve Hayranı"],
      topGenres: ["Bilimkurgu", "Gerilim", "Gizem"],
      eraVibe: "2010'lar Modern Sinema",
      shareQuote: "Benim için iyi film, bittikten sonra 2 saat daha tartıştırandır.",
    },
  };

  const roastCache = {
    language: "tr",
    watchedCount: watched.length,
    data: {
      roastHeadline: "Her Filmde Zaman Yolculuğu Olmasa Uyuyamayanlar Derneği Başkanı",
      roastEssay:
        "İzleme listen resmen 'arkadaş grubunda herkesi yoran ama haklı çıkan sinema eleştirmeni' starter pack. İki saatlik kafa yakan Nolan filmi bitince dinlenmek için Dark açacak kadar gözü karasın.",
      guiltyClues: [
        "Listede Christopher Nolan neredeyse kira ödüyor",
        "Hafif komedi açıp 12. dakikada gerilime kaçıyorsun",
        "Finali açıklamalı YouTube videosu izlemeden rahat edemiyorsun",
      ],
      redemptionNote: "Ama kabul edelim, film gecesinde kumandayı sana veren asla pişman olmuyor.",
      shareQuote: "Kafam yanmadıysa o filmi izlemiş saymıyorum.",
    },
  };

  const curatedLists = [
    {
      id: "list-1",
      slug: "DF-CUMA94",
      title: "Cuma Gecesi Kafa Yakanlar",
      description: "Finali ters köşeli, arkadaşla izlenince sabaha kadar tartışılan klasikler.",
      authorName: "Di-Fi Kullanıcısı",
      items: watched.slice(0, 4).map((w) => ({
        id: w.id,
        tmdbId: w.tmdbId,
        mediaType: w.mediaType,
        title: w.title,
        posterUrl: w.posterUrl,
        rating: w.rating,
        releaseYear: w.releaseYear,
        overview: w.overview,
      })),
      isPublic: true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    },
    {
      id: "list-2",
      slug: "DF-DIZI26",
      title: "Tek Oturuşta Biten Diziler",
      description: "İlk bölümden kilitleyen, hafta sonu maratonluk yapımlar.",
      authorName: "Di-Fi Kullanıcısı",
      items: watched.slice(6, 9).map((w) => ({
        id: w.id,
        tmdbId: w.tmdbId,
        mediaType: w.mediaType,
        title: w.title,
        posterUrl: w.posterUrl,
        rating: w.rating,
        releaseYear: w.releaseYear,
        overview: w.overview,
      })),
      isPublic: true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    },
  ];

  return {
    "@difi_language": "tr",
    "@difi_theme": "dark",
    "@guest_watched_list": JSON.stringify(watched),
    "@watchlist_later": JSON.stringify(watchLater),
    "@difi_user_reactions_v1": JSON.stringify(reactions),
    "@difi_weekly_hidden_gem_v1": JSON.stringify(weeklyGem),
    "@difi_identity_card_v1": JSON.stringify(identityCache),
    "@difi_roast_card_v1": JSON.stringify(roastCache),
    "@difi_curated_lists_v1": JSON.stringify(curatedLists),
  };
}

async function waitForServer(url: string, timeoutMs = 90_000): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // still booting
    }
    await new Promise((r) => setTimeout(r, 1200));
  }
  throw new Error(`Expo Web sunucusu zaman aşımına uğradı: ${url}`);
}

async function smoothScroll(page: Page, steps: number, deltaY = 120, delayMs = 300) {
  for (let i = 0; i < steps; i++) {
    await page.mouse.wheel(0, deltaY);
    await page.waitForTimeout(delayMs);
  }
}

async function recordScenario(
  browser: Browser,
  seed: Record<string, string>,
  fileName: string,
  route: string,
  trimStartSec: number,
  runActions: (page: Page) => Promise<void>
): Promise<string> {
  const scenarioTmp = path.join(TMP_DIR, fileName.replace(/\.mp4$/, ""));
  ensureDir(scenarioTmp);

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

  console.log(`\n[record] Başlıyor: ${fileName} -> ${route}`);
  try {
    await page.goto(`${BASE_URL}${route}`, {
      waitUntil: "networkidle",
      timeout: 45_000,
    });
  } catch {
    // networkidle can time out on polling; wait for DOM instead
    await page.waitForTimeout(1800);
  }

  try {
    await runActions(page);
  } catch (err) {
    console.warn(`[record-uyarı] ${fileName} etkileşim uyarısı:`, String(err).slice(0, 220));
  }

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
      "fast",
      "-crf",
      "18",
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
  console.log(`[record] TAMAM: ${outMp4} (${sizeKb} KB)`);
  return outMp4;
}

async function main() {
  ensureDir(SCREENS_OUT_DIR);
  ensureDir(TMP_DIR);

  console.log(`[record-all] Expo Web bekleniyor (${BASE_URL})...`);
  await waitForServer(BASE_URL);
  console.log("[record-all] Expo Web hazır! Kayıt başlıyor...");

  const seed = buildSeedLocalStorage();
  const browser = await chromium.launch({
    headless: true,
    executablePath: findChromeExecutable(),
  });

  const onlyArg = process.argv.find((a) => a.startsWith("--only="))?.slice(7);
  const onlySet = onlyArg ? new Set(onlyArg.split(",").map((s) => s.trim())) : null;
  const shouldRun = (code: string) => !onlySet || onlySet.has(code);

  const outputs: string[] = [];

  try {
    // 0. Onboarding Slaytları
    if (shouldRun("00")) {
      outputs.push(
        await recordScenario(browser, seed, "00-onboarding.mp4", "/onboarding", 1.2, async (page) => {
          await page.getByText("İleri", { exact: false }).waitFor({ timeout: 20_000 });
          await page.waitForTimeout(1400);
          await page.getByText("İleri", { exact: false }).click();
          await page.waitForTimeout(1600);
          await page.getByText("İleri", { exact: false }).click();
          await page.waitForTimeout(1800);
        })
      );
    }

    // 1. Ana Sayfa (Home + Haftanın Gizli Başyapıtı + Detay)
    if (shouldRun("01")) {
      outputs.push(
        await recordScenario(browser, seed, "01-ana-sayfa.mp4", "/profile", 2.6, async (page) => {
          await page.getByText("Ana Sayfa", { exact: false }).first().waitFor({ timeout: 20_000 });
          await page.getByText("Ana Sayfa", { exact: false }).first().click();
          await page.waitForTimeout(1800);
          await smoothScroll(page, 6, 120, 340);
          await page.waitForTimeout(1200);
          await smoothScroll(page, 5, -120, 260);
          await page.waitForTimeout(900);
        })
      );
    }

    // 2. İki Kişilik Mod (Aynı Telefondan -> Yazma -> Yükleme -> %94 Zevk Uyumu + 3 Poster)
    if (shouldRun("02")) {
      const duoPath = await recordScenario(
        browser,
        seed,
        "02-iki-kisilik-mod.mp4",
        "/duo?demo=1",
        1.2,
        async (page) => {
          await page.getByText("Aynı Telefondan", { exact: false }).waitFor({ timeout: 20_000 });
          await page.waitForTimeout(700);
          await page.getByText("Aynı Telefondan", { exact: false }).click();
          await page.waitForTimeout(600);

          const inputs = page.locator("input, textarea");
          if ((await inputs.count()) >= 1) {
            await inputs.nth(0).click();
            await inputs.nth(0).type("Bilimkurgu, aksiyonu bol olsun", { delay: 26 });
            await page.waitForTimeout(300);
          }
          if ((await inputs.count()) >= 2) {
            await inputs.nth(1).click();
            await inputs.nth(1).type("Interstellar, Dune, Prestij", { delay: 26 });
            await page.waitForTimeout(400);
          }

          await page.getByText("Ortak Önerileri Getir", { exact: false }).click();
          await page.getByText("%94", { exact: false }).waitFor({ timeout: 15_000 });
          await page.waitForTimeout(1400);
          await smoothScroll(page, 6, 130, 340);
          await page.waitForTimeout(1200);
        }
      );
      outputs.push(duoPath);
      fs.copyFileSync(duoPath, path.join(APP_RECORDINGS_DIR, "iki-kisilik-mod-demo.mp4"));
    }

    // 3. Durumuma Göre & Sinema Eczanesi + Ortam Kalkanı
    if (shouldRun("03")) {
      outputs.push(
        await recordScenario(
          browser,
          seed,
          "03-durumuma-gore-sinema-eczanesi.mp4",
          "/mood?demo=1",
          1.2,
          async (page) => {
            await page.getByText("Durumuma Göre", { exact: false }).waitFor({ timeout: 20_000 });
            await page.waitForTimeout(600);
            await page.getByText("Film", { exact: true }).first().click();
            await page.waitForTimeout(400);
            await page.getByText("Sinema Eczanesi Modu", { exact: false }).click();
            await page.waitForTimeout(500);
            await page.getByText("Yemeklik", { exact: false }).click();
            await page.waitForTimeout(400);

            const textarea = page.locator("textarea, input").first();
            await textarea.click();
            await textarea.type(
              "Bugün iş yerinde çok yoruldum, kafamı dağıtacak zeki bir film lazım",
              { delay: 22 }
            );
            await page.waitForTimeout(500);
            await smoothScroll(page, 3, 140, 220);

            const submitBtn = page.getByText("Reçetemi Hazırla", { exact: false });
            if (await submitBtn.isVisible()) {
              await submitBtn.click();
            } else {
              await page.getByText("Öneri Getir", { exact: false }).click();
            }

            await page.getByText("Yıldızlararası", { exact: false }).waitFor({ timeout: 15_000 });
            await page.waitForTimeout(1400);
            await smoothScroll(page, 6, 130, 350);
            await page.waitForTimeout(1000);
          }
        )
      );
    }

    // 4. Bana Göre Öner (Zevk Profili + Konfor Alanımdan Çıkar + Öneriler + Detay Modal)
    if (shouldRun("04")) {
      outputs.push(
        await recordScenario(
          browser,
          seed,
          "04-bana-gore-oner.mp4",
          "/results?demo=1",
          1.2,
          async (page) => {
            await page.getByText("Film", { exact: true }).first().waitFor({ timeout: 20_000 });
            await page.waitForTimeout(700);
            const shield = page.getByText("İlk Buluşma", { exact: false });
            if (await shield.isVisible()) {
              await shield.click();
              await page.waitForTimeout(400);
            }
            await page.getByText("Film", { exact: true }).first().click();
            await page.getByText("Prestij", { exact: false }).waitFor({ timeout: 15_000 });
            await page.waitForTimeout(1200);
            await smoothScroll(page, 5, 130, 350);
            await page.waitForTimeout(800);
            const detailBtn = page.getByText("Detay", { exact: false }).first();
            if (await detailBtn.isVisible()) {
              await detailBtn.click();
              await page.waitForTimeout(2000);
            }
          }
        )
      );
    }

    // 5. Akıllı Bulucu (Kareden Bul -> Neydi O Film? Sahne Arama -> Başlangıç Sonucu)
    if (shouldRun("05")) {
      outputs.push(
        await recordScenario(
          browser,
          seed,
          "05-akilli-bulucu.mp4",
          "/finder?demo=1",
          1.2,
          async (page) => {
            await page.getByText("Neydi O Film?", { exact: false }).waitFor({ timeout: 20_000 });
            await page.waitForTimeout(1000);
            await page.getByText("Neydi O Film?", { exact: false }).click();
            await page.waitForTimeout(600);

            const sceneInput = page.locator("textarea, input").first();
            await sceneInput.click();
            await sceneInput.type(
              "Rüya içinde rüyaya giriyorlar, finalde dönen topaç sahnesi var",
              { delay: 24 }
            );
            await page.waitForTimeout(500);
            await page.getByText("Yapımı Bul", { exact: false }).click();

            await page.getByText("Başlangıç", { exact: false }).waitFor({ timeout: 15_000 });
            await page.waitForTimeout(1400);
            await smoothScroll(page, 5, 130, 350);
            await page.waitForTimeout(1000);
          }
        )
      );
    }

    // 6. İzlediklerim Kütüphanesi (Arama yapma + Sıralama + Diziler & Sonra İzle sekmeleri)
    if (shouldRun("06")) {
      outputs.push(
        await recordScenario(
          browser,
          seed,
          "06-izlediklerim-arama.mp4",
          "/library",
          1.2,
          async (page) => {
            await page.getByPlaceholder("İzlediklerinde ara...").waitFor({ timeout: 20_000 });
            await page.waitForTimeout(900);
            const search = page.getByPlaceholder("İzlediklerinde ara...");
            await search.click();
            await search.type("Dune", { delay: 90 });
            await page.waitForTimeout(1200);
            await search.fill("");
            await page.waitForTimeout(700);

            const sortReaction = page.getByText("Tepkiye Göre", { exact: false });
            if (await sortReaction.isVisible()) {
              await sortReaction.click();
              await page.waitForTimeout(900);
            }

            await smoothScroll(page, 4, 120, 300);
            const tvTab = page.getByText("Diziler", { exact: false }).first();
            if (await tvTab.isVisible()) {
              await tvTab.click();
              await page.waitForTimeout(1400);
            }
            const laterTab = page.getByText("Sonra İzle", { exact: false }).first();
            if (await laterTab.isVisible()) {
              await laterTab.click();
              await page.waitForTimeout(1400);
            }
          }
        )
      );
    }

    // 7. İzlediklerini Ekle — CANLI TMDB Arama & Seçme
    if (shouldRun("07")) {
      outputs.push(
        await recordScenario(
          browser,
          seed,
          "07-izlediklerini-ekle-arama.mp4",
          "/watched/add",
          1.2,
          async (page) => {
            const search = page.getByPlaceholder("Film veya dizi ara...");
            await search.waitFor({ timeout: 20_000 });
            await page.waitForTimeout(600);

            await search.click();
            await search.type("Oppenheimer", { delay: 65 });
            await page.waitForTimeout(2200);
            await smoothScroll(page, 3, 100, 300);
            await page.waitForTimeout(800);

            const firstResult = page.getByText("Oppenheimer", { exact: false }).nth(1);
            if (await firstResult.isVisible()) {
              await firstResult.click();
              await page.waitForTimeout(900);
            }

            await search.fill("");
            await page.waitForTimeout(400);
            await search.type("Matrix", { delay: 75 });
            await page.waitForTimeout(2200);
            await smoothScroll(page, 3, 100, 300);
            await page.waitForTimeout(900);
          }
        )
      );
    }

    // 8. İzleme Kimliğim & Beni Yargıla (Zevk Eleştirisi)
    if (shouldRun("08")) {
      outputs.push(
        await recordScenario(
          browser,
          seed,
          "08-izleme-kimligi-ve-beni-yargila.mp4",
          "/identity",
          1.2,
          async (page) => {
            await page.getByText("Gece Yarısı Kurgu Avcısı", { exact: false }).waitFor({ timeout: 20_000 });
            await page.waitForTimeout(1400);
            await smoothScroll(page, 4, 120, 340);
            await page.waitForTimeout(1000);
            await smoothScroll(page, 4, -120, 220);

            await page.getByText("Beni Yargıla", { exact: false }).click();
            await page.waitForTimeout(1600);
            await smoothScroll(page, 5, 120, 360);
            await page.waitForTimeout(1200);
          }
        )
      );
    }

    // 9. Listelerim (Liste detayına girme + Yeni Liste Oluşturma)
    if (shouldRun("09")) {
      outputs.push(
        await recordScenario(
          browser,
          seed,
          "09-listelerim.mp4",
          "/lists",
          1.2,
          async (page) => {
            await page.getByText("Cuma Gecesi Kafa Yakanlar", { exact: false }).waitFor({ timeout: 20_000 });
            await page.waitForTimeout(1100);
            // Open list detail to show movies inside
            await page.getByText("Cuma Gecesi Kafa Yakanlar", { exact: false }).click();
            await page.waitForTimeout(1500);
            await smoothScroll(page, 5, 120, 320);
            await page.waitForTimeout(1000);
            // Go back to lists and tap top-right "+" create button
            await page.goBack();
            await page.waitForTimeout(900);
            await page.mouse.click(396, 36);
            await page.waitForTimeout(1100);
            const titleInput = page.locator("input").last();
            if (await titleInput.isVisible()) {
              await titleInput.click();
              await titleInput.type("Hafta Sonu Bilimkurgu", { delay: 45 });
              await page.waitForTimeout(1200);
            }
          }
        )
      );
    }

    // 10. Profil Ekranı
    if (shouldRun("10")) {
      outputs.push(
        await recordScenario(
          browser,
          seed,
          "10-profil.mp4",
          "/profile",
          1.2,
          async (page) => {
            await page.getByText("Profil", { exact: false }).first().waitFor({ timeout: 20_000 });
            await page.waitForTimeout(1300);
            await smoothScroll(page, 6, 110, 340);
            await page.waitForTimeout(1200);
            await smoothScroll(page, 4, -120, 260);
            await page.waitForTimeout(800);
          }
        )
      );
    }
  } finally {
    await browser.close();
    try {
      fs.rmSync(TMP_DIR, { recursive: true, force: true });
    } catch {
      // ignore
    }
  }

  console.log("\n=== TÜM EKRAN KAYITLARI TAMAMLANDI ===");
  for (const p of outputs) {
    console.log(`- ${p}`);
  }
}

main().catch((err) => {
  console.error("[record-all] Hata:", err);
  process.exit(1);
});
