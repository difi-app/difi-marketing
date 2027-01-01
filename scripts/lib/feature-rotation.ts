import fs from "node:fs";
import path from "node:path";
import { APP_RECORDINGS_DIR, ensureDir, getOptionalEnv, ROOT_DIR } from "./env.js";

export type DiFiFeatureId = "duo" | "finder" | "roast" | "pharmacy";

export interface FeatureSpec {
  id: DiFiFeatureId;
  nameTr: string;
  recordingRelativePath: string;
  splitScreenExactTr: string;
  fullscreenExactTr: string;
  screenContextPromptTr: string;
  defaultTopicsTr: string[];
  hashtags: string[];
}

export const DIFI_FEATURES: Record<DiFiFeatureId, FeatureSpec> = {
  duo: {
    id: "duo",
    nameTr: "İki Kişilik Mod",
    recordingRelativePath: path.join("screens", "02-iki-kisilik-mod.mp4"),
    splitScreenExactTr:
      '0-5 sn (Bölünmüş Ekran): "İki Kişilik Mod" ekranında "Aynı Telefondan" ve "Film" seçiliyor; nota "Bilimkurgu, aksiyonu bol olsun" yazılıp sevilen filmler giriliyor, ekranda "İki farklı izleme listesi karşılaştırılıyor..." yazıyor.',
    fullscreenExactTr:
      '5-11 sn (Tam Ekran): Sonuç ekranında büyük puntolarla "ZEVK UYUMU %94" ve "İkiniz de temposu yüksek, akıl oyunlu bilimkurgu ve aksiyon filmlerinde buluşuyorsunuz." çıkıyor. Altında 3 FİLM listeleniyor: "Yıldızlararası" (8.5), "Dune: Çöl Gezegeni Bölüm İki" (8.3) ve "Başlangıç" (8.4).',
    screenContextPromptTr:
      'Ekrandaki gerçek kayıtta SADECE FİLM seçilir, Zevk Uyumu "%94" çıkar ve çıkan filmler birebir "Yıldızlararası", "Dune: Çöl Gezegeni Bölüm İki" ve "Başlangıç"tır. ASLA başka film adı, farklı yüzde veya "dizi önerdi / sağa-sola kaydır" uydurma!',
    defaultTopicsTr: [
      "Biri bilimkurgu diğeri aksiyon-gerilim isteyen ikilinin Di-Fi İki Kişilik Mod ile %94 zevk uyumu yakalaması",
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
    splitScreenExactTr:
      '0-5 sn (Bölünmüş Ekran): "Akıllı Bulucu" açılıyor, "Neydi O Film?" sekmesinde arama kutusuna birebir "Rüya içinde rüyaya giriyorlar, finalde dönen topaç sahnesi var" yazılıyor ve "Anlattığın sahne ayrıntıları ayrıştırılıyor..." görünüyor.',
    fullscreenExactTr:
      '5-10 sn (Tam Ekran): "Yüksek Eşleşme Güveni" kutusu çıkıyor ve altında 2 FİLM listeleniyor: 1) "Başlangıç" (Inception, 2010 · 8.4), 2) "Zindan Adası" (2010 · 8.2).',
    screenContextPromptTr:
      'Ekrandaki gerçek kayıtta yazılan sahne birebir "Rüya içinde rüyaya giriyorlar, finalde dönen topaç sahnesi var"dır ve çıkan filmler birebir "Başlangıç" (Inception) ile "Zindan Adası"dır. Diyalogda mutlaka bu dönen topaç / rüya içinde rüya sahnesinden ve Başlangıç / Zindan Adası sonuçlarından bahset; asla başka film/sahne uydurma!',
    defaultTopicsTr: [
      "Aklında sadece rüya içinde rüya ve dönen topaç sahnesi kalan filmin adını hatırlayamayan arkadaşın Di-Fi Akıllı Bulucu ile 3 saniyede Başlangıç'ı bulması",
      "Yorumlarda saatlerce 'bu filmin adı ne?' diye sormak yerine sahneyi yazıp saniyede Başlangıç'ı bulmak",
      "Gece yarısı adını unuttuğu o topaçlı filmi arkadaşına anlatamayıp Di-Fi Neydi O Film ile anında çözmek",
    ],
    hashtags: ["#DiFi", "#NeydiOFilm", "#KaredenBul", "#FilmÖnerisi", "#Sinema"],
  },
  roast: {
    id: "roast",
    nameTr: "İzleme Kimliğim & Beni Yargıla",
    recordingRelativePath: path.join("screens", "08-izleme-kimligi-ve-beni-yargila.mp4"),
    splitScreenExactTr:
      '0-3.5 sn (Bölünmüş Ekran): "İzleme Kimliğim" kartı görünüyor. Kartta birebir şu başlık yazıyor: "Gece Yarısı Kurgu Avcısı". Altındaki maddeler: "Ters Köşe Tutkunu", "Atmosferik Bilimkurgu", "Nolan & Villeneuve Hayranı" ve Baskın Tür: "Bilimkurgu".',
    fullscreenExactTr:
      '3.5-12 sn (Tam Ekran): "Beni Yargıla" (Zevk Eleştirisi) ekranı görünüyor. Kart başlığı birebir: "Her Filmde Zaman Yolculuğu Olmasa Uyuyamayanlar Derneği Başkanı". Altındaki 3 eleştiri maddesi birebir: 1) "Listede Christopher Nolan neredeyse kira ödüyor", 2) "Hafif komedi açıp 12. dakikada gerilime kaçıyorsun", 3) "Finali açıklamalı YouTube videosu izlemeden rahat edemiyorsun".',
    screenContextPromptTr:
      'ÇOK KRİTİK — ASLA SAHTE ALINTI UYDURMA! Split sahnede (3. replik) SADECE ekranda gerçekten yazan "Gece Yarısı Kurgu Avcısı" veya "Nolan & Villeneuve Hayranı" ifadesini oku. Fullscreen sahnede (4. replik) SADECE ekranda gerçekten yazan "Listede Christopher Nolan neredeyse kira ödüyor", "Hafif komedi açıp 12. dakikada gerilime kaçıyorsun", "Finali açıklamalı YouTube videosu izlemeden rahat edemiyorsun" veya "Her Filmde Zaman Yolculuğu Olmasa Uyuyamayanlar Derneği Başkanı" cümlelerinden birini birebir tırnak içinde veya doğal şekilde oku!',
    defaultTopicsTr: [
      "Kendini büyük sinema gurmesi sanan arkadaşa Di-Fi Beni Yargıla'nın 'Listede Christopher Nolan neredeyse kira ödüyor' diye laf sokması",
      "İzleme Kimliği kartında 'Gece Yarısı Kurgu Avcısı' çıkıp Beni Yargıla'da fena rezil olmak",
      "Hafif komedi açıp 12. dakikada gerilime kaçan arkadaşın Di-Fi'da tüm foyasının ortaya çıkması",
    ],
    hashtags: ["#DiFi", "#BeniYargıla", "#SinemaKimliği", "#FilmZevki", "#Sinema"],
  },
  pharmacy: {
    id: "pharmacy",
    nameTr: "Sinema Eczanesi & Ortam Kalkanı",
    recordingRelativePath: path.join("screens", "03-durumuma-gore-sinema-eczanesi.mp4"),
    splitScreenExactTr:
      '0-6 sn (Bölünmüş Ekran): "Durumuma Göre" ekranında "Film", "Sinema Eczanesi Modu" ve Ortam Kalkanı olarak "Yemeklik" seçiliyor. Kutuya birebir "Bugün iş yerinde çok yoruldum, kafamı dağıtacak zeki bir film lazım" yazılıyor ve "Ruh haliniz analiz ediliyor..." görünüyor.',
    fullscreenExactTr:
      '6-12 sn (Tam Ekran): "BUGÜNÜN SİNEMA REÇETESİ" başlığı çıkıyor. Altında 3 FİLM reçete ediliyor: 1) "Yıldızlararası" (8.5), 2) "Büyük Budapeşte Oteli" (8.1), 3) "Geliş" (7.6).',
    screenContextPromptTr:
      'Ekrandaki gerçek kayıtta "Sinema Eczanesi Modu" + "Yemeklik" Ortam Kalkanı seçiliyor, iş/gün yorgunluğu yazılıyor ve çıkan reçete filmleri birebir "Yıldızlararası", "Büyük Budapeşte Oteli" ve "Geliş"tir. Diyalogda SADECE bu gerçek reçete filmlerinden ve Sinema Eczanesi + Yemeklik Ortam Kalkanı seçiminden bahset; asla başka film adı uydurma!',
    defaultTopicsTr: [
      "İş yerinde çok yorulup kafasını dağıtacak zeki bir film arayan arkadaşın Sinema Eczanesi + Yemeklik kalkanıyla Büyük Budapeşte Oteli reçetesi alması",
      "Yorgun akşamda hem yemeklik hem zeki film ararken Di-Fi Sinema Eczanesi'nin Yıldızlararası ve Büyük Budapeşte Oteli çıkarması",
      "Modu düşük arkadaşa Di-Fi Sinema Eczanesi'nden 10 saniyede Bugünün Sinema Reçetesi yazmak",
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
