import dns from "node:dns";
import fs from "node:fs";
import path from "node:path";
import { getOptionalEnv, ROOT_DIR, warnOptionalSkipped } from "./env.js";

// Prevent Node.js 22 undici IPv6 stall/ConnectTimeoutError on api.telegram.org
try {
  dns.setDefaultResultOrder("ipv4first");
} catch {
  // ignore
}

export type TelegramTopicKey =
  | "video"
  | "brain"
  | "reddit"
  | "twitter"
  | "microdm"
  | "mail"
  | "comments";

export interface TelegramButton {
  text: string;
  url: string;
}

export interface TelegramTopicsMap {
  video?: number;
  brain?: number;
  reddit?: number;
  twitter?: number;
  microdm?: number;
  mail?: number;
  comments?: number;
}

export const TELEGRAM_TOPICS_FILE = path.join(
  ROOT_DIR,
  "studio",
  "data",
  "telegram-topics.json"
);

function resolveTopicThreadId(chatId: string, topic?: TelegramTopicKey): number | undefined {
  if (!topic) return undefined;
  // Forum topics only apply to Telegram supergroups (-100...)
  if (!chatId.startsWith("-100")) return undefined;

  const fromEnvJson = getOptionalEnv("TELEGRAM_TOPICS_JSON");
  if (fromEnvJson) {
    try {
      const parsed = JSON.parse(fromEnvJson) as TelegramTopicsMap;
      const val = parsed[topic];
      if (typeof val === "number" && val > 0) return val;
    } catch {
      // fall through
    }
  }

  if (fs.existsSync(TELEGRAM_TOPICS_FILE)) {
    try {
      const parsed = JSON.parse(
        fs.readFileSync(TELEGRAM_TOPICS_FILE, "utf-8").replace(/^\uFEFF/, "")
      ) as TelegramTopicsMap;
      const val = parsed[topic];
      if (typeof val === "number" && val > 0) return val;
    } catch {
      // ignore
    }
  }

  return undefined;
}

export async function sendTelegramMessage(
  text: string,
  options?: {
    parseMode?: "HTML" | "Markdown";
    buttons?: TelegramButton[];
    topic?: TelegramTopicKey;
  }
): Promise<boolean> {
  const token = getOptionalEnv("TELEGRAM_BOT_TOKEN");
  const chatId = getOptionalEnv("TELEGRAM_CHAT_ID");
  if (!token || !chatId) {
    warnOptionalSkipped("TELEGRAM_BOT_TOKEN / TELEGRAM_CHAT_ID", "Telegram mesaj gönderimi");
    return false;
  }

  const threadId = resolveTopicThreadId(chatId, options?.topic);

  const payload: Record<string, unknown> = {
    chat_id: chatId,
    text: text.slice(0, 4000),
    disable_web_page_preview: true,
  };
  if (threadId) {
    payload.message_thread_id = threadId;
  }
  if (options?.parseMode) {
    payload.parse_mode = options.parseMode;
  }
  if (options?.buttons?.length) {
    payload.reply_markup = {
      inline_keyboard: [options.buttons.map((b) => ({ text: b.text, url: b.url }))],
    };
  }

  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(15000),
    });

    if (!res.ok) {
      const errText = await res.text();
      console.warn(`[telegram] sendMessage hata (${res.status}): ${errText.slice(0, 240)}`);
      return false;
    }
    return true;
  } catch (err) {
    console.warn(`[telegram] sendMessage ağ hatası (atlandı): ${String(err).slice(0, 140)}`);
    return false;
  }
}

export async function sendTelegramVideo(
  videoPath: string,
  caption: string,
  options?: { buttons?: TelegramButton[]; topic?: TelegramTopicKey }
): Promise<boolean> {
  const token = getOptionalEnv("TELEGRAM_BOT_TOKEN");
  const chatId = getOptionalEnv("TELEGRAM_CHAT_ID");
  if (!token || !chatId) {
    warnOptionalSkipped("TELEGRAM_BOT_TOKEN / TELEGRAM_CHAT_ID", "Telegram video gönderimi");
    return false;
  }
  if (!fs.existsSync(videoPath)) {
    console.warn(`[telegram] Video dosyası bulunamadı: ${videoPath}`);
    return false;
  }

  const threadId = resolveTopicThreadId(chatId, options?.topic);

  const form = new FormData();
  form.append("chat_id", chatId);
  if (threadId) {
    form.append("message_thread_id", String(threadId));
  }
  form.append("caption", caption.slice(0, 1020));
  if (options?.buttons?.length) {
    form.append(
      "reply_markup",
      JSON.stringify({
        inline_keyboard: [options.buttons.map((b) => ({ text: b.text, url: b.url }))],
      })
    );
  }

  const buf = fs.readFileSync(videoPath);
  const blob = new Blob([buf], { type: "video/mp4" });
  form.append("video", blob, path.basename(videoPath));

  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendVideo`, {
      method: "POST",
      body: form,
      signal: AbortSignal.timeout(45000),
    });

    if (!res.ok) {
      const errText = await res.text();
      console.warn(`[telegram] sendVideo hata (${res.status}): ${errText.slice(0, 240)}`);
      return false;
    }
    return true;
  } catch (err) {
    console.warn(`[telegram] sendVideo ağ hatası (atlandı): ${String(err).slice(0, 140)}`);
    return false;
  }
}
