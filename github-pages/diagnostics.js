// diagnostics.js — Sadece admin için görünen teşhis paneli (kapsamlı).
// Yönetici teşhis işlemleri HttpOnly oturum çereziyle yürütülür.
(function () {
  const API_BASE = "https://film-proxy-test.vercel.app";
  let logEl = null;
  let panel = null;
  let launcher = null;
  let isOpen = false;
  let mounted = false;

  function log(msg, color) {
    if (!logEl) return;
    const line = document.createElement("div");
    line.style.cssText = "color:" + (color || "#f3f4f6") + ";white-space:pre-wrap;word-break:break-word;";
    line.textContent = msg;
    logEl.appendChild(line);
    logEl.scrollTop = logEl.scrollHeight;
  }

  function buildLauncher() {
    launcher = document.createElement("button");
    launcher.id = "diagnostics-launcher";
    launcher.type = "button";
    launcher.textContent = "🔍 Teşhis";
    launcher.style.cssText = "position:fixed;bottom:12px;left:12px;z-index:99999;background:#fbbf24;color:#111827;border:none;border-radius:8px;padding:6px 12px;font-size:12px;font-weight:700;cursor:pointer;box-shadow:0 4px 16px rgba(0,0,0,0.6);";
    launcher.addEventListener("click", togglePanel);
    document.body.appendChild(launcher);
  }

  function buildPanel() {
    panel = document.createElement("div");
    panel.id = "diagnostics-panel";
    panel.style.cssText = "position:fixed;bottom:12px;left:12px;z-index:99999;background:#1f2937;color:#f3f4f6;border:2px solid #fbbf24;border-radius:8px;padding:8px 10px;font-family:ui-monospace,Menlo,monospace;font-size:11px;line-height:1.5;width:420px;max-width:calc(100vw - 24px);max-height:70vh;overflow-y:auto;box-shadow:0 4px 16px rgba(0,0,0,0.6);display:none;";
    const header = document.createElement("div");
    header.style.cssText = "display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;padding-bottom:4px;border-bottom:1px solid #374151;";
    header.innerHTML = `<strong style="color:#fbbf24;">🔍 Teşhis Paneli (Admin)</strong>`;
    logEl = document.createElement("div");
    logEl.id = "diag-log";
    logEl.style.cssText = "max-height:45vh;overflow-y:auto;";
    const btnRow = document.createElement("div");
    btnRow.style.cssText = "display:flex;gap:6px;margin-top:6px;padding-top:6px;border-top:1px solid #374151;flex-wrap:wrap;";
    const testBtn = document.createElement("button");
    testBtn.textContent = "Tam Test";
    testBtn.style.cssText = "flex:1;min-width:100px;padding:5px 8px;border:1px solid #60a5fa;background:#1e40af;color:#fff;border-radius:4px;cursor:pointer;font-size:11px;font-weight:600;";
    testBtn.addEventListener("click", runFullTest);
    const filterBtn = document.createElement("button");
    filterBtn.textContent = "Filtre Testi";
    filterBtn.style.cssText = "flex:1;min-width:100px;padding:5px 8px;border:1px solid #c084fc;background:#4c1d95;color:#fff;border-radius:4px;cursor:pointer;font-size:11px;font-weight:600;";
    filterBtn.addEventListener("click", runFilterTest);
    const llmBtn = document.createElement("button");
    llmBtn.textContent = "AI Token Testi";
    llmBtn.style.cssText = "flex:1;min-width:100px;padding:5px 8px;border:1px solid #34d399;background:#065f46;color:#fff;border-radius:4px;cursor:pointer;font-size:11px;font-weight:600;";
    llmBtn.addEventListener("click", () => runLlmKeyTest(llmBtn));
    const runtimeBtn = document.createElement("button");
    runtimeBtn.textContent = "Gerçek Arama Kayıtları";
    runtimeBtn.style.cssText = "flex:1;min-width:130px;padding:5px 8px;border:1px solid #f59e0b;background:#78350f;color:#fff;border-radius:4px;cursor:pointer;font-size:11px;font-weight:600;";
    runtimeBtn.addEventListener("click", () => runLlmRuntimeLog(runtimeBtn));
    const hideBtn = document.createElement("button");
    hideBtn.textContent = "Kapat";
    hideBtn.style.cssText = "padding:5px 8px;border:1px solid #374151;background:transparent;color:#9ca3af;border-radius:4px;cursor:pointer;font-size:11px;";
    hideBtn.addEventListener("click", togglePanel);
    btnRow.appendChild(testBtn);
    btnRow.appendChild(filterBtn);
    btnRow.appendChild(llmBtn);
    btnRow.appendChild(runtimeBtn);
    btnRow.appendChild(hideBtn);
    panel.appendChild(header);
    panel.appendChild(logEl);
    panel.appendChild(btnRow);
    document.body.appendChild(panel);
  }

  function togglePanel() {
    if (!panel) return;
    isOpen = !isOpen;
    panel.style.display = isOpen ? "block" : "none";
    if (launcher) launcher.style.display = isOpen ? "none" : "inline-block";
  }

  async function checkAdmin() {
    try {
      const res = await fetch(`${API_BASE}/admin/ping`, { credentials: "include" });
      return res.ok;
    } catch {
      return false;
    }
  }

  async function mountIfAdmin() {
    const isAdmin = await checkAdmin();
    if (!isAdmin) {
      if (launcher) launcher.style.display = "none";
      if (panel) { panel.style.display = "none"; isOpen = false; }
      return;
    }
    if (!mounted) { buildLauncher(); buildPanel(); mounted = true; }
    else { if (launcher) launcher.style.display = isOpen ? "none" : "inline-block"; }
  }

  async function runLlmRuntimeLog(button) {
    if (!logEl) return;
    logEl.innerHTML = "";
    log("=== SON 24 SAATTEKİ GERÇEK ARAMA AI KAYITLARI ===", "#fbbf24");
    log("Önce normal arama yapın; burada gerçek sağlayıcı/model/anahtar ve yedek geçişleri görünür.", "#9ca3af");
    if (button) { button.disabled = true; button.textContent = "Yükleniyor…"; }
    try {
      const response = await fetch(`${API_BASE}/admin/llm-runtime-log`, { credentials: "include", cache: "no-store" });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.ok) { log(`Kayıtlar alınamadı: HTTP ${response.status} — ${data.error || "Bilinmeyen hata"}`, "#f87171"); return; }
      if (!data.records?.length) { log("Henüz kayıt yok. Yapay zekâ açıkken yeni bir film araması yapın.", "#fbbf24"); return; }
      for (const r of data.records) {
        const when = r.ts ? new Date(r.ts * 1000).toLocaleString("tr-TR") : "";
        const status = Number(r.ok) === 1 ? "✓ BAŞARILI" : "✗ BAŞARISIZ";
        const fallback = Number(r.was_fallback) === 1 ? "yedek geçiş" : "ana akış";
        const cache = Number(r.from_cache) === 1 ? "önbellek" : "canlı istek";
        const details = [r.provider?.toUpperCase(), r.model, `KEY_${r.key_index ?? "?"}`, `${r.latency_ms ?? "?"} ms`, r.http_status ? `HTTP ${r.http_status}` : "", `tekrar: ${r.retry_count ?? 0}`, fallback, cache, when].filter(Boolean).join(" · ");
        log(`${status} — ${details}`, Number(r.ok) === 1 ? "#34d399" : "#f87171");
      }
      log(`Toplam ${data.count} kayıt gösterildi.`, "#9ca3af");
    } catch (error) { log(`Bağlantı hatası: ${error.message}`, "#f87171"); }
    finally { if (button) { button.disabled = false; button.textContent = "Gerçek Arama Kayıtları"; } }
  }

  async function runLlmKeyTest(button) {
    if (!logEl) return;
    logEl.innerHTML = "";
    log("=== GEMINI + GROQ ANAHTAR TESTİ ===", "#34d399");
    log("Her anahtar için kısa bir gerçek API isteği gönderiliyor; anahtar değerleri gösterilmez.", "#9ca3af");
    if (button) { button.disabled = true; button.textContent = "Test ediliyor…"; }
    try {
      const response = await fetch(`${API_BASE}/admin/llm-key-test`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: "{}"
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        log(`Test isteği başarısız: HTTP ${response.status} — ${data.error || "Bilinmeyen hata"}`, "#f87171");
        return;
      }
      const labels = {
        working: "ÇALIŞIYOR",
        not_configured: "TANIMLI DEĞİL",
        invalid_key_or_permission: "ANAHTAR / YETKİ HATASI",
        quota_or_rate_limit: "KOTA / HIZ SINIRI",
        model_unavailable: "MODEL ERİŞİLEMİYOR",
        request_or_model_error: "İSTEK / MODEL HATASI",
        provider_error: "SAĞLAYICI HATASI",
        timeout: "ZAMAN AŞIMI",
        network_or_unknown_error: "AĞ / BİLİNMEYEN HATA",
        request_failed: "İSTEK BAŞARISIZ"
      };
      for (const item of (data.results || [])) {
        const name = `${item.provider.toUpperCase()} ${item.key}`;
        const status = labels[item.status] || item.status || "Bilinmiyor";
        const modelInfo = item.model ? `Model: ${item.model}` : (Array.isArray(item.modelsTried) && item.modelsTried.length ? `Denendi: ${item.modelsTried.join(" → ")}` : "");
        const details = [item.httpStatus ? `HTTP ${item.httpStatus}` : "", Number.isFinite(item.latencyMs) ? `${item.latencyMs} ms` : "", modelInfo].filter(Boolean).join(" · ");
        log(`${item.ok ? "✓" : "✗"} ${name}: ${status}${details ? ` (${details})` : ""}`, item.ok ? "#34d399" : "#f87171");
      }
      log(`SONUÇ: ${data.summary?.passed ?? 0}/${data.summary?.total ?? 6} anahtar çalışıyor.`, data.ok ? "#34d399" : "#fbbf24");
      log("Not: Her anahtar için kısa bir üretim isteği kullanıldı; sağlayıcı kullanım kotasına küçük miktarda tüketim yansıyabilir.", "#9ca3af");
    } catch (error) {
      log(`Test bağlantı hatası: ${error.message}`, "#f87171");
    } finally {
      if (button) { button.disabled = false; button.textContent = "AI Token Testi"; }
    }
  }

  async function runFullTest() {
    logEl.innerHTML = "";
    log("=== TAM TEST ===", "#60a5fa");
    log("[1] Script'ler:", "#9ca3af");
    Array.from(document.scripts).map(s => s.getAttribute("src") || "").filter(s => s && !s.startsWith("http")).forEach(s => log("  • " + s, "#9ca3af"));
    log("[2] Global değişkenler:", "#9ca3af");
    const globals = [
      ["UserUI", typeof window.UserUI === "object"],
      ["UserUI.establishAdminSession", typeof window.UserUI?.establishAdminSession === "function"],
      ["UserUI.refreshMe", typeof window.UserUI?.refreshMe === "function"],
      ["UserUI.showRatingDistribution", typeof window.UserUI?.showRatingDistribution === "function"],
      ["searchState", typeof searchState === "object"],
      ["renderFilmCard", typeof renderFilmCard === "function"],
      ["renderFilmList", typeof renderFilmList === "function"],
      ["STATIC_OPTIONS", typeof STATIC_OPTIONS === "object"],
    ];
    for (const [k, ok] of globals) log(`  ${ok ? "✓" : "✗"} ${k}`, ok ? "#34d399" : "#f87171");
    log("[3] story_dimensions slug sayısı:", "#9ca3af");
    try { const sd = STATIC_OPTIONS.story_dimensions || []; log(`  ${sd.length === 11 ? "✓" : "✗"} ${sd.length} slug (beklenen: 11)`, sd.length === 11 ? "#34d399" : "#fbbf24"); } catch (e) { log("  HATA: " + e.message, "#f87171"); }
    log("[4] Backend /health (Veritabanı):", "#9ca3af");
    try {
      const r = await fetch(`${API_BASE}/health`);
      const h = await r.json();
      log(`  HTTP ${r.status}`, r.ok ? "#34d399" : "#f87171");
      const svc = { tmdb: h.tmdb, omdb: h.omdb, tavily: h.tavily, opensubtitles: h.opensubtitles, subsource: h.subsource, subdl: h.subdl, adminToken: h.adminToken, turso: h.turso, turnstile: h.turnstile };
      for (const [k, v] of Object.entries(svc)) log(`  ${v ? "✓" : "✗"} ${k}`, v ? "#34d399" : "#f87171");
      log(`  geminiKeys: ${h.geminiKeys?.filter(Boolean).length || 0}/3`, h.geminiKeys?.some(Boolean) ? "#34d399" : "#f87171");
      log(`  groqKeys: ${h.groqKeys?.filter(Boolean).length || 0}/3`, h.groqKeys?.some(Boolean) ? "#34d399" : "#f87171");
      log(`  geminiModels: ${(h.geminiModels || []).join(", ")}`, "#9ca3af");
      log(`  groqModels: ${(h.groqModels || []).join(", ")}`, "#9ca3af");
    } catch (e) { log(`  HATA: ${e.message}`, "#f87171"); }
    log("[5] /auth/me:", "#9ca3af");
    try {
      const r = await fetch(`${API_BASE}/auth/me`, { credentials: "include" });
      const m = await r.json();
      log(`  ok=${m.ok} user=${m.username || "-"} isAdmin=${m.isAdmin || false}`, m.ok ? "#34d399" : "#fbbf24");
      log(`  permissions: ${(m.permissions || []).join(", ") || "(yok)"}`, "#9ca3af");
    } catch (e) { log(`  HATA: ${e.message}`, "#f87171"); }
    log("[6] Admin oturumu (HttpOnly cookie):", "#9ca3af");
    try {
      const r = await fetch(`${API_BASE}/admin/ping`, { credentials: "include" });
      log(`  /admin/ping HTTP ${r.status}`, r.ok ? "#34d399" : "#fbbf24");
    } catch (e) {
      log(`  HATA: ${e.message}`, "#f87171");
    }
    log("[7] Admin istatistikleri:", "#9ca3af");
    try {
      const r = await fetch(`${API_BASE}/admin/stats`, { credentials: "include" });
      if (r.ok) {
        const s = await r.json();
        log(`  LLM çağrıları (24sa): ${(s.stats || []).length} model`, "#9ca3af");
        for (const st of (s.stats || []).slice(0, 6)) log(`    ${st.provider}/${st.model}: ok=${st.ok} fail=${st.fail}`, st.fail > st.ok ? "#fbbf24" : "#34d399");
        log(`  Ölü anahtarlar: ${(s.deadKeys || []).length}`, "#9ca3af");
        for (const d of (s.deadKeys || []).slice(0, 8)) { const mins = Math.max(0, Math.ceil((d.until_ts - Date.now()/1000) / 60)); log(`    ${d.provider} #${d.key_index}${d.model ? "/"+d.model : ""} (${mins}dk kaldı)`, "#f87171"); }
      } else log(`  HTTP ${r.status}`, "#f87171");
    } catch (e) { log(`  HATA: ${e.message}`, "#f87171"); }
    log("[8] Kaynak testleri:", "#9ca3af");
    const tests = [["TMDB türler", "/tmdb/genre/movie/list?language=tr-TR"], ["TMDB popüler kişiler", "/tmdb/person/popular?language=tr-TR&page=1"], ["Static options", "/static/options"]];
    for (const [name, path] of tests) { try { const r = await fetch(`${API_BASE}${path}`); log(`  ${name}: HTTP ${r.status}`, r.ok ? "#34d399" : "#f87171"); } catch (e) { log(`  ${name}: HATA ${e.message}`, "#f87171"); } }
    log("[9] Yakın kaynak hataları:", "#9ca3af");
    const srcErrs = (window.__sourceErrors || []).slice(-10);
    if (!srcErrs.length) log("  (henüz kayıt yok)", "#9ca3af");
    else for (const e of srcErrs) log(`  ${e.movie || "?"}: ${e.source} — ${e.error}`, "#f87171");
    log("[10] Aktif filtreler:", "#9ca3af");
    try {
      const f = collectFilters();
      const active = Object.keys(f).filter(k => { const v = f[k]; if (v == null) return false; if (typeof v === "object") return (v.include?.length || v.exclude?.length || Object.keys(v).length > 0); if (typeof v === "boolean") return v; if (typeof v === "number") return v > 0 && v !== 10; return false; });
      if (!active.length) log("  (filtre yok)", "#9ca3af");
      else for (const k of active) { const v = f[k]; const desc = typeof v === "object" ? JSON.stringify(v).slice(0, 80) : String(v); log(`  • ${k}: ${desc}`, "#9ca3af"); }
    } catch (e) { log(`  HATA: ${e.message}`, "#f87171"); }
    log("=== TEST BİTTİ ===", "#60a5fa");
  }

  async function runFilterTest() {
    logEl.innerHTML = "";
    log("=== FİLTRE TESTİ ===", "#c084fc");
    const filters = collectFilters();
    log("Aktif filtreler:", "#9ca3af");
    const entries = Object.entries(filters).filter(([k, v]) => { if (v == null) return false; if (typeof v === "object") return v.include?.length || v.exclude?.length || Object.keys(v).length > 0; if (typeof v === "boolean") return v; if (typeof v === "number") return v > 0 && v !== 10; return false; });
    if (!entries.length) { log("  Filtre yok.", "#fbbf24"); return; }
    for (const [k, v] of entries) log(`  • ${k}: ${JSON.stringify(v).slice(0, 100)}`, "#9ca3af");
    log("", "#9ca3af");
    log("Küçük bir test araması yapılıyor (Inception)...", "#60a5fa");
    try {
      const res = await fetch(`${API_BASE}/research`, { method: "POST", headers: { "Content-Type": "application/json", "Accept": "text/event-stream" }, credentials: "include", body: JSON.stringify({ movies: [{ id: 27205, title: "Inception", original_title: "Inception", release_date: "2010-07-16", overview: "A thief..." }], filters, useWebResearch: false, useAI: false, refresh: false, forceAll: false }) });
      if (!res.ok) { log(`  HTTP ${res.status}`, "#f87171"); const t = await res.text(); log("  " + t.slice(0, 200), "#f87171"); return; }
      const reader = res.body.getReader(); const decoder = new TextDecoder(); let buffer = "";
      while (true) {
        const { value, done } = await reader.read(); if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const parts = buffer.split("\n\n"); buffer = parts.pop() || "";
        for (const part of parts) {
          const line = part.split("\n").find(l => l.startsWith("data: ")); if (!line) continue;
          try {
            const msg = JSON.parse(line.slice(6));
            if (msg.type === "movie") {
              const m = msg.movie;
              log(`  Film: ${m.original_title || m.title}`, "#60a5fa");
              log(`    filter_match: ${m.filter_match}`, m.filter_match ? "#34d399" : "#f87171");
              log(`    semantic_used: ${m.semantic_used} semantic_ok: ${m.semantic_ok}`, "#9ca3af");
              log(`    stage1_error: ${m.stage1_error || "(yok)"}`, m.stage1_error ? "#f87171" : "#34d399");
              if (m.filter_reasons?.length) log(`    filter_reasons: ${m.filter_reasons.join("; ")}`, "#fbbf24");
              if (m._source_errors?.length) log(`    source_errors: ${m._source_errors.map(e => `${e.source}: ${e.error}`).join("; ")}`, "#f87171");
              const fields = ["imdbRating","imdbVotes","runtime","original_language","spoken_languages","day_ratio","dialogue_density","location_count","story_locations","season","story_dimensions","color_style"];
              for (const f of fields) { const val = m[f]; const has = val != null && (Array.isArray(val) ? val.length > 0 : true); log(`    ${has ? "✓" : "✗"} ${f}: ${has ? JSON.stringify(val).slice(0, 60) : "(yok)"}`, has ? "#34d399" : "#fbbf24"); }
            } else if (msg.type === "error") log(`  SSE HATA: ${msg.message}`, "#f87171");
            else if (msg.type === "done") log("  Arama tamamlandı.", "#34d399");
          } catch {}
        }
      }
    } catch (e) { log(`  HATA: ${e.message}`, "#f87171"); }
  }

  window.__sourceErrors = window.__sourceErrors || [];

  function tryMount() {
    let attempts = 0;
    const check = setInterval(async () => {
      attempts++;
      await mountIfAdmin();
      if (mounted || attempts >= 30) clearInterval(check);
    }, 500);
  }
  function watchUserChange() {
    setInterval(async () => {
      const isAdmin = await checkAdmin();
      if (isAdmin && !mounted) await mountIfAdmin();
      else if (!isAdmin && mounted && launcher) launcher.style.display = "none";
      else if (isAdmin && mounted && launcher) launcher.style.display = isOpen ? "none" : "inline-block";
    }, 5000);
  }
  if (document.body) { tryMount(); watchUserChange(); }
  else document.addEventListener("DOMContentLoaded", () => { tryMount(); watchUserChange(); });
})();