import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { GoogleGenAI, Type } from "@google/genai";
import {
  getOptionalEnv,
  readBrandGuide,
  requireGeminiApiKey,
  warnOptionalSkipped,
} from "./lib/env.js";
import {
  buildModelChain,
  DEFAULT_TEXT_MODELS,
  withGeminiRetry,
} from "./lib/gemini-retry.js";
import {
  readStudioState,
  writeStudioState,
  type GmailReplyItem,
} from "./lib/studio-state.js";
import { sendTelegramMessage } from "./lib/telegram.js";

interface GmailOAuthConfig {
  clientId: string;
  clientSecret: string;
  refreshToken: string;
}

const IGNORED_SENDER_PATTERNS = [
  "noreply",
  "no-reply",
  "mailer-daemon",
  "notifications@",
  "newsletter",
  "buffermail.com",
  "youraccount.buffer.com",
  "accounts.google.com",
  "producthunt.com",
  "zernio.com",
  "ontoprank.com",
  "tiktok.com",
  "apple.com",
  "googleplay",
  "github.com",
  "instagram.com",
  "facebookmail.com",
  "youtube.com",
  "linkedin.com",
];

function isRedditReplyNotification(from: string, subject: string, body: string): boolean {
  const f = from.toLowerCase();
  if (!f.includes("redditmail.com") && !f.includes("reddit.com")) return false;

  const combined = `${subject} ${body.slice(0, 400)}`.toLowerCase();
  // Exclude marketing / digest / trending emails
  if (
    combined.includes("daily digest") ||
    combined.includes("popular on reddit") ||
    combined.includes("trending on") ||
    combined.includes("recommended for you") ||
    combined.includes("verify your email")
  ) {
    return false;
  }

  return (
    combined.includes("replied to") ||
    combined.includes("commented on") ||
    combined.includes("comment reply") ||
    combined.includes("post reply") ||
    combined.includes("new message") ||
    combined.includes("sent you a message") ||
    combined.includes("mentioned you") ||
    combined.includes("yanıtladı") ||
    combined.includes("yorum")
  );
}

function extractAllTextAndHtml(payload: any): { plain: string; html: string } {
  let plain = "";
  let html = "";

  const walk = (part: any) => {
    if (!part) return;
    if (part.mimeType === "text/plain" && part.body?.data && !plain) {
      plain = decodeBase64Url(part.body.data);
    } else if (part.mimeType === "text/html" && part.body?.data && !html) {
      html = decodeBase64Url(part.body.data);
    }
    if (Array.isArray(part.parts)) {
      for (const child of part.parts) walk(child);
    }
  };
  walk(payload);

  if (!plain && html) {
    plain = html.replace(/<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
  } else if (!plain && payload?.body?.data) {
    plain = decodeBase64Url(payload.body.data).replace(/<[^>]+>/g, " ");
  }

  return { plain: plain.trim(), html };
}

function extractRedditReplyUrl(plain: string, html: string): string | undefined {
  const combined = `${plain}\n${html}`;
  const directMatch = combined.match(/https?:\/\/(?:www\.)?reddit\.com\/r\/[^\s"'<>]+/i);
  if (directMatch) return directMatch[0].replace(/&amp;/g, "&");

  const clickMatch = combined.match(/https?:\/\/click\.redditmail\.com\/[^\s"'<>]+/i);
  if (clickMatch) return clickMatch[0].replace(/&amp;/g, "&");

  return "https://www.reddit.com/notifications";
}

function resolveGmailOAuth(): GmailOAuthConfig | null {
  const envClientId = getOptionalEnv("GMAIL_CLIENT_ID");
  const envClientSecret = getOptionalEnv("GMAIL_CLIENT_SECRET");
  const envRefreshToken = getOptionalEnv("GMAIL_REFRESH_TOKEN");

  if (envClientId && envClientSecret && envRefreshToken) {
    return {
      clientId: envClientId,
      clientSecret: envClientSecret,
      refreshToken: envRefreshToken,
    };
  }

  // Fallback to local ~/.gmail-mcp files when running locally
  const dir = path.join(os.homedir(), ".gmail-mcp");
  const keysPath = path.join(dir, "gcp-oauth.keys.json");
  const credsPath = path.join(dir, "credentials.json");
  if (fs.existsSync(keysPath) && fs.existsSync(credsPath)) {
    try {
      const keysJson = JSON.parse(fs.readFileSync(keysPath, "utf-8")) as {
        installed?: { client_id: string; client_secret: string };
        web?: { client_id: string; client_secret: string };
      };
      const credsJson = JSON.parse(fs.readFileSync(credsPath, "utf-8")) as {
        refresh_token?: string;
      };
      const client = keysJson.installed || keysJson.web;
      if (client?.client_id && client?.client_secret && credsJson.refresh_token) {
        return {
          clientId: client.client_id,
          clientSecret: client.client_secret,
          refreshToken: credsJson.refresh_token,
        };
      }
    } catch {
      return null;
    }
  }
  return null;
}

async function getAccessToken(oauth: GmailOAuthConfig): Promise<string> {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: oauth.clientId,
      client_secret: oauth.clientSecret,
      refresh_token: oauth.refreshToken,
      grant_type: "refresh_token",
    }),
  });
  const data = (await res.json()) as { access_token?: string; error?: string };
  if (!res.ok || !data.access_token) {
    throw new Error(`Gmail OAuth access token hatası: ${data.error || res.status}`);
  }
  return data.access_token;
}

function decodeBase64Url(input: string): string {
  const normalized = input.replace(/-/g, "+").replace(/_/g, "/");
  return Buffer.from(normalized, "base64").toString("utf-8");
}

function escHtml(s: string): string {
  return String(s || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

async function createGmailDraft(
  accessToken: string,
  to: string,
  subject: string,
  threadId: string,
  body: string
): Promise<boolean> {
  const replySubject = subject.toLowerCase().startsWith("re:") ? subject : `Re: ${subject}`;
  // Extract pure email address so UTF-8 display names (like "Fırat Konuşlu") never turn into mojibake in raw MIME To header
  const cleanEmail = to.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/)?.[0] || to;
  const normalizedBody = body.replace(/\r?\n/g, "\r\n");
  const rawMime = [
    `To: ${cleanEmail}`,
    `Subject: =?UTF-8?B?${Buffer.from(replySubject, "utf-8").toString("base64")}?=`,
    "Content-Type: text/plain; charset=UTF-8",
    "",
    normalizedBody,
  ].join("\r\n");

  const encoded = Buffer.from(rawMime, "utf-8")
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");

  const res = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/drafts", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      message: {
        raw: encoded,
        threadId,
      },
    }),
  });
  return res.ok;
}

async function main() {
  const oauth = resolveGmailOAuth();
  if (!oauth) {
    warnOptionalSkipped(
      "GMAIL_CLIENT_ID / GMAIL_CLIENT_SECRET / GMAIL_REFRESH_TOKEN",
      "Akıllı Gmail & Reddit Yanıt Asistanı"
    );
    return;
  }

  const geminiKey = requireGeminiApiKey();
  const model = getOptionalEnv("GEMINI_TEXT_MODEL", DEFAULT_TEXT_MODELS[0])!;
  const studioUrl = getOptionalEnv("STUDIO_PUBLIC_URL");
  const brandGuide = readBrandGuide();

  const accessToken = await getAccessToken(oauth);
  // Note: Do NOT exclude -category:social so Reddit reply notifications are caught too!
  const query = encodeURIComponent(
    "in:inbox newer_than:3d -category:promotions -from:me"
  );
  const listRes = await fetch(
    `https://gmail.googleapis.com/gmail/v1/users/me/messages?q=${query}&maxResults=15`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  const listData = (await listRes.json()) as {
    messages?: Array<{ id: string; threadId: string }>;
  };

  const state = readStudioState();
  const seenIds = new Set(state.processedGmailIds);
  const ai = new GoogleGenAI({ apiKey: geminiKey });

  let newAlertsCount = 0;

  for (const msgRef of listData.messages ?? []) {
    if (seenIds.has(msgRef.id)) continue;

    const msgRes = await fetch(
      `https://gmail.googleapis.com/gmail/v1/users/me/messages/${msgRef.id}?format=full`,
      { headers: { Authorization: `Bearer ${accessToken}` } }
    );
    if (!msgRes.ok) continue;

    const msg = (await msgRes.json()) as {
      id: string;
      threadId: string;
      payload?: { headers?: Array<{ name: string; value: string }>; [key: string]: unknown };
    };

    const headers = msg.payload?.headers ?? [];
    const getHeader = (name: string) =>
      headers.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value || "";

    const from = getHeader("From");
    const subject = getHeader("Subject") || "(Konusuz)";
    const date = getHeader("Date") || new Date().toISOString();

    const { plain, html } = extractAllTextAndHtml(msg.payload);
    const bodyText = plain.slice(0, 2000);
    if (!bodyText.trim()) {
      seenIds.add(msg.id);
      continue;
    }

    const isRedditReply = isRedditReplyNotification(from, subject, bodyText);
    const fromLower = from.toLowerCase();

    // Mark non-Reddit automated system emails as seen without alerting
    if (!isRedditReply && IGNORED_SENDER_PATTERNS.some((p) => fromLower.includes(p))) {
      seenIds.add(msg.id);
      continue;
    }

    console.log(
      `[gmail-watcher] ${isRedditReply ? "Reddit yorum bildirimi" : "Yeni insan maili"} analiz ediliyor: ${from} — ${subject}`
    );

    const prompt = isRedditReply
      ? `
Sen Di-Fi (bağımsız film/dizi keşif mobil uygulaması, geliştirici: Şerif Demir) için Reddit Yanıt Asistanısın.
Aşağıda Reddit'ten gelen bir yorum/cevap bildirim maili var.

GERÇEK Dİ-Fİ ÖZELLİKLERİ (asla olmayan özellik uydurma):
${brandGuide.slice(0, 1400)}

REDDİT BİLDİRİMİ:
- Konu: ${subject}
- İçerik:
${bodyText}

KURALLAR:
1. Eğer bu gerçekten bir kullanıcının Şerif'in gönderisine/yorumuna yazdığı bir yorum veya mesajsa "isRelevantHumanReply": true döndür (otomatik digest/bülten ise false).
2. "summaryOrTranslationTr" alanına Reddit kullanıcısının yazdığı yorumun TAM ve doğal Türkçe çevirisini yaz (hangi kullanıcı ne demiş net olsun).
3. "suggestedReply" alanına kullanıcının dilinde (genelde İngilizce) samimi, doğal, sıfır yapay klişe içeren, gerçek bir indie geliştirici gibi kısa bir Reddit cevabı yaz (2–4 cümle).
4. "suggestedReplyNoteTr" alanına bu cevabın 1 cümlelik Türkçe özetini yaz.
`
      : `
Sen Di-Fi (bağımsız film/dizi keşif mobil uygulaması, geliştirici: Şerif Demir) için e-posta asistanısın.
Aşağıdaki gelen e-postayı analiz et:
- Gönderen: ${from}
- Konu: ${subject}
- İçerik:
${bodyText}

KURALLAR:
1. Eğer bu bir otomatik sistem bildirimi/fatura/reklam bülteni ise "isRelevantHumanReply": false döndür.
2. Gerçek bir kişiden (içerik üreticisi, ajans, kullanıcı, geliştirici vb.) gelen bir dönüş ise "isRelevantHumanReply": true döndür:
   - Yabancı dildeyse (isForeign: true): "summaryOrTranslationTr" alanına gelen mesajın TAM ve doğal Türkçe çevirisini yaz; "suggestedReply" alanına gönderenin dilinde (örn. İngilizce) sıcak, nazik, solo geliştirici tonunda kısa bir cevap taslağı yaz (selamlama, 1–2 temiz paragraf ve imza arasında mutlaka çift satır boşluğu \\n\\n bırak!); "suggestedReplyNoteTr" alanına cevabın 1 cümlelik Türkçe özetini yaz.
   - Türkçeyse (isForeign: false): "summaryOrTranslationTr" alanına "Şu kişiden şöyle bir dönüş geldi" şeklinde 2-3 cümlelik net özet yaz; "suggestedReply" alanına yazım kurallarına uygun, selamlama + temiz paragraflar + imza arasında mutlaka çift satır boşluğu (\\n\\n) olan doğal Türkçe cevap taslağı yaz; "suggestedReplyNoteTr" alanına kısa not yaz.
3. Cevaplarda asla sahte sözler verme ve asla "Tinder" gibi alakasız kelimeler kullanma; ömür boyu ücretsiz Premium gerekiyorsa kayıt olacağı e-postayı istemeyi unutma.
`;

    const aiRes = await withGeminiRetry(
      "gmail-watcher",
      (activeModel) =>
        ai.models.generateContent({
          model: activeModel,
          contents: prompt,
          config: {
            responseMimeType: "application/json",
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                isRelevantHumanReply: { type: Type.BOOLEAN },
                isForeign: { type: Type.BOOLEAN },
                language: { type: Type.STRING },
                summaryOrTranslationTr: { type: Type.STRING },
                suggestedReply: { type: Type.STRING },
                suggestedReplyNoteTr: { type: Type.STRING },
              },
              required: [
                "isRelevantHumanReply",
                "isForeign",
                "language",
                "summaryOrTranslationTr",
                "suggestedReply",
                "suggestedReplyNoteTr",
              ],
            },
          },
        }),
      buildModelChain(model, DEFAULT_TEXT_MODELS)
    );

    const parsed = JSON.parse(aiRes.text || "{}") as {
      isRelevantHumanReply?: boolean;
      isForeign?: boolean;
      language?: string;
      summaryOrTranslationTr?: string;
      suggestedReply?: string;
      suggestedReplyNoteTr?: string;
    };

    seenIds.add(msg.id);
    if (!parsed.isRelevantHumanReply) continue;

    // Create Gmail draft only for real emails (not noreply Reddit alerts)
    const draftCreated = isRedditReply
      ? false
      : await createGmailDraft(
          accessToken,
          from,
          subject,
          msg.threadId,
          parsed.suggestedReply || ""
        );

    const replyUrl = isRedditReply ? extractRedditReplyUrl(plain, html) : undefined;

    const safePublicFrom = isRedditReply
      ? "Reddit Yorum Bildirimi"
      : from.replace(/<[^>]+>/g, "").replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, "[e-posta gizlendi]").trim() || "Gönderici";

    const item: GmailReplyItem = {
      messageId: msg.id,
      threadId: msg.threadId,
      source: isRedditReply ? "reddit_reply" : "gmail",
      replyUrl,
      from: safePublicFrom,
      subject,
      receivedAt: date,
      isForeign: Boolean(parsed.isForeign),
      language: parsed.language || (parsed.isForeign ? "en" : "tr"),
      summaryOrTranslationTr: parsed.summaryOrTranslationTr || "",
      suggestedReply: parsed.suggestedReply || "",
      suggestedReplyNoteTr: parsed.suggestedReplyNoteTr || "",
      draftCreated,
    };

    state.gmailReplies.unshift(item);
    state.gmailReplies = state.gmailReplies.slice(0, 25);
    newAlertsCount += 1;

    const headerLabel = isRedditReply
      ? `💬 <b>Yeni Reddit Yorumu / Yanıtı Geldi!</b>`
      : item.isForeign
      ? `🌍 <b>Yabancı Mail Dönüşü (${escHtml(item.language.toUpperCase())})</b>`
      : `📩 <b>Yeni Türkçe Mail Dönüşü</b>`;

    const bodyLabel =
      isRedditReply || item.isForeign ? "🇹🇷 <b>Türkçe Çeviri:</b>" : "📝 <b>Özet:</b>";

    const replyTitle = isRedditReply
      ? "💬 <b>Kopyala &amp; Reddit'te Yapıştır Cevabı:</b>"
      : `💬 <b>Önerilen Nazik Cevap${draftCreated ? " (Gmail Taslaklara eklendi!)" : ""}:</b>`;

    const buttons: Array<{ text: string; url: string }> = [];
    if (replyUrl) buttons.push({ text: "🔗 Reddit'te Yanıtla", url: replyUrl });
    if (studioUrl) buttons.push({ text: "📱 Panelde Gör", url: studioUrl });

    await sendTelegramMessage(
      `${headerLabel}\n` +
        `📌 <b>Konu:</b> ${escHtml(subject)}\n` +
        (isRedditReply ? "" : `👤 <b>Kimden:</b> ${escHtml(from)}\n`) +
        `\n${bodyLabel}\n${escHtml(item.summaryOrTranslationTr)}\n\n` +
        `${replyTitle}\n` +
        `<code>${escHtml(item.suggestedReply)}</code>\n\n` +
        `ℹ️ <i>${escHtml(item.suggestedReplyNoteTr)}</i>`,
      {
        parseMode: "HTML",
        topic: "mail",
        buttons: buttons.length > 0 ? buttons : undefined,
      }
    );
  }

function normalizeSubj(s: string): string {
  return String(s || "")
    .replace(/^re:\s*/i, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

function extractEmailOnly(headerVal: string): string {
  const m = String(headerVal || "").match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
  return (m ? m[0] : headerVal).trim().toLowerCase();
}

/**
 * Checks if a real email address matches a masked email like "fir***@gmail.com" or "po***@nofilmschool.com".
 */
function matchesMaskedEmail(realEmail: string, maskedEmail: string): boolean {
  const real = realEmail.trim().toLowerCase();
  const masked = String(maskedEmail || "").trim().toLowerCase();
  const m = masked.match(/^([a-z0-9._%+-]+)\*+@([a-z0-9.-]+)$/);
  if (!m) return false;
  const [, prefix, domain] = m;
  const [rLocal, rDomain] = real.split("@");
  if (!rLocal || !rDomain) return false;
  return rDomain === domain && rLocal.startsWith(prefix);
}

/**
 * Synchronizes state.outreachDrafts and state.gmailReplies against live Gmail Drafts & Sent folders
 * so drafts that the user already sent (or deleted) in Gmail immediately show as "Gönderildi ✓" / cleared!
 */
async function syncDraftAndReplyStatuses(
  accessToken: string,
  state: ReturnType<typeof readStudioState>
): Promise<{ newlySentCount: number; pendingDraftsCount: number; newlyRepliedCount: number }> {
  const activeDraftIds = new Set<string>();
  const activeDraftSubjects = new Set<string>();
  const activeDraftEmails: string[] = [];
  const activeDraftThreads = new Set<string>();

  const sentSubjects = new Set<string>();
  const sentEmails: string[] = [];
  const sentThreads = new Set<string>();

  try {
    // 1. Live Gmail Drafts
    const dListRes = await fetch(
      "https://gmail.googleapis.com/gmail/v1/users/me/drafts?maxResults=60",
      { headers: { Authorization: `Bearer ${accessToken}` } }
    );
    if (dListRes.ok) {
      const dList = (await dListRes.json()) as { drafts?: Array<{ id: string }> };
      for (const d of dList.drafts ?? []) {
        activeDraftIds.add(d.id);
        const detRes = await fetch(
          `https://gmail.googleapis.com/gmail/v1/users/me/drafts/${d.id}?format=metadata&metadataHeaders=To&metadataHeaders=Subject`,
          { headers: { Authorization: `Bearer ${accessToken}` } }
        );
        if (!detRes.ok) continue;
        const det = (await detRes.json()) as {
          message?: { threadId?: string; payload?: { headers?: Array<{ name: string; value: string }> } };
        };
        if (det.message?.threadId) activeDraftThreads.add(det.message.threadId);
        const hs = det.message?.payload?.headers ?? [];
        const to = hs.find((h) => h.name.toLowerCase() === "to")?.value || "";
        const subj = hs.find((h) => h.name.toLowerCase() === "subject")?.value || "";
        if (subj) activeDraftSubjects.add(normalizeSubj(subj));
        const em = extractEmailOnly(to);
        if (em.includes("@")) activeDraftEmails.push(em);
      }
    }

    // 2. Recent Gmail Sent Messages (last 21 days)
    const sListRes = await fetch(
      `https://gmail.googleapis.com/gmail/v1/users/me/messages?q=${encodeURIComponent(
        "in:sent newer_than:21d"
      )}&maxResults=60`,
      { headers: { Authorization: `Bearer ${accessToken}` } }
    );
    if (sListRes.ok) {
      const sList = (await sListRes.json()) as { messages?: Array<{ id: string; threadId: string }> };
      for (const m of sList.messages ?? []) {
        if (m.threadId) sentThreads.add(m.threadId);
        const detRes = await fetch(
          `https://gmail.googleapis.com/gmail/v1/users/me/messages/${m.id}?format=metadata&metadataHeaders=To&metadataHeaders=Subject`,
          { headers: { Authorization: `Bearer ${accessToken}` } }
        );
        if (!detRes.ok) continue;
        const det = (await detRes.json()) as {
          payload?: { headers?: Array<{ name: string; value: string }> };
        };
        const hs = det.payload?.headers ?? [];
        const to = hs.find((h) => h.name.toLowerCase() === "to")?.value || "";
        const subj = hs.find((h) => h.name.toLowerCase() === "subject")?.value || "";
        if (subj) sentSubjects.add(normalizeSubj(subj));
        const em = extractEmailOnly(to);
        if (em.includes("@")) sentEmails.push(em);
      }
    }
  } catch (err) {
    console.warn(`[gmail-watcher] Taslak/Gönderilen senkron uyarısı: ${String(err).slice(0, 120)}`);
    return {
      newlySentCount: 0,
      pendingDraftsCount: (state.outreachDrafts ?? []).filter(
        (o) => o.draftCreated && o.status !== "sent" && o.status !== "deleted"
      ).length,
      newlyRepliedCount: 0,
    };
  }

  let newlySentCount = 0;
  for (const o of state.outreachDrafts ?? []) {
    if (!o.draftCreated) continue;
    const prevStatus = o.status || "draft";

    const stillInDrafts =
      (o.draftId && activeDraftIds.has(o.draftId)) ||
      activeDraftSubjects.has(normalizeSubj(o.subject)) ||
      activeDraftEmails.some((em) => matchesMaskedEmail(em, o.maskedEmail));

    if (stillInDrafts) {
      o.status = "draft";
      continue;
    }

    const foundInSent =
      sentSubjects.has(normalizeSubj(o.subject)) ||
      sentEmails.some((em) => matchesMaskedEmail(em, o.maskedEmail));

    if (foundInSent) {
      o.status = "sent";
      if (prevStatus !== "sent") newlySentCount++;
    } else {
      o.status = "deleted";
    }
  }

  let newlyRepliedCount = 0;
  for (const r of state.gmailReplies ?? []) {
    if (r.source === "reddit_reply") continue;
    if (r.replied) continue;
    if (sentThreads.has(r.threadId) && !activeDraftThreads.has(r.threadId)) {
      r.replied = true;
      newlyRepliedCount++;
    }
  }

  const pendingDraftsCount = (state.outreachDrafts ?? []).filter(
    (o) => o.draftCreated && o.status !== "sent" && o.status !== "deleted"
  ).length;

  console.log(
    `[gmail-watcher] Gmail senkronu: ${newlySentCount} yeni gönderilen taslak, ${newlyRepliedCount} yanıtlanan mail, ${pendingDraftsCount} bekleyen taslak.`
  );
  return { newlySentCount, pendingDraftsCount, newlyRepliedCount };
}

  state.processedGmailIds = Array.from(seenIds).slice(-250);
  const syncStats = await syncDraftAndReplyStatuses(accessToken, state);
  writeStudioState(state);
  console.log(`[gmail-watcher] Tarama tamamlandı. Yeni bildirim: ${newAlertsCount}`);

  // When manually triggered ("Mailleri Tara" button), always send a clear Telegram status summary!
  const isManualTrigger = process.env.GITHUB_EVENT_NAME === "workflow_dispatch";
  if (isManualTrigger && newAlertsCount === 0) {
    await sendTelegramMessage(
      `📬 <b>Mail Taraması Tamamlandı</b>\n` +
        `• Yeni gelen dönüş: <b>0</b>\n` +
        `• Gönderildiği tespit edilen taslak: <b>${syncStats.newlySentCount}</b>\n` +
        `• Yanıtlandığı tespit edilen dönüş: <b>${syncStats.newlyRepliedCount}</b>\n` +
        `• Gmail'de hâlâ bekleyen taslak: <b>${syncStats.pendingDraftsCount}</b>`,
      {
        parseMode: "HTML",
        topic: "mail",
        buttons: studioUrl ? [{ text: "📱 Paneli Yenile", url: studioUrl }] : undefined,
      }
    );
  }
}

main().catch((err) => {
  console.error("[gmail-watcher] Hata:", err);
  process.exit(1);
});
