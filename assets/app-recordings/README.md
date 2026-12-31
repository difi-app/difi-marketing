# Di-Fi Uygulama Ekran Kayıtları (`assets/app-recordings/`)

Bu klasöre Di-Fi mobil uygulamasının **9:16 dikey** ekran kayıtlarını (`.mp4` veya `.mov`, tercihen 1080×1920, 30fps, sessiz veya temiz) bırakın.

## Önerilen Dosya İsimlendirme
- `iki-kisilik-mod-eslesme.mp4` — İki kişinin kaydırıp ortak filmde "Eşleşti!" ekranına düştüğü kayıt (en yüksek öncelikli)
- `ruh-hali-filtre.mp4` — Ruh haline göre ("beyin yakmasın", "ağlamalık" vb.) hızlı öneri kaydı
- `dizi-kesif-akis.mp4` — Ana keşif ekranında hızlı kaydırma ve detay açma

> **İpucu:** `scripts/render-video.ts` ve `scripts/run-pipeline.ts` bu klasördeki ilk `.mp4`/`.mov` dosyasını otomatik seçer (veya `--recording dosya-adi.mp4` ile belirli bir kaydı seçebilirsiniz). Klasör boşsa Remotion şablonu, yerleşik animasyonlu **Di-Fi İki Kişilik Mod** mock ekranını kullanarak render alabilir.
