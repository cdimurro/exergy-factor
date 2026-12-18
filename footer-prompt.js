/* Shared footer AI audit prompt copy helper (strict-CSP external script). */
(function () {
  "use strict";

  if (
    typeof window !== "undefined" &&
    window.location &&
    (window.location.hostname === "exergyfactor.com" || window.location.hostname === "www.exergyfactor.com") &&
    window.history &&
    typeof window.history.replaceState === "function"
  ) {
    const pathname = window.location.pathname;
    if (pathname === "/index.html") {
      window.history.replaceState(null, "", "/" + window.location.search + window.location.hash);
    } else if (/^\/[a-z0-9-]+\.html$/i.test(pathname)) {
      window.history.replaceState(null, "", pathname.slice(0, -5) + window.location.search + window.location.hash);
    }
  }

  function fallbackCopy(text) {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    let ok = false;
    try {
      ok = document.execCommand("copy");
    } catch (_err) {
      ok = false;
    }
    document.body.removeChild(area);
    return ok;
  }

  function showStatus(statusEl, message) {
    if (!statusEl) return;
    statusEl.textContent = message;
    clearTimeout(statusEl._copyTimer);
    statusEl._copyTimer = setTimeout(function () {
      statusEl.textContent = "";
    }, 2600);
  }

  document.addEventListener("click", function (event) {
    const btn = event.target.closest("[data-copy-ai-prompt]");
    if (!btn) return;
    const container = btn.closest(".footer-ai-prompt") || document;
    const promptEl = container.querySelector("[data-ai-prompt]");
    const statusEl = container.querySelector("[data-ai-prompt-status]");
    if (!promptEl) return;
    const text = promptEl.textContent.replace(/\s+/g, " ").trim();
    if (!text) return;

    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () {
        showStatus(statusEl, "Prompt copied.");
      }).catch(function () {
        showStatus(statusEl, fallbackCopy(text) ? "Prompt copied." : "Copy failed.");
      });
    } else {
      showStatus(statusEl, fallbackCopy(text) ? "Prompt copied." : "Copy failed.");
    }
  });
})();
