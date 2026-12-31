import { getOptionalEnv, warnOptionalSkipped } from "./lib/env.js";
import { readStudioState, writeStudioState } from "./lib/studio-state.js";
import { sendTelegramMessage } from "./lib/telegram.js";

async function main() {
  const apiKey = getOptionalEnv("BUFFER_API_KEY");
  if (!apiKey) {
    warnOptionalSkipped("BUFFER_API_KEY", "Sosyal medya yorum yanıtlama");
    return;
  }

  const engagementId = process.env.ENGAGEMENT_ID?.trim();
  const replyText = process.env.REPLY_TEXT?.trim();

  if (!engagementId || !replyText) {
    throw new Error("ENGAGEMENT_ID ve REPLY_TEXT zorunludur.");
  }

  const mutation = `
    mutation ReplyDiFiComment($input: ReplyToEngagementInput!) {
      replyToEngagement(input: $input) {
        ... on ReplyToEngagementSuccess {
          engagement {
            id
            repliedAt
          }
        }
        ... on LimitReachedError {
          message
        }
        ... on VoidMutationError {
          message
        }
      }
    }
  `;

  const res = await fetch("https://api.buffer.com/graphql", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      query: mutation,
      variables: {
        input: {
          engagementId,
          engagementType: "comment",
          text: replyText,
        },
      },
    }),
  });

  const json = (await res.json()) as {
    data?: {
      replyToEngagement?: {
        engagement?: { id?: string; repliedAt?: string };
        message?: string;
      };
    };
    errors?: Array<{ message: string }>;
  };

  if (json.errors?.length) {
    throw new Error(`Buffer yanıt hatası: ${json.errors.map((e) => e.message).join("; ")}`);
  }

  const payload = json.data?.replyToEngagement;
  if (!payload?.engagement?.id) {
    throw new Error(`Yorum yanıtlanamadı: ${payload?.message || "Bilinmeyen Buffer yanıtı"}`);
  }

  const state = readStudioState();
  const found = state.socialComments.find((c) => c.id === engagementId);
  if (found) {
    found.status = "replied";
    found.suggestedReply = replyText;
    writeStudioState(state);
  }

  await sendTelegramMessage(
    `✅ <b>Sosyal Medya Yorumu Yanıtlandı!</b>\n\n💬 "${replyText}"`,
    { parseMode: "HTML", topic: "comments" }
  );

  console.log(`[reply-comment] Yorum başarıyla yanıtlandı: ${engagementId}`);
}

main().catch((err) => {
  console.error("[reply-comment] Hata:", err);
  process.exit(1);
});
