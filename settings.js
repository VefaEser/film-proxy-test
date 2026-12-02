// settings.js — Film Keşif Motoru backend merkezi çalışma ayarları.
// Kaynak: 02.12.2026 tarihli tarama ZIP'indeki mevcut backend dosyaları.
// Bu dosya tek başına ayarları TANIMLAR; mevcut modüllerin bu dosyayı
// import etmesi ayrı entegrasyon adımıdır. İlk değerler mevcut davranışı korur.
// API anahtarı, token, parola, DB URL veya başka bir secret burada tutulmaz.

const SETTINGS = {
  meta: {
    configVersion: 1,
    defaultsPreserveCurrentBehavior: true,
    sourceSnapshot: "2026-12-02",
    scope: "report-derived settings; unresolved literal audit remains",
  },

  security: {
    auth: {
      pbkdf2Iterations: 100000,
      sessionTtlSeconds: 30 * 86400,
      recoveryTokenTtlSeconds: 900,
      maxFailedLoginAttempts: 15,
      failedLoginLockSeconds: 900,
    },

  },

  cors: {
    allowedOrigins: [
      "https://vefaeser-kestik.static.hf.space",
      "https://film-proxy.vercel.app",
      "https://vefaeser.github.io",
      "https://vefaeser-kestiktest.static.hf.space",
      "https://film-proxy-test.vercel.app",
    ],
    allowMethods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allowHeaders: ["Content-Type", "Authorization"],
    maxAgeSeconds: 86400,
    credentials: true,
    allowWildcardWithCredentials: false,
  },

  social: {
    contactAdminRateLimit: { windowSeconds: 3600, maxRequests: 5 },
    messagesRateLimit: { windowSeconds: 3600, maxRequests: 20 },
    commentsListMaxItems: 100,
    messagesListMaxItems: 100,
  },

  llm: {
    gemini: {
      modelChain: [
        "gemini-3.8-flash",
        "gemini-3.7-flash",
        "gemini-3.6-flash",
        "gemini-3.5-flash-lite",
        "gemini-3.1-flash-lite",
      ],
      defaultModel: "gemini-3.8-flash",
      liteMinGapMs: 4000,
      standardMinGapMs: 12000,
      streamTimeoutMs: 25000,
    },
    groq: {
      modelChain: ["openai/gpt-oss-120b", "openai/gpt-oss-20b"],
      defaultModel: "openai/gpt-oss-120b",
      tpmBudget: 7000,
      shortPromptThresholdChars: 2500,
    },
    deadlineMs: 60000,
    geminiBudgetRatio: 0.6,
    rpmSoftCheckCacheTtlMs: 5000,
    retry: {
      strategy: "exponential",
      formula: "min(maxDelayMs, baseDelayMs * attempt)",
      baseDelayMs: 200,
      maxDelayMs: 1000,
      rateLimitDelayMs: 0,
      invalidRequestDelayMs: 0,
      retryAfterFallbackMs: 60000,
    },
    tokenEstimateCharsPerToken: 4,
    templateCacheTtlMs: 60000,
  },

  research: {
    filmMapMaxItems: 3,
    stage2MaxGroups: 3,
    enrichmentConcurrency: 4,
    subtitleDensityMaxMoviesPerRun: 5,
    aiInstructionMaxChars: 300,
    numericBounds: {
      day_ratio: { min: 0, max: 100 },
      night_ratio: { min: 0, max: 100 },
      indoor_ratio: { min: 0, max: 100 },
      dialogue_density: { min: 0, max: 100 },
      dialogue_density_subtitle: { min: 0, max: 100 },
      location_count: { min: 1, max: 100 },
    },
    evidence: {
      minimumVisualSamples: 8,
      minimumCoverage: 0.55,
      numericFieldConfidence: 0.55,
      styleFieldConfidence: 0.6,
      visualTextConflictDifference: 25,
      sourceConfidence: {
        STATIC: 0.95,
        WIKIDATA: 0.9,
        SUBTITLES: 0.9,
        LLM: 0.7,
      },
    },
    payload: {
      overviewMaxChars: 400,
      stage1OverviewMaxChars: 300,
      genresMaxItems: 10,
      directorMaxItems: 3,
      castMaxItems: 3,
      productionCountriesMaxItems: 5,
      keywordsMaxItems: 12,
      staleDeterministicFieldsMaxItems: 6,
      stage2bFieldsMaxItems: 6,
      reasonMaxChars: 200,
      errorMessageMaxChars: 200,
    },
  },

  sources: {
    defaultFetchTimeoutMs: 18000,
    providerTimeoutMs: {
      tmdb: 18000,
      omdb: 18000,
      tavily: 20000,
      filmMap: 10000,
      metaTakeSearch: 10000,
      metaTakeFilm: 10000,
      metaTakeLocations: 10000,
      wikidata: 18000,
      wikidataImages: 18000,
      openSubtitlesSearch: 15000,
      openSubtitlesLogin: 10000,
      openSubtitlesDownload: 15000,
      openSubtitlesFile: 15000,
      subSourceSearch: 15000,
      subSourceFile: 15000,
      subDlSearch: 15000,
      subDlFile: 15000,
      crawlora: 20000,
      visualImageFetch: 15000,
      visualGemini: 25000,
      visualGroq: 25000,
    },
    retryAfterFallbackMs: 60000,
    tavily: {
      endpoint: "https://api.tavily.com/search",
      timeoutMs: 20000,
      // Conservative per-key soft cap. Confirm each Tavily account's plan
      // before raising this value; process-local limits are not global across Vercel instances.
      maxRequestsPerMinutePerKey: 80,
      minIntervalMsPerKey: 750,
      maxAttemptsPerQuery: 3,
      baseBackoffMs: 1000,
      maxBackoffMs: 30000,
      rateLimitFallbackMs: 60000,
      authCooldownMs: 3600000,
      quotaCooldownMs: 21600000,
      maxResults: 5,
      searchDepth: "basic",
      maxContentChars: 1800,
      maxParallelQueries: 3,
    },
    keyCooldownMs: {
      tmdbUnauthorized: 86400000,
      omdbUnauthorized: 3600000,
      tavilyUnauthorized: 3600000,
    },
    queryLimits: {
      tavilyMaxResults: 5,
      filmMapLocations: 100,
      metaTakeLocations: 100,
      wikidataInitialImages: 30,
      wikidataBatchRows: 300,
    },

    userAgent: "FilmKesifMotoru/1.0 (https://github.com/VefaEser/film-proxy; contact:vefaeser@ornitonerenk.com)",
  },

  cache: {
    verdictTtlSeconds: 86400,
    omdbMemory: { ttlMs: 5 * 60 * 1000, maxEntries: 100 },
    crawloraImages: { ttlMs: 6 * 60 * 60 * 1000 },
    visualSamples: { ttlSeconds: 6 * 60 * 60 },
    userRatingStats: { ttlMs: 60 * 1000 },
    geminiRpmSoftCheck: { ttlMs: 5000 },
    llmTemplate: { ttlMs: 60000 },

  },

  visualAnalysis: {
    geminiModelChainSource: "llm.gemini.modelChain",
    groqVisionModel: "qwen/qwen3.8-27b",
    groqImagesPerRequest: 3,
    maxSamples: 20,
    maxImageBytes: 4 * 1024 * 1024,
    maxTotalBytes: 8 * 1024 *  1024,
    minimumEvidenceSamples: 8,
    minimumCoverage: 0.55,
    numericFieldConfidence: 0.55,
    styleFieldConfidence: 0.6,
    visualTextConflictDifference: 25,
    geminiMaxAttempts: 18,
    geminiDeadlineMs: 160000,
    geminiMaxOutputTokens: 2600,
    groqMaxOutputTokens: 2200,
  },

  subtitles: {
    minimumTextChars: 500,
    charsPerMinuteAt100Percent: 1000,
    archiveMaxBytes: 25 * 1024 * 1024,
    textMaxBytes: 20 * 1024 * 1024,
    supportedExtensions: [".srt", ".vtt", ".ass", ".ssa", ".txt"],
    providerTimeouts: {
      openSubtitlesSearchMs: 15000,
      openSubtitlesLoginMs: 10000,
      openSubtitlesDownloadMs: 15000,
      openSubtitlesFileMs: 15000,
      subSourceSearchMs: 15000,
      subSourceFileMs: 15000,
      subDlSearchMs: 15000,
      subDlFileMs: 15000,
    },
  },

  retention: {
    fieldDays: {
      tmdb: 90,
      llm: 90,
      omdb: 7,
      wikidata: 90,
      subtitles: 90,
      filmmap: 90,
      metatake: 90,
      commons: 90,
      tavily: 30,
    },
    fieldOverridesDays: {
      watch_providers: 3,
    },
  },

  limits: {
    thumbnailMaxBytes: 20 * 1024,
    pagination: { defaultPageSize: 10, minPageSize: 10, maxPageSize: 100, pageSizeStep: 10 },
    filterDefaults: { minImdbVotes: 100 },
    request: {
      // Backend safety caps; frontend values cannot override these.
      maxBodyBytes: 20 * 1024 * 1024,
      maxBatchItems: 100,
    },
  },

  integrations: {
    tmdbBaseUrl: "https://api.themoviedb.org/3",
    groqBaseUrl: "https://api.groq.com/openai/v1",
    geminiBaseUrl: "https://generativelanguage.googleapis.com/v1beta",
    crawloraImagesUrl: "https://api.crawlora.net/api/v1/imdb/title/images",
    metatakeBaseUrl: "https://metatake.net/api/v1",
    openSubtitlesBaseUrl: "https://api.opensubtitles.com/api/v1",
    subSourceBaseUrl: "https://api.subsource.net/api/v1",
    subDlBaseUrl: "https://api.subdl.com/api/v1",
    subDlDownloadBaseUrl: "https://dl.subdl.com",
    wikidataSparqlUrl: "https://query.wikidata.org/sparql",
  },
};

function deepFreeze(value) {
  if (!value || typeof value !== "object" || Object.isFrozen(value)) return value;
  Object.freeze(value);
  for (const child of Object.values(value)) deepFreeze(child);
  return value;
}

export { SETTINGS };
export default deepFreeze(SETTINGS);
