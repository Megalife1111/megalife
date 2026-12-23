import { rewrite, next } from "@vercel/functions";
import { isProtectedLessonHtml } from "./server/src/lib/legacy-paths.js";

export const config = {
  matcher: [
    "/courses/:path*",
    "/homework/:path*",
    "/english/:path*",
    "/reading/:path*",
    "/reading-speed/:path*",
    "/conformity/:path*",
    "/texts/:path*",
    "/reading-by-algorithm/:path*",
    "/online-trainers/:path*",
    "/motivational-trainer.html",
    "/memory.html",
    "/emotional-intelligence.html",
  ],
};

export default function middleware(request) {
  const url = new URL(request.url);
  if (!isProtectedLessonHtml(url.pathname)) return next();

  const destination = new URL("/api/index", url);
  destination.search = url.search;
  destination.searchParams.set("legacyPath", url.pathname);

  const headers = new Headers(request.headers);
  headers.set("x-megalife-legacy-path", url.pathname);

  return rewrite(destination, {
    request: { headers },
  });
}
