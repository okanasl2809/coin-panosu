# Coin Panosu

Binance verisiyle canlı çalışan kripto takip panosu ve "Kripto Alarm Sistemi v7" sinyal takipçisi.

**Panoyu aç:** https://okanasl2809.github.io/coin-panosu/

Bilgisayarda, tablette ve telefonda aynı linkle açılır. Telefonda ve tablette tarayıcı menüsünden **"Ana ekrana ekle"** dersen uygulama gibi simgesi olur.

## Panoda neler var
Pano 6 sekmeden oluşur (telefonda alttaki çubukta):
- **Özet:** Piyasa havası, "Bugün dikkat et" ve tarayıcının öne çıkardığı coinler (alıcılar güçlü, satıcılar güçlü, hacim patlamaları).
- **Özet → Güçlü adaylar:** AlphaTrend/SuperTrend, OBV, hacim, üst zaman dilimleri ve BTC durumunu birleştiren güven puanı (0-100).
- **Araçlar → Sinyal Karnesi:** çift AL sinyallerinin geçmişteki sonucu (OBV teyitli / teyitsiz ayrı) ve yeni sinyallerin 1, 3, 7 gün sonraki sonucu.
- **Tarayıcı:** AlphaTrend + SuperTrend tablosu (Kıvanç Özbilgiç'in göstergeleri, orijinal ayarlar, TradingView ile birebir doğrulandı): 1 sa, 4 sa, günlük ve haftalıkta son sinyal, kaç mum önce geldiği, ikisinin birlikte AL/SAT durumu, üst zaman dilimiyle uyum ve bu coinde geçmiş sonuçları. Hacim ve OBV tarayıcısı. Her coin için 15 dk, 1 sa, 4 sa, günlük ve haftalık grafikte boğa ve ayı uyumsuzluğu, gizli uyumsuzluk, birikme, dağıtım, şişme ve hacim patlaması (alıcı payıyla). Zaman dilimlerini birlikte değerlendiren uyum puanı (−100 / +100) ve açıklamalı notlar. Ayrıca Pump Radarı ve yükselen, hacim, vadeli, BTC'ye göre güç listeleri.
- **Sinyallerim:** TradingView v7 alarmlarını yapıştır ya da otomatik taramaya bırak; v7 kurallarıyla canlı izlenir. Bulutun açık pozisyonları ve son sinyalleri de burada.
- **Balina:** Yüklü alım ve satımlar, balina net akışı, emir defterindeki büyük emirler, likidasyon haritası.
- **Piyasalar:** Altın, gümüş, petrol, endeksler, dolar ve yeni listelemeler.
- **Araçlar:** Geriye dönük test, pozisyonlar ve portföy riski, alarm karnesi.
Alarmlar sağ üstteki **Alarmlar** düğmesiyle açılır. Bölüm açıklamaları başlıkların yanındaki **?** düğmesindedir.

## Cihazlar arası taşıma
Sinyallerin, pozisyonların ve ayarların her cihazın kendi tarayıcısında saklanır. Başka bir cihaza taşımak için:
1. Panoda sağdaki **Alarmlar** sütununda **Yedek ve diğer cihazlar** bölümünü aç, **Yedeği indir**'e bas.
2. İnen dosyayı diğer cihaza gönder (örneğin Telegram'da kendine at).
3. O cihazda aynı bölümden **Yedeği yükle**'ye bas ve dosyayı seç.

## Bilgisayar kapalıyken Telegram alarmı (bulut alarmı)
Bulut alarmı GitHub'da sürekli açık kalır (her çalışma ~5,5 saat; biri bitince sıradakini kendisi başlatır). Her saat başı mum kapanışından ~20 saniye sonra v7 kurallarını hesaplar ve Telegram'a yollar: AL, SAT, STOP, kâr kilidi, pump ateşlemeleri, BTC rejimi değişimi, her sabah 09:00 özeti. Arada hacmi en yüksek 40 coinde **yüklü alımları** ve ilk 15 coinde **emir defterindeki büyük alış emirlerini** izler; büyük alış emri konduğunda ve dolduğunda da mesaj atar.

Bir kez kurman yeterli:
1. Telegram'da **@BotFather**'a `/newbot` yaz, bir isim ver. Sana verdiği **anahtarı (token)** kopyala. (Panoda Telegram'ı kurduysan aynı anahtarı kullanabilirsin.)
2. Botuna bir mesaj yaz. Sonra panodaki Telegram bölümünde **Sohbet numarasını bul**'a bas ve çıkan numarayı kopyala.
3. Bu depoda **Settings → Secrets and variables → Actions → New repository secret** yolunu izle ve iki kayıt ekle:
   - Adı `TELEGRAM_TOKEN`, değeri: bot anahtarı
   - Adı `TELEGRAM_CHAT`, değeri: sohbet numarası
4. **Actions** sekmesinde **v7 bulut alarmı**'nı seç ve **Run workflow**'a bas. Birkaç dakika içinde sabah özeti gelirse kurulum tamamdır.

İzlenen coinleri ve zaman dilimlerini `alarm/config.json` dosyasından değiştirebilirsin. Varsayılan ayar: hacmi en yüksek 80 USDT coini, 4 saatlik ve günlük grafik, pump radarı açık.

Balina eşikleri ve izlenen coin sayısı `alarm/config.json` içindeki `balina` bölümünden değiştirilebilir.

## Dosyalar
- `index.html`: pano
- `v7.js`: v7 hesap motoru. Pano ve bulut alarmı aynı kuralları kullanır.
- `alarm/`: bulut alarmı betiği ve ayarları
- `.github/workflows/alarm.yml`: 15 dakikalık zamanlayıcı

Yatırım tavsiyesi değildir. Sinyaller ihtimal gösterir, kesinlik vermez.
