import test from "node:test";
import assert from "node:assert/strict";
import { injectLessonChrome } from "./lesson-chrome.js";

const page = `<!DOCTYPE html><html><head><title>Урок</title></head><body><header>сайт</header><p>Задание</p></body></html>`;

test("lesson screen links back to the numeric course id", () => {
  const html = injectLessonChrome(page, { id: 12, materialId: 34 });
  assert.match(html, /href="\/portal\/course\.html\?id=12"/);
  assert.match(html, /data-material="34"/);
  assert.match(html, /id="lms-lesson-bar"/);
  assert.doesNotMatch(html, /\$\{/);
});

test("unsafe ids fall back to the catalog and omit the done button", () => {
  const html = injectLessonChrome(page, { id: '1"><script>', materialId: "nope" });
  assert.match(html, /href="\/portal\/dashboard\.html"/);
  assert.doesNotMatch(html, /<button/);
  assert.doesNotMatch(html, /1"><script>/);
});

test("chrome is inserted once", () => {
  const once = injectLessonChrome(page, { id: 2, materialId: 3 });
  const twice = injectLessonChrome(once, { id: 9, materialId: 9 });
  assert.equal(twice.match(/id="lms-lesson-bar"/g).length, 1);
  assert.match(twice, /id=2/);
});
