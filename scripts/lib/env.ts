import "dotenv/config";
import path from "node:path";
import fs from "node:fs";

export const ROOT_DIR = process.cwd();
export const BRAND_SKILL_PATH = path.join(ROOT_DIR, ".agents", "skills", "difi-brand", "SKILL.md");
export const APP_RECORDINGS_DIR = path.join(ROOT_DIR, "assets", "app-recordings");
export const CACHE_DIR = path.join(ROOT_DIR, "cache");
export const PUBLIC_DIR = path.join(ROOT_DIR, "public");
export const PUBLIC_RUNTIME_DIR = path.join(PUBLIC_DIR, "runtime");
export const OUTPUT_DIR = path.join(ROOT_DIR, "output");
export const LATEST_OUTPUT_DIR = path.join(OUTPUT_DIR, "latest");

export function ensureDir(dirPath: string): void {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
  }
}

/**
 * Only GEMINI_API_KEY is strictly required for the core pipeline.
 */
export function requireGeminiApiKey(): string {
  const value = process.env.GEMINI_API_KEY?.trim();
  if (!value || value.startsWith("YOUR_")) {
    throw new Error(
      "Eksik temel ortam değişkeni: GEMINI_API_KEY. Lütfen .env dosyasına Google AI Studio anahtarınızı ekleyin."
    );
  }
  return value;
}

/**
 * Generic required helper (kept for backwards compatibility where explicitly needed).
 */
export function requireEnv(name: string): string {
  if (name === "GEMINI_API_KEY") {
    return requireGeminiApiKey();
  }
  const value = process.env[name]?.trim();
  if (!value || value.startsWith("YOUR_")) {
    throw new Error(`Eksik ortam değişkeni: ${name}.`);
  }
  return value;
}

/**
 * Optional env variable getter: returns undefined when unset or placeholder.
 */
export function getOptionalEnv(name: string, fallback?: string): string | undefined {
  const value = process.env[name]?.trim();
  if (value && !value.startsWith("YOUR_")) {
    return value;
  }
  return fallback;
}

export function hasOptionalEnv(name: string): boolean {
  const value = process.env[name]?.trim();
  return Boolean(value && !value.startsWith("YOUR_"));
}

export function warnOptionalSkipped(name: string, stepDescription: string): void {
  console.warn(
    `[env-uyarı] ${name} tanımlı değil — "${stepDescription}" adımı atlanıyor (pipeline devam ediyor).`
  );
}

export function readBrandGuide(): string {
  if (fs.existsSync(BRAND_SKILL_PATH)) {
    return fs.readFileSync(BRAND_SKILL_PATH, "utf-8");
  }
  return "Di-Fi: Film ve dizi öneri uygulaması. Öne çıkan özellik: İki Kişilik Mod. Samimi, doğal Türkçe ton.";
}
