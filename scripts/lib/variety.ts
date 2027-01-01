import fs from "node:fs";
import path from "node:path";
import { ensureDir, ROOT_DIR } from "./env.js";
import type {
  AccessoryType,
  BackgroundSceneId,
  CharacterAppearance,
  HairStyle,
  OutfitStyle,
  SkinTone,
} from "../../src/remotion/types.js";

export interface EpisodeVariety {
  character1Name: string;
  character2Name: string;
  character1Style: CharacterAppearance;
  character2Style: CharacterAppearance;
  backgroundScene: BackgroundSceneId;
  sceneLabelTr: string;
}

interface VarietyHistoryEntry {
  createdAt: string;
  pairKey: string;
  backgroundScene: BackgroundSceneId;
}

const STUDIO_DATA_DIR = path.join(ROOT_DIR, "studio", "data");
const HISTORY_FILE = path.join(STUDIO_DATA_DIR, "variety-history.json");

const NAME_PAIRS: Array<[string, string]> = [
  ["Kerem", "Selin"],
  ["Can", "Zeynep"],
  ["Emre", "Defne"],
  ["Arda", "İrem"],
  ["Kaan", "Melis"],
  ["Burak", "Elif"],
  ["Onur", "Deniz"],
  ["Umut", "Ceren"],
  ["Ege", "Yasemin"],
  ["Mert", "Ece"],
];

const BACKGROUNDS: Array<{ id: BackgroundSceneId; labelTr: string }> = [
  { id: "living_room", labelTr: "akşam evde oturma odasında TV karşısında" },
  { id: "cafe", labelTr: "sıcak bir kafede kahve içerken" },
  { id: "bedroom_night", labelTr: "gece odada loş ışıkta otururken" },
  { id: "cinema_lobby", labelTr: "sinema/film gecesi hazırlığında" },
  { id: "balcony_evening", labelTr: "akşam balkonda şehir ışıkları karşısında sohbet ederken" },
];

const COLOR_PAIRS: Array<
  [{ outfit: string; accent: string }, { outfit: string; accent: string }]
> = [
  [
    { outfit: "#D97706", accent: "#F59E0B" },
    { outfit: "#0284C7", accent: "#38BDF8" },
  ],
  [
    { outfit: "#059669", accent: "#34D399" },
    { outfit: "#E11D48", accent: "#FB7185" },
  ],
  [
    { outfit: "#4F46E5", accent: "#818CF8" },
    { outfit: "#EA580C", accent: "#FB923C" },
  ],
  [
    { outfit: "#0D9488", accent: "#2DD4BF" },
    { outfit: "#9333EA", accent: "#C084FC" },
  ],
  [
    { outfit: "#CA8A04", accent: "#FACC15" },
    { outfit: "#2563EB", accent: "#60A5FA" },
  ],
];

const MALE_HAIRS: HairStyle[] = ["short", "curly", "spiky"];
const FEMALE_HAIRS: HairStyle[] = ["bob", "long", "bun"];
const HAIR_COLORS = ["#1E1B2E", "#3B2322", "#5C3A21", "#27272A", "#6B4423"];
const SKIN_TONES: SkinTone[] = ["light", "warm", "tan"];
const OUTFITS: OutfitStyle[] = ["hoodie", "tshirt", "sweater", "jacket"];
const MALE_ACCESSORIES: AccessoryType[] = [
  "glasses",
  "round_glasses",
  "cap",
  "beanie",
  "none",
];
const FEMALE_ACCESSORIES: AccessoryType[] = [
  "earrings",
  "round_glasses",
  "glasses",
  "beanie",
  "none",
];

function pickRandom<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

function readHistory(): VarietyHistoryEntry[] {
  if (!fs.existsSync(HISTORY_FILE)) return [];
  try {
    return JSON.parse(fs.readFileSync(HISTORY_FILE, "utf-8")) as VarietyHistoryEntry[];
  } catch {
    return [];
  }
}

export function pickNextEpisodeVariety(): EpisodeVariety {
  ensureDir(STUDIO_DATA_DIR);
  const history = readHistory();
  const recentPairs = new Set(history.slice(-4).map((h) => h.pairKey));
  const lastBg = history.length > 0 ? history[history.length - 1].backgroundScene : null;

  const availablePairs = NAME_PAIRS.filter(([a, b]) => !recentPairs.has(`${a}-${b}`));
  const [character1Name, character2Name] = pickRandom(
    availablePairs.length > 0 ? availablePairs : NAME_PAIRS
  );

  const availableBgs = BACKGROUNDS.filter((b) => b.id !== lastBg);
  const chosenBg = pickRandom(availableBgs.length > 0 ? availableBgs : BACKGROUNDS);

  const [c1Colors, c2Colors] = pickRandom(COLOR_PAIRS);

  const char1Acc = pickRandom(MALE_ACCESSORIES);
  let char2Acc = pickRandom(FEMALE_ACCESSORIES);
  // Ensure at least one character wears a noticeable accessory for visual variety
  if (char1Acc === "none" && char2Acc === "none") {
    char2Acc = pickRandom(["glasses", "round_glasses", "earrings"]);
  }

  const character1Style: CharacterAppearance = {
    gender: "male",
    hairStyle: pickRandom(MALE_HAIRS),
    hairColor: pickRandom(HAIR_COLORS),
    skinTone: pickRandom(SKIN_TONES),
    outfitStyle: pickRandom(OUTFITS),
    outfitColor: c1Colors.outfit,
    accentColor: c1Colors.accent,
    accessory: char1Acc,
  };

  const character2Style: CharacterAppearance = {
    gender: "female",
    hairStyle: pickRandom(FEMALE_HAIRS),
    hairColor: pickRandom(HAIR_COLORS),
    skinTone: pickRandom(SKIN_TONES),
    outfitStyle: pickRandom(OUTFITS),
    outfitColor: c2Colors.outfit,
    accentColor: c2Colors.accent,
    accessory: char2Acc,
  };

  const updatedHistory: VarietyHistoryEntry[] = [
    ...history.slice(-19),
    {
      createdAt: new Date().toISOString(),
      pairKey: `${character1Name}-${character2Name}`,
      backgroundScene: chosenBg.id,
    },
  ];
  fs.writeFileSync(HISTORY_FILE, JSON.stringify(updatedHistory, null, 2), "utf-8");

  return {
    character1Name,
    character2Name,
    character1Style,
    character2Style,
    backgroundScene: chosenBg.id,
    sceneLabelTr: chosenBg.labelTr,
  };
}
