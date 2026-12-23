const PROTECTED_PREFIXES = [
  "/courses/",
  "/homework/",
  "/english/",
  "/reading/",
  "/reading-speed/",
  "/conformity/",
  "/texts/",
  "/reading-by-algorithm/",
  "/online-trainers/",
];

const PROTECTED_FILES = new Set([
  "/motivational-trainer.html",
  "/memory.html",
  "/emotional-intelligence.html",
]);

export function isProtectedLegacyPath(urlPath) {
  if (!urlPath || typeof urlPath !== "string") return false;
  if (urlPath.startsWith("/api") || urlPath.startsWith("/portal")) return false;
  if (PROTECTED_FILES.has(urlPath)) return true;
  return PROTECTED_PREFIXES.some((prefix) => urlPath.startsWith(prefix));
}

export function isProtectedLessonHtml(urlPath) {
  return typeof urlPath === "string" && /\.html?$/i.test(urlPath) && isProtectedLegacyPath(urlPath);
}

export function resolveLegacyRequestPath(reqPath, hintedPath) {
  if (isProtectedLegacyPath(reqPath)) return reqPath;
  if (reqPath !== "/api/index" && reqPath !== "/api" && reqPath !== "/api/") return reqPath;
  if (typeof hintedPath !== "string") return reqPath;
  const clean = hintedPath.split("?")[0].split("#")[0].trim();
  if (!clean.startsWith("/") || clean.includes("..") || clean.includes("\\") || clean.includes("\0")) {
    return reqPath;
  }
  return isProtectedLessonHtml(clean) ? clean : reqPath;
}
