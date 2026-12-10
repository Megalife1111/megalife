import test from "node:test";
import assert from "node:assert/strict";
import { directoryPrefix, pickLegacyCourse } from "./legacy-static.js";

const courses = [
  { id: 1, access_mode: "open", prefixes: ["/courses/"] },
  { id: 2, access_mode: "selected", prefixes: ["/courses/", "/courses/mega/"] },
  { id: 12, access_mode: "open", prefixes: [] },
  { id: 13, access_mode: "open", prefixes: ["/reading-by-algorithm/"] },
  { id: 15, access_mode: "open", prefixes: ["/reading-speed/"] },
];

test("directory prefix ignores files in the site root", () => {
  assert.equal(directoryPrefix("/motivational-trainer.html"), null);
  assert.equal(directoryPrefix("/reading-speed/reading-speed.html"), "/reading-speed/");
});

test("nested pages use the longest course folder", () => {
  assert.equal(pickLegacyCourse("/reading-speed/class2.html", courses).id, 15);
  assert.equal(pickLegacyCourse("/reading-speed/class2/text2-1.html", courses).id, 15);
  assert.equal(pickLegacyCourse("/reading-by-algorithm/class2.html", courses).id, 13);
  assert.equal(pickLegacyCourse("/courses/mega/page1.html", courses).id, 2);
  assert.equal(pickLegacyCourse("/courses/course/page3.html", courses).id, 1);
});
