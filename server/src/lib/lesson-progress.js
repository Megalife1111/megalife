import { sqlAll, sqlExec, sqlGet, sqlRun } from "../db.js";
import {
  getCachedCourseSequence,
  lockFolderHtml,
  normalizeLessonPath,
  unlockedLessonSet,
  unlockedMenuSet,
} from "./lesson-sequence.js";

let tableReady = null;

export async function ensureLessonProgressTable() {
  if (!tableReady) {
    tableReady = sqlExec(`
CREATE TABLE IF NOT EXISTS lesson_progress (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  path TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'not_started'
    CHECK (status IN ('not_started', 'in_progress', 'completed')),
  completed_at TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (user_id, path)
);
CREATE INDEX IF NOT EXISTS idx_lesson_progress_user ON lesson_progress(user_id);
`);
  }
  return tableReady;
}

async function isAdmin(userId) {
  if (!userId) return false;
  const user = await sqlGet(`SELECT role FROM users WHERE id = ?`, [userId]);
  return user?.role === "admin";
}

export async function getCourseSequence(courseId) {
  const course = await sqlGet(
    `SELECT id, legacy_index_path FROM courses WHERE id = ? AND is_active = 1`,
    [courseId],
  );
  if (!course?.legacy_index_path) {
    return { indexPath: null, lessons: [], menus: new Set(), menuLessons: new Map(), lessonMenu: new Map() };
  }
  return getCachedCourseSequence(course.legacy_index_path);
}

export async function completedLessonPaths(userId, lessons) {
  await ensureLessonProgressTable();
  const done = new Set();
  if (!userId || !lessons.length) return done;

  const placeholders = lessons.map(() => "?").join(", ");
  const lessonRows = await sqlAll(
    `SELECT path FROM lesson_progress
     WHERE user_id = ? AND status = 'completed' AND path IN (${placeholders})`,
    [userId, ...lessons],
  );
  for (const row of lessonRows) done.add(row.path);

  const materialRows = await sqlAll(
    `SELECT m.content_url AS path
     FROM materials m
     JOIN material_progress p ON p.material_id = m.id AND p.user_id = ?
     WHERE m.is_active = 1 AND p.status = 'completed' AND m.content_url IN (${placeholders})`,
    [userId, ...lessons],
  );
  for (const row of materialRows) done.add(row.path);
  return done;
}

export async function lessonUnlockState(userId, courseId) {
  const sequence = await getCourseSequence(courseId);
  const completed = await completedLessonPaths(userId, sequence.lessons);
  const openLessons = (await isAdmin(userId))
    ? new Set(sequence.lessons)
    : unlockedLessonSet(sequence.lessons, completed);
  const openMenus = (await isAdmin(userId))
    ? new Set(sequence.menus)
    : unlockedMenuSet(sequence, openLessons);
  return { sequence, completed, openLessons, openMenus };
}

export async function checkLessonSequenceAccess(userId, urlPath, courseId) {
  const pathName = normalizeLessonPath(urlPath);
  if (!pathName || !courseId) return { allowed: true };
  if (await isAdmin(userId)) return { allowed: true };

  const { sequence, openLessons } = await lessonUnlockState(userId, courseId);
  if (!sequence.lessons.includes(pathName)) return { allowed: true };
  if (openLessons.has(pathName)) return { allowed: true };
  return { allowed: false, reason: "sequential_lock" };
}

export async function applyLessonGate(html, urlPath, userId, courseId) {
  const pathName = normalizeLessonPath(urlPath);
  const { sequence, openLessons, openMenus } = await lessonUnlockState(userId, courseId);
  const isLesson = Boolean(pathName && sequence.lessons.includes(pathName));
  const isMenu = Boolean(pathName && sequence.menus.has(pathName));
  let next = html;
  if (isMenu && !(await isAdmin(userId))) {
    next = lockFolderHtml(next, pathName, openLessons, openMenus);
  }
  return {
    html: next,
    lessonPath: isLesson ? pathName : null,
    isMenu,
  };
}

async function markMaterialCompleted(userId, contentUrl) {
  const material = await sqlGet(
    `SELECT id, course_id FROM materials WHERE content_url = ? AND is_active = 1`,
    [contentUrl],
  );
  if (!material) return null;
  await sqlRun(
    `INSERT INTO material_progress (user_id, material_id, status, completed_at, metadata, updated_at)
     VALUES (?, ?, 'completed', ?, ?, datetime('now'))
     ON CONFLICT(user_id, material_id) DO UPDATE SET
       status = 'completed',
       completed_at = excluded.completed_at,
       metadata = excluded.metadata,
       updated_at = datetime('now')`,
    [userId, material.id, new Date().toISOString(), JSON.stringify({ source: "lesson" })],
  );
  return material;
}

export async function saveLessonProgress(userId, urlPath, status) {
  await ensureLessonProgressTable();
  const pathName = normalizeLessonPath(urlPath);
  if (!pathName) return { ok: false, error: "Некорректный путь занятия." };
  if (!["in_progress", "completed"].includes(status)) {
    return { ok: false, error: "Недопустимый статус." };
  }

  const material = await sqlGet(
    `SELECT m.id, m.course_id, c.legacy_index_path
     FROM materials m
     JOIN courses c ON c.id = m.course_id
     WHERE m.content_url = ? AND m.is_active = 1 AND c.is_active = 1`,
    [pathName],
  );

  let courseId = material?.course_id || null;
  if (!courseId) {
    const courses = await sqlAll(`SELECT id, legacy_index_path FROM courses WHERE is_active = 1`);
    for (const course of courses) {
      const sequence = getCachedCourseSequence(course.legacy_index_path);
      if (sequence.lessons.includes(pathName) || sequence.menus.has(pathName)) {
        courseId = course.id;
        break;
      }
    }
  }
  if (!courseId) return { ok: false, error: "Занятие не найдено." };

  const access = await checkLessonSequenceAccess(userId, pathName, courseId);
  if (!access.allowed) return { ok: false, error: "Сначала выполните предыдущее задание.", status: 403 };

  const sequence = await getCourseSequence(courseId);
  if (!sequence.lessons.includes(pathName)) {
    return { ok: false, error: "Это страница меню, а не задание." };
  }

  const completedAt = status === "completed" ? new Date().toISOString() : null;
  await sqlRun(
    `INSERT INTO lesson_progress (user_id, path, status, completed_at, updated_at)
     VALUES (?, ?, ?, ?, datetime('now'))
     ON CONFLICT(user_id, path) DO UPDATE SET
       status = CASE WHEN lesson_progress.status = 'completed' THEN 'completed' ELSE excluded.status END,
       completed_at = CASE WHEN lesson_progress.status = 'completed' THEN lesson_progress.completed_at ELSE excluded.completed_at END,
       updated_at = datetime('now')`,
    [userId, pathName, status, completedAt],
  );

  if (status === "completed") {
    await markMaterialCompleted(userId, pathName);
    const materials = await sqlAll(
      `SELECT id, content_url FROM materials WHERE course_id = ? AND is_active = 1`,
      [courseId],
    );
    if (materials.length === 1 && sequence.lessons.length > 0) {
      const completed = await completedLessonPaths(userId, sequence.lessons);
      if (sequence.lessons.every((lesson) => completed.has(lesson))) {
        await markMaterialCompleted(userId, materials[0].content_url);
      }
    }
  }

  return { ok: true, courseId, path: pathName };
}

export async function folderCourseProgress(userId, courseId) {
  const sequence = await getCourseSequence(courseId);
  if (sequence.lessons.length < 2) return null;
  const materials = await sqlAll(
    `SELECT id FROM materials WHERE course_id = ? AND is_active = 1`,
    [courseId],
  );
  if (materials.length !== 1) return null;
  const completed = await completedLessonPaths(userId, sequence.lessons);
  const done = sequence.lessons.filter((lesson) => completed.has(lesson)).length;
  const total = sequence.lessons.length;
  return {
    percent: total === 0 ? 0 : Math.round((done / total) * 100),
    completed: done,
    total,
  };
}
