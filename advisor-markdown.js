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

  function safeExternalUrl(raw) {
    const trimmed = String(raw || "").trim();
    if (/^https?:\/\//i.test(trimmed) || /^mailto:/i.test(trimmed)) {
      return escapeHtml(trimmed);
    }
    return "";
  }

  function artifactFilenameFromUrl(raw) {
    const trimmed = String(raw || "").trim();
    if (/^artifact:\/\//i.test(trimmed)) {
      return trimmed.slice("artifact://".length).replace(/^\/+/, "");
    }
    if (/^download:/i.test(trimmed)) {
      return trimmed.slice("download:".length).replace(/^\/+/, "");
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

    // Clean inline LaTeX \( ... \) and stray unit macros into readable Unicode text.
    const cleanLatex = (expr) =>
      String(expr || "")
        .replace(/\\(?:text|mathrm|operatorname)\{([^}]+)\}/g, "$1")
        .replace(/\\times/g, "×")
        .replace(/\\cdot/g, "·")
        .replace(/\\approx/g, "≈")
        .replace(/\\le(?:q)?/g, "≤")
        .replace(/\\ge(?:q)?/g, "≥")
        .replace(/\\pm/g, "±")
        .replace(/\\Delta/g, "Δ")
        .replace(/\\eta/g, "η")
        .replace(/\\$/g, "$")
        .replace(/\^\{?2\}?/g, "²")
        .replace(/\^\{?3\}?/g, "³")
        .replace(/CO_\{?2\}?/g, "CO₂")
        .replace(/H_\{?2\}?/g, "H₂")
        .replace(/CH_\{?4\}?/g, "CH₄")
        .replace(/N_\{?2\}?O/g, "N₂O")
        .replace(/SO_\{?2\}?/g, "SO₂")
        .replace(/NO_\{?x\}?/g, "NOₓ")
        .trim();

    s = s.replace(/\\\(([^)]+?)\\\)/g, (_, expr) => {
      const idx = placeholders.length;
      placeholders.push(`<code>${cleanLatex(expr)}</code>`);
      return `\u0000CODE${idx}\u0000`;
    });

    // Unescape stray \$ or \text{...} and CO_2 subscripts outside code blocks.
    s = s.replace(/\\$/g, "$");
    s = s.replace(/\\(?:text|mathrm)\{([^}]+)\}/g, "$1");
    s = s.replace(/\b(t?CO|kg CO)_2(e?)\b/g, "$1₂$2");

    // Markdown links: artifact:// downloadable files OR safe external http(s) links.
    s = s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, label, url) => {
      const decodedUrl = url.replace(/&amp;/g, "&");
      const artName = artifactFilenameFromUrl(decodedUrl);
      if (artName) {
        const idx = placeholders.length;
        placeholders.push(
          `<a href="#download" class="md-download-link" data-download-artifact="${escapeHtml(artName)}">${label}</a>`
        );
        return `\u0000CODE${idx}\u0000`;
      }
      const clean = safeExternalUrl(decodedUrl);
      if (!clean) return label;
      const idx = placeholders.length;
      placeholders.push(
        `<a href="${clean}" class="md-external-link" target="_blank" rel="noopener noreferrer">${label}</a>`
      );
      return `\u0000CODE${idx}\u0000`;
    });

    // Auto-link bare http(s) URLs outside already-replaced tokens.
    s = s.replace(/(^|[\s(])(https?:\/\/[^\s<)"']+)/gi, (match, prefix, rawUrl) => {
      const trimmed = rawUrl.replace(/[.,;:!?]+$/, "");
      const trail = rawUrl.slice(trimmed.length);
      const clean = safeExternalUrl(trimmed.replace(/&amp;/g, "&"));
      if (!clean) return match;
      const idx = placeholders.length;
      placeholders.push(
        `<a href="${clean}" class="md-external-link" target="_blank" rel="noopener noreferrer">${escapeHtml(trimmed)}</a>`
      );
      return `${prefix}\u0000CODE${idx}\u0000${trail}`;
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

  function parseTableAlignments(dividerLine) {
    return splitTableRow(dividerLine).map((cell) => {
      const left = cell.startsWith(":");
      const right = cell.endsWith(":");
      if (left && right) return "align-center";
      if (right) return "align-right";
      return "";
    });
  }

  function renderMarkdown(markdown) {
    const src = String(markdown ?? "").replace(/\r\n?/g, "\n");
    if (!src.trim()) return "";

    const lines = src.split("\n");
    const html = [];
    let i = 0;

    while (i < lines.length) {
      const line = lines[i];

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

      if (!line.trim()) {
        i += 1;
        continue;
      }

      if (/^\s*(?:---+|___+|\*\*\*+)\s*$/.test(line)) {
        html.push("<hr />");
        i += 1;
        continue;
      }

      const heading = line.match(/^(#{1,4})\s+(.+)$/);
      if (heading) {
        const level = heading[1].length;
        html.push(`<h${level}>${renderInline(heading[2].trim())}</h${level}>`);
        i += 1;
        continue;
      }

      if (line.includes("|") && i + 1 < lines.length && isTableDivider(lines[i + 1])) {
        const headers = splitTableRow(line);
        const aligns = parseTableAlignments(lines[i + 1]);
        i += 2;
        const rows = [];
        while (i < lines.length && lines[i].includes("|") && lines[i].trim()) {
          rows.push(splitTableRow(lines[i]));
          i += 1;
        }
        const thead = headers
          .map((h, idx) => `<th${aligns[idx] ? ` class="${aligns[idx]}"` : ""}>${renderInline(h)}</th>`)
          .join("");
        const tbody = rows
          .map(
            (r) =>
              `<tr>${headers
                .map(
                  (_, idx) =>
                    `<td${aligns[idx] ? ` class="${aligns[idx]}"` : ""}>${renderInline(r[idx] ?? "")}</td>`
                )
                .join("")}</tr>`
          )
          .join("");
        html.push(
          `<div class="md-table-wrap"><table><thead><tr>${thead}</tr></thead><tbody>${tbody}</tbody></table></div>`
        );
        continue;
      }

      if (/^\s*>\s?/.test(line)) {
        const qLines = [];
        while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
          qLines.push(lines[i].replace(/^\s*>\s?/, ""));
          i += 1;
        }
        html.push(`<blockquote>${renderInline(qLines.join(" "))}</blockquote>`);
        continue;
      }

      if (/^\s*[-*+]\s+/.test(line)) {
        const items = [];
        while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i])) {
          items.push(`<li>${renderInline(lines[i].replace(/^\s*[-*+]\s+/, ""))}</li>`);
          i += 1;
        }
        html.push(`<ul>${items.join("")}</ul>`);
        continue;
      }

      if (/^\s*\d+\.\s+/.test(line)) {
        const items = [];
        while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
          items.push(`<li>${renderInline(lines[i].replace(/^\s*\d+\.\s+/, ""))}</li>`);
          i += 1;
        }
        html.push(`<ol>${items.join("")}</ol>`);
        continue;
      }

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
