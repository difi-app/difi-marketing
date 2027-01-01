import fs from "node:fs";
import path from "node:path";
import { ensureDir, ROOT_DIR } from "./env.js";

export type RetentionHookId =
  | "open_loop_curiosity"
  | "social_bet"
  | "contrarian_callout"
  | "mid_argument_drop"
  | "number_shock_tease"
  | "forbidden_peek";

export interface RetentionHookMechanic {
  id: RetentionHookId;
  nameTr: string;
  openingRuleTr: string;
  retentionBridgeTr: string;
  closingLoopTr: string;
}

export const RETENTION_HOOK_MECHANICS: RetentionHookMechanic[] = [
  {
    id: "open_loop_curiosity",
    nameTr: "Merak Döngüsü (Open Loop)",
    openingRuleTr:
      'İlk replikte izleyiciye cevabı hemen verilmeyen yarım bir merak bombası bırak (en fazla 8 kelime — örn. "Uygulama az önce sana fena bir şey yazdı." veya "Bu sahneyi 2 yıldır arıyordum, 3 saniyede buldu.").',
    retentionBridgeTr:
      "2. replikte asla sonucu/film adını/roast cümlesini önceden söyleme! Sadece gerilimi ve merakı büyüt ki izleyici 4. replikteki tam ekran sonucu görmek için sonuna kadar beklesin.",
    closingLoopTr:
      '5. replikte (outro) izleyiciyi yoruma veya kaydetmeye iten doğal bir soru/meydan okuma bırak (örn. "Seninkinde ne çıkardı, denemeye cesaretin var mı?").',
  },
  {
    id: "social_bet",
    nameTr: "İddialaşma / Meydan Okuma",
    openingRuleTr:
      'İlk replik direkt iddialı bir meydan okumayla başlasın (en fazla 8 kelime — örn. "İddiasına girerim bunu 10 saniyede çözemez!" veya "Tek sahnesini yazsam bile asla bilemez.").',
    retentionBridgeTr:
      "2. replikte diğer karakter iddiayı kabul edip telefonu açsın. İzleyici kimin kazanacağını görmek için 4. replikteki tam ekran sonuca kadar kilitlenir.",
    closingLoopTr:
      "5. replikte iddiayı kaybeden karakter komik şekilde itiraf etsin ve Di-Fi'ı işaret etsin.",
  },
  {
    id: "contrarian_callout",
    nameTr: "Ters Köşe Tespit (Scroll-Stopper)",
    openingRuleTr:
      'İlk replikte izleyicinin alışkanlığına ters köşe vuran keskin bir cümleyle gir (en fazla 8 kelime — örn. "Hâlâ yorumlarda bu filmin adı ne diye mi soruyorsun?" veya "Aynı 3 diziyi açmayı bırakmanın vakti geldi.").',
    retentionBridgeTr:
      "2. replikte diğer karakter şaşkın/savunmacı tepki verip 'Peki sen ne yapıyorsun?' diye topu atsın; çözüm sadece 3. ve 4. replikteki gerçek ekranda açılsın.",
    closingLoopTr:
      "5. replikte tek cümlelik net bir eylem/kaydetme çağrısı yap.",
  },
  {
    id: "mid_argument_drop",
    nameTr: "Tartışmanın Tam Ortasından Giriş",
    openingRuleTr:
      'Sıfır selamlaşma, sıfır giriş! Kamera sanki iki arkadaşın hararetli ama komik bir tartışmasının tam 3. saniyesinde açılmış gibi başla (en fazla 8 kelime — örn. "Yeter, 40 dakikadır sadece fragman izliyoruz!" veya "Anne-babanın yanında garip sahne çıkarsa karışmam!").',
    retentionBridgeTr:
      "2. replik hızlı bir karşı atışla telefonu devreye soksun; tempo ilk 4 saniyede hiç düşmesin.",
    closingLoopTr:
      "5. replikte tartışma komik bir barışmayla bitsin ve izleyiciye 'Kiminle yaşıyorsan ona gönder' hissi versin.",
  },
  {
    id: "number_shock_tease",
    nameTr: "Sayı & Skor Kancası",
    openingRuleTr:
      'İlk replikte dikkat çeken somut bir sayı veya süre ile gir (en fazla 8 kelime — örn. "Zıt zevklerimizle bu kadar yüksek uyum imkansız!" veya "10 saniyede 3 film reçetesi çıkarıyor, izle.").',
    retentionBridgeTr:
      "2. replikte diğer karakter inanmadığını söyleyip 'Göster bakayım ne çıkmış?' desin — izleyici ekrandaki gerçek skoru ve filmleri görmek için sonuna kadar kalsın.",
    closingLoopTr:
      "5. replikte skora/sonuca komik bir tepki verip Di-Fi'a yönlendir.",
  },
  {
    id: "forbidden_peek",
    nameTr: "Gizli İfşa / 'Sakın Bakma' Kancası",
    openingRuleTr:
      'İlk replikte bir karakter ekrandaki sonucu saklamaya çalışsın veya yasak merakı tetiklesin (en fazla 8 kelime — örn. "Dur, telefonumun ekranına sakın bakma!" veya "Az önce çıkan kartı kimseye gösteremem!").',
    retentionBridgeTr:
      "2. replikte diğer karakter telefonu kapıp 'Artık çok geç, açtım bile!' desin — insan psikolojisi gereği izleyici ne gizlendiğini görmek için tam ekranı bekler.",
    closingLoopTr:
      "5. replikte ifşa olan karakter 'Sıra sende, hemen Di-Fi indirip seninkine bakıyoruz!' diye eğlenceli kapanış yapsın.",
  },
];

export interface CreativeMemoryState {
  recentOpeningLines: string[];
  recentHookArchetypes: RetentionHookId[];
  recentListMovies: string[];
  recentListThemes: string[];
  recentListOpeningLines: string[];
  updatedAt: string;
}

const STUDIO_DATA_DIR = path.join(ROOT_DIR, "studio", "data");
const CREATIVE_MEMORY_PATH = path.join(STUDIO_DATA_DIR, "creative-memory.json");

export function readCreativeMemory(): CreativeMemoryState {
  ensureDir(STUDIO_DATA_DIR);
  if (!fs.existsSync(CREATIVE_MEMORY_PATH)) {
    return {
      recentOpeningLines: [],
      recentHookArchetypes: [],
      recentListMovies: [],
      recentListThemes: [],
      recentListOpeningLines: [],
      updatedAt: new Date().toISOString(),
    };
  }
  try {
    const parsed = JSON.parse(
      fs.readFileSync(CREATIVE_MEMORY_PATH, "utf-8").replace(/^\uFEFF/, "")
    ) as Partial<CreativeMemoryState>;
    return {
      recentOpeningLines: Array.isArray(parsed.recentOpeningLines)
        ? parsed.recentOpeningLines
        : [],
      recentHookArchetypes: Array.isArray(parsed.recentHookArchetypes)
        ? parsed.recentHookArchetypes
        : [],
      recentListMovies: Array.isArray(parsed.recentListMovies)
        ? parsed.recentListMovies
        : [],
      recentListThemes: Array.isArray(parsed.recentListThemes)
        ? parsed.recentListThemes
        : [],
      recentListOpeningLines: Array.isArray(parsed.recentListOpeningLines)
        ? parsed.recentListOpeningLines
        : [],
      updatedAt: parsed.updatedAt || new Date().toISOString(),
    };
  } catch {
    return {
      recentOpeningLines: [],
      recentHookArchetypes: [],
      recentListMovies: [],
      recentListThemes: [],
      recentListOpeningLines: [],
      updatedAt: new Date().toISOString(),
    };
  }
}

export function writeCreativeMemory(mem: CreativeMemoryState): void {
  ensureDir(STUDIO_DATA_DIR);
  mem.updatedAt = new Date().toISOString();
  fs.writeFileSync(CREATIVE_MEMORY_PATH, JSON.stringify(mem, null, 2), "utf-8");
}

/**
 * Picks the next retention hook mechanic without repeating the last 4 used archetypes.
 */
export function pickNextRetentionHook(): RetentionHookMechanic {
  const mem = readCreativeMemory();
  const recentSet = new Set(mem.recentHookArchetypes.slice(0, 4));
  const fresh = RETENTION_HOOK_MECHANICS.filter((m) => !recentSet.has(m.id));
  const pool = fresh.length > 0 ? fresh : RETENTION_HOOK_MECHANICS;
  return pool[Math.floor(Math.random() * pool.length)];
}

export function recordCartoonCreativeMemory(
  openingLine: string,
  hookArchetypeId: RetentionHookId
): void {
  const mem = readCreativeMemory();
  const cleanLine = openingLine.trim();
  if (cleanLine) {
    mem.recentOpeningLines = [
      cleanLine,
      ...mem.recentOpeningLines.filter((x) => x.toLowerCase() !== cleanLine.toLowerCase()),
    ].slice(0, 18);
  }
  mem.recentHookArchetypes = [
    hookArchetypeId,
    ...mem.recentHookArchetypes.filter((x) => x !== hookArchetypeId),
  ].slice(0, 10);
  writeCreativeMemory(mem);
}

export function pickNextListThemeId(allThemeIds: string[]): string {
  const mem = readCreativeMemory();
  const recentSet = new Set(mem.recentListThemes.slice(0, Math.max(1, allThemeIds.length - 1)));
  const fresh = allThemeIds.filter((id) => !recentSet.has(id));
  const pool = fresh.length > 0 ? fresh : allThemeIds;
  return pool[0];
}

export function recordListCreativeMemory(
  themeId: string,
  openingVoiceText: string,
  movieTitles: string[]
): void {
  const mem = readCreativeMemory();
  mem.recentListThemes = [
    themeId,
    ...mem.recentListThemes.filter((t) => t !== themeId),
  ].slice(0, 10);

  const cleanOpen = openingVoiceText.trim();
  if (cleanOpen) {
    mem.recentListOpeningLines = [
      cleanOpen,
      ...mem.recentListOpeningLines.filter((x) => x.toLowerCase() !== cleanOpen.toLowerCase()),
    ].slice(0, 15);
  }

  const normalizedMovies = movieTitles.map((m) => m.trim()).filter(Boolean);
  const existingLower = new Set(normalizedMovies.map((m) => m.toLowerCase()));
  mem.recentListMovies = [
    ...normalizedMovies,
    ...mem.recentListMovies.filter((m) => !existingLower.has(m.toLowerCase())),
  ].slice(0, 35);

  writeCreativeMemory(mem);
}
