// app-ms.js — Multi-select bileşeni.
// Dinamik arama yarış durumu ve seçilmiş dinamik seçeneklerin etiket kaybı düzeltildi.

const MS_STATE = new WeakMap();
const ALL_MS_ROOTS = new Set();

const LANG_COUNTRY_MAP = {
  en: "gb", tr: "tr", fr: "fr", de: "de", es: "es", it: "it",
  ja: "jp", ko: "kr", zh: "cn", ru: "ru", pt: "pt", ar: "sa",
  hi: "in", fa: "ir", he: "il", nl: "nl", sv: "se", no: "no",
  da: "dk", fi: "fi", pl: "pl", cs: "cz", hu: "hu", el: "gr",
  th: "th", vi: "vn", id: "id", ms: "my", tl: "ph", uk: "ua",
  ro: "ro", bg: "bg", hr: "hr", sr: "rs", sk: "sk", sl: "si",
  et: "ee", lv: "lv", lt: "lt", is: "is", ga: "ie", cy: "gb",
  eu: "es", ca: "es", gl: "es", mt: "mt", lb: "lu", af: "za",
  sw: "ke", am: "et", bn: "bd", ta: "in", te: "in", ml: "in",
  kn: "in", mr: "in", gu: "in", pa: "in", ur: "pk", ne: "np",
  si: "lk", km: "kh", lo: "la", my: "mm", ka: "ge", hy: "am",
  az: "az", kk: "kz", uz: "uz", ky: "kg", tg: "tj", tk: "tm",
  mn: "mn", bo: "cn", dz: "bt", ps: "af", ku: "tr", yi: "il",
  la: "va"
};

const FLAG_FIELDS = new Set([
  "production_countries",
  "original_language",
  "story_locations",
  "filming_locations"
]);

const dynamicSearchCache = new Map();

function debounce(fn, ms) {
  let t = null;

  const wrapped = (...args) => {
    if (t !== null) clearTimeout(t);

    t = setTimeout(() => {
      t = null;
      fn(...args);
    }, ms);
  };

  wrapped.cancel = () => {
    if (t !== null) clearTimeout(t);
    t = null;
  };

  return wrapped;
}

async function dynamicSearch(field, query, signal) {
  const q = norm(query);

  if (!q || q.length < 1) return [];

  const cacheKey = `${field}|${q}`;

  if (dynamicSearchCache.has(cacheKey)) {
    return dynamicSearchCache.get(cacheKey);
  }

  const endpoint =
    field === "company" ? "company" :
    field === "keywords" ? "keyword" :
    "person";

  try {
    const res = await fetch(
      `${API_BASE}/tmdb/search/${endpoint}?query=${encodeURIComponent(query)}&language=tr-TR`,
      {
        signal,
        credentials: "include"
      }
    );

    if (!res.ok) return [];

    const data = await res.json();

    const results = (data.results || [])
      .slice(0, 12)
      .map(r => ({
        id: r.id,
        label: r.name || r.title || "",
        profile_path: r.profile_path || null,
        known_for_department: r.known_for_department || null
      }))
      .filter(r => r.id && r.label);

    dynamicSearchCache.set(cacheKey, results);

    return results;

  } catch (e) {
    if (!signal?.aborted) {
      console.warn("dynamic search:", e.message);
    }

    return [];
  }
}

function getFlagUrl(field, opt) {
  if (!FLAG_FIELDS.has(field)) return null;

  let code = String(opt.id || "").toLowerCase();

  if (field === "original_language") {
    code = LANG_COUNTRY_MAP[code] || code;
  }

  if (/^[a-z]{2}$/.test(code)) {
    return `https://flagcdn.com/w20/${code}.png`;
  }

  return null;
}

function msInit(root) {
  if (MS_STATE.get(root)) return;

  const box = root.querySelector(".ms-box");
  const chips = root.querySelector(".ms-chips");
  const input = root.querySelector(".ms-input");
  if (input) input.maxLength = 100;
  const arrow = root.querySelector(".ms-arrow");
  const panel = root.querySelector(".ms-panel");
  const optionsEl = root.querySelector(".ms-options");
  const selectAllBtn = root.querySelector(".ms-select-all");

  if (!box || !chips || !input || !arrow || !panel || !optionsEl) {
    console.warn(
      "msInit: eksik DOM elemanı, atlandı:",
      root.dataset?.name
    );
    return;
  }

  const state = {
    selected: new Map(),
    optionLabels: new Map(),
    freeText: []
  };

  MS_STATE.set(root, state);
  ALL_MS_ROOTS.add(root);

  const name = root.dataset.name;
  const isDynamic = DYNAMIC_FIELDS.has(name);

  let options = [...(STATIC_OPTIONS[name] || [])];
  let dynamicResults = [];
  let searching = false;

  // Dinamik arama yarış kontrolü.
  let queryVersion = 0;
  let activeSearchController = null;

  // STATIC_OPTIONS güncellenirse yeni listeyi kullan.
  // Sıralama korunur, seçim durumu kaybolmaz.
  const syncStaticOptions = () => {
    const fresh = STATIC_OPTIONS[name] || [];

    if (!fresh.length) return false;

    const freshIds = new Set(
      fresh.map(o => String(o.id))
    );

    const existingIds = new Set(
      options.map(o => String(o.id))
    );

    const added = fresh.filter(
      o => !existingIds.has(String(o.id))
    );

    if (added.length > 0 || options.length !== fresh.length) {
      options = [...fresh];
      return true;
    }

    return false;
  };

  const renderOptions = () => {
    syncStaticOptions();

    const q = norm(input.value);
    let filtered;

    if (isDynamic && q && dynamicResults.length) {
      filtered = dynamicResults;
    } else if (q) {
      filtered = options.filter(
        o => norm(o.label).includes(q)
      );
    } else {
      filtered = options;
    }

    optionsEl.innerHTML = filtered.map(o => {
      const st = state.selected.get(String(o.id)) || "";

      const flagUrl = getFlagUrl(name, o);

      let avatar = "";

      if (flagUrl) {
        avatar =
          `<img class="ms-avatar" ` +
          `style="border-radius:3px;object-fit:contain;padding:2px;" ` +
          `src="${esc(flagUrl)}" alt="" ` +
          `onerror="this.style.display='none'">`;
      } else if (o.profile_path) {
        avatar =
          `<img class="ms-avatar" ` +
          `src="${esc(profileUrl(o.profile_path, "w45"))}" alt="">`;
      }

      return `
        <div class="ms-option"
             data-id="${esc(o.id)}"
             role="option"
             aria-selected="${st ? "true" : "false"}">
          ${avatar}
          <span class="ms-opt-label">${esc(o.label)}</span>
          <button type="button"
                  class="ms-check"
                  data-id="${esc(o.id)}"
                  data-state="${st}"
                  aria-pressed="${st ? "true" : "false"}">
            ${st === "include" ? "✓" : st === "exclude" ? "×" : ""}
          </button>
        </div>
      `;
    }).join("");

    if (searching) {
      optionsEl.innerHTML =
        `<div class="ms-empty" style="padding:8px 10px;font-size:0.8rem;color:var(--text-muted);">Aranıyor...</div>`;
    } else if (!filtered.length) {
      optionsEl.innerHTML =
        `<div class="ms-empty" style="padding:8px 10px;font-size:0.8rem;color:var(--text-muted);">${isDynamic ? "Aramak için yazın" : "Eşleşen seçenek yok"}</div>`;
    }
  };

  const renderChips = () => {
    const items = [];

    for (const [id, st] of state.selected) {
      const opt =
        options.find(o => String(o.id) === String(id)) ||
        dynamicResults.find(o => String(o.id) === String(id));

      const label =
        opt?.label ||
        state.optionLabels.get(String(id)) ||
        String(id);

      items.push({
        label,
        id,
        st,
        free: false
      });
    }

    for (const t of state.freeText) {
      items.push({
        label: t,
        st: "include",
        free: true
      });
    }

    chips.innerHTML = items.map(it => `
      <span class="ms-chip"
            data-state="${it.st}"
            data-label="${esc(it.label)}"
            ${it.free
              ? 'data-free="1"'
              : `data-id="${esc(it.id)}"`}>
        ${esc(it.label)}
        <button type="button"
                data-remove
                ${it.free
                  ? 'data-free="1"'
                  : `data-id="${esc(it.id)}"`}
                aria-label="Kaldır">✕</button>
      </span>
    `).join("");
  };

  const cycle = c =>
    c === "" ? "include" :
    c === "include" ? "exclude" :
    "";

  const setPanelOpen = (open) => {
    panel.classList.toggle("open", open);
    arrow.classList.toggle("open", open);
    arrow.setAttribute("aria-expanded", String(open));

    if (open) {
      syncStaticOptions();
      renderOptions();
    }
  };

  // Arama isteği yalnızca en güncel sorgu için sonuç üretebilir.
  const runDynamicSearch = debounce(async (version, query) => {
    if (!isDynamic || version !== queryVersion) return;

    const q = String(query || "").trim();

    if (!q) {
      dynamicResults = [];
      searching = false;
      renderOptions();
      return;
    }

    if (activeSearchController) {
      activeSearchController.abort();
    }

    const controller = new AbortController();
    activeSearchController = controller;

    const timeoutId = setTimeout(
      () => controller.abort(),
      8000
    );

    searching = true;
    renderOptions();

    try {
      const results = await dynamicSearch(
        name,
        q,
        controller.signal
      );

      // Daha yeni bir arama başladıysa eski sonucu kullanma.
      if (
        version !== queryVersion ||
        controller.signal.aborted
      ) {
        return;
      }

      dynamicResults = results;

    } catch (e) {
      if (!controller.signal.aborted) {
        console.warn("dynamic search:", e.message);
      }

      if (version === queryVersion) {
        dynamicResults = [];
      }

    } finally {
      clearTimeout(timeoutId);

      if (activeSearchController === controller) {
        activeSearchController = null;
      }

      if (version === queryVersion) {
        searching = false;
        renderOptions();
        renderChips();
      }
    }
  }, 300);

  // Her yeni sorguda önceki sorgunun geçerliliğini anında bitir.
  const scheduleDynamicSearch = () => {
    if (!isDynamic) return;

    queryVersion++;

    const q = input.value.trim();

    if (!q) {
      runDynamicSearch.cancel();

      if (activeSearchController) {
        activeSearchController.abort();
      }

      activeSearchController = null;
      dynamicResults = [];
      searching = false;

      renderOptions();
      renderChips();

      return;
    }

    runDynamicSearch(queryVersion, q);
  };

  optionsEl.addEventListener("click", async (e) => {
    const btn = e.target.closest(".ms-check");
    if (!btn) return;
    e.stopPropagation();

    let id = String(btn.dataset.id);
    let opt = [...dynamicResults, ...options].find(o => String(o.id) === id);

    // Yerel hazır isimlerin gerçek TMDB ID'si yoktur. Yalnızca seçilince tekil arama yapılır.
    if (isDynamic && id.startsWith("name:")) {
      const label = String(opt?.label || "").trim();
      if (!label) return;
      btn.disabled = true;
      try {
        const matches = await dynamicSearch(name, label, undefined);
        const normalize = value => String(value || "").normalize("NFKD")
          .replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("tr")
          .replace(/[’']/g, "").replace(/\s+/g, " ").trim();
        const expected = name === "director" ? "Directing" : name === "writers" ? "Writing" : "Acting";
        const exact = matches.find(item => normalize(item.label) === normalize(label) &&
          (name === "cast" || item.known_for_department === expected));
        if (!exact || !Number.isFinite(Number(exact.id))) {
          optionsEl.innerHTML = `<div class="ms-empty">“${esc(label)}” için TMDB kişi kaydı doğrulanamadı. İsmi arama kutusuna yazarak deneyebilirsin.</div>`;
          return;
        }
        id = String(exact.id);
        opt = exact;
      } catch (err) {
        console.warn("Kişi ID çözümleme:", err);
        return;
      } finally {
        btn.disabled = false;
      }
    }

    if (opt?.label) state.optionLabels.set(id, opt.label);
    const next = cycle(state.selected.get(id) || "");
    if (next) state.selected.set(id, next);
    else { state.selected.delete(id); state.optionLabels.delete(id); }
    renderOptions();
    renderChips();
  });

  chips.addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-remove]");

    if (!btn) return;

    if (btn.dataset.free) {
      const label =
        btn.closest(".ms-chip").dataset.label || "";

      state.freeText = state.freeText.filter(
        t => t !== label && t !== "!" + label
      );

    } else {
      const id = String(btn.dataset.id);

      state.selected.delete(id);
      state.optionLabels.delete(id);
    }

    renderOptions();
    renderChips();
  });

  selectAllBtn?.addEventListener("click", (e) => {
    e.stopPropagation();

    const next = cycle(
      selectAllBtn.dataset.state || ""
    );

    selectAllBtn.dataset.state = next;

    selectAllBtn.textContent =
      next === "include" ? "Tümünü seç ✓" :
      next === "exclude" ? "Tümünü seç ×" :
      "Tümünü seç";

    if (!next) {
      state.selected.clear();
      state.optionLabels.clear();

    } else {
      for (const o of options) {
        const id = String(o.id);

        state.selected.set(id, next);

        if (o.label) {
          state.optionLabels.set(id, o.label);
        }
      }
    }

    renderOptions();
    renderChips();
  });

  arrow.addEventListener("click", (e) => {
    e.stopPropagation();

    syncStaticOptions();
    renderOptions();

    setPanelOpen(!panel.classList.contains("open"));

    if (isDynamic && input.value.trim()) {
      scheduleDynamicSearch();
    }
  });

  box.addEventListener("click", (e) => {
    if (e.target.closest(".ms-arrow")) return;

    if (
      e.target === input ||
      !e.target.closest(".ms-chip")
    ) {
      syncStaticOptions();
      renderOptions();

      if (!panel.classList.contains("open")) {
        setPanelOpen(true);
      }
    }

    input.focus();

    if (isDynamic) {
      scheduleDynamicSearch();
    }
  });

  input.addEventListener("input", () => {
    renderOptions();
    scheduleDynamicSearch();
  });

  input.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      setPanelOpen(false);
      return;
    }

    if (e.key !== "Enter" && e.key !== ",") return;

    e.preventDefault();

    const raw = input.value.trim();

    if (!raw) return;

    const parts = raw.split(";");

    const inc = (parts[0] || "")
      .split(",")
      .map(t => t.trim())
      .filter(Boolean);

    const exc = (parts[1] || "")
      .split(",")
      .map(t => t.trim())
      .filter(Boolean);

    const pool = isDynamic
      ? [...options, ...dynamicResults]
      : options;

    for (const tok of inc) {
      const opt = pool.find(
        o => norm(o.label) === norm(tok)
      );

      if (opt) {
        const id = String(opt.id);

        state.selected.set(id, "include");
        state.optionLabels.set(id, opt.label);

        if (!options.find(o => String(o.id) === id)) {
          options.push(opt);
        }

      } else if (!state.freeText.includes(tok)) {
        state.freeText.push(tok);
      }
    }

    for (const tok of exc) {
      const opt = pool.find(
        o => norm(o.label) === norm(tok)
      );

      if (opt) {
        const id = String(opt.id);

        state.selected.set(id, "exclude");
        state.optionLabels.set(id, opt.label);

        if (!options.find(o => String(o.id) === id)) {
          options.push(opt);
        }

      } else if (!state.freeText.includes("!" + tok)) {
        state.freeText.push("!" + tok);
      }
    }

    input.value = "";

    scheduleDynamicSearch();

    renderOptions();
    renderChips();
  });

  document.addEventListener("click", (e) => {
    if (!root.contains(e.target)) {
      setPanelOpen(false);
    }
  });

  renderOptions();
  renderChips();
}

// Dışarıdan çağrılabilir:
// STATIC_OPTIONS güncellendiğinde açık dropdown'ları yeniler.
function refreshAllMSOptions() {
  for (const root of ALL_MS_ROOTS) {
    try {
      if (root.isConnected) {
        const input = root.querySelector(".ms-input");
        const panel = root.querySelector(".ms-panel");

        if (panel?.classList.contains("open") && input) {
          input.dispatchEvent(
            new Event("input", { bubbles: true })
          );
        }
      }
    } catch (e) {
      // Diğer dropdown'ların güncellenmesini engelleme.
    }
  }
}

function msGetValues(root) {
  const st = MS_STATE.get(root);

  if (!st) {
    return {
      include: [],
      exclude: []
    };
  }

  const name = root.dataset.name;
  const options = STATIC_OPTIONS[name] || [];

  const include = [];
  const exclude = [];

  for (const [id, s] of st.selected) {
    const opt = options.find(
      o => String(o.id) === id
    );

    const label =
      opt?.label ||
      st.optionLabels?.get(id) ||
      id;

    if (s === "include") {
      include.push({ id, label });
    } else if (s === "exclude") {
      exclude.push({ id, label });
    }
  }

  for (const t of st.freeText) {
    const trimmed = t.trim();

    if (trimmed.startsWith("!")) {
      exclude.push({
        id: null,
        label: trimmed.slice(1).trim()
      });

    } else if (trimmed) {
      include.push({
        id: null,
        label: trimmed
      });
    }
  }

  return {
    include,
    exclude
  };
}

function syncRatioLabels() {
  const pairs = [
    ["dayRatio", "gündüz", "gece"],
    ["outdoorRatio", "dış mekân", "iç mekân"],
    ["dialogueDensity", "yoğun konuşma", "sessiz"]
  ];

  for (const [id, primaryLabel, oppositeLabel] of pairs) {
    const el = document.getElementById(id);

    if (!el) continue;

    const v = Number(el.value);
    const complement = 100 - v;

    const val = document.getElementById("val-" + id);
    const lbl = document.getElementById("lbl-" + id);

    if (val) {
      val.textContent = `%${v}`;
    }

    if (lbl) {
      if (v === 0 || v === 100) {
        lbl.textContent =
          `tamamen ${v === 100 ? primaryLabel : oppositeLabel} (mutlak)`;
      } else {
        lbl.textContent =
          `en az %${v} ${primaryLabel}, en çok %${complement} ${oppositeLabel}`;
      }
    }
  }
}

function bindRatioToggles() {
  const map = {
    enableLight: "dayRatio",
    enablePlace: "outdoorRatio",
    enableDialogue: "dialogueDensity"
  };

  for (const [enId, sliderId] of Object.entries(map)) {
    const en = document.getElementById(enId);
    const sl = document.getElementById(sliderId);

    if (!en || !sl) continue;

    en.addEventListener("change", () => {
      sl.disabled = !en.checked;
      syncRatioLabels();
    });

    sl.addEventListener("input", syncRatioLabels);

    sl.disabled = !en.checked;
  }

  syncRatioLabels();
}
