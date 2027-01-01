import {
  generateCartoonScript,
  generateScript,
  type PipelineMode,
} from "./generate-script.js";
import { generateVeoHook } from "./generate-veo-hook.js";
import { generateCartoonTts, generateTts } from "./generate-tts.js";
import { renderVideo } from "./render-video.js";
import { pickTrendingTopic } from "./lib/tmdb-cache.js";
import {
  computeSmartScheduleSlot,
  pickFeatureTopic,
  pickNextFeature,
} from "./lib/feature-rotation.js";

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

function hasFlag(flag: string): boolean {
  return process.argv.includes(flag);
}

async function main() {
  const modeArg = getArgValue("--mode");
  const mode: PipelineMode = modeArg === "veo" ? "veo" : "cartoon";
  const featureArg = getArgValue("--feature");
  const recordingName = getArgValue("--recording");
  const skipVeo = hasFlag("--skip-veo");
  const skipTts = hasFlag("--skip-tts");

  if (mode === "cartoon") {
    const feature = pickNextFeature(featureArg);
    const topic =
      getArgValue("--topic") ||
      (feature.id === "duo" ? await pickTrendingTopic() : pickFeatureTopic(feature));
    const primeSlot = await computeSmartScheduleSlot("cartoon");

    console.log(
      `[pipeline] Mod: cartoon | Özellik: ${feature.nameTr} | Konu: ${topic} | Önerilen Saat: ${primeSlot.labelTr}`
    );

    const script = await generateCartoonScript(topic, feature);

    let totalDurationSec = 0;
    if (!skipTts) {
      const tts = await generateCartoonTts();
      totalDurationSec = tts.totalDurationSec;
    } else {
      console.log("[pipeline] --skip-tts aktif, seslendirme atlandı.");
    }

    const finalVideoPath = renderVideo({
      mode: "cartoon",
      recordingName: recordingName || script.recordingRelativePath,
    });

    const summary = {
      status: "ok",
      mode: "cartoon",
      featureId: script.featureId,
      featureNameTr: script.featureNameTr,
      characters: `${script.character1Name} & ${script.character2Name}`,
      backgroundScene: script.backgroundScene,
      topic: script.topic,
      hookType: script.hookType,
      hookTitle: script.hookTitle,
      totalDurationSec,
      recommendedScheduleUtc: primeSlot.isoUtc,
      recommendedScheduleTr: primeSlot.labelTr,
      recommendedReasonTr: primeSlot.reasonTr,
      finalVideoPath,
      socialCaptionTr: script.socialCaptionTr,
      hashtags: script.hashtags,
    };

    console.log("=== PIPELINE_RESULT_JSON ===");
    console.log(JSON.stringify(summary));
    return;
  }

  // --- OPTIONAL VEO MODE ---
  const topic = getArgValue("--topic") || (await pickTrendingTopic());
  console.log(`[pipeline] Mod: veo | Konu: ${topic}`);

  const script = await generateScript(topic);

  let hookPath: string | null = null;
  if (!skipVeo) {
    hookPath = await generateVeoHook(script.veoPromptEn);
  }

  let audioPath: string | null = null;
  if (!skipTts) {
    const tts = await generateTts(script.voiceoverTextTr);
    audioPath = tts.audioPath;
  }

  const finalVideoPath = renderVideo({ mode: "veo", recordingName });

  const summary = {
    status: "ok",
    mode: "veo",
    topic: script.topic,
    hookType: script.hookType,
    hookTitle: script.hookOverlayText,
    hookPath,
    audioPath,
    finalVideoPath,
    socialCaptionTr: script.socialCaptionTr,
    hashtags: script.hashtags,
  };

  console.log("=== PIPELINE_RESULT_JSON ===");
  console.log(JSON.stringify(summary));
}

main().catch((err) => {
  console.error("[pipeline] Hata:", err);
  process.exit(1);
});
