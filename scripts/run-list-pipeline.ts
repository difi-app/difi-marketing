import fs from "node:fs";
import path from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { GoogleGenAI, Type } from "@google/genai";
import {
  APP_RECORDINGS_DIR,
  ensureDir,
  getOptionalEnv,
  LATEST_OUTPUT_DIR,
  PUBLIC_RUNTIME_DIR,
  requireGeminiApiKey,
} from "./lib/env.js";
import {
  buildModelChain,
  DEFAULT_TEXT_MODELS,
  DEFAULT_TTS_MODELS,
  withGeminiRetry,
} from "./lib/gemini-retry.js";
import { computeSmartScheduleSlot } from "./lib/feature-rotation.js";
import { readAiBrain } from "./lib/studio-state.js";
import type { DiFiListReelProps, ListReelSlide } from "../src/remotion/types.js";

const LIST_THEMES = [
  {
    id: "twist",
    themeTr: "Finaliyle ağzı açık bırakan 5 ters köşe gerilim filmi",
    topKicker: "KAYDET · BU AKŞAM LAZIM OLUR",
    recordingRel: path.join("screens", "04-bana-gore-oner.mp4"),
  },
  {
    id: "couples",
    themeTr: "Sevgiliyle ya da arkadaşla 5 saniyede anlaşacağınız 5 akıcı film",
    topKicker: "SEVGİLİNE GÖNDER · ORTAK SEÇİM",
    recordingRel: path.join("screens", "02-iki-kisilik-mod.mp4"),
  },
  {
    id: "dinner",
    themeTr: "Yemek soğumadan hemen açabileceğin sürükleyici 5 film",
    topKicker: "YEMEKLİK FİLM · HEMEN KAYDET",
    recordingRel: path.join("screens", "03-durumuma-gore-sinema-eczanesi.mp4"),
  },
  {
    id: "scifi",
    themeTr: "Tek solukta biten, zihin açan 5 bilimkurgu filmi",
    topKicker: "BİLİMKURGU SEVENLER · KAYDET",
    recordingRel: path.join("screens", "05-akilli-bulucu.mp4"),
  },
  {
    id: "feelgood",
    themeTr: "Yorucu bir günün ardından kafayı dağıtan 5 Sinema Eczanesi filmi",
    topKicker: "SİNEMA ECZANESİ · KAFA DAĞITAN",
    recordingRel: path.join("screens", "08-izleme-kimligi-ve-beni-yargila.mp4"),
  },
];

function probeDurationSec(mediaPath: string): number {
  const out = execFileSync(
    "ffprobe",
    [
      "-v",
      "error",
      "-show_entries",
      "format=duration",
      "-of",
      "default=noprint_wrappers=1:nokey=1",
      mediaPath,
    ],
    { encoding: "utf-8" }
  ).trim();
  const parsed = Number.parseFloat(out);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 3.5;
}

async function synthesizeSlideAudio(
  ai: GoogleGenAI,
  ttsModel: string,
  voiceName: string,
  text: string,
  mp3OutputPath: string
): Promise<number> {
  const audioPart = await withGeminiRetry(
    `list-tts-${voiceName}`,
    async (activeModel) => {
      const response = await ai.models.generateContent({
        model: activeModel,
        contents: [
          {
            role: "user",
            parts: [
              {
                text: `Aşağıdaki kısa sinema öneri cümlesini enerjik, net ve samimi İstanbul Türkçesiyle seslendir. Sadece metni oku:\n\n${text}`,
              },
            ],
          },
        ],
        config: {
          responseModalities: ["AUDIO"],
          speechConfig: {
            voiceConfig: { prebuiltVoiceConfig: { voiceName } },
          },
        },
      });
      const parts = response.candidates?.[0]?.content?.parts ?? [];
      const found = parts.find((p) => p.inlineData?.data);
      if (!found?.inlineData?.data) {
        throw new Error(`Gemini TTS yanıtında ses verisi bulunamadı (${activeModel}).`);
      }
      return {
        data: found.inlineData.data,
        mimeType: found.inlineData.mimeType || "audio/L16;codec=pcm;rate=24000",
      };
    },
    buildModelChain(ttsModel, DEFAULT_TTS_MODELS),
    3
  );

  const audioBuffer = Buffer.from(audioPart.data, "base64");
  const baseNoExt = mp3OutputPath.replace(/\.mp3$/i, "");

  if (audioPart.mimeType.toLowerCase().includes("pcm") || audioPart.mimeType.toLowerCase().includes("l16")) {
    const pcmPath = `${baseNoExt}-raw.pcm`;
    fs.writeFileSync(pcmPath, audioBuffer);
    execFileSync(
      "ffmpeg",
      ["-y", "-f", "s16le", "-ar", "24000", "-ac", "1", "-i", pcmPath, "-ar", "44100", "-ac", "2", "-b:a", "192k", mp3OutputPath],
      { stdio: "ignore" }
    );
    fs.unlinkSync(pcmPath);
  } else {
    const ext = audioPart.mimeType.includes("wav") ? "wav" : "bin";
    const rawPath = `${baseNoExt}-raw.${ext}`;
    fs.writeFileSync(rawPath, audioBuffer);
    execFileSync(
      "ffmpeg",
      ["-y", "-i", rawPath, "-ar", "44100", "-ac", "2", "-b:a", "192k", mp3OutputPath],
      { stdio: "ignore" }
    );
    fs.unlinkSync(rawPath);
  }

  return probeDurationSec(mp3OutputPath);
}

/**
 * Fetches a genuine high-res movie poster (1. TMDB if key set -> 2. IMDb public suggestion CDN -> 3. iTunes US).
 */
async function downloadMoviePoster(
  englishTitle: string,
  year: string,
  targetPath: string
): Promise<boolean> {
  // 1. Primary: TMDB API if configured
  const tmdbKey = getOptionalEnv("TMDB_API_KEY");
  if (tmdbKey) {
    try {
      const url = `https://api.themoviedb.org/3/search/movie?api_key=${encodeURIComponent(
        tmdbKey
      )}&query=${encodeURIComponent(englishTitle)}&year=${encodeURIComponent(year)}`;
      const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
      if (res.ok) {
        const data = (await res.json()) as { results?: Array<{ poster_path?: string }> };
        const posterPath = data.results?.find((r) => r.poster_path)?.poster_path;
        if (posterPath) {
          const imgRes = await fetch(`https://image.tmdb.org/t/p/w780${posterPath}`, {
            signal: AbortSignal.timeout(10000),
          });
          if (imgRes.ok) {
            fs.writeFileSync(targetPath, Buffer.from(await imgRes.arrayBuffer()));
            return true;
          }
        }
      }
    } catch {
      // fall through
    }
  }

  // 2. Zero-key IMDb public suggestion API (fast, official high-res movie posters)
  try {
    const cleanQ = englishTitle.replace(/\([^)]*\)/g, "").trim().toLowerCase();
    const imdbUrl = `https://v3.sg.media-imdb.com/suggestion/x/${encodeURIComponent(cleanQ)}.json`;
    const res = await fetch(imdbUrl, { signal: AbortSignal.timeout(8000) });
    if (res.ok) {
      const data = (await res.json()) as {
        d?: Array<{
          l?: string;
          y?: number;
          q?: string;
          qid?: string;
          i?: { imageUrl?: string };
        }>;
      };
      const movies = (data.d ?? []).filter(
        (m) => Boolean(m.i?.imageUrl) && (m.qid === "movie" || m.q === "feature" || !m.qid)
      );
      const exactYear = movies.find((m) => String(m.y || "") === String(year).trim());
      const hit = exactYear || movies[0];
      if (hit?.i?.imageUrl) {
        const hiResUrl = hit.i.imageUrl.replace(/\._V1_\..*$/, "._V1_UX780_.jpg");
        const imgRes = await fetch(hiResUrl, { signal: AbortSignal.timeout(10000) });
        if (imgRes.ok) {
          fs.writeFileSync(targetPath, Buffer.from(await imgRes.arrayBuffer()));
          return true;
        }
      }
    }
  } catch {
    // fall through
  }

  // 3. Fallback: Apple iTunes US Movie Search API
  try {
    const itunesUrl = `https://itunes.apple.com/search?term=${encodeURIComponent(
      englishTitle
    )}&country=US&media=movie&entity=movie&limit=5`;
    const res = await fetch(itunesUrl, { signal: AbortSignal.timeout(8000) });
    if (res.ok) {
      const data = (await res.json()) as {
        results?: Array<{ artworkUrl100?: string }>;
      };
      const art = data.results?.find((r) => r.artworkUrl100)?.artworkUrl100;
      if (art) {
        const hiRes = art.replace(/100x100bb/i, "600x900bb");
        const imgRes = await fetch(hiRes, { signal: AbortSignal.timeout(10000) });
        if (imgRes.ok) {
          fs.writeFileSync(targetPath, Buffer.from(await imgRes.arrayBuffer()));
          return true;
        }
      }
    }
  } catch {
    // typography fallback card will render cleanly
  }

  return false;
}

function stageThemeAppRecording(preferredRel: string): string | null {
  const candidates = [
    path.join(APP_RECORDINGS_DIR, preferredRel),
    path.join(APP_RECORDINGS_DIR, "screens", "03-durumuma-gore-sinema-eczanesi.mp4"),
    path.join(APP_RECORDINGS_DIR, "screens", "02-iki-kisilik-mod.mp4"),
    path.join(APP_RECORDINGS_DIR, "iki-kisilik-mod-demo.mp4"),
  ];
  const src = candidates.find((p) => fs.existsSync(p));
  if (!src) return null;

  const dest = path.join(PUBLIC_RUNTIME_DIR, "app-recording.mp4");
  execFileSync(
    "ffmpeg",
    [
      "-y",
      "-i",
      src,
      "-vf",
      "scale=1080:1920:force_original_aspect_ratio=decrease,pad=1080:1920:(ow-iw)/2:(oh-ih)/2:color=#060812,fps=30",
      "-c:v",
      "libx264",
      "-pix_fmt",
      "yuv420p",
      "-preset",
      "fast",
      "-crf",
      "20",
      "-an",
      dest,
    ],
    { stdio: "ignore" }
  );
  return "runtime/app-recording.mp4";
}

async function main() {
  const apiKey = requireGeminiApiKey();
  const textModel = getOptionalEnv("GEMINI_TEXT_MODEL", DEFAULT_TEXT_MODELS[0])!;
  const ttsModel = getOptionalEnv("GEMINI_TTS_MODEL", DEFAULT_TTS_MODELS[0])!;
  const voiceName = getOptionalEnv("GEMINI_TTS_VOICE_CHAR1", "Puck")!;

  ensureDir(LATEST_OUTPUT_DIR);
  ensureDir(PUBLIC_RUNTIME_DIR);

  const dayIdx = Math.floor(Date.now() / (24 * 60 * 60 * 1000)) % LIST_THEMES.length;
  const chosenTheme = LIST_THEMES[dayIdx];
  const aiBrain = readAiBrain();
  const primeSlot = await computeSmartScheduleSlot("list");

  console.log(`[list-pipeline] Film Afişli Liste Reels üretiliyor | Tema: ${chosenTheme.themeTr}`);

  const ai = new GoogleGenAI({ apiKey });
  const prompt = `
Sen Di-Fi (reklamsız film & dizi keşif mobil uygulaması) için TikTok / Instagram Reels / YouTube Shorts'ta YÜKSEK KAYDETME (Save) ve PAYLAŞMA (Share) getirecek 5 filmlik hızlı sinema listesi videosu yazıyorsun.

TEMA: ${chosenTheme.themeTr}
${aiBrain ? `AI PERFORMANS NOTU: ${aiBrain.headlineInsightTr} — İlk cümle çok kısa (max 9 kelime) ve merak uyandırıcı olsun!` : ""}

KURALLAR:
1. TAM 5 ADET GERÇEK, yüksek kaliteli, izleyicinin "bunu hemen kaydedeyim" diyeceği film seç (en şaşırtıcı ve vurucu filmi 5. sıraya koy).
2. "hookTitle": Ekranda büyük yazılacak BÜYÜK HARFLİ vurucu Türkçe başlık (max 7 kelime, içinde "5" geçsin).
3. "hookVoiceText": İlk 2.5 saniyede söylenecek ultra kısa, akıcı Türkçe giriş (max 9 kelime, "Kaydet" çağrılı).
4. Her film için:
   - "titleTr": Kısa Türkçe adı (parantez içine aynı adı tekrar yazma!)
   - "englishTitle": Poster araması için TAM İngilizce orijinal film adı (ör: "The Prestige")
   - "year": "2006" gibi
   - "genreTr": "Gizem / Gerilim" gibi kısa tür
   - "imdb": "IMDb 8.5" gibi
   - "voiceText": Maksimum 10 kelimelik hızlı, vurucu, spoiler vermeyen günlük Türkçe seslendirme cümlesi!
   - "commentNoteTr": İlk yoruma ve açıklamaya yazılacak, o filmi neden izlemesi gerektiğini anlatan 1–2 cümlelik keyifli, spoiler'sız Türkçe özet!
5. "ctaVoiceText": Finalde Di-Fi ekranı açılırken söylenecek max 11 kelimelik doğal Türkçe kapanış (asla "sağa kaydır" veya "Tinder" deme; "Zevkine göre böyle öneriler için Di-Fi'yı profilden ücretsiz indir" tadında).
6. "socialCaptionTr": Kısa, merak uyandırıcı ve "Senin favorin hangisi, yorumda yaz 👇" etkileşim sorulu açıklama.
7. "hashtags": 5 adet Türkçe etiket (#DiFi dahil).
`;

  const scriptRes = await withGeminiRetry(
    "list-reel-script",
    (activeModel) =>
      ai.models.generateContent({
        model: activeModel,
        contents: prompt,
        config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              hookTitle: { type: Type.STRING },
              hookSubtitle: { type: Type.STRING },
              hookVoiceText: { type: Type.STRING },
              movies: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    titleTr: { type: Type.STRING },
                    englishTitle: { type: Type.STRING },
                    year: { type: Type.STRING },
                    genreTr: { type: Type.STRING },
                    imdb: { type: Type.STRING },
                    voiceText: { type: Type.STRING },
                    commentNoteTr: { type: Type.STRING },
                  },
                  required: [
                    "titleTr",
                    "englishTitle",
                    "year",
                    "genreTr",
                    "imdb",
                    "voiceText",
                    "commentNoteTr",
                  ],
                },
              },
              ctaVoiceText: { type: Type.STRING },
              socialCaptionTr: { type: Type.STRING },
              hashtags: { type: Type.ARRAY, items: { type: Type.STRING } },
            },
            required: [
              "hookTitle",
              "hookSubtitle",
              "hookVoiceText",
              "movies",
              "ctaVoiceText",
              "socialCaptionTr",
              "hashtags",
            ],
          },
        },
      }),
    buildModelChain(textModel, DEFAULT_TEXT_MODELS)
  );

  const parsed = JSON.parse(scriptRes.text || "{}") as {
    hookTitle: string;
    hookSubtitle: string;
    hookVoiceText: string;
    movies: Array<{
      titleTr: string;
      englishTitle: string;
      year: string;
      genreTr: string;
      imdb: string;
      voiceText: string;
      commentNoteTr: string;
    }>;
    ctaVoiceText: string;
    socialCaptionTr: string;
    hashtags: string[];
  };

  const slides: ListReelSlide[] = [];

  // Slide 1: Hook
  const hookMp3 = path.join(LATEST_OUTPUT_DIR, "list-slide-01.mp3");
  const hookDur = await synthesizeSlideAudio(ai, ttsModel, voiceName, parsed.hookVoiceText, hookMp3);
  fs.copyFileSync(hookMp3, path.join(PUBLIC_RUNTIME_DIR, "list-slide-01.mp3"));
  slides.push({
    id: "slide-01",
    kind: "hook",
    badge: "5 FİLM ÖNERİSİ",
    title: parsed.hookTitle.toLocaleUpperCase("tr-TR"),
    subtitle: parsed.hookSubtitle,
    voiceText: parsed.hookVoiceText,
    durationSec: Number((hookDur + 0.2).toFixed(2)),
    audioSrc: "runtime/list-slide-01.mp3",
  });

  // Slides 2–6: 5 Movies with real downloaded IMDb/TMDB posters
  const movies = (parsed.movies ?? []).slice(0, 5);
  for (let i = 0; i < movies.length; i++) {
    const mv = movies[i];
    const idxStr = String(i + 2).padStart(2, "0");
    const posterFile = `list-poster-${i + 1}.jpg`;
    const posterAbs = path.join(PUBLIC_RUNTIME_DIR, posterFile);
    const gotPoster = await downloadMoviePoster(mv.englishTitle, mv.year, posterAbs);
    console.log(
      `[list-pipeline] Film #${i + 1}: ${mv.titleTr} (${mv.year}) | Poster: ${
        gotPoster ? "OK" : "Tipografi Yedeği"
      }`
    );

    const mp3Name = `list-slide-${idxStr}.mp3`;
    const mp3Abs = path.join(LATEST_OUTPUT_DIR, mp3Name);
    const dur = await synthesizeSlideAudio(ai, ttsModel, voiceName, mv.voiceText, mp3Abs);
    fs.copyFileSync(mp3Abs, path.join(PUBLIC_RUNTIME_DIR, mp3Name));

    slides.push({
      id: `slide-${idxStr}`,
      kind: "movie",
      badge: `0${i + 1}`,
      title: mv.titleTr,
      subtitle: `${mv.year} · ${mv.genreTr}`,
      ratingLabel: mv.imdb,
      voiceText: mv.voiceText,
      posterSrc: gotPoster ? `runtime/${posterFile}` : null,
      durationSec: Number((dur + 0.22).toFixed(2)),
      audioSrc: `runtime/${mp3Name}`,
    });
  }

  // Slide 7: Theme-matched Real Di-Fi App Recording + CTA
  const ctaIdxStr = String(movies.length + 2).padStart(2, "0");
  const ctaMp3 = path.join(LATEST_OUTPUT_DIR, `list-slide-${ctaIdxStr}.mp3`);
  const ctaDur = await synthesizeSlideAudio(ai, ttsModel, voiceName, parsed.ctaVoiceText, ctaMp3);
  fs.copyFileSync(ctaMp3, path.join(PUBLIC_RUNTIME_DIR, `list-slide-${ctaIdxStr}.mp3`));
  const appRecordingSrc = stageThemeAppRecording(chosenTheme.recordingRel);

  slides.push({
    id: `slide-${ctaIdxStr}`,
    kind: "cta",
    badge: "DI-FI",
    title: "ZEVKİNE GÖRE DEVAMI DI-FI'DA",
    subtitle: "İki Kişilik Mod & Sinema Eczanesi — Ücretsiz İndir",
    voiceText: parsed.ctaVoiceText,
    durationSec: Number((ctaDur + 0.35).toFixed(2)),
    audioSrc: `runtime/list-slide-${ctaIdxStr}.mp3`,
  });

  const renderProps: DiFiListReelProps = {
    topKicker: chosenTheme.topKicker,
    ctaLabel: "DI-FI — APP STORE & GOOGLE PLAY'DE",
    appRecordingSrc,
    slides,
  };

  const propsPath = path.join(LATEST_OUTPUT_DIR, "list-render-props.json");
  fs.writeFileSync(propsPath, JSON.stringify(renderProps, null, 2), "utf-8");

  const outputFile = path.join(LATEST_OUTPUT_DIR, "final-9x16.mp4");
  const isWin = process.platform === "win32";
  const npxCmd = isWin ? "npx.cmd" : "npx";

  console.log("[list-pipeline] Remotion DiFiListReel render başlatılıyor (1080x1920)...");
  const render = spawnSync(
    npxCmd,
    [
      "remotion",
      "render",
      "src/remotion/index.ts",
      "DiFiListReel",
      outputFile,
      `--props=${propsPath}`,
      "--codec=h264",
      "--pixel-format=yuv420p",
    ],
    { stdio: "inherit", shell: isWin }
  );

  if (render.status !== 0) {
    throw new Error(`Remotion DiFiListReel render başarısız (exit ${render.status}).`);
  }

  // Build rich 5-movie summary block for Instagram Auto First Comment + TikTok/YouTube caption!
  const movieNotesLines = movies.map(
    (m, i) => `${i + 1}. ${m.titleTr} (${m.year} · ${m.imdb}) — ${m.commentNoteTr}`
  );
  const firstCommentTr =
    `🎬 Videodaki 5 Film:\n\n${movieNotesLines.join("\n")}\n\n` +
    `✨ Senin zevkine göre nokta atışı öneriler ve İki Kişilik Mod için Di-Fi'yı profilden ücretsiz indirebilirsin. Aralarından izlediğin var mı?`;

  // Write identical publish-metadata.json contract so finalize-daily-video.ts & Buffer work seamlessly!
  const publishMeta = {
    mode: "list",
    featureId: "list",
    featureNameTr: "Film Afişli 5'li Liste Reels",
    character1Name: "Di-Fi",
    character2Name: "5 Film",
    backgroundScene: "cinema_lobby",
    hookTitle: parsed.hookTitle.toLocaleUpperCase("tr-TR"),
    socialCaptionTr: parsed.socialCaptionTr,
    firstCommentTr,
    hashtags: parsed.hashtags?.length ? parsed.hashtags : ["#DiFi", "#FilmÖnerisi", "#Neİzlesek", "#Sinema", "#Kaydet"],
    recommendedScheduleUtc: primeSlot.isoUtc,
    recommendedScheduleTr: primeSlot.labelTr,
    recommendedReasonTr: primeSlot.reasonTr,
  };
  fs.writeFileSync(
    path.join(LATEST_OUTPUT_DIR, "publish-metadata.json"),
    JSON.stringify(publishMeta, null, 2),
    "utf-8"
  );

  console.log(`[list-pipeline] Film Afişli Liste Reels hazır: ${outputFile}`);
}

main().catch((err) => {
  console.error("[list-pipeline] Hata:", err);
  process.exit(1);
});
