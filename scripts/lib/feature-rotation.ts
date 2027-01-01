import fs from "node:fs";
import path from "node:path";
import { APP_RECORDINGS_DIR, ensureDir, ROOT_DIR } from "./env.js";

export type DiFiFeatureId = "duo" | "finder" | "roast" | "pharmacy";

export interface FeatureSpec {
  id: DiFiFeatureId;
  nameTr: string;
  recordingRelativePath: string;
  screenContextPromptTr: string;
  defaultTopicTr: string;
  hashtags: string[];
}

export const DIFI_FEATURES: Record<DiFiFeatureId, FeatureSpec> = {
  duo: {
    id: "duo",
    nameTr: "İki Kişilik Mod",
    recordingRelativePath: path.join("screens", "02-iki-kisilik-mod.mp4"),
    screenContextPromptTr:
      'Ekrandaki gerçek Di-Fi kaydında "İki Kişilik Mod" (Aynı Telefondan sekmesi) açılır, FİLM seçilir, sevilen filmler yazılır ve sonuçta %94 Zevk Uyumu ile Yıldızlararası, Dune: Çöl Gezegeni Bölüm İki ve Başlangıç FİLMLERİ önerilir. Diyalogda ASLA "dizi önerdi" veya "sağa/sola kaydır" deme; tutarlı olarak "film" ve "Zevk Uyumu %94" vurgula.',
    defaultTopicTr:
      "Akşam ne izleyeceğine karar veremeyen ikilinin Di-Fi İki Kişilik Mod ile %94 zevk uyumu yakalayıp ortak film bulması",
    hashtags: ["#DiFi", "#FilmÖnerisi", "#Neİzlesek", "#İkiKişilikMod", "#Sinema"],
  },
  finder: {
    id: "finder",
    nameTr: "Akıllı Bulucu (Neydi O Film? / Kareden Bul)",
    recordingRelativePath: path.join("screens", "05-akilli-bulucu.mp4"),
    screenContextPromptTr:
      'Ekrandaki gerçek Di-Fi kaydında "Akıllı Bulucu" açılır, "Neydi O Film?" sekmesinde hatırlanan sahne ("Rüya içinde rüyaya giriyorlar, finalde dönen topaç sahnesi var") yazılır ve saniyeler içinde Başlangıç (Inception) ve Zindan Adası filmleri bulunur. Diyalogda adını unuttukları filmi sahnesini yazarak anında bulmalarına (ve isterlerse Kareden Bul ile ekran görüntüsünden de bulabileceklerine) odaklan.',
    defaultTopicTr:
      "Reels'te gördüğü ya da aklında sadece tek bir sahnesi kalan filmin adını bir türlü hatırlayamayan arkadaşların Di-Fi Akıllı Bulucu ile saniyeler içinde bulması",
    hashtags: ["#DiFi", "#NeydiOFilm", "#KaredenBul", "#FilmÖnerisi", "#Sinema"],
  },
  roast: {
    id: "roast",
    nameTr: "İzleme Kimliğim & Beni Yargıla",
    recordingRelativePath: path.join("screens", "08-izleme-kimligi-ve-beni-yargila.mp4"),
    screenContextPromptTr:
      'Ekrandaki gerçek Di-Fi kaydında önce "İzleme Kimliğim" kartı ("Gece Yarısı Kurgu Avcısı" — Bilimkurgu/Gerilim baskın tür), ardından "Beni Yargıla" (Zevk Eleştirisi) sekmesi ("Her Filmde Zaman Yolculuğu Olmasa Uyuyamayanlar Derneği Başkanı" ve eğlenceli tespitler) açılır. Diyalogda karakterlerden birinin izleme listesini uygulamaya yargılatıp komik şekilde rezil olması / eğlenmesi üzerine git.',
    defaultTopicTr:
      "Kendi film zevkine çok güvenen arkadaşın Di-Fi Beni Yargıla ve İzleme Kimliğim kartında esprili şekilde yargılanması",
    hashtags: ["#DiFi", "#BeniYargıla", "#SinemaKimliği", "#FilmZevki", "#Sinema"],
  },
  pharmacy: {
    id: "pharmacy",
    nameTr: "Sinema Eczanesi & Ortam Kalkanı",
    recordingRelativePath: path.join("screens", "03-durumuma-gore-sinema-eczanesi.mp4"),
    screenContextPromptTr:
      'Ekrandaki gerçek Di-Fi kaydında "Durumuma Göre" ekranında FİLM seçilir, "Sinema Eczanesi Modu" ve "Yemeklik" Ortam Kalkanı açılır, günün yorgunluğu yazılır ve sonuçta Büyük Budapeşte Oteli, Geliş ve Yıldızlararası filmlerinden oluşan kişisel Sinema Reçetesi çıkar. Diyalogda yorgun bir günün ardından kafayı dağıtacak film ararken Sinema Eczanesi + Ortam Kalkanı kullanmalarına odaklan.',
    defaultTopicTr:
      "Çok yorucu bir günün ardından kafayı yormayacak yemeklik film ararken Di-Fi Sinema Eczanesi Modundan kişisel sinema reçetesi almak",
    hashtags: ["#DiFi", "#SinemaEczanesi", "#FilmÖnerisi", "#Neİzlesek", "#YemeklikFilm"],
  },
};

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
  } else {
    // Seed from existing studio/data/state.json if available
    const stateFile = path.join(STUDIO_DATA_DIR, "state.json");
    if (fs.existsSync(stateFile)) {
      try {
        const st = JSON.parse(fs.readFileSync(stateFile, "utf-8").replace(/^\uFEFF/, "")) as {
          pendingVideo?: { featureId?: string };
          videoArchive?: Array<{ featureId?: string }>;
        };
        const lastFeat = (st.pendingVideo?.featureId || st.videoArchive?.[0]?.featureId) as
          | DiFiFeatureId
          | undefined;
        if (lastFeat) lastIndex = ROTATION_ORDER.indexOf(lastFeat);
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
 * Computes the next optimal Turkey (UTC+3) prime-time posting timestamp (ISO UTC).
 * - Mon–Thu: 20:30 TR (17:30 UTC) — after-work dinner & "what to watch?" peak
 * - Fri–Sat: 21:00 TR (18:00 UTC) — weekend movie-night peak
 * - Sun:     19:30 TR (16:30 UTC) — Sunday evening watch peak
 */
export function computeTurkeyPrimeTimeSlot(now = new Date()): {
  isoUtc: string;
  labelTr: string;
  reasonTr: string;
} {
  // Shift to Turkey local time (UTC+3, no DST)
  const trOffsetMs = 3 * 60 * 60 * 1000;
  const trNow = new Date(now.getTime() + trOffsetMs);

  const pickSlotForTrDay = (trDate: Date): { hour: number; minute: number; reasonTr: string } => {
    const dow = trDate.getUTCDay(); // 0=Sun, 5=Fri, 6=Sat
    if (dow === 5 || dow === 6) {
      return { hour: 21, minute: 0, reasonTr: "Hafta sonu film gecesi zirve saati (TR)" };
    }
    if (dow === 0) {
      return { hour: 19, minute: 30, reasonTr: "Pazar akşamı izleme karar saati (TR)" };
    }
    return { hour: 20, minute: 30, reasonTr: "Hafta içi iş/okul sonrası yemek & film seçme zirvesi (TR)" };
  };

  let targetTr = new Date(trNow.getTime());
  let slot = pickSlotForTrDay(targetTr);
  targetTr.setUTCHours(slot.hour, slot.minute, 0, 0);

  // If less than 30 minutes remain before today's prime-time slot, push to tomorrow's prime-time
  if (targetTr.getTime() - trNow.getTime() < 30 * 60 * 1000) {
    targetTr = new Date(trNow.getTime() + 24 * 60 * 60 * 1000);
    slot = pickSlotForTrDay(targetTr);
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
