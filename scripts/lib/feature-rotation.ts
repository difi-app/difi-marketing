import fs from "node:fs";
import path from "node:path";
import { APP_RECORDINGS_DIR, ensureDir, getOptionalEnv, ROOT_DIR } from "./env.js";

export type DiFiFeatureId = "duo" | "finder" | "roast" | "pharmacy";

export interface FeatureVariantSpec {
  variantId: string;
  recordingRelativePath: string;
  splitScreenExactTr: string;
  fullscreenExactTr: string;
  screenContextPromptTr: string;
  defaultTopicsTr: string[];
}

export interface FeatureSpec {
  id: DiFiFeatureId;
  nameTr: string;
  variantId?: string;
  recordingRelativePath: string;
  splitScreenExactTr: string;
  fullscreenExactTr: string;
  screenContextPromptTr: string;
  defaultTopicsTr: string[];
  hashtags: string[];
  variants: FeatureVariantSpec[];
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
    ],
    hashtags: ["#DiFi", "#FilmÖnerisi", "#Neİzlesek", "#İkiKişilikMod", "#Sinema"],
    variants: [
      {
        variantId: "duo-scifi",
        recordingRelativePath: path.join("screens", "02-iki-kisilik-mod.mp4"),
        splitScreenExactTr:
          '0-5 sn (Bölünmüş Ekran): "İki Kişilik Mod" ekranında "Aynı Telefondan" ve "Film" seçiliyor; nota "Bilimkurgu, aksiyonu bol olsun" yazılıp sevilen filmler giriliyor.',
        fullscreenExactTr:
          '5-11 sn (Tam Ekran): Sonuç ekranında büyük puntolarla "ZEVK UYUMU %94" çıkıyor. Altında 3 FİLM listeleniyor: "Yıldızlararası" (8.5), "Dune: Çöl Gezegeni Bölüm İki" (8.3) ve "Başlangıç" (8.4).',
        screenContextPromptTr:
          'Ekrandaki gerçek kayıtta Zevk Uyumu birebir "%94" çıkar ve önerilen filmler birebir "Yıldızlararası", "Dune: Çöl Gezegeni Bölüm İki" ve "Başlangıç"tır. Başka film/yüzde/dizi uydurma!',
        defaultTopicsTr: [
          "Biri bilimkurgu diğeri aksiyon isteyen ikilinin Di-Fi İki Kişilik Mod ile %94 zevk uyumu yakalaması",
          "Ev arkadaşlarının 40 dakikalık kumanda kavgasını %94 uyum ve Yıldızlararası/Dune ile 10 saniyede bitirmesi",
        ],
      },
      {
        variantId: "duo-comedy",
        recordingRelativePath: path.join("screens", "02b-iki-kisilik-komedi.mp4"),
        splitScreenExactTr:
          '0-5 sn (Bölünmüş Ekran): "İki Kişilik Mod" ekranında "Aynı Telefondan" seçiliyor; nota "Komedi ve zeki gizem karışımı olsun" yazılıp "Bıçaklar Çekildi, Parazit, Can Dostum" giriliyor.',
        fullscreenExactTr:
          '5-11 sn (Tam Ekran): Sonuç ekranında büyük puntolarla "ZEVK UYUMU %91" çıkıyor. Altında 3 FİLM listeleniyor: "Bıçaklar Çekildi" (7.8), "Can Dostum" (8.3) ve "Parazit" (8.5).',
        screenContextPromptTr:
          'Ekrandaki gerçek kayıtta Zevk Uyumu birebir "%91" çıkar ve önerilen filmler birebir "Bıçaklar Çekildi", "Can Dostum" ve "Parazit"tir. SADECE bu %91 sonucundan ve bu 3 filmden bahset!',
        defaultTopicsTr: [
          "Biri sıcak komedi diğeri zeki polisiye isteyen çiftin Di-Fi İki Kişilik Mod ile %91 uyum yakalayıp Bıçaklar Çekildi ve Can Dostum'da buluşması",
          "Zıt film zevkine sahip iki arkadaşın %91 uyumla Parazit ve Bıçaklar Çekildi çıkarmasına şaşırması",
        ],
      },
      {
        variantId: "duo-thriller",
        recordingRelativePath: path.join("screens", "02c-iki-kisilik-gerilim.mp4"),
        splitScreenExactTr:
          '0-5 sn (Bölünmüş Ekran): "İki Kişilik Mod" ekranında "Aynı Telefondan" seçiliyor; nota "Finali ters köşe gerilim olsun" yazılıp "Prestij, Kayıp Kız, Zindan Adası" giriliyor.',
        fullscreenExactTr:
          '5-11 sn (Tam Ekran): Sonuç ekranında büyük puntolarla "ZEVK UYUMU %96" çıkıyor. Altında 3 FİLM listeleniyor: "Prestij" (8.2), "Kayıp Kız" (7.9) ve "Görünmeyen Misafir" (8.1).',
        screenContextPromptTr:
          'Ekrandaki gerçek kayıtta Zevk Uyumu birebir "%96" çıkar ve önerilen filmler birebir "Prestij", "Kayıp Kız" ve "Görünmeyen Misafir"dir. SADECE bu %96 uyumdan ve bu 3 gerilim filminden bahset!',
        defaultTopicsTr: [
          "Ters köşe gerilim gecesi planlayan ikilinin Di-Fi İki Kişilik Mod'da %96 zevk uyumu kırıp Prestij ve Görünmeyen Misafir çıkarması",
          "Gece yarısı uykuyu kaçıracak gerilim ararken %96 uyumla Kayıp Kız ve Prestij'de anında anlaşmak",
        ],
      },
    ],
  },
  finder: {
    id: "finder",
    nameTr: "Akıllı Bulucu (Neydi O Film? / Kareden Bul)",
    recordingRelativePath: path.join("screens", "05-akilli-bulucu.mp4"),
    splitScreenExactTr:
      '0-5 sn (Bölünmüş Ekran): "Akıllı Bulucu" açılıyor, "Neydi O Film?" sekmesinde arama kutusuna birebir "Rüya içinde rüyaya giriyorlar, finalde dönen topaç sahnesi var" yazılıyor.',
    fullscreenExactTr:
      '5-10 sn (Tam Ekran): "Yüksek Eşleşme Güveni" kutusu çıkıyor ve altında 2 FİLM listeleniyor: 1) "Başlangıç" (Inception, 2010 · 8.4), 2) "Zindan Adası" (2010 · 8.2).',
    screenContextPromptTr:
      'Ekrandaki gerçek kayıtta yazılan sahne birebir "Rüya içinde rüyaya giriyorlar, finalde dönen topaç sahnesi var"dır ve çıkan filmler birebir "Başlangıç" ile "Zindan Adası"dır.',
    defaultTopicsTr: [
      "Aklında sadece rüya içinde rüya ve dönen topaç sahnesi kalan filmin adını Di-Fi Akıllı Bulucu ile 3 saniyede bulmak",
    ],
    hashtags: ["#DiFi", "#NeydiOFilm", "#KaredenBul", "#FilmÖnerisi", "#Sinema"],
    variants: [
      {
        variantId: "finder-inception",
        recordingRelativePath: path.join("screens", "05-akilli-bulucu.mp4"),
        splitScreenExactTr:
          '0-5 sn (Bölünmüş Ekran): "Akıllı Bulucu" → "Neydi O Film?" sekmesinde kutuya birebir "Rüya içinde rüyaya giriyorlar, finalde dönen topaç sahnesi var" yazılıyor.',
        fullscreenExactTr:
          '5-10 sn (Tam Ekran): "Yüksek Eşleşme Güveni" kutusu ve altında birebir "Başlangıç" (8.4) ile "Zindan Adası" (8.2) filmleri çıkıyor.',
        screenContextPromptTr:
          'Ekrandaki kayıtta dönen topaç / rüya içinde rüya sahnesi yazılıyor ve birebir "Başlangıç" ile "Zindan Adası" çıkıyor. Sadece bu sahne ve bu filmlerden bahset!',
        defaultTopicsTr: [
          "Aklında sadece rüya içinde rüya ve dönen topaç sahnesi kalan filmi 3 saniyede Başlangıç diye bulmak",
        ],
      },
      {
        variantId: "finder-truman",
        recordingRelativePath: path.join("screens", "05b-akilli-bulucu-truman.mp4"),
        splitScreenExactTr:
          '0-5 sn (Bölünmüş Ekran): "Akıllı Bulucu" → "Neydi O Film?" sekmesinde kutuya birebir "Hayatı gizli kameralarla 24 saat yayınlanan adam gerçeği fark ediyor" yazılıyor.',
        fullscreenExactTr:
          '5-10 sn (Tam Ekran): "Yüksek Eşleşme Güveni" kutusu ve altında birebir "Truman Show" (1998 · 8.2) ile "Sil Baştan" (2004 · 8.1) filmleri çıkıyor.',
        screenContextPromptTr:
          'Ekrandaki kayıtta gizli kameralarla 24 saat yayınlanan adam sahnesi yazılıyor ve birebir "Truman Show" ile "Sil Baştan" çıkıyor. Sadece bu sahne ve bu 2 filmden bahset!',
        defaultTopicsTr: [
          "Hayatı 24 saat gizli kameralarla yayınlanan adamın filmini bir türlü hatırlamayıp Di-Fi Neydi O Film ile saniyede Truman Show diye bulmak",
        ],
      },
      {
        variantId: "finder-matrix",
        recordingRelativePath: path.join("screens", "05c-akilli-bulucu-matrix.mp4"),
        splitScreenExactTr:
          '0-5 sn (Bölünmüş Ekran): "Akıllı Bulucu" → "Neydi O Film?" sekmesinde kutuya birebir "Kırmızı hap mı mavi hap mı diye soruyorlar, mermilerden eğilerek kaçıyor" yazılıyor.',
        fullscreenExactTr:
          '5-10 sn (Tam Ekran): "Yüksek Eşleşme Güveni" kutusu ve altında birebir "Matrix" (1999 · 8.3) ile "Blade Runner 2049: Bıçak Sırtı" (2017 · 7.6) filmleri çıkıyor.',
        screenContextPromptTr:
          'Ekrandaki kayıtta kırmızı hap / mavi hap ve mermilerden eğilerek kaçma sahnesi yazılıyor ve birebir "Matrix" ile "Blade Runner 2049" çıkıyor. Sadece bu sahne ve bu filmlerden bahset!',
        defaultTopicsTr: [
          "Reels'te gördüğü kırmızı hap ve mermilerden kaçış sahnesini yorumlarda sormak yerine Di-Fi Akıllı Bulucu ile 3 saniyede Matrix diye bulmak",
        ],
      },
    ],
  },
  roast: {
    id: "roast",
    nameTr: "İzleme Kimliğim & Beni Yargıla",
    recordingRelativePath: path.join("screens", "08-izleme-kimligi-ve-beni-yargila.mp4"),
    splitScreenExactTr:
      '0-3.5 sn (Bölünmüş Ekran): "İzleme Kimliğim" kartında birebir "Gece Yarısı Kurgu Avcısı" başlığı ve "Nolan & Villeneuve Hayranı" yazıyor.',
    fullscreenExactTr:
      '3.5-12 sn (Tam Ekran): "Beni Yargıla" kartında birebir "Her Filmde Zaman Yolculuğu Olmasa Uyuyamayanlar Derneği Başkanı" ve "Listede Christopher Nolan neredeyse kira ödüyor" yazıyor.',
    screenContextPromptTr:
      'ASLA SAHTE ALINTI UYDURMA! Sadece ekranda gerçekten yazan başlık ve maddeleri oku.',
    defaultTopicsTr: [
      "Kendini sinema gurmesi sanan arkadaşa Di-Fi Beni Yargıla'nın laf sokması",
    ],
    hashtags: ["#DiFi", "#BeniYargıla", "#SinemaKimliği", "#FilmZevki", "#Sinema"],
    variants: [
      {
        variantId: "roast-nolan",
        recordingRelativePath: path.join("screens", "08-izleme-kimligi-ve-beni-yargila.mp4"),
        splitScreenExactTr:
          '0-3.5 sn (Bölünmüş Ekran): "İzleme Kimliğim" kartında birebir "Gece Yarısı Kurgu Avcısı" başlığı ve "Ters Köşe Tutkunu / Atmosferik Bilimkurgu / Nolan & Villeneuve Hayranı" yazıyor.',
        fullscreenExactTr:
          '3.5-12 sn (Tam Ekran): "Beni Yargıla" kartında birebir "Her Filmde Zaman Yolculuğu Olmasa Uyuyamayanlar Derneği Başkanı" başlığı ve şu 3 madde yazıyor: "Listede Christopher Nolan neredeyse kira ödüyor", "Hafif komedi açıp 12. dakikada gerilime kaçıyorsun", "Finali açıklamalı YouTube videosu izlemeden rahat edemiyorsun".',
        screenContextPromptTr:
          'ASLA SAHTE ALINTI UYDURMA! Split sahnede SADECE "Gece Yarısı Kurgu Avcısı" veya "Nolan & Villeneuve Hayranı" de. Fullscreen sahnede SADECE "Listede Christopher Nolan neredeyse kira ödüyor", "Hafif komedi açıp 12. dakikada gerilime kaçıyorsun" veya "Finali açıklamalı YouTube videosu izlemeden rahat edemiyorsun" cümlelerinden birini birebir oku!',
        defaultTopicsTr: [
          "Kendini büyük sinema gurmesi sanan arkadaşa Di-Fi Beni Yargıla'nın 'Listede Christopher Nolan neredeyse kira ödüyor' diye laf sokması",
        ],
      },
      {
        variantId: "roast-nostalji",
        recordingRelativePath: path.join("screens", "08b-beni-yargila-nostalji.mp4"),
        splitScreenExactTr:
          '0-3.5 sn (Bölünmüş Ekran): "İzleme Kimliğim" kartında birebir "Konfor Alanı Müptelası" başlığı ve "Klasik Komedi Tutkunu / Tekrar İzleme Ustası" yazıyor.',
        fullscreenExactTr:
          '3.5-12 sn (Tam Ekran): "Beni Yargıla" kartında birebir "Aynı 3 Diziyi 7. Kez Açıp Yeni Bir Şey İzledim Sananlar Kulübü" başlığı ve şu 3 madde yazıyor: "Fragman izleme süren film izleme sürenden uzun", "Yeni diziye başlamaya korkup 10 dakikada klasiklere dönüyorsun", "Listende 2015 sonrası yapım görünce hafif panikliyorsun".',
        screenContextPromptTr:
          'ASLA SAHTE ALINTI UYDURMA! Split sahnede SADECE "Konfor Alanı Müptelası" ifadesini oku. Fullscreen sahnede SADECE "Aynı 3 Diziyi 7. Kez Açıp Yeni Bir Şey İzledim Sananlar Kulübü" veya "Fragman izleme süren film izleme sürenden uzun" cümlelerinden birini birebir oku!',
        defaultTopicsTr: [
          "Yeni diziye başlamaya korkup hep aynı 3 diziyi açan arkadaşın Di-Fi Beni Yargıla'da 'Konfor Alanı Müptelası' çıkıp ifşa olması",
        ],
      },
      {
        variantId: "roast-gerilim",
        recordingRelativePath: path.join("screens", "08c-beni-yargila-gerilim.mp4"),
        splitScreenExactTr:
          '0-3.5 sn (Bölünmüş Ekran): "İzleme Kimliğim" kartında birebir "Gece 2\'de Işık Açık Gerilimci" başlığı ve "Psikolojik Gerilim Tutkunu / Ters Köşe Dedektifi" yazıyor.',
        fullscreenExactTr:
          '3.5-12 sn (Tam Ekran): "Beni Yargıla" kartında birebir "Mutlu Son Görünce Göz Deviren Psikolojik Gerilim Bağımlısı" başlığı ve şu 3 madde yazıyor: "Sıcak bir aile filmi açınca ters köşe bekleyip geriliyorsun", "Finalde herkes hayatta kalırsa filme 4 puan kırıyorsun", "Gece yarısı gerilim izleyip koridor ışığını açık bırakıyorsun".',
        screenContextPromptTr:
          'ASLA SAHTE ALINTI UYDURMA! Split sahnede SADECE "Gece 2\'de Işık Açık Gerilimci" ifadesini oku. Fullscreen sahnede SADECE "Finalde herkes hayatta kalırsa filme 4 puan kırıyorsun", "Sıcak bir aile filmi açınca ters köşe bekleyip geriliyorsun" veya "Gece yarısı gerilim izleyip koridor ışığını açık bırakıyorsun" cümlelerinden birini birebir oku!',
        defaultTopicsTr: [
          "Hafif bir şey açalım deyip arkadaşlara hep gerilim izleten kişinin Di-Fi'da 'Gece 2'de Işık Açık Gerilimci' çıkması",
        ],
      },
    ],
  },
  pharmacy: {
    id: "pharmacy",
    nameTr: "Sinema Eczanesi & Ortam Kalkanı",
    recordingRelativePath: path.join("screens", "03-durumuma-gore-sinema-eczanesi.mp4"),
    splitScreenExactTr:
      '0-6 sn (Bölünmüş Ekran): "Durumuma Göre" ekranında "Sinema Eczanesi Modu" ve "Yemeklik" Ortam Kalkanı seçilip iş yorgunluğu yazılıyor.',
    fullscreenExactTr:
      '6-12 sn (Tam Ekran): "BUGÜNÜN SİNEMA REÇETESİ" altında "Yıldızlararası" (8.5), "Büyük Budapeşte Oteli" (8.1) ve "Geliş" (7.6) çıkıyor.',
    screenContextPromptTr:
      'Ekrandaki gerçek kayıtta çıkan reçete filmlerinden ve seçilen Ortam Kalkanı etiketinden bahset; başka film uydurma!',
    defaultTopicsTr: [
      "Yorucu günün ardından Di-Fi Sinema Eczanesi'nden kişisel film reçetesi almak",
    ],
    hashtags: ["#DiFi", "#SinemaEczanesi", "#FilmÖnerisi", "#Neİzlesek", "#OrtamKalkanı"],
    variants: [
      {
        variantId: "pharmacy-yemeklik",
        recordingRelativePath: path.join("screens", "03-durumuma-gore-sinema-eczanesi.mp4"),
        splitScreenExactTr:
          '0-6 sn (Bölünmüş Ekran): "Durumuma Göre" → "Sinema Eczanesi Modu" ve "Yemeklik" Ortam Kalkanı seçiliyor, "Bugün iş yerinde çok yoruldum, kafamı dağıtacak zeki bir film lazım" yazılıyor.',
        fullscreenExactTr:
          '6-12 sn (Tam Ekran): "BUGÜNÜN SİNEMA REÇETESİ" altında birebir "Yıldızlararası" (8.5), "Büyük Budapeşte Oteli" (8.1) ve "Geliş" (7.6) çıkıyor.',
        screenContextPromptTr:
          'Ekrandaki kayıtta "Sinema Eczanesi Modu" + "Yemeklik" seçiliyor ve birebir "Yıldızlararası", "Büyük Budapeşte Oteli" ve "Geliş" çıkıyor. Sadece bunlardan bahset!',
        defaultTopicsTr: [
          "İş yerinde çok yorulup yemek yerken kafasını dağıtacak zeki film ararken Sinema Eczanesi'nden Büyük Budapeşte Oteli reçetesi almak",
        ],
      },
      {
        variantId: "pharmacy-aile",
        recordingRelativePath: path.join("screens", "03b-sinema-eczanesi-aile.mp4"),
        splitScreenExactTr:
          '0-6 sn (Bölünmüş Ekran): "Durumuma Göre" → "Sinema Eczanesi Modu" ve "Aileyle" Ortam Kalkanı seçiliyor, "Ailece oturduk, garip sahnesi olmayan sıcak ve gülümseten bir film arıyoruz" yazılıyor.',
        fullscreenExactTr:
          '6-12 sn (Tam Ekran): "BUGÜNÜN SİNEMA REÇETESİ" altında birebir "Can Dostum" (8.3), "Soul" (8.1) ve "Forrest Gump" (8.5) çıkıyor.',
        screenContextPromptTr:
          'Ekrandaki kayıtta "Sinema Eczanesi Modu" + "Aileyle" Ortam Kalkanı seçiliyor ve birebir "Can Dostum", "Soul" ve "Forrest Gump" çıkıyor. Sadece bunlardan ve ailece garip sahne çıkmama güvenliğinden bahset!',
        defaultTopicsTr: [
          "Anne-babayla salonda otururken garip sahne çıkmasın diye Di-Fi Aileyle Ortam Kalkanı + Sinema Eczanesi açıp Can Dostum ve Soul reçetesi almak",
        ],
      },
      {
        variantId: "pharmacy-ilkbulusma",
        recordingRelativePath: path.join("screens", "03c-sinema-eczanesi-ilkbulusma.mp4"),
        splitScreenExactTr:
          '0-6 sn (Bölünmüş Ekran): "Durumuma Göre" → "Sinema Eczanesi Modu" ve "İlk Buluşma" Ortam Kalkanı seçiliyor, "İlk film gecemiz, ortamı germeyen ama zeki ve konuşulacak bir film lazım" yazılıyor.',
        fullscreenExactTr:
          '6-12 sn (Tam Ekran): "BUGÜNÜN SİNEMA REÇETESİ" altında birebir "Bıçaklar Çekildi" (7.8), "Aşıklar Şehri" (7.9) ve "Sıkıysa Yakala" (8.0) çıkıyor.',
        screenContextPromptTr:
          'Ekrandaki kayıtta "Sinema Eczanesi Modu" + "İlk Buluşma" Ortam Kalkanı seçiliyor ve birebir "Bıçaklar Çekildi", "Aşıklar Şehri" ve "Sıkıysa Yakala" çıkıyor. Sadece bu ilk buluşma senaryosundan ve bu 3 filmden bahset!',
        defaultTopicsTr: [
          "İlk film gecesinde ortamı germeyecek zeki bir film seçmek için Di-Fi İlk Buluşma Ortam Kalkanı açıp Bıçaklar Çekildi ve Aşıklar Şehri reçetesi almak",
        ],
      },
    ],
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

interface RotationStateFile {
  lastFeature?: DiFiFeatureId;
  variantCursor?: Partial<Record<DiFiFeatureId, number>>;
  updatedAt?: string;
}

function hydrateFeatureVariant(
  base: FeatureSpec,
  variantCursor: Partial<Record<DiFiFeatureId, number>>
): { hydrated: FeatureSpec; nextCursor: number } {
  const available = base.variants.filter((v) =>
    fs.existsSync(path.join(APP_RECORDINGS_DIR, v.recordingRelativePath))
  );
  const pool = available.length > 0 ? available : base.variants;
  const prevIdx = typeof variantCursor[base.id] === "number" ? variantCursor[base.id]! : -1;
  const nextIdx = (prevIdx + 1) % pool.length;
  const chosen = pool[nextIdx];

  return {
    hydrated: {
      ...base,
      variantId: chosen.variantId,
      recordingRelativePath: chosen.recordingRelativePath,
      splitScreenExactTr: chosen.splitScreenExactTr,
      fullscreenExactTr: chosen.fullscreenExactTr,
      screenContextPromptTr: chosen.screenContextPromptTr,
      defaultTopicsTr: chosen.defaultTopicsTr,
    },
    nextCursor: nextIdx,
  };
}

export function pickNextFeature(explicitFeature?: string): FeatureSpec {
  ensureDir(STUDIO_DATA_DIR);
  let stateData: RotationStateFile = {};

  if (fs.existsSync(ROTATION_STATE_FILE)) {
    try {
      stateData = JSON.parse(
        fs.readFileSync(ROTATION_STATE_FILE, "utf-8").replace(/^\uFEFF/, "")
      ) as RotationStateFile;
    } catch {
      stateData = {};
    }
  }

  const variantCursor: Partial<Record<DiFiFeatureId, number>> = {
    ...(stateData.variantCursor ?? {}),
  };

  const normalized = explicitFeature?.trim().toLowerCase() as DiFiFeatureId | undefined;
  if (normalized && normalized in DIFI_FEATURES) {
    const { hydrated, nextCursor } = hydrateFeatureVariant(
      DIFI_FEATURES[normalized],
      variantCursor
    );
    variantCursor[normalized] = nextCursor;
    fs.writeFileSync(
      ROTATION_STATE_FILE,
      JSON.stringify(
        {
          lastFeature: stateData.lastFeature ?? normalized,
          variantCursor,
          updatedAt: new Date().toISOString(),
        },
        null,
        2
      ),
      "utf-8"
    );
    return hydrated;
  }

  let lastIndex = stateData.lastFeature ? ROTATION_ORDER.indexOf(stateData.lastFeature) : -1;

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
  const { hydrated, nextCursor } = hydrateFeatureVariant(DIFI_FEATURES[nextId], variantCursor);
  variantCursor[nextId] = nextCursor;

  fs.writeFileSync(
    ROTATION_STATE_FILE,
    JSON.stringify(
      {
        lastFeature: nextId,
        variantCursor,
        updatedAt: new Date().toISOString(),
      },
      null,
      2
    ),
    "utf-8"
  );

  return hydrated;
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
