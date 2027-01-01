export const DEFAULT_TEXT_MODELS = [
  "gemini-3-flash-preview",
  "gemini-3.5-flash-lite",
  "gemini-3.1-flash-lite",
  "gemini-flash-latest",
];

// Keep the user's preferred realistic Turkish TTS model first & exclusive
export const DEFAULT_TTS_MODELS = [
  "gemini-3.1-flash-tts-preview",
];

export function buildModelChain(preferred: string | undefined, defaults: string[]): string[] {
  const list = preferred?.trim() ? [preferred.trim(), ...defaults] : [...defaults];
  return Array.from(new Set(list));
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isModelUnavailableError(err: unknown): boolean {
  const status = (err as { status?: number })?.status;
  if (status === 404) return true;
  const msg = String(err ?? "").toLowerCase();
  return (
    msg.includes("not_found") ||
    msg.includes("no longer available") ||
    msg.includes("is not found") ||
    msg.includes("ses verisi bulunamadı")
  );
}

function isTransientGeminiError(err: unknown): boolean {
  const status = (err as { status?: number })?.status;
  if (status === 429 || status === 500 || status === 502 || status === 503 || status === 504) {
    return true;
  }
  const msg = String(err ?? "");
  return (
    msg.includes("503") ||
    msg.includes("429") ||
    msg.includes("UNAVAILABLE") ||
    msg.includes("RESOURCE_EXHAUSTED") ||
    msg.includes("high demand")
  );
}

function parseRetryDelaySec(err: unknown): number | null {
  const msg = String(err ?? "");
  const retryInMatch = msg.match(/Please retry in\s+([0-9]+(?:\.[0-9]+)?)s/i);
  if (retryInMatch) {
    return Math.ceil(Number.parseFloat(retryInMatch[1])) + 2;
  }
  const jsonDelayMatch = msg.match(/"retryDelay"\s*:\s*"([0-9]+)s"/i);
  if (jsonDelayMatch) {
    return Number.parseInt(jsonDelayMatch[1], 10) + 2;
  }
  return null;
}

export async function withGeminiRetry<T>(
  label: string,
  fn: (modelName: string) => Promise<T>,
  models: string[],
  maxAttemptsPerModel = 3
): Promise<T> {
  let lastError: unknown;

  for (const modelName of models) {
    for (let attempt = 1; attempt <= maxAttemptsPerModel; attempt++) {
      try {
        return await fn(modelName);
      } catch (err) {
        lastError = err;
        if (isModelUnavailableError(err)) {
          console.warn(
            `[gemini-retry] ${label} (${modelName}) kullanılamıyor/boş döndü, sıradaki modele geçiliyor...`
          );
          break;
        }
        if (!isTransientGeminiError(err)) {
          throw err;
        }
        const suggestedSec = parseRetryDelaySec(err);
        // Wait out normal per-minute rate limits, but don't stall a CI job for hours on daily quota exhaustion
        if (suggestedSec !== null && suggestedSec > 600) {
          throw new Error(
            `${label} (${modelName}) günlük ücretsiz Gemini kotası doldu (${Math.round(
              suggestedSec / 3600
            )} sa sonra sıfırlanır). Yarın otomatik devam edecek.`
          );
        }
        const waitSec = suggestedSec ?? Math.min(20, 3 * attempt);
        console.warn(
          `[gemini-retry] ${label} (${modelName}) kota/yoğunluk (deneme ${attempt}/${maxAttemptsPerModel}). ${waitSec} sn bekleniyor...`
        );
        await sleep(waitSec * 1000);
      }
    }
    if (models.length > 1) {
      console.warn(`[gemini-retry] ${modelName} tamamlanamadı, yedek modele geçiliyor...`);
    }
  }

  throw lastError;
}
