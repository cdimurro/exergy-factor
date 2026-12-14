/* Interactive developer docs shell for api-key.html:
   copyable code cards, syntax highlighting, scrollspy, mobile menu, Ctrl+K search. */
(function initApiDocsPortal() {
  const root = document.querySelector(".docs-root");
  if (!root) return;

  const TOKEN_RE =
    /(#[^\n]*)|("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')(\s*:)?|(?<![\w.])(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)\b|\b(curl|pip|install|true|false|null)\b/g;

  function highlightCodeElement(codeEl) {
    const raw = codeEl.textContent || "";
    const frag = document.createDocumentFragment();
    let last = 0;
    for (const match of raw.matchAll(TOKEN_RE)) {
      const [whole, comment, str, colon, num, kw] = match;
      const start = match.index || 0;
      if (start > last) frag.appendChild(document.createTextNode(raw.slice(last, start)));
      if (str) {
        const span = document.createElement("span");
        span.className = colon ? "docs-tok-key" : "docs-tok-str";
        span.textContent = str;
        frag.appendChild(span);
        if (colon) frag.appendChild(document.createTextNode(colon));
      } else {
        const span = document.createElement("span");
        span.className = comment
          ? "docs-tok-com"
          : num
            ? "docs-tok-num"
            : kw
              ? "docs-tok-kw"
              : "";
        span.textContent = whole;
        frag.appendChild(span);
      }
      last = start + whole.length;
    }
    if (last < raw.length) frag.appendChild(document.createTextNode(raw.slice(last)));
    codeEl.textContent = "";
    codeEl.appendChild(frag);
  }

  document.querySelectorAll(".docs-code pre code").forEach((codeEl) => {
    const raw = codeEl.textContent || "";
    codeEl.dataset.rawCode = raw;
    highlightCodeElement(codeEl);
  });

  async function copyText(value, button, doneLabel) {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      const prev = button.textContent;
      button.textContent = doneLabel || "Copied";
      window.setTimeout(() => {
        button.textContent = prev;
      }, 1500);
    } catch {
      // Ignore clipboard permission failures in headless browsers.
    }
  }

  document.querySelectorAll(".docs-code__copy").forEach((btn) => {
    btn.addEventListener("click", () => {
      const card = btn.closest(".docs-code");
      const codeEl = card && card.querySelector("pre code");
      if (!codeEl) return;
      copyText(codeEl.dataset.rawCode || codeEl.textContent || "", btn, "Copied");
    });
  });

  document.querySelectorAll("[data-copy-text]").forEach((btn) => {
    btn.addEventListener("click", () => {
      copyText(btn.getAttribute("data-copy-text") || "", btn, "Copied");
    });
  });

  // Mobile sidebar drawer
  const menuBtn = document.querySelector("[data-docs-menu-toggle]");
  function setMenuOpen(open) {
    root.setAttribute("data-menu-open", open ? "true" : "false");
    if (menuBtn) menuBtn.setAttribute("aria-expanded", open ? "true" : "false");
  }
  if (menuBtn) {
    menuBtn.addEventListener("click", () => {
      setMenuOpen(root.getAttribute("data-menu-open") !== "true");
    });
  }
  document.querySelectorAll(".docs-sidebar a").forEach((link) => {
    link.addEventListener("click", () => setMenuOpen(false));
  });

  // Scrollspy for "On this page" TOC and left sidebar anchor links
  const sections = Array.from(document.querySelectorAll(".docs-section[id], header[id]"));
  const tocLinks = Array.from(document.querySelectorAll(".docs-toc a[href^='#']"));
  const sideLinks = Array.from(document.querySelectorAll(".docs-sidebar a[href^='#']"));

  function updateActiveSection() {
    if (!sections.length) return;
    const line = 140;
    let current = sections[0].id;
    for (const el of sections) {
      if (el.getBoundingClientRect().top - line <= 0) current = el.id;
    }
    if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4) {
      current = sections[sections.length - 1].id;
    }
    for (const link of tocLinks) {
      const match = link.getAttribute("href") === `#${current}`;
      if (match) link.setAttribute("aria-current", "location");
      else link.removeAttribute("aria-current");
    }
    for (const link of sideLinks) {
      const match = link.getAttribute("href") === `#${current}`;
      if (match) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    }
  }
  updateActiveSection();
  window.addEventListener("scroll", updateActiveSection, { passive: true });

  // Ctrl+K search dialog across sections & endpoints
  const backdrop = document.getElementById("docs-search-backdrop");
  const input = document.getElementById("docs-search-input");
  const list = document.getElementById("docs-search-results");
  if (!backdrop || !input || !list) return;

  const entries = sections.map((sec) => {
    const heading = sec.querySelector("h1, h2");
    const para = sec.querySelector("p");
    const group = sec.getAttribute("data-doc-group") || "API Reference";
    return {
      id: sec.id,
      group,
      title: heading ? heading.textContent.trim() : sec.id,
      snippet: para ? para.textContent.trim().slice(0, 140) : "",
      haystack: (sec.textContent || "").toLowerCase(),
    };
  });

  let activeIdx = 0;
  let currentMatches = [];

  function closeSearch() {
    backdrop.hidden = true;
    document.body.style.overflow = "";
  }

  function jumpTo(id) {
    closeSearch();
    const target = document.getElementById(id);
    if (target) {
      target.scrollIntoView({ behavior: "smooth", block: "start" });
      history.replaceState(null, "", `#${id}`);
    }
  }

  function renderResults(query) {
    const q = query.trim().toLowerCase();
    list.textContent = "";
    currentMatches = q
      ? entries.filter((e) => e.haystack.includes(q))
      : entries.slice(0, 8);
    activeIdx = 0;

    if (!currentMatches.length) {
      const empty = document.createElement("li");
      empty.className = "docs-search__empty";
      empty.textContent = `No results for "${query.trim()}"`;
      list.appendChild(empty);
      return;
    }

    currentMatches.forEach((entry, idx) => {
      const li = document.createElement("li");
      li.className = "docs-search__result";
      li.setAttribute("role", "option");
      li.setAttribute("aria-selected", idx === activeIdx ? "true" : "false");

      const small = document.createElement("small");
      small.textContent = entry.group;
      const strong = document.createElement("strong");
      strong.textContent = entry.title;
      const p = document.createElement("p");
      p.textContent = entry.snippet;

      li.append(small, strong, p);
      li.addEventListener("mouseenter", () => {
        activeIdx = idx;
        syncSelection();
      });
      li.addEventListener("mousedown", (e) => {
        e.preventDefault();
        jumpTo(entry.id);
      });
      list.appendChild(li);
    });
  }

  function syncSelection() {
    Array.from(list.children).forEach((el, idx) => {
      el.setAttribute("aria-selected", idx === activeIdx ? "true" : "false");
    });
  }

  function openSearch() {
    setMenuOpen(false);
    backdrop.hidden = false;
    document.body.style.overflow = "hidden";
    input.value = "";
    renderResults("");
    input.focus();
  }

  document.querySelectorAll("[data-docs-search-open]").forEach((btn) => {
    btn.addEventListener("click", openSearch);
  });

  backdrop.addEventListener("mousedown", (e) => {
    if (e.target === backdrop) closeSearch();
  });

  input.addEventListener("input", () => renderResults(input.value));
  input.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      e.preventDefault();
      closeSearch();
    } else if (e.key === "ArrowDown" && currentMatches.length) {
      e.preventDefault();
      activeIdx = Math.min(activeIdx + 1, currentMatches.length - 1);
      syncSelection();
    } else if (e.key === "ArrowUp" && currentMatches.length) {
      e.preventDefault();
      activeIdx = Math.max(activeIdx - 1, 0);
      syncSelection();
    } else if (e.key === "Enter" && currentMatches[activeIdx]) {
      e.preventDefault();
      jumpTo(currentMatches[activeIdx].id);
    }
  });

  window.addEventListener("keydown", (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
      e.preventDefault();
      if (backdrop.hidden) openSearch();
      else closeSearch();
    } else if (e.key === "Escape" && root.getAttribute("data-menu-open") === "true") {
      setMenuOpen(false);
    }
  });
})();
