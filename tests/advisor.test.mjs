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

test("advisor markdown renders headings, lists, tables, code blocks, and safe links", () => {
  const sample = [
    "## Bottom line",
    "",
    "Heat pumps destroy **5.8x less exergy** (`11.98 MWh_ex`).",
    "",
    "| Option | Exergy Destroyed |",
    "| --- | --- |",
    "| Gas boiler | 68.99 MWh_ex |",
    "| Heat pump | 11.98 MWh_ex |",
    "",
    "```python",
    "fx = 1 - 293.15 / 363.15",
    "```",
    "",
    "- See [Exergy Factor](https://exergyfactor.com)",
  ].join("\n");

  const html = md.renderMarkdown(sample);
  assert.match(html, /<h2>Bottom line<\/h2>/);
  assert.match(html, /<strong>5\.8x less exergy<\/strong>/);
  assert.match(html, /<code>11\.98 MWh_ex<\/code>/);
  assert.match(html, /<div class="md-table-wrap"><table>/);
  assert.match(html, /<td>68\.99 MWh_ex<\/td>/);
  assert.match(html, /<div class="md-code-block">/);
  assert.match(html, /data-copy-code="1"/);
  assert.match(html, /href="https:\/\/exergyfactor\.com"/);
  assert.doesNotMatch(html, /style=/);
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

test("advisor.html exists with strict CSP and Energy Advisor nav link is present on all public pages", () => {
  const advisorHtml = fs.readFileSync(path.join(root, "advisor.html"), "utf8");
  assert.match(advisorHtml, /<title>Energy Advisor \| Exergy Factor<\/title>/);
  assert.match(advisorHtml, /<a href="advisor\.html" aria-current="page">Energy Advisor<\/a>/);
  assert.match(advisorHtml, /id="composer-input"/);
  assert.match(advisorHtml, /id="advisor-shell"/);
  assert.doesNotMatch(advisorHtml, /unsafe-inline/);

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
