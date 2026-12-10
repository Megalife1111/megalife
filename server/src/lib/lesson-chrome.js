/** Small back control injected into a legacy lesson so it opens as its own screen. */

function positiveInt(value) {
  const n = typeof value === "bigint" ? Number(value) : Number(value);
  if (!Number.isInteger(n) || n <= 0) return null;
  return n;
}

export function injectLessonChrome(html, ctx = {}) {
  if (typeof html !== "string" || html.includes('id="lms-lesson-bar"')) return html;

  const courseId = positiveInt(ctx.id);
  const materialId = positiveInt(ctx.materialId);
  const backHref = courseId ? `/portal/course.html?id=${courseId}` : "/portal/dashboard.html";
  const doneButton = materialId
    ? `<button type="button" class="lms-lesson-done" data-material="${materialId}">Готово</button>`
    : "";
  const materialLiteral = materialId ?? "null";

  const style = `<style id="lms-lesson-style">
    body:has(#lms-lesson-bar) { padding-top: 46px !important; }
    body:has(#lms-lesson-bar) > header,
    body:has(#lms-lesson-bar) > footer { display: none !important; }
    #lms-lesson-bar {
      position: fixed;
      top: 0;
      left: 0;
      right: 0;
      z-index: 100000;
      display: flex;
      align-items: center;
      gap: 8px;
      min-height: 40px;
      margin: 0;
      padding: 6px 8px;
      background: rgba(255, 255, 255, 0.96);
      box-shadow: 0 1px 0 rgba(76, 29, 149, 0.12);
    }
    #lms-lesson-bar a,
    #lms-lesson-bar button {
      width: auto !important;
      min-width: 0 !important;
      height: 28px !important;
      margin: 0 !important;
      padding: 0 10px !important;
      border: 0 !important;
      border-radius: 999px !important;
      background: #f3e8ff !important;
      color: #4c1d95 !important;
      font: 600 13px/28px system-ui, sans-serif !important;
      text-decoration: none !important;
      cursor: pointer;
    }
    #lms-lesson-bar .lms-lesson-done { margin-left: auto !important; background: #4c1d95 !important; color: #fff !important; }
    #lms-lesson-bar .lms-lesson-done:disabled { opacity: 0.7; }
  </style>`;

  const bar = `<div id="lms-lesson-bar"><a href="${backHref}">Назад</a>${doneButton}</div>
<script>
(function () {
  var materialId = ${materialLiteral};
  function csrf() {
    return fetch("/api/auth/csrf", { credentials: "include" }).then(function (r) { return r.json(); });
  }
  function save(status) {
    if (!materialId) return Promise.resolve();
    return csrf().then(function (data) {
      return fetch("/api/courses/materials/" + materialId + "/progress", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": data.csrfToken },
        body: JSON.stringify({ status: status, metadata: { source: "lesson" } })
      });
    });
  }
  save("in_progress").catch(function () {});
  var done = document.querySelector("#lms-lesson-bar .lms-lesson-done");
  if (!done) return;
  done.addEventListener("click", function () {
    done.disabled = true;
    save("completed").then(function () { done.textContent = "Пройдено"; }).catch(function () { done.disabled = false; });
  });
})();
</script>`;

  let next = html;
  if (/<\/head>/i.test(next)) next = next.replace(/<\/head>/i, `${style}</head>`);
  else next = style + next;
  if (/<body[^>]*>/i.test(next)) next = next.replace(/<body[^>]*>/i, (open) => `${open}${bar}`);
  else next += bar;
  return next;
}
