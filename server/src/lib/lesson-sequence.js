import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const defaultRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const sequenceCache = new Map();

const PAGE_LINK_RE =
  /<a\b[^>]*\bclass\s*=\s*["'][^"']*\bpage\b[^"']*["'][^>]*>/gi;
const HREF_RE = /\bhref\s*=\s*["']([^"']+)["']/i;

export function normalizeLessonPath(urlPath) {
  if (!urlPath || typeof urlPath !== "string") return null;
  const clean = urlPath.split("?")[0].split("#")[0].trim();
  if (!clean.startsWith("/") || clean.includes("\\") || clean.includes("\0")) return null;
  const normalized = path.posix.normalize(clean);
  if (!normalized.startsWith("/") || normalized.includes("..")) return null;
  return normalized;
}

export function resolveLessonHref(fromPath, href) {
  if (!href || typeof href !== "string") return null;
  const clean = href.split("?")[0].split("#")[0].trim();
  if (!clean || clean.startsWith("http:") || clean.startsWith("https:") || clean.startsWith("mailto:") || clean.startsWith("tel:")) {
    return null;
  }
  if (!/\.html?$/i.test(clean)) return null;
  if (clean.startsWith("/")) return normalizeLessonPath(clean);
  const base = normalizeLessonPath(fromPath);
  if (!base) return null;
  const dir = base.slice(0, base.lastIndexOf("/") + 1);
  return normalizeLessonPath(dir + clean);
}

export function extractPageHrefs(html) {
  if (typeof html !== "string") return [];
  const hrefs = [];
  const tags = html.match(PAGE_LINK_RE) || [];
  for (const tag of tags) {
    const match = tag.match(HREF_RE);
    if (match) hrefs.push(match[1]);
  }
  return hrefs;
}

function readCourseFile(rootDir, urlPath) {
  const safe = normalizeLessonPath(urlPath);
  if (!safe) return null;
  const abs = path.join(rootDir, safe.replace(/^\//, ""));
  if (!abs.startsWith(rootDir) || !fs.existsSync(abs) || !fs.statSync(abs).isFile()) return null;
  return fs.readFileSync(abs, "utf8");
}

function isPlaceholderHtml(html) {
  return typeof html === "string" && html.slice(0, 800).includes("data-lms-placeholder");
}

function pageTargets(rootDir, pagePath, html) {
  const targets = [];
  for (const href of extractPageHrefs(html)) {
    const target = resolveLessonHref(pagePath, href);
    if (!target) continue;
    const targetHtml = readCourseFile(rootDir, target);
    if (!targetHtml || isPlaceholderHtml(targetHtml)) continue;
    targets.push({ path: target, html: targetHtml });
  }
  return targets;
}

function isMenuHtml(rootDir, pagePath, html) {
  return pageTargets(rootDir, pagePath, html).length > 0;
}

export function buildCourseSequence(indexPath, rootDir = defaultRoot) {
  const start = normalizeLessonPath(indexPath);
  const lessons = [];
  const menus = new Set();
  const menuLessons = new Map();
  const lessonMenu = new Map();
  const visited = new Set();

  function walk(pagePath, parentMenu) {
    if (!pagePath || visited.has(pagePath)) return [];
    visited.add(pagePath);
    const html = readCourseFile(rootDir, pagePath);
    if (!html || isPlaceholderHtml(html)) return [];

    const targets = pageTargets(rootDir, pagePath, html);
    if (!targets.length) {
      if (!lessons.includes(pagePath)) lessons.push(pagePath);
      if (parentMenu) lessonMenu.set(pagePath, parentMenu);
      return [pagePath];
    }

    menus.add(pagePath);
    const nested = [];
    for (const target of targets) {
      if (isMenuHtml(rootDir, target.path, target.html)) {
        nested.push(...walk(target.path, target.path));
      } else if (!visited.has(target.path)) {
        visited.add(target.path);
        if (!lessons.includes(target.path)) lessons.push(target.path);
        lessonMenu.set(target.path, pagePath);
        nested.push(target.path);
      }
    }
    menuLessons.set(pagePath, nested);
    return nested;
  }

  if (start) walk(start, start);
  return { indexPath: start, lessons, menus, menuLessons, lessonMenu };
}

export function getCachedCourseSequence(indexPath, rootDir = defaultRoot) {
  const key = `${rootDir}::${indexPath}`;
  if (!sequenceCache.has(key)) sequenceCache.set(key, buildCourseSequence(indexPath, rootDir));
  return sequenceCache.get(key);
}

export function clearCourseSequenceCache() {
  sequenceCache.clear();
}

export function unlockedLessonSet(lessons, completed) {
  const open = new Set();
  let previousDone = true;
  for (const lesson of lessons) {
    if (previousDone || completed.has(lesson)) open.add(lesson);
    previousDone = completed.has(lesson);
  }
  return open;
}

export function unlockedMenuSet(sequence, openLessons) {
  const open = new Set();
  if (sequence.indexPath) open.add(sequence.indexPath);
  for (const [menu, nested] of sequence.menuLessons.entries()) {
    if (menu === sequence.indexPath || nested.some((lesson) => openLessons.has(lesson))) {
      open.add(menu);
    }
  }
  return open;
}

export function lockFolderHtml(html, pagePath, openLessons, openMenus) {
  if (typeof html !== "string") return html;
  const next = html.replace(PAGE_LINK_RE, (tag) => {
    const hrefMatch = tag.match(HREF_RE);
    if (!hrefMatch) return tag;
    const target = resolveLessonHref(pagePath, hrefMatch[1]);
    if (!target) return tag;
    const allowed = openLessons.has(target) || openMenus.has(target);
    if (allowed) return tag;
    let locked = tag
      .replace(HREF_RE, 'href="#"')
      .replace(/\bclass\s*=\s*(["'])([^"']*)\1/i, (full, quote, cls) => {
        const classes = cls.includes("is-locked") ? cls : `${cls} is-locked`;
        return `class=${quote}${classes}${quote}`;
      });
    if (!/\baria-disabled=/.test(locked)) locked = locked.replace(/<a\b/i, '<a aria-disabled="true" tabindex="-1"');
    if (!/\btitle=/.test(locked)) {
      locked = locked.replace(/<a\b/i, '<a title="Сначала выполните предыдущее задание"');
    }
    return locked;
  });

  if (next === html || next.includes('id="lms-lesson-lock-style"')) return next;
  const style = `<style id="lms-lesson-lock-style">
    a.page.is-locked {
      background: #e5e7eb !important;
      color: #6b7280 !important;
      opacity: 1 !important;
      filter: none !important;
      pointer-events: none !important;
      cursor: not-allowed !important;
      box-shadow: none !important;
    }
  </style>`;
  if (/<\/head>/i.test(next)) return next.replace(/<\/head>/i, `${style}</head>`);
  return style + next;
}
