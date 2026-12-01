const EMBED_CSS = `
html.lms-embed, body.lms-embed { overflow-x: hidden !important; max-width: 100% !important; }
body.lms-embed > header,
body.lms-embed > footer,
body.lms-embed header.site-header { display: none !important; }
body.lms-embed .container,
body.lms-embed .wrap,
body.lms-embed section,
body.lms-embed .row,
body.lms-embed .col {
  max-width: 100% !important;
  width: 100% !important;
  box-sizing: border-box !important;
}
body.lms-embed img,
body.lms-embed video,
body.lms-embed svg,
body.lms-embed canvas,
body.lms-embed iframe,
body.lms-embed embed,
body.lms-embed object {
  max-width: 100% !important;
  height: auto;
}
body.lms-embed table {
  display: block;
  max-width: 100%;
  overflow-x: auto;
}
body.lms-embed input,
body.lms-embed button,
body.lms-embed select,
body.lms-embed textarea {
  max-width: 100%;
}
body.lms-embed a { overflow-wrap: anywhere; }
`;

/** Hide the legacy marketing chrome inside a same-origin lesson frame, then show it. */
export function revealEmbeddedLesson(iframe) {
  const show = () => {
    try {
      const doc = iframe.contentDocument;
      if (doc?.body && !doc.getElementById("lms-embed-style")) {
        doc.documentElement.classList.add("lms-embed");
        doc.body.classList.add("lms-embed");
        const style = doc.createElement("style");
        style.id = "lms-embed-style";
        style.textContent = EMBED_CSS;
        doc.head.appendChild(style);
      }
    } catch {
      /* cross-origin: still reveal the frame */
    }
    iframe.classList.add("is-ready");
    iframe.closest(".lms-frame-wrap")?.classList.add("is-ready");
  };
  iframe.addEventListener("load", show);
  if (iframe.contentDocument?.readyState === "complete" && iframe.src) show();
}
