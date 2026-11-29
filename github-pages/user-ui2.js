// user-ui2.js — Paylaşılan yardımcılar + Profil + Şifre + Rename
// Faz 2: user-ui3.js ve user-ui4.js için ortak _internal expose edilir
(function () {
  "use strict";
  const API_BASE = "https://film-proxy-test.vercel.app";
  const ARTICLE_MOVIE = window.ARTICLE_MOVIE || new WeakMap();
  window.ARTICLE_MOVIE = ARTICLE_MOVIE;

  async function ensureUI2Ready() { return new Promise((resolve) => { if (window.UserUI && window.UserUI.modal) return resolve(); const check = setInterval(() => { if (window.UserUI && window.UserUI.modal) { clearInterval(check); resolve(); } }, 50); }); }
  function parseCSVRecords(text) {
    const rows = []; let row = [], field = "", quoted = false;
    const src = String(text || "").replace(/^\uFEFF/, "");
    for (let i = 0; i < src.length; i++) {
      const c = src[i];
      if (quoted) {
        if (c === '"' && src[i + 1] === '"') { field += '"'; i++; }
        else if (c === '"') quoted = false;
        else field += c;
      } else if (c === '"') quoted = true;
      else if (c === ',') { row.push(field); field = ""; }
      else if (c === '\n' || c === '\r') {
        if (c === '\r' && src[i + 1] === '\n') i++;
        row.push(field); field = "";
        if (row.some(v => String(v).trim() !== "")) rows.push(row);
        row = [];
      } else field += c;
    }
    row.push(field);
    if (row.some(v => String(v).trim() !== "")) rows.push(row);
    if (quoted) throw new Error("CSV içinde kapanmamış çift tırnak var.");
    if (!rows.length) throw new Error("CSV boş.");
    const headers = rows.shift().map((v, i) => String(v || "").trim().replace(/^\uFEFF/, "") || `column_${i + 1}`);
    return rows.map(cols => Object.fromEntries(headers.map((h, i) => [h, String(cols[i] ?? "").trim()])));
  }
  async function readCSVFile(file) {
    if (!crypto?.subtle) throw new Error("Bu tarayıcı SHA-256 dosya doğrulamasını desteklemiyor.");
    const buffer = await file.arrayBuffer();
    const digest = await crypto.subtle.digest("SHA-256", buffer);
    const hash = Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, "0")).join("");
    const text = new TextDecoder("utf-8").decode(buffer);
    return { hash, rows: parseCSVRecords(text) };
  }
  function csvValue(row, names) {
    const wanted = new Set(names.map(x => x.toLowerCase()));
    const key = Object.keys(row).find(k => wanted.has(k.toLowerCase()));
    return key == null ? "" : row[key];
  }

  function formatVotes(v) { if (v == null) return ""; const n = Number(String(v).replace(/[^\d]/g, "")); if (!n) return ""; return n >= 1000 ? `${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}B` : String(n); }
  function canRefreshCards(me) { if (!me) return false; if (me.isAdmin) return true; const perms = Array.isArray(me.permissions) ? me.permissions : []; return perms.includes("refresh_movie") || perms.includes("csv_import_cards") || perms.includes("field_unlock"); }
  function canAdmin(me) { return !!(me && (me.isAdmin || canRefreshCards(me))); }
  async function getMembership(tmdbId, imdbId) { try { const qs = new URLSearchParams(); if (tmdbId) qs.set("tmdbId", tmdbId); if (imdbId) qs.set("imdbId", String(imdbId).replace(/^tt/, "")); const r = await window.UserUI.API(`/user/membership?${qs.toString()}`); return { listType: r.listType || null, userRating: r.userRating ?? null }; } catch { return { listType: null, userRating: null }; } }
  const MARK_COLORS = { watched: { bg: "#34d399", textOnActive: "#ffffff", label: "İzledim" }, want: { bg: "#fbbf24", textOnActive: "#111827", label: "İzlerim" }, wont: { bg: "#f87171", textOnActive: "#ffffff", label: "İzlemem" } };
  function applyMarkStyle(btn, lt, active) { const c = MARK_COLORS[lt]; if (active) { btn.style.background = c.bg; btn.style.color = c.textOnActive; btn.style.borderColor = c.bg; btn.dataset.active = "1"; } else { btn.style.background = "transparent"; btn.style.color = c.bg; btn.style.borderColor = c.bg; btn.dataset.active = "0"; } }

  const Z = { profile: 99990, adminPanel: 99991, cardModal: 99992, sourceInfo: 99993, modal: 99994, ratingDist: 100001, ratingUsers: 100005, publicProfile: 100010, lightbox: 100000, tooltip: 100000 };

  async function refreshSearchCardInPlace(tmdbId) {
    const card = document.querySelector(`.film-card[data-movie-id="${tmdbId}"]`);
    if (!card) return;
    try {
      const det = await fetch(`${API_BASE}/movie/details`, { method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ movie: { id: Number(tmdbId) }, forceAll: false }) });
      if (!det.ok) return;
      const data = await det.json();
      const movie = data.movie;
      if (!movie) return;
      const wrapper = document.createElement("div");
      wrapper.innerHTML = renderFilmCard(movie);
      const newCard = wrapper.firstElementChild;
      ARTICLE_MOVIE.set(newCard, movie);
      try { window.UserUI.decorateCard && window.UserUI.decorateCard(newCard, movie); } catch {}
      card.replaceWith(newCard);
      const parent = newCard.parentElement;
      if (parent) bindFilmCardEvents(parent);
    } catch (e) { console.warn("refreshSearchCardInPlace:", e.message); }
  }

  async function showProfilePage() {
    await ensureUI2Ready(); const ui = window.UserUI; const me = ui.getCurrentUser(); if (!me) { ui.showLoginModal(); return; }
    const old = document.getElementById("uui-profile-page"); if (old) old.remove();
    const page = document.createElement("div"); page.id = "uui-profile-page";
    page.style.cssText = `position:fixed;inset:0;background:rgba(0,0,0,0.9);z-index:${Z.profile};display:flex;align-items:flex-start;justify-content:center;padding:16px;overflow-y:auto;`;
    page.innerHTML = `<div style="background:#1f2937;border:1px solid #374151;border-radius:12px;max-width:1000px;width:100%;padding:16px;margin:24px 0;"><div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;"><div><h2 style="margin:0;color:#f3f4f6;font-size:1.2rem;">Profilim</h2><div style="color:#9ca3af;font-size:0.8rem;margin-top:4px;">${ui.esc(me.username)} · Kayıt #${me.registerNumber}${me.isAdmin && String(me.username).toLowerCase() !== "admin" ? " · Admin" : ""}</div></div><button type="button" id="uui-profile-close" style="background:transparent;border:none;color:#9ca3af;font-size:1.4rem;cursor:pointer;">✕</button></div><div style="display:flex;gap:6px;margin-bottom:12px;"><button type="button" data-tab="watched" class="uui-tab" style="flex:1;padding:6px 8px;font-size:0.75rem;font-weight:600;border:2px solid #60a5fa;background:rgba(96,165,250,0.15);color:#60a5fa;border-radius:6px;cursor:pointer;">İzlediklerim</button><button type="button" data-tab="want" class="uui-tab" style="flex:1;padding:6px 8px;font-size:0.75rem;font-weight:600;border:2px solid #374151;background:transparent;color:#9ca3af;border-radius:6px;cursor:pointer;">İzleyeceklerim</button><button type="button" data-tab="wont" class="uui-tab" style="flex:1;padding:6px 8px;font-size:0.75rem;font-weight:600;border:2px solid #374151;background:transparent;color:#9ca3af;border-radius:6px;cursor:pointer;">İzlemeyeceklerim</button></div><div style="display:flex;gap:6px;margin-bottom:14px;"><button type="button" id="uui-change-pass" style="flex:1;padding:5px 8px;font-size:0.72rem;border:1px solid #4b5563;background:#111827;color:#f3f4f6;border-radius:4px;cursor:pointer;">Şifre</button><button type="button" id="uui-rename" style="flex:1;padding:5px 8px;font-size:0.72rem;border:1px solid #4b5563;background:#111827;color:#f3f4f6;border-radius:4px;cursor:pointer;">Kullanıcı adı</button></div><div id="uui-list-settings" style="margin-bottom:14px;"></div><div id="uui-list-view" style="border-top:1px solid #374151;padding-top:14px;"></div></div>`;
    document.body.appendChild(page);
    page.querySelector("#uui-profile-close").addEventListener("click", () => page.remove());
    page.addEventListener("click", (e) => { if (e.target === page) page.remove(); });
    page.querySelector("#uui-change-pass").addEventListener("click", showChangePassword);
    page.querySelector("#uui-rename").addEventListener("click", showRenameUser);
    let currentTab = "watched";
    let currentPage = 1;
    let currentPageSize = 10;
    let currentSort = "year";
    let loadRequestId = 0;

    const renderListSettings = async () => {
      const wrap = page.querySelector("#uui-list-settings");
      if (!wrap) return;
      const lt = currentTab;
      const labelMap = { watched: "İzlediklerim", want: "İzleyeceklerim", wont: "İzlemeyeceklerim" };
      const label = labelMap[lt] || lt;
      wrap.innerHTML = `<div style="color:#9ca3af;font-size:0.75rem;margin-bottom:6px;">Görünürlük ayarları</div>
        <label style="display:flex;align-items:center;gap:6px;font-size:0.78rem;color:#f3f4f6;background:#111827;border:1px solid #374151;border-radius:4px;padding:6px 10px;cursor:pointer;margin-bottom:6px;"><input type="checkbox" data-list-public="${lt}"> ${label} herkese açık</label>
        <label style="display:flex;align-items:center;gap:6px;font-size:0.78rem;color:#f3f4f6;background:#111827;border:1px solid #374151;border-radius:4px;padding:6px 10px;cursor:pointer;"><input type="checkbox" id="uui-rating-visibility"> Puanlarım ismimle herkese açık görünsün (site puanına her durumda katılır)</label>`;
      try {
        const res = await fetch(`${API_BASE}/user/list-settings`, { credentials: "include" });
        if (res.ok) { const data = await res.json(); const settings = data.settings || {}; const cb = wrap.querySelector(`[data-list-public="${lt}"]`); if (cb) cb.checked = !!settings[lt]; }
        const profRes = await fetch(`${API_BASE}/user/profile`, { credentials: "include" });
        if (profRes.ok) { const prof = await profRes.json(); const rv = wrap.querySelector("#uui-rating-visibility"); if (rv) rv.checked = prof.ratingVisibility === "public"; }
      } catch {}
      const listCb = wrap.querySelector(`[data-list-public="${lt}"]`);
      if (listCb) listCb.addEventListener("change", async () => { try { await fetch(`${API_BASE}/user/list-settings`, { method: "PUT", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ listType: lt, isPublic: listCb.checked }) }); } catch { listCb.checked = !listCb.checked; alert("Ayar kaydedilemedi"); } });
      const rvCb = wrap.querySelector("#uui-rating-visibility");
      if (rvCb) rvCb.addEventListener("change", async () => { try { await ui.API("/user/profile", { method: "PUT", body: { ratingVisibility: rvCb.checked ? "public" : "private" } }); } catch (e) { rvCb.checked = !rvCb.checked; alert(e.message); } });
    };

    const buildStubCard = (it) => {
      const imdbClean = it.imdb_id ? String(it.imdb_id).replace(/^tt/, "") : "";
      const imdbUrl = it.url || (imdbClean ? `https://www.imdb.com/title/tt${imdbClean}/` : "");
      const titleMain = it.title_original || it.title_tr || (imdbClean ? `IMDb: tt${imdbClean}` : it.movie_id);
      const imdbText = it.imdb_rating ? `IMDb ${it.imdb_rating}` : "";
      const votesText = it.imdb_votes ? ` (${formatVotes(it.imdb_votes)})` : "";
      const userRating = it.user_rating != null ? `<span class="self-rating-display" style="color:#9ca3af;font-weight:400;font-size:0.8rem;">Üye puanı: ${it.user_rating}</span>` : "";
      const imdbHtml = imdbText ? (imdbUrl ? `<a href="${ui.esc(imdbUrl)}" target="_blank" rel="noopener" style="color:inherit;text-decoration:none;">${ui.esc(imdbText)} <em style="font-style:italic;opacity:0.75;">${votesText}</em></a>` : ui.esc(imdbText)) : "";
      return `<article class="film-card" data-imdb-id="${ui.esc(imdbClean)}" data-movie-id=""><div class="film-title-block"><h3 class="film-title">${imdbUrl ? `<a href="${ui.esc(imdbUrl)}" target="_blank" rel="noopener">${ui.esc(titleMain)}</a>` : ui.esc(titleMain)}</h3>${it.title_tr && it.title_tr !== it.title_original ? `<div class="film-title-tr">${ui.esc(it.title_tr)}</div>` : ""}</div><div class="film-body"><div class="film-info"><div class="film-meta-line">${it.year ? `<span class="film-year">${ui.esc(it.year)}</span>` : ""}${imdbHtml ? `<span class="imdb-rating">${imdbHtml}</span>` : ""}${userRating}${it.runtime ? `<span class="film-runtime">${ui.esc(it.runtime)} dk</span>` : ""}${it.genres ? `<span class="film-genres">${ui.esc(it.genres)}</span>` : ""}${it.directors ? `<span class="film-director">Yönetmen: ${ui.esc(it.directors)}</span>` : ""}</div><p class="detail-empty">Bu film için henüz kart oluşturulmadı.</p></div></div><div class="film-bottom"><div class="film-actions">${it.imdb_id ? `<button type="button" data-create-card="${ui.esc(imdbClean)}" style="font-size:0.78rem;padding:4px 10px;border:1px solid #fbbf24;background:transparent;color:#fbbf24;border-radius:6px;cursor:pointer;">↻ Kartı Oluştur</button>` : ""}<button type="button" data-remove="${ui.esc(it.movie_id)}" data-remove-list="${currentTab}" style="font-size:0.78rem;padding:4px 10px;border:1px solid var(--card-border);background:transparent;color:var(--text-main);border-radius:6px;cursor:pointer;">Kaldır</button></div></div></article>`;
    };

    const loadList = async () => {
      const reqId = ++loadRequestId;
      const view = page.querySelector("#uui-list-view");
      view.innerHTML = `<p style="color:#9ca3af;font-size:0.85rem;">Yükleniyor...</p>`;
      try {
        const sortParam = currentSort === "imdb" ? "imdb" : currentSort === "user" ? "user" : "year";
        const r = await ui.API(`/user/lists/${currentTab}?page=${currentPage}&pageSize=${currentPageSize}&sort=${sortParam}`);
        if (reqId !== loadRequestId) return;
        const items = Array.isArray(r?.items) ? r.items : [];
        const total = r?.total || 0; const pageSize = r?.pageSize || currentPageSize;
        const totalPages = Math.max(1, Math.ceil(total / pageSize));
        const refreshAllowed = canRefreshCards(me);
        const btnStyle = (active) => `padding:4px 10px;font-size:0.7rem;border-radius:20px;border:1px solid ${active ? "#60a5fa" : "#374151"};background:${active ? "rgba(96,165,250,0.2)" : "transparent"};color:${active ? "#60a5fa" : "#9ca3af"};cursor:pointer;`;
        view.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;flex-wrap:wrap;gap:8px;"><div style="color:#f3f4f6;font-size:0.82rem;">Toplam <strong>${total}</strong> film</div><div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;"><button type="button" id="uui-sort-year" style="${btnStyle(currentSort === "year")}">Yıla göre</button><button type="button" id="uui-sort-imdb" style="${btnStyle(currentSort === "imdb")}">IMDb'ye göre</button><button type="button" id="uui-sort-user" style="${btnStyle(currentSort === "user")}">Kendi puanıma göre</button><label style="display:flex;align-items:center;gap:6px;color:#9ca3af;font-size:.78rem;">Sayfa başına<select id="uui-page-size" style="background:#111827;color:#f3f4f6;border:1px solid #374151;border-radius:5px;padding:5px;"><option value="10">10</option><option value="20">20</option><option value="30">30</option><option value="40">40</option><option value="50">50</option><option value="60">60</option><option value="70">70</option><option value="80">80</option><option value="90">90</option><option value="100">100</option></select></label><button type="button" id="uui-list-clear" style="${ui.btnSecondary}color:#f87171;border-color:#f87171;">Bu listeyi sıfırla</button>${refreshAllowed && items.some(it => it.needs_card && it.imdb_id) ? `<button type="button" id="uui-refresh-all" style="${ui.btnSecondary}color:#fbbf24;border-color:#fbbf24;">↻ Tüm Kartları Oluştur</button>` : ""}</div></div><div style="margin-bottom:10px;display:flex;gap:8px;flex-wrap:wrap;"><input type="file" id="uui-csv-${currentTab}" accept=".csv,text/csv" style="font-size:0.8rem;"><span style="color:#9ca3af;font-size:0.75rem;">CSV aktar (aynı dosya yeniden seçilirse kaldığı yerden devam eder)</span></div><div id="uui-csv-progress" style="margin:8px 0 12px;"></div><div id="uui-list-items"></div><div style="display:flex;justify-content:space-between;align-items:center;margin-top:12px;gap:8px;"><button type="button" id="uui-prev" ${currentPage <= 1 ? "disabled" : ""} style="${ui.btnSecondary}">← Önceki</button><span style="color:#9ca3af;font-size:0.8rem;">Sayfa ${currentPage} / ${totalPages}</span><button type="button" id="uui-next" ${currentPage >= totalPages ? "disabled" : ""} style="${ui.btnSecondary}">Sonraki →</button></div>`;
        const listEl = view.querySelector("#uui-list-items");
        if (!items.length) { listEl.innerHTML = `<p style="color:#9ca3af;font-size:0.85rem;">Bu listede henüz film yok.</p>`; }
        else {
          listEl.innerHTML = items.map(it => it.profile ? renderFilmCard(it.profile) : buildStubCard(it)).join("");
          listEl.querySelectorAll(".film-card").forEach(card => { const mid = card.dataset.movieId; if (!mid) return; const item = items.find(it => it.profile && String(it.profile.id) === String(mid)); if (item) { ARTICLE_MOVIE.set(card, item.profile); if (window.UserUI?.decorateCard) { try { window.UserUI.decorateCard(card, item.profile); } catch {} } } });
          if (items.some(it => it.profile)) bindFilmCardEvents(listEl);
          listEl.querySelectorAll(".film-card").forEach(card => {
            const mid = card.dataset.movieId;
            if (!mid) return;
            const item = items.find(it => it.profile && String(it.profile.id) === String(mid));
            if (!item) return;
            const actions = card.querySelector(".film-actions");
            if (!actions || actions.querySelector("[data-remove]")) return;
            const btn = document.createElement("button");
            btn.type = "button"; btn.dataset.remove = mid; btn.dataset.removeList = currentTab; btn.textContent = "Kaldır";
            btn.style.cssText = "font-size:0.78rem;padding:4px 10px;border:1px solid var(--card-border);background:transparent;color:var(--text-main);border-radius:6px;cursor:pointer;";
            actions.appendChild(btn);
          });
          listEl.querySelectorAll("[data-create-card]").forEach(b => b.addEventListener("click", async () => {
            const imdbId = b.dataset.createCard; if (!imdbId) return;
            const orig = b.textContent; b.disabled = true; b.textContent = "İşleniyor...";
            try {
              const r = await ui.API(`/user/refresh-card/${encodeURIComponent(imdbId)}`, { method: "POST" });
              const cardEl = b.closest(".film-card");
              if (cardEl && r?.movie) {
                const wrapper = document.createElement("div"); wrapper.innerHTML = renderFilmCard(r.movie);
                const newCard = wrapper.firstElementChild;
                newCard.dataset.imdbId = imdbId;
                ARTICLE_MOVIE.set(newCard, r.movie);
                try { window.UserUI.decorateCard(newCard, r.movie); } catch {}
                cardEl.replaceWith(newCard);
                bindFilmCardEvents(newCard.parentElement || listEl);
                const actions = newCard.querySelector(".film-actions");
                if (actions && !actions.querySelector("[data-remove]")) {
                  const rm = document.createElement("button");
                  rm.type = "button"; rm.dataset.remove = r.tmdbId; rm.dataset.removeList = currentTab; rm.textContent = "Kaldır";
                  rm.style.cssText = "font-size:0.78rem;padding:4px 10px;border:1px solid var(--card-border);background:transparent;color:var(--text-main);border-radius:6px;cursor:pointer;";
                  rm.addEventListener("click", async () => { if (!confirm("Listeden kaldırılsın mı?")) return; try { await ui.API(`/user/lists/remove/${currentTab}/${encodeURIComponent(r.tmdbId)}`, { method: "DELETE" }); newCard.remove(); } catch (e) { alert(e.message); } });
                  actions.appendChild(rm);
                }
              } else { await loadList(); }
            } catch (e) { alert(e.message); b.disabled = false; b.textContent = orig; }
          }));
          listEl.querySelectorAll("[data-remove]").forEach(b => b.addEventListener("click", async () => {
            if (!confirm("Bu filmi listeden kaldırmak istiyor musunuz?")) return;
            const lt = b.dataset.removeList || currentTab;
            try { await ui.API(`/user/lists/remove/${lt}/${encodeURIComponent(b.dataset.remove)}`, { method: "DELETE" }); const card = b.closest(".film-card"); if (card) card.remove(); } catch (e) { alert(e.message); }
          }));
          const refreshAllBtn = view.querySelector("#uui-refresh-all");
          if (refreshAllBtn) refreshAllBtn.addEventListener("click", async () => {
            const targets = items.filter(it => it.needs_card && it.imdb_id).map(it => String(it.imdb_id).replace(/^tt/, ""));
            if (!targets.length) { alert("Oluşturulacak kart yok."); return; }
            refreshAllBtn.disabled = true;
            let done = 0, failed = 0;
            for (let i = 0; i < targets.length; i++) { refreshAllBtn.textContent = `İşleniyor... ${i + 1}/${targets.length}`; try { await ui.API(`/user/refresh-card/${encodeURIComponent(targets[i])}`, { method: "POST" }); done++; } catch { failed++; } }
            refreshAllBtn.textContent = `✓ ${done} tamam, ${failed} hata`;
            setTimeout(() => loadList(), 800);
          });
        }
        const pageSizeSelect = view.querySelector("#uui-page-size");
        if (pageSizeSelect) {
          pageSizeSelect.value = String(currentPageSize);
          pageSizeSelect.addEventListener("change", () => {
            const selectedPageSize = Number(pageSizeSelect.value);
            if (![10, 20, 30, 40, 50, 60, 70, 80, 90, 100].includes(selectedPageSize)) return;
            currentPageSize = selectedPageSize;
            currentPage = 1;
            loadList();
          });
        }
        view.querySelector("#uui-prev")?.addEventListener("click", () => { if (currentPage > 1) { currentPage--; loadList(); } });
        view.querySelector("#uui-next")?.addEventListener("click", () => { currentPage++; loadList(); });
        view.querySelector("#uui-list-clear")?.addEventListener("click", async () => {
          try {
            const preview = await ui.API("/user/lists/bulk-remove", { method: "POST", body: { listType: currentTab, action: "preview" } });
            if (!preview.total) { alert("Bu liste zaten boş."); return; }
            if (!confirm(`${preview.total} film listeden kaldırılacak. ${preview.ratedCount} puanlı kayıt puanlarımda korunacak. Liste sıfırlansın mı?`)) return;
            const result = await ui.API("/user/lists/bulk-remove", { method: "POST", body: { listType: currentTab, action: "confirm", expectedCount: preview.total, snapshotHash: preview.snapshotHash } });
            alert(`Liste sıfırlandı. ${result.deletedCount} kayıt kaldırıldı; ${result.ratingsPreserved} puan korundu.`);
            currentPage = 1; await loadList();
          } catch (error) { alert(error.message || "Liste sıfırlanamadı."); }
        });
        view.querySelector("#uui-sort-year")?.addEventListener("click", () => { currentSort = "year"; currentPage = 1; loadList(); });
        view.querySelector("#uui-sort-imdb")?.addEventListener("click", () => { currentSort = "imdb"; currentPage = 1; loadList(); });
        view.querySelector("#uui-sort-user")?.addEventListener("click", () => { currentSort = "user"; currentPage = 1; loadList(); });
        const csvInput = view.querySelector(`#uui-csv-${currentTab}`);
        csvInput?.addEventListener("change", async (e) => {
          const file = e.target.files?.[0]; if (!file) return;
          const progress = view.querySelector("#uui-csv-progress");
          let parsed, session, stopRequested = false, cancelRequested = false, running = false;
          const esc = ui.esc;
          const draw = (state, extra = "") => {
            const done = Number(state?.next_row || 0), total = Number(state?.total_rows || parsed?.rows.length || 0);
            const pct = total ? Math.min(100, Math.floor(done * 100 / total)) : 0;
            progress.innerHTML = `<div style="background:#111827;border:1px solid #374151;border-radius:8px;padding:10px;color:#e5e7eb;font-size:.78rem;"><div style="display:flex;justify-content:space-between;gap:8px;"><strong>${esc(file.name)}</strong><span>${pct}%</span></div><div style="height:8px;background:#374151;border-radius:8px;overflow:hidden;margin:8px 0;"><div style="height:100%;width:${pct}%;background:#34d399;"></div></div><div>İşlenen: ${done.toLocaleString("tr-TR")} / ${total.toLocaleString("tr-TR")} · Kaydedilen: ${Number(state?.added_rows || 0).toLocaleString("tr-TR")} · Çakışma: ${Number(state?.conflict_rows || 0).toLocaleString("tr-TR")} · Atlanan/hatalı: ${Number(state?.skipped_rows || 0).toLocaleString("tr-TR")} · Puanlı: ${Number(state?.rated_rows || 0).toLocaleString("tr-TR")}</div><div style="color:#9ca3af;margin-top:4px;">Durum: ${esc(state?.status || "hazırlanıyor")} ${extra}</div><div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:8px;"><button type="button" id="uui-csv-stop" style="${ui.btnSecondary}" ${state?.status !== "running" ? "disabled" : ""}>Durdur ve kaydet</button><button type="button" id="uui-csv-cancel" style="${ui.btnSecondary}color:#f87171;border-color:#f87171;" ${["completed", "cancelled"].includes(state?.status) ? "disabled" : ""}>İptal et</button><button type="button" id="uui-csv-resume" style="${ui.btnSecondary}" ${running || ["completed", "cancelled"].includes(state?.status) ? "disabled" : ""}>Hemen devam et</button><button type="button" id="uui-csv-refresh" style="${ui.btnSecondary}" ${state?.status === "completed" ? "" : "disabled"}>Listeyi yenile</button></div></div>`;
            progress.querySelector("#uui-csv-stop").onclick = async () => {
              stopRequested = true;
              if (!running && session?.status === "running") {
                try { await ui.API("/user/csv-import/stop", { method: "POST", body: { sessionId: session.id } }); session = (await ui.API(`/user/csv-import/status?id=${encodeURIComponent(session.id)}`)).session; draw(session, "Kaydedildi; aynı dosyayla daha sonra devam edebilirsiniz."); }
                catch (err) { draw(session, `Durdurma hatası: ${esc(err.message)}`); }
              }
            };
            progress.querySelector("#uui-csv-cancel").onclick = async () => {
              if (!confirm("Aktarımı iptal etmek istiyor musunuz? Kaydedilmiş satırlar korunur; bu aktarım kaldığı yerden devam ettirilemez.")) return;
              cancelRequested = true;
              if (!running && session && !["completed", "cancelled"].includes(session.status)) {
                try { await ui.API("/user/csv-import/cancel", { method: "POST", body: { sessionId: session.id } }); session = (await ui.API(`/user/csv-import/status?id=${encodeURIComponent(session.id)}`)).session; draw(session, "İptal edildi; kaydedilmiş kayıtlar korundu."); }
                catch (err) { draw(session, `İptal hatası: ${esc(err.message)}`); }
              }
            };
            progress.querySelector("#uui-csv-resume").onclick = () => run();
            progress.querySelector("#uui-csv-refresh").onclick = () => { if (session?.status === "completed") loadList(); };
          };
          const mapRows = records => records.map(r => ({
            imdbId: csvValue(r, ["Const"]), titleOriginal: csvValue(r, ["Original Title"]),
            titleTr: csvValue(r, ["Title"]), url: csvValue(r, ["URL"]),
            imdbRating: csvValue(r, ["Imdb Rating", "IMDb Rating"]), imdbVotes: csvValue(r, ["Num Votes"]),
            runtime: csvValue(r, ["Runtime", "Runtime (mins)", "Duration", "Duration (mins)"]),
            year: csvValue(r, ["Year"]), genres: csvValue(r, ["Genres"]), directors: csvValue(r, ["Directors"]),
            userRating: csvValue(r, ["Your Rating"]), tmdbId: csvValue(r, ["TMDB ID", "Tmdb Id", "tmdb_id"])
          }));
          const run = async () => {
            if (running || !parsed || !session || session.status === "completed" || session.status === "cancelled") return;
            running = true; stopRequested = false; cancelRequested = false;
            try {
              if (session.status !== "running") {
                const resumed = await ui.API("/user/csv-import/start", { method: "POST", body: { listType: currentTab, fileHash: parsed.hash, fileName: file.name, fileSize: file.size, totalRows: parsed.rows.length } });
                session = resumed.session;
                if (session.status === "completed") { draw(session, "Aktarım zaten tamamlanmış."); return; }
              }
              while (Number(session.next_row) < Number(session.total_rows)) {
                if (stopRequested || cancelRequested) break;
                const start = Number(session.next_row), chunk = parsed.rows.slice(start, start + 100);
                if (!chunk.length) throw new Error("Devam edilecek satır bulunamadı; dosya satır sayısı uyuşmuyor.");
                await ui.API("/user/csv-import/chunk", { method: "POST", body: { sessionId: session.id, chunkIndex: Math.floor(start / 100), startRow: start, rows: chunk } });
                const sr = await ui.API(`/user/csv-import/status?id=${encodeURIComponent(session.id)}`);
                session = sr.session; draw(session);
              }
              if (cancelRequested) {
                await ui.API("/user/csv-import/cancel", { method: "POST", body: { sessionId: session.id } });
                const sr = await ui.API(`/user/csv-import/status?id=${encodeURIComponent(session.id)}`); session = sr.session;
              } else if (stopRequested && session.status === "running") {
                await ui.API("/user/csv-import/stop", { method: "POST", body: { sessionId: session.id } });
                const sr = await ui.API(`/user/csv-import/status?id=${encodeURIComponent(session.id)}`); session = sr.session;
              }
              draw(session, session.status === "completed" ? "Aktarım tamamlandı." : session.status === "stopped" ? "Kaydedildi; aynı dosyayla daha sonra devam edebilirsiniz." : "");
            } catch (err) { draw(session, `Hata: ${esc(err.message)} — aynı dosyayla tekrar deneyebilirsiniz.`); }
            finally { running = false; const resume = progress.querySelector("#uui-csv-resume"); if (resume) resume.disabled = ["completed", "cancelled"].includes(session?.status); }
          };
          try {
            if (file.size > 5 * 1024 * 1024) throw new Error("CSV dosyası en fazla 5 MB olabilir.");
            progress.textContent = "CSV okunuyor ve dosya kimliği hesaplanıyor...";
            parsed = await readCSVFile(file);
            parsed.rows = mapRows(parsed.rows);
            if (parsed.rows.length > 5000) throw new Error("CSV en fazla 5.000 film içerebilir.");
            if (!parsed.rows.length || !parsed.rows.some(r => String(r.imdbId || "").trim())) throw new Error("CSV içinde Const sütununda geçerli IMDb ID bulunamadı.");
            const start = await ui.API("/user/csv-import/start", { method: "POST", body: { listType: currentTab, fileHash: parsed.hash, fileName: file.name, fileSize: file.size, totalRows: parsed.rows.length } });
            session = start.session;
            draw(session, session.next_row ? "Önceki aktarım bulundu; kaldığı yerden sürdürülüyor." : "Aktarım başlatıldı.");
            if (session.status !== "completed") await run();
            else draw(session, "Bu dosya daha önce tamamen aktarılmış.");
          } catch (err) { progress.innerHTML = `<div style="color:#f87171;font-size:.8rem;">CSV hatası: ${esc(err.message)}</div>`; }
        });
      } catch (e) { if (reqId === loadRequestId) view.innerHTML = `<p style="color:#f87171;font-size:0.85rem;">${ui.esc(e.message)}</p>`; }
    };
    page.querySelectorAll(".uui-tab").forEach(b => b.addEventListener("click", () => { currentTab = b.dataset.tab; currentPage = 1; page.querySelectorAll(".uui-tab").forEach(x => { x.style.border = "2px solid #374151"; x.style.background = "transparent"; x.style.color = "#9ca3af"; }); b.style.border = "2px solid #60a5fa"; b.style.background = "rgba(96,165,250,0.15)"; b.style.color = "#60a5fa"; renderListSettings(); loadList(); }));
    renderListSettings();
    loadList();
  }
  async function showChangePassword() { const ui = window.UserUI; const root = ui.modal("Şifre Değiştir", `<div id="cpass-err" style="color:#f87171;font-size:0.82rem;margin-bottom:8px;display:none;"></div>${ui.inputRow("Mevcut şifre", `<input type="password" id="cp-old" style="${ui.inputStyle}">`)}${ui.inputRow("Yeni şifre (min 6)", `<input type="password" id="cp-new" style="${ui.inputStyle}">`)}<button type="button" id="cp-submit" style="${ui.btnStyle}">Kaydet</button>`); root.style.zIndex = Z.modal; root.querySelector("#cp-submit").addEventListener("click", async () => { const err = root.querySelector("#cpass-err"); err.style.display = "none"; try { await ui.API("/auth/change-password", { method: "POST", body: { oldPassword: root.querySelector("#cp-old").value, newPassword: root.querySelector("#cp-new").value } }); root.remove(); alert("Şifre güncellendi."); } catch (e) { err.textContent = e.message; err.style.display = "block"; } }); }
  async function showRenameUser() { const ui = window.UserUI; const root = ui.modal("Kullanıcı Adı Değiştir", `<div id="ren-err" style="color:#f87171;font-size:0.82rem;margin-bottom:8px;display:none;"></div>${ui.inputRow("Yeni kullanıcı adı", `<input type="text" id="ren-name" style="${ui.inputStyle}">`)}<button type="button" id="ren-submit" style="${ui.btnStyle}">Kaydet</button>`); root.style.zIndex = Z.modal; root.querySelector("#ren-submit").addEventListener("click", async () => { const err = root.querySelector("#ren-err"); err.style.display = "none"; try { const r = await ui.API("/auth/rename", { method: "POST", body: { username: root.querySelector("#ren-name").value.trim() } }); await ui.refreshMe(); ui.updateHeader(); root.remove(); alert("Kullanıcı adı güncellendi: " + r.username); } catch (e) { err.textContent = e.message; err.style.display = "block"; } }); }

  // === PAYLAŞILAN YARDIMCILAR (user-ui3.js ve user-ui4.js kullanacak) ===
  window.UserUI = window.UserUI || {};
  window.UserUI._internal = {
    API_BASE,
    ARTICLE_MOVIE,
    Z,
    MARK_COLORS,
    ensureUI2Ready,
    formatVotes,
    canAdmin,
    canRefreshCards,
    getMembership,
    applyMarkStyle,
    refreshSearchCardInPlace,
    readCSVFile,
    parseCSVRecords,
    csvValue
  };

  window.UserUI.renderProfileShortcut = async () => {};
  window.UserUI.showProfilePage = showProfilePage;
  window.UserUI.closeProfilePage = () => { const p = document.getElementById("uui-profile-page"); if (p) p.remove(); };
})();
