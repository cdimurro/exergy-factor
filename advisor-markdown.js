(function () {
  "use strict";

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function safeUrl(raw) {
    const trimmed = String(raw || "").trim();
    if (/^https?:\/\//i.test(trimmed) || /^mailto:/i.test(trimmed)) {
      return escapeHtml(trimmed);
    }
    return "";
  }

  function renderInline(text) {
    const placeholders = [];
    let s = escapeHtml(text);

    // Inline code first so formatting inside backticks stays literal.
    s = s.replace(/`([^`\n]+)`/g, (_, code) => {
      const idx = placeholders.length;
      placeholders.push(`<code>${code}</code>`);
      return `\u0000CODE${idx}\u0000`;
    });

    // Clean inline LaTeX \( ... \) into inline code style.
    s = s.replace(/\\\(([^)]+?)\\\)/g, (_, expr) => {
      const idx = placeholders.length;
      placeholders.push(`<code>${expr.trim()}</code>`);
      return `\u0000CODE${idx}\u0000`;
    });

    // Safe Markdown links [label](https://...)
    s = s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, label, url) => {
      const clean = safeUrl(url);
      if (!clean) return label;
      const idx = placeholders.length;
      placeholders.push(
        `<a href="${clean}" target="_blank" rel="noopener noreferrer">${label}</a>`
      );
      return `\u0000CODE${idx}\u0000`;
    });

    s = s.replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>");
    s = s.replace(/__([^_\n]+)__/g, "<strong>$1</strong>");
    s = s.replace(/(^|[^\w*])\*([^*\n]+)\*(?!\w)/g, "$1<em>$2</em>");
    s = s.replace(/~~([^~\n]+)~~/g, "<del>$1</del>");

    return s.replace(/\u0000CODE(\d+)\u0000/g, (_, i) => placeholders[Number(i)] || "");
  }

  function isTableDivider(line) {
    return /^\s*\|?(\s*:?-{2,}:?\s*\|)+\s*:?-{2,}:?\s*\|?\s*$/.test(line);
  }

  function splitTableRow(line) {
    let trimmed = line.trim();
    if (trimmed.startsWith("|")) trimmed = trimmed.slice(1);
    if (trimmed.endsWith("|")) trimmed = trimmed.slice(0, -1);
    return trimmed.split("|").map((cell) => cell.trim());
  }

  function renderMarkdown(markdown) {
    const src = String(markdown ?? "").replace(/\r\n?/g, "\n");
    if (!src.trim()) return "";

    const lines = src.split("\n");
    const html = [];
    let i = 0;

    while (i < lines.length) {
      const line = lines[i];

      // Fenced code blocks ```lang
      const fenceMatch = line.match(/^```([a-zA-Z0-9_+-]*)\s*$/);
      if (fenceMatch) {
        const lang = fenceMatch[1] || "text";
        const codeLines = [];
        i += 1;
        while (i < lines.length && !/^```\s*$/.test(lines[i])) {
          codeLines.push(lines[i]);
          i += 1;
        }
        if (i < lines.length) i += 1;
        const codeText = codeLines.join("\n");
        html.push(
          `<div class="md-code-block"><div class="md-code-head"><span>${escapeHtml(lang)}</span><button type="button" class="md-copy-code" data-copy-code="1">Copy</button></div><pre><code>${escapeHtml(codeText)}</code></pre></div>`
        );
        continue;
      }

      // Display math block \[ ... \]
      if (/^\s*\\\[\s*$/.test(line)) {
        const mathLines = [];
        i += 1;
        while (i < lines.length && !/^\s*\\\]\s*$/.test(lines[i])) {
          mathLines.push(lines[i].trim());
          i += 1;
        }
        if (i < lines.length) i += 1;
        html.push(`<pre class="md-math-block"><code>${escapeHtml(mathLines.join("\n"))}</code></pre>`);
        continue;
      }

      // Blank line
      if (!line.trim()) {
        i += 1;
        continue;
      }

      // Horizontal rule
      if (/^\s*(?:---+|___+|\*\*\*+)\s*$/.test(line)) {
        html.push("<hr />");
        i += 1;
        continue;
      }

      // Headings
      const heading = line.match(/^(#{1,4})\s+(.+)$/);
      if (heading) {
        const level = heading[1].length;
        html.push(`<h${level}>${renderInline(heading[2].trim())}</h${level}>`);
        i += 1;
        continue;
      }

      // Tables
      if (line.includes("|") && i + 1 < lines.length && isTableDivider(lines[i + 1])) {
        const headers = splitTableRow(line);
        i += 2;
        const rows = [];
        while (i < lines.length && lines[i].includes("|") && lines[i].trim()) {
          rows.push(splitTableRow(lines[i]));
          i += 1;
        }
        const thead = headers.map((h) => `<th>${renderInline(h)}</th>`).join("");
        const tbody = rows
          .map(
            (r) =>
              `<tr>${headers
                .map((_, idx) => `<td>${renderInline(r[idx] ?? "")}</td>`)
                .join("")}</tr>`
          )
          .join("");
        html.push(
          `<div class="md-table-wrap"><table><thead><tr>${thead}</tr></thead><tbody>${tbody}</tbody></table></div>`
        );
        continue;
      }

      // Blockquote
      if (/^\s*>\s?/.test(line)) {
        const qLines = [];
        while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
          qLines.push(lines[i].replace(/^\s*>\s?/, ""));
          i += 1;
        }
        html.push(`<blockquote>${renderInline(qLines.join(" "))}</blockquote>`);
        continue;
      }

      // Unordered list
      if (/^\s*[-*+]\s+/.test(line)) {
        const items = [];
        while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i])) {
          items.push(`<li>${renderInline(lines[i].replace(/^\s*[-*+]\s+/, ""))}</li>`);
          i += 1;
        }
        html.push(`<ul>${items.join("")}</ul>`);
        continue;
      }

      // Ordered list
      if (/^\s*\d+\.\s+/.test(line)) {
        const items = [];
        while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
          items.push(`<li>${renderInline(lines[i].replace(/^\s*\d+\.\s+/, ""))}</li>`);
          i += 1;
        }
        html.push(`<ol>${items.join("")}</ol>`);
        continue;
      }

      // Paragraph (accumulate contiguous plain lines)
      const para = [];
      while (
        i < lines.length &&
        lines[i].trim() &&
        !/^```/.test(lines[i]) &&
        !/^(#{1,4})\s+/.test(lines[i]) &&
        !/^\s*[-*+]\s+/.test(lines[i]) &&
        !/^\s*\d+\.\s+/.test(lines[i]) &&
        !/^\s*>\s?/.test(lines[i]) &&
        !/^\s*(?:---+|___+|\*\*\*+)\s*$/.test(lines[i]) &&
        !/^\s*\\\[\s*$/.test(lines[i]) &&
        !(lines[i].includes("|") && i + 1 < lines.length && isTableDivider(lines[i + 1]))
      ) {
        para.push(lines[i]);
        i += 1;
      }
      html.push(`<p>${renderInline(para.join(" "))}</p>`);
    }

    return html.join("\n");
  }

  window.EXERGY_ADVISOR_MD = {
    escapeHtml,
    renderInline,
    renderMarkdown,
  };
})();
