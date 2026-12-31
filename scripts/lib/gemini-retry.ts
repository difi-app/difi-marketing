function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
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
        if (!isTransientGeminiError(err)) {
          throw err;
        }
        const suggestedSec = parseRetryDelaySec(err);
        const waitSec = suggestedSec ?? Math.min(20, 3 * attempt);
        console.warn(
          `[gemini-retry] ${label} (${modelName}) kota/yoğunluk (deneme ${attempt}/${maxAttemptsPerModel}). ${waitSec} sn bekleniyor...`
        );
        await sleep(waitSec * 1000);
      }
    }
    if (models.length > 1) {
      console.warn(`[gemini-retry] ${modelName} şu an yoğun, yedek modele geçiliyor...`);
    }
  }

  throw lastError;
}
