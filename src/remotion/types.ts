export type CaptionSegment = {
  text: string;
  highlightWord: string;
  startSec: number;
  endSec: number;
};

export type DiFiReelProps = {
  hookDurationSec: number;
  demoDurationSec: number;
  ctaDurationSec: number;
  hookOverlayText: string;
  hookVideoSrc: string | null;
  appRecordingSrc: string | null;
  voiceoverSrc: string | null;
  captions: CaptionSegment[];
  ctaTitle: string;
  ctaSubtitle: string;
};

export type CartoonSpeaker = "char1" | "char2" | "mert" | "ece";

export type CartoonExpression =
  | "idle"
  | "talking"
  | "smug"
  | "happy"
  | "shocked"
  | "angry";

export type CartoonSceneType = "dialogue" | "split" | "fullscreen" | "outro";

export type BackgroundSceneId =
  | "living_room"
  | "cafe"
  | "bedroom_night"
  | "cinema_lobby"
  | "balcony_evening";

export type HairStyle = "short" | "curly" | "spiky" | "bob" | "long" | "bun";
export type SkinTone = "light" | "warm" | "tan";
export type OutfitStyle = "hoodie" | "tshirt" | "sweater" | "jacket";
export type AccessoryType =
  | "none"
  | "glasses"
  | "round_glasses"
  | "cap"
  | "beanie"
  | "earrings";

export type CharacterAppearance = {
  gender: "male" | "female";
  hairStyle: HairStyle;
  hairColor: string;
  skinTone: SkinTone;
  outfitStyle: OutfitStyle;
  outfitColor: string;
  accentColor: string;
  accessory: AccessoryType;
};

export type CartoonDialogueLine = {
  id: string;
  speaker: CartoonSpeaker;
  text: string;
  expression: CartoonExpression;
  otherExpression: CartoonExpression;
  sceneType: CartoonSceneType;
  durationSec: number;
  audioSrc: string | null;
};

export type DiFiCartoonReelProps = {
  hookTitle: string;
  character1Name: string;
  character2Name: string;
  character1Style?: CharacterAppearance;
  character2Style?: CharacterAppearance;
  backgroundScene?: BackgroundSceneId;
  ctaLabel: string;
  appRecordingSrc: string | null;
  lines: CartoonDialogueLine[];
};

export const FPS = 30;
export const WIDTH = 1080;
export const HEIGHT = 1920;

export const DEFAULT_CHAR1_STYLE: CharacterAppearance = {
  gender: "male",
  hairStyle: "short",
  hairColor: "#1E1B2E",
  skinTone: "warm",
  outfitStyle: "hoodie",
  outfitColor: "#D97706",
  accentColor: "#F59E0B",
  accessory: "glasses",
};

export const DEFAULT_CHAR2_STYLE: CharacterAppearance = {
  gender: "female",
  hairStyle: "bob",
  hairColor: "#3B2322",
  skinTone: "light",
  outfitStyle: "sweater",
  outfitColor: "#0284C7",
  accentColor: "#38BDF8",
  accessory: "earrings",
};

export const defaultDiFiReelProps: DiFiReelProps = {
  hookDurationSec: 5,
  demoDurationSec: 10,
  ctaDurationSec: 3,
  hookOverlayText: "Yemek soğudu, siz hâlâ ne izleyeceğinize karar veremediniz mi?",
  hookVideoSrc: null,
  appRecordingSrc: null,
  voiceoverSrc: null,
  captions: [
    {
      text: "Di-Fi'da İki Kişilik Modu aç",
      highlightWord: "İki",
      startSec: 0,
      endSec: 3.3,
    },
    {
      text: "Sevdiğiniz filmleri saniyeler içinde eşleştirin",
      highlightWord: "eşleştirin",
      startSec: 3.3,
      endSec: 6.6,
    },
    {
      text: "Zevk uyumunuz ve ortak film anında hazır",
      highlightWord: "ortak",
      startSec: 6.6,
      endSec: 10,
    },
  ],
  ctaTitle: "Akşamı kurtar, Di-Fi'ı indir",
  ctaSubtitle: "İki Kişilik Mod ile saniyeler içinde ortak film bul",
};

export const defaultDiFiCartoonReelProps: DiFiCartoonReelProps = {
  hookTitle: 'CUMA AKŞAMI "NE İZLESEK?" KRİZİ',
  character1Name: "Kerem",
  character2Name: "Selin",
  character1Style: DEFAULT_CHAR1_STYLE,
  character2Style: DEFAULT_CHAR2_STYLE,
  backgroundScene: "living_room",
  ctaLabel: "DI-FI — APP STORE & GOOGLE PLAY'DE",
  appRecordingSrc: null,
  lines: [
    {
      id: "line-01",
      speaker: "char2",
      text: "Kerem yemek buz gibi oldu, kırk dakikadır hâlâ fragman izliyoruz!",
      expression: "angry",
      otherExpression: "shocked",
      sceneType: "dialogue",
      durationSec: 3.6,
      audioSrc: null,
    },
    {
      id: "line-02",
      speaker: "char1",
      text: "Ne yapayım, bilimkurgu açıyorum istemiyorsun, komedi açıyorum beğenmiyorsun.",
      expression: "talking",
      otherExpression: "angry",
      sceneType: "dialogue",
      durationSec: 4.0,
      audioSrc: null,
    },
    {
      id: "line-03",
      speaker: "char2",
      text: "Tamam uzatmayalım, Di-Fi'da İki Kişilik Modu açıyorum. Sevdiğin filmleri yazdım bile.",
      expression: "smug",
      otherExpression: "idle",
      sceneType: "split",
      durationSec: 4.2,
      audioSrc: null,
    },
    {
      id: "line-04",
      speaker: "char1",
      text: "Yüzde doksan dört zevk uyumu verdi, ortak filmler anında önümüze düştü!",
      expression: "shocked",
      otherExpression: "happy",
      sceneType: "fullscreen",
      durationSec: 3.8,
      audioSrc: null,
    },
    {
      id: "line-05",
      speaker: "char2",
      text: "Saniyeler sürdü. Hadi artık şu pizzayı soğumadan yiyelim!",
      expression: "happy",
      otherExpression: "smug",
      sceneType: "outro",
      durationSec: 3.4,
      audioSrc: null,
    },
  ],
};
