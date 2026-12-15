import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const mdSource = fs.readFileSync(path.join(root, "advisor-markdown.js"), "utf8");
const sandbox = { window: {} };
sandbox.window.window = sandbox.window;
vm.createContext(sandbox);
vm.runInContext(mdSource, sandbox, { filename: "advisor-markdown.js" });
const md = sandbox.window.EXERGY_ADVISOR_MD;

test("advisor markdown renders headings, lists, aligned tables, code blocks, external links, and artifact download links", () => {
  const sample = [
    "## Comparison",
    "",
    "Heat pumps destroy **5.8x less exergy** (`11.98 MWh_ex`).",
    "",
    "| Option | Type | Exergy Destroyed |",
    "| --- | :---: | ---: |",
    "| Gas boiler | Fuel | 68.99 MWh_ex |",
    "| Heat pump | Electric | 11.98 MWh_ex |",
    "",
    "```python",
    "fx = 1 - 293.15 / 363.15",
    "```",
    "",
    "- See [Exergy Factor](https://exergyfactor.com) or https://exergy-lab.com",
    "- [Download workbook](artifact://streams_exergy.xlsx)",
  ].join("\n");

  const html = md.renderMarkdown(sample);
  assert.match(html, /<h2>Comparison<\/h2>/);
  assert.match(html, /<strong>5\.8x less exergy<\/strong>/);
  assert.match(html, /<code>11\.98 MWh_ex<\/code>/);
  assert.match(html, /<div class="md-table-wrap"><table>/);
  assert.match(html, /<th class="align-center">Type<\/th>/);
  assert.match(html, /<th class="align-right">Exergy Destroyed<\/th>/);
  assert.match(html, /<td class="align-right">68\.99 MWh_ex<\/td>/);
  assert.match(html, /<div class="md-code-block">/);
  assert.match(html, /data-copy-code="1"/);
  assert.match(html, /href="https:\/\/exergyfactor\.com" class="md-external-link" target="_blank" rel="noopener noreferrer"/);
  assert.match(html, /href="https:\/\/exergy-lab\.com" class="md-external-link" target="_blank" rel="noopener noreferrer"/);
  assert.match(html, /class="md-download-link" data-download-artifact="streams_exergy\.xlsx"/);
  assert.doesNotMatch(html, /style=/);

  const unitHtml = md.renderMarkdown("Price is \\$85/\\text{tCO}_2 and \\( CO_2 \\times 2 \\) over \\( 100 m^2 \\).");
  assert.match(unitHtml, /\$85\/tCO₂/);
  assert.match(unitHtml, /<code>CO₂ × 2<\/code>/);
  assert.match(unitHtml, /<code>100 m²<\/code>/);
});

test("advisor markdown neutralizes XSS tags and javascript: links", () => {
  const attack = `<script>alert(1)</script> [click](javascript:alert(2)) <img src=x onerror=alert(3)>`;
  const html = md.renderMarkdown(attack);
  assert.doesNotMatch(html, /<script>/i);
  assert.doesNotMatch(html, /<img\b/i);
  assert.doesNotMatch(html, /href=/i);
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.match(html, /&lt;img src=x onerror=alert\(3\)&gt;/);
});

test("advisor.html has strict CSP, icon-only controls, composer reasoning selector, and no tools/settings modals", () => {
  const advisorHtml = fs.readFileSync(path.join(root, "advisor.html"), "utf8");
  assert.match(advisorHtml, /<title>Energy Advisor \| Exergy Factor<\/title>/);
  assert.match(advisorHtml, /<a href="advisor\.html" aria-current="page">Energy Advisor<\/a>/);
  assert.match(advisorHtml, /id="advisor-stage" class="advisor-stage is-empty"/);
  assert.match(advisorHtml, /id="composer-input"/);
  assert.match(advisorHtml, /id="attach-file-btn"/);
  assert.match(advisorHtml, /id="reasoning-dropdown"/);
  assert.match(advisorHtml, /id="reasoning-trigger"/);
  assert.match(advisorHtml, /id="reasoning-menu"/);
  assert.doesNotMatch(advisorHtml, /<select[^>]*reasoning/);
  assert.match(advisorHtml, /id="file-input"/);
  assert.match(advisorHtml, /id="sidebar-toggle"/);
  assert.doesNotMatch(advisorHtml, /unsafe-inline/);
  assert.doesNotMatch(advisorHtml, /open-tools-btn/);
  assert.doesNotMatch(advisorHtml, /open-settings-btn/);
  assert.doesNotMatch(advisorHtml, /advisor-status-pill/);
  assert.doesNotMatch(advisorHtml, /tools-dialog/);
  assert.doesNotMatch(advisorHtml, /settings-dialog/);
  assert.doesNotMatch(advisorHtml, />Chats</);
  assert.doesNotMatch(advisorHtml, />Attach</);
  assert.doesNotMatch(advisorHtml, /muse\s*ember/i);
  const llmsTxt = fs.readFileSync(path.join(root, "llms.txt"), "utf8");
  assert.doesNotMatch(llmsTxt, /muse\s*ember/i);
  const advisorCss = fs.readFileSync(path.join(root, "advisor.css"), "utf8");
  assert.match(advisorCss, /\.msg-markdown\s*\{[^}]*color:\s*#000000/);
  assert.match(advisorCss, /\.md-table-wrap table\s*\{[^}]*width:\s*100%/);
  assert.doesNotMatch(advisorCss, /\.md-table-wrap table\s*\{[^}]*width:\s*max-content/);
  assert.match(advisorCss, /-webkit-text-size-adjust:\s*100%/);

  const publicPages = [
    "index.html",
    "compare.html",
    "energy-costs.html",
    "methodology.html",
    "api-key.html",
    "ledger.html",
    "privacy.html",
    "terms.html",
  ];
  for (const page of publicPages) {
    const html = fs.readFileSync(path.join(root, page), "utf8");
    assert.match(html, /<a href="advisor\.html">Energy Advisor<\/a>/, `${page} missing Energy Advisor nav link`);
  }
});
