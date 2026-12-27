// Draws every diagram in this folder: node docs/diagrams/draw.mjs
// Change the drawing here, never in the .svg files. docs/check.mjs fails when they differ.
import { readFileSync, writeFileSync } from "node:fs";
import { C, arrow, badge, box, cup, legend, lines, mark, page, text, zone } from "./kit.mjs";

const label = (x, y, s, o = {}) => lines(x, y, [s].flat(), { size: 13.5, fill: C.muted, gap: 17, ...o });
const mid = { anchor: "middle" };

export const diagrams = {
  "system-architecture": () => page(1000, 838, "The whole system", "People on top, the chain in the middle, Zama's encryption below.",
    "Each charity pays 9,600 once for the whole season. Charities encrypt lists and send them to the Evencup season contract on BNB Smart Chain testnet. The contract sends one sealed total to the payout vault. The vault releases the same public amount every month through a confidential token. The payout operator opens the capped amounts with Zama's key holders and pays the families outside the chain.", [
      zone(70, 296, 860, 204, "BNB Smart Chain testnet"), zone(70, 562, 860, 158, "Zama Protocol, testnet"),
      arrow([[90, 168], [42, 168], [42, 650], [90, 650]], "off", { both: true }), badge(42, 410, 1), label(56, 244, "proof, signature"),
      arrow([[910, 168], [958, 168], [958, 650], [910, 650]], "off", { both: true }), badge(958, 410, 6), label(944, 244, "opens amounts", { anchor: "end" }),
      box(90, 116, 222, 104, "person", "Charities", ["Pay 9,600 each up front.", "Tick the cards they help.", "Seal the list themselves."]),
      box(389, 116, 222, 104, "person", "Sponsor", ["Lends 28,800 in advance.", "Gets all of it back when", "the season is settled."]),
      box(640, 116, 100, 104, "person", "Families", ["Get cash", "and a slip.", "No wallet."], { pad: 13 }),
      box(772, 116, 138, 104, "person", "Operator", ["Opens the", "capped amounts,", "pays families."], { pad: 13 }),
      arrow([[772, 168], [740, 168]], "off"),
      arrow([[268, 220], [268, 340]], "open"), label(254, 278, "9,600 each, once", { anchor: "end" }),
      arrow([[295, 220], [295, 340]], "sealed"), badge(295, 258, 2), label(313, 263, "sealed list"),
      arrow([[500, 220], [500, 340]], "open", { both: true }), label(515, 263, "advance, and back"),
      arrow([[799, 340], [799, 220]], "open"), badge(799, 258, 5), label(780, 278, "9,600 every month", { anchor: "end" }),
      box(90, 340, 222, 138, "ours", "Evencup", ["The season: lists, seats,", "limits and rounds.", "Adds the lists and caps", "every card, all sealed."]),
      box(389, 340, 222, 138, "ours", "PayoutVault", ["Releases one constant", "amount for every closed", "round, and the refunds", "at the end."]),
      box(688, 340, 222, 138, "other", "Confidential token", ["Test dollars with", "sealed balances.", "Turns 9,600 back into", "ordinary test dollars."]),
      arrow([[312, 420], [389, 420]], "sealed"), badge(350, 420, 4), label(350, 394, "total", mid),
      arrow([[611, 420], [688, 420]], "open"), label(649, 406, "9,600", mid),
      arrow([[201, 478], [201, 548], [500, 548], [500, 604]], "sealed", { both: true }), badge(350, 548, 3), label(217, 530, "add, compare, cap"),
      arrow([[799, 604], [799, 478]], "open"), label(784, 536, "signed 9,600", { anchor: "end" }),
      box(90, 604, 222, 94, "other", "Relayer", ["Has each sealed list", "checked and signed."]),
      box(389, 604, 222, 94, "other", "Coprocessors", ["Do the sums on values", "they cannot read."]),
      box(688, 604, 222, 94, "other", "Key holders", ["Open a value only if the", "chain's access list says so."]),
      box(70, 742, 860, 44, "ours", "", []), text(90, 769, "The site", { size: 16, weight: 600, fill: C.boardType }), text(166, 769, "Static pages on GitHub Pages with recorded seasons. No server, no database, no connection to a chain.", { size: 14, fill: C.boardMuted }),
      legend(70, 818, ["sealed", "open", "off", "ours", "other", "person"]),
    ]),

  "user-flow": () => {
    const X = [196, 390, 584, 778], W = 172, Y = [136, 262, 388, 514, 640], H = 96;
    const lane = (i, name, who) => `<rect x="40" y="${Y[i] - 12}" width="920" height="${H + 24}" rx="14" fill="${i % 2 ? C.paper : C.paper2}"/>` + text(58, Y[i] + 26, name, { size: 15.5, weight: 600 }) + label(58, Y[i] + 46, who);
    const at = (c, r, kind, title, body, o) => box(X[c], Y[r], W, H, kind, title, body, { size: 15, pad: 13, gap: 18, ...o });
    return page(1000, 818, "One month, from every seat", "Start with the family's card, then read from left to right. The last row is what outsiders see.",
      "Five rows: a charity, the contracts, the payout operator, a family and everybody else. The family shows a numbered card, each charity sends a sealed list, the contracts add and cap, the operator opens the final amounts and pays the family. Outsiders see who sent a list and the same withdrawal of 9,600.", [
        lane(0, "A charity", ["for example", "the clinic"]), lane(1, "The contracts", ["Evencup and", "the vault"]), lane(2, "The operator", ["pays for all", "charities"]), lane(3, "A family", ["holds card 41"]), lane(4, "Everyone else", ["reads the chain"]),
        ["Before", "During the month", "The month closes", "Payday"].map((s, i) => text(X[i], 116, s, { size: 14, weight: 500, fill: C.muted })),
        arrow([[282, Y[3]], [282, Y[0] + H]], "off"), arrow([[X[0] + W, 184], [X[1], 184]], "plain"),
        arrow([[476, Y[0] + H], [476, Y[1]]], "sealed"), arrow([[X[1] + W, 310], [X[2], 310]], "sealed"), arrow([[X[2] + W, 310], [X[3], 310]], "sealed"),
        arrow([[670, Y[1] + H], [670, 436], [X[3], 436]], "sealed"), arrow([[864, Y[1] + H], [864, Y[2]]], "open"), arrow([[864, Y[2] + H], [864, Y[3]]], "off"),
        at(0, 3, "person", "Gets a card", ["A number, no name.", "Shows it to each", "place that helps."]), at(0, 0, "person", "Notes card 41", ["The clinic knows its", "own families only."]),
        at(1, 0, "person", "Seals its list", ["One yes or no for", "all 64 cards."]), at(1, 1, "ours", "Checks the seats", ["Too many ticks? The", "last valid list stays."]),
        at(2, 1, "ours", "Adds and caps", ["Three offers of 100,", "limit 200: pays 200."]), at(3, 1, "ours", "Releases 9,600", ["The same amount,", "whoever was helped."]),
        at(3, 2, "person", "Opens amounts", ["Gets 9,600. Sees", "200 for card 41,", "not who gave it."]), at(3, 3, "person", "Gets 200", ["In cash, with a slip.", "No app, no wallet."]),
        label(684, 405, ["sealed", "amounts"]),
        at(1, 4, "open", "Who sent a list", ["and when. Not what", "is in it."]), at(2, 4, "open", "The month closed", ["Nothing about", "any overlap."]), at(3, 4, "open", "9,600 again", ["The same number", "every month."]),
        at(0, 4, "open", "The rules", ["Cards, limits and", "seats are public."]),
        legend(40, 790, ["sealed", "open", "plain", "off", "ours", "person"]),
      ]);
  },

  "data-flow": () => page(1000, 616, "What happens to one yes", "Card 41 has a limit of two units, 200. Three charities tick it. All families are invented.",
    "Three sealed lists go through a seat check into the sum. The sum of three is capped at the limit of two while still sealed. The capped amount goes two ways: the payout operator opens it, and all amounts are added to one sealed total in the vault, which releases the constant 9,600. Each charity can open only one bit, whether its own list was accepted.", [
      ["Clinic", "Food bank", "Refugee project"].map((n, i) => { const y = 124 + i * 92; return [`<rect class="box" x="40" y="${y}" width="190" height="78" rx="10" fill="${C.card}" stroke="${C.rule}" stroke-width="1.2"/>`, text(54, y + 25, n, { size: 15, weight: 600 }), [0, 1, 2].map((k) => cup(54 + k * 33, y + 37, 0.38, "sealed")), label(158, y + 56, "… of 64"), arrow([[230, y + 39], [264, y + 39]], "sealed")]; }),
      box(264, 124, 164, 262, "ours", "submit", ["Is the proof valid?", "", "Did the charity tick", "at most 32 cards?", "(checked sealed)", "", "Yes: keep this list.", "No: keep its last", "valid one."], { size: 17 }),
      arrow([[428, 255], [474, 255]], "sealed"),
      box(474, 124, 218, 262, "ours", "closeRound", ["For each of the 64 cards:"], { size: 17 }),
      text(490, 214, "add", { fill: C.boardMuted }), [0, 1, 2].map((k) => cup(546 + k * 42, 196, 0.44, "sealed", C.boardMuted)),
      text(490, 264, "3 yes votes", { size: 17, weight: 600, fill: C.boardType }), text(490, 300, "cap at the limit", { fill: C.boardMuted }), text(490, 328, "`min(3, 2)` = 2 units", { size: 17, weight: 600, fill: C.boardType }), text(490, 362, "Sealed all the way.", { fill: C.boardMuted }),
      arrow([[692, 184], [740, 184]], "sealed"), arrow([[692, 326], [740, 326]], "sealed"),
      box(740, 124, 220, 120, "person", "The operator opens", ["the amount of each card.", "200 for card 41,", "not who gave it."]), cup(912, 193, 0.5, 2),
      box(740, 266, 220, 120, "ours", "PayoutVault holds", ["all 64 amounts, added to", "one sealed total. No", "person may open it."]),
      arrow([[346, 386], [346, 446]], "sealed"), arrow([[850, 386], [850, 446]], "open"),
      box(264, 446, 262, 92, "person", "That charity opens", ["one bit: list accepted, or not.", "It says nothing about others."], {}),
      box(740, 446, 220, 92, "open", "Public: 9,600", ["The most a month can cost.", "The same every month."], {}),
      label(362, 420, "sealed yes or no"), label(866, 420, "constant"),
      label(40, 466, ["Not sent anywhere:", "names, addresses,", "reasons for the help."]),
      label(588, 466, ["Why not the exact", "total? One charity", "could add a card and", "see if it moves."]),
      legend(40, 588, ["sealed", "open", "ours", "person"]),
    ]),

  "sequence-diagram": () => {
    const N = ["Charity", "Anyone", "Evencup", "PayoutVault", "Token", "Zama", "Operator"], X = N.map((_, i) => 96 + i * 135), top = 112, last = [390, 648, 570, 686, 766, 830, 830];
    const go = (y, a, b, kind, s, o = {}) => { const d = Math.sign(b - a) * 5; return [arrow([[X[a] + d, y], [X[b] - d, y]], kind, o), `<rect x="${(X[a] + X[b]) / 2 - s.length * 3.9}" y="${y - 24}" width="${s.length * 7.8}" height="19" fill="${C.paper2}"/>`, text((X[a] + X[b]) / 2, y - 10, s, { size: 13.5, anchor: "middle" })]; };
    const self = (y, i, s) => [`<rect class="box" x="${X[i] - 62}" y="${y}" width="${124}" height="${18 + s.length * 17}" rx="8" fill="${C.board}"/>`, lines(X[i], y + 22, s, { size: 13, fill: C.boardType, gap: 17, anchor: "middle" })];
    const phase = (y, h) => `<rect x="16" y="${y}" width="968" height="${h}" rx="14" fill="${C.paper2}"/>`, name = (y, s) => `<rect x="30" y="${y + 9}" width="${s.length * 8}" height="19" fill="${C.paper2}"/>` + text(32, y + 24, s, { size: 13.5, weight: 600, fill: C.muted });
    return page(1000, 912, "One round, call by call", "Names in this font are functions of the contracts: `closeRound`.",
      "A charity encrypts with Zama and calls submit on Evencup, then opens its accepted bit. When the round is over anyone calls closeRound, and Evencup sends a sealed total through the token to the vault. Anyone calls withdraw. The vault asks the token to unwrap 9,600, Zama signs the amount and the operator is paid. The operator opens 64 capped amounts through Zama.", [
        phase(166, 240), phase(418, 160), phase(590, 254),
        X.map((x, i) => `<path d="M${x} ${top + 38}V${last[i]}" stroke="${C.rule}" stroke-width="1.5"/>`),
        N.map((n, i) => { const k = [2, 3].includes(i) ? [C.board, C.board, C.boardType] : [4, 5].includes(i) ? [C.paper, C.edge, C.ink] : [C.card, C.rule, C.ink]; return `<rect class="box" x="${X[i] - 58}" y="${top}" width="116" height="38" rx="9" fill="${k[0]}" stroke="${k[1]}" stroke-width="1.2"${[4, 5].includes(i) ? ' stroke-dasharray="5 4"' : ""}/>` + text(X[i], top + 24, n, { size: 15, weight: 600, fill: k[2], anchor: "middle" }); }),
        name(166, "During the round"), name(418, "The round is over"), name(590, "Payout"),
        go(222, 0, 5, "off", "prove 64 sealed answers, get a signature", { both: true }), go(264, 0, 2, "sealed", "`submit(ticks, proof)`"), self(282, 2, ["keep the list if it", "is within its seats"]),
        go(376, 0, 5, "off", "open its own bit: accepted or not", { both: true }),
        go(464, 1, 2, "plain", "`closeRound()`"), self(480, 2, ["add the votes,", "cap every card"]), go(562, 2, 3, "sealed", "sealed total"),
        go(634, 1, 3, "plain", "`withdraw()`"), go(672, 3, 4, "open", "`unwrap` 9,600"), go(712, 5, 4, "open", "signs 9,600"), go(752, 4, 6, "open", "9,600 test dollars"), go(796, 6, 5, "off", "opens 64 cards", { both: true }),
        label(622, 716, "Anyone may hand in this signature.", { anchor: "end" }),
        label(757, 800, "The operator then pays the families, outside the chain.", { anchor: "end" }),
        legend(32, 886, ["sealed", "open", "plain", "off", "ours", "other"]),
      ]);
  },

  hero: () => page(1000, 330, "Evencup", "", "Three charities, a clinic, a food bank and a refugee project, each pour into a covered cup. One open cup is filled exactly to its line.", [
    mark(42, 34, 0.62), text(98, 66, "Evencup", { size: 26, weight: 600 }),
    lines(44, 146, ["The family gets", "a fair amount."], { size: 44, weight: 600, gap: 50 }), lines(44, 244, ["No charity is told", "who else helped."], { size: 25, weight: 500, gap: 33, fill: C.muted }),
    ["Clinic", "Food bank", "Refugee project"].map((n, i) => [cup(478, 44 + i * 92, 0.95, "sealed"), text(560, 76 + i * 92, n, { size: 15, weight: 500 }), text(560, 95 + i * 92, "offers 100", { size: 14, fill: C.muted })]),
    arrow([[688, 80], [718, 80], [718, 172], [752, 172]], "sealed", { none: true }), arrow([[688, 264], [718, 264], [718, 172], [752, 172]], "sealed", { none: true }), arrow([[688, 172], [752, 172]], "sealed"),
    cup(772, 66, 2.6, 2), text(855, 272, "The family gets 200", { size: 16, weight: 600, anchor: "middle" }), text(855, 292, "the agreed limit", { size: 14, fill: C.muted, anchor: "middle" }),
  ], false),

  "season-states": () => page(1000, 580, "The life of a season", "Dark boxes are the phases in the contract. Except for the vote, anyone may move it to the next one.",
    "A season starts in Joining. When every charity has paid and sent a first list and the sponsor has paid the advance, open moves it to Running. Each closeRound stays in Running until the last round, then the season is Finished. A unanimous voteToEnd also finishes it. After all withdrawals settle pays everything out. If the season never opens, everybody takes their money back.", [
      box(40, 214, 216, 128, "ours", "Joining", ["`join` pays the seats.", "`submit` sends a first list.", "`payFloat` pays the", "sponsor's advance."], {}),
      box(392, 214, 216, 128, "ours", "Running", ["`submit` replaces a list.", "`closeRound` once per", "round, then `withdraw`."], {}),
      box(744, 214, 216, 128, "ours", "Finished", ["The last `withdraw`.", "Then `settle`, once."], {}),
      arrow([[256, 278], [392, 278]], "plain"), text(324, 264, "`open`", { anchor: "middle" }), label(324, 302, ["all paid,", "all lists in"], mid),
      arrow([[608, 278], [744, 278]], "plain"), text(676, 264, "last `closeRound`", { size: 13.5, anchor: "middle" }),
      arrow([[440, 214], [440, 160], [560, 160], [560, 214]], "plain"), label(500, 134, "`closeRound` while rounds are left. If a list is missing, the last one counts again.", { ...mid, fill: C.ink }),
      arrow([[570, 342], [570, 392], [800, 392], [800, 342]], "plain"), label(685, 414, "`voteToEnd` by every charity", { ...mid, fill: C.ink }),
      arrow([[148, 342], [148, 438]], "plain"), label(162, 382, ["never opened"], {}),
      box(40, 438, 330, 70, "person", "Everybody takes their money back", ["`leave` after the deadline, `returnFloat`"], { size: 15 }),
      arrow([[890, 342], [890, 438]], "plain"), label(904, 382, "`settle`", { fill: C.ink }),
      box(560, 438, 400, 70, "person", "Settled: 28,800 back to the sponsor", ["Charities share what the withdrawals did not use"], { size: 15 }),
      legend(40, 552, ["plain", "ours", "person"], { ours: "phase in the contract", person: "the money goes back" }),
    ]),

  "component-architecture": () => {
    const file = (x, y, w, name, what) => box(x, y, w, 58, "file", `\`${name}\``, [what], { size: 14.5, pad: 13, gap: 18 });
    return page(1000, 800, "From contract to claim", "Scripts record the numbers. Tests compare the page with the records.",
      "The contracts folder holds the season contracts, 48 tests and 25 deliberate breakages. The measure folder runs seasons on a local fork and on the public testnet and writes JSON records. The web folder turns the records into page data and builds a static site. GitHub Actions tests all three folders on every push to main and on every pull request, and GitHub Pages serves the site.", [
        zone(40, 112, 290, 452, "`contracts/` Solidity, Foundry"), zone(355, 112, 290, 452, "`measure/` TypeScript, viem"), zone(670, 112, 290, 452, "`web/` React, Vite"),
        arrow([[185, 250], [185, 276]], "plain"), arrow([[185, 366], [185, 392]], "plain"), arrow([[185, 466], [185, 488]], "plain"),
        arrow([[395, 220], [375, 220], [375, 430], [395, 430]], "plain"), arrow([[500, 366], [500, 392]], "plain"), 
        arrow([[815, 250], [815, 276]], "plain"), arrow([[815, 366], [815, 392]], "plain"),
        arrow([[310, 202], [395, 202]], "plain"), arrow([[625, 422], [657, 422], [657, 202], [690, 202]], "plain"),
        box(60, 152, 250, 98, "ours", "Evencup, PayoutVault", ["The two contracts.", "No owner, no upgrade."]), box(60, 276, 250, 90, "ours", "48 tests", ["Cap, seats, access, refunds,", "and what one charity sees."]),
        box(60, 392, 250, 74, "ours", "25 breakages", ["Does a test notice each?"]), file(60, 488, 250, "results.json", "25 of 25 noticed"),
        box(395, 152, 230, 98, "ours", "season.ts, record.ts", ["Run seasons on a local copy", "of BSC testnet."]), box(395, 276, 230, 90, "ours", "live.ts", ["Plays one on the testnet.", "check.ts compares it later."]),
        box(395, 392, 230, 74, "file", "Three .json records", ["Two feed the page, one a test."], { pad: 13 }), label(395, 492, ["`draw.ts` draws and hashes the", "answers before any list is", "encrypted. `keystore.ts` and", "`opening.ts` are tested alone."], { gap: 19 }),
        box(690, 152, 250, 98, "ours", "scripts/data.ts", ["Copies named fields, counts", "and test code for the page."]), box(690, 276, 250, 90, "ours", "src/", ["The page and the test", "\"Can you tell who helped?\""]),
        box(690, 392, 250, 74, "ours", "prerender.ts", ["Readable without a script."]), label(690, 500, ["Tests compare the page with", "the contracts and the records."], { gap: 19 }),
        arrow([[185, 564], [185, 612]], "plain"), arrow([[500, 564], [500, 612]], "plain"), arrow([[770, 564], [770, 612]], "plain"), arrow([[900, 564], [900, 612]], "plain"),
        box(40, 612, 768, 74, "other", "GitHub Actions", ["On main and on every pull request: contract, script, page and browser tests, and these documents."]),
        box(832, 612, 128, 74, "other", "Pages", ["`gh-pages`"]),
        box(40, 704, 920, 44, "other", "", []), text(56, 731, "Public testnet", { size: 16, weight: 600 }), text(178, 731, "Two contracts, 39 transactions. Sourcify confirms the source, and `npm run check` reads it all again.", { fill: C.muted }),
        legend(40, 780, ["plain", "ours", "other", "file"]),
      ]);
  },
};

export const render = () => Object.fromEntries(Object.entries(diagrams).map(([name, draw]) => [`${name}.svg`, draw()]));
export const read = (name) => readFileSync(new URL(name, import.meta.url), "utf8").replaceAll("\r\n", "\n");
if (import.meta.main) for (const [name, svg] of Object.entries(render())) { writeFileSync(new URL(name, import.meta.url), svg); console.log(name, `${Math.round(svg.length / 1024)} kB`); }
