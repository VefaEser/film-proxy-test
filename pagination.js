import SETTINGS from "./settings.js";

export function normalizePageSize(value, fallback = SETTINGS.limits.pagination.defaultPageSize) {
  const n = Number.parseInt(value, 10);

  if (
    !Number.isInteger(n) ||
    n < SETTINGS.limits.pagination.minPageSize ||
    n > SETTINGS.limits.pagination.maxPageSize ||
    n % SETTINGS.limits.pagination.pageSizeStep !== 0
  ) {
    return fallback;
  }

  return n;
}
