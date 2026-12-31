import fs from "node:fs";
import path from "node:path";
import { getOptionalEnv, warnOptionalSkipped } from "./env.js";

export interface TelegramButton {
  text: string;
  url: string;
}

export async function sendTelegramMessage(
  text: string,
  options?: { parseMode?: "HTML" | "Markdown"; buttons?: TelegramButton[] }
): Promise<boolean> {
  const token = getOptionalEnv("TELEGRAM_BOT_TOKEN");
  const chatId = getOptionalEnv("TELEGRAM_CHAT_ID");
  if (!token || !chatId) {
    warnOptionalSkipped("TELEGRAM_BOT_TOKEN / TELEGRAM_CHAT_ID", "Telegram mesaj gönderimi");
    return false;
  }

  const payload: Record<string, unknown> = {
    chat_id: chatId,
    text: text.slice(0, 4000),
    disable_web_page_preview: true,
  };
  if (options?.parseMode) {
    payload.parse_mode = options.parseMode;
  }
  if (options?.buttons?.length) {
    payload.reply_markup = {
      inline_keyboard: [options.buttons.map((b) => ({ text: b.text, url: b.url }))],
    };
  }

  const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    const errText = await res.text();
    console.warn(`[telegram] sendMessage hata (${res.status}): ${errText.slice(0, 240)}`);
    return false;
  }
  return true;
}

export async function sendTelegramVideo(
  videoPath: string,
  caption: string,
  options?: { buttons?: TelegramButton[] }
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

  const form = new FormData();
  form.append("chat_id", chatId);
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

  const res = await fetch(`https://api.telegram.org/bot${token}/sendVideo`, {
    method: "POST",
    body: form,
  });

  if (!res.ok) {
    const errText = await res.text();
    console.warn(`[telegram] sendVideo hata (${res.status}): ${errText.slice(0, 240)}`);
    return false;
  }
  return true;
}
