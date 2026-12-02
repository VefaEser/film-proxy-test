// tavily-manager.js
// Tavily multi-key scheduler for the Kestik / film-proxy backend (ESM, Node 22).
//
// Usage from sources.js:
//   import { createTavilyManager } from "./tavily-manager.js";
//   const tavilyManager = createTavilyManager();
//   async function tavily(env, query, outerSignal) {
//     return tavilyManager.search(env, query, { signal: outerSignal });
//   }
//
// Keys are read ONLY from backend environment variables:
//   TAVILY_API_KEY, TAVILY_API_KEY_2, TAVILY_API_KEY_3
//
// Important: state is shared by requests handled by the same warm Vercel
// function instance. For a strict account-wide RPM guarantee across multiple
// Vercel instances, replace the in-memory state adapter with an atomic shared
// limiter (e.g. Redis); this module deliberately does not pretend process-local
// counters are globally distributed.

const DEFAULTS = Object.freeze({
  endpoint: "https://api.tavily.com/search",
  timeoutMs: 20_000,
  // Conservative default for development keys (Tavily documents 100 RPM
  // development / 1,000 RPM production for Search). Override only after
  // confirming the key type and account-specific limits.
  maxRequestsPerMinutePerKey: 80,
  minIntervalMsPerKey: 750,
  maxAttemptsPerQuery: 3,
  baseBackoffMs: 1_000,
  maxBackoffMs: 30_000,
  rateLimitFallbackMs: 60_000,
  authCooldownMs: 60 * 60_000,
  quotaCooldownMs: 6 * 60 * 60_000,
  maxResults: 5,
  searchDepth: "basic",
  includeAnswer: false,
  includeRawContent: false,
  maxContentChars: 1_800,
  maxParallelQueries: 3,
});

const sleep = (ms, signal) => new Promise((resolve, reject) => {
  if (signal?.aborted) return reject(signal.reason || new Error("Aborted"));
  const onAbort = () => {
    clearTimeout(timer);
    signal?.removeEventListener("abort", onAbort);
    reject(signal.reason || new Error("Aborted"));
  };
  const timer = setTimeout(() => {
    signal?.removeEventListener("abort", onAbort);
    resolve();
  }, Math.max(0, ms));
  signal?.addEventListener("abort", onAbort, { once: true });
});

function retryAfterMs(response) {
  const raw = response?.headers?.get?.("retry-after");
  if (!raw) return 0;
  const seconds = Number(raw);
  if (Number.isFinite(seconds) && seconds >= 0) return Math.ceil(seconds * 1000);
  const date = Date.parse(raw);
  return Number.isFinite(date) ? Math.max(0, date - Date.now()) : 0;
}

function isQuotaExhaustion(status, bodyText) {
  const s = String(bodyText || "").toLowerCase();
  return status === 402 ||
    ((status === 429 || status === 403) &&
      /(credit|credits|monthly usage|usage limit|quota.*(exhaust|exceed)|limit.*(exhaust|exceed))/i.test(s));
}

function parseErrorMessage(bodyText, status) {
  try {
    const data = JSON.parse(bodyText);
    return String(data?.detail || data?.error || data?.message || `HTTP ${status}`).slice(0, 500);
  } catch {
    return String(bodyText || `HTTP ${status}`).slice(0, 500);
  }
}

function makeAbortSignal(externalSignal, timeoutMs) {
  const timeoutSignal = AbortSignal.timeout(timeoutMs);
  return externalSignal ? AbortSignal.any([externalSignal, timeoutSignal]) : timeoutSignal;
}

function normalizeResults(data, maxContentChars) {
  return (Array.isArray(data?.results) ? data.results : []).map((item) => ({
    title: item?.title || "",
    url: item?.url || "",
    content: String(item?.content || "").slice(0, maxContentChars),
    score: Number(item?.score || 0),
  })).filter((item) => item.url);
}

function dedupeResults(results) {
  const seen = new Set();
  const out = [];
  for (const item of results) {
    const key = String(item.url || "").trim().replace(/#.*$/, "").replace(/\/$/, "").toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out.sort((a, b) => (b.score || 0) - (a.score || 0));
}

export function createTavilyManager(overrides = {}) {
  const cfg = { ...DEFAULTS, ...overrides };
  const states = new Map();
  let cursor = 0;

  function readKeys(env) {
    return [
      env?.TAVILY_API_KEY,
      env?.TAVILY_API_KEY_2,
      env?.TAVILY_API_KEY_3,
    ].map((value, index) => ({
      id: `tavily_${index + 1}`,
      key: typeof value === "string" ? value.trim() : "",
    })).filter((item) => item.key);
  }

  function stateFor(id) {
    if (!states.has(id)) {
      states.set(id, {
        nextAllowedAt: 0,
        cooldownUntil: 0,
        lastUsedAt: 0,
        windowStartedAt: Date.now(),
        windowCount: 0,
        consecutiveErrors: 0,
        inFlight: 0,
        disabledReason: "",
      });
    }
    return states.get(id);
  }

  function rotate(items) {
    if (items.length < 2) return items;
    const start = cursor++ % items.length;
    return [...items.slice(start), ...items.slice(0, start)];
  }

  function availableOrder(keys) {
    const now = Date.now();
    const ordered = rotate(keys).map((item) => ({ ...item, state: stateFor(item.id) }));
    const ready = [];
    const cooling = [];
    for (const item of ordered) {
      const s = item.state;
      if (s.windowStartedAt + 60_000 <= now) {
        s.windowStartedAt = now;
        s.windowCount = 0;
      }
      if (s.cooldownUntil <= now &&
          s.nextAllowedAt <= now &&
          s.windowCount < cfg.maxRequestsPerMinutePerKey) ready.push(item);
      else cooling.push(item);
    }
    return { ready, cooling };
  }

  async function reserveSlot(item, signal) {
    const s = item.state;
    for (;;) {
      if (signal?.aborted) throw signal.reason || new Error("Aborted");
      const now = Date.now();
      if (s.windowStartedAt + 60_000 <= now) {
        s.windowStartedAt = now;
        s.windowCount = 0;
      }
      const waitUntil = Math.max(
        s.cooldownUntil,
        s.nextAllowedAt,
        s.windowCount >= cfg.maxRequestsPerMinutePerKey ? s.windowStartedAt + 60_000 : 0,
      );
      if (waitUntil <= now) {
        s.windowCount += 1;
        s.nextAllowedAt = now + cfg.minIntervalMsPerKey;
        s.lastUsedAt = now;
        s.inFlight += 1;
        return;
      }
      await sleep(Math.min(waitUntil - now, 5_000), signal);
    }
  }

  function markFailure(item, kind, waitMs = 0) {
    const s = item.state;
    s.consecutiveErrors += 1;
    s.disabledReason = kind;
    const fallback = Math.min(cfg.maxBackoffMs, cfg.baseBackoffMs * (2 ** Math.max(0, s.consecutiveErrors - 1)));
    if (kind === "rate_limit") {
      s.cooldownUntil = Date.now() + Math.max(waitMs || cfg.rateLimitFallbackMs, cfg.minIntervalMsPerKey);
    } else if (kind === "quota_exhausted") {
      s.cooldownUntil = Date.now() + cfg.quotaCooldownMs;
    } else if (kind === "auth") {
      s.cooldownUntil = Date.now() + cfg.authCooldownMs;
    } else {
      s.cooldownUntil = Date.now() + Math.max(waitMs, fallback);
    }
  }

  function markSuccess(item) {
    item.state.consecutiveErrors = 0;
    item.state.disabledReason = "";
  }

  async function requestWithKey(item, query, options) {
    await reserveSlot(item, options.signal);
    try {
      const response = await fetch(cfg.endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          api_key: item.key,
          query,
          search_depth: options.searchDepth || cfg.searchDepth,
          max_results: options.maxResults || cfg.maxResults,
          include_answer: options.includeAnswer ?? cfg.includeAnswer,
          include_raw_content: options.includeRawContent ?? cfg.includeRawContent,
          ...(options.topic ? { topic: options.topic } : {}),
          ...(options.timeRange ? { time_range: options.timeRange } : {}),
          ...(options.includeDomains ? { include_domains: options.includeDomains } : {}),
          ...(options.excludeDomains ? { exclude_domains: options.excludeDomains } : {}),
        }),
        signal: makeAbortSignal(options.signal, options.timeoutMs || cfg.timeoutMs),
      });

      const bodyText = await response.text();
      if (!response.ok) {
        const message = parseErrorMessage(bodyText, response.status);
        const error = new Error(`Tavily ${response.status}: ${message}`);
        error.status = response.status;
        error.retryAfterMs = retryAfterMs(response);
        error.quotaExhausted = isQuotaExhaustion(response.status, bodyText);
        throw error;
      }

      let data;
      try { data = JSON.parse(bodyText); }
      catch { throw new Error("Tavily geçersiz JSON yanıtı döndürdü."); }

      markSuccess(item);
      return {
        results: normalizeResults(data, cfg.maxContentChars),
        answer: data?.answer || "",
        responseTime: data?.response_time ?? null,
        requestId: data?.request_id || null,
        keyId: item.id,
      };
    } catch (error) {
      if (options.signal?.aborted) throw error;
      if (error?.status === 429) {
        markFailure(item, error.quotaExhausted ? "quota_exhausted" : "rate_limit", error.retryAfterMs);
      } else if (error?.status === 401 || error?.status === 403) {
        markFailure(item, error.quotaExhausted ? "quota_exhausted" : "auth");
      } else {
        markFailure(item, "transient");
      }
      throw error;
    } finally {
      item.state.inFlight = Math.max(0, item.state.inFlight - 1);
    }
  }

  async function search(env, query, options = {}) {
    const q = String(query || "").trim();
    if (!q) return { results: [], warning: "Tavily sorgusu boş." };

    const keys = readKeys(env);
    if (!keys.length) {
      return { results: [], warning: "TAVILY_API_KEY, TAVILY_API_KEY_2 veya TAVILY_API_KEY_3 ayarlanmamış." };
    }

    const maxAttempts = Math.max(1, Math.min(keys.length, options.maxAttempts || cfg.maxAttemptsPerQuery));
    const tried = new Set();
    const errors = [];
    let attempt = 0;
    let lastEmptyResult = null;

    while (attempt < maxAttempts) {
      if (options.signal?.aborted) throw options.signal.reason || new Error("Aborted");
      const { ready, cooling } = availableOrder(keys);
      let candidate = ready.find((item) => !tried.has(item.id));

      if (!candidate) {
        // If every key is cooling, try an unused key after its cooldown only
        // when the caller's total time budget can accommodate the wait.
        const unusedCooling = cooling.find((item) => !tried.has(item.id));
        if (unusedCooling && attempt < maxAttempts - 1) {
          const waitMs = Math.max(0, unusedCooling.state.cooldownUntil - Date.now());
          if (waitMs > (options.maxWaitMs ?? cfg.timeoutMs)) break;
          await sleep(Math.min(waitMs, options.maxWaitMs ?? cfg.timeoutMs), options.signal);
          continue;
        }
        break;
      }

      tried.add(candidate.id);
      attempt += 1;
      try {
        const result = await requestWithKey(candidate, q, options);
        if (!result.results.length && options.retryEmptyResults && attempt < maxAttempts) {
          lastEmptyResult = result;
          continue;
        }
        return {
          ...result,
          attempts: attempt,
          keysTried: [...tried],
        };
      } catch (error) {
        errors.push({ keyId: candidate.id, status: error.status || 0, message: error.message });
        const retryable = ![400, 401, 403, 404, 422].includes(error.status) || error.quotaExhausted;
        if (!retryable) break;
      }
    }

    if (lastEmptyResult) {
      return { ...lastEmptyResult, attempts: attempt, keysTried: [...tried], emptyResultFallback: true };
    }
    if (lastEmptyResult) {
      return { ...lastEmptyResult, attempts: attempt, keysTried: [...tried], emptyResultFallback: true };
    }
    const rateLimited = errors.some((e) => e.status === 429);
    const quota = errors.some((e) => /credit|quota|usage limit/i.test(e.message));
    const err = new Error(
      errors.length
        ? `Tavily araması başarısız. Denenen anahtar: ${[...tried].join(", ")}. Son hata: ${errors.at(-1).message}`
        : "Tavily için kullanılabilir anahtar yok; anahtarlar rate-limit/kota beklemesinde."
    );
    err.code = quota ? "TAVILY_CREDITS_EXHAUSTED" : rateLimited ? "TAVILY_RATE_LIMITED" : "TAVILY_UNAVAILABLE";
    err.details = errors;
    throw err;
  }

  async function searchMany(env, queries, options = {}) {
    const list = [...new Set((Array.isArray(queries) ? queries : []).map((q) => String(q || "").trim()).filter(Boolean))];
    if (!list.length) return { results: [], queries: [], warning: "Tavily sorgu listesi boş." };

    const parallel = Math.max(1, Math.min(cfg.maxParallelQueries, options.maxParallelQueries || cfg.maxParallelQueries));
    const resultsByIndex = new Array(list.length);
    let next = 0;

    async function worker() {
      while (next < list.length) {
        const index = next++;
        try {
          resultsByIndex[index] = await search(env, list[index], options);
        } catch (error) {
          resultsByIndex[index] = { results: [], error: error.message, code: error.code || "TAVILY_ERROR" };
        }
      }
    }

    await Promise.all(Array.from({ length: Math.min(parallel, list.length) }, () => worker()));
    const merged = dedupeResults(resultsByIndex.flatMap((item) => item?.results || []));
    return {
      results: merged,
      queries: resultsByIndex.map((item, index) => ({
        query: list[index],
        resultCount: item?.results?.length || 0,
        keyId: item?.keyId || null,
        attempts: item?.attempts || 0,
        error: item?.error || null,
      })),
      failedQueries: resultsByIndex.flatMap((item, index) => item?.error ? [{
        query: list[index], error: item.error, code: item.code,
      }] : []),
    };
  }

  function getStats(env) {
    if (env) {
      for (const item of readKeys(env)) stateFor(item.id);
    }
    const now = Date.now();
    return [...states.entries()].map(([keyId, s]) => ({
      keyId,
      cooldownMsRemaining: Math.max(0, s.cooldownUntil - now),
      nextSlotMs: Math.max(0, s.nextAllowedAt - now),
      requestsInCurrentMinute: s.windowCount,
      inFlight: s.inFlight,
      consecutiveErrors: s.consecutiveErrors,
      disabledReason: s.disabledReason || null,
    }));
  }

  return Object.freeze({ search, searchMany, getStats });
}

export default createTavilyManager;
