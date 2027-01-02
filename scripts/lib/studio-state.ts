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
  firstCommentTr?: string;
  hashtags: string[];
  recommendedScheduleUtc: string;
  recommendedScheduleTr: string;
  recommendedReasonTr: string;
  videoUrl: string;
  mediaRelPath?: string;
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

export type RedditCategory = "app_community" | "karma_boost" | "natural_mention";

export interface RedditOpportunity {
  id: string;
  subreddit: string;
  category?: RedditCategory;
  goalLabelTr?: string;
  ruleTipTr?: string;
  title: string;
  url: string;
  whyRelevantTr: string;
  suggestedReplyEn: string;
  suggestedReplyTr: string;
  createdUtc?: number;
  score?: number;
  numComments?: number;
  foundAt: string;
}

export interface GmailReplyItem {
  messageId: string;
  threadId: string;
  source?: "gmail" | "reddit_reply";
  replyUrl?: string;
  from: string;
  subject: string;
  receivedAt: string;
  isForeign: boolean;
  language: string;
  summaryOrTranslationTr: string;
  suggestedReply: string;
  suggestedReplyNoteTr: string;
  draftCreated: boolean;
  replied?: boolean;
}

export interface PlatformAnalyticsSummary {
  platform: string;
  postCount: number;
  totalViews: number;
  avgViews: number;
  avgWatchSec: number | null;
  totalReactions: number;
  totalShares: number;
  totalSaves: number;
}

export interface AnalyzedPostSnapshot {
  platform: string;
  snippet: string;
  views: number;
  avgWatchSec: number | null;
  reactions: number;
  shares: number;
  saves: number;
  sentAt: string;
}

export interface AiBrainDirectives {
  openingMaxWords: number;
  hookFormulaTr: string;
  pacingRuleTr: string;
  recommendedFeatureId: "duo" | "finder" | "roast" | "pharmacy";
  avoidListTr: string[];
  ctaRuleTr: string;
}

export interface AiBrainState {
  analyzedAt: string;
  postsAnalyzedCount: number;
  platformStats: PlatformAnalyticsSummary[];
  headlineInsightTr: string;
  retentionDiagnosisTr: string;
  winningPatternsTr: string[];
  dropOffMistakesTr: string[];
  nextVideoDirectives: AiBrainDirectives;
  topPosts: AnalyzedPostSnapshot[];
  weakPosts: AnalyzedPostSnapshot[];
}

export interface OutreachDraftLogItem {
  id: string;
  createdAt: string;
  creatorName: string;
  channelTitle: string;
  platform: string;
  language: "tr" | "en";
  maskedEmail: string;
  latestTopic: string;
  subject: string;
  previewTr: string;
  draftCreated: boolean;
  draftId?: string;
  status?: "draft" | "sent" | "deleted";
}

export interface MicroDmLead {
  id: string;
  foundAt: string;
  creatorName: string;
  handle: string;
  subscriberCount: number;
  subscriberLabel: string;
  language: "tr" | "en";
  latestVideoTitle: string;
  latestVideoUrl: string;
  youtubeUrl: string;
  instagramHandle?: string;
  tiktokHandle?: string;
  suggestedDm: string;
  suggestedDmTr?: string;
  whyFitTr: string;
}

export interface RedditDiscussionPost {
  id: string;
  subreddit: string;
  titleEn: string;
  bodyEn: string;
  translationTr: string;
  whyWorksTr: string;
  submitUrl: string;
  foundAt: string;
}

export interface SocialCommentItem {
  id: string;
  service: string;
  authorName: string;
  authorUsername: string;
  text: string;
  publishedAt: string;
  publicUrl: string;
  translationTr?: string;
  suggestedReply: string;
  status: "pending" | "replied";
}

export interface TwitterOpportunity {
  id: string;
  language: "tr" | "en";
  authorHandle: string;
  authorName?: string;
  tweetText: string;
  url: string;
  painPointTr: string;
  suggestedReply: string;
  suggestedReplyTr?: string;
  strategyTipTr: string;
  foundAt: string;
}

export interface StudioState {
  lastUpdated: string;
  pendingVideo: PendingVideoState | null;
  videoArchive: PendingVideoState[];
  publishedHistory: PublishedHistoryEntry[];
  redditOpportunities: RedditOpportunity[];
  redditDiscussionPosts: RedditDiscussionPost[];
  twitterOpportunities: TwitterOpportunity[];
  gmailReplies: GmailReplyItem[];
  processedGmailIds: string[];
  aiBrain: AiBrainState | null;
  outreachDrafts: OutreachDraftLogItem[];
  outreachEmailHashes: string[];
  microDmLeads: MicroDmLead[];
  seenMicroHandles: string[];
  socialComments: SocialCommentItem[];
  processedCommentIds: string[];
}

export const STUDIO_DATA_DIR = path.join(ROOT_DIR, "studio", "data");
export const STUDIO_STATE_PATH = path.join(STUDIO_DATA_DIR, "state.json");
export const AI_BRAIN_PATH = path.join(STUDIO_DATA_DIR, "ai-brain.json");

export function readStudioState(): StudioState {
  ensureDir(STUDIO_DATA_DIR);
  if (!fs.existsSync(STUDIO_STATE_PATH)) {
    return {
      lastUpdated: new Date().toISOString(),
      pendingVideo: null,
      videoArchive: [],
      publishedHistory: [],
      redditOpportunities: [],
      redditDiscussionPosts: [],
      twitterOpportunities: [],
      gmailReplies: [],
      processedGmailIds: [],
      aiBrain: null,
      outreachDrafts: [],
      outreachEmailHashes: [],
      microDmLeads: [],
      seenMicroHandles: [],
      socialComments: [],
      processedCommentIds: [],
    };
  }
  try {
    const raw = fs.readFileSync(STUDIO_STATE_PATH, "utf-8").replace(/^\uFEFF/, "");
    const parsed = JSON.parse(raw) as Partial<StudioState>;
    return {
      lastUpdated: parsed.lastUpdated || new Date().toISOString(),
      pendingVideo: parsed.pendingVideo ?? null,
      videoArchive: parsed.videoArchive ?? [],
      publishedHistory: parsed.publishedHistory ?? [],
      redditOpportunities: parsed.redditOpportunities ?? [],
      redditDiscussionPosts: parsed.redditDiscussionPosts ?? [],
      twitterOpportunities: parsed.twitterOpportunities ?? [],
      gmailReplies: parsed.gmailReplies ?? [],
      processedGmailIds: parsed.processedGmailIds ?? [],
      aiBrain: parsed.aiBrain ?? null,
      outreachDrafts: parsed.outreachDrafts ?? [],
      outreachEmailHashes: parsed.outreachEmailHashes ?? [],
      microDmLeads: parsed.microDmLeads ?? [],
      seenMicroHandles: parsed.seenMicroHandles ?? [],
      socialComments: parsed.socialComments ?? [],
      processedCommentIds: parsed.processedCommentIds ?? [],
    };
  } catch {
    return {
      lastUpdated: new Date().toISOString(),
      pendingVideo: null,
      videoArchive: [],
      publishedHistory: [],
      redditOpportunities: [],
      redditDiscussionPosts: [],
      twitterOpportunities: [],
      gmailReplies: [],
      processedGmailIds: [],
      aiBrain: null,
      outreachDrafts: [],
      outreachEmailHashes: [],
      microDmLeads: [],
      seenMicroHandles: [],
      socialComments: [],
      processedCommentIds: [],
    };
  }
}

export function writeStudioState(state: StudioState): void {
  ensureDir(STUDIO_DATA_DIR);
  state.lastUpdated = new Date().toISOString();
  fs.writeFileSync(STUDIO_STATE_PATH, JSON.stringify(state, null, 2), "utf-8");
}

export function readAiBrain(): AiBrainState | null {
  if (fs.existsSync(AI_BRAIN_PATH)) {
    try {
      return JSON.parse(fs.readFileSync(AI_BRAIN_PATH, "utf-8")) as AiBrainState;
    } catch {
      // fall through to state.json
    }
  }
  return readStudioState().aiBrain;
}
