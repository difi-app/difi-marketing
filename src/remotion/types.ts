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

export type ListReelSlide = {
  id: string;
  kind: "hook" | "movie" | "cta";
  badge?: string;
  title: string;
  subtitle?: string;
  voiceText: string;
  posterSrc?: string | null;
  ratingLabel?: string;
  durationSec: number;
  audioSrc: string | null;
};

export type DiFiListReelProps = {
  topKicker: string;
  ctaLabel: string;
  appRecordingSrc: string | null;
  slides: ListReelSlide[];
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

export const defaultDiFiListReelProps: DiFiListReelProps = {
  topKicker: "KAYDET · BU AKŞAM LAZIM OLUR",
  ctaLabel: "DI-FI — APP STORE & GOOGLE PLAY'DE",
  appRecordingSrc: null,
  slides: [
    {
      id: "slide-01",
      kind: "hook",
      badge: "3 FİLM ÖNERİSİ",
      title: "YEMEK SOĞUMADAN AÇABİLECEĞİN 3 TERS KÖŞE FİLM",
      subtitle: "Üçüncüsünün finali seni koltuğa kilitleyecek",
      voiceText: "Yemek soğumadan açabileceğin, finaliyle şok eden üç film — hemen kaydet.",
      durationSec: 3.4,
      audioSrc: null,
    },
    {
      id: "slide-02",
      kind: "movie",
      badge: "01",
      title: "Prestij (The Prestige)",
      subtitle: "2006 · Gizem / Gerilim",
      ratingLabel: "IMDb 8.5",
      voiceText: "Bir: Prestij. İki sihirbazın takıntılı savaşı, son sahnede ağzın açık kalacak.",
      posterSrc: null,
      durationSec: 4.0,
      audioSrc: null,
    },
    {
      id: "slide-03",
      kind: "movie",
      badge: "02",
      title: "Zindan Adası (Shutter Island)",
      subtitle: "2010 · Psikolojik Gerilim",
      ratingLabel: "IMDb 8.2",
      voiceText: "İki: Zindan Adası. Her ipucu seni başka bir yere götürüyor, ikinci kez izleyesin geliyor.",
      posterSrc: null,
      durationSec: 4.0,
      audioSrc: null,
    },
    {
      id: "slide-04",
      kind: "movie",
      badge: "03",
      title: "Görünmeyen Misafir (Contratiempo)",
      subtitle: "2016 · Suç / Gizem",
      ratingLabel: "IMDb 8.0",
      voiceText: "Üç: Görünmeyen Misafir. İspanyol geriliminin zirvesi, tek saniye bile sıkmıyor.",
      posterSrc: null,
      durationSec: 4.0,
      audioSrc: null,
    },
    {
      id: "slide-05",
      kind: "cta",
      badge: "DI-FI",
      title: "ZEVKİNE GÖRE DEVAMI DI-FI'DA",
      subtitle: "İki Kişilik Mod & Sinema Eczanesi — Ücretsiz İndir",
      voiceText: "Zevkine göre böyle nokta atışı öneriler için Di-Fi'yı profilden ücretsiz indir.",
      durationSec: 3.8,
      audioSrc: null,
    },
  ],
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
