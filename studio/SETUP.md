# Di-Fi Growth Studio — Tek Seferlik GitHub Bulut Kurulumu (5 Dakika, $0)

Bu adımları 1 kez yaptıktan sonra bilgisayarın tamamen kapalıyken bile her gün video üretilir, Reddit Fırsat Radarı taranır, gelen mailler çevrilip taslaklanır ve hepsi hem Telegram'a hem kendi mobil Web Paneline düşer.

---

## 1. GitHub Hesabı & Repo Aç (`difidestek@gmail.com`)
1. `difidestek@gmail.com` ile https://github.com hesabı aç.
2. **New repository** → Repo adı: **`difi-marketing`** → **Public** seç (*Ücretsiz GitHub Pages için Public gerekir; tüm şifreler ve API anahtarları GitHub Secrets'ta tutulur, `.env` ve `difi-projedosyaları/` `.gitignore` ile engellidir, repoda hiçbir gizli bilgi bulunmaz!*).

## 2. Projeyi GitHub'a Yükle (PowerShell'de 1 kez)
Proje klasöründe (`c:\Users\User\Desktop\Projects\difi-marketing`):
```powershell
git init
git branch -M main
git add .
git commit -m "feat: Di-Fi Growth Studio cloud automation"
git remote add origin https://github.com/KULLANICI_ADIN/difi-marketing.git
git push -u origin main
```

## 3. GitHub Pages'i Aç (Mobil Web Panelin İçin)
1. GitHub reponda **Settings → Pages** → **Source:** **`GitHub Actions`** seç.
2. 1 dakika sonra web panelin şu adreste açılır:
   `https://KULLANICI_ADIN.github.io/difi-marketing`

## 4. GitHub Secrets Ekle (Settings → Secrets and variables → Actions → New repository secret)
Şu anahtarları ekle:
- `GEMINI_API_KEY` *(Google AI Studio anahtarın — yerel `.env` dosyanda)*
- `TELEGRAM_BOT_TOKEN` *(Telegram bot token'ın — yerel `.env` dosyanda)*
- `TELEGRAM_CHAT_ID` *(Telegram Chat ID'n — yerel `.env` dosyanda)*
- `BUFFER_API_KEY` *(Buffer API anahtarın — yerel `.env` dosyanda)*
- `BUFFER_TIKTOK_CHANNEL_ID` *(TikTok kanal ID'n — yerel `.env` dosyanda)*
- `BUFFER_INSTAGRAM_CHANNEL_ID` *(Instagram kanal ID'n — yerel `.env` dosyanda)*
- `BUFFER_YOUTUBE_CHANNEL_ID` *(YouTube kanal ID'n — yerel `.env` dosyanda)*
- `STUDIO_PUBLIC_URL` *(`https://KULLANICI_ADIN.github.io/difi-marketing`)*
- *(Opsiyonel — TMDB gündem için)* `TMDB_API_KEY`
- *(Opsiyonel — Gmail Dönüş Asistanı için)* `GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET`, `GMAIL_REFRESH_TOKEN` *(bilgisayarındaki `%USERPROFILE%\.gmail-mcp\` dosyalarındaki değerler)*

## 5. Web Panelindeki "Onayla / Üret" Butonlarını Bağla (1 Kez)
1. GitHub sağ üst profil → **Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token**.
2. Sadece **`difi-marketing`** reposunu seç, **Permissions → Repository permissions → Actions: Read and write** ver → Token'ı kopyala.
3. Telefonundan `https://KULLANICI_ADIN.github.io/difi-marketing` adresini aç → sağ üst **`⚙️ Bağlantı`** butonuna bas → Kullanıcı adı, Repo (`difi-marketing`) ve bu Token'ı girip **Kaydet** de! (Sadece kendi tarayıcında saklanır.)

Artık hazırsın:
- Her gün **11:00 TR**'de yeni dönüşümlü 2D animasyon videosu üretilip Telegram'a + Web Paneline düşer.
- Web Panelinden **`✅ Onayla ve 3 Platformda Planla`** dediğin an Buffer üzerinden Türkiye prime-time saatine (**20:30 / 21:00 TR**) zamanlanır.
- Her gün **13:00 TR**'de Reddit Fırsat Radarı, her **3 saatte bir** Gmail Dönüş Asistanı çalışır!
