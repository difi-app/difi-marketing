import fs from "node:fs";
import path from "node:path";
import { ensureDir, ROOT_DIR } from "./env.js";

export interface PendingVideoState {
  id: string;
  createdAt: string;
  featureId: string;
  featureNameTr: string;
  characters: string;
  backgroundScene: string;
  hookTitle: string;
  socialCaptionTr: string;
  hashtags: string[];
  recommendedScheduleUtc: string;
  recommendedScheduleTr: string;
  recommendedReasonTr: string;
  videoUrl: string;
  status: "pending_approval" | "published" | "rejected";
}

export interface PublishedHistoryEntry {
  id: string;
  publishedAt: string;
  featureNameTr: string;
  hookTitle: string;
  scheduledForTr: string;
  channels: Array<{ service: string; status: string; message?: string }>;
}

export interface RedditOpportunity {
  id: string;
  subreddit: string;
  title: string;
  url: string;
  whyRelevantTr: string;
  suggestedReplyEn: string;
  suggestedReplyTr: string;
  foundAt: string;
}

export interface GmailReplyItem {
  messageId: string;
  threadId: string;
  from: string;
  subject: string;
  receivedAt: string;
  isForeign: boolean;
  language: string;
  summaryOrTranslationTr: string;
  suggestedReply: string;
  suggestedReplyNoteTr: string;
  draftCreated: boolean;
}

export interface StudioState {
  lastUpdated: string;
  pendingVideo: PendingVideoState | null;
  publishedHistory: PublishedHistoryEntry[];
  redditOpportunities: RedditOpportunity[];
  gmailReplies: GmailReplyItem[];
  processedGmailIds: string[];
}

export const STUDIO_DATA_DIR = path.join(ROOT_DIR, "studio", "data");
export const STUDIO_STATE_PATH = path.join(STUDIO_DATA_DIR, "state.json");

export function readStudioState(): StudioState {
  ensureDir(STUDIO_DATA_DIR);
  if (!fs.existsSync(STUDIO_STATE_PATH)) {
    return {
      lastUpdated: new Date().toISOString(),
      pendingVideo: null,
      publishedHistory: [],
      redditOpportunities: [],
      gmailReplies: [],
      processedGmailIds: [],
    };
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(STUDIO_STATE_PATH, "utf-8")) as Partial<StudioState>;
    return {
      lastUpdated: parsed.lastUpdated || new Date().toISOString(),
      pendingVideo: parsed.pendingVideo ?? null,
      publishedHistory: parsed.publishedHistory ?? [],
      redditOpportunities: parsed.redditOpportunities ?? [],
      gmailReplies: parsed.gmailReplies ?? [],
      processedGmailIds: parsed.processedGmailIds ?? [],
    };
  } catch {
    return {
      lastUpdated: new Date().toISOString(),
      pendingVideo: null,
      publishedHistory: [],
      redditOpportunities: [],
      gmailReplies: [],
      processedGmailIds: [],
    };
  }
}

export function writeStudioState(state: StudioState): void {
  ensureDir(STUDIO_DATA_DIR);
  state.lastUpdated = new Date().toISOString();
  fs.writeFileSync(STUDIO_STATE_PATH, JSON.stringify(state, null, 2), "utf-8");
}
