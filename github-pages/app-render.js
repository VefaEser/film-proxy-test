// app-render.js — Faz F: poster palette strip kaldırıldı (analiz arka planda devam eder)
// ✅ FAZ H: formatFamilyContent — propaganda details + freeText gösterimi.
function langLabel(code) {
  if (!code) return "";
  const opt = (STATIC_OPTIONS.original_language || []).find(o => String(o.id) === String(code));
  return opt?.label || code;
}
function enumLabel(field, value) {
  if (value == null) return null;
  const opts = STATIC_OPTIONS[field] || [];
  const arr = Array.isArray(value) ? value : [value];
  const labels = arr.map(v => { const o = opts.find(x => String(x.id) === String(v)); return o ? o.label : String(v); }).filter(Boolean);
  return labels.length ? labels.join(", ") : null;
}
function formatFamilyContent(fc) {
  if (!fc || typeof fc !== "object") return null;
  const traits = Array.isArray(FAMILY_TRAITS) ? FAMILY_TRAITS : [];
  const orderedKeys = traits.map(t => t.key);
  const known = new Set(orderedKeys.length ? orderedKeys : ["tobacco","alcohol","drugs","sex_nudity","violence","crimes_against_humanity","terror","illegal","lgbt","pedophilia","unmarried","profanity","disturbing","racism","propaganda"]);
  const rows = [];
  for (const key of (orderedKeys.length ? orderedKeys : Object.keys(fc))) {
    if (!known.has(key)) continue;
    const val = fc[key];
    if (!val || typeof val !== "object") continue;
    const label = (traits.find(t => t.key === key)?.label) || TRAIT_TR[key] || key;
    const parts = [];
    const intensity = INTENSITY_TR[val.intensity] || "";
    const approach = APPROACH_TR[val.approach] || "";
    if (intensity) parts.push(intensity);
    if (approach) parts.push(approach);
    if (key === "sex_nudity") {
      const rawDetails = Array.isArray(val.details)
        ? val.details
        : (Array.isArray(val.details?.include) ? val.details.include : []);
      const details = rawDetails.map(item => {
        if (item && typeof item === "object") {
          if (item.label) return item.label;
          const id = String(item.id || "");
          return (STATIC_OPTIONS.sex_details || []).find(o => String(o.id) === id)?.label || id;
        }
        const id = String(item || "");
        return (STATIC_OPTIONS.sex_details || []).find(o => String(o.id) === id)?.label || id;
      }).filter(Boolean);
      if (details.length) parts.push(`Cinsellik ve çıplaklık düzeyi: ${details.join(", ")}`);
    }
    if (key === "propaganda") {
      const types = (val.details?.include || []).map(d => d.label || d.id).filter(Boolean);
      if (types.length) parts.push(`Propaganda türü: ${types.join(", ")}`);
      if (val.freeText) parts.push(`Açıklama: ${String(val.freeText)}`);
    }
    if (parts.length) rows.push(`<div class="family-guide-item"><strong>${esc(label)}</strong><span>${parts.map(esc).join(" / ")}</span></div>`);
  }
  return rows.length ? `<div class="family-guide-list">${rows.join("")}</div>` : null;
}

const FIELD_SOURCE_MAP = {
  tmdb: ["genres","genres_ids","spoken_languages","spoken_languages_ids","original_language","production_countries","production_countries_ids","runtime","production_companies","production_companies_ids","original_poster_path","director","director_ids","writers","writers_ids","producers","cast","cast_ids","keywords","keywords_ids","vote_average","vote_count","poster_path","overview","release_date","title","original_title"],
  omdb: ["imdbRating","imdbVotes","imdbID","imdb_id","omdb_directors","actors","rated","awards","metascore","boxOffice","omdb_poster"],
  wikidata: ["original_work","filming_locations","filming_countries","awards_ids","nominated_ids"],
  llm: ["story_locations","related_films","related_films_detail","location_mode","location_count","story_period","story_geography","character_traits","narrative_style","narrative_pace","production_category","cinema_approach","technical_style","sound","reality","story_dimensions","family_content","night_ratio","day_ratio","indoor_ratio","dialogue_density","color_ratio","aspect_ratio","season","color_style","subgenres","tropes","themes"],
  subtitles: ["dialogue_density_subtitle"],
  filmmap: ["filmmap_locations"],
  metatake: ["metatake_locations","metatake_confidence"],
  commons: ["commons_images"],
  tavily: ["web_evidence"],
  user: ["user_rating"]
};
function fieldSourceOf(field) {
  for (const [src, fields] of Object.entries(FIELD_SOURCE_MAP)) if (fields.includes(field)) return src;
  return "unknown";
}

const POSTER_PLACEHOLDER_SVG = "data:image/svg+xml;charset=utf-8,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 width=%22185%22 height=%22278%22%3E%3Crect width=%22185%22 height=%22278%22 fill=%22%23374151%22/%3E%3C/svg%3E";

function renderFilmCard(m) {
  const original = m.original_title || m.title || m.imdbID || m.imdb_id || (m.id != null ? `TMDB #${m.id}` : "Bilinmeyen Film");
  const trTitle = m.title && m.title !== m.original_title ? m.title : "";
  const year = yearOf(m);
  const imdb = m.imdbRating || null;
  const imdbVotesFmt = formatVotes(m.imdbVotes);
  const imdbIdForLink = m.imdbID || m.imdb_id || "";
  const genres = Array.isArray(m.genres) ? m.genres.join(", ") : "";
  const countries = Array.isArray(m.production_countries) ? m.production_countries.map(shortCountry).join(", ") : "";
  const langs = Array.isArray(m.spoken_languages) ? m.spoken_languages.join(", ") : "";
  const origLangCode = m.original_language || "";
  const origLangLabel = langLabel(origLangCode);
  const directors = Array.isArray(m.director) && m.director.length ? m.director : (m.omdb_directors ? m.omdb_directors.split(",").map(s => ({ name: s.trim(), profile_path: null })) : []);
  const writers = Array.isArray(m.writers) ? m.writers : [];
  const actors = Array.isArray(m.cast) && m.cast.length ? m.cast : (Array.isArray(m.actors) ? m.actors.map(n => ({ name: n, profile_path: null })) : []);
  const producers = Array.isArray(m.producers) ? m.producers : [];
  const companies = Array.isArray(m.production_companies) ? m.production_companies : [];
  const keywords = Array.isArray(m.keywords) ? m.keywords : [];
  const userRating = m.user_rating != null ? m.user_rating : null;
  const siteRating = m.site_rating != null ? Number(m.site_rating) : null;
  const siteRatingCount = m.site_rating_count != null ? Number(m.site_rating_count) : 0;
  const topRows = [];
  if (year) topRows.push(`<span class="film-year">${esc(year)}</span>`);
  if (imdb) {
    const imdbHtml = imdbIdForLink ? `<a href="https://www.imdb.com/title/${esc(imdbIdForLink)}/" target="_blank" rel="noopener" style="color:inherit;text-decoration:none;">IMDb ${esc(imdb)}${imdbVotesFmt ? ` <em style="font-style:italic;font-weight:400;opacity:0.75;">(${esc(imdbVotesFmt)})</em>` : ""}</a>` : `IMDb ${esc(imdb)}${imdbVotesFmt ? ` <em style="font-style:italic;font-weight:400;opacity:0.75;">(${esc(imdbVotesFmt)})</em>` : ""}`;
    topRows.push(`<span class="imdb-rating">${imdbHtml}</span>`);
  }
  if (genres) topRows.push(`<span class="film-genres">${esc(genres)}</span>`);
  if (m.runtime != null) topRows.push(`<span class="film-runtime">${esc(m.runtime)} dk</span>`);
  if (directors.length) topRows.push(`<span class="film-director">Yönetmen: ${personList(directors)}</span>`);
  if (countries) topRows.push(`<span class="film-countries">${esc(countries)}</span>`);
  const listBadges = renderMovieLists(m) + (m._sortLabel ? `<span class="list-badge" style="background:rgba(96,165,250,0.15);color:#60a5fa;">${esc(m._sortLabel)}</span>` : "");
  const tmdbUrl = m.id != null ? `https://www.themoviedb.org/movie/${m.id}` : "";
  const tmdbRatingHtml = m.vote_average != null ? `<a href="${tmdbUrl}" target="_blank" rel="noopener" style="color:#34d399;text-decoration:none;font-weight:700;">${Number(m.vote_average).toFixed(1)}</a> <em style="font-style:italic;opacity:0.75;font-weight:400;">(${m.vote_count != null ? formatVotes(m.vote_count) + " oy" : "—"})</em>` : null;
  const imdbIdDisplay = imdbIdForLink ? (imdbIdForLink.startsWith("tt") ? imdbIdForLink : `tt${imdbIdForLink}`) : null;
  const siteRatingDetail = siteRating != null && siteRatingCount > 0
    ? `<span class="site-rating-badge" data-rating-stats-id="${esc(m.id)}" data-rating-stats-imdb="${esc(imdbIdForLink)}" style="color:#f472b6;font-weight:700;cursor:pointer;" title="Puan dağılımını gör">${esc(siteRating)} <em style="font-style:italic;opacity:0.75;font-weight:400;">(${siteRatingCount} oy)</em></span>`
    : null;

  const detailRows = [
    ["Filmin ana dili (original)", origLangLabel || null],
    ["Filmde konuşulan diller (spoken)", langs || null],
    ["TMDB Puanı", tmdbRatingHtml, true],
    ["IMDb ID", imdbIdDisplay ? `<a href="https://www.imdb.com/title/${esc(imdbIdDisplay)}/" target="_blank" rel="noopener" style="color:#fbbf24;text-decoration:none;">${esc(imdbIdDisplay)}</a>` : null, true],
    ["Site Puanı", siteRatingDetail, true],
    ["Üye puanı", userRating != null ? String(userRating) : null],
    ["Senarist", writers.length ? personList(writers) : null, true],
    ["Oyuncular", actors.length ? personList(actors) : null, true],
    ["Yapımcı", producers.length ? personList(producers) : null, true],
    ["Yapım Şirketleri", companies.length ? companies.map(esc).join(", ") : null],
    ["Yapım Ülkeleri", countries || null],
    ["Tür", genres || null],
    ["Alt Türler", enumLabel("subgenres", m.subgenres)],
    ["Klişeler / Anlatı Motifleri", enumLabel("tropes", m.tropes)],
    ["Temalar", enumLabel("themes", m.themes)],
    ["Anahtar Kelimeler", keywords.length ? keywords.map(esc).join(", ") : null],
    ["Yaş Sınırı", m.rated ?? null],
    ["Ödüller", m.awards ?? null],
    ["Metascore", m.metascore ?? null],
    ["Hasılat", m.boxOffice ?? null],
    ["Hikâye Dönemi", enumLabel("story_period", m.story_period)],
    ["Coğrafya", enumLabel("story_geography", m.story_geography)],
    ["Hikâye Yeri", enumLabel("story_locations", m.story_locations)],
    ["Çekim Yeri", Array.isArray(m.filming_locations) ? m.filming_locations.join(", ") : null],
    ["Mevsim", enumLabel("season", m.season)],
    ["Karakter Niteliği", enumLabel("character_traits", m.character_traits)],
    ["Anlatım Tarzı (Yapı)", enumLabel("narrative_style", m.narrative_style)],
    ["Anlatım Temposu", enumLabel("narrative_pace", m.narrative_pace)],
    ["Yapım Kategorisi", enumLabel("production_category", m.production_category)],
    ["Sinemasal Yaklaşım", enumLabel("cinema_approach", m.cinema_approach)],
    ["Teknik Stil", enumLabel("technical_style", m.technical_style)],
    ["Ses", enumLabel("sound", m.sound)],
    ["Gerçeklik", enumLabel("reality", m.reality)],
    ["Filmin diğer filmlerle ilgisi", enumLabel("story_dimensions", m.story_dimensions)],
    ["Renk Stili", enumLabel("color_style", m.color_style)],
    ["En-Boy Oranı", enumLabel("aspect_ratio", m.aspect_ratio)],
    ["Gece/Gündüz", m.day_ratio != null ? `${100 - m.day_ratio}% gece / ${m.day_ratio}% gündüz` : null],
    ["İç/Dış Mekân", m.indoor_ratio != null ? `${m.indoor_ratio}% iç / ${100 - m.indoor_ratio}% dış` : null],
    ["Diyalog Yoğunluğu", m.dialogue_density != null ? `${m.dialogue_density}%` : (m.dialogue_density_subtitle != null ? `${m.dialogue_density_subtitle}% (altyazı)` : null)],
    ["Mekân Sayısı", m.location_count != null ? `${m.location_count}${m.location_count_source === "ai" || m.location_count_source === "ai-mode" ? " (YZ)" : m.location_count_source ? " (tahmini)" : ""}` : null],
    ["Aile Rehberi", formatFamilyContent(m.family_content), true],
    ["Özgün Eser", m.original_work ?? null],
    ["İlişkili Filmler", (() => { const rf = m.related_films_detail || m.related_films; if (!Array.isArray(rf) || !rf.length) return null; return rf.map(r => { if (typeof r === "string") return esc(r); const t = esc(r.title || ""); const y = r.year ? ` (${esc(r.year)})` : ""; const reason = r.reason ? ` — ${esc(r.reason)}` : ""; return t ? `${t}${y}${reason}` : ""; }).filter(Boolean).join("; "); })(), true]
  ];
  const detailHtml = detailRows.map(([label, value, isHtml]) => { const display = (value == null || value === "") ? "—" : value; const inner = isHtml && value != null ? display : esc(display); return `<div class="detail-row"><span class="label">${esc(label)}</span><span class="value">${inner}</span></div>`; }).join("");
  const overview = m.overview || "";
  const overviewHtml = overview ? `<div class="film-overview"><p>${esc(overview)}</p></div>` : "";
  const poster = posterUrl(m, "w185");
  const gUrl = googleUrl(original, year);
  const csvBadge = m._csv_cache ? `<span class="list-badge" style="background:rgba(192,132,252,0.15);color:#c084fc;">CSV önbellek</span>` : "";
  const posterOnError = `this.onerror=null;this.src='${POSTER_PLACEHOLDER_SVG}';`;
  return `<article class="film-card" data-movie-id="${esc(m.id)}" data-imdb-id="${esc(imdbIdForLink)}"><button type="button" class="film-refresh" data-refresh-id="${esc(m.id)}" title="Yenile" aria-label="Yenile"><span class="icon">⟳</span></button><div class="film-title-block"><h3 class="film-title"><a href="${esc(gUrl)}" target="_blank" rel="noopener">${esc(original)}</a></h3>${trTitle ? `<div class="film-title-tr">${esc(trTitle)}</div>` : ""}</div><div class="film-body"><div class="film-poster-wrap">${poster ? `<img class="film-poster" src="${esc(poster)}" alt="" loading="lazy" data-full-src="${esc(posterUrl(m, "w342"))}" data-poster="1" onerror="${posterOnError}">` : `<div class="film-poster" aria-hidden="true"></div>`}</div><div class="film-info"><div class="film-meta-line">${topRows.join("")}</div>${listBadges || csvBadge ? `<div class="film-badges-row">${listBadges}${csvBadge}</div>` : ""}</div></div><div class="film-bottom"><div class="film-actions"><button type="button" data-toggle="details" data-target="det-${esc(m.id)}">Daha fazla</button><button type="button" data-images-id="${esc(m.id)}" data-images-title="${esc(original)}" data-images-original="${esc(m.original_title || original)}" data-images-imdb="${esc(imdbIdForLink || "")}">Görseller</button><button type="button" class="source-btn" data-source-info="1" title="Kaynak bilgileri">ℹ️</button></div><div class="film-gallery" id="gal-${esc(m.id)}"></div><div class="film-details" id="det-${esc(m.id)}">${detailHtml}${overviewHtml}</div></div></article>`;
}
function renderFilmList(movies, container, filters = {}) {
  if (!movies.length) { container.innerHTML = `<p class="empty">Sonuç bulunamadı.</p>`; return; }
  const notes = [];
  const semanticUsed = movies.some(m => m.semantic_used);
  const semanticOk = movies.some(m => m.semantic_ok);
  const stage1Err = movies.find(m => m.stage1_error);
  if (semanticUsed && !semanticOk && stage1Err) notes.push("Semantik filtre hatası: " + String(stage1Err.stage1_error).slice(0, 80));
  if (movies.some(m => m.unknown)) notes.push("Bazı alanlar bilinmiyor.");
  const header = notes.length ? `<div class="list-note">${notes.map(esc).join(" ")}</div>` : "";
  container.innerHTML = header + movies.map(m => renderFilmCard(m, filters)).join("");
}
let activeTooltip = null;
let searchAbort = null;
function hideTooltip() { if (!activeTooltip) return; activeTooltip.tip.remove(); activeTooltip.btn.classList.remove("show"); activeTooltip = null; }
function showTooltip(btn) {
  hideTooltip();
  const key = btn.dataset.info;
  let text = FILTER_INFO[key] || "";
  if (!text && key?.startsWith("filter_info.family_")) text = FILTER_INFO["filter_info.family_content"] || "";
  if (!text) return;
  const tip = document.createElement("div");
  tip.className = "info-tooltip";
  tip.textContent = text;
  tip.style.zIndex = "100000";
  document.body.appendChild(tip);
  const rect = btn.getBoundingClientRect(); const tipRect = tip.getBoundingClientRect();
  let left = rect.left + rect.width / 2 - tipRect.width / 2;
  let top = rect.top - tipRect.height - 8;
  if (left < 8) left = 8;
  if (left + tipRect.width > window.innerWidth - 8) left = window.innerWidth - tipRect.width - 8;
  if (top < 8) top = rect.bottom + 8;
  tip.style.left = left + "px"; tip.style.top = top + "px";
  tip.classList.add("show");
  btn.classList.add("show");
  activeTooltip = { tip, btn };
}
document.addEventListener("mouseover", (e) => { const btn = e.target.closest?.(".info-btn"); if (btn && btn !== activeTooltip?.btn) showTooltip(btn); });
document.addEventListener("mouseout", (e) => { const btn = e.target.closest?.(".info-btn"); if (btn && activeTooltip?.btn === btn) { const to = e.relatedTarget; if (!to || !to.closest?.(".info-tooltip")) hideTooltip(); } });
document.addEventListener("click", (e) => { const btn = e.target.closest?.(".info-btn"); if (btn) { e.stopPropagation(); if (activeTooltip?.btn === btn) hideTooltip(); else showTooltip(btn); return; } if (!e.target.closest?.(".info-tooltip")) hideTooltip(); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape") hideTooltip(); });
function addInfoButton(parent, infoKey) { if (!parent || parent.querySelector(".info-btn")) return; const btn = document.createElement("button"); btn.type = "button"; btn.className = "info-btn"; btn.dataset.info = infoKey; btn.setAttribute("aria-label", "Bilgi"); btn.textContent = "ℹ️"; parent.appendChild(btn); }
function injectInfoButtons() {
  document.querySelectorAll("[data-ms][data-name]").forEach(root => { const label = root.querySelector(".ms-label"); if (label) addInfoButton(label, `filter_info.${root.dataset.name}`); });
  const scoreInfo = { imdbMin: "filter_info.imdbMin", imdbMax: "filter_info.imdbMin", imdbVotesMin: "filter_info.imdbVotesMin", tmdbMin: "filter_info.tmdbMin", tmdbMax: "filter_info.tmdbMin", tmdbVotesMin: "filter_info.tmdbVotesMin", yearMin: "filter_info.yearMin", yearMax: "filter_info.yearMin", runtimeMin: "filter_info.runtimeMin", runtimeMax: "filter_info.runtimeMin", locationMin: "filter_info.locationMin", locationMax: "filter_info.locationMin" };
  for (const [id, key] of Object.entries(scoreInfo)) { const label = document.getElementById(id)?.closest(".score-field")?.querySelector("label"); if (label) addInfoButton(label, key); }
  const ratioInfo = { enableLight: "filter_info.dayRatio", enablePlace: "filter_info.outdoorRatio", enableDialogue: "filter_info.dialogueDensity" };
  for (const [id, key] of Object.entries(ratioInfo)) { const label = document.getElementById(id)?.closest(".ratio-head")?.querySelector("label"); if (label) addInfoButton(label, key); }
  ["charMainMin","charMainMax","charSuppMin","charSuppMax","charExtraMin","charExtraMax"].forEach(id => { const label = document.getElementById(id)?.closest(".score-field")?.querySelector("label"); if (label) addInfoButton(label, "filter_info.characterDensity"); });
  const ratedLabel = document.getElementById("ratedLabel"); if (ratedLabel) addInfoButton(ratedLabel, "filter_info.rated");
}

// Ayrı kart örneklerinin birbirini etkilememesi için ayrıntı yükleme durumu kart bazındadır.
const DETAILS_FETCHED = new WeakMap();
const ARTICLE_MOVIE = new WeakMap();
window.ARTICLE_MOVIE = ARTICLE_MOVIE;
const REFRESH_STATE = new WeakMap();
const BATCH_TIMEOUT_MS = 30000;
const SORT_STRATEGIES = ["vote_average.desc", "popularity.desc", "primary_release_date.desc", "revenue.desc", "vote_count.desc"];
let LIGHTBOX_ITEMS = [];
let LIGHTBOX_INDEX = -1;
function ensureLightbox() {
  let lb = document.getElementById("lightbox");
  if (!lb) {
    lb = document.createElement("div");
    lb.id = "lightbox"; lb.className = "lightbox";
    lb.setAttribute("role", "dialog"); lb.setAttribute("aria-modal", "true");
    lb.style.zIndex = "100000";
    lb.innerHTML = `<button type="button" class="lightbox-close" aria-label="Kapat">✕</button><button type="button" class="lightbox-nav lightbox-prev" aria-label="Önceki görsel">‹</button><img alt=""><button type="button" class="lightbox-nav lightbox-next" aria-label="Sonraki görsel">›</button>`;
    document.body.appendChild(lb);
  }
  if (!lb.querySelector("img")) lb.insertAdjacentHTML("beforeend", `<img alt="">`);
  if (!lb.querySelector(".lightbox-prev")) lb.insertAdjacentHTML("beforeend", `<button type="button" class="lightbox-nav lightbox-prev" aria-label="Önceki görsel">‹</button>`);
  if (!lb.querySelector(".lightbox-next")) lb.insertAdjacentHTML("beforeend", `<button type="button" class="lightbox-nav lightbox-next" aria-label="Sonraki görsel">›</button>`);
  const img = lb.querySelector("img");
  const close = () => { lb.classList.remove("open"); LIGHTBOX_ITEMS = []; LIGHTBOX_INDEX = -1; };
  const showAt = (index) => {
    if (!LIGHTBOX_ITEMS.length) return;
    LIGHTBOX_INDEX = (index + LIGHTBOX_ITEMS.length) % LIGHTBOX_ITEMS.length;
    const item = LIGHTBOX_ITEMS[LIGHTBOX_INDEX];
    img.src = item.src; img.alt = item.alt || "";
    lb.classList.toggle("has-navigation", LIGHTBOX_ITEMS.length > 1);
    lb.querySelector(".lightbox-prev").disabled = LIGHTBOX_ITEMS.length < 2;
    lb.querySelector(".lightbox-next").disabled = LIGHTBOX_ITEMS.length < 2;
  };
  const open = (items, index = 0) => {
    LIGHTBOX_ITEMS = Array.isArray(items) ? items.filter(x => x && x.src) : [];
    if (!LIGHTBOX_ITEMS.length) return;
    showAt(index); lb.style.zIndex = "100000"; lb.classList.add("open");
  };
  if (lb.dataset.navigationBound !== "1") {
    lb.dataset.navigationBound = "1";
    lb.addEventListener("click", (e) => {
      if (e.target === lb || e.target.classList.contains("lightbox-close")) { close(); return; }
      if (e.target.closest(".lightbox-prev")) { e.stopPropagation(); showAt(LIGHTBOX_INDEX - 1); return; }
      if (e.target.closest(".lightbox-next")) { e.stopPropagation(); showAt(LIGHTBOX_INDEX + 1); }
    });
    document.addEventListener("keydown", (e) => {
      if (!lb.classList.contains("open")) return;
      if (e.key === "Escape") close();
      else if (e.key === "ArrowLeft" && LIGHTBOX_ITEMS.length > 1) { e.preventDefault(); showAt(LIGHTBOX_INDEX - 1); }
      else if (e.key === "ArrowRight" && LIGHTBOX_ITEMS.length > 1) { e.preventDefault(); showAt(LIGHTBOX_INDEX + 1); }
    });
    let startX = null, startY = null, startPointer = null;
    lb.addEventListener("pointerdown", (e) => {
      if (!lb.classList.contains("open") || LIGHTBOX_ITEMS.length < 2 || e.target.closest("button")) return;
      startX = e.clientX; startY = e.clientY; startPointer = e.pointerId;
    }, { passive: true });
    lb.addEventListener("pointerup", (e) => {
      if (startX == null || e.pointerId !== startPointer) return;
      const dx = e.clientX - startX, dy = e.clientY - startY;
      startX = startY = startPointer = null;
      if (Math.abs(dx) >= 45 && Math.abs(dx) > Math.abs(dy) * 1.2) showAt(LIGHTBOX_INDEX + (dx < 0 ? 1 : -1));
    }, { passive: true });
    lb.addEventListener("pointercancel", () => { startX = startY = startPointer = null; }, { passive: true });
  }
  return { element: lb, image: img, open, close };
}

async function doRefresh(card, btn, forceAll) {
  if (!card || !btn || btn.classList.contains("spinning")) return;
  btn.classList.add("spinning");
  try { await refreshMovie(card, true); }
  catch (err) { console.error("[refresh error]", err); btn.classList.add("error"); setTimeout(() => btn.classList.remove("error"), 2000); alert("Yenileme başarısız: " + (err.message || err)); }
  finally { btn.classList.remove("spinning"); }
}

function bindFilmCardEvents(container) {
  const lightboxApi = ensureLightbox();
  container.addEventListener("pointerdown", (e) => {
    const btn = e.target.closest(".film-refresh");
    if (!btn) return;
    const card = btn.closest(".film-card");
    if (!card) return;
    const st = REFRESH_STATE.get(btn);
    if (st?.active) return;
    btn.classList.add("pressing");
    const timer = setTimeout(() => {
      btn.classList.remove("pressing");
      btn.classList.add("long-success");
      setTimeout(() => btn.classList.remove("long-success"), 3000);
      const s = REFRESH_STATE.get(btn);
      if (s) s.fired = true;
      doRefresh(card, btn, true);
    }, 4000);
    REFRESH_STATE.set(btn, { active: true, fired: false, timer });
  });
  container.addEventListener("pointerup", (e) => { const btn = e.target.closest(".film-refresh"); if (!btn) return; const st = REFRESH_STATE.get(btn); if (!st) return; clearTimeout(st.timer); btn.classList.remove("pressing"); if (!st.fired) { const card = btn.closest(".film-card"); if (card) doRefresh(card, btn, false); } REFRESH_STATE.delete(btn); });
  container.addEventListener("pointerleave", (e) => { const btn = e.target.closest(".film-refresh"); if (!btn) return; const st = REFRESH_STATE.get(btn); if (st?.active) { clearTimeout(st.timer); btn.classList.remove("pressing"); REFRESH_STATE.delete(btn); } });
  container.addEventListener("pointercancel", (e) => { const btn = e.target.closest(".film-refresh"); if (!btn) return; const st = REFRESH_STATE.get(btn); if (st?.active) { clearTimeout(st.timer); btn.classList.remove("pressing"); REFRESH_STATE.delete(btn); } });
  container.addEventListener("click", async (e) => {
    const siteBadge = e.target.closest("[data-rating-stats-id]");
    if (siteBadge) {
      e.preventDefault();
      e.stopPropagation();
      const sid = siteBadge.dataset.ratingStatsId;
      const simdb = siteBadge.dataset.ratingStatsImdb;
      const fn = window.showRatingDistribution || (window.UserUI && window.UserUI.showRatingDistribution);
      if (typeof fn === "function") {
        try { fn(sid, simdb); }
        catch (err) { console.error("[site-rating] hata:", err); alert("Grafik açılırken hata: " + (err.message || err)); }
      } else {
        alert("Puan dağılımı şu an yüklenemedi. Sayfayı Ctrl+Shift+R ile yenileyin.");
      }
      return;
    }
    const sourceBtn = e.target.closest("[data-source-info]"); if (sourceBtn) { e.preventDefault(); const card = sourceBtn.closest(".film-card"); const movie = ARTICLE_MOVIE.get(card); if (movie) showSourceInfo(movie); return; }
    const person = e.target.closest("a.person-link"); if (person) { e.preventDefault(); const src = person.dataset.personSrc; if (src) lightboxApi.open([{ src, alt: person.dataset.personName || "" }]); return; }
    const poster = e.target.closest("img.film-poster"); if (poster && poster.dataset.fullSrc) { lightboxApi.open([{ src: poster.dataset.fullSrc, alt: poster.alt || "" }]); return; }
    const galleryImg = e.target.closest(".film-gallery img"); if (galleryImg) { const galleryItems = [...galleryImg.closest(".film-gallery").querySelectorAll("img")].map(image => ({ src: image.dataset.fullSrc || image.src, alt: image.alt || "" })); const currentIndex = [...galleryImg.closest(".film-gallery").querySelectorAll("img")].indexOf(galleryImg); lightboxApi.open(galleryItems, currentIndex); return; }
    const btn = e.target.closest("button"); if (!btn) return;
    if (btn.dataset.toggle === "details") {
      const card = btn.closest(".film-card"); const detEl = document.getElementById(btn.dataset.target); if (!detEl || !card) return;
      const isOpen = detEl.classList.contains("open");
      if (isOpen) { detEl.classList.remove("open"); btn.textContent = "Daha fazla"; return; }
      detEl.classList.add("open"); btn.textContent = "Daha az";
      const movieId = card.dataset.movieId; const movie = ARTICLE_MOVIE.get(card); if (!movie) return;
      const previousDetailState = DETAILS_FETCHED.get(card);
      if (previousDetailState?.status === "loading" || previousDetailState?.status === "loaded") return;
      const detailRequest = Symbol(`details:${movieId}`);
      DETAILS_FETCHED.set(card, { status: "loading", request: detailRequest });
      const loadingEl = document.createElement("p"); loadingEl.className = "detail-loading"; loadingEl.textContent = "Ek detaylar yükleniyor..."; detEl.appendChild(loadingEl);
      fetchMovieDetails(movie, true).then(updated => {
        loadingEl.remove();
        const currentState = DETAILS_FETCHED.get(card);
        if (currentState?.request !== detailRequest) return;
        if (!card.isConnected) { DETAILS_FETCHED.delete(card); return; }
        if (!updated || typeof updated !== "object") { DETAILS_FETCHED.delete(card); return; }
        const merged = { ...movie, ...updated }; ARTICLE_MOVIE.set(card, merged);
        const idx = searchState.lastMovies.findIndex(x => String(x.id) === String(movie.id)); if (idx >= 0) searchState.lastMovies[idx] = { ...searchState.lastMovies[idx], ...updated };
        const wrapper = document.createElement("div"); wrapper.innerHTML = renderFilmCard(merged, window.__lastFilters || {});
        const newCard = wrapper.firstElementChild;
        const newDetEl = newCard?.querySelector(".film-details");
        if (newDetEl && detEl.isConnected) detEl.innerHTML = newDetEl.innerHTML;
        const cardMeta = card.querySelector(".film-meta-line"); const newMeta = newCard?.querySelector(".film-meta-line"); if (cardMeta && newMeta) cardMeta.innerHTML = newMeta.innerHTML;
        DETAILS_FETCHED.set(card, { status: "loaded" });
      }).catch(err => {
        loadingEl.remove();
        if (DETAILS_FETCHED.get(card)?.request === detailRequest) DETAILS_FETCHED.delete(card);
        console.warn("details:", err.message);
      });
      return;
    }
    if (btn.dataset.imagesId) {
      const card = btn.closest(".film-card"); const gallery = card.querySelector(".film-gallery"); if (!gallery) return;
      if (gallery.classList.contains("open")) { gallery.classList.remove("open"); btn.textContent = "Görseller"; return; }
      btn.disabled = true; btn.textContent = "Yükleniyor...";
      try { const params = new URLSearchParams({ id: btn.dataset.imagesId, title: btn.dataset.imagesTitle || "", original_title: btn.dataset.imagesOriginal || "", imdb_id: btn.dataset.imagesImdb || "" }); const res = await fetch(`${API_BASE}/images?${params.toString()}`, { credentials: "include" }); if (!res.ok) throw new Error(`Görseller: ${res.status}`); const data = await res.json(); const images = Array.isArray(data.images) ? data.images.slice(0, 20) : []; if (!images.length) gallery.innerHTML = ""; else gallery.innerHTML = images.map(img => { const thumb = `${API_BASE}${img.thumbnailPath || `/image/thumbnail?src=${encodeURIComponent(img.url)}`}`; const sourceKey = String(img.source || "").toLowerCase(); const sourceLabels = { crawlora: ["Cl", "Crawlora"], tmdb: ["Tm", "TMDB"], commons: ["Cm", "Wikimedia Commons"], wikidata: ["Wd", "Wikidata"] }; const sourceInfo = sourceLabels[sourceKey] || ["?", "Bilinmeyen kaynak"]; const sourceLabel = sourceInfo[0]; return `<div class="gallery-item"><img src="data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=" alt="${esc(img.title || "")}" title="${esc(img.title || sourceInfo[1])}" loading="lazy" data-source="${esc(img.source || "")}" data-thumb-url="${esc(thumb)}"><span class="gallery-source" title="${esc(sourceInfo[1])}">${sourceLabel}</span></div>`; }).join("");
      const thumbnailResults = await Promise.all([...gallery.querySelectorAll("img[data-thumb-url]")].map(async image => {
        try {
          const response = await fetch(image.dataset.thumbUrl, { credentials: "include", cache: "no-store" });
          if (!response.ok) throw new Error(`HTTP ${response.status}`);
          const contentType = (response.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
          const declaredLength = Number(response.headers.get("content-length") || 0);
          if (contentType !== "image/webp") throw new Error("Sunucu 20 KB WebP küçük resmi döndürmedi.");
          if (response.headers.get("x-image-verified") !== "1") throw new Error("Sunucu 20 KB doğrulama başlığını göndermedi; görsel reddedildi.");
          if (declaredLength > 20480) throw new Error(`Sunucu sınırı aştı: ${declaredLength} bayt.`);
          const blob = await response.blob();
          if (blob.size > 20480) throw new Error(`Görsel ${blob.size} bayt; 20 KB sınırını aşıyor.`);
          if (blob.type && !blob.type.toLowerCase().includes("image/webp")) throw new Error("Görsel biçimi WebP değil.");
          // CSP'de data: zaten izinli. Blob URL yerine doğrulanmış küçük WebP'yi
          // data URL olarak kullan; böylece blob: img-src politikası/cache sorunu görüntüyü engellemez.
          const dataUrl = await new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result || ""));
            reader.onerror = () => reject(new Error("Doğrulanmış görsel data URL'ye çevrilemedi."));
            reader.readAsDataURL(blob);
          });
          if (!dataUrl.startsWith("data:image/webp;base64,")) throw new Error("WebP data URL oluşturulamadı.");
          image.src = dataUrl;
          image.dataset.fullSrc = dataUrl;
          image.dataset.verifiedBytes = String(blob.size);
          return true;
        } catch (error) {
          console.error("[gallery-thumbnail-rejected]", error);
          const item = image.closest(".gallery-item");
          if (item) item.remove(); else image.remove();
          return false;
        }
      }));
      if (!thumbnailResults.some(Boolean)) gallery.innerHTML = "";
      gallery.classList.add("open"); btn.textContent = "Görselleri gizle";
      // Visual analysis runs silently; status/error text must never alter the gallery grid.
      if (images.length && data.analysisStatus !== "complete" && gallery.dataset.analysisStarted !== "1") {
        gallery.dataset.analysisStarted = "1";
        fetch(`${API_BASE}/visual/analyze`, { method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ movieId: btn.dataset.imagesId }) })
          .then(async r => { const result = await r.json(); if (!r.ok) throw new Error(result.error || `Analiz HTTP ${r.status}`); })
          .catch(err => { console.warn("[visual-analysis]", err); gallery.dataset.analysisStarted = "0"; });
      } }
      catch (err) { console.error("[gallery-load]", err); gallery.innerHTML = ""; gallery.classList.add("open"); btn.textContent = "Görselleri gizle"; }
      finally { btn.disabled = false; if (btn.textContent === "Yükleniyor...") btn.textContent = "Görseller"; }
      return;
    }
  });
}

function buildSourceHtml(movie) {
  const id = movie.id || "";
  const imdbId = movie.imdbID || movie.imdb_id || "";
  const title = movie.original_title || movie.title || "";
  const lines = [`Film: ${esc(title)}`, "", "▸ Kaynak Bağlantıları"];
  if (id) lines.push(`  • TMDB: https://www.themoviedb.org/movie/${id}`);
  if (imdbId) lines.push(`  • IMDb: https://www.imdb.com/title/${String(imdbId).replace(/^tt?/, "tt")}/`);
  const SKIP = new Set(["id","overview","poster_path","backdrop_path","title","original_title","release_date","user_rating","filter_match","filter_reasons","unknown","conflicts","semantic_used","semantic_ok","web_used","web_ok","ai_model_used","_source_errors","_fromCache","location_count","location_count_estimated","location_count_source","related_films_detail","movie_lists","stage1_error","stage2b_used","vote_average","vote_count","imdb_id","imdbID","genres","genres_ids","production_countries","production_countries_ids","production_companies","production_companies_ids","spoken_languages","spoken_languages_ids","keywords","keywords_ids","director","director_ids","writers","writers_ids","producers","cast","cast_ids","actors","omdb_directors","original_poster_path","omdb_poster","site_rating","site_rating_count"]);
  const grouped = {};
  for (const [field, val] of Object.entries(movie)) {
    if (SKIP.has(field)) continue;
    if (val == null || val === "" || (Array.isArray(val) && !val.length)) continue;
    const src = fieldSourceOf(field);
    if (!grouped[src]) grouped[src] = [];
    let display;
    if (Array.isArray(val)) display = val.length > 5 ? `${val.length} öğe` : val.map(x => typeof x === "object" ? (x.name || x.label || JSON.stringify(x).slice(0, 40)) : String(x)).join(", ").slice(0, 120);
    else if (typeof val === "object") display = "(nesne)";
    else display = String(val).slice(0, 120);
    grouped[src].push(`    ${field}: ${display}`);
  }
  const SOURCE_LABEL = { tmdb: "TMDB", omdb: "OMDb", wikidata: "Wikidata", llm: "Yapay Zekâ", subtitles: "Altyazı", filmmap: "FilmMap", metatake: "Metatake", commons: "Wikimedia Commons", tavily: "Tavily", user: "Kullanıcı", unknown: "Diğer" };
  lines.push("", "▸ Alan → Kaynak Dökümü");
  for (const [src, fields] of Object.entries(grouped)) { lines.push(`  [${SOURCE_LABEL[src] || src}]`); lines.push(...fields); }
  if (movie.site_rating != null && movie.site_rating_count > 0) { lines.push("", "▸ Site Puanı"); lines.push(`  Ortalama: ${movie.site_rating} (${movie.site_rating_count} oy)`); lines.push(`  Not: Tüm kullanıcıların puanları dahil edilir; isimler sadece puanını public yapanlar için gösterilir.`); }
  if (movie._source_errors?.length) { lines.push("", "▸ Kaynak Hataları"); for (const e of movie._source_errors) lines.push(`  ✗ ${e.source}: ${e.error}`); }
  return lines.join("\n");
}
async function showSourceInfo(movie) {
  const html = buildSourceHtml(movie);
  let modal = document.getElementById("sourceInfoModal");
  if (!modal) {
    modal = document.createElement("div");
    modal.id = "sourceInfoModal";
    modal.className = "lightbox";
    modal.style.zIndex = "100000";
    modal.innerHTML = `<div style="background:var(--card-bg);border:1px solid var(--card-border);border-radius:12px;max-width:720px;width:100%;padding:16px;max-height:85vh;display:flex;flex-direction:column;"><div style="display:flex;justify-content:space-between;margin-bottom:8px;"><strong>Kaynak Bilgileri</strong><button type="button" class="lightbox-close" style="position:static;width:32px;height:32px;">✕</button></div><div id="sourceInfoText" style="background:#0b1220;border-radius:8px;padding:10px;font-family:monospace;font-size:0.75rem;white-space:pre-wrap;overflow-y:auto;flex:1;min-height:0;"></div></div>`;
    document.body.appendChild(modal);
    modal.addEventListener("click", (e) => { if (e.target === modal || e.target.classList.contains("lightbox-close")) modal.classList.remove("open"); });
  }
  modal.querySelector("#sourceInfoText").textContent = html;
  modal.classList.add("open");
}

async function refreshMovie(cardEl, forceAll = true) {
  const movie = ARTICLE_MOVIE.get(cardEl);
  if (!movie) { console.warn("[refreshMovie] ARTICLE_MOVIE boş"); alert("Film verisi bulunamadı, sayfayı yenileyin."); return; }
  DETAILS_FETCHED.delete(cardEl);
  const filters = window.__lastFilters || {};
  const data = await runResearch([movie], filters, { refresh: true, forceAll: true });
  const updated = data[0];
  if (!updated || !cardEl) { alert("Yenileme sonuç döndürmedi."); return; }
  const merged = { ...movie, ...updated };
  const wrapper = document.createElement("div");
  wrapper.innerHTML = renderFilmCard(merged, filters);
  const newEl = wrapper.firstElementChild;
  ARTICLE_MOVIE.set(newEl, merged);
  cardEl.replaceWith(newEl);
}