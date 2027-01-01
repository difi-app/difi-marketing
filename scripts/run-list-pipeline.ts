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
import {
  probeAudioDurationSec,
  synthesizeBatchedTtsToMp3s,
  type BatchedTtsSegment,
} from "./lib/batched-tts.js";
import { computeSmartScheduleSlot } from "./lib/feature-rotation.js";
import { readAiBrain } from "./lib/studio-state.js";
import {
  pickNextListThemeId,
  readCreativeMemory,
  recordListCreativeMemory,
} from "./lib/creative-memory.js";
import type { DiFiListReelProps, ListReelSlide } from "../src/remotion/types.js";

const LIST_THEMES = [
  {
    id: "twist",
    themeTr: "Finaliyle ağzı açık bırakan 5 ters köşe gerilim filmi",
    topKicker: "KAYDET · BU AKŞAM LAZIM OLUR",
    recordingRel: path.join("screens", "02c-iki-kisilik-gerilim.mp4"),
  },
  {
    id: "couples",
    themeTr: "Sevgiliyle ya da arkadaşla 5 saniyede anlaşacağınız 5 akıcı film",
    topKicker: "SEVGİLİNE GÖNDER · ORTAK SEÇİM",
    recordingRel: path.join("screens", "02b-iki-kisilik-komedi.mp4"),
  },
  {
    id: "family",
    themeTr: "Aileyle oturunca garip sahne çıkmayan sıcacık 5 film",
    topKicker: "AİLECE İZLE · GARİP SAHNE YOK",
    recordingRel: path.join("screens", "03b-sinema-eczanesi-aile.mp4"),
  },
  {
    id: "firstdate",
    themeTr: "İlk buluşma veya arkadaş gecesinde ortamı uçuran zeki 5 film",
    topKicker: "İLK BULUŞMA · KAYDET",
    recordingRel: path.join("screens", "03c-sinema-eczanesi-ilkbulusma.mp4"),
  },
  {
    id: "scifi",
    themeTr: "Tek solukta biten, zihin açan 5 bilimkurgu filmi",
    topKicker: "BİLİMKURGU SEVENLER · KAYDET",
    recordingRel: path.join("screens", "05c-akilli-bulucu-matrix.mp4"),
  },
  {
    id: "nostalgia",
    themeTr: "Yorucu bir günün ardından kafayı dağıtan 5 Sinema Eczanesi filmi",
    topKicker: "SİNEMA ECZANESİ · KAFA DAĞITAN",
    recordingRel: path.join("screens", "08b-beni-yargila-nostalji.mp4"),
  },
];

// Audio synthesis for all 7 slides now runs in 1 SINGLE batched TTS call via scripts/lib/batched-tts.ts!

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

  const creativeMem = readCreativeMemory();
  const nextThemeId = pickNextListThemeId(LIST_THEMES.map((t) => t.id));
  const chosenTheme = LIST_THEMES.find((t) => t.id === nextThemeId) ?? LIST_THEMES[0];
  const aiBrain = readAiBrain();
  const primeSlot = await computeSmartScheduleSlot("list");

  const bannedMoviesBlock =
    creativeMem.recentListMovies.length > 0
      ? `\nYASAKLI FİLMLER (SON VİDEOLARDA ZATEN ÖNERİLDİ — BUNLARDAN HİÇBİRİNİ SEÇME!):\n${creativeMem.recentListMovies
          .slice(0, 25)
          .map((m) => `• ${m}`)
          .join("\n")}\n`
      : "";

  const bannedOpeningsBlock =
    creativeMem.recentListOpeningLines.length > 0
      ? `\nYASAKLI AÇILIŞ CÜMLELERİ (AYNISINI TEKRAR ETME):\n${creativeMem.recentListOpeningLines
          .slice(0, 10)
          .map((l) => `• "${l}"`)
          .join("\n")}\n`
      : "";

  console.log(
    `[list-pipeline] Film Afişli Liste Reels üretiliyor | Tema: ${chosenTheme.id} (${chosenTheme.themeTr}) | Yasaklı film hafızası: ${creativeMem.recentListMovies.length}`
  );

  const ai = new GoogleGenAI({ apiKey });
  const prompt = `
Sen Di-Fi (reklamsız film & dizi keşif mobil uygulaması) için TikTok / Instagram Reels / YouTube Shorts'ta YÜKSEK İZLEME SÜRESİ (Completion Rate) ve KAYDETME (Save) getirecek 5 filmlik hızlı sinema listesi videosu yazıyorsun.

TEMA: ${chosenTheme.themeTr}
${aiBrain ? `AI PERFORMANS NOTU: ${aiBrain.headlineInsightTr} — İlk 2 saniyede merak döngüsü (open loop) aç!` : ""}
${bannedMoviesBlock}${bannedOpeningsBlock}
SONUNA KADAR İZLETME (RETENTION & OPEN-LOOP) KURALLARI:
1. TAM 5 ADET GERÇEK, yüksek kaliteli, izleyicinin "bunu hemen kaydedeyim" diyeceği FARKLI film seç (YASAKLI FİLMLER listesinden HİÇBİRİNİ alma; en şaşırtıcı, en az bilinen ama efsane filmi mutlaka 5. sıraya koy!).
2. "hookTitle": Ekranda büyük yazılacak BÜYÜK HARFLİ vurucu Türkçe başlık (max 7 kelime, içinde "5" geçsin).
3. "hookVoiceText": İlk 2.5 saniyede söylenecek AÇIK MERAK DÖNGÜLÜ (Open-Loop) giriş (max 10 kelime — özellikle 5. veya 4. sıradaki filme merak uyandır! Örn: "Bunu kaybetmeden kaydet; özellikle 5. filmi bilen çok az!" gibi taze ve özgün bir kanca yaz).
4. Her film için:
   - "titleTr": Kısa Türkçe adı (parantez içine aynı adı tekrar yazma!)
   - "englishTitle": Poster araması için TAM İngilizce orijinal film adı (ör: "The Prestige")
   - "year": "2006" gibi
   - "genreTr": "Gizem / Gerilim" gibi kısa tür
   - "imdb": "IMDb 8.5" gibi
   - "voiceText": Maksimum 10 kelimelik hızlı, vurucu, merak bırakan ama spoiler vermeyen günlük Türkçe seslendirme cümlesi! (3. filmde hafif bir geçiş temposu tut, 5. filmde "İşte beklediğin final önerisi..." tadında zirve yap!)
   - "commentNoteTr": Açıklamaya yazılacak, o filmi neden izlemesi gerektiğini anlatan 1–2 cümlelik keyifli, spoiler'sız Türkçe özet!
5. "ctaVoiceText": Finalde Di-Fi ekranı açılırken söylenecek max 11 kelimelik doğal Türkçe kapanış (asla "sağa kaydır" veya "Tinder" deme; "Zevkine göre böyle öneriler için Di-Fi'yı profilden ücretsiz indir" tadında).
6. "socialCaptionTr": Kısa, merak uyandırıcı ve "Aralarından izlediğin var mı, favorini yorumda yaz 👇" etkileşim sorulu açıklama.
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
  const movies = (parsed.movies ?? []).slice(0, 5);

  // Download all 5 posters first (fast, parallel-safe)
  const posterFlags: boolean[] = [];
  for (let i = 0; i < movies.length; i++) {
    const mv = movies[i];
    const posterFile = `list-poster-${i + 1}.jpg`;
    const posterAbs = path.join(PUBLIC_RUNTIME_DIR, posterFile);
    const gotPoster = await downloadMoviePoster(mv.englishTitle, mv.year, posterAbs);
    posterFlags.push(gotPoster);
    console.log(
      `[list-pipeline] Film #${i + 1}: ${mv.titleTr} (${mv.year}) | Poster: ${
        gotPoster ? "OK" : "Tipografi Yedeği"
      }`
    );
  }

  // Synthesize ALL 7 slides (1 hook + 5 movies + 1 CTA) in 1 SINGLE Gemini TTS API call (7x quota savings!)
  const ctaIdxStr = String(movies.length + 2).padStart(2, "0");
  const ttsSegments: BatchedTtsSegment[] = [
    {
      id: "slide-01",
      text: parsed.hookVoiceText,
      outputMp3Path: path.join(LATEST_OUTPUT_DIR, "list-slide-01.mp3"),
    },
    ...movies.map((mv, i) => {
      const idxStr = String(i + 2).padStart(2, "0");
      return {
        id: `slide-${idxStr}`,
        text: mv.voiceText,
        outputMp3Path: path.join(LATEST_OUTPUT_DIR, `list-slide-${idxStr}.mp3`),
      };
    }),
    {
      id: `slide-${ctaIdxStr}`,
      text: parsed.ctaVoiceText,
      outputMp3Path: path.join(LATEST_OUTPUT_DIR, `list-slide-${ctaIdxStr}.mp3`),
    },
  ];

  const durMap = await synthesizeBatchedTtsToMp3s(
    ai,
    ttsModel,
    voiceName,
    ttsSegments,
    "enerjik, net ve samimi İstanbul Türkçesi sinema anlatıcısı tonuyla"
  );

  // Copy all generated slide MP3s into public/runtime/
  for (const seg of ttsSegments) {
    fs.copyFileSync(seg.outputMp3Path, path.join(PUBLIC_RUNTIME_DIR, path.basename(seg.outputMp3Path)));
  }

  // Slide 1: Hook
  const hookDur = durMap.get("slide-01") ?? probeAudioDurationSec(ttsSegments[0].outputMp3Path);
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
  for (let i = 0; i < movies.length; i++) {
    const mv = movies[i];
    const idxStr = String(i + 2).padStart(2, "0");
    const slideId = `slide-${idxStr}`;
    const mp3Name = `list-slide-${idxStr}.mp3`;
    const dur = durMap.get(slideId) ?? probeAudioDurationSec(path.join(LATEST_OUTPUT_DIR, mp3Name));

    slides.push({
      id: slideId,
      kind: "movie",
      badge: `0${i + 1}`,
      title: mv.titleTr,
      subtitle: `${mv.year} · ${mv.genreTr}`,
      ratingLabel: mv.imdb,
      voiceText: mv.voiceText,
      posterSrc: posterFlags[i] ? `runtime/list-poster-${i + 1}.jpg` : null,
      durationSec: Number((dur + 0.22).toFixed(2)),
      audioSrc: `runtime/${mp3Name}`,
    });
  }

  // Slide 7: Theme-matched Real Di-Fi App Recording + CTA
  const ctaSlideId = `slide-${ctaIdxStr}`;
  const ctaMp3Name = `list-slide-${ctaIdxStr}.mp3`;
  const ctaDur =
    durMap.get(ctaSlideId) ?? probeAudioDurationSec(path.join(LATEST_OUTPUT_DIR, ctaMp3Name));
  const appRecordingSrc = stageThemeAppRecording(chosenTheme.recordingRel);

  slides.push({
    id: ctaSlideId,
    kind: "cta",
    badge: "DI-FI",
    title: "ZEVKİNE GÖRE DEVAMI DI-FI'DA",
    subtitle: "İki Kişilik Mod & Sinema Eczanesi — Ücretsiz İndir",
    voiceText: parsed.ctaVoiceText,
    durationSec: Number((ctaDur + 0.35).toFixed(2)),
    audioSrc: `runtime/${ctaMp3Name}`,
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

  // Record chosen theme, opening line & all 5 movies so future lists stay 100% fresh!
  recordListCreativeMemory(
    chosenTheme.id,
    parsed.hookVoiceText,
    movies.flatMap((m) => [m.titleTr, m.englishTitle])
  );

  console.log(`[list-pipeline] Film Afişli Liste Reels hazır: ${outputFile}`);
}

main().catch((err) => {
  console.error("[list-pipeline] Hata:", err);
  process.exit(1);
});
