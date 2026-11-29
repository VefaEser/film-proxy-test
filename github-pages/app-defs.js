// app-defs.js — Faz E: iki havuz desteği (keyword + no-keyword)
// ✅ FAZ H: Keywords serbest değer (label→TMDB ID çözümleme) + Propaganda/Reklam filtresi.
const API_BASE = "https://film-proxy-test.vercel.app";
const TARGET_COUNT = 10;
const MAX_PAGE = 500;
const MAX_ITER = 5;

function esc(s) { return String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;"); }
function norm(s) { return String(s || "").trim().toLowerCase().replace(/İ/g, "i").replace(/I/g, "ı").replace(/Ş/g, "ş").replace(/Ğ/g, "ğ").replace(/Ü/g, "ü").replace(/Ö/g, "ö").replace(/Ç/g, "ç").replace(/Â/g, "a").replace(/Î/g, "i").replace(/Û/g, "u").replace(/\s+/g, " "); }
function yearOf(m) { return Number(String(m.release_date || "").slice(0, 4)) || Number(m.year) || null; }
function formatVotes(v) { if (v == null) return ""; const n = Number(String(v).replace(/[^\d]/g, "")); if (!n) return ""; return n >= 1000 ? `${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}B` : String(n); }
function posterUrl(m, size = "w342") { const omdb = m.omdb_poster; if (omdb && /^https?:\/\//i.test(String(omdb))) return String(omdb); const p = m.original_poster_path || (m.poster_path === null ? "" : m.poster_path) || m.poster || ""; if (!p) return ""; if (p.startsWith("http")) return p; return `https://image.tmdb.org/t/p/${size}${p}`; }
function googleUrl(title, year) { const q = `${title || ""} ${year || ""}`.trim(); return `https://www.google.com/search?q=${encodeURIComponent(q)}`; }
function profileUrl(path, size = "w185") { if (!path) return ""; const p = String(path); if (p.startsWith("http")) return p; return `https://image.tmdb.org/t/p/${size}${p}`; }

const COUNTRY_ABBR = {
  "united states of america": "ABD", "amerika birleşik devletleri": "ABD", "united states": "ABD", "usa": "ABD", "us": "ABD", "abd": "ABD",
  "united kingdom": "Birleşik Krallık", "birleşik krallık": "Birleşik Krallık", "uk": "Birleşik Krallık", "gb": "Birleşik Krallık",
  "russian federation": "Rusya", "rusya federasyonu": "Rusya", "russia": "Rusya", "ru": "Rusya",
  "south korea": "Güney Kore", "güney kore": "Güney Kore", "kr": "Güney Kore",
  "north korea": "Kuzey Kore", "kuzey kore": "Kuzey Kore", "kp": "Kuzey Kore",
  "czech republic": "Çekya", "çek cumhuriyeti": "Çekya", "çekya": "Çekya", "cz": "Çekya",
  "germany": "Almanya", "almanya": "Almanya", "de": "Almanya",
  "france": "Fransa", "fransa": "Fransa", "fr": "Fransa",
  "italy": "İtalya", "italya": "İtalya", "it": "İtalya",
  "spain": "İspanya", "ispanya": "İspanya", "es": "İspanya",
  "japan": "Japonya", "japonya": "Japonya", "jp": "Japonya",
  "china": "Çin", "çin": "Çin", "cn": "Çin",
  "hong kong": "Hong Kong", "hk": "Hong Kong",
  "canada": "Kanada", "ca": "Kanada",
  "australia": "Avustralya", "au": "Avustralya",
  "turkey": "Türkiye", "türkiye": "Türkiye", "tr": "Türkiye",
  "india": "Hindistan", "hindistan": "Hindistan", "in": "Hindistan",
  "brazil": "Brezilya", "brezilya": "Brezilya", "br": "Brezilya",
  "mexico": "Meksika", "meksika": "Meksika", "mx": "Meksika",
  "argentina": "Arjantin", "arjantin": "Arjantin", "ar": "Arjantin",
  "sweden": "İsveç", "i̇sveç": "İsveç", "isveç": "İsveç", "se": "İsveç",
  "norway": "Norveç", "norveç": "Norveç", "no": "Norveç",
  "denmark": "Danimarka", "danimarka": "Danimarka", "dk": "Danimarka",
  "finland": "Finlandiya", "finlandiya": "Finlandiya", "fi": "Finlandiya",
  "netherlands": "Hollanda", "hollanda": "Hollanda", "nl": "Hollanda",
  "belgium": "Belçika", "belçika": "Belçika", "be": "Belçika",
  "switzerland": "İsviçre", "i̇sviçre": "İsviçre", "ch": "İsviçre",
  "austria": "Avusturya", "avusturya": "Avusturya", "at": "Avusturya",
  "poland": "Polonya", "polonya": "Polonya", "pl": "Polonya",
  "portugal": "Portekiz", "portekiz": "Portekiz", "pt": "Portekiz",
  "greece": "Yunanistan", "yunanistan": "Yunanistan", "gr": "Yunanistan",
  "ireland": "İrlanda", "i̇rlanda": "İrlanda", "ie": "İrlanda",
  "iran": "İran", "i̇ran": "İran", "ir": "İran",
  "israel": "İsrail", "i̇srail": "İsrail", "il": "İsrail",
  "egypt": "Mısır", "mısır": "Mısır", "eg": "Mısır",
  "south africa": "Güney Afrika", "za": "Güney Afrika",
  "new zealand": "Yeni Zelanda", "nz": "Yeni Zelanda",
  "czechoslovakia": "Çekoslovakya", "yugoslavia": "Yugoslavya", "soviet union": "SSCB", "ussr": "SSCB",
  "east germany": "Doğu Almanya", "west germany": "Batı Almanya"
};
function shortCountry(name) {
  const n = norm(name);
  if (COUNTRY_ABBR[n]) return COUNTRY_ABBR[n];
  const idMap = { us: "ABD", gb: "Birleşik Krallık", tr: "Türkiye", fr: "Fransa", de: "Almanya", it: "İtalya", es: "İspanya", jp: "Japonya", kr: "Güney Kore", cn: "Çin", ru: "Rusya", ca: "Kanada", au: "Avustralya", in: "Hindistan", br: "Brezilya", mx: "Meksika", ar: "Arjantin", se: "İsveç", no: "Norveç", dk: "Danimarka", fi: "Finlandiya", nl: "Hollanda", be: "Belçika", ch: "İsviçre", at: "Avusturya", pl: "Polonya", pt: "Portekiz", gr: "Yunanistan", ie: "İrlanda", ir: "İran", il: "İsrail", eg: "Mısır", za: "Güney Afrika", nz: "Yeni Zelanda" };
  if (idMap[n]) return idMap[n];
  return name;
}

const STATIC_OPTIONS = {
  story_period: [{ id: "bc", label: "Milattan önce" }, ...Array.from({ length: 19 }, (_, i) => ({ id: `c${i + 1}`, label: `${i + 1}. yüzyıl` })), { id: "d1900", label: "1900'ler" }, { id: "d1910", label: "1910'lar" }, { id: "d1920", label: "1920'ler" }, { id: "d1930", label: "1930'lar" }, { id: "d1940", label: "1940'lar" }, { id: "d1950", label: "1950'ler" }, { id: "d1960", label: "1960'lar" }, { id: "d1970", label: "1970'ler" }, { id: "d1980", label: "1980'ler" }, { id: "d1990", label: "1990'lar" }, { id: "d2000", label: "2000'ler" }, { id: "d2010", label: "2010'lar" }, { id: "d2020", label: "2020'ler" }, { id: "future", label: "Gelecek" }],
  story_geography: [{ id: "city", label: "Şehir" }, { id: "town", label: "Kasaba" }, { id: "village", label: "Köy" }, { id: "mountain", label: "Dağlık ve yüksek kesimler" }, { id: "desert", label: "Çöl" }, { id: "steppe", label: "Bozkır" }, { id: "forest", label: "Orman" }, { id: "seaside", label: "Deniz kenarı" }, { id: "riverside", label: "Nehir kenarı" }, { id: "opensea", label: "Açık deniz" }, { id: "air", label: "Hava" }],
  season: [{ id: "spring", label: "İlkbahar" }, { id: "summer", label: "Yaz" }, { id: "autumn", label: "Sonbahar" }, { id: "winter", label: "Kış" }],
  character_traits: [{ id: "male_main", label: "Erkek ana karakter" }, { id: "female_main", label: "Kadın ana karakter" }, { id: "child_main", label: "Çocuk ana karakter" }, { id: "lgbt_main", label: "LGBT+ ana karakter" }, { id: "male_support", label: "Erkek yan karakter" }, { id: "female_support", label: "Kadın yan karakter" }, { id: "child_support", label: "Çocuk yan karakter" }, { id: "lgbt_support", label: "LGBT+ yan karakter" }, { id: "male_extra", label: "Erkek figüran" }, { id: "female_extra", label: "Kadın figüran" }, { id: "child_extra", label: "Çocuk figüran" }, { id: "lgbt_extra", label: "LGBT+ figüran" }, { id: "young_main", label: "Genç ana karakter" }, { id: "middle_main", label: "Orta yaşlı ana karakter" }, { id: "old_main", label: "Yaşlı ana karakter" }, { id: "disabled_main", label: "Engelli ana karakter" }, { id: "animal", label: "Ana veya yan karakter bir hayvan" }],
  aspect_ratio: [
    { id: "1:1", label: "1:1 (kare)" },
    { id: "1.33:1", label: "1.33:1 (klasik 4:3)" },
    { id: "1.37:1", label: "1.37:1 (Akademi)" },
    { id: "1.66:1", label: "1.66:1 (Avrupa)" },
    { id: "1.78:1", label: "1.78:1 (16:9)" },
    { id: "1.85:1", label: "1.85:1 (Amerikan geniş)" },
    { id: "2.00:1", label: "2.00:1 (Univisium)" },
    { id: "2.20:1", label: "2.20:1 (70mm)" },
    { id: "2.35:1", label: "2.35:1 (CinemaScope)" },
    { id: "2.39:1", label: "2.39:1 (Modern anamorfik)" },
    { id: "2.76:1", label: "2.76:1 (Ultra Panavision)" }
  ],
  narrative_style: [
    { id: "multi", label: "Farklı hikayelerin ayrı ayrı anlatımı" },
    { id: "reverse", label: "Sondan başa doğru giden hikaye" },
    { id: "linear", label: "Baştan sona giden hikaye" },
    { id: "flashback", label: "Ara ara geriye dönüşler yapan hikaye" },
    { id: "end_first", label: "Sonu önce anlatılıp başı sonra anlatılan hikaye" },
    { id: "mid_first", label: "Ortası önce anlatılıp, öncesi ve sonrası sonra anlatılan hikaye" },
    { id: "no_end", label: "Sonu olmayan hikaye" },
    { id: "alt_end", label: "Alternatif sonlu hikaye" },
    { id: "alt_narr", label: "Alternatif anlatımlı hikaye" }
  ],
  narrative_pace: [
    { id: "fast", label: "Çok fazla olayın olduğu hareketli hikaye" },
    { id: "slow", label: "Çok az olayın olduğu durgun hikaye" }
  ],
  production_category: [
    { id: "amateur", label: "Amatör film" },
    { id: "indie", label: "Bağımsız film" },
    { id: "big", label: "Büyük prodüksiyon" },
    { id: "bmovie", label: "B movie" },
    { id: "studio", label: "Stüdyo filmi" },
    { id: "propaganda", label: "Propaganda filmi" }
  ],
  cinema_approach: [
    { id: "art", label: "Sanat filmi / art-house" },
    { id: "avant", label: "Avangart film" },
    { id: "dogme", label: "Dogme 95" }
  ],
  technical_style: [
    { id: "handheld", label: "El kamerası" },
    { id: "static_camera", label: "Sabit kamera" },
    { id: "tracking_shot", label: "Takip çekimi" },
    { id: "steadicam", label: "Steadicam" },
    { id: "crane_shot", label: "Vinç çekimi" },
    { id: "aerial_shot", label: "Havadan çekim" },
    { id: "zoom", label: "Zoom kullanımı" },
    { id: "pan_tilt", label: "Pan / tilt" }
  ],
  sound: [{ id: "ambient", label: "Sürekli doğal ortam gürültüsü" }, { id: "music", label: "Yoğun müzik kullanımı" }, { id: "rare_music", label: "Nadir müzikli film" }, { id: "no_music", label: "Müziksiz film" }, { id: "effects", label: "Yoğun gürültülü efekt kullanımı" }, { id: "voiceover_ext", label: "Dış ses kullanımı" }, { id: "voiceover_int", label: "İç ses kullanımı" }, { id: "silent", label: "Sessiz film" }, { id: "dubbed", label: "Ses dublajı çoğunlukla stüdyoda yapılmış" }],
  reality: [{ id: "true", label: "Tamamen gerçek olaylara sadık" }, { id: "mostly_true", label: "Çoğunlukla gerçek olaylara dayalı" }, { id: "inspired", label: "Gerçek olaylardan esinlenmiş" }, { id: "realistic", label: "Gerçekçi" }, { id: "fictional", label: "Sıradışı ve aşırı tesadüfi olaylara dayalı tamamen kurgusal senaryo" }, { id: "utopic", label: "Ütopik" }],
  story_dimensions: [
    { id: "has_sequel", label: "Devam filmi var" },
    { id: "is_sequel", label: "Devam filmi (önceki filmin doğrudan devamı)" },
    { id: "series_sequel", label: "Bir dizideki hikayenin devamı" },
    { id: "series_prequel", label: "Bir dizideki hikayenin öncesi" },
    { id: "series_spinoff", label: "Bir dizideki karakterlerin farklı bir hikayesi" },
    { id: "reboot", label: "Reboot (Yeniden Başlatma)" },
    { id: "film_franchise", label: "Film Franchise (Film Markası / Serisi)" },
    { id: "remake", label: "Remake (Yeniden Çevrim)" },
    { id: "similar_script_version", label: "Aynı hikayeyi benzer bir senaryoyla anlatan başka bir film var" },
    { id: "same_plot_diff_script", label: "Aynı hikayeyi farklı bir senaryoyla anlatan başka bir film var" },
    { id: "same_plot_diff_angle", label: "Aynı hikayenin farklı bir yönünü anlatan başka bir film var" }
  ],
  sex_details: [{ id: "sexual_touch", label: "Cinsel temas var" }, { id: "kissing", label: "Öpüşme var" }, { id: "sex", label: "Sevişme var" }, { id: "penetration", label: "Penatrasyon var" }, { id: "male_genital", label: "Erkek cinsel organı gözüküyor" }, { id: "female_genital", label: "Kadın cinsel organı gözüküyor" }, { id: "female_breast", label: "Kadın emzirme organı gözüküyor" }, { id: "male_butt", label: "Erkek kaba eti gözüküyor" }, { id: "female_butt", label: "Kadın kaba eti gözüküyor" }, { id: "extreme_nudity", label: "Teşhircilik yok ama aşırı çıplaklık var" }, { id: "mild_nudity", label: "Çıplaklık az" }],
  color_style: [{ id: "black_white", label: "Siyah beyaz" }, { id: "color", label: "Renkli" }, { id: "mostly_color", label: "Çoğunlukla renkli" }, { id: "mostly_bw", label: "Çoğunlukla siyah beyaz" }, { id: "blue_filter", label: "Mavi filtre" }, { id: "yellow_filter", label: "Sarı filtre" }, { id: "selective_color", label: "Bazı nesnelerin renkli olduğu siyah beyaz" }, { id: "colorized", label: "Sonradan renklendirilmiş" }, { id: "limited_palette", label: "Sınırlı renkler kullanılmış" }, { id: "sepia", label: "Sepya tonu" }, { id: "mono_tint", label: "Tek renk tonu (monokrom)" }, { id: "bw_red_accent", label: "Siyah beyaz + kırmızı vurgu" }, { id: "mixed_bw_color", label: "Renkli ve siyah beyaz sahneler karışık" }],
  rated: [{ id: "G", label: "G — Genel izleyici" }, { id: "PG", label: "PG — Ebeveyn gözetimi" }, { id: "PG-13", label: "PG-13 — 13 yaş altı ebeveyn" }, { id: "R", label: "R — 17 yaş altı ebeveyn" }, { id: "NC-17", label: "NC-17 — 17 yaş ve üstü" }, { id: "NR", label: "NR — Sınıflandırılmamış" }],
  subgenres: [],
  tropes: [],
  themes: [],
  company: (typeof COMPANY_DEFS !== "undefined" ? COMPANY_DEFS : []),
  director: [], writers: [], cast: [], award: [], award_nom: [], keywords: []
};
// Sabit kişi listelerini app-ms.js yüklenmeden önce hazırla.
// Böylece çoklu seçim bileşenleri ilk oluşturulduklarında boş liste kopyalamaz.
const toLocalPersonOptions = (names, prefix) => (Array.isArray(names) ? names : []).map((label, index) => ({
  id: `name:${prefix}:${index}`,
  label: String(label)
}));
STATIC_OPTIONS.director = toLocalPersonOptions(DIRECTOR_NAMES, "director");
STATIC_OPTIONS.writers = toLocalPersonOptions(WRITER_NAMES, "writers");
STATIC_OPTIONS.cast = toLocalPersonOptions(CAST_NAMES, "cast");
const FILTER_INFO = {};
const DYNAMIC_FIELDS = new Set(["director", "writers", "cast", "company", "keywords"]);

// ✅ FAZ H: 15. trait olarak propaganda eklendi.
const FAMILY_TRAITS = [
  { key: "tobacco", label: "Tütün ürünleri kullanımı" }, { key: "alcohol", label: "Alkol kullanımı" }, { key: "drugs", label: "Uyuşturucu kullanımı" }, { key: "sex_nudity", label: "Cinsel sahneler ve çıplaklık" }, { key: "violence", label: "Şiddet ve kan" }, { key: "crimes_against_humanity", label: "İnsanlığa karşı suçlar" }, { key: "terror", label: "Terör" }, { key: "illegal", label: "Yasadışı eylemler" }, { key: "lgbt", label: "LGBT+ içeriği" }, { key: "pedophilia", label: "Pedofili, ensest ve diğer cinsel sapkınlıklar" }, { key: "unmarried", label: "Nikahsız ilişkiler" }, { key: "profanity", label: "Argo ve küfür kullanımı" }, { key: "disturbing", label: "Ürpertici veya ürkütücü sahneler" }, { key: "racism", label: "Irkçılık, ayrımcılık, dini değerlere hakaret ve nefret suçu" },
  { key: "propaganda", label: "Propaganda ve Reklam" }
];
// ✅ FAZ H: Propaganda türleri (çoklu seçim)
const PROPAGANDA_TYPES = [
  { id: "lifestyle", label: "Yaşam tarzı propagandası" },
  { id: "religious", label: "Dini propaganda" },
  { id: "political", label: "Siyasi propaganda" },
  { id: "ideological", label: "İdeolojik propaganda" },
  { id: "advertising", label: "Reklam" }
];
const INTENSITY = [["none", "Hiç yok"], ["few", "Bir veya birkaç sahnede var"], ["side", "Yan konu (yoğun)"], ["main", "Ana konu (çok yoğun)"]];
const APPROACH = [["bad", "Kötü gösteriyor"], ["neutral", "Tarafsız kalıyor"], ["legit", "Meşrulaştırıyor"]];
const INTENSITY_TR = { none: "hiç yok", few: "bir veya birkaç sahnede var", side: "yan konu (yoğun)", main: "ana konu (çok yoğun)" };
const APPROACH_TR = { bad: "kötü gösteriyor", neutral: "tarafsız kalıyor", legit: "meşrulaştırıyor" };
const TRAIT_TR = { tobacco: "tütün ve nikotin ürünleri kullanımı", alcohol: "alkol kullanımı", drugs: "uyuşturucu ve yasadışı madde kullanımı", sex_nudity: "cinsellik, çıplaklık ve cinsel sahneler", violence: "şiddet, kan, dövüş, yaralanma, işkence ve ölüm sahneleri", crimes_against_humanity: "insanlığa karşı suçlar, soykırım ve toplu katliam", terror: "terör, terörizm ve terör örgütleri", illegal: "yasadışı eylemler, suç, kaçakçılık ve kanun dışı faaliyetler", lgbt: "LGBT+ içeriği, eşcinsel ilişki ve cinsiyet kimliği", pedophilia: "pedofili, çocuk istismarı, ensest, reşit olmayanlarla cinsellik ve diğer cinsel sapkınlıklar", unmarried: "nikahsız ilişkiler, evlilik dışı birliktelik", profanity: "argo, küfür, hakaret ve kaba dil", disturbing: "ürkütücü, rahatsız edici, mide bulandırıcı veya travmatik sahneler", racism: "ırkçılık, ayrımcılık, dini değerlere hakaret, nefret söylemi ve nefret suçu", propaganda: "propaganda ve reklam içeriği" };

// ✅ FAZ H: Aile rehberi — propaganda için özel render (details + freeText)
function renderFamilyGuide() {
  const list = document.getElementById("familyList"); if (!list) return;
  list.innerHTML = FAMILY_TRAITS.map(t => {
    const isPropaganda = t.key === "propaganda";
    const isSex = t.key === "sex_nudity";
    const baseFields = `<fieldset class="family-levels-group"><legend class="family-subtitle">İçerik</legend><div class="family-levels">${INTENSITY.map(([v, l]) => `<label><input type="radio" name="int_${esc(t.key)}" value="${v}" data-radio="1"> ${esc(l)}</label>`).join("")}</div></fieldset><fieldset class="family-levels-group"><legend class="family-subtitle">Yaklaşım</legend><div class="family-levels">${APPROACH.map(([v, l]) => `<label><input type="radio" name="app_${esc(t.key)}" value="${v}" data-radio="1"> ${esc(l)}</label>`).join("")}</div></fieldset>`;
    const sexDetails = isSex ? `<div class="ms" data-ms data-name="sex_details"><span class="ms-label">Cinsellik ve çıplaklık düzeyi</span><div class="ms-box"><div class="ms-chips"></div><input class="ms-input" type="text" placeholder="Ayrıntı ara veya yaz..." aria-label="Cinsel içerik ayrıntısı"><button type="button" class="ms-arrow" aria-label="Seçenekleri aç/kapat" aria-expanded="false">▼</button></div><div class="ms-panel"><div class="ms-panel-head"><button type="button" class="ms-select-all" data-state="">Tümünü seç</button></div><div class="ms-options"></div><div class="ms-suggestions"></div></div><div class="ms-extra"><label><input type="checkbox" class="ms-conflict"> Çakışan filmleri dahil et</label></div></div>` : "";
    const propagandaExtras = isPropaganda ? `<fieldset class="family-levels-group"><legend class="family-subtitle">Propaganda Türü (çok seçim)</legend><div class="family-levels">${PROPAGANDA_TYPES.map(o => `<label><input type="checkbox" data-propaganda-type="${esc(o.id)}" value="${esc(o.id)}"> ${esc(o.label)}</label>`).join("")}</div></fieldset><div class="family-propaganda-freetext" style="margin-top:8px;"><label style="display:block;font-size:0.75rem;color:var(--text-muted);margin-bottom:4px;">Ek açıklama (isteğe bağlı)</label><textarea data-propaganda-freetext maxlength="100" placeholder="Propaganda türü veya açıklama (isteğe bağlı)" rows="2" style="width:100%;padding:6px 8px;border:1px solid var(--card-border);border-radius:6px;background:var(--card-bg);color:var(--text-main);font-size:0.8rem;resize:vertical;"></textarea></div>` : "";
    return `<div class="family-item" data-family-key="${esc(t.key)}"><p class="family-title">${esc(t.label)}<button type="button" class="info-btn" data-info="filter_info.family_${esc(t.key)}" aria-label="Bilgi">ℹ️</button></p>${baseFields}${sexDetails}${propagandaExtras}<label class="family-invisible"><input type="checkbox" class="family-invisible-check"> Gösterilmeyen içeriği değerlendirme</label></div>`;
  }).join("");
  list.querySelectorAll("[data-ms]").forEach(root => { if (typeof msInit === "function" && !MS_STATE.get(root)) msInit(root); });
  list.querySelectorAll('input[type="radio"][data-radio="1"]').forEach(r => { r.addEventListener("click", () => { if (r.dataset.wasChecked === "1") { r.checked = false; r.dataset.wasChecked = ""; } else r.dataset.wasChecked = "1"; const name = r.name; list.querySelectorAll(`input[name="${name}"]`).forEach(o => { if (o !== r) o.dataset.wasChecked = ""; }); syncSexDetails(); }); });
  syncSexDetails();
}
function syncSexDetails() { document.querySelectorAll('[data-family-key="sex_nudity"]').forEach(el => { const noneRadio = el.querySelector('input[name="int_sex_nudity"][value="none"]'); const ms = el.querySelector('[data-ms][data-name="sex_details"]'); const disabled = !!noneRadio?.checked; if (ms) { ms.style.pointerEvents = disabled ? "none" : ""; ms.style.opacity = disabled ? "0.45" : ""; if (disabled) { const panel = ms.querySelector(".ms-panel"); if (panel) panel.classList.remove("open"); } } }); }

function initLanguageOnlyCheckbox() {
  const root = document.querySelector('[data-ms][data-name="original_language"]');
  if (!root) return;
  if (root.querySelector(".ms-lang-only")) return;
  const extra = root.querySelector(".ms-extra");
  if (!extra) return;
  extra.style.display = "flex"; extra.style.flexDirection = "column"; extra.style.gap = "4px";
  const label = document.createElement("label"); label.style.cssText = "display:flex;align-items:center;gap:6px;cursor:pointer;"; label.innerHTML = `<input type="checkbox" class="ms-lang-only"> Sadece filmin ana dilini dikkate al`;
  extra.appendChild(label);
  root.style.marginBottom = "88px";
}
if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", initLanguageOnlyCheckbox);
else initLanguageOnlyCheckbox();

let watchedList = [];
function parseWatchedCSV(text) {
  const lines = text.replace(/^\uFEFF/, "").trim().split(/\r?\n/); if (!lines.length) return [];
  const headers = lines[0].split(",").map(h => h.trim().replace(/^"|"$/g, ""));
  const idx = name => headers.findIndex(h => h.toLowerCase() === name.toLowerCase());
  const iTitle = idx("Original Title"), iYear = idx("Year"), iConst = idx("Const"), iDir = idx("Directors");
  if (iTitle < 0) throw new Error("CSV'de 'Original Title' sütunu yok.");
  const splitLine = (line) => { const out = []; let cur = ""; let q = false; for (let i = 0; i < line.length; i++) { const c = line[i]; if (c === '"') { if (q && line[i + 1] === '"') { cur += '"'; i++; } else q = !q; } else if (c === "," && !q) { out.push(cur); cur = ""; } else cur += c; } out.push(cur); return out; };
  return lines.slice(1).map(line => { const cols = splitLine(line); return { originalTitle: (cols[iTitle] || "").trim(), year: parseInt(cols[iYear]) || null, imdbId: iConst >= 0 ? (cols[iConst] || "").trim() : "", directors: iDir >= 0 ? (cols[iDir] || "").trim() : "" }; }).filter(r => r.imdbId || r.originalTitle);
}
function filterWatchedLocally(movies) { if (!watchedList.length) return movies; const imdbSet = new Set(watchedList.map(w => String(w.imdbId || "").trim()).filter(Boolean)); if (!imdbSet.size) return movies; return movies.filter(m => { const mImdb = String(m.imdb_id || m.imdbID || m.imdbId || "").trim(); return !(mImdb && imdbSet.has(mImdb)); }); }
function verifyWatched(result) { if (!watchedList.length) return { verified: false, reason: "" }; const rid = String(result.imdbID || result.imdb_id || "").trim(); if (!rid) return { verified: false, reason: "IMDb ID yok" }; const found = watchedList.some(x => String(x.imdbId || "").trim() === rid); return found ? { verified: true, reason: "IMDb ID eşleşti" } : { verified: false, reason: "IMDb ID eşleşmedi" }; }
function currentMode() { return { useWebResearch: document.getElementById("useWebResearch")?.checked ?? false, useAI: document.getElementById("useAI")?.checked ?? false }; }
function updateModeHint() {
  const { useWebResearch, useAI } = currentMode();
  const el = document.getElementById("modeHint");
  if (!el) return;
  let msg = "";
  if (useWebResearch && useAI) msg = "Araştırmaya dayalı veriler yapay zeka ile sınıflandırılır, arama servisi açık. Nesnel veriler sabit kaynaklara dayalı.";
  else if (useWebResearch && !useAI) msg = "Yapay zeka kapalı, araştırmaya dayalı veriler devre dışı. Sadece sabit kaynaklar ve arama servisi açık.";
  else if (!useWebResearch && useAI) msg = "Yapay zeka açık, arama servisi kapalı. Nesnel veriler sabit kaynaklara, subjektif veriler yapay zekaya dayalı.";
  else msg = "Yapay zeka ve arama servisi kapalı. Sadece sabit kaynaklara dayalı nesnel veriler.";
  if (!useAI) msg += " Serbest metin değeri için birebir eşleşme aranır.";
  el.textContent = msg;
}

function collectFilters() {
  const filters = {};
  document.querySelectorAll("[data-ms]").forEach(root => { const name = root.dataset.name; if (name === "sex_details") return; const v = msGetValues(root); const conflict = root.querySelector(".ms-conflict")?.checked ?? false; if (v.include.length || v.exclude.length) filters[name] = { include: v.include, exclude: v.exclude, conflict }; });
  const langOnlyEl = document.querySelector('[data-ms][data-name="original_language"] .ms-lang-only');
  const languageOnlyOriginal = langOnlyEl?.checked === true;
  const num = (id, def) => { const el = document.getElementById(id); const v = el ? parseFloat(el.value) : NaN; return Number.isFinite(v) ? v : def; };
  filters.imdbMin = num("imdbMin", 0); filters.imdbMax = num("imdbMax", 10); filters.tmdbMin = num("tmdbMin", 0); filters.tmdbMax = num("tmdbMax", 10);
  const ivEl = document.getElementById("imdbVotesMin"); const ivRaw = ivEl?.value?.trim() ?? ""; filters.imdbVotesMin = ivRaw === "" ? null : (Number.isFinite(parseFloat(ivRaw)) && parseFloat(ivRaw) >= 0 ? parseFloat(ivRaw) : null);
  filters.tmdbVotesMin = num("tmdbVotesMin", 0); filters.yearMin = num("yearMin", null); filters.yearMax = num("yearMax", null); filters.runtimeMin = num("runtimeMin", null); filters.runtimeMax = num("runtimeMax", null);
  const locationMin = num("locationMin", null); const locationMax = num("locationMax", null); if (locationMin != null) filters.locationMin = locationMin; if (locationMax != null) filters.locationMax = locationMax;
  const ratio = (id, enabledId) => { const en = document.getElementById(enabledId); if (!en || !en.checked) return null; const el = document.getElementById(id); return el ? parseFloat(el.value) : null; };
  const dr = ratio("dayRatio", "enableLight"); if (dr != null) filters.dayRatioMin = dr; const or = ratio("outdoorRatio", "enablePlace"); if (or != null) filters.outdoorRatioMin = or; const dd = ratio("dialogueDensity", "enableDialogue"); if (dd != null) filters.dialogueDensityMin = dd;
  const mainMin = num("charMainMin", null), mainMax = num("charMainMax", null); const suppMin = num("charSuppMin", null), suppMax = num("charSuppMax", null); const extraMin = num("charExtraMin", null), extraMax = num("charExtraMax", null);
  if (mainMin != null || mainMax != null || suppMin != null || suppMax != null || extraMin != null || extraMax != null) filters.characterDensity = { mainMin, mainMax, supportMin: suppMin, supportMax: suppMax, extraMin, extraMax };
  const family = {};
  document.querySelectorAll("[data-family-key]").forEach(el => {
    const key = el.dataset.familyKey;
    const int = el.querySelector(`input[name="int_${key}"]:checked`)?.value || "";
    const app = el.querySelector(`input[name="app_${key}"]:checked`)?.value || "";
    const inv = el.querySelector(".family-invisible-check")?.checked ?? false;
    let details = null;
    let freeText = "";
    if (key === "sex_nudity") {
      const ms = el.querySelector('[data-ms][data-name="sex_details"]');
      if (ms) { const v = msGetValues(ms); if (v.include.length || v.exclude.length) details = { include: v.include, exclude: v.exclude, conflict: ms.querySelector(".ms-conflict")?.checked ?? false }; }
    }
    if (key === "propaganda") {
      const checkedTypes = Array.from(el.querySelectorAll("[data-propaganda-type]:checked")).map(cb => ({ id: cb.dataset.propagandaType, label: PROPAGANDA_TYPES.find(o => String(o.id) === String(cb.dataset.propagandaType))?.label || cb.dataset.propagandaType }));
      if (checkedTypes.length) details = { include: checkedTypes, exclude: [], conflict: false };
      freeText = (el.querySelector("[data-propaganda-freetext]")?.value || "").trim();
    }
    if (int || app || details || freeText) {
      const entry = { intensity: int, approach: app, evaluateInvisible: inv, details };
      if (freeText) entry.freeText = freeText;
      family[key] = entry;
    }
  });
  if (Object.keys(family).length) filters.family_content = family;
  if (languageOnlyOriginal) filters.languageOnlyOriginal = true;
  const includeUnknownEl = document.getElementById("includeUnknown");
  if (includeUnknownEl?.checked === true) filters.includeUnknown = true;
  const scanCacheFirstEl = document.getElementById("scanCacheFirst");
  filters.scanCacheFirst = scanCacheFirstEl?.checked !== false;
  return filters;
}

async function fetchAccountExcludedImdbs() {
  const wants = [];
  if (document.getElementById("excludeWatched")?.checked) wants.push("watched");
  if (document.getElementById("excludeWant")?.checked) wants.push("want");
  if (document.getElementById("excludeWont")?.checked) wants.push("wont");
  if (!wants.length) return { imdbs: [], tmdbIds: [] };
  try {
    const res = await fetch(`${API_BASE}/user/excluded-imdbs?listType=${encodeURIComponent(wants.join(","))}`, { credentials: "include" });
    if (!res.ok) return { imdbs: [], tmdbIds: [], __error: `HTTP ${res.status}` };
    const data = await res.json();
    return { imdbs: Array.isArray(data.imdbs) ? data.imdbs : [], tmdbIds: Array.isArray(data.tmdbIds) ? data.tmdbIds : [] };
  } catch (e) { return { imdbs: [], tmdbIds: [], __error: String(e.message || e) }; }
}

// ✅ FAZ E: Taxonomy filtrelerinden keyword ID'lerini topla
function getTaxonomyKeywordIds(filters) {
  const tax = window.UserUI && window.UserUI.taxonomy;
  if (!tax || !tax._keywordMap) return { keywordIds: [], fromSlugs: [] };
  const keywordIds = new Set();
  const fromSlugs = [];
  const fields = ["subgenres", "tropes", "themes"];
  for (const field of fields) {
    const inc = filters[field]?.include || [];
    for (const item of inc) {
      const ids = tax._keywordMap[item.id];
      if (Array.isArray(ids) && ids.length) {
        for (const id of ids) if (Number.isFinite(id)) keywordIds.add(id);
        fromSlugs.push(`${field}:${item.id}`);
      }
    }
  }
  return { keywordIds: [...keywordIds], fromSlugs };
}

// ✅ FAZ H: Serbest metin keyword'unu TMDB keyword ID'lerine çözmeyi dener.
// Öncelik: tam slug → tam TR/EN label → kısmi label (içerir).
// Bulunamazsa null döner (AI fallback için filters.keywords.__unresolved'a yazılır).
function resolveFreeTextToKeywordIds(freeText) {
  const q = norm(freeText);
  if (!q || q.length < 2) return null;
  const tax = window.UserUI && window.UserUI.taxonomy;
  if (!tax || !tax._keywordMap) return null;
  const cats = ["subgenres", "tropes", "themes"];
  for (const cat of cats) {
    const list = tax[cat] || [];
    for (const item of list) {
      if (norm(item.label) === q || norm(item.label_en) === q || norm(item.id) === q) {
        const ids = tax._keywordMap[item.id];
        if (Array.isArray(ids) && ids.length) return ids.filter(x => Number.isFinite(x));
      }
    }
  }
  for (const cat of cats) {
    const list = tax[cat] || [];
    for (const item of list) {
      if (norm(item.label).includes(q) || norm(item.label_en).includes(q)) {
        const ids = tax._keywordMap[item.id];
        if (Array.isArray(ids) && ids.length) return ids.filter(x => Number.isFinite(x));
      }
    }
  }
  return null;
}

// ✅ FAZ E + FAZ H: poolMode desteği + serbest keyword çözümü
function buildDiscoverParams(filters, page, poolMode = "auto") {
  const params = new URLSearchParams();
  params.set("language", "tr-TR"); params.set("page", String(page || 1)); params.set("include_adult", "false"); params.set("sort_by", filters.__sortBy || "vote_average.desc"); params.set("vote_count.gte", String(Math.max(20, filters.tmdbVotesMin || 0)));
  const validId = (id) => id != null && id !== "" && id !== "__space__" && id !== "__studio__";

  if (filters.genres?.include?.length) {
    const ids = filters.genres.include.map(g => g.id).filter(validId);
    if (ids.length) params.set("with_genres", ids.join("|"));
  }
  if (filters.genres?.exclude?.length) {
    const ids = filters.genres.exclude.map(g => g.id).filter(validId);
    if (ids.length) params.set("without_genres", ids.join("|"));
  }

  if (poolMode === "keyword" || poolMode === "no-keyword") {
    const { keywordIds } = getTaxonomyKeywordIds(filters);
    if (keywordIds.length) {
      if (poolMode === "keyword") params.set("with_keywords", keywordIds.join("|"));
      else if (poolMode === "no-keyword") params.set("without_keywords", keywordIds.join("|"));
    }
  }

  if (filters.original_language?.include?.length) { const id = filters.original_language.include[0]?.id; if (validId(id)) params.set("with_original_language", id); }
  if (filters.production_countries?.include?.length) { const ids = filters.production_countries.include.map(c => c.id).filter(validId); if (ids.length) params.set("with_origin_country", ids.join("|")); }
  if (filters.company?.include?.length) { const ids = filters.company.include.map(c => c.id).filter(validId); if (ids.length) params.set("with_companies", ids.join("|")); }
  if (filters.company?.exclude?.length) { const ids = filters.company.exclude.map(c => c.id).filter(validId); if (ids.length) params.set("without_companies", ids.join("|")); }

  // ✅ FAZ H: Keywords — serbest değerleri TMDB keyword ID'ye çöz; çözülemeyenleri AI'ya bırak
  if (filters.keywords?.include?.length) {
    const ids = [];
    const unresolved = [];
    for (const k of filters.keywords.include) {
      if (validId(k.id)) { ids.push(k.id); continue; }
      const resolved = resolveFreeTextToKeywordIds(k.label || "");
      if (resolved && resolved.length) { for (const id of resolved) ids.push(id); continue; }
      unresolved.push(k.label || "");
    }
    if (ids.length) params.set("with_keywords", [...new Set(ids)].join("|"));
    filters.keywords.__unresolved = unresolved.filter(Boolean);
  }
  if (filters.keywords?.exclude?.length) { const ids = filters.keywords.exclude.map(k => k.id).filter(validId); if (ids.length) params.set("without_keywords", ids.join("|")); }

  if (filters.cast?.include?.length) { const ids = filters.cast.include.map(c => c.id).filter(validId); if (ids.length) params.set("with_cast", ids.join("|")); }
  const crewIds = [];
  if (filters.director?.include?.length) for (const c of filters.director.include) if (validId(c.id)) crewIds.push(c.id);
  if (filters.writers?.include?.length) for (const c of filters.writers.include) if (validId(c.id)) crewIds.push(c.id);
  if (crewIds.length) params.set("with_crew", crewIds.join("|"));
  if (filters.tmdbMin > 0) params.set("vote_average.gte", String(filters.tmdbMin));
  if (filters.tmdbMax < 10) params.set("vote_average.lte", String(filters.tmdbMax));
  if (filters.yearMin != null) params.set("primary_release_date.gte", `${filters.yearMin}-01-01`);
  if (filters.yearMax != null) params.set("primary_release_date.lte", `${filters.yearMax}-12-31`);
  if (filters.runtimeMin != null) params.set("with_runtime.gte", String(filters.runtimeMin));
  if (filters.runtimeMax != null) params.set("with_runtime.lte", String(filters.runtimeMax));
  return params;
}

// ✅ FAZ E: runResearch — iki havuz bilgisini backend'e taşır
// SSE okuyucusu: parçalı yanıtları, CRLF satır sonlarını ve EOF'daki son olayı işler.
async function runResearch(movies, filters, options = {}) {
  const batchSize = 1;
  const chunks = [];
  for (let i = 0; i < movies.length; i += batchSize) chunks.push(movies.slice(i, i + batchSize));
  const combined = [];
  for (let i = 0; i < chunks.length; i++) {
    if (options.signal?.aborted) throw new DOMException("İşlem iptal edildi", "AbortError");
    const part = await runResearchSingle(chunks[i], filters, {
      ...options,
      onProgress: progress => {
        if (typeof options.onProgress !== "function") return;
        const local = Math.max(0, Math.min(100, Number(progress?.percent) || 0));
        const percent = Math.round(((i + local / 100) / Math.max(1, chunks.length)) * 100);
        options.onProgress({ percent, text: `Araştırma grubu ${i + 1}/${chunks.length}: ${progress?.text || "işleniyor"}` });
      }
    });
    combined.push(...part);
  }
  return combined;
}

async function runResearchSingle(movies, filters, { refresh = false, forceAll = false, onProgress, signal, poolInfo = null, aiInstruction = "" } = {}) {
  const { useWebResearch, useAI } = currentMode();
  const payload = { movies: movies.slice(0, TARGET_COUNT), filters, useWebResearch, useAI, refresh, forceAll, aiInstruction: String(aiInstruction || "").slice(0, 300) };
  if (poolInfo) payload.poolInfo = poolInfo;

  const res = await fetch(`${API_BASE}/research`, {
    method: "POST",
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      "Accept": "text/event-stream"
    },
    body: JSON.stringify(payload),
    signal
  });

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    let message = "";
    try { message = JSON.parse(body).error || ""; } catch {}
    throw new Error(message || body || `Araştırma hatası: ${res.status}`);
  }
  if (!res.body || typeof res.body.getReader !== "function") {
    throw new Error("Araştırma yanıtı akış biçiminde alınamadı.");
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let sawDone = false;
  let finalMovies = null;
  const collected = [];

  function handleEvent(block) {
    const dataLines = block
      .split(/\r?\n/)
      .filter(line => line.startsWith("data:"))
      .map(line => line.slice(5).replace(/^ /, ""));
    if (!dataLines.length) return;

    let msg;
    try { msg = JSON.parse(dataLines.join("\n")); }
    catch { return; }
    if (!msg || typeof msg !== "object") return;

    if (msg.type === "start") {
      onProgress?.({ percent: 0, text: `Başlıyor (${msg.total} film)` });
    } else if (msg.type === "step") {
      const pct = Math.round((Number(msg.index || 0) / Math.max(1, Number(msg.total || 0))) * 100);
      const stageText = msg.stage === "zenginleştiriliyor" ? `${msg.title} — kaynaklar çekiliyor`
        : msg.stage === "sınıflandırılıyor" ? `${msg.title} — YZ`
        : msg.stage === "önbellekten" ? `${msg.title} — önbellekten`
        : `${msg.title} — okunuyor`;
      onProgress?.({ percent: pct, text: stageText });
    } else if (msg.type === "movie") {
      if (msg.movie) collected.push(msg.movie);
      const pct = Math.round(((Number(msg.index || 0) + 1) / Math.max(1, Number(msg.total || 0))) * 100);
      const movie = msg.movie || {};
      onProgress?.({ percent: pct, text: `${movie.original_title || movie.title || "Film"} tamamlandı` });
    } else if (msg.type === "poolInfo") {
      onProgress?.({ percent: 0, text: `Havuz: ${msg.poolA || 0} keyword'lü + ${msg.poolB || 0} keyword'süz` });
    } else if (msg.type === "done") {
      sawDone = true;
      finalMovies = Array.isArray(msg.movies) ? msg.movies : collected;
    } else if (msg.type === "error") {
      throw new Error(msg.message || "Bilinmeyen araştırma hatası");
    }
  }

  function drainEvents(final = false) {
    // SSE olayları boş satırla ayrılır. CRLF ve LF biçimlerinin ikisini de destekle.
    const blocks = buffer.split(/\r?\n\r?\n/);
    buffer = final ? "" : (blocks.pop() || "");
    for (const block of blocks) {
      if (block.trim()) handleEvent(block);
      if (sawDone) break;
    }
    if (final && buffer.trim() && !sawDone) handleEvent(buffer);
  }

  try {
    while (!sawDone) {
      const { value, done } = await reader.read();
      if (done) {
        buffer += decoder.decode();
        drainEvents(true);
        break;
      }
      buffer += decoder.decode(value, { stream: true });
      drainEvents(false);
    }
  } finally {
    try { reader.releaseLock(); } catch {}
  }

  if (!sawDone) throw new Error("Araştırma tamamlanmadı.");
  return finalMovies.map(m => ({ ...m, ai_requested: useAI, web_requested: useWebResearch }));
}
async function fetchMovieDetails(movie, forceAll = false, signal) { const res = await fetch(`${API_BASE}/movie/details`, { method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ movie, forceAll }), signal }); if (!res.ok) { const err = await res.json().catch(() => ({})); throw new Error(err.error || `Detay hatası: ${res.status}`); } const data = await res.json(); return data.movie || null; }
async function fetchStaticOptions() {
  try {
    const res = await fetch(`${API_BASE}/static/options`, { credentials: "include" });
    if (!res.ok) return;
    const data = await res.json();
    const opts = data.options || {};
    for (const [field, list] of Object.entries(opts)) {
      if (!Array.isArray(list) || !list.length) continue;
      if (field === "company" && Array.isArray(STATIC_OPTIONS.company) && STATIC_OPTIONS.company.length > 0) continue;
      if (field === "subgenres" || field === "tropes" || field === "themes") {
        if (!Array.isArray(STATIC_OPTIONS[field]) || STATIC_OPTIONS[field].length === 0) {
          STATIC_OPTIONS[field] = list;
        }
        continue;
      }
      STATIC_OPTIONS[field] = list;
    }
    if (Array.isArray(STATIC_OPTIONS.award) && STATIC_OPTIONS.award.length) {
      STATIC_OPTIONS.award_nom = STATIC_OPTIONS.award.map(o => ({ ...o }));
    }
  } catch (e) { console.warn("static options:", e.message); }
}
function looksLikeId(s) { if (s == null) return true; const t = String(s).trim(); if (!t) return true; if (/^(nm|tt)\d+$/i.test(t) || /^\d+$/.test(t) || /^[QP]\d+$/i.test(t) || /^person[\/_-]\d+$/i.test(t) || /^id[\/_-]?\d+$/i.test(t) || /^@\d+$/.test(t) || /^<\s*\w+\s+\d+\s*>$/.test(t) || /^\[object /i.test(t) || /^\{/.test(t) || /^\[/.test(t) || /":\s*"/.test(t)) return true; if (t === "undefined" || t === "null" || t === "NaN") return true; if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(t) || /^[0-9a-f]{24}$/i.test(t)) return true; return false; }
function cleanPersonName(raw) { if (typeof raw !== "string") return ""; let t = raw.trim(); if (!t) return ""; if (/<a\b/i.test(t)) { const m = t.match(/>([^<>]+)</); if (m && m[1]) { t = m[1].trim(); if (!t || looksLikeId(t)) return ""; return t; } } if (/^\{/.test(t) || /^\[/.test(t)) { try { const parsed = JSON.parse(t); if (Array.isArray(parsed)) { for (const it of parsed) { if (typeof it === "string") { const c = cleanPersonName(it); if (c) return c; } if (it && typeof it === "object" && typeof it.name === "string") { const c = cleanPersonName(it.name); if (c) return c; } } return ""; } if (parsed && typeof parsed === "object") { for (const k of ["name", "original_name", "full_name"]) if (typeof parsed[k] === "string") { const c = cleanPersonName(parsed[k]); if (c) return c; } } } catch { return ""; } return ""; } t = t.replace(/\s*\((?:person|nm|tt|id)[\s\/_-]*\d+\)\s*$/i, "").trim(); t = t.replace(/\s*\(\d{4,}\)\s*$/i, "").trim(); if (!t || looksLikeId(t)) return ""; return t; }
function nameLink(name, profilePath) { if (profilePath) { const src = profileUrl(profilePath); return `<a href="#" class="person-link" data-person-src="${esc(src)}" data-person-name="${esc(name)}">${esc(name)}</a>`; } return esc(name); }
function personList(items, includeProfile = true) { if (!Array.isArray(items) || !items.length) return ""; return items.map(it => { if (it == null) return ""; if (typeof it === "number" || typeof it === "boolean" || typeof it === "function") return ""; if (typeof it === "string") { const n = cleanPersonName(it); return n ? (includeProfile ? nameLink(n, null) : esc(n)) : ""; } if (typeof it === "object") { const candidates = [it.name, it.original_name, it.full_name, it.title, it.label]; let name = ""; for (const cand of candidates) if (typeof cand === "string" && cand.trim()) { const cleaned = cleanPersonName(cand); if (cleaned) { name = cleaned; break; } } if (!name) return ""; return includeProfile ? nameLink(name, it.profile_path) : esc(name); } return ""; }).filter(Boolean).join(", "); }
function renderLocationCountBadge(m) { const count = m.location_count; if (count == null || count <= 0) return ""; const src = m.location_count_source || ""; const label = (src === "ai" || src === "ai-mode") ? "yapay zeka" : "tahmini"; return `<span class="location-mode-badge" data-source="${esc(src)}">Mekân: ${esc(count)} <em class="estimated">(${label})</em></span>`; }
function renderMovieLists(m) { if (!Array.isArray(m.movie_lists) || !m.movie_lists.length) return ""; return m.movie_lists.map(l => { const name = String(l.name || "").replace(/_/g, " "); return `<span class="list-badge">${esc(name)}${l.position ? ` #${l.position}` : ""}</span>`; }).join(""); }
