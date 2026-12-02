import SETTINGS from "./settings.js";
// cors.js — Test/canlı HF ve Vercel siteleri için merkezi CORS.
// Cookie tabanlı oturumlarda wildcard kullanılmaz.

const ALLOWED_ORIGINS = new Set(SETTINGS.cors.allowedOrigins);

const BASE_CORS_HEADERS = {
  "Access-Control-Allow-Methods": SETTINGS.cors.allowMethods.join(","),
  "Access-Control-Allow-Headers": SETTINGS.cors.allowHeaders.join(","),
  "Access-Control-Max-Age": String(SETTINGS.cors.maxAgeSeconds),
  "Vary": "Origin"
};

export function corsHeaders(request) {
  const origin = request?.headers?.get?.("Origin") || "";
  const headers = { ...BASE_CORS_HEADERS };

  if (ALLOWED_ORIGINS.has(origin)) {
    headers["Access-Control-Allow-Origin"] = origin;
    if (SETTINGS.cors.credentials) if (SETTINGS.cors.credentials) headers["Access-Control-Allow-Credentials"] = "true";
  }

  return headers;
}
