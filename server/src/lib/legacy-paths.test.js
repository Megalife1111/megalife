import test from "node:test";
import assert from "node:assert/strict";
import {
  isProtectedLegacyPath,
  isProtectedLessonHtml,
  resolveLegacyRequestPath,
} from "./legacy-paths.js";

test("lesson html pages are protected, including online trainers", () => {
  assert.equal(isProtectedLessonHtml("/reading-speed/class1.html"), true);
  assert.equal(isProtectedLessonHtml("/online-trainers/online-trainers.html"), true);
  assert.equal(isProtectedLessonHtml("/memory.html"), true);
  assert.equal(isProtectedLessonHtml("/portal/login.html"), false);
  assert.equal(isProtectedLegacyPath("/reading-speed/class1/note.txt"), true);
  assert.equal(isProtectedLessonHtml("/css/style.css"), false);
});

test("rewritten function requests recover the original lesson path", () => {
  assert.equal(
    resolveLegacyRequestPath("/api/index", "/reading-speed/class1/text1-2.html"),
    "/reading-speed/class1/text1-2.html",
  );
  assert.equal(
    resolveLegacyRequestPath("/reading-speed/class1.html", "/memory.html"),
    "/reading-speed/class1.html",
  );
  assert.equal(resolveLegacyRequestPath("/api/index", "/portal/login.html"), "/api/index");
  assert.equal(resolveLegacyRequestPath("/api/index", "/reading-speed/../portal/login.html"), "/api/index");
});
