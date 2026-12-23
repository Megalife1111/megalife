import path from "path";
import fs from "fs";
import { sqlGet, sqlAll } from "../db.js";
import { getCourseAccessState, userCanAccessMaterial } from "./access.js";
import { checkLessonSequenceAccess } from "./lesson-progress.js";
import { isProtectedLegacyPath } from "./legacy-paths.js";
import { siteRoot } from "./site-root.js";

export { isProtectedLegacyPath };

const rootDir = siteRoot();

export function directoryPrefix(filePath) {
  if (!filePath || !filePath.startsWith("/")) return null;
  const slash = filePath.lastIndexOf("/");
  if (slash <= 0) return null;
  return filePath.slice(0, slash + 1);
}

export function pickLegacyCourse(urlPath, candidates) {
  let best = null;
  let bestLen = 0;
  for (const candidate of candidates) {
    for (const prefix of candidate.prefixes || []) {
      if (!prefix || prefix === "/" || !urlPath.startsWith(prefix)) continue;
      if (prefix.length > bestLen) {
        best = candidate;
        bestLen = prefix.length;
      }
    }
  }
  if (!best) return null;
  return { id: best.id, access_mode: best.access_mode };
}

export async function findLegacyCourse(urlPath) {
  const direct = await sqlGet(
    `SELECT id, access_mode FROM courses WHERE legacy_index_path = ? AND is_active = 1`,
    [urlPath],
  );
  if (direct) return direct;

  const material = await sqlGet(
    `SELECT m.id, c.id AS course_id, c.access_mode
     FROM materials m
     JOIN courses c ON c.id = m.course_id
     WHERE m.content_url = ? AND m.is_active = 1 AND c.is_active = 1`,
    [urlPath],
  );
  if (material) return { id: material.course_id, access_mode: material.access_mode, materialId: material.id };

  const courses = await sqlAll(
    `SELECT c.id, c.access_mode, c.legacy_index_path, m.content_url
     FROM courses c
     LEFT JOIN materials m ON m.course_id = c.id AND m.is_active = 1
     WHERE c.is_active = 1`,
  );
  const byId = new Map();
  for (const row of courses) {
    let candidate = byId.get(row.id);
    if (!candidate) {
      candidate = { id: row.id, access_mode: row.access_mode, prefixes: [] };
      byId.set(row.id, candidate);
    }
    for (const filePath of [row.legacy_index_path, row.content_url]) {
      const prefix = directoryPrefix(filePath);
      if (prefix && !candidate.prefixes.includes(prefix)) candidate.prefixes.push(prefix);
    }
  }
  return pickLegacyCourse(urlPath, [...byId.values()]);
}

export async function checkLegacyPathAccess(userId, urlPath) {
  if (!isProtectedLegacyPath(urlPath)) return { allowed: true, publicAsset: true };

  if (!userId) return { allowed: false, reason: "login_required" };

  const hit = await findLegacyCourse(urlPath);
  if (!hit) return { allowed: true, unknownPath: true };

  if (hit.materialId) {
    const m = await userCanAccessMaterial(userId, hit.materialId);
    if (!m.allowed) return { allowed: false, reason: m.reason };
  } else {
    const course = await sqlGet(`SELECT * FROM courses WHERE id = ?`, [hit.id]);
    const access = await getCourseAccessState(userId, course);
    if (!access.canView) return { allowed: false, reason: access.status };
  }

  return checkLessonSequenceAccess(userId, urlPath, hit.id);
}

export function resolveLegacyFile(urlPath) {
  if (!urlPath || String(urlPath).includes("..") || String(urlPath).includes("\0")) return null;
  const safe = path.normalize(String(urlPath)).replace(/^[/\\]+/, "");
  if (!safe) return null;
  const abs = path.resolve(rootDir, safe);
  const relative = path.relative(rootDir, abs);
  if (!relative || relative.startsWith("..") || path.isAbsolute(relative)) return null;
  if (!fs.existsSync(abs) || fs.statSync(abs).isDirectory()) return null;
  return abs;
}