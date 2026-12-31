import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { chromium } from "playwright-core";
import { APP_RECORDINGS_DIR, ensureDir, OUTPUT_DIR } from "./lib/env.js";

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

async function main() {
  const targetUrl = "http://localhost:8081/duo?demo=1";
  const tempVideoDir = path.join(OUTPUT_DIR, "tmp-recording");
  ensureDir(tempVideoDir);
  ensureDir(APP_RECORDINGS_DIR);

  const executablePath = findChromeExecutable();
  console.log(
    `[record-difi] Tarayıcı başlatılıyor (${executablePath ?? "varsayılan"})...`
  );

  const browser = await chromium.launch({
    headless: true,
    executablePath,
  });

  const context = await browser.newContext({
    viewport: { width: 430, height: 764 },
    deviceScaleFactor: 2,
    locale: "tr-TR",
    colorScheme: "dark",
    recordVideo: {
      dir: tempVideoDir,
      size: { width: 430, height: 764 },
    },
  });

  const page = await context.newPage();

  // Force dark theme & Turkish language in AsyncStorage (localStorage on web)
  await page.addInitScript(() => {
    try {
      window.localStorage.setItem("@difi_language", "tr");
      window.localStorage.setItem("@difi_theme", "dark");
    } catch {
      // ignore
    }
  });

  console.log(`[record-difi] Sayfa açılıyor: ${targetUrl}`);
  await page.goto(targetUrl, { waitUntil: "networkidle", timeout: 45_000 });

  // Wait for Duo screen to render
  await page.getByText("Aynı Telefondan", { exact: false }).waitFor({ timeout: 25_000 });
  await page.waitForTimeout(900);

  // Switch to "Aynı Telefondan" tab
  await page.getByText("Aynı Telefondan", { exact: false }).click();
  await page.waitForTimeout(700);

  // Fill mood note & partner titles smoothly
  const inputs = page.locator("input, textarea");
  const count = await inputs.count();
  if (count >= 1) {
    await inputs.nth(0).click();
    await inputs.nth(0).type("Bilimkurgu, aksiyonu bol olsun", { delay: 28 });
    await page.waitForTimeout(350);
  }
  if (count >= 2) {
    await inputs.nth(1).click();
    await inputs.nth(1).type("Interstellar, Dune, Avengers", { delay: 28 });
    await page.waitForTimeout(450);
  }

  // Click "Ortak Önerileri Getir"
  await page.getByText("Ortak Önerileri Getir", { exact: false }).click();
  console.log("[record-difi] Eşleştirme animasyonu ve sonuç ekranı kaydediliyor...");

  // Wait for compatibility score card to appear after loader (~2.2s)
  await page.getByText("%94", { exact: false }).waitFor({ timeout: 15_000 });
  await page.waitForTimeout(1600);

  // Smoothly scroll down to showcase the real TMDB RecommendationCards
  for (let i = 0; i < 6; i++) {
    await page.mouse.wheel(0, 120);
    await page.waitForTimeout(350);
  }
  await page.waitForTimeout(1400);

  const videoPath = await page.video()?.path();
  await context.close();
  await browser.close();

  if (!videoPath || !fs.existsSync(videoPath)) {
    throw new Error("Playwright video kaydı bulunamadı.");
  }

  const finalClipPath = path.join(APP_RECORDINGS_DIR, "iki-kisilik-mod-demo.mp4");
  console.log(`[record-difi] FFmpeg ile 1080x1920 30fps MP4'e dönüştürülüyor...`);

  // Trim initial ~1.5s white/loading splash and encode cleanly to 1080x1920 30fps
  execFileSync(
    "ffmpeg",
    [
      "-y",
      "-ss",
      "1.5",
      "-i",
      videoPath,
      "-vf",
      "scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,fps=30",
      "-c:v",
      "libx264",
      "-pix_fmt",
      "yuv420p",
      "-preset",
      "fast",
      "-crf",
      "19",
      "-an",
      finalClipPath,
    ],
    { stdio: "inherit" }
  );

  // Clean up raw webm
  try {
    fs.rmSync(tempVideoDir, { recursive: true, force: true });
  } catch {
    // ignore
  }

  console.log(`[record-difi] Gerçek Di-Fi ekran kaydı hazır: ${finalClipPath}`);
}

main().catch((err) => {
  console.error("[record-difi] Hata:", err);
  process.exit(1);
});
