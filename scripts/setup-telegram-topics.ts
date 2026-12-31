import fs from "node:fs";
import path from "node:path";
import { getOptionalEnv, ROOT_DIR } from "./lib/env.js";
import {
  TELEGRAM_TOPICS_FILE,
  type TelegramTopicKey,
  type TelegramTopicsMap,
} from "./lib/telegram.js";

const TOPIC_DEFINITIONS: Array<{
  key: TelegramTopicKey;
  name: string;
  iconColor: number;
  welcomeTr: string;
}> = [
  {
    key: "video",
    name: "🎬 Videolar & Yayın",
    iconColor: 16478047, // Amber/Gold
    welcomeTr: "🎬 Günlük üretilen 9:16 videolar ve Buffer 3-platform planlama raporları artık buraya düşecek.",
  },
  {
    key: "brain",
    name: "🧠 AI Performans Beyni",
    iconColor: 9367192, // Purple
    welcomeTr: "🧠 TikTok, Instagram ve YouTube izlenme + ortalama tutma analizleri ve yeni senaryo kuralları buraya düşecek.",
  },
  {
    key: "reddit",
    name: "🧭 Reddit Radarı",
    iconColor: 16749490, // Coral/Orange
    welcomeTr: "🧭 Günlük Reddit karma fırsatları ve hızlı karma tartışma postları buraya düşecek.",
  },
  {
    key: "microdm",
    name: "💬 Mikro DM (500-30K)",
    iconColor: 7322096, // Blue
    welcomeTr: "💬 Bu hafta aktif 500–30K arası film/dizi üreticileri ve özel DM metinleri buraya düşecek.",
  },
  {
    key: "mail",
    name: "✉️ Mailler & Outreach",
    iconColor: 13338331, // Green
    welcomeTr: "✉️ Gelen influencer/kullanıcı mail dönüşleri, Reddit yorum çevirileri ve yeni Gmail taslak bildirimleri buraya düşecek.",
  },
  {
    key: "comments",
    name: "📣 Sosyal Yorumlar",
    iconColor: 16766590, // Pink/Rose
    welcomeTr: "📣 Instagram, TikTok ve YouTube videolarına gelen yeni izleyici yorumları ve hazır cevapları buraya düşecek.",
  },
];

async function findForumGroupChatId(token: string): Promise<string | null> {
  const explicitArg = process.argv.find((a) => a.startsWith("--chat-id="))?.split("=")[1];
  if (explicitArg) return explicitArg.trim();

  const res = await fetch(`https://api.telegram.org/bot${token}/getUpdates?limit=50`);
  const data = (await res.json()) as {
    ok?: boolean;
    result?: Array<{
      message?: { chat?: { id: number; type: string; is_forum?: boolean; title?: string } };
      my_chat_member?: { chat?: { id: number; type: string; is_forum?: boolean; title?: string } };
    }>;
  };

  const updates = (data.result ?? []).reverse();
  for (const u of updates) {
    const chat = u.message?.chat || u.my_chat_member?.chat;
    if (chat && chat.type === "supergroup" && String(chat.id).startsWith("-100")) {
      console.log(
        `[telegram-topics] Süpergrup bulundu: "${chat.title || "Grup"}" (ID: ${chat.id}, Forum: ${Boolean(
          chat.is_forum
        )})`
      );
      return String(chat.id);
    }
  }
  return null;
}

async function main() {
  const token = getOptionalEnv("TELEGRAM_BOT_TOKEN");
  if (!token) {
    throw new Error("TELEGRAM_BOT_TOKEN tanımlı değil (.env kontrol edin).");
  }

  const groupChatId = await findForumGroupChatId(token);
  if (!groupChatId) {
    throw new Error(
      "Henüz botun yönetici olduğu bir Telegram Forum (Konular açık) grubu bulunamadı. Lütfen grubu açıp Konular'ı aktif edin, botu Yönetici yapın ve gruba bir 'selam' yazıp tekrar deneyin."
    );
  }

  // Verify chat is a forum
  const chatRes = await fetch(
    `https://api.telegram.org/bot${token}/getChat?chat_id=${encodeURIComponent(groupChatId)}`
  );
  const chatJson = (await chatRes.json()) as {
    ok?: boolean;
    result?: { id: number; title?: string; is_forum?: boolean };
  };
  if (!chatJson.ok || !chatJson.result?.is_forum) {
    throw new Error(
      `Grup bulundu (${groupChatId}) ama 'Konular (Topics)' özelliği henüz açık değil! Lütfen Grup Ayarları → Konular (Topics) anahtarını açıp tekrar deneyin.`
    );
  }

  const topicsMap: TelegramTopicsMap = {};

  for (const def of TOPIC_DEFINITIONS) {
    const createRes = await fetch(`https://api.telegram.org/bot${token}/createForumTopic`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: groupChatId,
        name: def.name,
        icon_color: def.iconColor,
      }),
    });
    const created = (await createRes.json()) as {
      ok?: boolean;
      result?: { message_thread_id: number; name: string };
      description?: string;
    };

    if (!created.ok || !created.result?.message_thread_id) {
      throw new Error(
        `Konu oluşturulamadı (${def.name}): ${created.description || "Botun 'Konuları Yönet' (Manage Topics) yetkisi açık mı?"}`
      );
    }

    const threadId = created.result.message_thread_id;
    topicsMap[def.key] = threadId;
    console.log(`[telegram-topics] ✓ Oda açıldı: ${def.name} (thread_id=${threadId})`);

    // Post clean welcome message into the new topic
    await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: groupChatId,
        message_thread_id: threadId,
        text: def.welcomeTr,
      }),
    });
  }

  fs.mkdirSync(path.dirname(TELEGRAM_TOPICS_FILE), { recursive: true });
  fs.writeFileSync(TELEGRAM_TOPICS_FILE, JSON.stringify(topicsMap, null, 2), "utf-8");

  // Update local .env TELEGRAM_CHAT_ID automatically
  const envPath = path.join(ROOT_DIR, ".env");
  if (fs.existsSync(envPath)) {
    let envRaw = fs.readFileSync(envPath, "utf-8");
    if (/^TELEGRAM_CHAT_ID=.*$/m.test(envRaw)) {
      envRaw = envRaw.replace(/^TELEGRAM_CHAT_ID=.*$/m, `TELEGRAM_CHAT_ID=${groupChatId}`);
    } else {
      envRaw += `\nTELEGRAM_CHAT_ID=${groupChatId}\n`;
    }
    fs.writeFileSync(envPath, envRaw, "utf-8");
  }

  console.log("\n=== KURULUM TAMAMLANDI ===");
  console.log(`Yeni TELEGRAM_CHAT_ID (GitHub Secret olarak güncelle): ${groupChatId}`);
  console.log(`Konu haritası kaydedildi: ${TELEGRAM_TOPICS_FILE}`);
  console.log(JSON.stringify(topicsMap, null, 2));
}

main().catch((err) => {
  console.error("[telegram-topics] Hata:", err.message || err);
  process.exit(1);
});
