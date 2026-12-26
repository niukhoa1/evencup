// The drawing kit: brand colours and fonts from the site, and the few shapes that all diagrams share.
import { readFileSync } from "node:fs";

const read = (path, as) => readFileSync(new URL(`../../${path}`, import.meta.url), as);
const css = read("web/src/styles.css", "utf8");

/** A colour of the site as hex, because not every image viewer knows oklch(). */
function token(name) {
  const [, l, c, h] = css.match(new RegExp(`--color-${name}: oklch\\(([\\d.]+)% ([\\d.]+) ([\\d.]+)\\)`)) ?? [];
  if (!l) throw new Error(`no colour ${name} in styles.css`);
  const a = c * Math.cos(h * Math.PI / 180), b = c * Math.sin(h * Math.PI / 180), L = l / 100;
  const x = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, y = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, z = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return "#" + [4.0767416621 * x - 3.3077115913 * y + 0.2309699292 * z, -1.2684380046 * x + 2.6097574011 * y - 0.3413193965 * z, -0.0041960863 * x - 0.7034186147 * y + 1.707614701 * z]
    .map((v) => Math.round(255 * Math.min(1, Math.max(0, v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055))).toString(16).padStart(2, "0")).join("");
}
export const C = {
  paper: token("paper"), paper2: token("paper-2"), paper3: token("paper-3"), ink: token("ink"), muted: token("muted"), rule: token("rule-2"), card: token("cotton"),
  board: token("board"), boardType: token("board-type"), boardMuted: token("board-muted"), coral: token("accent"), red: token("accent-2"), edge: token("cover-edge"), cover: token("cover"), tint: "#fbe4df",
};
const font = (file) => `data:font/woff2;base64,${read(`web/src/fonts/${file}.woff2`).toString("base64")}`;
const esc = (s) => String(s).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

/** `code` in backticks is set in the mono font. */
export function text(x, y, s, { size = 14, weight = 400, fill = C.ink, anchor = "start" } = {}) {
  const parts = String(s).split("`").map((p, i) => (i % 2 ? `<tspan class="m" font-size="${size - 1}">${esc(p)}</tspan>` : esc(p))).join("");
  return `<text x="${x}" y="${y}" font-size="${size}"${weight === 400 ? "" : ` font-weight="${weight}"`} fill="${fill}"${anchor === "start" ? "" : ` text-anchor="${anchor}"`}>${parts}</text>`;
}
export const lines = (x, y, all, o = {}) => all.map((s, i) => text(x, y + i * (o.gap ?? 19), s, o)).join("");

const KINDS = {
  person: { fill: C.card, stroke: C.rule, title: C.ink, body: C.muted },
  ours: { fill: C.board, stroke: C.board, title: C.boardType, body: C.boardMuted },
  other: { fill: C.paper, stroke: C.edge, dash: "5 4", title: C.ink, body: C.muted },
  open: { fill: C.tint, stroke: C.coral, title: C.ink, body: C.ink },
  file: { fill: C.card, stroke: C.edge, title: C.ink, body: C.muted },
};
/** A box with a title and some lines. `kind` says whose it is; see the legend. */
export function box(x, y, w, h, kind, title, body = [], { cup: c, size = 16, pad = 16, gap = 19 } = {}) {
  const k = KINDS[kind], top = y + pad + size - 3;
  return `<rect class="box" x="${x}" y="${y}" width="${w}" height="${h}" rx="10" fill="${k.fill}" stroke="${k.stroke}" stroke-width="1.2"${k.dash ? ` stroke-dasharray="${k.dash}"` : ""}/>`
    + text(x + pad, top, title, { size, weight: 600, fill: k.title }) + lines(x + pad, top + 23, body, { size: 14, fill: k.body, gap }) + (c ? cup(x + w - pad - 32, y + pad - 4, 0.44, c) : "");
}
export const zone = (x, y, w, h, label) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="16" fill="${C.paper2}"/>` + text(x + 20, y + 27, label, { size: 14, weight: 500, fill: C.muted });

const VESSEL = "M7 15 10 47Q12 66 28 66H36Q52 66 54 47L57 15Z", EAR = "M56 23H60Q72 23 72 35Q72 49 58 49H53.6L54.3 43.6H58Q66.4 43.6 66.4 35Q66.4 28.4 60 28.4H55.6Z";
/** The cup of the site. "sealed" has its lid on; 0, 1 and 2 are the units in an open cup. */
export function cup(x, y, s, state, lid = C.ink) {
  const open = state !== "sealed", glass = `fill="${open ? C.card : C.cover}" stroke="${C.edge}" stroke-width="2"`;
  const level = open && state > 0 ? `<g clip-path="url(#vessel)"><rect x="6" y="${state > 1 ? 27 : 46}" width="52" height="40" fill="${C.coral}"/></g><path d="${VESSEL}" fill="none" stroke="${C.edge}" stroke-width="2"/>` : "";
  return `<g transform="translate(${x} ${y}) scale(${s})"><path d="${EAR}" ${glass}/><path d="${VESSEL}" ${glass}/>${level}${open ? `<path d="M8.4 27H55.6" stroke="${C.red}" stroke-width="2.4"/>` : `<rect x="2" y="9" width="60" height="7" rx="3.5" fill="${lid}"/>`}</g>`;
}

const LINES = { sealed: { stroke: C.ink, width: 2.2 }, open: { stroke: C.red, width: 2.2 }, plain: { stroke: C.muted, width: 1.5 }, off: { stroke: C.muted, width: 1.5, dash: "5 5" } };
/** Straight runs with round corners through the given points. */
export function arrow(points, kind = "plain", { both = false, none = false } = {}) {
  const l = LINES[kind], r = 10;
  let d = `M${points[0]}`;
  for (let i = 1; i < points.length; i++) {
    const [x, y] = points[i], next = points[i + 1], [px, py] = points[i - 1];
    if (px !== x && py !== y) throw new Error(`slanted line to ${points[i]}`);
    if (!next) { d += `L${x} ${y}`; break; }
    d += `L${x - Math.sign(x - px) * r} ${y - Math.sign(y - py) * r}Q${x} ${y} ${x + Math.sign(next[0] - x) * r} ${y + Math.sign(next[1] - y) * r}`;
  }
  return `<path class="arrow" d="${d}" fill="none" stroke="${l.stroke}" stroke-width="${l.width}"${l.dash ? ` stroke-dasharray="${l.dash}"` : ""}${none ? "" : ` marker-end="url(#to-${kind})"`}${both ? ` marker-start="url(#to-${kind})"` : ""}/>`;
}
/** The number of a step, on or beside its arrow. */
export const badge = (x, y, n) => `<circle cx="${x}" cy="${y}" r="12" fill="${C.ink}" stroke="${C.paper}" stroke-width="2"/>` + text(x, y + 4.8, n, { size: 13, weight: 600, fill: C.boardType, anchor: "middle" });

const KEYS = {
  sealed: ["sealed value", 34], open: ["open to view", 34], off: ["outside the chain", 34], plain: ["call or step", 34],
  ours: ["our code", 22], other: ["not ours", 22], person: ["people", 22], file: ["recorded file", 22],
};
/** Explains only what the diagram uses. */
export function legend(x, y, keys, words = {}) {
  let out = "";
  for (const key of keys) {
    const w = KEYS[key][1], label = words[key] ?? KEYS[key][0];
    out += LINES[key] ? arrow([[x, y - 5], [x + w - 4, y - 5]], key) : `<rect x="${x}" y="${y - 13}" width="${w}" height="15" rx="4" fill="${KINDS[key].fill}" stroke="${KINDS[key].stroke}" stroke-width="1.2"${KINDS[key].dash ? ' stroke-dasharray="4 3"' : ""}/>`;
    out += text(x + w + 8, y, label, { size: 13.5, fill: C.muted });
    x += w + 8 + label.length * 7.1 + 24;
  }
  return out;
}

export function page(w, h, title, sub, desc, body, head = true) {
  const marker = Object.entries(LINES).map(([k, l]) => `<marker id="to-${k}" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="${k === "plain" || k === "off" ? 7 : 5.4}" markerHeight="${k === "plain" || k === "off" ? 7 : 5.4}" orient="auto-start-reverse"><path d="M0 0 10 5 0 10Z" fill="${l.stroke}"/></marker>`).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-labelledby="t d"><title id="t">${esc(title)}</title><desc id="d">${esc(desc)}</desc>
<style>@font-face{font-family:Onest;src:url(${font("onest")});font-weight:100 900}@font-face{font-family:Spline;src:url(${font("spline-sans-mono")});font-weight:300 700}text{font-family:Onest,"Segoe UI",Helvetica,Arial,sans-serif}.m{font-family:Spline,Consolas,Menlo,monospace}</style>
<defs>${marker}<clipPath id="vessel"><path d="${VESSEL}"/></clipPath></defs>
<rect width="${w}" height="${h}" rx="20" fill="${C.paper}"/>${head ? text(40, 54, title, { size: 27, weight: 600 }) + text(40, 80, sub, { size: 15, fill: C.muted }) : ""}
${body.flat(9).filter(Boolean).join("\n")}
</svg>
`;
}

export const mark = (x, y, s) => `<g transform="translate(${x} ${y}) scale(${s})"><path fill="${C.ink}" fill-rule="evenodd" d="${EAR}${VESSEL}"/><path d="M9 29H55" stroke="${C.coral}" stroke-width="6"/></g>`;
