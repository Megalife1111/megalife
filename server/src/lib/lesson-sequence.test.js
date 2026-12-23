import test from "node:test";
import assert from "node:assert/strict";
import path from "path";
import { fileURLToPath } from "url";
import {
  buildCourseSequence,
  lockFolderHtml,
  resolveLessonHref,
  unlockedLessonSet,
  unlockedMenuSet,
} from "./lesson-sequence.js";

const rootDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "..");

test("relative folder links resolve against the menu path", () => {
  assert.equal(resolveLessonHref("/courses/course1.html", "course/page1.html"), "/courses/course/page1.html");
  assert.equal(resolveLessonHref("/texts/texts.html", "text1-1.html"), "/texts/text1-1.html");
  assert.equal(resolveLessonHref("/reading-speed/class1.html", "/reading-speed/class1/text1-1.html"), "/reading-speed/class1/text1-1.html");
});

test("conformity lessons follow the folder order", () => {
  const sequence = buildCourseSequence("/conformity/conformity.html", rootDir);
  assert.deepEqual(sequence.lessons, [
    "/conformity/conformity1.html",
    "/conformity/conformity2.html",
    "/conformity/conformity3.html",
  ]);
});

test("reading speed walks classes and skips empty placeholders", () => {
  const sequence = buildCourseSequence("/reading-speed/reading-speed.html", rootDir);
  assert.equal(sequence.lessons[0], "/reading-speed/class1/text1-1.html");
  assert.equal(sequence.lessons[1], "/reading-speed/class1/text1-2.html");
  assert.ok(sequence.lessons.includes("/reading-speed/class2/text2-1.html"));
  assert.equal(sequence.lessons.includes("/reading-speed/class4/text4-54.html"), false);
  assert.ok(sequence.menus.has("/reading-speed/class1.html"));
});

test("chtivo folder keeps the twelve lesson pages in order", () => {
  const sequence = buildCourseSequence("/courses/course1.html", rootDir);
  assert.equal(sequence.lessons.length, 12);
  assert.equal(sequence.lessons[0], "/courses/course/page1.html");
  assert.equal(sequence.lessons[11], "/courses/course/page12.html");
});

test("the next lesson opens only after the previous one is done", () => {
  const lessons = ["/a.html", "/b.html", "/c.html"];
  const first = unlockedLessonSet(lessons, new Set());
  assert.deepEqual([...first], ["/a.html"]);
  const second = unlockedLessonSet(lessons, new Set(["/a.html"]));
  assert.deepEqual([...second], ["/a.html", "/b.html"]);
});

test("a later class menu stays closed until its first lesson opens", () => {
  const sequence = buildCourseSequence("/reading-speed/reading-speed.html", rootDir);
  const openLessons = unlockedLessonSet(sequence.lessons, new Set());
  const openMenus = unlockedMenuSet(sequence, openLessons);
  assert.equal(openMenus.has("/reading-speed/class1.html"), true);
  assert.equal(openMenus.has("/reading-speed/class2.html"), false);
});

test("locked folder links lose their href", () => {
  const html = `<html><head></head><body>
    <a class="page" href="/conformity/conformity1.html">1</a>
    <a class="page" href="/conformity/conformity2.html">2</a>
  </body></html>`;
  const locked = lockFolderHtml(
    html,
    "/conformity/conformity.html",
    new Set(["/conformity/conformity1.html"]),
    new Set(["/conformity/conformity.html"]),
  );
  assert.match(locked, /href="\/conformity\/conformity1.html"/);
  assert.match(locked, /class="page is-locked"/);
  assert.doesNotMatch(locked, /href="\/conformity\/conformity2.html"/);
});
