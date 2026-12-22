// Build-time social preview generator for exergyfactor.com matching the Exergy Lab blog design language.
// Run with: node scripts/generate-social-images.mjs
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const sharpPath = (() => {
  for (const candidate of [
    "sharp",
    path.resolve("C:/Users/Chris/Projects/exergy-analyst/workspace/node_modules/sharp"),
  ]) {
    try {
      return require.resolve(candidate);
    } catch (_) {
      // try next candidate
    }
  }
  throw new Error("Could not locate 'sharp'. Install sharp or run in an environment with workspace sharp.");
})();
const sharp = require(sharpPath);

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const ogDir = path.join(root, "og");
fs.mkdirSync(ogDir, { recursive: true });

const cards = [
  {
    id: "calculator",
    outPath: path.join(root, "social-preview.png"),
    tag: "OPEN TOOL",
    eyebrow: "EXERGY FACTOR · CALCULATOR",
    lines: ["Energy quantity.", "Energy quality."],
    subtitle: ["Calculate fx and accessible exergy for", "electricity, heat, cooling, and fuels."],
    footer: "By Exergy Lab",
    url: "exergyfactor.com",
    accent: "#1f6b5e",
    secondary: "#36566d",
  },
  {
    id: "advisor",
    outPath: path.join(ogDir, "advisor.png"),
    tag: "AI AGENT",
    eyebrow: "EXERGY FACTOR · ENERGY ADVISOR",
    lines: ["Energy Advisor", "for physics and", "cost decisions."],
    subtitle: ["Chat with native thermodynamic,", "economic, and Exergy Ledger tools."],
    footer: "By Exergy Lab",
    url: "exergyfactor.com/advisor",
    accent: "#1f6b5e",
    secondary: "#36566d",
  },
  {
    id: "compare",
    outPath: path.join(ogDir, "compare.png"),
    tag: "COMPARISON",
    eyebrow: "EXERGY FACTOR · COMPARE",
    lines: ["Compare fuels", "by useful work."],
    subtitle: ["Rank electricity, heat, cooling, and", "fuels side by side in your browser."],
    footer: "By Exergy Lab",
    url: "exergyfactor.com/compare",
    accent: "#36566d",
    secondary: "#3f8a63",
  },
  {
    id: "equipment",
    outPath: path.join(ogDir, "equipment.png"),
    tag: "SECOND LAW",
    eyebrow: "EXERGY FACTOR · EQUIPMENT",
    lines: ["First-law vs.", "second-law efficiency."],
    subtitle: ["Compare heat pumps, boilers, EVs,", "and turbines for the same end use."],
    footer: "By Exergy Lab",
    url: "exergyfactor.com/equipment",
    accent: "#3f8a63",
    secondary: "#36566d",
  },
  {
    id: "energy-costs",
    outPath: path.join(ogDir, "energy-costs.png"),
    tag: "COST ANALYSIS",
    eyebrow: "EXERGY FACTOR · COSTS",
    lines: ["Compare true", "delivered energy cost."],
    subtitle: ["Account for fuel rates, efficiency,", "and break-even price side by side."],
    footer: "By Exergy Lab",
    url: "exergyfactor.com/energy-costs",
    accent: "#9a6f5b",
    secondary: "#3f8a63",
  },
  {
    id: "methodology",
    outPath: path.join(ogDir, "methodology.png"),
    tag: "METHODOLOGY",
    eyebrow: "EXERGY FACTOR · FRAMEWORK",
    lines: ["Equations, basis,", "and open data."],
    subtitle: ["Carnot, Petela, reference T₀ = 20 °C,", "and 20,124 public ledger records."],
    footer: "By Exergy Lab",
    url: "exergyfactor.com/methodology",
    accent: "#2c6670",
    secondary: "#9a6f5b",
  },
  {
    id: "api-key",
    outPath: path.join(ogDir, "api-key.png"),
    tag: "PUBLIC API",
    eyebrow: "EXERGY FACTOR · API & MCP",
    lines: ["Keyless REST API", "and MCP tools."],
    subtitle: ["Deterministic quantity and quality", "endpoints over HTTP or stdio."],
    footer: "By Exergy Lab",
    url: "exergyfactor.com/api-key",
    accent: "#36566d",
    secondary: "#1f6b5e",
  },
  {
    id: "ledger",
    outPath: path.join(ogDir, "ledger.png"),
    tag: "OPEN DATA",
    eyebrow: "EXERGY FACTOR · LEDGER",
    lines: ["20,124 energy", "quality records."],
    subtitle: ["Nine public sources compiled into", "one open physical-state ledger."],
    footer: "By Exergy Lab",
    url: "exergyfactor.com/ledger",
    accent: "#36566d",
    secondary: "#3f8a63",
  },
];

const esc = (s) => s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

const pickFontSize = (lines) => {
  const longest = Math.max(...lines.map((l) => l.length));
  if (lines.length >= 3) return longest > 21 ? 44 : 48;
  if (longest >= 24) return 46;
  if (longest >= 20) return 50;
  return 56;
};

const exergyFactorBrandMark = () => `<g transform="translate(74 51) scale(0.30)">
  <path fill="#26343d" d="M2 15.35h5.14v66.61H98v5.14H2z"/>
  <rect fill="#26343d" x="16.45" y="41.06" width="19.1" height="32.82"/>
  <rect fill="#16803d" x="21.59" y="46.2" width="8.82" height="27.68"/>
  <rect fill="#26343d" x="41.18" y="27.22" width="19.22" height="46.66"/>
  <rect fill="#b66d12" x="46.32" y="32.36" width="8.94" height="41.52"/>
  <rect fill="#26343d" x="66.04" y="12.9" width="19.1" height="60.98"/>
  <rect fill="#36566d" x="71.18" y="18.04" width="8.82" height="55.84"/>
</g>`;

const backdrop = (line, accent) => `<g opacity="0.55">
  <line x1="720" y1="305" x2="1120" y2="305" stroke="${line}" stroke-width="1" stroke-dasharray="4 6"/>
  <line x1="915" y1="120" x2="915" y2="490" stroke="${line}" stroke-width="1" stroke-dasharray="4 6"/>
  <circle cx="915" cy="305" r="154" fill="none" stroke="${line}" stroke-width="1"/>
  <circle cx="915" cy="305" r="98" fill="none" stroke="${line}" stroke-width="1" stroke-dasharray="3 5"/>
  <circle cx="1069" cy="305" r="3" fill="${accent}" opacity="0.6"/>
  <circle cx="915" cy="151" r="3" fill="${accent}" opacity="0.6"/>
</g>`;

const panel = (x, y, w, h, stroke, rx = 16) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="#ffffff" stroke="${stroke}" stroke-width="1.4"/>`;

const pillLabel = (cx, cy, text, bg, fg, w = 224) => `<g>
  <rect x="${cx - w / 2}" y="${cy - 14}" width="${w}" height="28" rx="14" fill="${bg}"/>
  <text x="${cx}" y="${cy + 4.5}" text-anchor="middle" font-family="Segoe UI, Noto Sans, sans-serif" font-size="11.5" font-weight="700" letter-spacing="1.4" fill="${fg}">${esc(text)}</text>
</g>`;

function renderArtwork(id, t) {
  const { accent, secondary, line, ink, muted } = t;
  const bg = backdrop(line, accent);

  switch (id) {
    case "advisor":
      return `${bg}
        <g transform="translate(744 152)">
          ${panel(0, 0, 342, 298, line, 16)}
          <rect x="20" y="20" width="302" height="44" rx="10" fill="#26343d"/>
          <circle cx="40" cy="42" r="5" fill="#4d988c"/>
          <text x="54" y="46" font-family="Segoe UI, Noto Sans, sans-serif" font-size="12.5" font-weight="600" fill="#f5f8fa">Compare gas boiler vs. heat pump</text>
          ${[
            ["fx = 0.170", "80 °C heat vs. 20 °C sink", "#1f6b5e"],
            ["5.8× less", "exergy destroyed (Gouy-Stodola)", "#3f8a63"],
            ["20,124 rows", "Exergy Ledger & cost check", "#36566d"],
          ]
            .map(([metric, desc, color], i) => {
              const y = 78 + i * 54;
              return `<rect x="20" y="${y}" width="302" height="44" rx="9" fill="#fafafa" stroke="${line}"/>
              <rect x="30" y="${y + 11}" width="6" height="22" rx="3" fill="${color}"/>
              <text x="46" y="${y + 27}" font-family="Segoe UI, Noto Sans, sans-serif" font-size="12.5" font-weight="700" fill="${ink}">${esc(metric)}</text>
              <text x="128" y="${y + 27}" font-family="Segoe UI, Noto Sans, sans-serif" font-size="11.5" fill="${muted}">${esc(desc)}</text>`;
            })
            .join("")}
          ${pillLabel(171, 266, "THERMODYNAMICS · COST · LEDGER", "#eef3f5", ink, 258)}
        </g>`;

    case "calculator":
      return `${bg}
        <g transform="translate(744 152)">
          ${panel(0, 0, 342, 298, line, 16)}
          <path d="M76 172 A95 95 0 0 1 266 172" fill="none" stroke="#e4ecef" stroke-width="18" stroke-linecap="round"/>
          <path d="M76 172 A95 95 0 0 1 226 92" fill="none" stroke="#1f6b5e" stroke-width="18" stroke-linecap="round"/>
          <line x1="171" y1="172" x2="222" y2="106" stroke="${ink}" stroke-width="4" stroke-linecap="round"/>
          <circle cx="171" cy="172" r="9" fill="${ink}"/>
          <text x="156" y="132" text-anchor="middle" font-family="Georgia, serif" font-size="22" fill="${ink}">B / E</text>
          <text x="36" y="210" font-family="Consolas, monospace" font-size="12" font-weight="700" fill="${ink}">1 MWh_th, fx = 0.170</text>
          <rect x="36" y="220" width="270" height="14" rx="7" fill="#c94b43" opacity="0.82"/>
          <rect x="36" y="220" width="64" height="14" rx="7" fill="#16803d"/>
          ${pillLabel(171, 266, "USEFUL WORK DELIVERED", "#eef3f5", ink, 232)}
        </g>`;

    case "compare":
      return `${bg}
        <g transform="translate(744 152)">
          ${panel(0, 0, 342, 298, line, 16)}
          <text x="28" y="38" font-family="Segoe UI, Noto Sans, sans-serif" font-size="11.5" font-weight="700" letter-spacing="1.5" fill="${muted}">ACCESSIBLE EXERGY (FX)</text>
          ${[
            ["Electricity", "1.000", 286, "#16803d", 68],
            ["Natural gas (HHV)", "0.930", 266, "#1f6b5e", 124],
            ["Hot water (80 °C)", "0.170", 49, "#9a6f5b", 180],
          ]
            .map(([lbl, fx, w, color, y]) => `<text x="28" y="${y}" font-family="Segoe UI, Noto Sans, sans-serif" font-size="12.5" font-weight="600" fill="${ink}">${esc(lbl)}</text>
              <text x="314" y="${y}" text-anchor="end" font-family="Consolas, monospace" font-size="12" font-weight="700" fill="${ink}">${fx}</text>
              <rect x="28" y="${y + 9}" width="286" height="15" rx="7.5" fill="#f0d9d7"/>
              <rect x="28" y="${y + 9}" width="${w}" height="15" rx="7.5" fill="${color}"/>`)
            .join("")}
          ${pillLabel(171, 266, "SIDE-BY-SIDE STREAM RANKING", "#eef3f5", ink, 246)}
        </g>`;

    case "equipment":
      return `${bg}
        <g transform="translate(744 152)">
          ${panel(0, 0, 342, 298, line, 16)}
          <text x="28" y="38" font-family="Segoe UI, Noto Sans, sans-serif" font-size="11.5" font-weight="700" letter-spacing="1.5" fill="${muted}">SECOND-LAW EFFICIENCY</text>
          <rect x="28" y="56" width="286" height="82" rx="10" fill="#f7faf8" stroke="#cce0d4"/>
          <text x="42" y="80" font-family="Segoe UI, Noto Sans, sans-serif" font-size="13" font-weight="700" fill="${ink}">Heat Pump (COP 3.0)</text>
          <text x="300" y="80" text-anchor="end" font-family="Consolas, monospace" font-size="12.5" font-weight="700" fill="#16803d">27.9%</text>
          <rect x="42" y="94" width="258" height="14" rx="7" fill="#e6ece9"/>
          <rect x="42" y="94" width="184" height="14" rx="7" fill="#3f8a63"/>
          <text x="42" y="126" font-family="Segoe UI, Noto Sans, sans-serif" font-size="11" fill="${muted}">First-law: 300% · Low exergy destruction</text>
          <rect x="28" y="150" width="286" height="82" rx="10" fill="#fafafa" stroke="${line}"/>
          <text x="42" y="174" font-family="Segoe UI, Noto Sans, sans-serif" font-size="13" font-weight="700" fill="${ink}">Gas Boiler (80% AFUE)</text>
          <text x="300" y="174" text-anchor="end" font-family="Consolas, monospace" font-size="12.5" font-weight="700" fill="#9a6f5b">8.0%</text>
          <rect x="42" y="188" width="258" height="14" rx="7" fill="#f0d9d7"/>
          <rect x="42" y="188" width="52" height="14" rx="7" fill="#9a6f5b"/>
          <text x="42" y="220" font-family="Segoe UI, Noto Sans, sans-serif" font-size="11" fill="${muted}">First-law: 80% · 92% input exergy lost</text>
          ${pillLabel(171, 266, "END-USE EXERGY EFFICIENCY", "#eef3f5", ink, 240)}
        </g>`;

    case "energy-costs":
      return `${bg}
        <g transform="translate(744 152)">
          ${panel(0, 0, 342, 298, line, 16)}
          <text x="28" y="38" font-family="Segoe UI, Noto Sans, sans-serif" font-size="11.5" font-weight="700" letter-spacing="1.5" fill="${muted}">DELIVERED COST ($ / MWH)</text>
          <line x1="28" y1="210" x2="314" y2="210" stroke="${line}" stroke-width="1.4"/>
          <line x1="28" y1="126" x2="314" y2="126" stroke="#9a6f5b" stroke-width="1.6" stroke-dasharray="5 4"/>
          <text x="30" y="118" font-family="Segoe UI, Noto Sans, sans-serif" font-size="10.5" font-weight="700" letter-spacing="0.8" fill="#9a6f5b">BREAK-EVEN</text>
          <rect x="46" y="148" width="64" height="62" rx="8" fill="#3f8a63"/>
          <text x="78" y="139" text-anchor="middle" font-family="Consolas, monospace" font-size="12" font-weight="700" fill="#16803d">$35</text>
          <text x="78" y="228" text-anchor="middle" font-family="Segoe UI, Noto Sans, sans-serif" font-size="11" font-weight="600" fill="${ink}">Heat Pump</text>
          <rect x="139" y="114" width="64" height="96" rx="8" fill="#36566d"/>
          <text x="171" y="104" text-anchor="middle" font-family="Consolas, monospace" font-size="12" font-weight="700" fill="${ink}">$51</text>
          <text x="171" y="228" text-anchor="middle" font-family="Segoe UI, Noto Sans, sans-serif" font-size="11" font-weight="600" fill="${ink}">Gas Boiler</text>
          <rect x="232" y="66" width="64" height="144" rx="8" fill="#9a6f5b"/>
          <text x="264" y="58" text-anchor="middle" font-family="Consolas, monospace" font-size="12" font-weight="700" fill="#9a6f5b">$105</text>
          <text x="264" y="228" text-anchor="middle" font-family="Segoe UI, Noto Sans, sans-serif" font-size="11" font-weight="600" fill="${ink}">Electric Heat</text>
          ${pillLabel(171, 266, "DELIVERED COST · BREAK-EVEN", "#eef3f5", ink, 244)}
        </g>`;

    case "methodology":
      return `${bg}
        <g transform="translate(744 152)">
          ${panel(0, 0, 342, 298, line, 16)}
          <rect x="42" y="34" width="128" height="42" rx="10" fill="#9a6f5b"/>
          <text x="106" y="60" text-anchor="middle" font-family="Segoe UI, Noto Sans, sans-serif" font-size="13" font-weight="700" fill="#ffffff">Source · T</text>
          <circle cx="106" cy="134" r="28" fill="#ffffff" stroke="#36566d" stroke-width="3"/>
          <text x="106" y="139" text-anchor="middle" font-family="Georgia, serif" font-size="16" fill="${ink}">rev</text>
          <line x1="106" y1="76" x2="106" y2="106" stroke="${ink}" stroke-width="2.2"/>
          <line x1="106" y1="162" x2="106" y2="192" stroke="${ink}" stroke-width="2.2"/>
          <line x1="134" y1="134" x2="198" y2="134" stroke="#1f6b5e" stroke-width="3"/>
          <rect x="198" y="112" width="102" height="44" rx="10" fill="#1f6b5e"/>
          <text x="249" y="139" text-anchor="middle" font-family="Segoe UI, Noto Sans, sans-serif" font-size="13" font-weight="700" fill="#ffffff">W_max</text>
          <rect x="42" y="192" width="128" height="36" rx="10" fill="#e9eff2"/>
          <text x="106" y="215" text-anchor="middle" font-family="Segoe UI, Noto Sans, sans-serif" font-size="12" font-weight="700" fill="${ink}">Dead State · T₀</text>
          ${pillLabel(171, 266, "CANONICAL FRAMEWORK", "#eef3f5", ink, 224)}
        </g>`;

    case "api-key":
      return `${bg}
        <g transform="translate(744 152)">
          ${panel(0, 0, 342, 298, line, 16)}
          <rect x="20" y="20" width="302" height="114" rx="12" fill="#26343d"/>
          <text x="36" y="46" font-family="Consolas, monospace" font-size="11.5" font-weight="700" fill="#7ec8a7">POST /v1/calculate</text>
          <text x="36" y="70" font-family="Consolas, monospace" font-size="11.5" fill="#b6c6d0">{ "form": "heat", "T_h": 80 }</text>
          <text x="36" y="96" font-family="Consolas, monospace" font-size="11.5" fill="#d4ab4e">200 OK · fx: 0.170</text>
          <text x="36" y="118" font-family="Consolas, monospace" font-size="11" fill="#8ea4b1">keyless · deterministic · CORS enabled</text>
          <rect x="20" y="148" width="302" height="42" rx="9" fill="#fafafa" stroke="${line}"/>
          <circle cx="40" cy="169" r="6" fill="#3f8a63"/>
          <text x="56" y="174" font-family="Consolas, monospace" font-size="12" font-weight="600" fill="${ink}">quantity-quality-mcp</text>
          <rect x="20" y="198" width="302" height="36" rx="9" fill="#fafafa" stroke="${line}"/>
          <circle cx="40" cy="216" r="6" fill="#36566d"/>
          <text x="56" y="221" font-family="Consolas, monospace" font-size="12" font-weight="600" fill="${ink}">exergy-ledger-mcp</text>
          ${pillLabel(171, 266, "KEYLESS · OPENAPI · MCP", "#eef3f5", ink, 224)}
        </g>`;

    case "ledger":
    default:
      return `${bg}
        <g transform="translate(744 152)">
          ${panel(0, 0, 342, 298, line, 16)}
          <text x="26" y="38" font-family="Segoe UI, Noto Sans, sans-serif" font-size="11.5" font-weight="700" letter-spacing="1.5" fill="${muted}">OPEN ENERGY QUALITY LEDGER</text>
          ${[
            ["EIA SEDS", "US fuel &amp; prices", "#36566d"],
            ["Eurostat", "EU industrial heat", "#1f6b5e"],
            ["Ember", "Global generation", "#3f8a63"],
            ["EPA eGRID", "US grid factors", "#9a6f5b"],
          ]
            .map(([src, desc, color], i) => {
              const y = 54 + i * 44;
              return `<rect x="24" y="${y}" width="294" height="36" rx="8" fill="#fafafa" stroke="${line}"/>
              <rect x="34" y="${y + 8}" width="6" height="20" rx="3" fill="${color}"/>
              <text x="50" y="${y + 23}" font-family="Segoe UI, Noto Sans, sans-serif" font-size="12.5" font-weight="700" fill="${ink}">${src}</text>
              <text x="150" y="${y + 23}" font-family="Segoe UI, Noto Sans, sans-serif" font-size="11.5" fill="${muted}">${desc}</text>`;
            })
            .join("")}
          ${pillLabel(171, 266, "EXERGY_LEDGER.PARQUET", "#eef3f5", ink, 232)}
        </g>`;
  }
}

for (const card of cards) {
  const theme = {
    accent: card.accent,
    secondary: card.secondary,
    bgStart: "#fcfdfd",
    bgEnd: "#f1f5f6",
    ink: "#26343d",
    muted: "#52656f",
    subtle: "#6b7c85",
    line: "#d7e0e4",
    pillBg: "#ffffff",
  };

  const fontSize = pickFontSize(card.lines);
  const lineStep = Math.round(fontSize * 1.16);
  const titleStartY = card.lines.length >= 3 ? 214 : 232;
  const titleLastY = titleStartY + (card.lines.length - 1) * lineStep;
  const ruleY = titleLastY + 26;
  const subY = ruleY + 34;
  const tagW = Math.max(108, card.tag.length * 9 + 34);
  const footW = Math.max(120, card.footer.length * 8.2 + 32);

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
<defs>
  <linearGradient id="bg-${card.id}" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0%" stop-color="${theme.bgStart}"/>
    <stop offset="100%" stop-color="${theme.bgEnd}"/>
  </linearGradient>
</defs>
<rect width="1200" height="630" fill="url(#bg-${card.id})"/>
<rect x="0" y="0" width="1200" height="4" fill="${theme.accent}"/>
${exergyFactorBrandMark()}
<text x="114" y="74" font-family="Segoe UI, Noto Sans, sans-serif" font-size="19" font-weight="600" letter-spacing="-0.2" fill="${theme.ink}">Exergy Factor</text>
<rect x="${1124 - tagW}" y="52" width="${tagW}" height="30" rx="15" fill="${theme.pillBg}" stroke="${theme.line}" stroke-width="1.2"/>
<text x="${1124 - tagW / 2}" y="71.5" text-anchor="middle" font-family="Segoe UI, Noto Sans, sans-serif" font-size="11" font-weight="700" letter-spacing="1.8" fill="${theme.muted}">${esc(card.tag)}</text>
<line x1="76" y1="106" x2="1124" y2="106" stroke="${theme.line}" stroke-width="1"/>
${renderArtwork(card.id, theme)}
<text x="76" y="168" font-family="Segoe UI, Noto Sans, sans-serif" font-size="13" font-weight="700" letter-spacing="2.6" fill="${theme.accent}">${esc(card.eyebrow)}</text>
${card.lines
  .map(
    (line, i) =>
      `<text x="76" y="${titleStartY + i * lineStep}" font-family="Georgia, 'Times New Roman', serif" font-size="${fontSize}" font-weight="400" letter-spacing="-1.1" fill="${theme.ink}">${esc(line)}</text>`
  )
  .join("")}
<rect x="76" y="${ruleY}" width="54" height="3.5" rx="1.75" fill="${theme.accent}"/>
${card.subtitle
  .map(
    (line, i) =>
      `<text x="76" y="${subY + i * 28}" font-family="Segoe UI, Noto Sans, sans-serif" font-size="19.5" font-weight="400" fill="${theme.muted}">${esc(line)}</text>`
  )
  .join("")}
<line x1="76" y1="522" x2="1124" y2="522" stroke="${theme.line}" stroke-width="1"/>
<rect x="76" y="542" width="${footW}" height="30" rx="15" fill="${theme.pillBg}" stroke="${theme.line}" stroke-width="1.2"/>
<text x="${76 + footW / 2}" y="561.5" text-anchor="middle" font-family="Segoe UI, Noto Sans, sans-serif" font-size="12.5" font-weight="600" fill="${theme.muted}">${esc(card.footer)}</text>
<text x="1124" y="562" text-anchor="end" font-family="Segoe UI, Noto Sans, sans-serif" font-size="15" font-weight="600" fill="${theme.subtle}">${esc(card.url)}</text>
</svg>`;

  await sharp(Buffer.from(svg)).png({ compressionLevel: 9 }).toFile(card.outPath);
  const metadata = await sharp(card.outPath).metadata();
  if (metadata.width !== 1200 || metadata.height !== 630) {
    throw new Error(`Invalid dimensions for ${card.id}: ${metadata.width}x${metadata.height}`);
  }
}

console.log(JSON.stringify({ generated: cards.length, dimensions: "1200x630", ogDir }));
