import fs from "node:fs";
import path from "node:path";
import { CACHE_DIR, ensureDir, getOptionalEnv, warnOptionalSkipped } from "./env.js";

export interface TmdbTrendingItem {
  id: number;
  title: string;
  mediaType: "movie" | "tv";
  overview: string;
  popularity: number;
}

export interface TmdbCachePayload {
  fetchedAt: string;
  source: "tmdb" | "fallback";
  items: TmdbTrendingItem[];
}

const CACHE_FILE = path.join(CACHE_DIR, "tmdb-trending.json");
const TTL_MS = 24 * 60 * 60 * 1000; // 24 saat

const FALLBACK_ITEMS: TmdbTrendingItem[] = [
  {
    id: 0,
    title: "Cuma Akşamı Ne İzlesek Krizi",
    mediaType: "movie",
    overview: "Yemek soğurken 40 dakika boyunca film seçemeyen çiftin Di-Fi İki Kişilik Mod ile kurtuluşu.",
    popularity: 100,
  },
];

export async function getTrendingWith24hCache(): Promise<TmdbCachePayload> {
  ensureDir(CACHE_DIR);

  // 1. Check 24-hour local cache first
  if (fs.existsSync(CACHE_FILE)) {
    try {
      const cached = JSON.parse(fs.readFileSync(CACHE_FILE, "utf-8")) as TmdbCachePayload;
      const ageMs = Date.now() - new Date(cached.fetchedAt).getTime();
      if (Number.isFinite(ageMs) && ageMs >= 0 && ageMs < TTL_MS && cached.items?.length > 0) {
        const hoursLeft = ((TTL_MS - ageMs) / (60 * 60 * 1000)).toFixed(1);
        console.log(
          `[tmdb-cache] 24 saatlik yerel önbellek kullanılıyor (kalan süre: ${hoursLeft} sa, TMDB API çağrısı yapılmadı).`
        );
        return cached;
      }
    } catch {
      console.warn("[tmdb-cache] Önbellek dosyası okunamadı, yenileniyor...");
    }
  }

  // 2. If TMDB_API_KEY is missing, warn and return fallback without crashing
  const apiKey = getOptionalEnv("TMDB_API_KEY");
  if (!apiKey) {
    warnOptionalSkipped("TMDB_API_KEY", "TMDB gündem çekme (varsayılan Di-Fi konusu kullanılacak)");
    return {
      fetchedAt: new Date().toISOString(),
      source: "fallback",
      items: FALLBACK_ITEMS,
    };
  }

  // 3. Fetch fresh trending list (max once every 24h)
  console.log("[tmdb-cache] TMDB API'den günlük gündem çekiliyor (24 saat boyunca önbelleklenecek)...");
  const url = `https://api.themoviedb.org/3/trending/all/day?language=tr-TR&api_key=${encodeURIComponent(
    apiKey
  )}`;

  try {
    const res = await fetch(url);
    if (!res.ok) {
      throw new Error(`TMDB HTTP ${res.status}`);
    }
    const data = (await res.json()) as {
      results?: Array<{
        id: number;
        title?: string;
        name?: string;
        media_type?: string;
        overview?: string;
        popularity?: number;
      }>;
    };

    const items: TmdbTrendingItem[] = (data.results ?? [])
      .filter((r) => Boolean(r.title || r.name))
      .slice(0, 10)
      .map((r) => ({
        id: r.id,
        title: String(r.title || r.name),
        mediaType: r.media_type === "tv" ? "tv" : "movie",
        overview: String(r.overview || ""),
        popularity: Number(r.popularity || 0),
      }));

    const payload: TmdbCachePayload = {
      fetchedAt: new Date().toISOString(),
      source: "tmdb",
      items: items.length > 0 ? items : FALLBACK_ITEMS,
    };

    fs.writeFileSync(CACHE_FILE, JSON.stringify(payload, null, 2), "utf-8");
    console.log(`[tmdb-cache] Önbelleğe kaydedildi: ${CACHE_FILE} (${payload.items.length} içerik)`);
    return payload;
  } catch (err) {
    console.warn(`[tmdb-cache] TMDB isteği başarısız oldu (${String(err)}), varsayılan konu kullanılıyor.`);
    return {
      fetchedAt: new Date().toISOString(),
      source: "fallback",
      items: FALLBACK_ITEMS,
    };
  }
}

const FALLBACK_TOPICS = [
  "Zıt zevkli iki arkadaşın akşam film seçerken 40 dakika tartışıp Di-Fi İki Kişilik Mod ile anında uzlaşması",
  "Pazar akşamı ne izleyeceğine karar veremeyip fragman izlemekten yorulan ikilinin Di-Fi ile %94 zevk uyumu yakalaması",
  "Biri bilimkurgu diğeri dram isteyen sevgililerin Di-Fi İki Kişilik Mod ile ortak film bulması",
  "Arkadaş ortamında herkesin farklı film önerdiği akşamda Di-Fi İki Kişilik Mod ile tek hamlede film seçmek",
];

export async function pickTrendingTopic(): Promise<string> {
  const payload = await getTrendingWith24hCache();
  const top = payload.items[0];
  if (!top || payload.source === "fallback") {
    return FALLBACK_TOPICS[Math.floor(Math.random() * FALLBACK_TOPICS.length)];
  }
  const label = top.mediaType === "tv" ? "dizisi" : "filmi";
  return `${top.title} ${label} gündemdeyken sevgiliyle buna benzer ne izleyeceğine karar verememe krizi ve Di-Fi İki Kişilik Mod`;
}
