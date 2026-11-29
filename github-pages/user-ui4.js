// user-ui4.js — Faz F: poster palette strip kaldırıldı, çoklu görsel analizi
// ✅ FAZ H: showSuggestionModal familyTraits'e propaganda + details + freeText eklendi.
(function () {
  "use strict";
  const ui = window.UserUI || {};
  const I = ui._internal;
  if (!I) { console.error("[user-ui4] user-ui2.js yüklenmemiş — UserUI._internal eksik"); return; }
  const { API_BASE, ARTICLE_MOVIE, Z, MARK_COLORS, ensureUI2Ready, formatVotes, canAdmin, canRefreshCards, adminAuthHeader, getMembership, applyMarkStyle } = I;

  function rgbToHex(r, g, b) {
    const toHex = (n) => { const v = Math.max(0, Math.min(255, Math.round(n))); return v.toString(16).padStart(2, "0"); };
    return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
  }

  async function analyzeImageColors(url) {
    return new Promise((resolve) => {
      if (!url) return resolve(null);
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => {
        try {
          const canvas = document.createElement("canvas");
          const W = 60, H = 90;
          canvas.width = W; canvas.height = H;
          const ctx = canvas.getContext("2d", { willReadFrequently: true });
          if (!ctx) return resolve(null);
          ctx.drawImage(img, 0, 0, W, H);
          let data;
          try { data = ctx.getImageData(0, 0, W, H).data; }
          catch (e) { console.warn("[palette] getImageData CORS engeli:", e.message); return resolve(null); }
          const pixels = [];
          let brightnessSum = 0, satSum = 0;
          for (let i = 0; i < data.length; i += 16) {
            const r = data[i], g = data[i + 1], b = data[i + 2], a = data[i + 3];
            if (a < 128) continue;
            const brightness = r * 0.299 + g * 0.587 + b * 0.114;
            const max = Math.max(r, g, b), min = Math.min(r, g, b);
            const sat = max === 0 ? 0 : (max - min) / max;
            pixels.push({ r, g, b, l: brightness });
            brightnessSum += brightness; satSum += sat;
          }
          if (!pixels.length) return resolve(null);
          const n = pixels.length;
          const avgBrightness = brightnessSum / n;
          const avgSaturation = satSum / n;
          let varSum = 0;
          for (const p of pixels) varSum += (p.l - avgBrightness) * (p.l - avgBrightness);
          const contrast = Math.sqrt(varSum / n);
          const buckets = new Map();
          for (const p of pixels) {
            const key = ((p.r >> 3) << 10) | ((p.g >> 3) << 5) | (p.b >> 3);
            if (!buckets.has(key)) buckets.set(key, { r: 0, g: 0, b: 0, n: 0 });
            const b = buckets.get(key);
            b.r += p.r; b.g += p.g; b.b += p.b; b.n++;
          }
          const sorted = [...buckets.values()].sort((a, b) => b.n - a.n).slice(0, 5);
          const dominantColors = sorted.map(b => ({
            hex: rgbToHex(b.r / b.n, b.g / b.n, b.b / b.n),
            weight: Math.round((b.n / n) * 1000) / 1000,
            rgb: [Math.round(b.r / b.n), Math.round(b.g / b.n), Math.round(b.b / b.n)]
          }));
          const isBw = avgSaturation < 0.12;
          resolve({
            dominantColors,
            avgBrightness: Math.round(avgBrightness),
            contrast: Math.round(contrast),
            avgSaturation: Math.round(avgSaturation * 100) / 100,
            isBw,
            sampleCount: n
          });
        } catch (e) { console.warn("[palette] analiz hatası:", e.message); resolve(null); }
      };
      img.onerror = () => { console.warn("[palette] görsel yüklenemedi:", url.slice(0, 80)); resolve(null); };
      img.src = url;
    });
  }

  function averagePaletteResults(results) {
    if (!results.length) return null;
    if (results.length === 1) return results[0];
    const totalSamples = results.reduce((s, r) => s + (r.sampleCount || 1), 0);
    const weighted = (field) => {
      let sum = 0;
      for (const r of results) { const w = (r.sampleCount || 1) / totalSamples; sum += (r[field] || 0) * w; }
      return sum;
    };
    const avgBrightness = weighted("avgBrightness");
    const contrast = weighted("contrast");
    const avgSaturation = weighted("avgSaturation");
    const colorBuckets = new Map();
    for (const r of results) {
      const w = (r.sampleCount || 1) / totalSamples;
      for (const c of (r.dominantColors || [])) {
        const key = c.hex;
        if (!colorBuckets.has(key)) colorBuckets.set(key, { hex: c.hex, weight: 0, rgb: c.rgb, count: 0 });
        const b = colorBuckets.get(key);
        b.weight += (c.weight || 0) * w;
        b.count += 1;
      }
    }
    const mergedColors = [...colorBuckets.values()]
      .sort((a, b) => b.weight - a.weight)
      .slice(0, 5)
      .map(c => ({ hex: c.hex, weight: Math.round(c.weight * 1000) / 1000, rgb: c.rgb }));
    return {
      dominantColors: mergedColors,
      avgBrightness: Math.round(avgBrightness),
      contrast: Math.round(contrast),
      avgSaturation: Math.round(avgSaturation * 100) / 100,
      isBw: avgSaturation < 0.12,
      sampleCount: totalSamples
    };
  }

  const _paletteCache = new Map();
  const PALETTE_CACHE_TTL_MS = 30 * 60 * 1000;
  const _analysisQueue = [];
  let _analysisRunning = false;
  const _analyzedThisSession = new Set();

  async function analyzeMovieImages(movie) {
    if (!movie || !movie.id) return null;
    const movieId = String(movie.id);
    const cached = _paletteCache.get(movieId);
    if (cached && Date.now() - cached.ts < PALETTE_CACHE_TTL_MS) return cached.result;

    const urls = [];
    if (movie.poster_path) urls.push(`https://image.tmdb.org/t/p/w342${movie.poster_path}`);
    else if (movie.omdb_poster && /^https?:\/\//i.test(movie.omdb_poster)) urls.push(movie.omdb_poster);
    else if (movie.original_poster_path) urls.push(`https://image.tmdb.org/t/p/w342${movie.original_poster_path}`);

    let extraImages = [];
    try {
      const params = new URLSearchParams({
        id: movieId,
        title: movie.original_title || movie.title || "",
        original_title: movie.title || movie.original_title || ""
      });
      const res = await fetch(`${API_BASE}/images?${params}`, { credentials: "include" });
      if (res.ok) {
        const data = await res.json();
        const imgs = Array.isArray(data.images) ? data.images : [];
        const posterUrl = urls[0] || "";
        extraImages = imgs
          .filter(img => img && img.url && img.url !== posterUrl)
          .slice(0, 3);
        for (const img of extraImages) urls.push(img.url);
      }
    } catch (e) { console.warn("[palette] /images fetch:", e.message); }

    if (!urls.length) return null;

    const results = [];
    for (const url of urls) {
      const r = await analyzeImageColors(url);
      if (r) results.push(r);
    }

    if (!results.length) return null;
    const merged = averagePaletteResults(results);
    if (!merged) return null;

    _paletteCache.set(movieId, { ts: Date.now(), result: merged });

    const sourceType = extraImages.length > 0 ? "backdrop" : "poster";
    const modelName = extraImages.length > 0 ? "canvas-multi" : "canvas-poster";
    (async () => {
      try {
        await fetch(`${API_BASE}/user/visual-profile`, {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            movieId,
            fields: {
              dominant_colors: { value: merged.dominantColors, confidence: 0.9, sampleCount: merged.sampleCount, sourceType, modelName, modelVersion: "2.0" },
              avg_brightness: { value: merged.avgBrightness, confidence: 0.9, sampleCount: merged.sampleCount, sourceType, modelName, modelVersion: "2.0" },
              contrast: { value: merged.contrast, confidence: 0.9, sampleCount: merged.sampleCount, sourceType, modelName, modelVersion: "2.0" },
              is_bw: { value: merged.isBw, confidence: 0.9, sampleCount: merged.sampleCount, sourceType, modelName, modelVersion: "2.0" }
            }
          })
        });
      } catch (e) { /* sessiz */ }
    })();

    return merged;
  }

  function enqueueAnalysis(movie) {
    if (!movie || !movie.id) return;
    const id = String(movie.id);
    if (_analyzedThisSession.has(id)) return;
    if (_paletteCache.has(id) && Date.now() - _paletteCache.get(id).ts < PALETTE_CACHE_TTL_MS) return;
    if (_analysisQueue.some(q => String(q.id) === id)) return;
    _analysisQueue.push(movie);
    if (!_analysisRunning) processAnalysisQueue();
  }

  async function processAnalysisQueue() {
    if (_analysisRunning) return;
    _analysisRunning = true;
    while (_analysisQueue.length) {
      const movie = _analysisQueue.shift();
      if (!movie || !movie.id) continue;
      const id = String(movie.id);
      try {
        await analyzeMovieImages(movie);
        _analyzedThisSession.add(id);
      } catch (e) { console.warn("[palette queue]", e.message); }
      await new Promise(r => setTimeout(r, 1000));
    }
    _analysisRunning = false;
  }

  function showRatingFeedback(cardEl, type, val) {
    if (!cardEl) return;
    const old = cardEl.querySelector(".uui-feedback-pill");
    if (old) old.remove();
    const pill = document.createElement("span");
    pill.className = `uui-feedback-pill ${type}`;
    if (type === "success") pill.textContent = `✓ Oyunuz kaydedildi: ${val}/10`;
    else if (type === "removed") pill.textContent = `Oyunuz kaldırıldı`;
    else pill.textContent = `✗ ${val || "Kaydedilemedi"}`;
    const anchor = cardEl.querySelector(".film-meta-line");
    if (anchor) anchor.appendChild(pill);
    setTimeout(() => { if (pill.isConnected) pill.remove(); }, type === "error" ? 4000 : 1800);
  }

  function updateDetailUserRating(cardEl, val) {
    if (!cardEl) return;
    const detEl = cardEl.querySelector(".film-details");
    if (!detEl) return;
    const rows = detEl.querySelectorAll(".detail-row");
    for (const row of rows) {
      const label = row.querySelector(".label");
      if (label && label.textContent === "Üye puanı") {
        const value = row.querySelector(".value");
        if (value) value.textContent = val != null ? String(val) : "—";
        return;
      }
    }
  }

  async function showPublicProfileModal(username) {
    if (!username) return;
    await ensureUI2Ready();
    const root = document.createElement("div");
    root.id = "uui-public-profile-modal";
    root.style.cssText = `position:fixed;inset:0;background:rgba(0,0,0,0.9);z-index:${Z.publicProfile};display:flex;align-items:flex-start;justify-content:center;padding:16px;overflow-y:auto;`;
    root.innerHTML = `<div style="background:#1f2937;border:1px solid #374151;border-radius:12px;max-width:900px;width:100%;padding:16px;margin:16px 0;"><div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;position:sticky;top:0;background:#1f2937;padding:6px 0;z-index:2;"><strong style="color:#f3f4f6;">"${ui.esc(username)}" — Genel Profil</strong><button type="button" id="uui-public-profile-close" style="background:transparent;border:none;color:#9ca3af;font-size:1.4rem;cursor:pointer;">✕</button></div><div id="uui-public-profile-body"><p style="color:#9ca3af;">Yükleniyor...</p></div></div>`;
    document.body.appendChild(root);
    root.querySelector("#uui-public-profile-close").addEventListener("click", () => root.remove());
    root.addEventListener("click", (e) => { if (e.target === root) root.remove(); });
    try {
      const res = await fetch(`${API_BASE}/user/public/${encodeURIComponent(username)}`, { credentials: "include" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      const { user, lists } = data;
      const body = root.querySelector("#uui-public-profile-body");
      const listLabel = { watched: "İzlediklerim", want: "İzleyeceklerim", wont: "İzlemeyeceklerim" };
      const sections = ["watched", "want", "wont"].map(lt => {
        const arr = lists?.[lt] || [];
        if (!arr.length) return "";
        const rows = arr.map(it => `<div style="padding:6px 10px;border-bottom:1px solid #374151;display:flex;justify-content:space-between;gap:8px;font-size:0.8rem;"><span style="color:#f3f4f6;min-width:0;flex:1;">${ui.esc(it.title_original || it.title_tr || it.movie_id)}${it.year ? ` (${it.year})` : ""}</span><span style="color:#9ca3af;font-weight:400;">${it.user_rating != null ? `Üye puanı: ${it.user_rating}` : "—"}</span></div>`).join("");
        return `<div style="margin-bottom:14px;"><div style="color:#9ca3af;font-size:0.8rem;font-weight:600;margin-bottom:6px;">${listLabel[lt]} (${arr.length})</div><div style="background:#111827;border-radius:6px;overflow:hidden;">${rows}</div></div>`;
      }).filter(Boolean).join("");
      const emptyHtml = !sections ? `<p style="color:#9ca3af;font-size:0.85rem;">Bu kullanıcı henüz hiçbir listesini herkese açık yapmamış.</p>` : "";
      body.innerHTML = `<div style="color:#9ca3af;font-size:0.75rem;margin-bottom:12px;">Kullanıcı: ${ui.esc(user.username)} · Kayıt #${user.registerNumber} · Puan görünürlüğü: ${user.ratingVisibility === "public" ? "açık" : "gizli"}</div>${sections || emptyHtml}`;
    } catch (e) {
      root.querySelector("#uui-public-profile-body").innerHTML = `<p style="color:#f87171;">${ui.esc(e.message)}</p>`;
    }
  }

  async function showSuggestionModal(movieId, movieData) {
    await ensureUI2Ready();
    const me = ui.getCurrentUser(); if (!me) { ui.showLoginModal(); return; }
    let existing = {}; try { const r = await ui.API(`/social/edit-suggestions/${encodeURIComponent(movieId)}`); existing = r.suggestions || {}; } catch {}
    const numericFields = [
      { key: "day_ratio", label: "Gündüz oranı (%)", min: 0, max: 100 },
      { key: "indoor_ratio", label: "İç mekân oranı (%)", min: 0, max: 100 },
      { key: "dialogue_density", label: "Diyalog yoğunluğu (%)", min: 0, max: 100 },
      { key: "location_count", label: "Mekân sayısı", min: 1, max: 100 }
    ];
    const enumFields = [
      { key: "season", label: "Mevsim", options: STATIC_OPTIONS.season || [] },
      { key: "reality", label: "Gerçeklik", options: STATIC_OPTIONS.reality || [] },
      { key: "narrative_style", label: "Anlatım tarzı (yapı)", options: STATIC_OPTIONS.narrative_style || [] },
      { key: "narrative_pace", label: "Anlatım temposu", options: STATIC_OPTIONS.narrative_pace || [] },
      { key: "production_category", label: "Yapım kategorisi", options: STATIC_OPTIONS.production_category || [] },
      { key: "cinema_approach", label: "Sinemasal yaklaşım", options: STATIC_OPTIONS.cinema_approach || [] },
      { key: "technical_style", label: "Teknik stil (kamera kullanımı)", options: STATIC_OPTIONS.technical_style || [] },
      { key: "sound", label: "Ses ve müzik", options: STATIC_OPTIONS.sound || [] },
      { key: "story_geography", label: "Coğrafya", options: STATIC_OPTIONS.story_geography || [] },
      { key: "aspect_ratio", label: "En-boy oranı", options: STATIC_OPTIONS.aspect_ratio || [] },
      { key: "location_mode", label: "Mekân modu", options: [{id:"single",label:"Tek mekân"},{id:"mostly_single",label:"Çoğunlukla tek"},{id:"few",label:"2-4 mekân"},{id:"many",label:"5+ mekân"}] }
    ];
    const arrayEnumFields = [
      { key: "story_dimensions", label: "Filmin diğer filmlerle ilgisi (çoklu seçim)", options: STATIC_OPTIONS.story_dimensions || [] },
      { key: "subgenres", label: "Alt türler (çoklu seçim)", options: STATIC_OPTIONS.subgenres || [] },
      { key: "tropes", label: "Klişeler / anlatı motifleri (çoklu seçim)", options: STATIC_OPTIONS.tropes || [] },
      { key: "themes", label: "Temalar (çoklu seçim)", options: STATIC_OPTIONS.themes || [] }
    ];
    // ✅ FAZ H: propaganda eklendi (15. trait)
    const familyTraits = [
      { key: "tobacco", label: "Tütün ürünleri kullanımı" }, { key: "alcohol", label: "Alkol kullanımı" }, { key: "drugs", label: "Uyuşturucu kullanımı" },
      { key: "sex_nudity", label: "Cinsel sahneler ve çıplaklık" }, { key: "violence", label: "Şiddet ve kan" }, { key: "crimes_against_humanity", label: "İnsanlığa karşı suçlar" },
      { key: "terror", label: "Terör" }, { key: "illegal", label: "Yasadışı eylemler" }, { key: "lgbt", label: "LGBT+ içeriği" },
      { key: "pedophilia", label: "Pedofili, ensest ve diğer cinsel sapkınlıklar" }, { key: "unmarried", label: "Nikahsız ilişkiler" }, { key: "profanity", label: "Argo ve küfür kullanımı" },
      { key: "disturbing", label: "Ürpertici veya ürkütücü sahneler" }, { key: "racism", label: "Irkçılık, ayrımcılık, dini değerlere hakaret ve nefret suçu" },
      { key: "propaganda", label: "Propaganda ve Reklam" }
    ];
    // ✅ FAZ H: Propaganda türleri
    const propagandaTypes = [
      { id: "lifestyle", label: "Yaşam tarzı propagandası" },
      { id: "religious", label: "Dini propaganda" },
      { id: "political", label: "Siyasi propaganda" },
      { id: "ideological", label: "İdeolojik propaganda" },
      { id: "advertising", label: "Reklam" }
    ];
    const intensityOpts = [["none","Hiç yok"],["few","Bir veya birkaç sahnede var"],["side","Yan konu (yoğun)"],["main","Ana konu (çok yoğun)"]];
    const approachOpts = [["bad","Kötü gösteriyor"],["neutral","Tarafsız kalıyor"],["legit","Meşrulaştırıyor"]];
    const sexDetailsOpts = STATIC_OPTIONS.sex_details || [];
    const title = movieData?.original_title || movieData?.title || `TMDB #${movieId}`;
    const familyHtml = familyTraits.map(t => {
      const cur = (existing.family_content && existing.family_content[t.key]) || {};
      const detailsCur = cur.details || {};
      const isSex = t.key === "sex_nudity";
      const isPropaganda = t.key === "propaganda";
      const selectedSexDetails = Array.isArray(detailsCur.include) ? detailsCur.include.map(x => x.id) : [];
      const selectedPropagandaTypes = isPropaganda && Array.isArray(detailsCur.include) ? detailsCur.include.map(x => x.id) : [];
      const propagandaExtras = isPropaganda ? `
        <div style="color:#9ca3af;font-size:0.72rem;margin-top:6px;margin-bottom:2px;">Propaganda türü (çok seçim)</div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:4px;">${propagandaTypes.map(o => `<label style="display:flex;align-items:center;gap:4px;font-size:0.72rem;color:#9ca3af;"><input type="checkbox" data-propaganda-type="${ui.esc(o.id)}" ${selectedPropagandaTypes.includes(o.id) ? "checked" : ""}> ${ui.esc(o.label)}</label>`).join("")}</div>
        <div style="margin-top:6px;"><input type="text" data-propaganda-freetext maxlength="100" placeholder="Ek açıklama (isteğe bağlı)" value="${ui.esc(cur.freeText || "")}" style="${ui.inputStyle}font-size:0.78rem;"></div>` : "";
      return `<div style="border:1px solid #374151;border-radius:8px;padding:10px;margin-bottom:8px;">
        <div style="color:#f3f4f6;font-size:0.82rem;font-weight:600;margin-bottom:6px;">${ui.esc(t.label)}</div>
        <div style="color:#9ca3af;font-size:0.72rem;margin-bottom:2px;">İçerik</div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:4px;margin-bottom:6px;">
          ${intensityOpts.map(([v,l]) => `<label style="display:flex;align-items:center;gap:4px;font-size:0.72rem;color:#9ca3af;"><input type="radio" name="sugg_int_${t.key}" value="${v}" ${cur.intensity === v ? "checked" : ""}> ${ui.esc(l)}</label>`).join("")}
        </div>
        <div style="color:#9ca3af;font-size:0.72rem;margin-bottom:2px;">Yaklaşım</div>
        <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:4px;margin-bottom:6px;">
          ${approachOpts.map(([v,l]) => `<label style="display:flex;align-items:center;gap:4px;font-size:0.72rem;color:#9ca3af;"><input type="radio" name="sugg_app_${t.key}" value="${v}" ${cur.approach === v ? "checked" : ""}> ${ui.esc(l)}</label>`).join("")}
        </div>
        ${isSex ? `<div style="color:#9ca3af;font-size:0.72rem;margin-bottom:2px;">Cinsellik ve çıplaklık düzeyi (çok seçim)</div><div style="display:grid;grid-template-columns:1fr 1fr;gap:4px;">${sexDetailsOpts.map(o => `<label style="display:flex;align-items:center;gap:4px;font-size:0.72rem;color:#9ca3af;"><input type="checkbox" data-sex-detail="${ui.esc(o.id)}" ${selectedSexDetails.includes(o.id) ? "checked" : ""}> ${ui.esc(o.label)}</label>`).join("")}</div>` : ""}
        ${propagandaExtras}
      </div>`;
    }).join("");
    const arrayEnumHtml = arrayEnumFields.map(f => {
      const cur = Array.isArray(existing[f.key]) ? existing[f.key] : (existing[f.key] ? [existing[f.key]] : []);
      return `<fieldset style="border:1px solid #374151;border-radius:8px;padding:10px;margin-bottom:12px;"><legend style="color:#34d399;font-size:0.85rem;font-weight:600;padding:0 6px;">${ui.esc(f.label)}</legend><div style="display:grid;grid-template-columns:1fr 1fr;gap:4px;">${f.options.map(o => `<label style="display:flex;align-items:center;gap:4px;font-size:0.72rem;color:#9ca3af;"><input type="checkbox" data-sugg-array="${f.key}" value="${ui.esc(o.id)}" ${cur.includes(o.id) ? "checked" : ""}> ${ui.esc(o.label)}</label>`).join("")}</div><div style="margin-top:6px;"><input type="text" maxlength="100" data-sugg-array-extra="${f.key}" placeholder="Ek serbest açıklama (opsiyonel)" value="${ui.esc((cur.filter(x => !f.options.some(o => o.id === x)) || []).join(", "))}" style="${ui.inputStyle}font-size:0.78rem;"></div></fieldset>`;
    }).join("");
    const bodyHtml = `<p style="color:#9ca3af;font-size:0.8rem;margin:0 0 12px;">Yalnızca doldurulan alanlar öneri olarak gönderilir.</p>
      <div id="uui-sugg-err" style="color:#f87171;font-size:0.8rem;margin-bottom:8px;display:none;"></div>
      <fieldset style="border:1px solid #374151;border-radius:8px;padding:10px;margin-bottom:12px;"><legend style="color:#60a5fa;font-size:0.85rem;font-weight:600;padding:0 6px;">Sayısal alanlar</legend>${numericFields.map(f => `<label style="display:flex;align-items:center;gap:8px;margin-bottom:6px;color:#f3f4f6;font-size:0.82rem;"><span style="flex:1;">${ui.esc(f.label)}</span><input type="number" data-sugg-num="${f.key}" min="${f.min}" max="${f.max}" value="${existing[f.key] ?? ''}" style="width:90px;padding:6px 8px;border:1px solid #374151;border-radius:6px;background:#111827;color:#f3f4f6;"></label>`).join("")}</fieldset>
      ${enumFields.map(f => `<fieldset style="border:1px solid #374151;border-radius:8px;padding:10px;margin-bottom:12px;"><legend style="color:#c084fc;font-size:0.85rem;font-weight:600;padding:0 6px;">${ui.esc(f.label)}</legend><select data-sugg-enum="${f.key}" style="width:100%;padding:6px 8px;border:1px solid #374151;border-radius:6px;background:#111827;color:#f3f4f6;"><option value="">Seçilmedi</option>${f.options.map(o => `<option value="${ui.esc(o.id)}" ${existing[f.key] === o.id ? "selected" : ""}>${ui.esc(o.label)}</option>`).join("")}</select></fieldset>`).join("")}
      ${arrayEnumHtml}
      <fieldset style="border:1px solid #374151;border-radius:8px;padding:10px;margin-bottom:12px;"><legend style="color:#fbbf24;font-size:0.85rem;font-weight:600;padding:0 6px;">Aile içeriği</legend>${familyHtml}</fieldset>
      <button type="button" id="uui-sugg-submit" style="${ui.btnStyle}">Önerileri Gönder</button>
      <p style="color:#34d399;font-size:0.8rem;margin-top:10px;display:none;" id="uui-sugg-ok">Önerileriniz kaydedildi.</p>`;
    const root = ui.modal(`"${ui.esc(title)}" — Değerlendirme Önerisi`, bodyHtml);
    root.style.zIndex = Z.modal;
    root.querySelector("#uui-sugg-submit").addEventListener("click", async () => {
      const err = root.querySelector("#uui-sugg-err"); const ok = root.querySelector("#uui-sugg-ok"); err.style.display = "none";
      const suggestions = {};
      for (const f of numericFields) { const v = root.querySelector(`[data-sugg-num="${f.key}"]`).value; if (v !== "" && !isNaN(parseFloat(v))) suggestions[f.key] = parseFloat(v); }
      for (const f of enumFields) { const v = root.querySelector(`[data-sugg-enum="${f.key}"]`).value; if (v) suggestions[f.key] = v; }
      for (const f of arrayEnumFields) {
        const checked = Array.from(root.querySelectorAll(`[data-sugg-array="${f.key}"]:checked`)).map(cb => cb.value);
        const extraRaw = (root.querySelector(`[data-sugg-array-extra="${f.key}"]`)?.value || "").trim();
        const extras = extraRaw ? extraRaw.split(",").map(s => s.trim()).filter(Boolean) : [];
        const combined = [...checked, ...extras];
        if (combined.length) suggestions[f.key] = combined;
      }
      const familyContent = {};
      for (const t of familyTraits) {
        const int = root.querySelector(`input[name="sugg_int_${t.key}"]:checked`)?.value || "";
        const app = root.querySelector(`input[name="sugg_app_${t.key}"]:checked`)?.value || "";
        let details = null;
        let freeText = "";
        if (t.key === "sex_nudity") {
          const checked = Array.from(root.querySelectorAll("[data-sex-detail]:checked")).map(cb => ({ id: cb.dataset.sexDetail, label: sexDetailsOpts.find(o => String(o.id) === String(cb.dataset.sexDetail))?.label || cb.dataset.sexDetail }));
          if (checked.length) details = { include: checked, exclude: [], conflict: false };
        }
        // ✅ FAZ H: propaganda details + freeText
        if (t.key === "propaganda") {
          const checked = Array.from(root.querySelectorAll("[data-propaganda-type]:checked")).map(cb => ({ id: cb.dataset.propagandaType, label: propagandaTypes.find(o => String(o.id) === String(cb.dataset.propagandaType))?.label || cb.dataset.propagandaType }));
          if (checked.length) details = { include: checked, exclude: [], conflict: false };
          freeText = (root.querySelector("[data-propaganda-freetext]")?.value || "").trim();
        }
        if (int || app || details || freeText) {
          const entry = { intensity: int, approach: app, evaluateInvisible: false, details };
          if (freeText) entry.freeText = freeText;
          familyContent[t.key] = entry;
        }
      }
      if (Object.keys(familyContent).length) suggestions.family_content = familyContent;
      if (!Object.keys(suggestions).length) { err.textContent = "En az bir alan doldurun."; err.style.display = "block"; return; }
      try { await ui.API(`/social/edit-suggestions/${encodeURIComponent(movieId)}`, { method: "POST", body: { suggestions } }); ok.style.display = "block"; }
      catch (e) { err.textContent = e.message; err.style.display = "block"; }
    });
  }

  async function showCommentsModal(movieId, movieData) {
    await ensureUI2Ready();
    const me = ui.getCurrentUser();
    const root = ui.modal(`"${ui.esc(movieData?.original_title || movieData?.title || movieId)}" — Yorumlar`, `<div id="uui-comments-list" style="margin-bottom:12px;"><p style="color:#9ca3af;font-size:0.85rem;">Yükleniyor...</p></div>${me ? `<textarea id="uui-comment-input" placeholder="Yorumunuz (3-2000 karakter)." rows="3" style="${ui.inputStyle}resize:vertical;margin-bottom:6px;"></textarea><button type="button" id="uui-comment-submit" style="${ui.btnStyle}">Yorumu Gönder</button>` : `<p style="color:#9ca3af;">Yorum için giriş yapın.</p>`}`);
    root.style.zIndex = Z.modal;
    const load = async () => {
      try {
        const r = await ui.API(`/social/comments/${encodeURIComponent(movieId)}`);
        const list = r.comments || [];
        const listEl = root.querySelector("#uui-comments-list");
        if (!list.length) listEl.innerHTML = `<p style="color:#9ca3af;">Henüz yorum yok.</p>`;
        else listEl.innerHTML = list.map(c => `<div style="background:#111827;border:1px solid #374151;border-radius:8px;padding:10px;margin-bottom:6px;"><div style="color:#9ca3af;font-size:0.75rem;"><strong style="color:#f3f4f6;">${ui.esc(c.username)}</strong> · ${new Date(c.created_at * 1000).toLocaleString("tr-TR")}</div><div style="color:#f3f4f6;font-size:0.85rem;">${ui.esc(c.content)}</div></div>`).join("");
      } catch (e) { root.querySelector("#uui-comments-list").innerHTML = `<p style="color:#f87171;">${ui.esc(e.message)}</p>`; }
    };
    root.querySelector("#uui-comment-submit")?.addEventListener("click", async () => { try { await ui.API(`/social/comments/${encodeURIComponent(movieId)}`, { method: "POST", body: { content: root.querySelector("#uui-comment-input").value } }); root.querySelector("#uui-comment-input").value = ""; } catch (e) { alert(e.message); } });
    load();
  }

  async function showRatingDistribution(tmdbId, imdbId) {
    const key = (imdbId && /^tt\d+/i.test(String(imdbId))) ? String(imdbId) : tmdbId;
    if (!key) return;
    try {
      const res = await fetch(`${API_BASE}/movie/rating-stats/${encodeURIComponent(key)}`, { credentials: "include" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      const dist = data.distribution || {}; const totalVotes = data.totalVotes || 0; const avg = data.avg;
      const hasData = totalVotes > 0;
      const maxCount = hasData ? Math.max(1, ...Object.values(dist)) : 1;
      const prev = document.getElementById("ratingDistributionModal"); if (prev) prev.remove();
      const modal = document.createElement("div"); modal.id = "ratingDistributionModal"; modal.className = "lightbox"; modal.style.zIndex = String(Z.ratingDist);
      let bodyHtml;
      if (!hasData) {
        bodyHtml = `<div style="text-align:center;padding:24px 8px;"><div style="font-size:2rem;margin-bottom:8px;">📊</div><div style="color:#f3f4f6;font-weight:600;margin-bottom:6px;">Henüz site puanı yok</div><div style="color:#9ca3af;font-size:0.85rem;">Bu filme henüz hiçbir üye puan vermemiş. İlk puanı sen verebilirsin.</div></div>`;
      } else {
        const barsHtml = [10,9,8,7,6,5,4,3,2,1].map(n => { const count = dist[n] || 0; const pct = maxCount > 0 ? (count / maxCount) * 100 : 0; const clickable = count > 0; return `<div style="display:flex;align-items:center;gap:8px;margin-bottom:4px;${clickable ? "cursor:pointer;" : ""}" ${clickable ? `data-rating-bar="${n}"` : ""}><span style="width:20px;text-align:right;color:#fbbf24;font-weight:700;">${n}</span><div style="flex:1;background:#111827;height:20px;border-radius:4px;position:relative;overflow:hidden;"><div style="width:${pct}%;height:100%;background:linear-gradient(90deg,#a78bfa,#f472b6);border-radius:4px;"></div></div><span style="min-width:36px;text-align:right;color:#f3f4f6;font-size:0.8rem;">${count}</span></div>`; }).join("");
        bodyHtml = `<div style="text-align:center;margin-bottom:12px;"><div style="font-size:2rem;color:#f472b6;font-weight:700;">${avg != null ? avg : "—"}</div><div style="font-size:0.8rem;color:#9ca3af;">${totalVotes} oy</div></div><div>${barsHtml}</div><p style="font-size:0.72rem;color:#9ca3af;margin-top:12px;text-align:center;">Bir puan çubuğuna tıklayarak o puanı veren üyeleri görebilirsiniz.</p>`;
      }
      modal.innerHTML = `<div style="background:var(--card-bg);border:1px solid var(--card-border);border-radius:12px;max-width:520px;width:100%;padding:16px;"><div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;"><strong style="color:#f3f4f6;">Site Puanı Dağılımı</strong><button type="button" class="lightbox-close" style="position:static;width:32px;height:32px;">✕</button></div>${bodyHtml}</div>`;
      document.body.appendChild(modal);
      modal.classList.add("open");
      modal.querySelector(".lightbox-close").addEventListener("click", () => modal.remove());
      modal.addEventListener("click", (e) => { if (e.target === modal) modal.remove(); });
      modal.querySelectorAll("[data-rating-bar]").forEach(bar => { bar.addEventListener("click", () => showRatingUsers(tmdbId, imdbId, parseInt(bar.dataset.ratingBar, 10))); });
    } catch (e) { console.warn("rating dist:", e.message); alert("Puan dağılımı alınamadı: " + e.message); }
  }

  async function showRatingUsers(tmdbId, imdbId, rating) {
    const key = (imdbId && /^tt\d+/i.test(String(imdbId))) ? String(imdbId) : tmdbId;
    if (!key) return;
    try {
      const res = await fetch(`${API_BASE}/movie/rating-users/${encodeURIComponent(key)}?rating=${rating}`, { credentials: "include" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      const users = data.users || []; const hiddenCount = data.hiddenCount || 0;
      const prev = document.getElementById("ratingUsersModal"); if (prev) prev.remove();
      const modal = document.createElement("div"); modal.id = "ratingUsersModal"; modal.className = "lightbox"; modal.style.zIndex = String(Z.ratingUsers);
      const usersHtml = users.map(u => {
        if (u.isPublic) {
          return `<div style="padding:6px 10px;border-bottom:1px solid #374151;color:#f3f4f6;font-size:0.85rem;"><a href="#" data-user-profile="${ui.esc(u.username)}" style="color:#60a5fa;text-decoration:underline;cursor:pointer;">${ui.esc(u.username)}</a>${u.isSelf ? ' <span style="color:#9ca3af;font-size:0.7rem;">(siz)</span>' : ''}</div>`;
        }
        return `<div style="padding:6px 10px;border-bottom:1px solid #374151;color:#f3f4f6;font-size:0.85rem;">${ui.esc(u.username)}${u.isSelf ? ' <span style="color:#9ca3af;font-size:0.7rem;">(siz)</span>' : ''}</div>`;
      }).join("");
      const hiddenHtml = hiddenCount > 0 ? `<div style="padding:6px 10px;color:#9ca3af;font-size:0.85rem;font-style:italic;">${hiddenCount} diğer üye (gizli)</div>` : "";
      modal.innerHTML = `<div style="background:var(--card-bg);border:1px solid var(--card-border);border-radius:12px;max-width:400px;width:100%;padding:16px;"><div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;"><strong style="color:#f3f4f6;">${rating} puan verenler</strong><button type="button" class="lightbox-close" style="position:static;width:32px;height:32px;">✕</button></div><div style="max-height:400px;overflow-y:auto;">${usersHtml || '<div style="padding:8px;color:#9ca3af;">Kimse yok.</div>'}${hiddenHtml}</div><p style="font-size:0.72rem;color:#9ca3af;margin-top:12px;">Listelerini gizli tutan üyeler "diğer üye" olarak gösterilir. Admin tüm isimleri görür.</p></div>`;
      document.body.appendChild(modal);
      modal.classList.add("open");
      modal.querySelector(".lightbox-close").addEventListener("click", () => modal.remove());
      modal.addEventListener("click", (e) => { if (e.target === modal) modal.remove(); });
      modal.querySelectorAll("[data-user-profile]").forEach(a => {
        a.addEventListener("click", (e) => { e.preventDefault(); const username = a.dataset.userProfile; if (username) showPublicProfileModal(username); });
      });
    } catch (e) { console.warn("rating users:", e.message); alert("Üye listesi alınamadı: " + e.message); }
  }

  async function decorateCard(cardEl, movie) {
    if (!cardEl || !movie) return;
    if (cardEl.dataset.uuiDecorated === "1") {
      enqueueAnalysis(movie);
      return;
    }
    cardEl.dataset.uuiDecorated = "1";
    const actions = cardEl.querySelector(".film-actions");
    if (!actions) { enqueueAnalysis(movie); return; }
    const movieId = String(movie.id || "");
    const cleanImdb = String(movie.imdb_id || movie.imdbID || "").replace(/^tt/, "");
    const effectiveMovieId = cleanImdb ? "imdb:" + cleanImdb : (movieId ? "tmdb:" + movieId : "");
    const baseBtn = "font-size:0.78rem;padding:4px 10px;border:1px solid var(--card-border);background:transparent;color:var(--text-main);border-radius:6px;cursor:pointer;";
    if (!actions.querySelector(".uui-suggestion-btn")) { const vb = document.createElement("button"); vb.type = "button"; vb.className = "uui-suggestion-btn"; vb.textContent = "Öneri"; vb.style.cssText = baseBtn; vb.addEventListener("click", () => showSuggestionModal(movieId, movie)); actions.appendChild(vb); }
    if (!actions.querySelector(".uui-comment-btn")) { const cb = document.createElement("button"); cb.type = "button"; cb.className = "uui-comment-btn"; cb.textContent = "Yorumlar"; cb.style.cssText = baseBtn; cb.addEventListener("click", () => showCommentsModal(movieId, movie)); actions.appendChild(cb); }
    const me = ui.getCurrentUser();
    if (canAdmin(me) && movieId && !actions.querySelector(".uui-admin-edit-btn")) {
      const editBtn = document.createElement("button"); editBtn.type = "button"; editBtn.className = "uui-admin-edit-btn"; editBtn.textContent = "✏️ Düzenle"; editBtn.style.cssText = baseBtn + "color:#60a5fa;border-color:#60a5fa;";
      editBtn.addEventListener("click", () => { if (typeof window.UserUI.openEditCardModal === "function") window.UserUI.openEditCardModal(movieId, () => I.refreshSearchCardInPlace(movieId)); else alert("Kart düzenleyici yüklenemedi (user-ui3.js yüklü mü?)"); });
      actions.appendChild(editBtn);
      const delBtn = document.createElement("button"); delBtn.type = "button"; delBtn.className = "uui-admin-del-btn"; delBtn.textContent = "🗑 Sil"; delBtn.style.cssText = baseBtn + "color:#f87171;border-color:#f87171;";
      delBtn.addEventListener("click", async () => { if (!confirm(`"${movie.original_title || movie.title || movieId}" kartı silinsin mi?`)) return; try { await ui.API(`/admin/movie-profiles/${encodeURIComponent(movieId)}`, { method: "DELETE" }); cardEl.remove(); } catch (e) { alert(e.message); } });
      actions.appendChild(delBtn);
    }
    if (me && !actions.querySelector(".uui-mark-row")) {
      const mem = await getMembership(movieId, cleanImdb);
      if (mem.userRating != null) movie.user_rating = mem.userRating;
      const currentList = mem.listType;
      const row = document.createElement("span"); row.className = "uui-mark-row"; row.style.cssText = "display:inline-flex;gap:6px;flex-wrap:wrap;margin-left:8px;";
      ["watched", "want", "wont"].forEach(lt => { const c = MARK_COLORS[lt]; const b = document.createElement("button"); b.type = "button"; b.className = "uui-mark-btn"; b.dataset.list = lt; b.textContent = c.label; b.style.cssText = "font-size:0.82rem;padding:6px 14px;border-radius:20px;cursor:pointer;font-weight:700;transition:all 0.15s;border-width:2px;border-style:solid;background:transparent;"; applyMarkStyle(b, lt, currentList === lt); b.addEventListener("click", async () => { const isActive = b.dataset.active === "1"; try { if (isActive) { await ui.API(`/user/lists/remove/${lt}/${encodeURIComponent(effectiveMovieId)}`, { method: "DELETE" }); applyMarkStyle(b, lt, false); } else { await ui.API("/user/lists/add", { method: "POST", body: { listType: lt, movieId: effectiveMovieId, imdbId: cleanImdb, titleOriginal: movie.original_title || "", titleTr: movie.title || "", year: movie.release_date?.slice(0,4) || null, imdbRating: movie.imdbRating || null, userRating: mem.userRating || null } }); row.querySelectorAll(".uui-mark-btn").forEach(x => applyMarkStyle(x, x.dataset.list, x === b)); } } catch (e) { alert(e.message); } }); row.appendChild(b); });
      actions.appendChild(row);
      if (!actions.parentElement.querySelector(".uui-rating-widget")) {
        const widget = document.createElement("div"); widget.className = "uui-rating-widget"; widget.style.cssText = "display:flex;gap:2px;flex-wrap:nowrap;align-items:center;margin-top:8px;padding-top:8px;border-top:1px dashed #374151;";
        const label = document.createElement("span"); label.textContent = "Oyla"; label.style.cssText = "font-size:0.72rem;color:#9ca3af;margin-right:4px;white-space:nowrap;flex:0 0 auto;"; widget.appendChild(label);
        let currentRating = mem.userRating;
        const renderButtons = () => { [...widget.querySelectorAll(".rating-btn")].forEach(b => b.remove()); for (let n = 1; n <= 10; n++) { const b = document.createElement("button"); b.type = "button"; b.className = "rating-btn"; b.textContent = String(n); const isCurr = currentRating === n; b.style.cssText = `flex:1 1 0;min-width:0;height:20px;border-radius:3px;border:1px solid ${isCurr ? "#4b5563" : "#374151"};background:${isCurr ? "#4b5563" : "transparent"};color:${isCurr ? "#fff" : "#9ca3af"};font-size:0.65rem;cursor:pointer;padding:0;text-align:center;line-height:1;`; b.addEventListener("click", async () => { const isActive = currentRating === n; try { await ui.API("/user/rating", { method: "PUT", body: { movieId: effectiveMovieId, imdbId: cleanImdb, tmdbId: movieId, userRating: isActive ? null : n, titleOriginal: movie.original_title || "", titleTr: movie.title || "", year: movie.release_date?.slice(0,4) || null, imdbRating: movie.imdbRating || null } }); currentRating = isActive ? null : n; movie.user_rating = currentRating; renderButtons(); updateDetailUserRating(cardEl, currentRating); showRatingFeedback(cardEl, isActive ? "removed" : "success", currentRating); if (!isActive) { const pulseBtn = [...widget.querySelectorAll(".rating-btn")].find(x => x.textContent === String(n)); if (pulseBtn) { pulseBtn.classList.add("pulse"); setTimeout(() => pulseBtn.classList.remove("pulse"), 700); } } } catch (e) { showRatingFeedback(cardEl, "error", e.message); } }); widget.appendChild(b); } };
        renderButtons(); updateDetailUserRating(cardEl, currentRating);
        const gallery = actions.parentElement.querySelector(".film-gallery"); if (gallery) actions.parentElement.insertBefore(widget, gallery); else actions.parentElement.appendChild(widget);
      }
    }
    enqueueAnalysis(movie);
  }

  window.UserUI = window.UserUI || {};
  window.UserUI.showPublicProfileModal = showPublicProfileModal;
  window.UserUI.showVoteModal = showSuggestionModal;
  window.UserUI.showSuggestionModal = showSuggestionModal;
  window.UserUI.showCommentsModal = showCommentsModal;
  window.UserUI.showRatingDistribution = showRatingDistribution;
  window.UserUI.showRatingUsers = showRatingUsers;
  window.UserUI.decorateCard = decorateCard;
  window.showRatingDistribution = showRatingDistribution;
  window.showRatingUsers = showRatingUsers;
  window.showPublicProfileModal = showPublicProfileModal;
  window.UserUI.analyzeMovieImages = analyzeMovieImages;

  const observer = new MutationObserver((mutations) => {
    for (const m of mutations) {
      for (const node of m.addedNodes) {
        if (node.nodeType !== 1) continue;
        if (node.classList?.contains("film-card")) {
          const id = node.dataset.movieId;
          const movies = window.__lastMovies || [];
          const movie = movies.find(x => String(x.id) === String(id));
          if (movie) decorateCard(node, movie);
        }
        if (node.querySelectorAll) {
          node.querySelectorAll(".film-card").forEach(card => {
            if (card.dataset.uuiDecorated === "1") return;
            const id = card.dataset.movieId;
            const movies = window.__lastMovies || [];
            const movie = movies.find(x => String(x.id) === String(id));
            if (movie) decorateCard(card, movie);
          });
        }
      }
    }
  });
  const resultsEl = document.getElementById("results");
  if (resultsEl) observer.observe(resultsEl, { childList: true, subtree: true });
  else {
    document.addEventListener("DOMContentLoaded", () => {
      const el = document.getElementById("results");
      if (el) observer.observe(el, { childList: true, subtree: true });
    });
  }
})();
