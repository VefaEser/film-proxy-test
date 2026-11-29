// bootcheck.js — Düzeltilmiş teşhis (lexical const testi + UserUI key'leri).
// Faz 6: Sadece ?debug=1 query param veya localStorage.bootcheck === "1" iken çalışır.
// ÜRETİMDE OTOMATİK AÇILMAZ. Test için index.html'e geçici olarak eklenebilir.
(function () {
  function isDebugEnabled() {
    try { if (new URLSearchParams(location.search).get("debug") === "1") return true; } catch {}
    try { if (localStorage.getItem("bootcheck") === "1") return true; } catch {}
    return false;
  }

  window.addEventListener("load", () => {
    if (!isDebugEnabled()) return; // Debug modu kapalı → hiçbir şey yapma
    setTimeout(() => {
      const items = [];
      const add = (label, ok, detail) => items.push({ label, ok, detail: detail ?? "" });

      const ui = window.UserUI;
      add("window.UserUI", typeof ui === "object", typeof ui);
      add("UserUI key'leri", true, ui ? Object.keys(ui).sort().join(", ") : "(yok)");

      let so = "undefined", ss = "undefined";
      try { if (typeof STATIC_OPTIONS !== "undefined") so = "var, director=" + ((STATIC_OPTIONS.director || []).length) + ", story_dimensions=" + ((STATIC_OPTIONS.story_dimensions || []).length); } catch (e) { so = "hata: " + e.message; }
      try { if (typeof searchState !== "undefined") ss = "var"; } catch (e) { ss = "hata: " + e.message; }
      add("STATIC_OPTIONS (lexical)", so !== "undefined" && !so.startsWith("hata"), so);
      add("searchState (lexical)", ss !== "undefined" && !ss.startsWith("hata"), ss);

      add("window.esc", typeof window.esc === "function", typeof window.esc);
      add("window.collectFilters", typeof window.collectFilters === "function", typeof window.collectFilters);
      add("window.msInit", typeof window.msInit === "function", typeof window.msInit);
      add("window.renderFilmCard", typeof window.renderFilmCard === "function", typeof window.renderFilmCard);
      add("window.performSearch", typeof window.performSearch === "function", typeof window.performSearch);
      add("window.prefetchPeopleByDepartment", typeof window.prefetchPeopleByDepartment === "function", typeof window.prefetchPeopleByDepartment);

      add("UserUI.API", typeof ui?.API === "function", typeof ui?.API);
      add("UserUI.getCurrentUser", typeof ui?.getCurrentUser === "function", typeof ui?.getCurrentUser);
      add("UserUI.refreshMe", typeof ui?.refreshMe === "function", typeof ui?.refreshMe);
      add("UserUI.showLoginModal", typeof ui?.showLoginModal === "function", typeof ui?.showLoginModal);
      add("UserUI.updateHeader", typeof ui?.updateHeader === "function", typeof ui?.updateHeader);
      add("UserUI.establishAdminSession", typeof ui?.establishAdminSession === "function", typeof ui?.establishAdminSession);
      add("UserUI.showProfilePage", typeof ui?.showProfilePage === "function", typeof ui?.showProfilePage);
      add("UserUI.decorateCard", typeof ui?.decorateCard === "function", typeof ui?.decorateCard);
      add("UserUI.showRatingDistribution", typeof ui?.showRatingDistribution === "function", typeof ui?.showRatingDistribution);
      add("UserUI.showAdminPanel", typeof ui?.showAdminPanel === "function", typeof ui?.showAdminPanel);
      add("UserUI.openEditCardModal", typeof ui?.openEditCardModal === "function", typeof ui?.openEditCardModal);

      const loadedScripts = Array.from(document.scripts).map(s => s.getAttribute("src") || "").filter(s => s && !s.startsWith("http"));

      let directorList = [], castList = [], companyList = [], sdList = [];
      try {
        if (typeof STATIC_OPTIONS !== "undefined") {
          directorList = (STATIC_OPTIONS.director || []).slice(0, 10).map(o => (o.label || "?") + " (id:" + o.id + ")");
          castList = (STATIC_OPTIONS.cast || []).slice(0, 5).map(o => o.label || "?");
          companyList = (STATIC_OPTIONS.company || []).slice(0, 5).map(o => o.label || "?");
          sdList = (STATIC_OPTIONS.story_dimensions || []).map(o => (o.id || "?") + " — " + (o.label || "?"));
        }
      } catch {}

      const panel = document.createElement("div");
      panel.id = "bootcheck-panel";
      panel.style.cssText = "position:fixed;top:0;left:0;right:0;background:rgba(0,0,0,0.96);color:#fff;padding:16px;font-family:ui-monospace,Consolas,monospace;font-size:12px;z-index:9999999;max-height:95vh;overflow:auto;line-height:1.6;";

      let html = "<h2 style='margin:0 0 6px;color:#fbbf24;font-size:14px;'>🔍 BOOT TEŞHİS (debug modu)</h2>";
      html += "<div style='background:#1f2937;border-radius:6px;padding:10px;margin-bottom:10px;'>";
      html += "<div style='color:#60a5fa;font-weight:bold;margin-bottom:6px;'>Yüklenen script'ler (" + loadedScripts.length + ")</div>";
      if (!loadedScripts.length) html += "<div style='color:#f87171;'>Hiçbiri yüklenmemiş!</div>";
      else for (const s of loadedScripts) html += "<div style='color:#9ca3af;'>• " + s + "</div>";
      html += "</div>";

      html += "<div style='background:#1f2937;border-radius:6px;padding:10px;margin-bottom:10px;'>";
      html += "<div style='color:#60a5fa;font-weight:bold;margin-bottom:6px;'>Kontroller</div>";
      for (const it of items) {
        const icon = it.ok ? "✅" : "❌";
        const color = it.ok ? "#34d399" : "#f87171";
        html += "<div style='color:" + color + ";'>" + icon + " " + it.label + " → " + it.detail + "</div>";
      }
      html += "</div>";

      html += "<div style='background:#1f2937;border-radius:6px;padding:10px;margin-bottom:10px;'>";
      html += "<div style='color:#60a5fa;font-weight:bold;margin-bottom:6px;'>story_dimensions (12 beklenir)</div>";
      if (!sdList.length) html += "<div style='color:#f87171;'>Liste boş</div>";
      else for (const x of sdList) html += "<div style='color:#9ca3af;'>• " + x + "</div>";
      html += "</div>";

      html += "<div style='background:#1f2937;border-radius:6px;padding:10px;margin-bottom:10px;'>";
      html += "<div style='color:#60a5fa;font-weight:bold;margin-bottom:6px;'>Director ilk 10</div>";
      if (!directorList.length) html += "<div style='color:#f87171;'>Liste boş</div>";
      else for (const x of directorList) html += "<div style='color:#9ca3af;'>• " + x + "</div>";
      html += "</div>";

      html += "<div style='background:#1f2937;border-radius:6px;padding:10px;margin-bottom:10px;'>";
      html += "<div style='color:#60a5fa;font-weight:bold;margin-bottom:6px;'>Cast ilk 5</div>";
      if (!castList.length) html += "<div style='color:#f87171;'>Liste boş</div>";
      else for (const x of castList) html += "<div style='color:#9ca3af;'>• " + x + "</div>";
      html += "</div>";

      html += "<div style='background:#1f2937;border-radius:6px;padding:10px;margin-bottom:10px;'>";
      html += "<div style='color:#60a5fa;font-weight:bold;margin-bottom:6px;'>Company ilk 5</div>";
      if (!companyList.length) html += "<div style='color:#f87171;'>Liste boş</div>";
      else for (const x of companyList) html += "<div style='color:#9ca3af;'>• " + x + "</div>";
      html += "</div>";

      html += "<button onclick=\"document.getElementById('bootcheck-panel').remove()\" style='padding:8px 20px;background:#f87171;color:#fff;border:none;border-radius:6px;cursor:pointer;font-size:13px;font-weight:bold;'>Kapat</button>";

      panel.innerHTML = html;
      document.body.appendChild(panel);
    }, 3000);
  });
})();