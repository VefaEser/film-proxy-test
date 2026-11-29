// app-2.js — Faz E: iki havuz + şeffaflık raporu
// ✅ FAZ H: describeActiveFilters — propaganda details + freeText chip'e eklendi.
async function bulkRefresh() {
  if (!searchState.lastMovies.length) return;
  const btn = document.getElementById("bulkRefreshBtn"); if (!btn || btn.classList.contains("spinning")) return;
  const listEl = document.getElementById("resultsList"); if (!listEl) return;
  const cards = Array.from(listEl.querySelectorAll(".film-card")); if (!cards.length) return;
  btn.classList.add("spinning"); btn.disabled = true;
  const countEl = btn.querySelector(".count");
  for (let i = 0; i < cards.length; i++) { if (countEl) countEl.textContent = `${i + 1}/${cards.length}`; try { await refreshMovie(cards[i], true); } catch (e) { console.error(e); } }
  if (countEl) countEl.textContent = ""; btn.disabled = false; btn.classList.remove("spinning");
}
function bindMoreBtn() {
  const btn = document.getElementById("moreBtn");
  if (btn) btn.addEventListener("click", async () => {
    if (btn.disabled) return; btn.disabled = true; btn.textContent = "Yükleniyor...";
    const totalSorts = searchState.query ? 1 : SORT_STRATEGIES.length;
    if ((searchState.sortIndex || 0) >= totalSorts) { searchState.sortIndex = 0; searchState.page = 1; searchState.totalPages = 1; searchState.cycles = (searchState.cycles || 0) + 1; if (searchState.cycles % 2 === 0 && (searchState.expandLevel || 0) < 2) searchState.expandLevel = (searchState.expandLevel || 0) + 1; }
    try { await loadNextPage(searchAbort?.signal); } catch (e) { if (e.name !== "AbortError") console.error(e); } finally { if (document.body.contains(btn)) { btn.disabled = false; btn.textContent = "Aramayı sürdür"; } }
  });
  const bulk = document.getElementById("bulkRefreshBtn"); if (bulk) bulk.addEventListener("click", bulkRefresh);
}
const searchState = { query: "", aiInstruction: "", page: 1, totalPages: 1, sortIndex: 0, cycles: 0, expandLevel: 0, filters: null, lastMovies: [], processedIds: new Set(), queue: [], poolStats: null };

function renderTransparencyReport(stats) {
  const box = document.getElementById("transparencyBox");
  if (!box) return;
  if (!stats) { box.innerHTML = ""; return; }
  const parts = [];
  parts.push(`<span style="color:#60a5fa;font-weight:700;">📊 Arama Raporu</span>`);
  if (stats.pagesScanned > 0) parts.push(`<span><strong>${stats.pagesScanned}</strong> sayfa tarandı</span>`);
  if (stats.poolA > 0) parts.push(`<span>Havuz A (keyword'lü): <strong>${stats.poolA}</strong> film</span>`);
  if (stats.poolB > 0) parts.push(`<span>Havuz B (keyword'süz): <strong>${stats.poolB}</strong> film</span>`);
  if (stats.candidatesSeen > 0) parts.push(`<span><strong>${stats.candidatesSeen}</strong> aday görüldü</span>`);
  if (stats.candidatesPassed > 0) parts.push(`<span><strong>${stats.candidatesPassed}</strong> filtre geçti</span>`);
  if (stats.aiEvaluated > 0) parts.push(`<span>YZ <strong>${stats.aiEvaluated}</strong> filmi değerlendirdi</span>`);
  if (stats.matched > 0) parts.push(`<span style="color:#34d399;"><strong>${stats.matched}</strong> film eşleşti</span>`);
  if (stats.noMatch) parts.push(`<span style="color:#fbbf24;">Eşleşen film bulunamadı</span>`);
  box.innerHTML = `<div style="display:flex;flex-wrap:wrap;gap:12px;font-size:0.78rem;color:#9ca3af;">${parts.join("")}</div>`;
}
function updateTransparencyStats(patch) {
  if (!searchState.poolStats) searchState.poolStats = { pagesScanned: 0, poolA: 0, poolB: 0, candidatesSeen: 0, candidatesPassed: 0, aiEvaluated: 0, matched: 0, noMatch: false };
  Object.assign(searchState.poolStats, patch);
  renderTransparencyReport(searchState.poolStats);
}

function describeActiveFilters(filters) {
  const parts = [];
  if (filters.director?.include?.length) parts.push(`Yön:${filters.director.include.map(x => x.label).join(",")}`);
  if (filters.writers?.include?.length) parts.push(`Sen:${filters.writers.include.map(x => x.label).join(",")}`);
  if (filters.cast?.include?.length) parts.push(`Oyn:${filters.cast.include.map(x => x.label).join(",")}`);
  if (filters.company?.include?.length) parts.push(`Şir:${filters.company.include.map(x => x.label).join(",")}`);
  if (filters.genres?.include?.length) parts.push(`Tür:${filters.genres.include.map(x => x.label).join(",")}`);
  if (filters.keywords?.include?.length) parts.push(`Kw:${filters.keywords.include.map(x => x.label).join(",")}`);
  if (filters.award?.include?.length) parts.push(`Ödül:${filters.award.include.map(x => x.label).join(",")}`);
  if (filters.award_nom?.include?.length) parts.push(`Aday:${filters.award_nom.include.map(x => x.label).join(",")}`);
  if (filters.rated?.include?.length) parts.push(`Yaş:${filters.rated.include.map(x => x.label).join(",")}`);
  if (filters.original_language?.include?.length) {
    const langPart = filters.original_language.include.map(x => x.label).join(",");
    const onlyOrig = filters.languageOnlyOriginal === true;
    parts.push(`Dil:${langPart}${onlyOrig ? " (sadece ana dil)" : " (ana+konuşulan)"}`);
  }
  if (filters.includeUnknown === true) parts.push("Bilinmeyen: dahil");
  if (filters.family_content && Object.keys(filters.family_content).length) {
    const fams = Object.entries(filters.family_content).map(([k, v]) => {
      const label = (typeof TRAIT_TR !== "undefined" && TRAIT_TR[k]) || k;
      const intensity = (typeof INTENSITY_TR !== "undefined" && INTENSITY_TR[v.intensity]) || "";
      let s = intensity ? `${label}:${intensity}` : label;
      if (k === "sex_nudity") {
        const detailLabel = d => {
          const id = d && typeof d === "object" ? String(d.id || "") : String(d || "");
          return (d && typeof d === "object" && d.label) ||
            (STATIC_OPTIONS.sex_details || []).find(o => String(o.id) === id)?.label ||
            id;
        };
        const included = (v.details?.include || []).map(detailLabel).filter(Boolean);
        const excluded = (v.details?.exclude || []).map(detailLabel).filter(Boolean);
        if (included.length) s += ` [İçerir: ${included.join(", ")}]`;
        if (excluded.length) s += ` [Hariç: ${excluded.join(", ")}]`;
      }
      if (k === "propaganda") {
        const typeLabels = (v.details?.include || []).map(d => d.label || d.id).filter(Boolean);
        if (typeLabels.length) s += ` [${typeLabels.join(", ")}]`;
        if (v.freeText) s += ` ("${v.freeText}")`;
      }
      return s;
    }).filter(Boolean);
    if (fams.length) parts.push(`Aile:${fams.join(",")}`);
  }
  const sem = {
    season: "Mevsim", reality: "Gerçeklik", narrative_style: "Anlatım",
    production_category: "Yapım kategorisi", sound: "Ses ve müzik",
    story_geography: "Coğrafya", story_period: "Dönem",
    character_traits: "Karakter",
    story_dimensions: "Diğer filmlerle ilgi", aspect_ratio: "Oran",
    color_style: "Renk", story_locations: "Hikâye yeri", original_work: "Eser",
    subgenres: "Alt tür", tropes: "Klişe/motif", themes: "Tema"
  };
  for (const [k, label] of Object.entries(sem)) { if (filters[k]?.include?.length) parts.push(`${label}:${filters[k].include.map(x => x.label || x.id).join(",")}`); }
  if (filters.locationMin != null || filters.locationMax != null) parts.push(`Mekân:${filters.locationMin ?? "?"}-${filters.locationMax ?? "?"}`);
  if (filters.dayRatioMin != null) parts.push(`Gündüz:${filters.dayRatioMin}%`);
  if (filters.outdoorRatioMin != null) parts.push(`Dış:${filters.outdoorRatioMin}%`);
  if (filters.dialogueDensityMin != null) parts.push(`Diyalog:${filters.dialogueDensityMin}%`);
  return parts.length ? parts.join(" · ") : "(filtre yok)";
}

async function fetchMoviesPage({ query, filters, page, signal, poolMode = "auto" }) {
  if (query) { const params = new URLSearchParams(); params.set("query", query); params.set("language", "tr-TR"); params.set("page", String(page)); const res = await fetch(`${API_BASE}/tmdb/search/movie?${params.toString()}`, { signal, credentials: "include" }); if (!res.ok) throw new Error(`TMDB arama hatası: ${res.status}`); const data = await res.json(); return { results: data.results || [], totalPages: data.total_pages || 1 }; }
  const params = buildDiscoverParams(filters, page, poolMode);
  const expandLevel = searchState.expandLevel || 0;
  if (expandLevel > 0) { const baseVc = filters.tmdbVotesMin > 0 ? filters.tmdbVotesMin : 20; const newVc = expandLevel >= 2 ? 1 : Math.max(5, Math.floor(baseVc / 4)); params.set("vote_count.gte", String(newVc)); }
  const url = `${API_BASE}/tmdb/discover/movie?${params.toString()}`;
  const res = await fetch(url, { signal, credentials: "include" });
  if (!res.ok) throw new Error(`TMDB discover hatası: ${res.status}`);
  const data = await res.json(); return { results: data.results || [], totalPages: data.total_pages || 1 };
}

async function fetchBothPools({ query, filters, page, signal }) {
  if (query) {
    const r = await fetchMoviesPage({ query, filters, page, signal });
    return { results: r.results, totalPages: r.totalPages, poolStats: null };
  }
  const tax = window.UserUI && window.UserUI.taxonomy;
  const keywordMap = tax && tax._keywordMap;
  let hasKeywords = false;
  if (keywordMap) {
    for (const field of ["subgenres", "tropes", "themes"]) {
      const inc = filters[field]?.include || [];
      for (const item of inc) {
        if (Array.isArray(keywordMap[item.id]) && keywordMap[item.id].length) { hasKeywords = true; break; }
      }
      if (hasKeywords) break;
    }
  }
  if (!hasKeywords) {
    const r = await fetchMoviesPage({ query, filters, page, signal, poolMode: "auto" });
    return { results: r.results, totalPages: r.totalPages, poolStats: null };
  }
  let poolA = { results: [], totalPages: 1 };
  let poolB = { results: [], totalPages: 1 };
  try {
    const results = await Promise.allSettled([
      fetchMoviesPage({ query, filters, page, signal, poolMode: "keyword" }),
      fetchMoviesPage({ query, filters, page, signal, poolMode: "no-keyword" })
    ]);
    if (results[0].status === "fulfilled") poolA = results[0].value;
    if (results[1].status === "fulfilled") poolB = results[1].value;
  } catch (e) { console.warn("[fetchBothPools] paralel hata:", e.message); }
  const byId = new Map();
  for (const m of poolA.results) byId.set(String(m.id), { ...m, _pool: "A" });
  for (const m of poolB.results) if (!byId.has(String(m.id))) byId.set(String(m.id), { ...m, _pool: "B" });
  return {
    results: [...byId.values()],
    totalPages: Math.max(poolA.totalPages || 1, poolB.totalPages || 1),
    poolStats: { a: poolA.results.length, b: poolB.results.length }
  };
}

async function searchGlobalMovies(filters, limit, signal, query) {
  try {
    const res = await fetch(`${API_BASE}/user/global-search`, { method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ filters, limit, query: query || "" }), signal });
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data.movies) ? data.movies : [];
  } catch { return []; }
}
async function searchCsvCache(filters, limit, signal, query) {
  try {
    const res = await fetch(`${API_BASE}/user/csv-search`, { method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ filters, limit, query: query || "" }), signal });
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data.movies) ? data.movies : [];
  } catch { return []; }
}
function ensureProgressBox() {
  const listEl = document.getElementById("resultsList"); const moreWrap = document.getElementById("moreWrap"); if (!listEl) return null;
  let box = document.getElementById("progressBox"); if (box) return box;
  const wrapper = document.createElement("div"); wrapper.innerHTML = `<div class="progress" id="progressBox"><div class="progress-bar"><div class="progress-fill" id="progressFill" style="width:0%"></div></div><div class="progress-text" id="progressText" aria-live="polite">Hazırlanıyor...</div></div>`;
  box = wrapper.firstElementChild;
  if (listEl.parentNode) { if (moreWrap && moreWrap.parentNode === listEl.parentNode) listEl.parentNode.insertBefore(box, moreWrap); else listEl.parentNode.insertBefore(box, listEl.nextSibling); }
  return box;
}
async function ensureUserReady() { if (!window.UserUI) { for (let i = 0; i < 50 && !window.UserUI; i++) await new Promise(r => setTimeout(r, 100)); } if (!window.UserUI || typeof window.UserUI.getCurrentUser !== "function") return null; let me = window.UserUI.getCurrentUser(); if (!me) { try { me = await window.UserUI.refreshMe(); } catch {} } return me; }

function scrollSearchPageToBottom() {
  const scroll = () => {
    const bottom = Math.max(
      document.documentElement.scrollHeight,
      document.body?.scrollHeight || 0
    );
    window.scrollTo({ top: bottom, behavior: "smooth" });
  };
  if (typeof requestAnimationFrame === "function") {
    requestAnimationFrame(() => {
      scroll();
      setTimeout(scroll, 350);
    });
  } else {
    scroll();
  }
}

async function performSearch() {
  scrollSearchPageToBottom();
  const me = await ensureUserReady();
  if (!window.UserUI || typeof window.UserUI.getCurrentUser !== "function") { alert("Giriş sistemi yüklenemedi.\n\nSayfayı Ctrl+Shift+R ile yenileyin."); return; }
  if (!me) { if (window.UserUI.showLoginModal) { alert("Arama yapmak için giriş yapmalısınız."); window.UserUI.showLoginModal(); } return; }
  const container = document.getElementById("results"); const query = document.getElementById("searchQuery")?.value.trim() || ""; if (!container) return;
  const filters = collectFilters();
  const aiInstructionEl = document.getElementById("aiInstruction");
  const aiInstruction = String(aiInstructionEl?.value || "").slice(0, 300);
  if (aiInstructionEl && aiInstructionEl.value !== aiInstruction) aiInstructionEl.value = aiInstruction;
  searchState.aiInstruction = aiInstruction;
  let accountExcluded = { imdbs: [], tmdbIds: [] };
  let accountExcludedError = null;
  if (typeof fetchAccountExcludedImdbs === "function") {
    try {
      const r = await fetchAccountExcludedImdbs();
      if (r && r.__error) accountExcludedError = r.__error;
      else accountExcluded = r || accountExcluded;
    } catch (e) { accountExcludedError = String(e.message || e); }
  }
  filters.__accountExcludedImdbs = accountExcluded.imdbs || [];
  filters.__accountExcludedTmdbIds = accountExcluded.tmdbIds || [];
  const hasQuery = query.length > 0;
  const hasFilters = Object.keys(filters).some(k => { if (k.startsWith("__")) return false; const v = filters[k]; if (v == null) return false; if (typeof v === "object") return true; if (typeof v === "boolean") return v; if (typeof v === "number") return v > 0 && v !== 10; return false; });
  if (!hasQuery && !hasFilters) { container.innerHTML = `<p class="error">Film adı veya en az bir filtre girin.</p>`; return; }
  searchAbort?.abort(); searchAbort = new AbortController(); const signal = searchAbort.signal;
  searchState.query = query; searchState.page = 1; searchState.totalPages = 1; searchState.sortIndex = 0; searchState.cycles = 0; searchState.expandLevel = 0;
  searchState.filters = filters; searchState.lastMovies = []; searchState.processedIds = new Set(); searchState.queue = []; searchState.poolStats = null;
  window.__sourceErrors = [];
  const warnHtml = accountExcludedError
    ? `<div class="list-note" style="background:rgba(248,113,113,0.15);color:#f87171;margin-bottom:8px;">Hesap listeleri (izlenmiş/izlenecek/izlenmeyecek) alınamadı; bu filtreler uygulanmadı. Hata: ${esc(accountExcludedError)}</div>`
    : "";
  container.innerHTML = warnHtml + `<div class="list-note" style="background:rgba(96,165,250,0.1);color:#60a5fa;">Aktif filtreler: ${esc(describeActiveFilters(filters))}</div><div id="transparencyBox" class="list-note" style="background:rgba(96,165,250,0.08);"></div><div id="resultsList"></div><div class="progress" id="progressBox"><div class="progress-bar"><div class="progress-fill" id="progressFill" style="width:0%"></div></div><div class="progress-text" id="progressText" aria-live="polite">Hazırlanıyor...</div></div><div id="moreWrap" style="text-align:center;margin-top:12px;"></div>`;
  try {
    await loadNextPage(signal);
    scrollSearchPageToBottom();
  } catch (e) {
    if (e.name === "AbortError") return;
    throw e;
  }
}

async function loadNextPage(signal) {
  const listEl = document.getElementById("resultsList"); const moreWrap = document.getElementById("moreWrap"); if (!listEl) return;
  const batchStartedAt = Date.now(); const initialResultsCount = searchState.lastMovies.length; const targetNewFilms = Math.min(100, Math.max(10, parseInt(document.getElementById("pageSize")?.value || "10")));
  const box = ensureProgressBox();
  const setProgress = (percent, text) => { const fill = document.getElementById("progressFill"); const txt = document.getElementById("progressText"); if (fill) fill.style.width = `${Math.min(100, Math.max(0, percent))}%`; if (txt) txt.textContent = text; };
  const stats = { pagesScanned: 0, candidatesSeen: 0, candidatesPassed: 0, poolA: 0, poolB: 0, aiEvaluated: 0 };
  let researchText = "";
  let globalSearchTried = false;
  const updateProgress = () => {
    const foundNow = searchState.lastMovies.length - initialResultsCount;
    const scanPercent = Math.min(10, (stats.pagesScanned / Math.max(1, targetNewFilms)) * 10);
    const foundPercent = (foundNow / targetNewFilms) * 100;
    const percent = Math.min(95, Math.max(scanPercent, foundPercent));
    const parts = [`Bulunan: ${foundNow}/${targetNewFilms}`];
    if (stats.pagesScanned > 0) parts.push(`${stats.pagesScanned} sayfa`);
    if (stats.poolA > 0 || stats.poolB > 0) parts.push(`Havuz A:${stats.poolA} B:${stats.poolB}`);
    if (stats.candidatesSeen > 0) parts.push(`${stats.candidatesSeen} aday`);
    if (stats.candidatesPassed > 0) parts.push(`${stats.candidatesPassed} filtre geçti`);
    if (researchText) parts.push(researchText);
    setProgress(percent, parts.join(" — "));
    updateTransparencyStats({ ...stats, matched: foundNow, noMatch: false });
  };
  if (box) updateProgress();
  const renderCurrent = () => { if (searchState.lastMovies.length) { renderFilmList(searchState.lastMovies, listEl, searchState.filters); listEl.querySelectorAll(".film-card").forEach(card => { const id = card.dataset.movieId; const movie = searchState.lastMovies.find(m => String(m.id) === String(id)); if (movie) { ARTICLE_MOVIE.set(card, movie); if (window.UserUI?.decorateCard) { try { window.UserUI.decorateCard(card, movie); } catch {} } } }); } };
  const isQuery = !!searchState.query; const totalSorts = isQuery ? 1 : SORT_STRATEGIES.length;
  const accImdbSet = new Set((searchState.filters.__accountExcludedImdbs || []).map(x => String(x).replace(/^tt/, "")));
  const accTmdbSet = new Set((searchState.filters.__accountExcludedTmdbIds || []).map(x => String(x)));
  const isAccountExcluded = (m) => { const imdb = String(m.imdb_id || m.imdbID || "").replace(/^tt/, ""); if (imdb && accImdbSet.has(imdb)) return true; if (m.id != null && accTmdbSet.has(String(m.id))) return true; return false; };
  try {
    while ((searchState.lastMovies.length - initialResultsCount) < targetNewFilms && (Date.now() - batchStartedAt) < BATCH_TIMEOUT_MS) {
      if (signal?.aborted) return;
      let batch = searchState.queue.slice(0, TARGET_COUNT); searchState.queue = searchState.queue.slice(TARGET_COUNT);
      if (searchState.filters.scanCacheFirst === true && !searchState.query && searchState.lastMovies.length === initialResultsCount && batch.length === 0) {
        try {
          researchText = "CSV önbelleği kontrol ediliyor..."; updateProgress();
          const csvMovies = await searchCsvCache(searchState.filters, TARGET_COUNT, signal, "");
          for (const cm of csvMovies) { const cid = String(cm.id); if (searchState.processedIds.has(cid)) continue; if (isAccountExcluded(cm)) continue; searchState.processedIds.add(cid); if (batch.length < TARGET_COUNT) batch.push(cm); else searchState.queue.push(cm); }
          if (csvMovies.length) { researchText = `CSV önbelleğinden ${csvMovies.length} film bulundu`; updateProgress(); }
          else { researchText = ""; }
        } catch (e) { console.warn("[csv-search]", e.message); researchText = ""; }
      }
      if (searchState.filters.scanCacheFirst === true && !searchState.query && !globalSearchTried && batch.length < TARGET_COUNT) {
        globalSearchTried = true;
        try {
          researchText = "Global katalog taranıyor..."; updateProgress();
          const gMovies = await searchGlobalMovies(searchState.filters, TARGET_COUNT, signal, "");
          for (const gm of gMovies) {
            const gid = String(gm.id || gm.global_movie_id || "");
            if (!gid || searchState.processedIds.has(gid)) continue;
            searchState.processedIds.add(gid);
            if (batch.length < TARGET_COUNT) batch.push(gm); else searchState.queue.push(gm);
          }
          if (gMovies.length) { researchText = `Global katalogdan ${gMovies.length} aday`; updateProgress(); }
          else { researchText = ""; }
        } catch (e) { console.warn("[global-search]", e.message); researchText = ""; }
      }
      let exhaustedAllSorts = false;
      while (batch.length < TARGET_COUNT && (Date.now() - batchStartedAt) < BATCH_TIMEOUT_MS) {
        if ((searchState.sortIndex || 0) >= totalSorts) { exhaustedAllSorts = true; break; }
        const maxPages = Math.min(searchState.totalPages || 1, MAX_PAGE);
        if (searchState.page > maxPages) { if (isQuery) { exhaustedAllSorts = true; break; } searchState.sortIndex = (searchState.sortIndex || 0) + 1; searchState.page = 1; searchState.totalPages = 1; continue; }
        const currentSort = isQuery ? undefined : SORT_STRATEGIES[searchState.sortIndex || 0];
        try {
          const pageData = await fetchBothPools({ query: searchState.query, filters: { ...searchState.filters, __sortBy: currentSort }, page: searchState.page, signal });
          searchState.totalPages = pageData.totalPages || 1;
          if (pageData.poolStats) { stats.poolA += pageData.poolStats.a; stats.poolB += pageData.poolStats.b; }
          const results = pageData.results || []; searchState.page += 1;
          stats.pagesScanned += 1;
          if (results.length === 0) { searchState.page = maxPages + 1; updateProgress(); continue; }
          const fresh = results.filter(m => !searchState.processedIds.has(String(m.id)));
          for (const m of fresh) searchState.processedIds.add(String(m.id));
          stats.candidatesSeen += fresh.length;
          const visible = fresh.filter(m => !isAccountExcluded(m));
          const filtered = filterWatchedLocally(visible);
          stats.candidatesPassed += filtered.length;
          batch = batch.concat(filtered);
          researchText = "";
          updateProgress();
        } catch (e) { if (e.name === "AbortError") throw e; console.warn("[fetch page]", e.message); searchState.page = maxPages + 1; continue; }
      }
      if (batch.length === 0) break;
      const toResearch = batch.slice(0, TARGET_COUNT);
      if (batch.length > TARGET_COUNT) searchState.queue = batch.slice(TARGET_COUNT).concat(searchState.queue);
      researchText = `${toResearch.length} film araştırılıyor...`;
      updateProgress();
      let researched;
      try { researched = await runResearch(toResearch, searchState.filters, { refresh: false, signal, aiInstruction: searchState.aiInstruction, onProgress: ({ percent, text }) => { researchText = text; updateProgress(); } }); }
      catch (e) {
        if (e.name === "AbortError" || signal?.aborted) throw e;
        // Araştırma başarısız olduğunda bu adaylar daha önce processedIds'e
        // eklenmiş olsa da kuyruktan düşürülmemeli. Aksi halde sonraki sayfa/
        // sıralama taramalarında tekrar bulunamaz ve sessizce kaybolurlar.
        searchState.queue = toResearch.concat(searchState.queue);
        console.warn("[research]", e.message);
        researchText = "";
        updateProgress();
        throw e;
      }
      stats.aiEvaluated += researched.length;
      researchText = "";
      for (const m of researched) { if (m._source_errors) { window.__sourceErrors = window.__sourceErrors || []; for (const se of m._source_errors) window.__sourceErrors.push({ movie: m.original_title || m.title, ...se }); } }
      const passing = researched.filter(m => { if (m.filter_match === false) { console.warn("[filter] " + (m.original_title || m.title || m.id) + " — " + (m.filter_reasons || []).join("; ")); return false; } if (verifyWatched(m).verified) return false; if (isAccountExcluded(m)) return false; return true; });
      searchState.lastMovies = [...searchState.lastMovies, ...passing]; window.__lastMovies = searchState.lastMovies; window.__lastFilters = searchState.filters;
      if (passing.length > 0) renderCurrent();
      updateProgress();
    }
    document.getElementById("progressBox")?.remove();
    const newlyFound = searchState.lastMovies.length - initialResultsCount;
    const cycles = searchState.cycles || 0; const expandLevel = searchState.expandLevel || 0;
    if (searchState.lastMovies.length) {
      renderCurrent();
      updateTransparencyStats({ matched: searchState.lastMovies.length, noMatch: false });
      if (newlyFound === 0) { const note = document.createElement("div"); note.className = "list-note"; if (cycles > 0 || expandLevel > 0) note.textContent = `Tüm sıralamalar ve genişletilmiş arama denendi. Bu filtrelerle eşleşen yeni film yok.`; else note.textContent = "Bu turda yeni film bulunamadı."; listEl.appendChild(note); setTimeout(() => note.remove(), 8000); }
      else { const note = document.createElement("div"); note.className = "list-note"; note.style.background = "rgba(52,211,153,0.12)"; note.style.color = "#34d399"; note.textContent = `+${newlyFound} yeni film eklendi.`; listEl.appendChild(note); setTimeout(() => note.remove(), 4000); }
    } else {
      updateTransparencyStats({ noMatch: true });
      listEl.innerHTML = `<p class="empty">Sonuç bulunamadı.<br><small style="color:var(--text-muted);">Aktif filtreler: <strong>${esc(describeActiveFilters(searchState.filters))}</strong><br>Filtreleri gevşetmeyi deneyin veya <em>Aramayı sürdür</em> ile daha fazla film tarayın.</small></p>`;
    }
    if (moreWrap) { const hasMovies = searchState.lastMovies.length > 0; moreWrap.innerHTML = `<button type="button" id="moreBtn" class="more-btn">Aramayı sürdür</button>${hasMovies ? '<button type="button" id="bulkRefreshBtn" class="more-btn" style="margin-left:8px;"><span class="icon">⟳</span><span class="count"></span> <span class="label">Tümünü Yenile</span></button>' : ''}`; bindMoreBtn(); }
  } catch (e) {
    if (e.name === "AbortError") throw e;
    console.error(e); document.getElementById("progressBox")?.remove();
    if (listEl) listEl.insertAdjacentHTML("beforeend", `<p class="error">${esc(e.message)}</p>`);
    if (moreWrap) { moreWrap.innerHTML = `<button type="button" id="moreBtn" class="more-btn">Aramayı sürdür</button>`; bindMoreBtn(); }
  }
}
function clearAllFilters() {
  searchAbort?.abort(); searchAbort = null;
  document.querySelectorAll("[data-ms]").forEach(root => { const st = MS_STATE.get(root); if (st) { st.selected.clear(); st.freeText = []; } const chips = root.querySelector(".ms-chips"); if (chips) chips.innerHTML = ""; const opts = root.querySelector(".ms-options"); if (opts) opts.innerHTML = ""; const sel = root.querySelector(".ms-select-all"); if (sel) { sel.dataset.state = ""; sel.textContent = "Tümünü seç"; } const conf = root.querySelector(".ms-conflict"); if (conf) conf.checked = false; const langOnly = root.querySelector(".ms-lang-only"); if (langOnly) langOnly.checked = false; const panel = root.querySelector(".ms-panel"); if (panel) panel.classList.remove("open"); const arrow = root.querySelector(".ms-arrow"); if (arrow) { arrow.classList.remove("open"); arrow.setAttribute("aria-expanded", "false"); } const inp = root.querySelector(".ms-input"); if (inp) inp.value = ""; });
  for (const id of ["imdbMin","tmdbMin","tmdbVotesMin","imdbVotesMin"]) { const el = document.getElementById(id); if (el) el.value = "0"; }
  for (const id of ["imdbMax","tmdbMax"]) { const el = document.getElementById(id); if (el) el.value = "10"; }
  const ivEl = document.getElementById("imdbVotesMin"); if (ivEl) ivEl.value = "";
  for (const id of ["yearMin","yearMax","runtimeMin","runtimeMax","locationMin","locationMax","charMainMin","charMainMax","charSuppMin","charSuppMax","charExtraMin","charExtraMax"]) { const el = document.getElementById(id); if (el) el.value = ""; }
  for (const id of ["dayRatio","outdoorRatio","dialogueDensity"]) { const el = document.getElementById(id); if (el) { el.value = "50"; el.disabled = true; } }
  for (const id of ["enableLight","enablePlace","enableDialogue"]) { const el = document.getElementById(id); if (el) el.checked = false; }
  const includeUnknownEl = document.getElementById("includeUnknown"); if (includeUnknownEl) includeUnknownEl.checked = false;
  document.querySelectorAll("[data-family-key]").forEach(el => {
    el.querySelectorAll('input[type="radio"]').forEach(r => { r.checked = false; r.dataset.wasChecked = ""; });
    const inv = el.querySelector(".family-invisible-check"); if (inv) inv.checked = false;
    // ✅ FAZ H: Propaganda özel alanlarını temizle
    el.querySelectorAll("[data-propaganda-type]").forEach(cb => cb.checked = false);
    const ft = el.querySelector("[data-propaganda-freetext]"); if (ft) ft.value = "";
  });
  try { syncSexDetails(); } catch {} try { syncRatioLabels(); } catch {}
  const q = document.getElementById("searchQuery"); if (q) q.value = "";
  const r = document.getElementById("results"); if (r) r.innerHTML = "";
  searchState.lastMovies = []; searchState.page = 1; searchState.totalPages = 1; searchState.sortIndex = 0; searchState.cycles = 0; searchState.expandLevel = 0; searchState.processedIds = new Set(); searchState.queue = []; searchState.poolStats = null;
}
function buildFilterSentenceClient(filters) { const f = filters || {}; const parts = []; if (f.genres?.include?.length) { const n = f.genres.include.map(x => x.label || x).filter(Boolean); if (n.length) parts.push(`türü ${n.join(" veya ")} olan`); } return parts.length ? parts.join(". ") + "." : "(semantik filtre seçili değil)"; }
function buildFilterContextClient(filters) { return "(bağlam yok)"; }

async function boot() {
  window.addEventListener("error", (e) => console.error("[global]", e.message, "@", e.filename, ":", e.lineno));
  window.addEventListener("unhandledrejection", (e) => console.error("[unhandled]", e.reason));
  try { renderFamilyGuide(); } catch (e) { console.error("[boot-1]", e); }
  try { await fetchStaticOptions(); } catch (e) { console.error("[boot-2]", e); }
  
  try { injectInfoButtons(); } catch (e) { console.error("[boot-4]", e); }
  try {
    const fillOptions = async (name, endpoint, mapper) => { const root = document.querySelector(`[data-ms][data-name="${name}"]`); if (!root) return; try { const res = await fetch(`${API_BASE}${endpoint}`, { credentials: "include" }); if (!res.ok) return; const fetched = mapper(await res.json()); if (!Array.isArray(fetched) || !fetched.length) return; const existing = STATIC_OPTIONS[name] || []; const merged = [...existing]; const existingIds = new Set(existing.map(o => String(o.id))); for (const o of fetched) if (o && o.id != null && o.label && !existingIds.has(String(o.id))) { merged.push(o); existingIds.add(String(o.id)); } STATIC_OPTIONS[name] = merged; } catch (e) { console.warn(`${name}:`, e.message); } };
    await Promise.all([fillOptions("genres", "/tmdb/genre/movie/list?language=tr-TR", d => (d.genres || []).map(g => ({ id: g.id, label: g.name }))), fillOptions("original_language", "/tmdb/configuration/languages", d => (d || []).map(l => ({ id: l.iso_639_1, label: l.turkish_name || l.english_name || l.name }))), fillOptions("production_countries", "/tmdb/configuration/countries?language=tr-TR", d => (d || []).map(c => ({ id: c.iso_3166_1, label: c.native_name || c.english_name || c.iso_3166_1 })))]);
  } catch (e) { console.error("[boot-5]", e); }
  try { if (typeof sortByIdPriority === "function") { if (STATIC_OPTIONS.original_language) STATIC_OPTIONS.original_language = sortByIdPriority(STATIC_OPTIONS.original_language, LANG_PRIORITY); if (STATIC_OPTIONS.production_countries) STATIC_OPTIONS.production_countries = sortByIdPriority(STATIC_OPTIONS.production_countries, COUNTRY_PRIORITY); } } catch (e) { console.error("[boot-6]", e); }
  try { if (STATIC_OPTIONS.production_countries) { const regions = STATIC_OPTIONS.production_countries.map(c => ({ id: c.id, label: c.label })); regions.push({ id: "__studio__", label: "Stüdyo" }); STATIC_OPTIONS.story_locations = regions; STATIC_OPTIONS.filming_locations = regions; } } catch (e) { console.error("[boot-7]", e); }
  try {
    // Kişi listeleri app-defs.js aşamasında hazırlandı; burada yalnızca kontrolleri başlat.
    document.querySelectorAll("[data-ms]").forEach(msInit);
    if (typeof bindRatioToggles === "function") bindRatioToggles();
    document.getElementById("useWebResearch")?.addEventListener("change", updateModeHint);
    document.getElementById("useAI")?.addEventListener("change", updateModeHint);
    updateModeHint();
  } catch (e) { console.error("[boot-8]", e); }
  try { if (typeof initLanguageOnlyCheckbox === "function") initLanguageOnlyCheckbox(); } catch (e) { console.error("[boot-8b]", e); }
  try { if (window.UserUI?.refreshMe) { await window.UserUI.refreshMe(); window.UserUI.updateHeader(); } } catch (e) { console.error("[boot-9]", e); }
  // Yönetmen/senarist/oyuncu hazır listeleri yerel sabit dizilerden gelir; toplu TMDB ön yüklemesi kaldırıldı.
  try {
    const csvInputs = [1,2,3].map(i => document.getElementById("csvWatched" + i)).filter(Boolean);
    const csvClear = document.getElementById("csvClear"); const csvStatus = document.getElementById("csvStatus"); const csvFiles = [null, null, null];
    const reloadCsvStatus = () => { if (!csvStatus) return; const total = watchedList.length; const loaded = csvFiles.filter(Boolean).length; csvStatus.textContent = loaded === 0 ? "CSV yüklenmedi." : `${loaded} dosya yüklendi, ${total} film hariç tutulacak.`; if (csvClear) csvClear.style.display = loaded > 0 ? "inline-block" : "none"; };
    const mergeWatchedLists = () => { const map = new Map(); for (const list of csvFiles) if (Array.isArray(list)) for (const w of list) if (w.imdbId) map.set(w.imdbId, w); watchedList = [...map.values()]; };
    csvInputs.forEach((inp, idx) => { inp.addEventListener("change", (e) => { const file = e.target.files?.[0]; if (!file) { csvFiles[idx] = null; mergeWatchedLists(); reloadCsvStatus(); return; } const reader = new FileReader(); reader.onload = () => { try { csvFiles[idx] = parseWatchedCSV(String(reader.result || "")); mergeWatchedLists(); reloadCsvStatus(); } catch (err) { csvStatus.textContent = `CSV hatası: ${err.message}`; csvFiles[idx] = null; mergeWatchedLists(); reloadCsvStatus(); } }; reader.onerror = () => { csvStatus.textContent = "CSV okunamadı."; }; reader.readAsText(file, "UTF-8"); }); });
    if (csvClear) csvClear.addEventListener("click", () => { watchedList = []; csvFiles.fill(null); csvInputs.forEach(i => i.value = ""); reloadCsvStatus(); });
  } catch (e) { console.error("[boot-11]", e); }
  try { const resultsContainer = document.getElementById("results"); if (resultsContainer) bindFilmCardEvents(resultsContainer); } catch (e) { console.error("[boot-12]", e); }
  try { const aiBox = document.getElementById("aiInstruction"); const aiCount = document.getElementById("aiInstructionCount"); const updateAiCount = () => { if (aiBox) { if (aiBox.value.length > 300) aiBox.value = aiBox.value.slice(0, 300); if (aiCount) aiCount.textContent = `${aiBox.value.length}/300`; } }; aiBox?.addEventListener("input", updateAiCount); updateAiCount(); } catch (e) { console.warn("[ai-instruction-counter]", e); }
  try { document.getElementById("searchBtn")?.addEventListener("click", performSearch); document.getElementById("topSearchBtn")?.addEventListener("click", performSearch); document.getElementById("searchQuery")?.addEventListener("keydown", e => { if (e.key === "Enter") performSearch(); }); document.getElementById("clearAllBtn")?.addEventListener("click", clearAllFilters); } catch (e) { console.error("[boot-13]", e); }
  console.log("[boot] tamamlandı ✓");
}
if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
else boot();
