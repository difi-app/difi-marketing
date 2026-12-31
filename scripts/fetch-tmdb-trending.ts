import { getTrendingWith24hCache, pickTrendingTopic } from "./lib/tmdb-cache.js";

async function main() {
  const payload = await getTrendingWith24hCache();
  const topic = await pickTrendingTopic();
  console.log("=== TMDB_RESULT_JSON ===");
  console.log(
    JSON.stringify({
      source: payload.source,
      fetchedAt: payload.fetchedAt,
      topItem: payload.items[0] ?? null,
      topic,
    })
  );
}

main().catch((err) => {
  console.error("[fetch-tmdb-trending] Hata:", err);
  process.exit(1);
});
