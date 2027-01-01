import fs from "node:fs";
import path from "node:path";
import { APP_RECORDINGS_DIR, ensureDir, getOptionalEnv, ROOT_DIR } from "./env.js";

export type DiFiFeatureId = "duo" | "finder" | "roast" | "pharmacy";

export interface FeatureSpec {
  id: DiFiFeatureId;
  nameTr: string;
  recordingRelativePath: string;
  screenContextPromptTr: string;
  defaultTopicsTr: string[];
  hashtags: string[];
}

export const DIFI_FEATURES: Record<DiFiFeatureId, FeatureSpec> = {
  duo: {
    id: "duo",
    nameTr: "İki Kişilik Mod",
    recordingRelativePath: path.join("screens", "02-iki-kisilik-mod.mp4"),
    screenContextPromptTr:
      'Ekrandaki gerçek Di-Fi kaydında "İki Kişilik Mod" (Aynı Telefondan sekmesi) açılır, FİLM seçilir, sevilen filmler yazılır ve sonuçta %94 Zevk Uyumu ile Yıldızlararası, Dune: Çöl Gezegeni Bölüm İki ve Başlangıç FİLMLERİ önerilir. Diyalogda ASLA "dizi önerdi" veya "sağa/sola kaydır" deme; tutarlı olarak "film" ve "Zevk Uyumu %94" vurgula.',
    defaultTopicsTr: [
      "Biri bilimkurgu diğeri dram isteyen zıt zevkli ikilinin Di-Fi İki Kişilik Mod ile %94 zevk uyumu yakalaması",
      "Pazar akşamı 45 dakika fragman izleyip uykusu gelen arkadaşların 10 saniyede ortak film bulması",
      "İlk kez film gecesi yapan ikilinin zevklerini karşılaştırıp %94 uyum çıkmasına şaşırması",
      "Ev arkadaşlarının kumanda kavgasını Di-Fi İki Kişilik Mod ile bitirmesi",
    ],
    hashtags: ["#DiFi", "#FilmÖnerisi", "#Neİzlesek", "#İkiKişilikMod", "#Sinema"],
  },
  finder: {
    id: "finder",
    nameTr: "Akıllı Bulucu (Neydi O Film? / Kareden Bul)",
    recordingRelativePath: path.join("screens", "05-akilli-bulucu.mp4"),
    screenContextPromptTr:
      'Ekrandaki gerçek Di-Fi kaydında "Akıllı Bulucu" açılır, "Neydi O Film?" sekmesinde hatırlanan sahne ("Rüya içinde rüyaya giriyorlar, finalde dönen topaç sahnesi var") yazılır ve saniyeler içinde Başlangıç (Inception) ve Zindan Adası filmleri bulunur. Diyalogda adını unuttukları filmi sahnesini yazarak anında bulmalarına (ve isterlerse Kareden Bul ile ekran görüntüsünden de bulabileceklerine) odaklan.',
    defaultTopicsTr: [
      "Reels'te gördüğü veya yıllar önce izlediği filmin adını bir türlü hatırlayamayan arkadaşın Di-Fi Akıllı Bulucu ile 3 saniyede bulması",
      "Yorumlarda saatlerce 'bu filmin adı ne?' diye sormak yerine sahneyi yazıp filmi anında bulmak",
      "Aklında sadece tek bir dönen topaç sahnesi kalan filmi arkadaşa anlatamayıp Di-Fi'a yazarak saniyede çözmek",
    ],
    hashtags: ["#DiFi", "#NeydiOFilm", "#KaredenBul", "#FilmÖnerisi", "#Sinema"],
  },
  roast: {
    id: "roast",
    nameTr: "İzleme Kimliğim & Beni Yargıla",
    recordingRelativePath: path.join("screens", "08-izleme-kimligi-ve-beni-yargila.mp4"),
    screenContextPromptTr:
      'Ekrandaki gerçek Di-Fi kaydında önce "İzleme Kimliğim" kartı ("Gece Yarısı Kurgu Avcısı" — Bilimkurgu/Gerilim baskın tür), ardından "Beni Yargıla" (Zevk Eleştirisi) sekmesi ("Her Filmde Zaman Yolculuğu Olmasa Uyuyamayanlar Derneği Başkanı" ve eğlenceli tespitler) açılır. Diyalogda karakterlerden birinin izleme listesini uygulamaya yargılatıp komik şekilde rezil olması / eğlenmesi üzerine git.',
    defaultTopicsTr: [
      "Kendini büyük sinema gurmesi sanan arkadaşın Di-Fi Beni Yargıla kartında komik şekilde yargılanması",
      "İzleme geçmişini arkadaşlarına göstermeye cesaret eden kişinin Gece Yarısı Kurgu Avcısı çıkması",
      "Hep aynı tarz filmleri izleyen arkadaşa Di-Fi'ın zevk eleştirisiyle laf sokması",
    ],
    hashtags: ["#DiFi", "#BeniYargıla", "#SinemaKimliği", "#FilmZevki", "#Sinema"],
  },
  pharmacy: {
    id: "pharmacy",
    nameTr: "Sinema Eczanesi & Ortam Kalkanı",
    recordingRelativePath: path.join("screens", "03-durumuma-gore-sinema-eczanesi.mp4"),
    screenContextPromptTr:
      'Ekrandaki gerçek Di-Fi kaydında "Durumuma Göre" ekranında FİLM seçilir, "Sinema Eczanesi Modu" ve "Yemeklik" Ortam Kalkanı açılır, günün yorgunluğu yazılır ve sonuçta Büyük Budapeşte Oteli, Geliş ve Yıldızlararası filmlerinden oluşan kişisel Sinema Reçetesi çıkar. Diyalogda yorgun bir günün ardından kafayı dağıtacak film ararken Sinema Eczanesi + Ortam Kalkanı kullanmalarına odaklan.',
    defaultTopicsTr: [
      "Çok yorucu bir iş/okul gününden sonra kafayı yormayacak film ararken Di-Fi Sinema Eczanesi'nden kişisel reçete almak",
      "Aileyle veya yemek yerken garip sahne çıkmasın diye Ortam Kalkanı + Sinema Eczanesi açmak",
      "Modu düşük olan arkadaşına ilaç gibi gelecek sinema reçetesini 10 saniyede çıkarmak",
    ],
    hashtags: ["#DiFi", "#SinemaEczanesi", "#FilmÖnerisi", "#Neİzlesek", "#YemeklikFilm"],
  },
};

export function pickFeatureTopic(feature: FeatureSpec): string {
  const list = feature.defaultTopicsTr;
  const idx = Math.floor(Math.random() * list.length);
  return list[idx] || list[0];
}

const ROTATION_ORDER: DiFiFeatureId[] = ["duo", "finder", "roast", "pharmacy"];
const STUDIO_DATA_DIR = path.join(ROOT_DIR, "studio", "data");
const ROTATION_STATE_FILE = path.join(STUDIO_DATA_DIR, "feature-rotation.json");

export function pickNextFeature(explicitFeature?: string): FeatureSpec {
  const normalized = explicitFeature?.trim().toLowerCase() as DiFiFeatureId | undefined;
  if (normalized && normalized in DIFI_FEATURES) {
    return DIFI_FEATURES[normalized];
  }

  ensureDir(STUDIO_DATA_DIR);
  let lastIndex = -1;

  if (fs.existsSync(ROTATION_STATE_FILE)) {
    try {
      const parsed = JSON.parse(
        fs.readFileSync(ROTATION_STATE_FILE, "utf-8").replace(/^\uFEFF/, "")
      ) as { lastFeature?: DiFiFeatureId };
      if (parsed.lastFeature) {
        lastIndex = ROTATION_ORDER.indexOf(parsed.lastFeature);
      }
    } catch {
      lastIndex = -1;
    }
  }

  // Fallback: inspect only real cartoon features in state.json (skip "list" so it never resets to duo!)
  if (lastIndex === -1) {
    const stateFile = path.join(STUDIO_DATA_DIR, "state.json");
    if (fs.existsSync(stateFile)) {
      try {
        const st = JSON.parse(fs.readFileSync(stateFile, "utf-8").replace(/^\uFEFF/, "")) as {
          pendingVideo?: { featureId?: string };
          videoArchive?: Array<{ featureId?: string }>;
        };
        const all = [st.pendingVideo, ...(st.videoArchive ?? [])].filter(Boolean);
        for (const item of all) {
          const idx = ROTATION_ORDER.indexOf(item?.featureId as DiFiFeatureId);
          if (idx !== -1) {
            lastIndex = idx;
            break;
          }
        }
      } catch {
        // ignore
      }
    }
  }

  const nextId = ROTATION_ORDER[(lastIndex + 1) % ROTATION_ORDER.length];
  fs.writeFileSync(
    ROTATION_STATE_FILE,
    JSON.stringify({ lastFeature: nextId, updatedAt: new Date().toISOString() }, null, 2),
    "utf-8"
  );

  return DIFI_FEATURES[nextId];
}

export function resolveFeatureRecordingPath(feature: FeatureSpec): string | null {
  const preferred = path.join(APP_RECORDINGS_DIR, feature.recordingRelativePath);
  if (fs.existsSync(preferred)) return preferred;

  const fallback = path.join(APP_RECORDINGS_DIR, "iki-kisilik-mod-demo.mp4");
  if (fs.existsSync(fallback)) return fallback;

  return null;
}

/**
 * Parses a Turkish display label like "02.01.2027 21:00 (TR)" into epoch ms (UTC).
 */
function parseTrLabelToUtcMs(label?: string): number | null {
  if (!label) return null;
  const m = label.match(/(\d{2})\.(\d{2})\.(\d{4})\s+(\d{2}):(\d{2})/);
  if (!m) return null;
  const dd = Number(m[1]);
  const mm = Number(m[2]) - 1;
  const yyyy = Number(m[3]);
  const hh = Number(m[4]);
  const min = Number(m[5]);
  // Turkey is UTC+3
  return Date.UTC(yyyy, mm, dd, hh - 3, min, 0, 0);
}

/**
 * Collects already-occupied scheduled UTC timestamps from studio state AND live Buffer queue (if key present).
 */
async function collectOccupiedUtcTimestamps(): Promise<number[]> {
  const occupied: number[] = [];

  // 1. Read state.json publishedHistory & videoArchive
  const stateFile = path.join(STUDIO_DATA_DIR, "state.json");
  if (fs.existsSync(stateFile)) {
    try {
      const st = JSON.parse(fs.readFileSync(stateFile, "utf-8").replace(/^\uFEFF/, "")) as {
        publishedHistory?: Array<{ scheduledForTr?: string }>;
        videoArchive?: Array<{ status?: string; recommendedScheduleUtc?: string }>;
      };
      for (const h of st.publishedHistory ?? []) {
        const ms = parseTrLabelToUtcMs(h.scheduledForTr);
        if (ms) occupied.push(ms);
      }
      for (const v of st.videoArchive ?? []) {
        if (v.status === "published" && v.recommendedScheduleUtc) {
          const ms = Date.parse(v.recommendedScheduleUtc);
          if (Number.isFinite(ms)) occupied.push(ms);
        }
      }
    } catch {
      // ignore
    }
  }

  // 2. Check live Buffer scheduled queue (if BUFFER_API_KEY is available)
  const bufferKey = getOptionalEnv("BUFFER_API_KEY");
  if (bufferKey) {
    try {
      let orgId = getOptionalEnv("BUFFER_ORG_ID");
      if (!orgId) {
        const orgRes = await fetch("https://api.buffer.com/graphql", {
          method: "POST",
          signal: AbortSignal.timeout(6000),
          headers: {
            Authorization: `Bearer ${bufferKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ query: "{ account { organizations { id } } }" }),
        });
        const orgJson = (await orgRes.json()) as {
          data?: { account?: { organizations?: Array<{ id: string }> } };
        };
        orgId = orgJson.data?.account?.organizations?.[0]?.id;
      }

      if (orgId) {
        const q = `query($orgId: OrganizationId!) { posts(first: 30, input: { organizationId: $orgId }) { edges { node { status dueAt } } } }`;
        const pRes = await fetch("https://api.buffer.com/graphql", {
          method: "POST",
          signal: AbortSignal.timeout(6000),
          headers: {
            Authorization: `Bearer ${bufferKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ query: q, variables: { orgId } }),
        });
        const pJson = (await pRes.json()) as {
          data?: { posts?: { edges?: Array<{ node?: { status?: string; dueAt?: string } }> } };
        };
        for (const edge of pJson.data?.posts?.edges ?? []) {
          if (edge.node?.status === "scheduled" && edge.node.dueAt) {
            const ms = Date.parse(edge.node.dueAt);
            if (Number.isFinite(ms)) occupied.push(ms);
          }
        }
      }
    } catch {
      // non-fatal, local state.json timestamps still protect against conflicts
    }
  }

  return occupied;
}

/**
 * Conflict-aware Turkey (UTC+3) prime-time scheduler.
 * - Checks existing Buffer queue & publishedHistory so two videos NEVER collide on the same slot!
 * - mode="list": prefers afternoon discovery slot (15:30 TR)
 * - mode="cartoon": prefers evening watch-decision prime-time (Mon-Thu 20:30, Fri-Sat 21:00, Sun 19:30 TR)
 */
export async function computeSmartScheduleSlot(
  mode: "cartoon" | "list" = "cartoon",
  now = new Date()
): Promise<{
  isoUtc: string;
  labelTr: string;
  reasonTr: string;
}> {
  const occupied = await collectOccupiedUtcTimestamps();
  const trOffsetMs = 3 * 60 * 60 * 1000;
  const trNow = new Date(now.getTime() + trOffsetMs);
  const CONFLICT_WINDOW_MS = 3 * 60 * 60 * 1000; // avoid scheduling within 3h of another scheduled video

  for (let dayOffset = 0; dayOffset < 14; dayOffset++) {
    const candidateTr = new Date(trNow.getTime() + dayOffset * 24 * 60 * 60 * 1000);
    const dow = candidateTr.getUTCDay(); // 0=Sun, 5=Fri, 6=Sat

    let hour: number;
    let minute: number;
    let reasonTr: string;

    if (mode === "list") {
      hour = 15;
      minute = 30;
      reasonTr = "Öğleden sonra keşif & kaydetme zirvesi (TR · çakışmasız boş slot)";
    } else if (dow === 5 || dow === 6) {
      hour = 21;
      minute = 0;
      reasonTr = "Hafta sonu film gecesi zirve saati (TR · çakışmasız boş slot)";
    } else if (dow === 0) {
      hour = 19;
      minute = 30;
      reasonTr = "Pazar akşamı izleme karar saati (TR · çakışmasız boş slot)";
    } else {
      hour = 20;
      minute = 30;
      reasonTr = "Hafta içi akşam film seçme zirvesi (TR · çakışmasız boş slot)";
    }

    candidateTr.setUTCHours(hour, minute, 0, 0);
    const candidateUtcMs = candidateTr.getTime() - trOffsetMs;

    // Must be at least 30 min in the future
    if (candidateUtcMs - now.getTime() < 30 * 60 * 1000) continue;

    // Must not collide within ±3h of an already scheduled video
    const hasConflict = occupied.some((occMs) => Math.abs(occMs - candidateUtcMs) < CONFLICT_WINDOW_MS);
    if (hasConflict) continue;

    const dd = String(candidateTr.getUTCDate()).padStart(2, "0");
    const mm = String(candidateTr.getUTCMonth() + 1).padStart(2, "0");
    const yyyy = candidateTr.getUTCFullYear();
    const hh = String(hour).padStart(2, "0");
    const min = String(minute).padStart(2, "0");

    return {
      isoUtc: new Date(candidateUtcMs).toISOString(),
      labelTr: `${dd}.${mm}.${yyyy} ${hh}:${min} (TR)`,
      reasonTr,
    };
  }

  return computeTurkeyPrimeTimeSlot(now);
}

/**
 * Synchronous fallback helper (kept for backwards compatibility).
 */
export function computeTurkeyPrimeTimeSlot(now = new Date()): {
  isoUtc: string;
  labelTr: string;
  reasonTr: string;
} {
  const trOffsetMs = 3 * 60 * 60 * 1000;
  const trNow = new Date(now.getTime() + trOffsetMs);
  const dow = trNow.getUTCDay();
  const slot =
    dow === 5 || dow === 6
      ? { hour: 21, minute: 0, reasonTr: "Hafta sonu film gecesi zirve saati (TR)" }
      : dow === 0
      ? { hour: 19, minute: 30, reasonTr: "Pazar akşamı izleme karar saati (TR)" }
      : { hour: 20, minute: 30, reasonTr: "Hafta içi akşam film seçme zirvesi (TR)" };

  let targetTr = new Date(trNow.getTime());
  targetTr.setUTCHours(slot.hour, slot.minute, 0, 0);
  if (targetTr.getTime() - trNow.getTime() < 30 * 60 * 1000) {
    targetTr = new Date(trNow.getTime() + 24 * 60 * 60 * 1000);
    targetTr.setUTCHours(slot.hour, slot.minute, 0, 0);
  }

  const utcDate = new Date(targetTr.getTime() - trOffsetMs);
  const dd = String(targetTr.getUTCDate()).padStart(2, "0");
  const mm = String(targetTr.getUTCMonth() + 1).padStart(2, "0");
  const yyyy = targetTr.getUTCFullYear();
  const hh = String(slot.hour).padStart(2, "0");
  const min = String(slot.minute).padStart(2, "0");

  return {
    isoUtc: utcDate.toISOString(),
    labelTr: `${dd}.${mm}.${yyyy} ${hh}:${min} (TR)`,
    reasonTr: slot.reasonTr,
  };
}
