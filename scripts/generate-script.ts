import fs from "node:fs";
import path from "node:path";
import { GoogleGenAI, Type } from "@google/genai";
import {
  ensureDir,
  getOptionalEnv,
  LATEST_OUTPUT_DIR,
  readBrandGuide,
  requireGeminiApiKey,
} from "./lib/env.js";
import {
  buildModelChain,
  DEFAULT_TEXT_MODELS,
  withGeminiRetry,
} from "./lib/gemini-retry.js";
import { pickNextEpisodeVariety } from "./lib/variety.js";
import {
  DIFI_FEATURES,
  pickFeatureTopic,
  pickNextFeature,
  type DiFiFeatureId,
  type FeatureSpec,
} from "./lib/feature-rotation.js";
import { readAiBrain, readStudioState } from "./lib/studio-state.js";
import {
  pickNextRetentionHook,
  readCreativeMemory,
  recordCartoonCreativeMemory,
} from "./lib/creative-memory.js";
import type {
  BackgroundSceneId,
  CartoonExpression,
  CartoonSceneType,
  CartoonSpeaker,
  CharacterAppearance,
} from "../src/remotion/types.js";

export type PipelineMode = "cartoon" | "veo";

export interface GeneratedVideoScript {
  topic: string;
  hookType: string;
  hookDurationSec: number;
  demoDurationSec: number;
  ctaDurationSec: number;
  veoPromptEn: string;
  hookOverlayText: string;
  voiceoverTextTr: string;
  captionSegments: Array<{
    text: string;
    highlightWord: string;
  }>;
  ctaTitle: string;
  ctaSubtitle: string;
  socialCaptionTr: string;
  hashtags: string[];
}

export interface GeneratedCartoonLine {
  id: string;
  speaker: CartoonSpeaker;
  text: string;
  expression: CartoonExpression;
  otherExpression: CartoonExpression;
  sceneType: CartoonSceneType;
}

export interface GeneratedCartoonScript {
  mode: "cartoon";
  featureId: DiFiFeatureId;
  featureNameTr: string;
  recordingRelativePath: string;
  topic: string;
  hookType: string;
  hookTitle: string;
  character1Name: string;
  character2Name: string;
  character1Style: CharacterAppearance;
  character2Style: CharacterAppearance;
  backgroundScene: BackgroundSceneId;
  ctaLabel: string;
  lines: GeneratedCartoonLine[];
  socialCaptionTr: string;
  hashtags: string[];
}

function getArgValue(flag: string): string | undefined {
  const eqPrefix = `${flag}=`;
  const eqMatch = process.argv.find((a) => a.startsWith(eqPrefix));
  if (eqMatch) return eqMatch.slice(eqPrefix.length);

  const idx = process.argv.indexOf(flag);
  if (idx !== -1 && process.argv[idx + 1]) {
    return process.argv[idx + 1];
  }
  return undefined;
}

export async function generateCartoonScript(
  topic?: string,
  featureOverride?: FeatureSpec | DiFiFeatureId
): Promise<GeneratedCartoonScript> {
  const apiKey = requireGeminiApiKey();
  const model = getOptionalEnv("GEMINI_TEXT_MODEL", DEFAULT_TEXT_MODELS[0])!;
  const brandGuide = readBrandGuide();
  const feature: FeatureSpec =
    typeof featureOverride === "string"
      ? DIFI_FEATURES[featureOverride] ?? pickNextFeature()
      : featureOverride ?? pickNextFeature();
  const finalTopic = topic?.trim() || pickFeatureTopic(feature);
  const variety = pickNextEpisodeVariety();
  const aiBrain = readAiBrain();
  const state = readStudioState();
  const creativeMem = readCreativeMemory();
  const retentionHook = pickNextRetentionHook();
  const recentHooks = [
    state.pendingVideo?.hookTitle,
    ...(state.videoArchive ?? []).map((v) => v.hookTitle),
  ]
    .filter((x): x is string => Boolean(x))
    .slice(0, 8);
  const ai = new GoogleGenAI({ apiKey });

  const recentOpeningsBlock =
    creativeMem.recentOpeningLines.length > 0
      ? `\n- DAHA ÖNCE KULLANILAN İLK REPLİKLER (BUNLARI VE BENZER AÇILIŞ KALIPLARINI ASLA TEKRAR ETME!):\n  ${creativeMem.recentOpeningLines
          .slice(0, 12)
          .map((l) => `• "${l}"`)
          .join("\n  ")}`
      : "";

  const antiRepeatBlock =
    recentHooks.length > 0 || recentOpeningsBlock
      ? `
TEKRAR YASAĞI & İLK REPLİK HAFIZASI (ÇOK ÖNEMLİ):
- Son videolarda şu başlıklar zaten kullanıldı, BUNLARI VE BENZERLERİNİ KESİNLİKLE TEKRAR ETME:
  ${recentHooks.map((h) => `• "${h}"`).join("\n  ")}${recentOpeningsBlock}
- "Yemek soğudu", "yemek buz gibi oldu", "mısır soğudu" klişesini KESİNLİKLE KULLANMA!
`
      : "";

  const retentionMechanicBlock = `
SONUNA KADAR İZLETME (RETENTION & OPEN-LOOP) MEKANİĞİ — BU BÖLÜMÜN STRATEJİSİ:
- Seçilen Kanca Türü: ${retentionHook.nameTr}
- 1. REPLİK (0–2.5 sn · SCROLL-STOPPER): ${retentionHook.openingRuleTr} (MAKSİMUM 8 KELİME! İzleyici ilk 1.5 saniyede parmağını durdurmalı!)
- 2. REPLİK (MERAK KÖPRÜSÜ): ${retentionHook.retentionBridgeTr}
- 3. & 4. REPLİK (EKRAN KANITI & ZİRVE): İzleyicinin 1. replikte merak ettiği cevabı ANCAK 4. replikte (fullscreen) patlat — böylece izleyici sonuna kadar videoda kalır!
- 5. REPLİK (KAPANIŞ & ETKİLEŞİM): ${retentionHook.closingLoopTr}
`;

  const brainPromptBlock = aiBrain
    ? `
CANLI 3 PLATFORM PERFORMANS PRENSİPLERİ (${aiBrain.postsAnalyzedCount} gerçek video analizine göre):
- Ana Teşhis: ${aiBrain.headlineInsightTr}
- AÇILIŞ İLK REPLİK LİMİTİ: İlk replik en fazla ${aiBrain.nextVideoDirectives.openingMaxWords} kelime olsun; selamlaşma/uzatma yapmadan ilk saniyede direkt konuya gir!
- Tempo Kuralı: ${aiBrain.nextVideoDirectives.pacingRuleTr}
- KESİNLİKLE YAPMA: ${aiBrain.nextVideoDirectives.avoidListTr.join(" | ")}
`
    : "";

  console.log(
    `[generate-script] Özellik: ${feature.nameTr} (${feature.variantId || feature.id}) | Kanca: ${retentionHook.id} | İkili: ${variety.character1Name} & ${variety.character2Name} | Ortam: ${variety.backgroundScene}${aiBrain ? " | AI Beyin: AKTİF" : ""}`
  );

  const prompt = `
Aşağıdaki Di-Fi Marka & Gerçek Özellik Kılavuzuna %100 uyarak, 2D çizgi karakter diyalog animasyonu (9:16 Reels/TikTok/Shorts) için 2 karakterli Türkçe senaryo yaz.

BU BÖLÜMÜN ODAK ÖZELLİĞİ, KARAKTERLERİ & ORTAMI:
- Odak Özellik: ${feature.nameTr}
- Karakter 1 (speaker: "char1"): ${variety.character1Name}
- Karakter 2 (speaker: "char2"): ${variety.character2Name}
- Ortam: ${variety.sceneLabelTr}
- KONU / GÜNDEM: ${finalTopic}

MARKA & GERÇEK ÖZELLİK KILAVUZU:
${brandGuide}
${antiRepeatBlock}
${retentionMechanicBlock}
${brainPromptBlock}
KRİTİK GERÇEKLİK & BİREBİR EKRAN SENKRON KİLİDİ (ASLA İHLAL ETME):
- Di-Fi'da Tinder gibi "sağa kaydır / sola kaydır" özelliği KESİNLİKLE YOKTUR!
- Sadece kılavuzdaki GERÇEK Di-Fi özelliklerinden bahset.
- EKRANDA O SANİYEDE GERÇEKTE NE GÖRÜNÜYORSA ONU SÖYLE! Asla ekranda yazmayan bir kart başlığı, sahte tırnak içi alıntı, uydurma film adı veya farklı yüzde/puan uydurma!
  • 3. replik (sceneType: "split") oynarken ekranda birebir şu görünür:
    ${feature.splitScreenExactTr}
  • 4. replik (sceneType: "fullscreen") oynarken ekranda birebir şu görünür:
    ${feature.fullscreenExactTr}
  • ÖZET KİLİT KURAL: ${feature.screenContextPromptTr}

SAHNE AKIŞI KURALLARI (5 kısa replik üret):
1. İlk 2 replik -> sceneType: "dialogue" (Açılış çatışması/sohbeti: konuya doğrudan giriş, 1. replik çok kısa ve vurucu!)
2. 3. replik -> sceneType: "split" (Bölünmüş ekran: üstte tam olarak yukarıdaki split ekran görünürken karakter buna birebir uyumlu tepki verir — ekranda yazan başlığı/işlemi aynen söyler!)
3. 4. replik -> sceneType: "fullscreen" (Tam ekran sonuç: üstteki fullscreen ekran görünürken karakter ekranda gerçekten yazan birebir cümleyi, film adını veya %94 uyum sonucunu okuyup komik/şaşkın tepki verir!)
4. Son replik (5.) -> sceneType: "outro" (Kapanış: komik, doğal son replik + CTA)

DİĞER KURALLAR:
- "hookTitle": Videonun en üstünde görünecek, BÜYÜK HARFLİ, en fazla 6 kelimelik vurucu Türkçe başlık.
- Her replik kısa, doğal, günlük Türkçe olsun (8–15 kelime).
- speaker sadece "char1" (${variety.character1Name}) veya "char2" (${variety.character2Name}) olabilir; konuşmacılar sırayla değişsin.
- expression ve otherExpression sadece şu değerlerden biri olabilir: "idle", "talking", "smug", "happy", "shocked", "angry".
- ctaLabel: "DI-FI — APP STORE & GOOGLE PLAY'DE" olarak sabit tut.
`;

  const response = await withGeminiRetry(
    "cartoon-script",
    (activeModel) =>
      ai.models.generateContent({
        model: activeModel,
        contents: prompt,
        config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              topic: { type: Type.STRING },
              hookType: { type: Type.STRING },
              hookTitle: { type: Type.STRING },
              ctaLabel: { type: Type.STRING },
              lines: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    speaker: { type: Type.STRING, enum: ["char1", "char2"] },
                    text: { type: Type.STRING },
                    expression: {
                      type: Type.STRING,
                      enum: ["idle", "talking", "smug", "happy", "shocked", "angry"],
                    },
                    otherExpression: {
                      type: Type.STRING,
                      enum: ["idle", "talking", "smug", "happy", "shocked", "angry"],
                    },
                    sceneType: {
                      type: Type.STRING,
                      enum: ["dialogue", "split", "fullscreen", "outro"],
                    },
                  },
                  required: [
                    "speaker",
                    "text",
                    "expression",
                    "otherExpression",
                    "sceneType",
                  ],
                },
              },
              socialCaptionTr: { type: Type.STRING },
              hashtags: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
            },
            required: [
              "topic",
              "hookType",
              "hookTitle",
              "ctaLabel",
              "lines",
              "socialCaptionTr",
              "hashtags",
            ],
          },
        },
      }),
    buildModelChain(model, DEFAULT_TEXT_MODELS)
  );

  const rawText = response.text;
  if (!rawText) {
    throw new Error("Gemini cartoon senaryosu için boş yanıt döndürdü.");
  }

  const parsed = JSON.parse(rawText) as Omit<
    GeneratedCartoonScript,
    | "mode"
    | "featureId"
    | "featureNameTr"
    | "recordingRelativePath"
    | "character1Name"
    | "character2Name"
    | "character1Style"
    | "character2Style"
    | "backgroundScene"
    | "lines"
  > & {
    lines: Array<Omit<GeneratedCartoonLine, "id">>;
  };

  const result: GeneratedCartoonScript = {
    mode: "cartoon",
    featureId: feature.id,
    featureNameTr: feature.nameTr,
    recordingRelativePath: feature.recordingRelativePath,
    topic: parsed.topic || finalTopic,
    hookType: parsed.hookType || feature.id,
    hookTitle: (parsed.hookTitle || 'CUMA AKŞAMI "NE İZLESEK?" KRİZİ').toLocaleUpperCase("tr-TR"),
    character1Name: variety.character1Name,
    character2Name: variety.character2Name,
    character1Style: variety.character1Style,
    character2Style: variety.character2Style,
    backgroundScene: variety.backgroundScene,
    ctaLabel: parsed.ctaLabel || "DI-FI — APP STORE & GOOGLE PLAY'DE",
    lines: parsed.lines.map((line, index) => ({
      ...line,
      id: `line-${String(index + 1).padStart(2, "0")}`,
    })),
    socialCaptionTr: parsed.socialCaptionTr,
    hashtags: parsed.hashtags?.length ? parsed.hashtags : feature.hashtags,
  };

  ensureDir(LATEST_OUTPUT_DIR);
  const outPath = path.join(LATEST_OUTPUT_DIR, "cartoon-script.json");
  fs.writeFileSync(outPath, JSON.stringify(result, null, 2), "utf-8");
  if (result.lines[0]?.text) {
    recordCartoonCreativeMemory(result.lines[0].text, retentionHook.id);
  }
  console.log(`[generate-script] Cartoon diyalog senaryosu kaydedildi: ${outPath}`);
  return result;
}

export async function generateScript(topic: string): Promise<GeneratedVideoScript> {
  const apiKey = requireGeminiApiKey();
  const model = getOptionalEnv("GEMINI_TEXT_MODEL", DEFAULT_TEXT_MODELS[0])!;
  const brandGuide = readBrandGuide();
  const ai = new GoogleGenAI({ apiKey });

  const prompt = `
Aşağıdaki Di-Fi Marka & İçerik Kılavuzuna %100 uyarak 9:16 dikey kısa video (Veo + Ekran Kaydı) senaryosu üret.

KONU / GÜNDEM: ${topic}

MARKA KILAVUZU:
${brandGuide}

KURALLAR:
1. Bölüm A (Kanca, 4–8 sn): Veo için İngilizce, sinematik, gerçekçi, 9:16 dikey, metinsiz sahne prompt'u yaz.
2. Bölüm B (Demo, 8–12 sn): Di-Fi İki Kişilik Mod ekran kaydı üstüne gelecek doğal Türkçe seslendirme metni (22–32 kelime) ve 2–4 kelimelik altyazı blokları yaz.
3. Bölüm C (CTA, 3 sn): Kısa indirme çağrısı.
4. Yasaklı reklam klişelerini KESİNLİKLE kullanma.
`;

  const response = await withGeminiRetry(
    "veo-script",
    (activeModel) =>
      ai.models.generateContent({
        model: activeModel,
        contents: prompt,
        config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              topic: { type: Type.STRING },
              hookType: { type: Type.STRING },
              hookDurationSec: { type: Type.NUMBER },
              demoDurationSec: { type: Type.NUMBER },
              ctaDurationSec: { type: Type.NUMBER },
              veoPromptEn: { type: Type.STRING },
              hookOverlayText: { type: Type.STRING },
              voiceoverTextTr: { type: Type.STRING },
              captionSegments: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    text: { type: Type.STRING },
                    highlightWord: { type: Type.STRING },
                  },
                  required: ["text", "highlightWord"],
                },
              },
              ctaTitle: { type: Type.STRING },
              ctaSubtitle: { type: Type.STRING },
              socialCaptionTr: { type: Type.STRING },
              hashtags: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
            },
            required: [
              "topic",
              "hookType",
              "hookDurationSec",
              "demoDurationSec",
              "ctaDurationSec",
              "veoPromptEn",
              "hookOverlayText",
              "voiceoverTextTr",
              "captionSegments",
              "ctaTitle",
              "ctaSubtitle",
              "socialCaptionTr",
              "hashtags",
            ],
          },
        },
      }),
    buildModelChain(model, DEFAULT_TEXT_MODELS)
  );

  const rawText = response.text;
  if (!rawText) {
    throw new Error("Gemini boş yanıt döndürdü.");
  }

  const parsed = JSON.parse(rawText) as GeneratedVideoScript;
  parsed.hookDurationSec = Math.min(8, Math.max(4, Math.round(parsed.hookDurationSec || 5)));
  parsed.demoDurationSec = Math.min(12, Math.max(8, Math.round(parsed.demoDurationSec || 10)));
  parsed.ctaDurationSec = 3;

  ensureDir(LATEST_OUTPUT_DIR);
  const outPath = path.join(LATEST_OUTPUT_DIR, "script.json");
  fs.writeFileSync(outPath, JSON.stringify(parsed, null, 2), "utf-8");
  console.log(`[generate-script] Veo modu senaryosu kaydedildi: ${outPath}`);
  return parsed;
}

const isMain = process.argv[1]?.endsWith("generate-script.ts");
if (isMain) {
  const mode = (getArgValue("--mode") === "veo" ? "veo" : "cartoon") as PipelineMode;
  const featureArg = getArgValue("--feature") as DiFiFeatureId | undefined;
  const topic = getArgValue("--topic");

  const run =
    mode === "veo"
      ? generateScript(
          topic ||
            "Cuma akşamı yemek soğurken sevgiliyle 40 dakika ne izleyeceğine karar verememe krizi ve Di-Fi İki Kişilik Mod"
        )
      : generateCartoonScript(topic, featureArg);
  run
    .then((script) => console.log(JSON.stringify(script, null, 2)))
    .catch((err) => {
      console.error("[generate-script] Hata:", err);
      process.exit(1);
    });
}
