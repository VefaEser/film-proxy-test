// user-ui3.js — Admin Panel + Kart Yönetimi
// showAdminPanel, openAdminCardModal, openEditCardModal, openManualAddModal, openUserListsModal
// user-ui2.js'teki window.UserUI._internal üzerinden yardımcılara erişir.
// Faz 6: decorateIfAvailable dead code kaldırıldı.
(function () {
  "use strict";
  const ui = window.UserUI || {};
  const I = ui._internal;
  if (!I) { console.error("[user-ui3] user-ui2.js yüklenmemiş — UserUI._internal eksik"); return; }
  const { API_BASE, ARTICLE_MOVIE, Z, ensureUI2Ready, formatVotes, adminAuthHeader, refreshSearchCardInPlace, canRefreshCards, canAdmin } = I;

  async function openAdminCardModal(tmdbId, fallbackTitle) {
    await ensureUI2Ready();
    const root = document.createElement("div");
    root.id = "uui-card-modal";
    root.style.cssText = `position:fixed;inset:0;background:rgba(0,0,0,0.9);z-index:${Z.cardModal};display:flex;align-items:flex-start;justify-content:center;padding:16px;overflow-y:auto;`;
    root.innerHTML = `<div style="background:#1f2937;border:1px solid #374151;border-radius:12px;max-width:900px;width:100%;padding:16px;margin:16px 0;"><div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;position:sticky;top:0;background:#1f2937;padding:6px 0;z-index:2;"><strong style="color:#f3f4f6;">Film Kartı (TMDB #${ui.esc(tmdbId)})</strong><button type="button" id="uui-card-close" style="background:transparent;border:none;color:#9ca3af;font-size:1.4rem;cursor:pointer;">✕</button></div><div id="uui-card-body" style="min-height:0;"><p style="color:#9ca3af;">Yükleniyor...</p></div></div>`;
    document.body.appendChild(root);
    root.querySelector("#uui-card-close").addEventListener("click", () => root.remove());
    root.addEventListener("click", (e) => { if (e.target === root) root.remove(); });
    try {
      const det = await fetch(`${API_BASE}/movie/details`, { method: "POST", credentials: "include", headers: { "Content-Type": "application/json", ...adminAuthHeader() }, body: JSON.stringify({ movie: { id: Number(tmdbId), title: fallbackTitle || undefined, original_title: fallbackTitle || undefined }, forceAll: false }) });
      if (!det.ok) throw new Error(`HTTP ${det.status}`);
      const data = await det.json();
      const movie = data.movie;
      if (!movie) throw new Error("Film verisi yok");
      const bodyEl = root.querySelector("#uui-card-body");
      bodyEl.innerHTML = renderFilmCard(movie);
      const cardEl = bodyEl.querySelector(".film-card");
      if (cardEl) { ARTICLE_MOVIE.set(cardEl, movie); bindFilmCardEvents(bodyEl); }
    } catch (e) { root.querySelector("#uui-card-body").innerHTML = `<p style="color:#f87171;">${ui.esc(e.message)}</p>`; }
  }

  async function openEditCardModal(tmdbId, onDone) {
    await ensureUI2Ready();
    const root = ui.modal(`Kart Düzenle — TMDB #${tmdbId}`, `<p style="color:#9ca3af;">Yükleniyor...</p>`);
    root.style.zIndex = Z.modal;
    const contentEl = root.querySelector("div[style*='overflow-y']") || root.querySelector("div[style*='overflow']");
    try {
      const res = await fetch(`${API_BASE}/admin/movie-profiles/${encodeURIComponent(tmdbId)}`, { headers: { ...adminAuthHeader() }, credentials: "include" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      const m = data.movie || {};
      const fields = [["title","Başlık (TR)"],["original_title","Özgün Başlık"],["release_date","Çıkış Tarihi (YYYY-AA-GG)"],["runtime","Süre (dk)"],["imdbRating","IMDb Puanı"],["imdbVotes","IMDb Oy Sayısı"],["imdbID","IMDb ID (tt...)"],["rated","Yaş Sınırı"],["awards","Ödüller"],["metascore","Metascore"],["boxOffice","Hasılat"],["overview","Özet"]];
      const bodyHtml = `<div id="edit-err" style="color:#f87171;font-size:0.82rem;margin-bottom:8px;display:none;"></div>` + fields.map(([key,label]) => ui.inputRow(label, `<input type="text" data-edit="${key}" value="${ui.esc(m[key] ?? "")}" style="${ui.inputStyle}">`)).join("") + `<button type="button" id="edit-submit" style="${ui.btnStyle}margin-top:8px;">Kaydet</button>`;
      if (contentEl) contentEl.innerHTML = bodyHtml;
      contentEl.querySelector("#edit-submit").addEventListener("click", async () => {
        const payload = {};
        contentEl.querySelectorAll("[data-edit]").forEach(inp => { const k = inp.dataset.edit; let v = inp.value.trim(); if (v === "") v = null; if (["runtime","imdbRating","metascore"].includes(k) && v != null) v = Number(v); payload[k] = v; });
        try { await ui.API(`/admin/movie-profiles/${encodeURIComponent(tmdbId)}`, { method: "PUT", body: payload }); root.remove(); alert("Kart güncellendi."); onDone?.(); }
        catch (e) { const err = contentEl.querySelector("#edit-err"); err.textContent = e.message; err.style.display = "block"; }
      });
    } catch (e) { if (contentEl) contentEl.innerHTML = `<p style="color:#f87171;">${ui.esc(e.message)}</p>`; }
  }

  async function openManualAddModal(onDone) {
    await ensureUI2Ready();
    const root = ui.modal("Manuel Kart Ekle", `<div id="add-err" style="color:#f87171;font-size:0.82rem;margin-bottom:8px;display:none;"></div>${ui.inputRow("IMDb ID (tt... veya sadece rakam)", `<input type="text" id="add-imdb" style="${ui.inputStyle}" placeholder="tt1375666">`)}${ui.inputRow("veya TMDB ID", `<input type="number" id="add-tmdb" style="${ui.inputStyle}" placeholder="27205">`)}<p style="color:#9ca3af;font-size:0.78rem;">En az birini girin. Sistem TMDB'den tüm bilgileri çekip kart oluşturur.</p><button type="button" id="add-submit" style="${ui.btnStyle}margin-top:8px;">Kart Oluştur</button>`);
    root.style.zIndex = Z.modal;
    root.querySelector("#add-submit").addEventListener("click", async () => {
      const imdb = root.querySelector("#add-imdb").value.trim();
      const tmdb = root.querySelector("#add-tmdb").value.trim();
      if (!imdb && !tmdb) { const e = root.querySelector("#add-err"); e.textContent = "IMDb veya TMDB ID gerekli."; e.style.display = "block"; return; }
      const btn = root.querySelector("#add-submit"); btn.disabled = true; btn.textContent = "İşleniyor...";
      try { await ui.API("/admin/movie-profiles", { method: "POST", body: { imdbId: imdb, tmdbId: tmdb ? parseInt(tmdb) : null } }); root.remove(); alert("Kart oluşturuldu."); onDone?.(); }
      catch (e) { const err = root.querySelector("#add-err"); err.textContent = e.message; err.style.display = "block"; btn.disabled = false; btn.textContent = "Kart Oluştur"; }
    });
  }

  async function openUserListsModal(userId, username) {
    await ensureUI2Ready();
    const root = document.createElement("div");
    root.id = "uui-user-lists-modal";
    root.style.cssText = `position:fixed;inset:0;background:rgba(0,0,0,0.9);z-index:${Z.cardModal};display:flex;align-items:flex-start;justify-content:center;padding:16px;overflow-y:auto;`;
    root.innerHTML = `<div style="background:#1f2937;border:1px solid #374151;border-radius:12px;max-width:900px;width:100%;padding:16px;margin:16px 0;"><div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;position:sticky;top:0;background:#1f2937;padding:6px 0;z-index:2;"><strong style="color:#f3f4f6;">"${ui.esc(username)}" — Listeler ve Puanlar</strong><button type="button" id="uui-user-lists-close" style="background:transparent;border:none;color:#9ca3af;font-size:1.4rem;cursor:pointer;">✕</button></div><div id="uui-user-lists-body"><p style="color:#9ca3af;">Yükleniyor...</p></div></div>`;
    document.body.appendChild(root);
    root.querySelector("#uui-user-lists-close").addEventListener("click", () => root.remove());
    root.addEventListener("click", (e) => { if (e.target === root) root.remove(); });

    let currentPage = 1;
    let pageSize = 100;
    let cachedRatings = [];
    let userInfo = null;
    const body = root.querySelector("#uui-user-lists-body");
    const listLabel = { watched: "İzlediklerim", want: "İzleyeceklerim", wont: "İzlemeyeceklerim" };

    const renderPage = async () => {
      body.innerHTML = `<p style="color:#9ca3af;">Yükleniyor...</p>`;
      try {
        const listsUrl = `${API_BASE}/admin/user-lists/${userId}?page=${currentPage}&pageSize=${pageSize}`;
        const [listsRes, ratingsRes] = await Promise.all([
          fetch(listsUrl, { credentials: "include", headers: { ...adminAuthHeader() } }),
          currentPage === 1 ? fetch(`${API_BASE}/admin/user-ratings/${userId}`, { credentials: "include", headers: { ...adminAuthHeader() } }) : Promise.resolve(null)
        ]);
        if (!listsRes.ok) throw new Error(`HTTP ${listsRes.status}`);
        const listsData = await listsRes.json();
        if (currentPage === 1 && ratingsRes) {
          const ratingsData = ratingsRes.ok ? await ratingsRes.json() : { ratings: [] };
          cachedRatings = ratingsData.ratings || [];
        }
        userInfo = listsData.user || userInfo;
        const lists = listsData.lists || {};
        const pagination = listsData.pagination || {};
        const totalPages = Math.max(1, ...Object.values(pagination).map(x => Number(x.totalPages || 1)));
        const listSections = ["watched", "want", "wont"].map(lt => {
          const arr = lists[lt] || [];
          const total = Number(pagination[lt]?.total || 0);
          const rows = arr.map(it => `<div style="padding:6px 10px;border-bottom:1px solid #374151;display:flex;justify-content:space-between;align-items:center;gap:8px;font-size:0.8rem;"><input type="checkbox" data-admin-list-type="${lt}" data-admin-list-id="${ui.esc(it.movie_id)}" style="width:16px;height:16px;"><span style="color:#f3f4f6;min-width:0;flex:1;">${ui.esc(it.title_original || it.title_tr || it.movie_id)}${it.year ? ` (${it.year})` : ""}</span><span style="color:#9ca3af;font-weight:400;">${it.user_rating != null ? `Üye puanı: ${it.user_rating}` : "—"}</span></div>`).join("");
          return `<div style="margin-bottom:14px;"><div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:6px;"><div style="color:#9ca3af;font-size:0.8rem;font-weight:600;">${listLabel[lt]} (${total}) · Sayfa ${currentPage}/${Math.max(1, Number(pagination[lt]?.totalPages || 1))}</div><div style="display:flex;gap:5px;"><button type="button" data-admin-list-remove="${lt}" style="${ui.btnSecondary}">Seçilenleri kaldır</button><button type="button" data-admin-list-clear="${lt}" style="padding:5px 8px;border:1px solid #f87171;background:transparent;color:#f87171;border-radius:4px;">Tümünü temizle</button></div></div><div style="background:#111827;border-radius:6px;overflow:hidden;">${rows || '<div style="padding:8px;color:#9ca3af;font-size:0.8rem;">Bu sayfada kayıt yok</div>'}</div></div>`;
        }).join("");
        const ratingsSection = `<div style="margin-top:14px;"><div style="color:#9ca3af;font-size:0.8rem;font-weight:600;margin-bottom:6px;">Puan kayıtları (${cachedRatings.length})</div><div style="background:#111827;border-radius:6px;overflow:hidden;max-height:300px;overflow-y:auto;">${cachedRatings.map(r => `<div style="padding:6px 10px;border-bottom:1px solid #374151;display:flex;justify-content:space-between;gap:8px;font-size:0.8rem;"><span style="color:#f3f4f6;flex:1;min-width:0;">${ui.esc(r.title_original || r.title_tr || r.movie_id)}${r.year ? ` (${r.year})` : ""}</span><span style="color:#9ca3af;font-weight:400;">Üye puanı: ${r.user_rating}</span></div>`).join("") || '<div style="padding:8px;color:#9ca3af;font-size:0.8rem;">Hiç puan yok</div>'}</div></div>`;
        body.innerHTML = `<div style="color:#9ca3af;font-size:0.75rem;margin-bottom:12px;">Kullanıcı: ${ui.esc(userInfo?.username || username)} · Kayıt #${userInfo?.register_number ?? ""} · Liste görünürlüğü: ${userInfo?.is_public ? "açık" : "gizli"} · Puan görünürlüğü: ${userInfo?.rating_visibility === "public" ? "açık" : "gizli"}</div><div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:12px;"><label style="color:#9ca3af;font-size:.78rem;">Sayfa boyutu <select id="uui-user-list-size" style="${ui.inputStyle}">${[10,20,30,40,50,60,70,80,90,100].map(n => `<option value="${n}" ${n===pageSize?"selected":""}>${n}</option>`).join("")}</select></label><div style="display:flex;gap:6px;align-items:center;"><button type="button" id="uui-user-list-prev" ${currentPage<=1?"disabled":""} style="${ui.btnSecondary}">← Önceki</button><span style="color:#9ca3af;font-size:.8rem;">${currentPage}/${totalPages}</span><button type="button" id="uui-user-list-next" ${currentPage>=totalPages?"disabled":""} style="${ui.btnSecondary}">Sonraki →</button></div></div>${listSections}${ratingsSection}`;
        body.querySelector("#uui-user-list-size")?.addEventListener("change", e => { pageSize = Number(e.target.value); currentPage = 1; renderPage(); });
        body.querySelector("#uui-user-list-prev")?.addEventListener("click", () => { currentPage = Math.max(1, currentPage - 1); renderPage(); });
        body.querySelector("#uui-user-list-next")?.addEventListener("click", () => { currentPage = Math.min(totalPages, currentPage + 1); renderPage(); });
        const submitListTask = async (listType, selectedOnly) => {
          const movieIds = selectedOnly
            ? [...body.querySelectorAll(`[data-admin-list-type="${listType}"]:checked`)].map(input => input.dataset.adminListId)
            : null;
          if (selectedOnly && !movieIds.length) { alert("Önce kaldırılacak filmleri seçin."); return; }
          try {
            const previewBody = { taskType: "delete_list", userId, listType, action: "preview" };
            if (selectedOnly) previewBody.movieIds = movieIds;
            const preview = await ui.API("/admin/bulk/task", { method: "POST", body: previewBody });
            if (!preview.total) { alert("Bu işlem için kayıt bulunamadı."); return; }
            if (!confirm(`${preview.total} kayıt kaldırılacak. ${preview.ratedCount} puanlı kayıt rating_only listesinde korunacak. Devam edilsin mi?`)) return;
            const confirmBody = { ...previewBody, action: "confirm", expectedCount: preview.total, snapshotHash: preview.snapshotHash };
            const created = await ui.API("/admin/bulk/task", { method: "POST", body: confirmBody });
            await ui.API("/admin/bulk/run", { method: "POST", body: { taskId: created.taskId } });
            alert(selectedOnly ? `${created.total} kayıt kaldırma kuyruğuna alındı.` : `${preview.total} kayıtlık liste sıfırlama işlemi tek toplu görev olarak kuyruğa alındı.`);
            await renderPage();
          } catch (error) {
            alert(error.message || "Liste işlemi başlatılamadı.");
          }
        };
        body.querySelectorAll("[data-admin-list-remove]").forEach(button => button.addEventListener("click", () => submitListTask(button.dataset.adminListRemove, true)));
        body.querySelectorAll("[data-admin-list-clear]").forEach(button => button.addEventListener("click", () => submitListTask(button.dataset.adminListClear, false)));
      } catch (error) {
        body.innerHTML = `<p style="color:#f87171;">${ui.esc(error.message || error)}</p>`;
      }
    };
    await renderPage();
  }

  async function showAdminPanel() {
    await ensureUI2Ready();
    const me = ui.getCurrentUser();
    if (!me || !me.isAdmin) { alert("Bu panel yalnızca admin içindir."); return; }
    const root = document.createElement("div"); root.id = "uui-admin-panel";
    root.style.cssText = `position:fixed;inset:0;background:rgba(0,0,0,0.9);z-index:${Z.adminPanel};display:flex;align-items:flex-start;justify-content:center;padding:16px;overflow-y:auto;`;
    root.innerHTML = `<div style="background:#1f2937;border:1px solid #374151;border-radius:12px;max-width:1100px;width:100%;padding:16px;margin:24px 0;"><div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;"><h2 style="margin:0;color:#f3f4f6;font-size:1.2rem;">Yönetim Paneli</h2><button type="button" id="uui-admin-close" style="background:transparent;border:none;color:#9ca3af;font-size:1.4rem;cursor:pointer;">✕</button></div><div style="display:flex;gap:6px;margin-bottom:14px;flex-wrap:wrap;"><button type="button" data-atab="users" class="uui-atab" style="flex:1;min-width:80px;padding:6px 8px;font-size:0.72rem;font-weight:600;border:1px solid #60a5fa;background:rgba(96,165,250,0.15);color:#60a5fa;border-radius:4px;cursor:pointer;">Kullanıcılar</button><button type="button" data-atab="user-lists" class="uui-atab" style="flex:1;min-width:80px;padding:6px 8px;font-size:0.72rem;font-weight:600;border:1px solid #34d399;background:rgba(52,211,153,0.1);color:#34d399;border-radius:4px;cursor:pointer;">Kullanıcı Listeleri</button><button type="button" data-atab="comments" class="uui-atab" style="flex:1;min-width:80px;padding:6px 8px;font-size:0.72rem;font-weight:600;border:1px solid #374151;background:transparent;color:#9ca3af;border-radius:4px;cursor:pointer;">Yorumlar</button><button type="button" data-atab="suggestions" class="uui-atab" style="flex:1;min-width:80px;padding:6px 8px;font-size:0.72rem;font-weight:600;border:1px solid #374151;background:transparent;color:#9ca3af;border-radius:4px;cursor:pointer;">Öneriler</button><button type="button" data-atab="d1-cards" class="uui-atab" style="flex:1;min-width:80px;padding:6px 8px;font-size:0.72rem;font-weight:600;border:1px solid #fbbf24;background:rgba(251,191,36,0.1);color:#fbbf24;border-radius:4px;cursor:pointer;">Veritabanı</button><button type="button" data-atab="csv-cards" class="uui-atab" style="flex:1;min-width:80px;padding:6px 8px;font-size:0.72rem;font-weight:600;border:1px solid #c084fc;background:rgba(192,132,252,0.1);color:#c084fc;border-radius:4px;cursor:pointer;">CSV Filmleri</button><button type="button" data-atab="bulk-tasks" class="uui-atab" style="flex:1;min-width:80px;padding:6px 8px;font-size:0.72rem;font-weight:600;border:1px solid #22d3ee;background:rgba(34,211,238,0.1);color:#22d3ee;border-radius:4px;cursor:pointer;">Toplu Görevler</button><button type="button" data-atab="external-lists" class="uui-atab" style="flex:1;min-width:80px;padding:6px 8px;font-size:0.72rem;font-weight:600;border:1px solid #a78bfa;background:rgba(167,139,250,0.1);color:#a78bfa;border-radius:4px;cursor:pointer;">Harici Listeler</button><button type="button" data-atab="hf-import" class="uui-atab" style="flex:1;min-width:80px;padding:6px 8px;font-size:0.72rem;font-weight:600;border:1px solid #22d3ee;background:rgba(34,211,238,0.1);color:#22d3ee;border-radius:4px;cursor:pointer;">Harici Liste Yükleme</button></div><div id="uui-admin-view"></div></div>`;
    document.body.appendChild(root);
    root.querySelector("#uui-admin-close").addEventListener("click", () => root.remove());
    root.addEventListener("click", (e) => { if (e.target === root) root.remove(); });
    const view = root.querySelector("#uui-admin-view"); let activeTab = "users"; let page = 1; let adminPageSize = 10;
    const loadTab = async () => {
      view.innerHTML = `<p style="color:#9ca3af;">Yükleniyor...</p>`;
      if (activeTab === "users") {
        try {
          const r = await ui.API(`/admin/users?page=${page}&pageSize=${adminPageSize}`);
          const { users, total } = r;
          view.innerHTML = `<div style="color:#9ca3af;font-size:0.85rem;margin-bottom:10px;">Toplam ${total} kullanıcı <label>Sayfa boyutu <select id="uui-admin-page-size" style="margin-left:4px;">${[10,20,30,40,50,60,70,80,90,100].map(n => `<option value="${n}" ${n===adminPageSize?"selected":""}>${n}</option>`).join("")}</select></label></div>${users.map(u => { const isSelf = u.id === me.userId; const isMainAdmin = u.register_number === 12345; const locked = isSelf || isMainAdmin; return `<div style="background:#111827;border:1px solid #374151;border-radius:8px;padding:10px;margin-bottom:8px;"><div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:8px;"><div><strong style="color:#f3f4f6;">${ui.esc(u.username)}</strong> <span style="color:#60a5fa;">#${u.register_number}</span>${u.is_admin ? `<span style="color:#fbbf24;font-size:0.75rem;margin-left:6px;">ADMIN</span>` : ""}${isMainAdmin ? `<span style="color:#f87171;font-size:0.75rem;margin-left:6px;">ANA ADMIN</span>` : ""}${u.is_approved ? `<span style="color:#34d399;font-size:0.75rem;margin-left:6px;">ONAYLI</span>` : ""}${u.is_suspended ? `<span style="color:#f87171;font-size:0.75rem;margin-left:6px;">ASKIYA ALINMIŞ</span>` : ""}</div><div style="display:flex;gap:4px;flex-wrap:wrap;">${locked ? `<span style="color:#9ca3af;font-size:0.72rem;">${isSelf ? "Kendi hesabınız" : "Ana admin"} — işlem yapılamaz</span>` : `<button type="button" data-act="approve" data-id="${u.id}" data-val="${u.is_approved ? 0 : 1}" style="${ui.btnSecondary}font-size:0.72rem;">${u.is_approved ? "Onayı Kaldır" : "Onayla"}</button><button type="button" data-act="suspend" data-id="${u.id}" data-val="${u.is_suspended ? 0 : 1}" style="${ui.btnSecondary}font-size:0.72rem;">${u.is_suspended ? "Askıdan Al" : "Askıya Al"}</button><button type="button" data-act="admin" data-id="${u.id}" data-val="${u.is_admin ? 0 : 1}" style="${ui.btnSecondary}font-size:0.72rem;">${u.is_admin ? "Admin Kaldır" : "Admin Yap"}</button><button type="button" data-act="delete" data-id="${u.id}" style="${ui.btnSecondary}color:#f87171;font-size:0.72rem;">Sil</button>`}</div></div></div>`; }).join("")}`;
          view.querySelector("#uui-admin-page-size")?.addEventListener("change", e => { adminPageSize = Number(e.target.value); page = 1; loadTab(); });
          view.querySelectorAll("[data-act]").forEach(b => b.addEventListener("click", async () => { const id = parseInt(b.dataset.id); const act = b.dataset.act; try { if (act === "approve") await ui.API(`/admin/users/${id}`, { method: "PUT", body: { isApproved: b.dataset.val === "1" } }); else if (act === "suspend") await ui.API(`/admin/users/${id}`, { method: "PUT", body: { isSuspended: b.dataset.val === "1" } }); else if (act === "admin") await ui.API(`/admin/users/${id}`, { method: "PUT", body: { isAdmin: b.dataset.val === "1" } }); else if (act === "delete") { if (confirm("Kullanıcıyı silmek istediğinize emin misiniz?")) await ui.API(`/admin/users/${id}`, { method: "PUT", body: { deleted: true } }); } loadTab(); } catch (e) { alert(e.message); } }));
        } catch (e) { view.innerHTML = `<p style="color:#f87171;">${ui.esc(e.message)}</p>`; }
      } else if (activeTab === "user-lists") {
        try {
          const userListPage = Math.max(1, page);
          const r = await ui.API(`/admin/users?page=${userListPage}&pageSize=${adminPageSize}`);
          const { users, total, pageSize } = r;
          const totalPages = Math.max(1, Math.ceil(Number(total || 0) / Number(pageSize || 10)));
          view.innerHTML = `<div style="color:#9ca3af;font-size:0.85rem;margin-bottom:10px;">Listelerini ve puanlarını görmek istediğiniz kullanıcıyı seçin. Toplam ${total} kullanıcı (Sayfa ${userListPage}/${totalPages}) <label>Sayfa boyutu <select id="uui-admin-page-size" style="margin-left:4px;">${[10,20,30,40,50,60,70,80,90,100].map(n => `<option value="${n}" ${n===adminPageSize?"selected":""}>${n}</option>`).join("")}</select></label></div><div style="display:flex;flex-direction:column;gap:6px;">${users.map(u => `<button type="button" data-user-id="${u.id}" data-user-name="${ui.esc(u.username)}" style="text-align:left;padding:8px 12px;background:#111827;border:1px solid #374151;border-radius:6px;color:#f3f4f6;font-size:0.85rem;cursor:pointer;">${ui.esc(u.username)} <span style="color:#60a5fa;">#${u.register_number}</span>${u.is_admin ? ' <span style="color:#fbbf24;font-size:0.7rem;">ADMIN</span>' : ''}</button>`).join("")}</div><div style="display:flex;justify-content:space-between;margin-top:10px;"><button type="button" id="uui-users-prev" ${userListPage<=1?"disabled":""} style="${ui.btnSecondary}">← Önceki</button><span style="color:#9ca3af;font-size:.8rem;">${userListPage}/${totalPages}</span><button type="button" id="uui-users-next" ${userListPage>=totalPages?"disabled":""} style="${ui.btnSecondary}">Sonraki →</button></div>`;
          view.querySelector("#uui-admin-page-size")?.addEventListener("change", e => { adminPageSize = Number(e.target.value); page = 1; loadTab(); });
          view.querySelector("#uui-users-prev")?.addEventListener("click", () => { page = Math.max(1, page - 1); loadTab(); });
          view.querySelector("#uui-users-next")?.addEventListener("click", () => { page = Math.min(totalPages, page + 1); loadTab(); });
          view.querySelectorAll("[data-user-id]").forEach(b => { b.addEventListener("click", () => openUserListsModal(parseInt(b.dataset.userId, 10), b.dataset.userName)); });
        } catch (e) { view.innerHTML = `<p style="color:#f87171;">${ui.esc(e.message)}</p>`; }
      } else if (activeTab === "comments") {
        try { const r = await ui.API(`/admin/comments?status=pending`); const { comments } = r; view.innerHTML = comments.length ? comments.map(c => `<div style="background:#111827;border:1px solid #374151;border-radius:8px;padding:10px;margin-bottom:8px;"><div style="color:#9ca3af;font-size:0.75rem;margin-bottom:4px;">${ui.esc(c.username)} · ${ui.esc(c.movie_id)}</div><div style="color:#f3f4f6;font-size:0.85rem;margin-bottom:8px;">${ui.esc(c.content)}</div><div style="display:flex;gap:6px;"><button type="button" data-cact="approved" data-cid="${c.id}" style="${ui.btnSecondary}color:#34d399;font-size:0.72rem;">Onayla</button><button type="button" data-cact="rejected" data-cid="${c.id}" style="${ui.btnSecondary}color:#f87171;font-size:0.72rem;">Reddet</button></div></div>`).join("") : `<p style="color:#9ca3af;">Onay bekleyen yorum yok.</p>`; view.querySelectorAll("[data-cact]").forEach(b => b.addEventListener("click", async () => { try { await ui.API(`/admin/comments/${b.dataset.cid}`, { method: "PUT", body: { status: b.dataset.cact } }); loadTab(); } catch (e) { alert(e.message); } })); } catch (e) { view.innerHTML = `<p style="color:#f87171;">${ui.esc(e.message)}</p>`; }
      } else if (activeTab === "suggestions") {
        try { const r = await ui.API(`/admin/suggestions?status=pending`); const { suggestions } = r; view.innerHTML = suggestions.length ? suggestions.map(s => `<div style="background:#111827;border:1px solid #374151;border-radius:8px;padding:10px;margin-bottom:8px;"><div style="color:#9ca3af;font-size:0.75rem;">${ui.esc(s.username)} · ${ui.esc(s.movie_id)} · ${ui.esc(s.field)}</div><div style="color:#f3f4f6;font-size:0.85rem;margin:4px 0;">Önerilen: ${ui.esc(JSON.stringify(s.value))}</div><div style="display:flex;gap:6px;"><button type="button" data-sact="approved" data-sid="${s.id}" style="${ui.btnSecondary}color:#34d399;font-size:0.72rem;">Onayla</button><button type="button" data-sact="rejected" data-sid="${s.id}" style="${ui.btnSecondary}color:#f87171;font-size:0.72rem;">Reddet</button></div></div>`).join("") : `<p style="color:#9ca3af;">Onay bekleyen öneri yok.</p>`; view.querySelectorAll("[data-sact]").forEach(b => b.addEventListener("click", async () => { try { await ui.API(`/admin/suggestions/${b.dataset.sid}`, { method: "PUT", body: { status: b.dataset.sact } }); loadTab(); } catch (e) { alert(e.message); } })); } catch (e) { view.innerHTML = `<p style="color:#f87171;">${ui.esc(e.message)}</p>`; }
      } else if (activeTab === "d1-cards") {
        try {
          const r = await ui.API(`/admin/movie-profiles?page=${page}&pageSize=${adminPageSize}`);
          if (!r || !r.movies) { view.innerHTML = `<p style="color:#fbbf24;">Admin oturumu yenilenmeli — sağ üstteki ✏️ ikonundan token girin.</p>`; return; }
          const { movies, total, pageSize } = r;
          const totalPages = Math.max(1, Math.ceil(total / pageSize));
          view.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;flex-wrap:wrap;gap:8px;"><div style="color:#9ca3af;font-size:0.85rem;">Veritabanında toplam ${total} kart (Sayfa ${page}/${totalPages}) <label>Sayfa boyutu <select id="uui-admin-page-size" style="margin-left:4px;">${[10,20,30,40,50,60,70,80,90,100].map(n => `<option value="${n}" ${n===adminPageSize?"selected":""}>${n}</option>`).join("")}</select></label></div><div style="display:flex;gap:5px;flex-wrap:wrap;align-items:center;"><label style="color:#9ca3af;font-size:.72rem;display:flex;align-items:center;gap:4px;"><input type="checkbox" id="uui-db-select-all"> Tümünü seç</label><button type="button" id="uui-db-refresh-selected" style="padding:4px 8px;font-size:0.72rem;border:1px solid #22d3ee;background:transparent;color:#22d3ee;border-radius:4px;cursor:pointer;">Seçilenleri Yenile</button><button type="button" id="uui-db-delete-selected" style="padding:4px 8px;font-size:0.72rem;border:1px solid #f87171;background:transparent;color:#f87171;border-radius:4px;cursor:pointer;">Seçilenleri Sil</button><button type="button" id="uui-add-manual" style="padding:4px 10px;font-size:0.72rem;border:1px solid #fbbf24;background:transparent;color:#fbbf24;border-radius:4px;cursor:pointer;">+ Manuel Kart Ekle</button></div></div>${movies.map(m => `<div style="background:#111827;border:1px solid #fbbf2433;border-radius:8px;padding:10px;margin-bottom:6px;display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;"><input type="checkbox" data-select-db="${ui.esc(m.movie_id)}" aria-label="Kartı seç" style="width:18px;height:18px;"><div style="min-width:0;flex:1;"><div style="color:#f3f4f6;font-size:0.85rem;font-weight:600;">${ui.esc(m.title || m.movie_id)}${m.year ? ` <span style="color:#60a5fa;">(${m.year})</span>` : ""}</div><div style="color:#9ca3af;font-size:0.72rem;">TMDB ID: ${ui.esc(m.movie_id)}</div></div><div style="display:flex;gap:4px;flex-wrap:wrap;"><button type="button" data-open-d1="${ui.esc(m.movie_id)}" data-title="${ui.esc(m.title || "")}" style="padding:4px 10px;font-size:0.72rem;border:1px solid #fbbf24;background:transparent;color:#fbbf24;border-radius:4px;cursor:pointer;">Kartı Aç</button><button type="button" data-edit-d1="${ui.esc(m.movie_id)}" style="padding:4px 10px;font-size:0.72rem;border:1px solid #60a5fa;background:transparent;color:#60a5fa;border-radius:4px;cursor:pointer;">Düzenle</button><button type="button" data-del-d1="${ui.esc(m.movie_id)}" style="padding:4px 10px;font-size:0.72rem;border:1px solid #f87171;background:transparent;color:#f87171;border-radius:4px;cursor:pointer;">Sil</button></div></div>`).join("")}<div style="display:flex;justify-content:space-between;margin-top:10px;"><button type="button" id="uui-d1-prev" ${page <= 1 ? "disabled" : ""} style="${ui.btnSecondary}">← Önceki</button><span style="color:#9ca3af;font-size:0.8rem;">${page}/${totalPages}</span><button type="button" id="uui-d1-next" ${page >= totalPages ? "disabled" : ""} style="${ui.btnSecondary}">Sonraki →</button></div>`;
          view.querySelector("#uui-admin-page-size")?.addEventListener("change", e => { adminPageSize = Number(e.target.value); page = 1; loadTab(); });
          const selectedDbIds = () => [...view.querySelectorAll("[data-select-db]:checked")].map(input => input.dataset.selectDb);
          view.querySelector("#uui-db-select-all")?.addEventListener("change", e => {
            view.querySelectorAll("[data-select-db]").forEach(input => { input.checked = e.target.checked; });
          });
          view.querySelector("#uui-db-refresh-selected")?.addEventListener("click", async () => {
            const movieIds = selectedDbIds();
            if (!movieIds.length) { alert("Önce kart seçin."); return; }
            try {
              const created = await ui.API("/admin/bulk/task", { method: "POST", body: { taskType: "refresh_cards", movieIds, targetCount: 250 } });
              await ui.API("/admin/bulk/run", { method: "POST", body: { taskId: created.taskId } });
              alert(`${created.total} kart yenileme kuyruğuna alındı. Toplu Görevler sekmesinden izleyebilirsiniz.`);
            } catch (error) { alert(error.message); }
          });
          view.querySelector("#uui-db-delete-selected")?.addEventListener("click", async () => {
            const movieIds = selectedDbIds();
            if (!movieIds.length) { alert("Önce kart seçin."); return; }
            if (!confirm(`${movieIds.length} veritabanı kartı silme kuyruğuna alınsın mı? Üye listeleri ve puan kayıtları korunur.`)) return;
            try {
              const created = await ui.API("/admin/bulk/task", { method: "POST", body: { taskType: "delete_cards", target: JSON.stringify(movieIds) } });
              await ui.API("/admin/bulk/run", { method: "POST", body: { taskId: created.taskId } });
              alert(`${created.total} kart silme kuyruğuna alındı. Toplu Görevler sekmesinden izleyebilirsiniz.`);
              loadTab();
            } catch (error) { alert(error.message); }
          });
          view.querySelectorAll("[data-open-d1]").forEach(b => b.addEventListener("click", () => openAdminCardModal(b.dataset.openD1, b.dataset.title)));
          view.querySelectorAll("[data-edit-d1]").forEach(b => b.addEventListener("click", () => openEditCardModal(b.dataset.editD1, loadTab)));
          view.querySelectorAll("[data-del-d1]").forEach(b => b.addEventListener("click", async () => { if (!confirm(`TMDB #${b.dataset.delD1} kartını silmek istiyor musunuz?`)) return; try { await ui.API(`/admin/movie-profiles/${b.dataset.delD1}`, { method: "DELETE" }); loadTab(); } catch (e) { alert(e.message); } }));
          view.querySelector("#uui-add-manual")?.addEventListener("click", () => openManualAddModal(loadTab));
          view.querySelector("#uui-d1-prev")?.addEventListener("click", () => { page--; loadTab(); });
          view.querySelector("#uui-d1-next")?.addEventListener("click", () => { page++; loadTab(); });
        } catch (e) { view.innerHTML = `<p style="color:#f87171;">${ui.esc(e.message)}</p>`; }
      } else if (activeTab === "csv-cards") {
        try {
          const r = await ui.API(`/admin/csv-cards?page=${page}&pageSize=${adminPageSize}`);
          if (!r || !r.cards) { view.innerHTML = `<p style="color:#fbbf24;">Admin oturumu yenilenmeli.</p>`; return; }
          const { cards, total, pageSize } = r;
          const totalPages = Math.max(1, Math.ceil(total / pageSize));
          view.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;flex-wrap:wrap;gap:8px;"><div style="color:#9ca3af;font-size:0.85rem;">CSV'den toplam ${total} film (Sayfa ${page}/${totalPages}) <label>Sayfa boyutu <select id="uui-admin-page-size" style="margin-left:4px;">${[10,20,30,40,50,60,70,80,90,100].map(n => `<option value="${n}" ${n===adminPageSize?"selected":""}>${n}</option>`).join("")}</select></label></div><div style="display:flex;gap:5px;flex-wrap:wrap;align-items:center;"><label style="color:#9ca3af;font-size:.72rem;display:flex;align-items:center;gap:4px;"><input type="checkbox" id="uui-csv-select-all"> Tümünü seç</label><button type="button" id="uui-csv-create-selected" style="padding:4px 7px;font-size:0.68rem;border:1px solid #22d3ee;background:transparent;color:#22d3ee;border-radius:4px;cursor:pointer;">Eksik Kartları Oluştur</button><button type="button" id="uui-csv-refresh-selected" style="padding:4px 7px;font-size:0.68rem;border:1px solid #60a5fa;background:transparent;color:#60a5fa;border-radius:4px;cursor:pointer;">Kartları Yenile</button><button type="button" id="uui-csv-remove-selected" style="padding:4px 7px;font-size:0.68rem;border:1px solid #fbbf24;background:transparent;color:#fbbf24;border-radius:4px;cursor:pointer;">Listelerden Kaldır</button><button type="button" id="uui-csv-delete-selected" style="padding:4px 7px;font-size:0.68rem;border:1px solid #f87171;background:transparent;color:#f87171;border-radius:4px;cursor:pointer;">Kartları Sil</button><button type="button" id="uui-add-manual2" style="padding:4px 10px;font-size:0.72rem;border:1px solid #fbbf24;background:transparent;color:#fbbf24;border-radius:4px;cursor:pointer;">+ Manuel Kart Ekle</button></div></div>${cards.map(c => `<div data-csv-row="${ui.esc(c.imdb_id || c.tmdb_id || '')}" style="background:#111827;border:1px solid #c084fc33;border-radius:8px;padding:10px;margin-bottom:6px;display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;"><input type="checkbox" data-select-csv data-user-id="${ui.esc(c.user_id)}" data-list-type="${ui.esc(c.list_type)}" data-movie-id="${ui.esc(c.movie_id)}" aria-label="CSV kaydını seç" style="width:18px;height:18px;"><div style="min-width:0;flex:1;"><div data-csv-title style="color:#f3f4f6;font-size:0.85rem;font-weight:600;">${ui.esc(c.title_original || c.title_tr || c.movie_id)}${c.year ? ` <span style="color:#60a5fa;">(${c.year})</span>` : ""}</div><div style="color:#9ca3af;font-size:0.72rem;">${c.imdb_id ? "IMDb: " + ui.esc(c.imdb_id) : ""} · ${ui.esc(c.username)} · ${ui.esc(c.list_type)}${c.tmdb_id ? " · TMDB: " + ui.esc(c.tmdb_id) : " · Kart yok"}${c.user_rating != null ? " · Üye puanı: " + c.user_rating : ""}</div></div><div data-csv-actions style="display:flex;gap:4px;flex-wrap:wrap;">${c.tmdb_id ? `<button type="button" data-open-d1="${ui.esc(c.tmdb_id)}" data-title="${ui.esc(c.title_original || c.title_tr || "")}" style="padding:4px 10px;font-size:0.72rem;border:1px solid #c084fc;background:transparent;color:#c084fc;border-radius:4px;cursor:pointer;">Kartı Aç</button><button type="button" data-edit-d1="${ui.esc(c.tmdb_id)}" style="padding:4px 10px;font-size:0.72rem;border:1px solid #60a5fa;background:transparent;color:#60a5fa;border-radius:4px;cursor:pointer;">Düzenle</button><button type="button" data-del-d1="${ui.esc(c.tmdb_id)}" style="padding:4px 10px;font-size:0.72rem;border:1px solid #f87171;background:transparent;color:#f87171;border-radius:4px;cursor:pointer;">Kartı Sil</button>` : (c.imdb_id ? `<button type="button" data-create-from-csv="${ui.esc(String(c.imdb_id).replace(/^tt/, ''))}" data-row-key="${ui.esc(c.imdb_id)}" style="padding:4px 10px;font-size:0.72rem;border:1px solid #fbbf24;background:transparent;color:#fbbf24;border-radius:4px;cursor:pointer;">Kartı Oluştur</button>` : "")}</div></div>`).join("")}<div style="display:flex;justify-content:space-between;margin-top:10px;"><button type="button" id="uui-csv-prev" ${page <= 1 ? "disabled" : ""} style="${ui.btnSecondary}">← Önceki</button><span style="color:#9ca3af;font-size:0.8rem;">${page}/${totalPages}</span><button type="button" id="uui-csv-next" ${page >= totalPages ? "disabled" : ""} style="${ui.btnSecondary}">Sonraki →</button></div>`;
          view.querySelector("#uui-admin-page-size")?.addEventListener("change", e => { adminPageSize = Number(e.target.value); page = 1; loadTab(); });
          view.querySelector("#uui-csv-select-all")?.addEventListener("change", e => {
            view.querySelectorAll("[data-select-csv]").forEach(input => { input.checked = e.target.checked; });
          });
          const selectedCsvRows = () => [...view.querySelectorAll("[data-select-csv]:checked")].map(input => ({
            userId: Number(input.dataset.userId),
            listType: input.dataset.listType,
            movieId: input.dataset.movieId
          }));
          const startCsvTask = async (taskType, confirmText) => {
            const rows = selectedCsvRows();
            if (!rows.length) { alert("Önce CSV kaydı seçin."); return; }
            if (confirmText && !confirm(`${rows.length} kayıt için ${confirmText} işlemi kuyruğa alınsın mı?`)) return;
            try {
              const created = await ui.API("/admin/bulk/task", { method: "POST", body: { taskType, rows } });
              await ui.API("/admin/bulk/run", { method: "POST", body: { taskId: created.taskId } });
              alert(`${created.total} öğe kuyruğa alındı. Toplu Görevler sekmesinden izleyebilirsiniz.`);
            } catch (error) { alert(error.message); }
          };
          view.querySelector("#uui-csv-create-selected")?.addEventListener("click", () => startCsvTask("create_csv_cards", "eksik kart oluşturma"));
          view.querySelector("#uui-csv-refresh-selected")?.addEventListener("click", () => startCsvTask("refresh_csv_cards", "kart yenileme"));
          view.querySelector("#uui-csv-remove-selected")?.addEventListener("click", () => startCsvTask("remove_csv_cards", "CSV kayıtlarını listelerden kaldırma"));
          view.querySelector("#uui-csv-delete-selected")?.addEventListener("click", () => startCsvTask("delete_csv_cards", "TMDB kartlarını silme"));
          view.querySelectorAll("[data-open-d1]").forEach(b => b.addEventListener("click", () => openAdminCardModal(b.dataset.openD1, b.dataset.title)));
          view.querySelectorAll("[data-edit-d1]").forEach(b => b.addEventListener("click", () => openEditCardModal(b.dataset.editD1, loadTab)));
          view.querySelectorAll("[data-del-d1]").forEach(b => b.addEventListener("click", async () => { if (!confirm(`TMDB #${b.dataset.delD1} kartını silmek istiyor musunuz?`)) return; try { await ui.API(`/admin/movie-profiles/${b.dataset.delD1}`, { method: "DELETE" }); loadTab(); } catch (e) { alert(e.message); } }));
          view.querySelectorAll("[data-create-from-csv]").forEach(b => b.addEventListener("click", async () => { const imdbId = b.dataset.createFromCsv; if (!imdbId) return; const orig = b.textContent; b.disabled = true; b.textContent = "İşleniyor..."; try { const r = await ui.API(`/user/refresh-card/${encodeURIComponent(imdbId)}`, { method: "POST" }); const rowEl = b.closest("[data-csv-row]"); const actionsEl = rowEl?.querySelector("[data-csv-actions]"); if (actionsEl && r?.tmdbId) { actionsEl.innerHTML = `<button type="button" data-open-d1="${ui.esc(String(r.tmdbId))}" data-title="${ui.esc(r.movie?.original_title || r.movie?.title || "")}" style="padding:4px 10px;font-size:0.72rem;border:1px solid #c084fc;background:transparent;color:#c084fc;border-radius:4px;cursor:pointer;">Kartı Aç</button><button type="button" data-edit-d1="${ui.esc(String(r.tmdbId))}" style="padding:4px 10px;font-size:0.72rem;border:1px solid #60a5fa;background:transparent;color:#60a5fa;border-radius:4px;cursor:pointer;">Düzenle</button><button type="button" data-del-d1="${ui.esc(String(r.tmdbId))}" style="padding:4px 10px;font-size:0.72rem;border:1px solid #f87171;background:transparent;color:#f87171;border-radius:4px;cursor:pointer;">Kartı Sil</button>`; actionsEl.querySelectorAll("[data-open-d1]").forEach(x => x.addEventListener("click", () => openAdminCardModal(x.dataset.openD1, x.dataset.title))); actionsEl.querySelectorAll("[data-edit-d1]").forEach(x => x.addEventListener("click", () => openEditCardModal(x.dataset.editD1, loadTab))); actionsEl.querySelectorAll("[data-del-d1]").forEach(x => x.addEventListener("click", async () => { if (!confirm(`TMDB #${x.dataset.delD1} kartını silmek istiyor musunuz?`)) return; try { await ui.API(`/admin/movie-profiles/${x.dataset.delD1}`, { method: "DELETE" }); loadTab(); } catch (e) { alert(e.message); } })); const titleEl = rowEl.querySelector("[data-csv-title]"); if (titleEl && r.movie) titleEl.innerHTML = `${ui.esc(r.movie.original_title || r.movie.title || "")}${r.movie.year ? ` <span style="color:#60a5fa;">(${r.movie.year})</span>` : ""}`; } else { loadTab(); } } catch (e) { alert(e.message); b.disabled = false; b.textContent = orig; } }));
          view.querySelector("#uui-add-manual2")?.addEventListener("click", () => openManualAddModal(loadTab));
          view.querySelector("#uui-csv-prev")?.addEventListener("click", () => { page--; loadTab(); });
          view.querySelector("#uui-csv-next")?.addEventListener("click", () => { page++; loadTab(); });
        } catch (e) { view.innerHTML = `<p style="color:#f87171;">${ui.esc(e.message)}</p>`; }
      } else if (activeTab === "external-lists") {
        view.innerHTML = `<div style="color:#9ca3af;font-size:.82rem;margin-bottom:8px;">İçe aktarılan veri kümelerini ve kayıtlarını yönetebilirsiniz.</div><div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:10px;"><select id="uui-external-dataset" style="${ui.inputStyle};min-width:220px;flex:1;"><option value="">Veri kümesi seçin</option></select><button type="button" id="uui-external-refresh" style="${ui.btnSecondary}">Yenile</button></div><div id="uui-external-rows" style="color:#9ca3af;font-size:.82rem;">Yükleniyor...</div>`;
        const datasetSelect = view.querySelector("#uui-external-dataset");
        const rowsEl = view.querySelector("#uui-external-rows");
        let externalPage = 1;
        const loadExternalRows = async () => {
          const dataset = datasetSelect.value;
          if (!dataset) { rowsEl.textContent = "Önce veri kümesi seçin."; return; }
          try {
            const result = await ui.API(`/admin/hf-import/dataset-rows?dataset=${encodeURIComponent(dataset)}&page=${externalPage}&pageSize=20&_refresh=${Date.now()}`);
            const totalPages = Math.max(1, Math.ceil(Number(result.total || 0) / Number(result.pageSize || 20)));
            rowsEl.innerHTML = `<div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:8px;"><span>${ui.esc(dataset)} · ${result.total} kayıt · Sayfa ${externalPage}/${totalPages}</span><div style="display:flex;gap:5px;align-items:center;"><label style="font-size:.72rem;color:#9ca3af;display:flex;align-items:center;gap:4px;"><input type="checkbox" id="uui-external-select-all"> Tümünü seç</label><button type="button" id="uui-external-remove" style="${ui.btnSecondary}">Seçilenleri listeden kaldır</button><button type="button" id="uui-external-delete" style="padding:5px 8px;border:1px solid #f87171;background:transparent;color:#f87171;border-radius:4px;">Tüm veri kümesini sil</button></div></div>${(result.rows||[]).map(row => `<div style="display:flex;align-items:center;gap:8px;padding:7px;background:#111827;border-bottom:1px solid #374151;"><input type="checkbox" data-external-id="${ui.esc(row.movie_id)}"><div style="min-width:0;flex:1;"><div style="color:#f3f4f6;">${ui.esc(row.title_original || row.movie_id)}${row.year ? ` (${row.year})` : ""}</div><div style="font-size:.72rem;color:#9ca3af;">${ui.esc(row.movie_id)} · IMDb ${ui.esc(row.imdb_id || "—")} · TMDB ${ui.esc(row.tmdb_id || "—")}</div></div></div>`).join("") || '<div style="padding:8px;">Kayıt bulunamadı.</div>'}<div style="display:flex;justify-content:space-between;margin-top:8px;"><button type="button" id="uui-external-prev" ${externalPage<=1?"disabled":""} style="${ui.btnSecondary}">← Önceki</button><span>${externalPage}/${totalPages}</span><button type="button" id="uui-external-next" ${externalPage>=totalPages?"disabled":""} style="${ui.btnSecondary}">Sonraki →</button></div>`;
            rowsEl.querySelector("#uui-external-select-all")?.addEventListener("change", e => {
              rowsEl.querySelectorAll("[data-external-id]").forEach(input => { input.checked = e.target.checked; });
            });
            rowsEl.querySelector("#uui-external-prev")?.addEventListener("click",()=>{externalPage=Math.max(1,externalPage-1);loadExternalRows();});
            rowsEl.querySelector("#uui-external-next")?.addEventListener("click",()=>{externalPage=Math.min(totalPages,externalPage+1);loadExternalRows();});
            rowsEl.querySelector("#uui-external-remove")?.addEventListener("click",async()=>{
              const movieIds=[...rowsEl.querySelectorAll("[data-external-id]:checked")].map(x=>x.dataset.externalId);
              if(!movieIds.length){alert("Önce kayıt seçin.");return;}
              if(!confirm(`${movieIds.length} kayıt ${dataset} veri kümesinden kaldırılsın mı?`))return;
              try{const created=await ui.API("/admin/bulk/task",{method:"POST",body:{taskType:"remove_external_import",sourceDataset:dataset,movieIds}});await ui.API("/admin/bulk/run",{method:"POST",body:{taskId:created.taskId}});alert(`${created.total} kayıt kuyruğa alındı. Toplu Görevler sekmesinden izleyin.`);}catch(error){alert(error.message);}
            });
            rowsEl.querySelector("#uui-external-delete")?.addEventListener("click",async()=>{
              if(!confirm(`"${dataset}" veri kümesindeki ${result.total} kayıt ve bu veri kümesine ait import geçmişi silinsin mi? Bu işlem geri alınamaz.`))return;
              try{const created=await ui.API("/admin/bulk/task",{method:"POST",body:{taskType:"delete_external_import",sourceDataset:dataset,expectedCount:Number(result.total||0)}});await ui.API("/admin/bulk/run",{method:"POST",body:{taskId:created.taskId}});alert(`${created.total} işlem kuyruğa alındı. Toplu Görevler sekmesinden izleyin.`);}catch(error){alert(error.message);}
            });
          } catch(error) { rowsEl.textContent=error.message || "Veri kümesi kayıtları alınamadı."; }
        };
        const loadDatasets = async () => {
          try {
            const result=await ui.API(`/admin/hf-import/datasets?_refresh=${Date.now()}`);
            const datasets=result.datasets||[];
            const previous=datasetSelect.value;
            datasetSelect.innerHTML='<option value="">Veri kümesi seçin</option>'+datasets.map(item=>`<option value="${ui.esc(item.source_dataset)}">${ui.esc(item.source_dataset)} (${Number(item.row_count||0)})</option>`).join("");
            if(previous && datasets.some(item=>item.source_dataset===previous)) datasetSelect.value=previous;
            else if(datasets.length) datasetSelect.value=datasets[0].source_dataset;
            await loadExternalRows();
          } catch(error) { rowsEl.textContent=error.message || "Veri kümeleri alınamadı."; }
        };
        datasetSelect.addEventListener("change",()=>{externalPage=1;loadExternalRows();});
        const externalRefreshButton = view.querySelector("#uui-external-refresh");
        externalRefreshButton.addEventListener("click", async () => {
          const oldText = externalRefreshButton.textContent;
          externalRefreshButton.disabled = true;
          externalRefreshButton.textContent = "Yenileniyor...";
          externalPage = 1;
          rowsEl.textContent = "Harici liste ve kayıtlar yeniden yükleniyor...";
          try { await loadDatasets(); }
          finally { externalRefreshButton.disabled = false; externalRefreshButton.textContent = oldText; }
        });
        await loadDatasets();
      } else if (activeTab === "bulk-tasks") {
        view.innerHTML = `<div style="padding:10px;background:#111827;border:1px solid #374151;border-radius:8px;margin-bottom:12px;">
          <div style="font-weight:600;color:#f3f4f6;margin-bottom:8px;">Kalıcı toplu görev oluştur</div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
            <select id="uui-bulk-type" style="${ui.inputStyle};min-width:150px;">
              <option value="refresh_cards">Veritabanı kartlarını yenile</option>
              <option value="create_cards">Eksik kartları oluştur</option>
            </select>
            <select id="uui-bulk-count" style="${ui.inputStyle};min-width:100px;">
              <option value="250">250 film</option>
              <option value="2000">2.000 film</option>
              <option value="all">Tüm filmler</option>
            </select>
            <button type="button" id="uui-bulk-create" style="${ui.btnStyle}">Görev oluştur ve başlat</button>
            <button type="button" id="uui-bulk-refresh" style="${ui.btnSecondary}">Yenile</button>
          </div>
          <div id="uui-bulk-message" style="font-size:.78rem;color:#9ca3af;margin-top:8px;">Görevler Turso'da saklanır; Worker zamanlayıcısı kesintiden sonra devam eder.</div>
        </div><div id="uui-bulk-list" style="color:#9ca3af;font-size:.82rem;">Görevler yükleniyor...</div>`;

        const listEl = view.querySelector("#uui-bulk-list");
        const messageEl = view.querySelector("#uui-bulk-message");
        let pollTimer = null;
        let pollBusy = false;
        const schedulePoll = () => {
          if (pollTimer || pollBusy || activeTab !== "bulk-tasks" || !document.body.contains(root)) return;
          pollTimer = setTimeout(async () => {
            pollTimer = null;
            if (pollBusy || activeTab !== "bulk-tasks" || !document.body.contains(root)) return;
            pollBusy = true;
            try {
              const current = await ui.API("/admin/bulk/tasks");
              for (const task of (current.tasks || []).filter(item => item.status === "running")) {
                await ui.API("/admin/bulk/step", { method: "POST", body: { taskId: task.id } });
              }
            } catch (error) {
              messageEl.textContent = error.message || "Görev ilerlemesi alınamadı.";
            } finally {
              pollBusy = false;
              await loadTasks();
            }
          }, 2500);
        };
        const loadTasks = async () => {
          try {
            const result = await ui.API("/admin/bulk/tasks");
            const tasks = result.tasks || [];
            listEl.innerHTML = tasks.length ? tasks.map(task => {
              const statusLabel = {
                pending: "Bekliyor", running: "Çalışıyor", completed: "Tamamlandı",
                failed: "Hata", cancelled: "İptal edildi"
              }[task.status] || task.status;
              const percent = Number(task.total) > 0
                ? Math.min(100, Math.floor(Number(task.done || 0) * 100 / Number(task.total)))
                : 100;
              return `<div style="padding:9px;margin:7px 0;background:#111827;border:1px solid #374151;border-radius:7px;">
                <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;">
                  <strong style="color:#f3f4f6;">${ui.esc(task.task_type)} · ${ui.esc(statusLabel)}</strong>
                  <span style="color:#9ca3af;">${Number(task.done||0)}/${Number(task.total||0)} · Hata: ${Number(task.failed||0)}</span>
                </div>
                <div style="height:6px;background:#374151;border-radius:5px;margin:8px 0;overflow:hidden;">
                  <div style="height:6px;width:${percent}%;background:#22d3ee;"></div>
                </div>
                <div style="display:flex;gap:6px;flex-wrap:wrap;">
                  ${task.status === "pending" ? `<button type="button" data-bulk-run="${ui.esc(task.id)}" style="${ui.btnSecondary}">Başlat</button>` : ""}
                  ${task.status === "running" ? `<button type="button" data-bulk-cancel="${ui.esc(task.id)}" style="${ui.btnSecondary}">İptal</button>` : ""}
                  ${task.status === "failed" ? `<button type="button" data-bulk-resume="${ui.esc(task.id)}" style="${ui.btnSecondary}">Hatalıları yeniden dene</button>` : ""}
                </div>
              </div>`;
            }).join("") : "Henüz toplu görev yok.";
            listEl.querySelectorAll("[data-bulk-run]").forEach(button => button.addEventListener("click", async () => {
              try { await ui.API("/admin/bulk/run", { method: "POST", body: { taskId: button.dataset.bulkRun } }); await loadTasks(); }
              catch (error) { messageEl.textContent = error.message; }
            }));
            listEl.querySelectorAll("[data-bulk-cancel]").forEach(button => button.addEventListener("click", async () => {
              if (!confirm("Bu görevin kalan öğeleri iptal edilsin mi?")) return;
              try { await ui.API("/admin/bulk/task/cancel", { method: "POST", body: { taskId: button.dataset.bulkCancel } }); await loadTasks(); }
              catch (error) { messageEl.textContent = error.message; }
            }));
            listEl.querySelectorAll("[data-bulk-resume]").forEach(button => button.addEventListener("click", async () => {
              try { await ui.API("/admin/bulk/task/resume", { method: "POST", body: { taskId: button.dataset.bulkResume } }); await loadTasks(); }
              catch (error) { messageEl.textContent = error.message; }
            }));
            if (tasks.some(task => task.status === "running")) schedulePoll();
          } catch (error) {
            listEl.textContent = error.message || "Görevler alınamadı.";
          }
        };
        view.querySelector("#uui-bulk-refresh").addEventListener("click", loadTasks);
        view.querySelector("#uui-bulk-create").addEventListener("click", async () => {
          const button = view.querySelector("#uui-bulk-create");
          button.disabled = true;
          try {
            const taskType = view.querySelector("#uui-bulk-type").value;
            const targetCount = view.querySelector("#uui-bulk-count").value;
            const created = await ui.API("/admin/bulk/task", {
              method: "POST",
              body: { taskType, targetCount }
            });
            await ui.API("/admin/bulk/run", {
              method: "POST",
              body: { taskId: created.taskId }
            });
            messageEl.textContent = `Görev kuyruğa alındı: ${created.total} film.`;
            await loadTasks();
          } catch (error) {
            messageEl.textContent = error.message || "Görev oluşturulamadı.";
          } finally {
            button.disabled = false;
          }
        });
        await loadTasks();
      } else if (activeTab === "hf-import") {
        view.innerHTML = `<div style="color:#9ca3af;font-size:0.85rem;margin-bottom:10px;">CSV dosyası tarayıcıdan parça parça gönderilir; sunucu dosyanın tamamını saklamaz, yalnızca dosya kimliğini ve ilerleme konumunu tutar. Bu nedenle ekran yeniden açıldığında kayıtlı oturum görünür; devam etmek için aynı dosyayı yeniden seçmeniz gerekir.</div><div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:8px;"><input type="file" id="hf-file" accept=".csv,text/csv" style="font-size:.8rem;color:#e5e7eb;"><label style="font-size:.72rem;color:#9ca3af;display:flex;align-items:center;gap:4px;" title="1–1000 satır; işlem sırasında değiştirirseniz yeni değer sonraki parçadan itibaren uygulanır">Parça satırı (1–1000) <input id="hf-chunk-size" type="number" min="1" max="1000" step="1" value="100" style="width:76px;${ui.inputStyle}"></label></div><div id="hf-file-progress" style="margin-bottom:12px;"></div><div id="hf-saved-sessions" style="margin-bottom:12px;color:#9ca3af;font-size:.78rem;">Kayıtlı aktarım oturumları yükleniyor...</div><div style="border-top:1px solid #374151;padding-top:10px;margin-top:8px;color:#9ca3af;font-size:.8rem;">Eski Colab / Hugging Face chunk aktarımı</div><div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:8px 0;"><input id="hf-dataset" placeholder="source_dataset (ör. film_test_candidate7.csv)" style="${ui.inputStyle}"><input id="hf-revision" placeholder="source_revision (commit SHA, opsiyonel)" style="${ui.inputStyle}"><input id="hf-chunks" type="number" min="1" placeholder="Toplam chunk sayısı" style="${ui.inputStyle}"><input id="hf-rows" type="number" min="1" placeholder="Toplam satır (opsiyonel)" style="${ui.inputStyle}"></div><button type="button" id="hf-start" style="${ui.btnStyle}margin-bottom:10px;">Yeni Import Başlat</button><div id="hf-status" style="font-size:0.8rem;color:#9ca3af;">Yükleniyor...</div>`;
        const fileInput = view.querySelector("#hf-file");
        const fileProgress = view.querySelector("#hf-file-progress");
        fileInput?.addEventListener("change", async (event) => {
          const file = event.target.files?.[0]; if (!file) return;
          let parsed, session, running = false, stopRequested = false, cancelRequested = false, wakeRetryWait = null;
          const draw = (state, note = "") => {
            const done = Number(state?.next_row || 0), total = Number(state?.total_rows || parsed?.rows.length || 0);
            const pct = total ? Math.min(100, Math.floor(done * 100 / total)) : 0;
            fileProgress.innerHTML = `<div style="background:#111827;border:1px solid #374151;border-radius:8px;padding:10px;color:#e5e7eb;font-size:.78rem;"><div style="display:flex;justify-content:space-between;gap:8px;"><strong>${ui.esc(file.name)}</strong><span>${pct}%</span></div><div style="height:8px;background:#374151;border-radius:8px;overflow:hidden;margin:8px 0;"><div style="height:100%;width:${pct}%;background:#22d3ee;"></div></div><div>İşlenen: ${done.toLocaleString("tr-TR")} / ${total.toLocaleString("tr-TR")} · Global kayda yazılan: ${Number(state?.inserted_rows || 0).toLocaleString("tr-TR")}</div><div style="color:#9ca3af;margin-top:4px;">Durum: ${ui.esc(state?.status || "hazırlanıyor")} ${note}</div><div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:8px;"><button type="button" id="hf-file-stop" style="${ui.btnSecondary}" ${state?.status !== "running" ? "disabled" : ""}>Durdur ve kaydet</button><button type="button" id="hf-file-cancel" style="${ui.btnSecondary}color:#f87171;border-color:#f87171;" ${["completed", "cancelled"].includes(state?.status) ? "disabled" : ""}>İptal et</button><button type="button" id="hf-file-resume" style="${ui.btnSecondary}" ${running || ["completed", "cancelled"].includes(state?.status) ? "disabled" : ""}>Hemen devam et</button></div></div>`;
            fileProgress.querySelector("#hf-file-stop").onclick = async () => {
              stopRequested = true;
              if (wakeRetryWait) wakeRetryWait();
              if (running) draw(session, "Durdurma isteği alındı; devam eden parça güvenli biçimde tamamlanınca kayıt durdurulacak.");
              if (!running && session?.status === "running") {
                try { await ui.API("/admin/hf-import/file/stop", { method: "POST", body: { sessionId: session.id } }); session = (await ui.API(`/admin/hf-import/file/status?id=${encodeURIComponent(session.id)}`)).session; draw(session, "Kaydedildi; aynı dosyayla daha sonra devam edebilirsiniz."); }
                catch (err) { draw(session, `Durdurma hatası: ${ui.esc(err.message)}`); }
              }
            };
            fileProgress.querySelector("#hf-file-cancel").onclick = async () => {
              if (!confirm("Aktarımı iptal etmek istiyor musunuz? Kaydedilen global kayıtlar korunur; bu aktarım devam ettirilemez.")) return;
              cancelRequested = true;
              if (wakeRetryWait) wakeRetryWait();
              if (!running && session && !["completed", "cancelled"].includes(session.status)) {
                try { await ui.API("/admin/hf-import/file/cancel", { method: "POST", body: { sessionId: session.id } }); session = (await ui.API(`/admin/hf-import/file/status?id=${encodeURIComponent(session.id)}`)).session; draw(session, "İptal edildi; kaydedilmiş kayıtlar korundu."); }
                catch (err) { draw(session, `İptal hatası: ${ui.esc(err.message)}`); }
              }
            };
            fileProgress.querySelector("#hf-file-resume").onclick = () => run();
          };
          const run = async () => {
            if (running || !parsed || !session || ["completed", "cancelled"].includes(session.status)) return;
            running = true; stopRequested = false; cancelRequested = false;
            try {
              if (session.status !== "running") {
                const resumed = await ui.API("/admin/hf-import/file/start", { method: "POST", body: { fileHash: parsed.hash, fileName: file.name, fileSize: file.size, totalRows: parsed.rows.length } });
                session = resumed.session;
                if (session.status === "completed") { draw(session, "Aktarım zaten tamamlanmış."); return; }
              }
              while (Number(session.next_row) < Number(session.total_rows)) {
                if (stopRequested || cancelRequested) break;
                const chunkControl = view.querySelector("#hf-chunk-size");
                const requestedChunk = Number(chunkControl?.value || 100);
                const chunkSize = Number.isFinite(requestedChunk) ? Math.max(1, Math.min(1000, Math.floor(requestedChunk))) : 100;
                if (chunkControl) chunkControl.value = String(chunkSize);
                const start = Number(session.next_row), rows = parsed.rows.slice(start, start + chunkSize);
                if (!rows.length) throw new Error("Devam edilecek satır bulunamadı; dosya satır sayısı uyuşmuyor.");
                const chunkPayload = { sessionId: session.id, chunkIndex: start, startRow: start, rows };
                let chunkSent = false, lastChunkError = null;
                for (let attempt = 0; attempt < 6 && !chunkSent; attempt++) {
                  try {
                    await ui.API("/admin/hf-import/file/chunk", { method: "POST", body: chunkPayload });
                    chunkSent = true;
                  } catch (chunkError) {
                    lastChunkError = chunkError;
                    const networkFailure = /failed to fetch|network|timeout|timed out| bağlantı/i.test(String(chunkError?.message || chunkError));
                    if (!networkFailure || attempt === 5) break;
                    const delay = Math.min(30000, 2000 * (2 ** attempt));
                    draw(session, `Bağlantı hatası; ${Math.ceil(delay / 1000)} saniye sonra aynı parça güvenli biçimde tekrar denenecek (${attempt + 1}/6).`);
                    await new Promise(resolve => {
                      const timer = setTimeout(() => { wakeRetryWait = null; resolve(); }, delay);
                      wakeRetryWait = () => { clearTimeout(timer); wakeRetryWait = null; resolve(); };
                    });
                    if (stopRequested || cancelRequested) break;
                  }
                }
                if (!chunkSent) {
                  if (stopRequested || cancelRequested) break;
                  throw lastChunkError || new Error("Parça gönderilemedi; aktarım durduruldu.");
                }
                const status = await ui.API(`/admin/hf-import/file/status?id=${encodeURIComponent(session.id)}`);
                session = status.session; draw(session);
              }
              if (cancelRequested) {
                await ui.API("/admin/hf-import/file/cancel", { method: "POST", body: { sessionId: session.id } });
                session = (await ui.API(`/admin/hf-import/file/status?id=${encodeURIComponent(session.id)}`)).session;
              } else if (stopRequested && session.status === "running") {
                await ui.API("/admin/hf-import/file/stop", { method: "POST", body: { sessionId: session.id } });
                session = (await ui.API(`/admin/hf-import/file/status?id=${encodeURIComponent(session.id)}`)).session;
              }
              draw(session, session.status === "completed" ? "Aktarım tamamlandı." : session.status === "stopped" ? "Kaydedildi; aynı dosyayla sonra devam edebilirsiniz." : "");
            } catch (err) { draw(session, `Hata: ${ui.esc(err.message)} — aynı dosyayla tekrar deneyebilirsiniz.`); }
            finally { running = false; const b = fileProgress.querySelector("#hf-file-resume"); if (b) b.disabled = ["completed", "cancelled"].includes(session?.status); }
          };
          try {
            fileProgress.textContent = "CSV okunuyor ve SHA-256 dosya kimliği hesaplanıyor...";
            parsed = await I.readCSVFile(file);
            parsed.rows = parsed.rows.map(r => ({
              imdb_id: I.csvValue(r, ["Const", "imdb_id", "IMDb ID"]),
              tmdb_id: I.csvValue(r, ["TMDB ID", "tmdb_id", "Tmdb Id"]),
              title_original: I.csvValue(r, ["Original Title", "title_original", "original_title"]),
              title_tr: I.csvValue(r, ["Title", "title_tr"]),
              year: I.csvValue(r, ["Year", "year"]),
              runtime: I.csvValue(r, ["Runtime", "Runtime (mins)", "Duration"]),
              imdb_rating: I.csvValue(r, ["Imdb Rating", "IMDb Rating", "imdb_rating"]),
              imdb_votes: I.csvValue(r, ["Num Votes", "imdb_votes"]),
              genres: I.csvValue(r, ["Genres", "genres"]),
              directors: I.csvValue(r, ["Directors", "directors"]),
              _raw_csv: r
            }));
            if (!parsed.rows.length) throw new Error("CSV içinde veri satırı bulunamadı.");
            const started = await ui.API("/admin/hf-import/file/start", { method: "POST", body: { fileHash: parsed.hash, fileName: file.name, fileSize: file.size, totalRows: parsed.rows.length } });
            session = started.session;
            draw(session, session.next_row ? "Önceki aktarım bulundu; kaldığı yerden sürdürülüyor." : "Aktarım başlatıldı.");
            if (session.status !== "completed") await run(); else draw(session, "Bu dosya daha önce tamamen aktarılmış.");
          } catch (err) { fileProgress.innerHTML = `<div style="color:#f87171;font-size:.8rem;">CSV hatası: ${ui.esc(err.message)}</div>`; }
        });
        const savedSessionsEl = view.querySelector("#hf-saved-sessions");
        const loadSavedSessions = async () => {
          try {
            const result = await ui.API("/admin/hf-import/file/sessions");
            const sessions = result.sessions || [];
            savedSessionsEl.innerHTML = sessions.length
              ? `<div style="font-weight:600;color:#e5e7eb;margin-bottom:5px;">Son kayıtlı dosya aktarımları</div>${sessions.map(item => {
                  const done = Number(item.next_row || 0), total = Number(item.total_rows || 0);
                  const pct = total ? Math.min(100, Math.floor(done * 100 / total)) : 0;
                  return `<div style="padding:7px;margin:5px 0;background:#111827;border:1px solid #374151;border-radius:6px;">`+
                    `<strong>${ui.esc(item.file_name || item.source_dataset || item.id)}</strong> · ${ui.esc(item.status)} · ${pct}% `+
                    `<span style="color:#9ca3af;">(${done.toLocaleString("tr-TR")}/${total.toLocaleString("tr-TR")})</span>`+
                    `<div style="color:#9ca3af;margin-top:3px;">Aynı dosyayı yeniden seçerek kaldığı yerden devam edebilirsiniz.</div></div>`;
                }).join("")}`
              : "Kayıtlı dosya aktarımı bulunamadı.";
          } catch (error) {
            savedSessionsEl.textContent = `Aktarım geçmişi alınamadı: ${error.message}`;
          }
        };
        await loadSavedSessions();
        const statusEl = view.querySelector("#hf-status");
        const loadJobs = async () => {
          try {
            const r = await ui.API("/admin/hf-import/status?list=1");
            const jobs = r.jobs || [];
            statusEl.innerHTML = jobs.length ? jobs.map(j => `<div style="background:#111827;border:1px solid #374151;border-radius:6px;padding:8px;margin-bottom:6px;"><strong>${ui.esc(j.id)}</strong> — ${ui.esc(j.status)} · ${j.completed_chunks}/${j.source_total_chunks || "?"} chunk · ${j.inserted_rows} satır<div style="font-size:0.72rem;color:#9ca3af;">${ui.esc(j.source_dataset)}</div></div>`).join("") : "Henüz import yok.";
          } catch (e) { statusEl.textContent = e.message; }
        };
        view.querySelector("#hf-start").addEventListener("click", async () => {
          const body = {
            sourceDataset: view.querySelector("#hf-dataset").value.trim(),
            sourceRevision: view.querySelector("#hf-revision").value.trim(),
            totalChunks: parseInt(view.querySelector("#hf-chunks").value) || null,
            totalRows: parseInt(view.querySelector("#hf-rows").value) || null
          };
          try { const r = await ui.API("/admin/hf-import/start", { method: "POST", body }); alert("Job oluşturuldu: " + r.jobId); await loadJobs(); }
          catch (e) { alert(e.message); }
        });
        loadJobs();
      }
    };
    root.querySelectorAll(".uui-atab").forEach(b => b.addEventListener("click", () => { activeTab = b.dataset.atab; page = 1; root.querySelectorAll(".uui-atab").forEach(x => { x.style.border = "1px solid #374151"; x.style.background = "transparent"; x.style.color = "#9ca3af"; }); const colors = { users: "#60a5fa", "user-lists": "#34d399", comments: "#60a5fa", suggestions: "#60a5fa", "d1-cards": "#fbbf24", "csv-cards": "#c084fc", "bulk-tasks": "#22d3ee", "external-lists": "#a78bfa", "hf-import": "#22d3ee" }; b.style.border = `1px solid ${colors[activeTab]}`; b.style.background = `rgba(${activeTab === "d1-cards" ? "251,191,36" : activeTab === "csv-cards" ? "192,132,252" : activeTab === "hf-import" ? "34,211,238" : activeTab === "user-lists" ? "52,211,153" : "96,165,250"},0.15)`; b.style.color = colors[activeTab]; loadTab(); }));
    loadTab();
  }

  window.UserUI.showAdminPanel = showAdminPanel;
  window.UserUI.openEditCardModal = openEditCardModal;
  window.UserUI.openAdminCardModal = openAdminCardModal;
  window.UserUI.openManualAddModal = openManualAddModal;
  window.UserUI.openUserListsModal = openUserListsModal;
})();
