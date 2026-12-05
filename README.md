# KESTİK / disfilm
## Film Keşif, Araştırma, Metadata Zenginleştirme ve Görsel Analiz Sistemi / discover films with advanced filters and ai

> **Belge amacı:** Bu README, `film-proxy-test` backend deposu ile ayrı `disfilm.github.io` frontend deposunda kod değişikliği yapacak geliştiricinin mimariyi, istek akışını, veri modelini, modül sınırlarını, dış servisleri, güvenlik kurallarını ve dağıtım süreçlerini anlayabilmesi için hazırlanmıştır.
>
> **Ortam notu:** Bu belge test ortamını anlatır. Canlı ve test ortamlarının URL'leri, veritabanları, secret değerleri ve dağıtım hedefleri birbirine karıştırılmamalıdır. Secret değerleri hiçbir zaman bu belgeye veya kaynak koda yazılmaz.

## 1. Projenin amacı ve sınırları

Kestik, TMDB merkezli film keşfini; metadata zenginleştirme, deterministik ve anlamsal filtreleme, web araştırması, kullanıcı listeleri/puanlamaları, film görseli toplama ve çok modlu görsel analiz ile birleştiren modüler bir sistemdir.

Sistem iki ayrı kaynak kodu deposuna ayrılmıştır:

| Katman | Depo | Sorumluluk |
|---|---|---|
| Backend | [disfilm/film-proxy-test](https://github.com/disfilm/film-proxy-test) | API, iş mantığı, dış servis çağrıları, kimlik doğrulama, Turso erişimi, araştırma ve analiz |
| Frontend | [disfilm/disfilm.github.io](https://github.com/disfilm/disfilm.github.io) | Statik HTML/CSS/JavaScript arayüzü, filtre kontrolleri, arama akışı, film kartları ve kullanıcı arayüzleri |

Test backend adresi: `https://film-proxy-test.vercel.app`

Frontend test arayüzü kaynak deposu: `https://github.com/disfilm/disfilm.github.io`  
Frontend'in backend'e bağlandığı API adresi frontend JavaScript dosyalarında tanımlıdır; yeni ortam oluştururken tüm `API_BASE` tanımlarını birlikte kontrol edin.

### Temel mimari kararlar

1. Frontend statiktir; Node.js sunucusu veya veritabanı bağlantısı çalıştırmaz.
2. API ve gizli anahtar gerektiren bütün işlemler backend'de yapılır.
3. Test ve canlı ortamın Vercel değişkenleri, Turso veritabanları ve dış servis anahtarları ayrıdır.
4. TMDB temel katalog kaynağıdır. Diğer kaynaklar belirli alanları tamamlamak veya doğrulamak için kullanılır.
5. Mümkün olan filtreler mevcut metadata ve kurallarla değerlendirilir. Her film veya her filtre için AI çağrısı yapılmaz.
6. Metin tabanlı araştırma profili ile görsel analiz kanıtları ayrı tutulur.
7. Veritabanı şema değişiklikleri sıralı SQL migration dosyalarıyla yapılır.
8. Taksonomi sözlükleri, uygulama mantığı ve kullanıcı tarafından değiştirilebilir ayarlar aynı şey değildir; bunları tek bir yapı altında gelişigüzel birleştirmeyin.

## 2. Çalışma mimarisi

### 2.1. Genel istek akışı

```text
Kullanıcı / Tarayıcı
        |
        v
disfilm.github.io (statik frontend)
        |
        | HTTPS / JSON / Cookie / SSE
        v
film-proxy-test.vercel.app
        |
        v
Vercel Node.js Function: api/worker.js
        |
        | Node HTTP <-> Fetch Request/Response adaptasyonu
        v
index.js (ortak API yönlendiricisi / Worker uyumlu uygulama)
        |
        +------------------+-------------------+-------------------+
        |                  |                   |
        v                  v                   v
 auth.js / users.js   research.js /       admin.js / social.js
                     filters.js / llm.js
        |                  |                   |
        +------------------+-------------------+
                           |
            +--------------+---------------+
            |              |               |
            v              v               v
          Turso          TMDB / OMDb    Tavily / FilmMap /
          (libSQL)       / Wikidata     MetaTake / subtitles /
                                        Crawlora / Wikimedia
            |
            v
       Cache, profiles, fields, verdicts,
       user data, queues, telemetry, visual profiles
```

Vercel giriş dosyası `api/worker.js`'dir. `vercel.json`, gelen URL yollarını bu fonksiyona yönlendirir. Bu dosya Node.js HTTP isteğini Fetch API `Request` nesnesine dönüştürür, ortak uygulamanın `fetch()` metodunu çağırır ve yanıtı tekrar Vercel `res` nesnesine aktarır. Uzun süren arka plan işleri için `@vercel/functions` içindeki `waitUntil` kullanılır.

`index.js`, Cloudflare Worker biçimindeki `fetch(request, env, ctx)` arayüzünü dışa aktarır. Bu, uygulama mantığının çalışma ortamından ayrılmasını sağlar. Vercel adaptörü aynı uygulamayı Node.js Functions üzerinde çalıştırır.

### 2.2. Vercel ve Cloudflare görev ayrımı

**Vercel, test API'sinin aktif backend çalışma ortamıdır.** Tarayıcının `/research`, `/auth/*`, `/user/*`, `/admin/*` ve diğer API istekleri Vercel'e gider. Cloudflare Worker, bu API trafiğinin önünde duran genel amaçlı proxy olarak belgelenmemelidir.

Cloudflare yapılandırması (`wrangler.json`) zamanlanmış görev tetikleme rolünü korur. Test Worker'ın `scheduled()` metodu, `VERCEL_TASK_RUNNER_URL` adresine `TASK_RUNNER_SECRET` ile yetkilendirilmiş POST isteği göndererek Vercel'deki `/internal/run-admin-tasks` uç noktasını tetikler. Böylece zamanlanmış görevlerin veritabanı işlemleri Vercel backend tarafından yapılır.

Bu nedenle:

- Genel API çağrılarının hedefi Vercel'dir.
- Cloudflare Cron yalnızca zamanlanmış görev tetikleyicisidir.
- Cloudflare Cron ayarını değiştirirken Vercel görev URL'si ve ortak secret birlikte kontrol edilmelidir.
- `TASK_RUNNER_SECRET` frontend'e gönderilmez.
- Test Cron'u canlı Vercel URL'sine yönlendirilmemelidir.

### 2.3. Çalışma zamanı ve paket yapısı

Backend `package.json` ayarları:

- `type: module`: ES Modules kullanılır (`import` / `export`).
- Node.js sürümü `>=22` olmalıdır.
- `api/worker.js`: Vercel fonksiyon girişidir.
- `@libsql/client`: Turso/libSQL istemcisi.
- `@vercel/functions`: Vercel arka plan işlerinde `waitUntil`.
- `sharp`: Vercel tarafında görsel dönüştürme.

Yeni bir backend modülü eklerken ESM uyumunu, Node 22 çalışma zamanını ve Vercel fonksiyon sınırlarını koruyun.

## 3. Depo yapısı ve dosya sorumlulukları

### 3.1. Backend deposu

| Dosya / klasör | Sorumluluk ve değişiklik yaparken dikkat edilecekler |
|---|---|
| `api/worker.js` | Vercel Node.js HTTP giriş noktası. URL rewrite çözümleme, body sınırı, küçük görsel üretimi, Fetch API adaptasyonu ve yanıt akışı burada. API iş kurallarını buraya taşımayın. |
| `index.js` | Ortak uygulama giriş noktası. API rotalarını ayırır, kimlik doğrulama/izin kontrollerinin ilgili modüllere yönlenmesini sağlar, CORS başlıklarını son katmanda uygular. |
| `worker-core.js` | `db.js`, `llm.js`, `sources.js`, `filters.js`, `enrich.js`, `research.js`, `config.js` ve `visual-analysis.js` dışa aktarımlarını bir araya getiren re-export katmanı. |
| `auth.js` | Kayıt, giriş, oturum, çıkış, şifre kurtarma/değiştirme, hesap adı ve yönetici oturumu işlemleri. Güvenlik ve cookie davranışı burada. |
| `users.js` | Kullanıcı profili, listeler, kullanıcı puanları, oylar, CSV içe aktarma, dışa açık kullanıcı bilgileri ve kullanıcıya bağlı film işlemleri. |
| `social.js` | Yorum, mesaj, öneri ve yöneticiye iletişim gibi sosyal işlemler. Rate limit kontrolleri içerir. |
| `admin.js` | Yönetici paneli API'si, kullanıcı/film/kart yönetimi, toplu işlemler, içe aktarma ve yetki kontrolleri. |
| `admin-task-queue.js` | Kuyruklanmış yönetici görevlerinin işlenmesi. Zamanlanmış tetikleyici doğrudan bu modülün yerine geçmez; çağrı `index.js` üzerinden yapılır. |
| `db.js` | Uygulamanın veritabanı erişim fonksiyonları, film profilleri/alanları, önbellekler, filtre kararları, LLM telemetrisi, görsel profiller ve yardımcı işlemler. |
| `turso-adapter.js` | Worker uyumlu libSQL adaptörü. |
| `turso-adapter-node.js` | Node.js uyumlu libSQL adaptörü. |
| `turso-adapter-core.js` | Adaptörlerin ortak bağlantı/DB arayüzü mantığı. |
| `fields.config.js` | Film alanlarının tanımları, alan kaynakları, TTL kuralları, anlamsal alan grupları ve şema/taksonomi sürüm referansları. |
| `taxonomy.config.js` | Taksonomi sürümü ve taksonomi kataloglarının birleştirilmesi/doğrulanması. |
| `taxonomy.keywords.js` | TMDB keyword eşleştirme sözlüğü. |
| `taxonomy.subgenres.js` | Alt tür kataloğu. |
| `taxonomy.themes.js` | Tema kataloğu. |
| `taxonomy.tropes.js` | Trope/anlatı kalıbı kataloğu. |
| `filters.js` | Filtre cümlesi/bağlamı, anlamsal imza, gerekli alanların belirlenmesi ve film filtre kararları. |
| `pagination.js` | Backend sayfa boyutunun doğrulanması ve normalize edilmesi. |
| `sources.js` | TMDB, OMDb, Tavily, FilmMap, MetaTake, Wikidata, altyazı ve görsel kaynaklarına erişim. Kaynak anahtarı rotasyonu ve kaynak önbellekleri de burada. |
| `enrich.js` | TMDB/OMDb üzerinden klasik metadata zenginleştirme ve alanların kaynaklar arasında birleştirilmesi. |
| `llm.js` | Gemini/Groq istemcileri, model zincirleri, fallback, prompt şablonları, çağrı bütçeleri ve hata/anahtar yönetimi. |
| `research.js` | Film araştırma akışının orkestrasyonu; profil ve alan verilerini okuma, eksikleri belirleme, kaynakları çağırma, AI sınıflandırma, filtre kararı ve SSE ilerleme mesajları. |
| `crawlora-images.js` | Crawlora IMDb başlığına bağlı still-frame toplama ve kaynak eşleştirme kontrolleri. |
| `visual-analysis.js` | Görsel örneklerin çok modlu AI ile analiz edilmesi ve görsel profilinin kaydedilmesi. Metin profiliyle aynı veri kümesi değildir. |
| `config.js` | Yönetim panelinden okunup değiştirilebilen sistem yapılandırmaları, filtre açıklamaları ve statik seçeneklerin sunulması. |
| `cors.js` | İzin verilen origin listesi ve merkezi CORS başlıkları. |
| `migrations/` | Sıralı Turso SQL şema/veri dönüşümü dosyaları. Uygulanmış migration dosyaları yeniden yazılmaz. |
| `scripts/turso-migrate.mjs` | Migration dosyalarının veritabanı üzerinde durum/uygulama kontrolü. |
| `.github/workflows/` | Kod doğrulama, migration ve diğer otomasyon iş akışları. |
| `vercel.json` | Vercel build/route/fonksiyon yapılandırması. |
| `wrangler.json` | Cloudflare test Worker yapılandırması ve Cron tetikleyicisi. |

### 3.2. Frontend deposu

Frontend, kök dizinde statik dosyalardan oluşur. `index.html` script yükleme sırasını belirler. Script etiketleri `defer` kullansa da HTML'deki sıraları korunmalıdır; dosyalar global fonksiyon ve değişkenler üzerinden birbirine bağlıdır.

| Dosya | Sorumluluk |
|---|---|
| `index.html` | Sayfa iskeleti, filtre kontrolleri, form elemanları, sayfa boyutu ve script yükleme sırası. HTML input `min/max/step`, `maxlength` değerleri backend doğrulamasından bağımsız UI sınırlarıdır. |
| `styles.css` | Sayfa görünümü, kartlar, paneller, filtre kontrolleri, mobil düzen ve durum stilleri. |
| `app-priorities.js` | Dil/ülke/şirket/kişi gibi seçeneklerin öncelik sıraları ve sabit yardımcı kataloglar. |
| `app-defs.js` | API adresi, arama sabitleri, yardımcı fonksiyonlar, filtreleri toplama, TMDB Discover parametrelerini oluşturma ve araştırma isteği gönderme. |
| `app-taxonomy.subgenres.js` | Alt tür UI kataloğu. |
| `app-taxonomy.tropes.js` | Trope UI kataloğu. |
| `app-taxonomy.themes.js` | Tema UI kataloğu. |
| `app-taxonomy.js` | Taksonomi kataloglarını ve TMDB keyword haritasını birleştiren katman. |
| `app-ms.js` | Çoklu seçim (multi-select), dinamik seçenek araması, debounce ve filtre seçimi davranışı. |
| `app-render.js` | Film kartları, kaynak bilgisi, detayların açılması, kart yenileme, görsel galeri ve lightbox. |
| `app-2.js` | Arama döngüsü, keyword/no-keyword havuzları, sonraki sonuçlar, ilerleme/şeffaflık raporu ve toplu kart yenileme. |
| `user-ui1.js` | Kayıt/giriş/oturum ve kullanıcı arayüzünün ilk bölümü. |
| `user-ui2.js` | Profil, şifre, hesap adı, ortak UI yardımcıları ve diğer kullanıcı UI modüllerine açılan `_internal` arayüzü. |
| `user-ui3.js` | Yönetici paneli, kart yönetimi ve yönetici işlemleri. `user-ui2.js` tarafından sunulan ortak yardımcıları kullanır. |
| `user-ui4.js` | Kullanıcı önerileri, görsel/renk analizine ilişkin arayüz ve ek etkileşimler. `user-ui2.js` ortak arayüzüne bağımlıdır. |
| `diagnostics.js` | Yönetici için teşhis paneli. |
| `bootcheck.js` | İsteğe bağlı açılan başlangıç/bağımlılık teşhisi; normal kullanımda otomatik çalıştırılmamalıdır. |

### 3.3. Frontend script sırası

Mevcut `index.html` içindeki sıra bir bağımlılık sözleşmesidir. Özellikle:

1. `app-priorities.js`
2. `app-defs.js`
3. Taksonomi veri dosyaları (`app-taxonomy.subgenres.js`, `app-taxonomy.tropes.js`, `app-taxonomy.themes.js`)
4. `app-taxonomy.js`
5. `app-ms.js`
6. `app-render.js`
7. `app-2.js`
8. `user-ui1.js` – `user-ui4.js`
9. `diagnostics.js`

Bir dosyayı bu sıranın dışına taşımak global değişkenlerin tanımlanmadan kullanılmasına, `UserUI._internal` veya taksonomi verisinin bulunamamasına neden olabilir. Yeni bir script eklenirse yükleme sırasını ve `defer` davranışını birlikte kontrol edin.

## 4. API istekleri ve rotalar

`index.js`, gelen isteği path ve HTTP methoduna göre ilgili modüle aktarır. DB gerektiren rotalar veritabanı bağlantısı yoksa işleme başlamadan `503` döndürür.

Aşağıdaki tablo, yönlendirici ve modüllerde görülen ana rota gruplarını özetler. Bir endpoint'e yeni parametre veya davranış eklemeden önce ilgili handler içindeki method, body, auth ve izin kontrollerini okuyun.

| Rota / grup | Method | İşlev / handler |
|---|---|---|
| `/health` | GET | Backend, model zincirleri ve servis anahtarı varlık durumunu raporlar. Secret değerlerini döndürmemelidir. |
| `/tmdb/*` | GET | TMDB proxy/route işlemleri (`sources.js`). |
| `/omdb` | GET | OMDb proxy işlemi. |
| `/image/thumbnail` | GET, OPTIONS | Vercel adaptöründe görseli WebP'ye dönüştürüp gerçek çıktı boyutunu 20 KiB altında doğrulama. |
| `/images` | GET | Filmle ilişkili görsel kaynaklarını toplama/normalize etme (`sources.js`). |
| `/visual/analyze` | POST | Oturum açmış kullanıcı için film görsel analizi. |
| `/movie/details` | POST | Film detay/metadata zenginleştirme (`research.js`). |
| `/research` | POST | Film araştırma ve filtreleme akışı; SSE (`text/event-stream`) döndürür. |
| `/llm-interactions` | POST | Araştırma akışıyla aynı handler'a yönlendirilen uyumluluk yolu. |
| `/auth/*` | GET/POST | Kayıt, giriş, çıkış, oturum, kurtarma ve şifre işlemleri (`auth.js`). |
| `/user/*` | GET/POST/PUT/DELETE | Profil, liste, puan, CSV, oy ve kullanıcı işlemleri (`users.js`). |
| `/movie/rating-stats/*` | GET | Film kullanıcı puanı istatistikleri (`users.js`). |
| `/movie/rating-users/*` | GET | Film puanı veren kullanıcılar (`users.js`). |
| `/social/*` | GET/POST/PUT/DELETE | Yorum, mesaj, öneri ve iletişim işlemleri (`social.js`). |
| `/admin/*` | GET/POST/PUT/DELETE | Yönetici işlemleri (`admin.js`) veya `index.js` içindeki özel yönetici uçları. |
| `/internal/run-admin-tasks` | POST | `TASK_RUNNER_SECRET` ile korunan, zamanlanmış görev kuyruğu tetikleyicisi. |
| `/static/options` | GET | Backend'in statik filtre seçenekleri. |
| `/metatake/locations` | GET | MetaTake konum seçenekleri. |
| `/filmmap/locations` | GET | FilmMap konum seçenekleri. |

### 4.1. Araştırma SSE protokolü

`/research` klasik tek JSON yanıtı değildir. Backend `TransformStream` üzerinden Server-Sent Events üretir. Mesajlar `data: <JSON>\n\n` biçimindedir. Frontend `app-defs.js` bu akışı okuyup `app-2.js` içindeki arama/ilerleme görünümünü besler.

Kodda kullanılan olay tipleri arasında `start`, `poolInfo`, `rule`, `step`, `progress`, `movie`, `done` ve `error` bulunabilir. Yeni olay eklerken hem backend üreticisini hem frontend tüketicisini birlikte güncelleyin. Bağlantı açık kaldığında heartbeat yorum satırı (`: ping`) gönderilir; bu satırlar JSON veri olayı değildir.

Araştırma handler'ı tek istekte en fazla 10 filmi işler. Frontend tarafındaki arama taraması daha geniş aday havuzundan sırayla küçük gruplar gönderir. Bu iki sınır birbirine karıştırılmamalıdır.

### 4.2. Kimlik doğrulama ve yetkilendirme

- Kullanıcı oturumu `auth.js` tarafından yönetilir; tarayıcı tarafında oturum cookie'si kullanılır.
- Oturum cookie'si HttpOnly olacak şekilde tasarlanmıştır; frontend'in cookie içeriğini JavaScript ile okuması beklenmez.
- Bazı yönetici çağrıları Bearer admin token veya kullanıcı oturumundaki yönetici/izin kontrolü üzerinden yetkilendirilebilir.
- `admin.js` içindeki yönetici ve özel izin listeleri API yetkisinin kaynağıdır; UI'da butonu gizlemek tek başına güvenlik değildir.
- Yeni endpoint'lerde oturum, admin ve özel izin gereksinimini handler seviyesinde de uygulayın.
- CORS, `cors.js` ve ana yönlendiricinin son yanıt katmanında yönetilir. Cookie kullanıldığı için wildcard origin kullanılmamalıdır.

## 5. Film arama ve tarama mantığı

### 5.1. Frontend arama hazırlığı

`app-defs.js` filtre formundaki değerleri tek bir filtre nesnesinde toplar ve TMDB Discover parametrelerine dönüştürür. Varsayılan sıralama `vote_average.desc` şeklindedir. `TARGET_COUNT`, `MAX_PAGE` ve `MAX_ITER` arama davranışının önemli sınırlarıdır; değiştirirken sonuç kalitesi, API çağrı sayısı ve süre üzerindeki etkisini değerlendirin.

### 5.2. İki aday havuzu

`app-2.js` keyword kullanan ve kullanmayan adayları iki havuz olarak tarayabilir:

- **Havuz A:** TMDB `with_keywords` parametresiyle eşleşen adaylar.
- **Havuz B:** TMDB `without_keywords` parametresiyle keyword dışlama koşuluna göre gelen adaylar.

Havuzlar birleştirilirken TMDB film ID'siyle tekrarlar ayıklanır. Bir havuzun hata vermesi diğer havuzun kullanılmasını engellememelidir. Havuz istatistikleri arama ilerleme/şeffaflık görünümüne aktarılır.

### 5.3. Tarama, filtre ve sonraki sonuçlar

1. Frontend filtreleri toplar.
2. TMDB Discover parametreleri hazırlanır.
3. Keyword/no-keyword adayları alınır ve birleştirilir.
4. Adaylar tekrar etmeyecek biçimde taranır.
5. Klasik metadata ve mevcut cache/profile bilgileri kullanılır.
6. Gereken alanlar `research.js` tarafından araştırılır veya zenginleştirilir.
7. `filters.js` filtreleri değerlendirir.
8. Eşleşen filmler sıralanıp kartlara aktarılır.
9. Sonraki sonuç isteği taramaya kaldığı yerden devam eder.

Tarama sırasında sayfa sayısı, iterasyon sayısı, aday havuzu ve araştırma batch sınırları birlikte çalışır. Birini artırmak her zaman daha fazla sonuç anlamına gelmez; TMDB sayfa sınırları, araştırma süresi, Vercel fonksiyon süresi ve dış servis limitleri de hesaba katılmalıdır.

## 6. Filtre motoru

Filtreleme mümkün olduğunca deterministik metadata üzerinden yapılır. Semantik alanlar gerektiğinde önceden araştırılmış film profili/alan kayıtları veya LLM değerlendirmeleriyle desteklenir.

### 6.1. Üç durumlu seçim

Çoklu seçim filtrelerinin temel davranışı:

- **Nötr:** Bu alan için kısıt yok.
- **Dahil et:** Seçilen değerlerden uygun eşleşme gerekir.
- **Hariç tut:** Seçilen değerler eşleşmemelidir.

Bir alanda hem dahil hem hariç seçim olduğunda çakışma politikası devreye girer. Frontend'deki çakışan filmleri dahil et kontrolü ve backend değerlendirmesi birbiriyle tutarlı kalmalıdır. UI değişikliği backend kuralını değiştirmez.

### 6.2. Dil alanları

`original_language` ile `spoken_languages` aynı alan değildir:

- `original_language`: TMDB'deki filmin orijinal dili.
- `spoken_languages`: Filmde konuşulan diller.

`languageOnlyOriginal` etkinse dil filtresi yalnızca orijinal dil üzerinden; değilse orijinal veya konuşulan diller üzerinden değerlendirilebilir. Bu ayrımı koruyun; OMDb `Language` alanını TMDB orijinal dilinin üzerine koşulsuz yazmayın.

### 6.3. Alan tanımları ve anlamsal filtreler

`fields.config.js` her film alanı için kaynak, TTL ve bazı durumlarda tercih edilen kaynak gibi bilgileri tanımlar. `research.js` bu tanımları kullanarak hangi alanların gerektiğini belirler. `filters.js` filtre imzası ve değerlendirme mantığını yürütür.

Yeni bir filtre alanı eklemek genellikle yalnızca HTML input eklemek değildir. Gerekli olabilecek değişiklikler:

1. `fields.config.js` alan tanımı ve alan grubu.
2. `filters.js` alanı gerekli kılan mantık ve karşılaştırma.
3. `research.js` alanı üreten/normalize eden işlem.
4. `config.js` filtre açıklaması veya statik seçenekler.
5. `taxonomy.config.js` ve ilgili taksonomi dosyaları (slug kataloğu gerekiyorsa).
6. Frontend `index.html`, `app-defs.js`, `app-ms.js`, `app-render.js` ve taksonomi dosyaları.
7. Gerekirse DB migration ve test.

### 6.4. AI kapalı modu

Frontend'de AI kullanımını kapatan seçenek, backend'e `useAI` durumunu aktarır. AI kapalıyken temel metadata ve deterministik eşleştirme yolları kullanılabilmelidir. AI gerektiren anlamsal alanlar için mevcut kayıt/cache yoksa sistem bu alanları AI açıkmış gibi sessizce üretmemelidir. `useWebResearch` ile `useAI` ayrı seçeneklerdir; birinin açık olması diğerinin otomatik açık olduğu anlamına gelmez.

## 7. Veri kaynakları ve zenginleştirme

| Kaynak | Kullanım |
|---|---|
| TMDB | Film arama, temel film kimliği, adlar, özet, tarih, poster, tür, ülke, orijinal/konuşulan diller, oy ve katalog metadata'sı. |
| OMDb | IMDb ID/puan/oy ve ek film metadata'sı. TMDB alanlarını gelişigüzel ezmek için kullanılmaz. |
| Tavily | Web araştırması ve kataloglarda bulunmayan bağlamsal bilgi arama. Sonuçlar doğrulanmadan kesin kabul edilmemelidir. |
| FilmMap | Çekim lokasyonlarıyla ilgili araştırma ve konum verisi. |
| MetaTake | Hikâyenin geçtiği yerler ve ilişkili film/anlatı bağlantıları gibi ek alanlar. |
| Wikidata | Orijinal eser, çekim yeri/ülkesi, ödül ve ilişkili yapılandırılmış veriler. |
| OpenSubtitles | Altyazı metninden diyalog yoğunluğu tahmini. |
| SubSource / SubDL | Altyazı yoğunluğu için alternatif kaynaklar. |
| Wikimedia Commons | Filmle ilişkili görsel kaynakları ve sahne görselleri. |
| TMDB Images | Backdrop ve diğer film görselleri. |
| Crawlora | IMDb başlığına bağlı still-frame/görsel toplama. |

### 7.1. Kaynak önceliği ve veri birleştirme

`enrich.js` TMDB film detaylarını alır; gerekli alanları günceller. OMDb ek doğrulama ve tamamlayıcı kaynak olarak kullanılır. Örneğin TMDB `original_language` mevcutsa OMDb `Language` alanı bunu ezmemelidir. Ülke verisinde TMDB ve OMDb bilgileri birleştirilebilir; kaynaklar arası farklılıklar veri kaybına yol açacak şekilde tek taraflı silinmemelidir.

`fields.config.js` kaynak/TTL tanımları alan bazında veri tazeliğini belirler. `db.js` bu alanların kaynak ve güncelleme bilgileriyle saklanmasını sağlar. Yeni bir veri kaynağı eklerken yalnızca API çağrısı yazmak yeterli değildir: alanın kaynağı, doğrulaması, normalizasyonu, cache TTL'si, hata davranışı ve kaynak açıklaması da ele alınmalıdır.

### 7.2. Altyazıdan diyalog yoğunluğu

Altyazı sağlayıcıları film süresiyle birlikte değerlendirilir. Metin uzunluğu için asgari karakter eşiği uygulanır. Kodda kullanılan normalize yaklaşım kabaca:

```text
density = clamp( (subtitle_character_count / runtime_minutes) / 10, 0, 100 )
```

Buna göre yaklaşık 1000 karakter/dakika %100 yoğunluğa karşılık gelir. Bu değer doğrudan konuşma süresinin ölçümü değildir; altyazı metni üzerinden yaklaşık bir göstergedir. Altyazı formatı, dosya boyutu, boş metin, dil ve runtime kontrolleri korunmalıdır.

## 8. Yapay zekâ altyapısı

### 8.1. Sağlayıcılar ve model zincirleri

`llm.js` Gemini ve Groq çağrılarını tek bir katmanda toplar. Model zincirleri ve varsayılan modeller bu dosyada tanımlanır; environment variable üzerinden override edilen model seçimi de burada ele alınır.

Kod tabanındaki model zincirleri:

- Gemini: `gemini-3.8-flash` → `gemini-3.7-flash` → `gemini-3.6-flash` → `gemini-3.5-flash-lite` → `gemini-3.1-flash-lite`
- Groq: `openai/gpt-oss-120b` → `openai/gpt-oss-20b`

Görsel analiz modülünde ayrıca görsel modele ilişkin kendi model/çağrı politikası bulunabilir. Metin LLM zincirini değiştirirken görsel analiz modelini otomatik olarak değiştirmeyin.

### 8.2. Fallback, bütçe ve kota koruması

`callLLMWithFallback()` uygun sağlayıcı/model zincirini yönetir. Kodda sağlayıcılar arasında zaman bütçesi paylaşımı, model/anahtar hata durumu, RPM kontrolü, in-flight lock, yeniden deneme/backoff ve çağrı telemetrisi bulunur.

Bir modeli veya sağlayıcıyı değiştirirken şu uyumlulukları doğrulayın:

- İstenen JSON çıktı şeması ve alan adları.
- Modelin desteklediği araç/arama modu.
- Maksimum çıktı token sayısı.
- Timeout ve toplam istek deadline'ı.
- Sağlayıcı TPM/RPM ve günlük kota limitleri.
- Hata sınıflandırması ve fallback sırası.
- Cache anahtarı ve prompt sürümü.

LLM başarısız olduğunda hatayı başarılı/boş veri gibi göstermeyin. Kaynak hata bilgisi ile geçerli ama boş analiz sonucu birbirinden ayrılmalıdır.

### 8.3. Prompt ve sonuç cache'i

Prompt şablonları `config.js`/`llm.js` üzerinden yönetilir ve değişikliklerinde prompt cache invalidation dikkate alınır. DB tarafında model çağrıları, model/sağlayıcı ve kullanım telemetrisi tutulur. Analiz sonucu cache'inde film kimliği, alan, model/prompt sürümü, kaynak ve zaman bilgileri birbirinden ayırt edilebilir olmalıdır.

AI prompt çıktısında yeni alan eklemek, `fields.config.js`, `research.js` normalizasyonu, filtre değerlendirmesi, frontend render ve gerekirse migration ile birlikte ele alınmalıdır.

## 9. Görsel toplama ve görsel analiz

### 9.1. Görsel toplama

`/images` rotası `sources.js` üzerinden filmle ilişkili görselleri toplar. TMDB backdrops, Wikimedia/Wikidata görselleri ve ilgili kaynaklar normalize edilir, yinelenenler ayıklanır ve temsilî örnekler seçilir. `crawlora-images.js`, IMDb başlık kimliği üzerinden Crawlora still-frame uç noktasını kullanır; görselin istenen IMDb başlığına ait olduğuna ilişkin kontrolleri korur.

Görselin galeriye eklenmesi, görselin AI tarafından analiz edildiğini veya analiz sonucunun DB'ye kaydedildiğini göstermez. Toplama, saklama ve analiz ayrı aşamalardır.

### 9.2. 20 KiB küçük görsel politikası

`api/worker.js` `/image/thumbnail` yolunda kaynak host allowlist kontrolü yapar, görseli `sharp` ile WebP'ye dönüştürür ve gerçek çıktı byte sayısını kontrol eder. 20 KiB sınırının altına indirilemeyen görsel için orijinal dosyayı geri döndürmek yerine hata yanıtı verilir. Bu sınırın korunması için yalnızca genişlik/kalite parametrelerine bakmayın; gerçek dönüştürülmüş çıktı boyutunu doğrulayın.

Görsel kaynağı allowlist'i güvenlik sınırıdır. Yeni host eklemeden önce HTTPS, yönlendirme hedefi, SSRF riski ve dosya türü doğrulamasını değerlendirin.

### 9.3. Görsel analiz

`visual-analysis.js`, seçilen film karelerini çok modlu modele göndererek yalnızca görüntüde doğrudan gözlenebilen özellikleri sınıflandırır. Örnek alanlar:

- Gündüz/gece/alacakaranlık.
- İç/dış mekân.
- Renkli/siyah-beyaz/sepya.
- Kamera açısı, kadraj, kompozisyon, perspektif, alan derinliği ve ışık.
- Görsel stil ve tekrarlayan teknik görsel özellikler.

Tek bir sabit kareden kamera hareketi gibi zamansal özellikler çıkarılmamalıdır. Geçersiz kareler ve bilinmeyen değerler oranların paydasına yanlışlıkla eklenmemelidir.

Görsel analiz sonucu ayrı visual profile yapısında tutulur. `research.js` uygun analiz tamamlandığında görsel kanıtı metin profilinin filtreleme görünümüne kontrollü olarak ekleyebilir. Görsel alanlar metin LLM alanlarını doğrudan ezmemelidir.

## 10. Veritabanı ve veri modeli

### 10.1. Turso / libSQL

Kalıcı veri Turso üzerinde tutulur. Backend modülleri doğrudan bağlantı ayrıntılarına bağımlı olmamalı; `env.DB` üzerinden ortak libSQL/D1 benzeri `prepare().bind().first()/all()/run()` arayüzünü kullanmalıdır.

Test ortamı için Vercel environment variable'ları:

- `TEST_TURSO_DATABASE_URL`
- `TEST_TURSO_AUTH_TOKEN`

Canlı ortamın değişken adları ve değerleri ayrı tutulur. Test isteği yanlışlıkla canlı veritabanına bağlanmamalıdır. DB adaptörü değiştirilecekse hem Node/Vercel hem Worker uyumlu adaptörleri ve transaction/batch davranışını inceleyin.

### 10.2. Veri katmanları

DB erişim fonksiyonları `db.js` içindedir. Temel veri katmanları:

- Film profili: film kimliği ve ortak temel metadata.
- Film alanları: alan bazlı değer, kaynak, güncelleme zamanı ve geçerlilik bilgisi.
- Filtre verdict/cache: filtre imzasına göre film eşleşme kararı.
- LLM telemetrisi ve RPM sayaçları.
- Başarısız/soğutmaya alınmış API anahtarları.
- FilmMap / MetaTake gibi kaynak cache'leri.
- Görsel profiller ve saklanan görsel örnekleri.
- Kullanıcı, oturum, izin, listeler, puanlar ve oylar.
- Admin görev kuyruğu, CSV içe aktarma işleri ve yönetim denetim kayıtları.

Alan bazlı saklama, bütün film profilinin tek TTL ile silinmesi şeklinde düşünülmemelidir. Örneğin watch-provider gibi sık değişen alanlar daha kısa TTL'ye sahip olabilir. Kaynak tazeliği `fields.config.js` tanımlarından okunur.

### 10.3. Migration kuralları

`migrations/` içindeki dosyalar sıralı ve kalıcı şema geçmişidir.

- Uygulanmış migration dosyasını geriye dönük değiştirmeyin.
- Yeni şema değişikliğini yeni numaralı migration dosyasıyla ekleyin.
- Test veritabanında migration öncesi/sonrası şema ve veri bütünlüğünü doğrulayın.
- Büyük veri dönüşümlerini, indeksleri, unique constraint'leri ve tekrar çalıştırılabilirliği ayrıca kontrol edin.
- `scripts/turso-migrate.mjs` ve ilgili GitHub Actions workflow'unu kullanın.
- D1 için kalmış eski migration/workflow dosyalarını Turso migration süreciyle karıştırmayın; aktif DB Turso'dur.

**Sürüm numaraları birbirinden farklıdır:** Migration dosya numarası, `fields.config.js` içindeki `SCHEMA_VERSION` ve `taxonomy.config.js` içindeki `TAXONOMY_VERSION` aynı sürüm sistemi değildir. `SCHEMA_VERSION` filtre verdict imzasının/semantik alan tanımının cache geçerliliğinde kullanılır; DB migration numarası yerine geçmez. Taksonomi değişiklikleri ayrıca taksonomi sürümüyle yönetilir.

## 11. Kullanıcı, liste ve puanlama modeli

`users.js` kullanıcıya ait film işlemlerini yürütür. Normal film listesi tipleri:

- `watched`: İzlenen.
- `want`: İzlenmek istenen.
- `wont`: İzlenmeyecek.

Kullanıcı puanlaması normal listelerden ayrı tutulabilir. `rating_only` davranışı, bir filme puan verilmesinin filmi otomatik olarak `watched`, `want` veya `wont` listesine eklemek zorunda olmamasını sağlar. Liste ekleme/silme ve puan güncelleme yollarında bu ayrımı koruyun.

CSV içe aktarma işlemleri kullanıcı listesi tiplerini doğrular. Büyük içe aktarmalarda resumable/chunk tabanlı import uç noktaları vardır; `csv-import/start`, `chunk`, `status`, `stop` ve `cancel` akışları birlikte çalışır. CSV import davranışını değiştirirken tek seferlik import ve parçalı import yollarını ayrı ayrı test edin.

Kullanıcı puanı istatistikleri için kısa süreli cache kullanılır ve puan/listeler değiştiğinde ilgili cache anahtarları geçersiz kılınmalıdır.

## 12. Güvenlik, CORS ve secret yönetimi

### 12.1. Secret ilkesi

Aşağıdaki anahtarlar yalnızca ilgili backend ortamının Vercel/Cloudflare secret veya environment variable alanlarında tutulmalıdır:

- `TMDB_API_KEY` ve ek TMDB anahtarları.
- `OMDB_API_KEY` ve ek OMDb anahtarları.
- `TAVILY_API_KEY`, `TAVILY_API_KEY_2`, `TAVILY_API_KEY_3`.
- `GEMINI_API_KEY*`, `GROQ_API_KEY_*`.
- `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN` ve test karşılıkları.
- `CRAWLORA_API_KEY`.
- `OPENSUBTITLES_API_KEY`, kullanıcı adı ve parola.
- `SUBSOURCE_API_KEY`, `SUBDL_API_KEY`.
- `ADMIN_TOKEN`, `ADMIN_SETUP_KEY`, `TURNSTILE_SECRET_KEY`.
- `TASK_RUNNER_SECRET`, `VERCEL_TASK_RUNNER_URL`.
- Gereken dış servis erişim tokenları (ör. `HF_TOKEN`).

Bu liste kodda kullanılan değişken adlarını tanımlar; bütün servislerin her ortamda zorunlu olduğu anlamına gelmez. Hangi anahtarın hangi endpoint için gerektiğini ilgili modülün `env.*` erişimlerinden doğrulayın.

**Yasak:** Gerçek anahtarları README'ye, issue/PR açıklamasına, frontend JavaScript'e, HTML'e, commit'e veya hata loguna yazmayın. `/health` gibi teşhis yanıtları yalnızca anahtarın var/yok durumunu göstermeli, değerini göstermemelidir.

### 12.2. CORS ve cookie

`cors.js` izin verilen origin listesini merkezi olarak uygular. Cookie tabanlı oturumda `Access-Control-Allow-Origin: *` kullanılamaz; origin açıkça allowlist içinde olmalı ve credential başlığı buna göre verilmelidir.

Frontend origin'i değişirse:

1. Backend `cors.js` allowlist'ini güncelleyin.
2. Vercel thumbnail handler `api/worker.js` de aynı `settings.js` allowlist'ini kullanır.
3. Cookie `SameSite`, `Secure`, `HttpOnly`, credentials ve frontend `fetch(..., { credentials: ... })` davranışını test edin.
4. Yeni origin'i test ve canlı listelerine yanlışlıkla karıştırmayın.

### 12.3. Girdi sınırları

Body boyutu, metin uzunluğu, CSV boyutu, sayfa boyutu, resim host allowlist'i, yönlendirme sayısı ve kullanıcı başına rate limit kontrolleri güvenlik ve kaynak tüketimi sınırlarıdır. Bunları yalnızca frontend'de uygulamak yeterli değildir; backend kontrolü de bulunmalıdır.

## 13. Yapılandırma: ayar, algoritma ve taksonomi ayrımı

Backend çalışma ayarlarının merkezi kaynağı kök dizindeki `settings.js`, tarayıcı arayüzü ayarlarının merkezi kaynağı frontend deposundaki `options.js` dosyasıdır. Backend ES Modules kullanır ve modüller `import SETTINGS from "./settings.js"` ile ayarları alır. Vercel giriş dosyası `api/worker.js`, kök ayar dosyasını `../settings.js` yoluyla kullanır. Frontend `index.html`, `options.js` dosyasını diğer `defer` scriptlerinden önce yükler; ardından `window.FILM_OPTIONS` kullanılabilir.

Merkezi ayarları kullanan başlıca backend modülleri: `auth.js`, `cors.js`, `social.js`, `llm.js`, `research.js`, `sources.js`, `fields.config.js`, `visual-analysis.js`, `crawlora-images.js`, `db.js`, `users.js`, `filters.js`, `pagination.js`, `index.js` ve `api/worker.js`. Frontend tarafında `app-defs.js`, `app-render.js`, `app-ms.js`, `diagnostics.js`, `user-ui1.js`, `user-ui2.js` ve `options.js` merkezi seçenekleri kullanır.

Bu entegrasyon, bütün sayısal sabitlerin ve algoritmik eşiklerin otomatik olarak ayara taşındığı anlamına gelmez. Yeni bir ayar eklerken hem tanım dosyasını hem de gerçek kullanım yerlerini güncelleyin; yalnızca config içine yeni anahtar eklemek davranışı değiştirmez. API anahtarları, parolalar, token'lar ve DB kimlik bilgileri `settings.js`/`options.js` içine konulmaz; Vercel environment variables içinde tutulur.

Ayarları üç sınıfta değerlendirin:

1. **Operasyonel ayarlar:** timeout, retry, batch, concurrency, cache TTL, rate limit, byte/token sınırı, sayfalama ve kilit süresi. Bunlar merkezi yapılandırmaya adaydır.
2. **Ürün/UI seçenekleri:** HTML input sınırları, select seçenekleri, varsayılan filtreler, sayfa boyutu, görünür öğe sayısı ve arayüz zamanlamaları. Frontend yapılandırmasına adaydır; backend doğrulaması yine gereklidir.
3. **İş mantığı/taksonomi/veri sözlüğü:** film alanlarının anlamı, slug listeleri, tür/trope/theme katalogları, izin adları, migration numaraları, DB tablo/sütun adları ve algoritmanın matematiksel kuralları. Bunları kullanıcı ayarı gibi dışarı taşımayın.

Bir sabiti merkezi ayara taşımadan önce tüm kullanım yerlerini arayın. Tek bir değer birden fazla modülde kopyalanmışsa hepsinin aynı yapılandırmayı okuduğunu doğrulayın. Ayar taşınırken varsayılan davranış değişmemelidir.


### 12.2. Tavily anahtar dağıtımı ve rate limit

Tavily aramaları `tavily-manager.js` üzerinden yürütülür. Anahtarlar yalnızca backend environment variable alanından okunur:
`TAVILY_API_KEY`, `TAVILY_API_KEY_2`, `TAVILY_API_KEY_3`.

- Yeni sorgular anahtarlar arasında round-robin dağıtılır.
- Her anahtar için ayrı, süreç belleğinde tutulan istek penceresi ve minimum istek aralığı uygulanır.
- HTTP 429 yanıtında `Retry-After` dikkate alınır; sorgu başka kullanılabilir anahtara aktarılır.
- Yetkilendirme ve kredi/kota hataları ilgili anahtarı farklı sürelerle geçici beklemeye alır.
- Özel izleme kaynağı aramalarındaki iki sorgu paralel dağıtılır; boş sonuç dönen sorgu diğer kullanılabilir anahtarla yeniden denenebilir.
- Sonuçlar URL üzerinden tekilleştirilir; başarısız sorgular ayrı raporlanır.
- `/health` yanıtındaki `tavilyHealth` yalnızca anahtar kimliklerini (tavily_1/2/3), sayaçları ve bekleme sürelerini gösterir; secret değerleri göstermez.

**Dağıtım sınırı:** Vercel'in farklı Function instance'ları süreç belleğini paylaşmaz. Bu nedenle mevcut sayaçlar her sıcak instance için koruyucu soft-limit'tir; hesap genelinde kesin RPM garantisi vermez. Kesin global limit gerekiyorsa aynı sayaçlar atomik Redis/Turso tabanlı ortak bir limiter'a taşınmalıdır. `maxRequestsPerMinutePerKey` varsayılanı 80'dir; hesap planının gerçek limiti doğrulanmadan yükseltilmemelidir.

## 14. Geliştirme ve doğrulama akışı

### 14.1. Kod değişikliği öncesi

1. Backend ve frontend depolarının `main` dalındaki güncel dosyalarını ayrı ayrı inceleyin.
2. İlgili endpoint'in frontend çağrısını, backend route yönlendirmesini ve handler'ını birlikte takip edin.
3. Alan/filtre değişikliğinde `fields.config.js`, `filters.js`, `research.js`, `config.js` ve taksonomi dosyalarını birlikte kontrol edin.
4. UI değişikliğinde HTML kontrolü, JS değer toplama, API payload'ı ve kart render zincirini kontrol edin.
5. DB değişikliğinde mevcut migration geçmişini ve ilgili sorguları inceleyin.
6. Test ve canlı URL/secret/DB değerlerinin karışmadığını doğrulayın.

### 14.2. Backend kontrolleri

Backend deposunda Node.js 22+ kullanın:

```bash
npm install
node --check index.js
node --check api/worker.js
node --check research.js
node --check sources.js
node --check llm.js
```

Değişiklikten etkilenen bütün `.js` / `.mjs` dosyalarında syntax kontrolü yapın. `package.json` ve `vercel.json` JSON olarak parse edilebilir olmalıdır. GitHub Actions içindeki backend validation/CI workflow'ları da kontrol edin.

### 14.3. Frontend kontrolleri

Frontend statik olduğu için HTML/CSS/JS dosyaları tarayıcıda çalışır. Değişiklikten sonra:

- Script yükleme sırasını koruyun.
- Tarayıcı Console'da `ReferenceError`, `SyntaxError` ve yüklenmeyen dosya hatalarını kontrol edin.
- Network panelinde API base URL'sinin test backend olduğunu doğrulayın.
- Cookie ile giriş, CORS ve credential davranışını test edin.
- Mobil genişlikte filtre paneli, multi-select, kart ve modal davranışını kontrol edin.
- `index.html` CSP değişirse inline script hash'lerini ve gerekli kaynak hostlarını yeniden değerlendirin.

### 14.4. API test sırası

En azından aşağıdaki akışlar test edilmelidir:

1. `/health` ve Vercel route check.
2. Oturum açma, `/auth/me`, çıkış ve cookie davranışı.
3. TMDB arama ve film detayları.
4. Normal filtreler, dahil/hariç ve çakışma davranışı.
5. AI açık ve AI kapalı arama.
6. Web araştırması açık/kapalı akış.
7. Sonraki sonuçlar ve SSE progress/error/done olayları.
8. Film listesi ekleme/silme, rating-only ve kullanıcı puanı.
9. CSV içe aktarma (küçük ve parçalı büyük dosya).
10. Görsel toplama, thumbnail byte doğrulaması ve görsel analiz (ayrı ayrı).
11. Yönetici yetkileri, özel izinler, rate limit ve görev kuyruğu.
12. Turso migration/şema ve test DB ayrımı.

## 15. Dağıtım ve ortam değişkenleri

### 15.1. Backend

Test backend Vercel projesi `film-proxy-test` üzerinden çalışır. `vercel.json` `api/worker.js` dosyasını Node.js function olarak tanımlar ve istek yollarını bu fonksiyona yönlendirir. Node runtime sürümü `package.json` içindeki `engines` ile uyumlu tutulmalıdır.

Backend değişikliklerinin Vercel'e ulaşması için GitHub bağlantısı ve ilgili Vercel proje/branch ayarları kontrol edilmelidir. Bir commit'in GitHub'a gitmesi, yanlış Vercel projesine veya yanlış branch'e deploy edilmediğini tek başına kanıtlamaz.

### 15.2. Frontend

Frontend'in kaynak deposu `disfilm.github.io`'dur. HTML, CSS ve JS değişiklikleri bu depoda yapılır. Frontend'deki API adresi test backend'i göstermelidir; canlıya geçişte API URL ve CORS origin listeleri birlikte değiştirilmelidir.

### 15.3. Cloudflare Cron

Cron yalnızca zamanlanmış görev tetikleme içindir. `VERCEL_TASK_RUNNER_URL` test Vercel backend'indeki `/internal/run-admin-tasks` yolunu göstermeli, `TASK_RUNNER_SECRET` Vercel ve Cron tarafında aynı secret olmalıdır. Bu değerler loglarda açıkça yazdırılmamalıdır.

## 16. Hata ayıklama rehberi

| Belirti | İlk kontrol edilecek yerler |
|---|---|
| Frontend API isteği CORS hatası veriyor | `cors.js`, `api/worker.js` thumbnail CORS listesi, gerçek `Origin`, cookie credentials ve frontend API_BASE. |
| `/health` çalışıyor ama DB isteyen endpoint 503 veriyor | Vercel test Turso URL/token env değerleri, adapter kurulumu, DB erişim logları. |
| Arama başlıyor ama ilerleme gelmiyor | `/research` SSE yanıtı, heartbeat, `app-defs.js` stream parser, `app-2.js` event handler. |
| Film kartı kaynak bilgisi eksik | `fields.config.js` alan kaynağı/TTL, `research.js` alan üretimi, `enrich.js` kaynak zenginleştirme ve `app-render.js` kaynak gösterimi. |
| LLM çağrısı yapılmıyor | `useAI`, alan gereksinimi, cache/verdict durumu, model zinciri, dead-key kaydı, RPM/TPM ve deadline. |
| LLM yanıtı parse edilemiyor | Prompt JSON şeması, model çıktı sınırı, JSON çıkarımı/normalizasyonu ve beklenen field slug'ları. |
| Görsel galeride var ama analiz yok | Görsel toplama (`/images`) ile analiz (`/visual/analyze`) aşamalarını ayrı test edin; visual profile status ve DB kaydını kontrol edin. |
| Thumbnail 20 KiB altında değil | `api/worker.js` gerçek WebP çıktı boyutu, kalite/genişlik denemeleri, kaynak formatı ve host izin listesi. Orijinal görsel fallback'i eklemeyin. |
| Kullanıcı puanı listeyi etkiliyor | `users.js` normal listeler ile `rating_only` ayrımı, membership/count sorguları ve cache invalidation. |
| Zamanlanmış admin işleri ilerlemiyor | Cloudflare Cron tetikleme, `VERCEL_TASK_RUNNER_URL`, iki taraftaki `TASK_RUNNER_SECRET`, Vercel `/internal/run-admin-tasks` logları ve Turso görev kuyruğu. |

## 17. Kod değişikliği yapacaklar için kritik kurallar

- Önce mevcut kodu okuyun; eski README açıklamasını veya eski patch notlarını gerçek uygulama davranışı kabul etmeyin.
- Backend ve frontend ayrı depolardır. Aynı alanın iki taraftaki karşılığını birlikte güncelleyin.
- `index.js` route yönlendirmesi ile modül handler'ı birbirinden ayrı sorumluluklardır.
- `worker-core.js` re-export dosyasıdır; iş mantığını oraya kopyalamayın.
- `fields.config.js` ile `taxonomy.config.js` aynı işlevi görmez.
- `SCHEMA_VERSION`, `TAXONOMY_VERSION` ve migration numarası birbirinin yerine kullanılamaz.
- Kaynak değeri, kaynak adı, confidence, updated_at ve TTL alanlarının tutarlılığını bozmayın.
- TMDB orijinal dilini OMDb veya başka kaynakla koşulsuz ezmeyin.
- Metin analiz alanlarıyla görsel analiz alanlarını birbirine karıştırmayın.
- Normal kullanıcı listeleriyle `rating_only` puan kayıtlarını karıştırmayın.
- Filtre UI'sında seçeneği gizlemek backend güvenlik/filtre doğrulaması yerine geçmez.
- SSE event formatını değiştirirken frontend parser'ını da güncelleyin.
- Test kodunda canlı secret veya canlı Turso kullanmayın.
- Uygulanmış migration dosyasını değiştirmeyin; yeni migration ekleyin.
- Sabitleri merkezi ayara taşırken tüm kullanım yerlerini arayın ve varsayılan davranışı koruyun.
- API anahtarlarını, tokenları, kullanıcı verilerini veya parola/oturum bilgilerini loglamayın.

## 18. Kaynak doğruluğu ve belgenin bakımı

Bu README, backend deposundaki `api/worker.js`, `index.js`, `worker-core.js`, `vercel.json`, `package.json`, araştırma/kaynak/LLM/DB/kullanıcı modülleri ile ayrı frontend deposundaki `index.html` ve JavaScript dosyalarının birlikte okunmasına göre hazırlanmıştır.

Kod değiştiğinde README'deki şu bölümleri aynı PR/commit içinde gözden geçirin:

- Yeni/değişen API route'ları: Bölüm 4.
- Modül veya dosya ekleme/silme: Bölüm 3.
- Arama ve filtre davranışı: Bölüm 5–6.
- Yeni veri kaynağı/model/görsel sağlayıcısı: Bölüm 7–9.
- DB tablo veya migration değişikliği: Bölüm 10–11.
- Secret/CORS/auth değişikliği: Bölüm 12.
- Deployment, Cron veya ortam değişikliği: Bölüm 15.

README mimari rehberdir; runtime config, migration, API sözleşmesi veya taksonomi dosyalarının yerine geçmez. Herhangi bir çelişkide önce ilgili branch'teki çalışan kaynak kodunu, Vercel yapılandırmasını ve migration geçmişini doğrulayın; belgeyi kodla aynı commit içinde güncelleyin.


## MDBList entegrasyonu

`mdblist.js`, MDBList API istemcisidir. Kimlik bilgileri yalnızca Vercel environment variables içinden okunur: `MDBL_API_KEY_1`, `MDBL_API_KEY_2`, `MDBL_API_KEY_3`. Her hesap için günlük/kısa pencere istek rezervasyonu Turso'da atomik yapılır; API'nin `X-RateLimit-*` ve `Retry-After` başlıkları da kaydedilir. 429 yanıtında ilgili hesap sağlayıcının bildirdiği bekleme/reset zamanına göre cooldown'a alınır; yetki hatasında daha uzun süre bekletilir. Yerel koruyucu limitler varsayılan olarak hesap başına 900 istek/gün ve 900 okuma/5 dakika olacak şekilde ayarlanmıştır. MDBList kotası API anahtarı başına değil hesap başınadır; aynı MDBList hesabına ait birden fazla anahtar bağımsız kota havuzu oluşturmaz. Üç havuzun gerçekten bağımsız olması için üç anahtarın üç ayrı MDBList hesabına ait olması gerekir. Diğer hesap havuzları bağımsız çalışmaya devam eder.

MDBList yanıtı `movie_profiles.data_json` içinde `mdblist` nesnesi altında kaynak kimliği, sayısal değer, sınıflandırma ve alınma zamanı korunarak saklanır. OMDb Rotten Tomatoes ve Metascore değerleri `omdb_ratings` altında ayrıca tutulur; Popcornmeter/User Score OMDb'den türetilmez. Ortak filtreler aynı ölçüt için mevcut kaynak değerlerinden en az biri aralıkla eşleştiğinde filmi kabul eder; eksik değer sıfır sayılmaz. TMDB credits.cast toplamı `actor_count` olarak sınırlı kart oyuncu listesinden bağımsız kaydedilir. TMDB ve MDBList anahtar kelimeleri normalize edilerek birleştirilir.

Parents Guide alanları `mdblist.parents_guide` içinde IMDb, Common Sense Media, community votes ve AI estimates alt anahtarlarıyla ayrılır. AI estimates resmî kaynak gibi yorumlanmaz. MDBList puanları ortak bir puana indirgenmez. Trakt ve RogerEbert kartta gösterilir, filtrelenmez.

Migration sırası: `0053_mdblist_account_state.sql`, `0054_mdblist_worker_leases.sql`, `0055_mdblist_source_snapshots.sql`, `0056_mdblist_snapshot_data_version.sql`. `mdblist_worker_leases` yalnızca hesap başına eşzamanlı worker sayısını birden fazla Vercel invocation'ında sınırlayan lease tablosudur; ikinci bir iş kuyruğu değildir. Asıl iş kuyruğu mevcut `admin_tasks` ve `admin_task_items` tablolarıdır. `mdblist_source_snapshots`, normalize edilmiş alanları ve ham MDBList yanıtını kaynak/alan bazında ayrı saklar; ham yanıt `movie_profiles.data_json` içine ikinci kez kopyalanmaz. `data_version` sütunu her snapshot payload biçiminin sürümünü belirtir; mevcut kayıtlar 1 olarak başlatılır.

Kaynak sunumu: ana sayfa altında ortalanmış Veri Kaynakları ve Veri Analiz Kaynakları bölümleri bulunur. Logo genişliği 28,35 CSS pikselidir; her görselin özgün en-boy oranı korunur. TMDB, IMDb, Wikidata, Wikimedia Commons, OpenSubtitles, SubSource, Gemini ve Tavily görselleri kaynaklarının sağladığı/resmî dosya bağlantılarından yüklenir. OMDb için resmî logo bulunmadığından ana sayfasındaki OMDb API yazı işareti kullanılır. MDBList, SubDL, Crawlora, Movie Scene Map, MetaTake ve Groq için sağlanan özgün SVG tasarımları kullanılır. Logo yüklenemediğinde görsel, erişilebilir kaynak adı metniyle değiştirilir; sahte logo üretilmez. Logo gösterimi API entegrasyonu kanıtı değildir.

### Kaynak sınıflandırması
- **Doğrudan API entegrasyonları:** TMDB, OMDb, Wikidata, Wikimedia Commons, OpenSubtitles, SubSource, SubDL, Crawlora, FilmMap/MovieSceneMap, MetaTake ve MDBList.
- **MDBList üzerinden sağlanan üçüncü taraf verileri:** MDBList yanıtında mevcutsa IMDb Parents Guide, Common Sense Media, topluluk oyları ve AI tahminleri; IMDb/TMDB/Rotten Tomatoes/Metacritic/Trakt/Letterboxd/RogerEbert/MyAnimeList puanları ve MDBList puanı. Rotten Tomatoes ve Metacritic'e doğrudan API isteği yapılmaz. OMDb'nin kendi Rotten Tomatoes ve Metascore değerleri OMDb kaynağı olarak ayrıca saklanır.
- **Yalnızca logo olarak listelenen kaynak:** IMDb. Ana sayfa logosu doğrudan API entegrasyonu anlamına gelmez.


### Toplu görev oluşturma ve izleme

`POST /admin/bulk/task` isteğinde `{"taskType":"mdblist_enrich","limit":5000}` gönderilerek en eski/güncel olmayan profiller MDBList kuyruğuna alınır. Belirli filmler için `movieIds:[278, 680]`, zorunlu yenileme için `force:true` kullanılabilir. Aynı anda kuyrukta olan filmler tekrar eklenmez; TTL süresi dolmamış profiller varsayılan olarak atlanır. Oluşan `taskId`, `GET /admin/bulk/task/{taskId}` ile izlenir. `GET /admin/mdblist-status` hesap bazında yerel sayaçları, sağlayıcı kalan günlük kotasını ve bekleme zamanını gösterir.

İşçi havuzu ayarları `settings.js` içindeki `workerConcurrencyPerAccount`, `workerItemsPerInvocation`, `workerLeaseSeconds` ve `taskMaxAttempts` alanlarıdır. Varsayılan olarak her hesapta bir worker, çağrı başına hesap başına en fazla üç öğe çalışır. Cloudflare Cron aynı Vercel endpoint'ini tetiklemeyi sürdürür.

**Canlı yanıt doğrulaması:** Parents Guide, topluluk/AI tahminleri, değerlendirmeler, ödül ayrıntıları ve bazı yayın/format alanları yalnızca MDBList API yanıtında gerçekten bulunuyorsa kaydedilir. Build ortamında Vercel secret'larına erişilmediği için bu alanların üç gerçek hesapla canlı doğrulaması dağıtım sonrası `mdblist-test.html` ve örnek film testiyle yapılmalıdır.


### MDBList snapshot saklama ve yayın tarihleri (4. yama)
`mdblist_source_snapshots` tablosundaki kayıtlar, mevcut `processAdminTaskQueue` çalışmasının sonunda temizlenir. Saklama süresi `settings.js` içindeki `retention.fieldDays.mdblist` değerinden alınır (varsayılan 30 gün); tek çağrıda en fazla `retention.mdblistSnapshotCleanupBatchSize` satır silinir. Temizlik hatası görev kuyruğunun çalışmasını durdurmaz. MDBList `release_dates.digital` ve `release_dates.physical` değerleri `movie_profiles` içindeki kaynak ayrımlı `mdblist` nesnesinden kart detaylarına yansıtılır.


### TMDB ve OMDb anahtar havuzları (karma yama)

`TMDB_API_KEY`, `_2`, `_3` ile `OMDB_API_KEY`, `_2`, `_3` aynı sağlayıcı içinde round-robin sırayla kullanılır. 401 anahtarı sağlayıcıya özgü cooldown'a, 429 anahtarı `Retry-After` başlığına (saniye veya HTTP tarihi) göre bekletilir. Ağ/timeout ve 5xx hatalarında anahtar kısa süreli bekletilerek havuzdaki diğer anahtar denenir; geçersiz istek veya OMDb'nin normal `Response: False` yanıtı başka anahtarla gereksiz yere tekrarlanmaz. Anahtar kümesi çalışma sırasında değişirse yerel rotasyon durumu yeni kümeye göre sıfırlanır. `getKeyHealth()` her anahtarın geçici bekleme durumunu yönetim tanılamasına ekler.

Bu TMDB/OMDb sağlık durumu Vercel çalışan örneğinin belleğindedir; farklı Vercel instance'ları arasında ortak kota/lease değildir ve sağlayıcı kotasını artırmaz. TMDB ve OMDb limitleri kendi sağlayıcı kurallarına göre uygulanmalıdır. MDBList'in üç ayrı hesap için Turso'da tutulan kalıcı kota/worker havuzuna dokunulmamıştır.

**Yorum verisi sınırı:** `mdblist.js`, MDBList API yanıtındaki `reviews` dizisini olduğu gibi aktarır. Uygulama ayrıca yerel bir kalite puanı/filtre eşiği uydurmaz; yalnızca MDBList'in döndürdüğü yorumlar kullanılır. Canlı API yanıtında alanın kapsamı doğrulanmadan tüm yorumların aynı kalite ölçütünden geçtiği iddia edilmemelidir.


### TMDB / OMDb ortak anahtar durumu ve MDBList yorum kalite eşiği

- `0057_provider_key_usage.sql` migrasyonu `provider_key_usage` tablosunu oluşturur. API anahtarlarının kendisi saklanmaz; yalnızca sağlayıcı adı, anahtar sırası, UTC dakika/gün kullanım sayacı, son HTTP durumu ve cooldown zamanı tutulur.
- TMDB ve OMDb istekleri, anahtar seçmeden önce Turso üzerinde atomik rezervasyon yapar. Aynı Turso veritabanına bağlı farklı Vercel örnekleri aynı sayaçları ve cooldown kayıtlarını görür. Turso'daki ortak round-robin imleci istekleri farklı Vercel örnekleri arasında da anahtar havuzuna dağıtır. Bir anahtar 401, 429 veya geçici ağ/5xx hatası verirse bekleme süresi ortak tabloya yazılır. `/health` ve `/admin/stats` yanıtları hem süreç içi hem de Turso'daki ortak anahtar durumunu raporlar.
- `settings.js` içindeki `sources.providerKeyState` bölümünden ortak durum takibi ve sağlayıcı başına dakika/gün yumuşak limitleri ayarlanır. Limit `0` ise kullanım sayılır ancak plan sınırı varsayılmadığı için otomatik kota kesmesi uygulanmaz. `requireSharedDatabase: true` iken Turso bağlantısı yoksa TMDB/OMDb anahtar seçimi güvenli biçimde hata verir; örnekler arası ortaklık sessizce devre dışı kalmaz.
- MDBList yorumları `settings.js` içindeki `mdblist.reviewQuality` ölçütleriyle normalize edilir, asgari metin uzunluğu/kelime sayısı/anlamlı kelime çeşitliliği kontrolünden geçirilir, yinelenen metinler elenir ve üst sınır uygulanır. Arayüzün kullandığı `reviews` alanı yalnızca kabul edilen yorumları içerir; `review_quality` alınan/kabul edilen/reddedilen sayıları verir. Ham MDBList yanıtı kaynak denetimi için `raw_data` içinde korunur.
- Yeni migration sırası MDBList 0053–0056 adımlarından sonra `0057_provider_key_usage.sql` şeklindedir. `npm run test:providers` ortak Turso rezervasyonunu, instance'lar arası cooldown paylaşımını ve MDBList yerel yorum eşiğini de sınar.
