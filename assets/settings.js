"use strict";
const $ = (id) => document.getElementById(id);
const bridge = window.Controls;
const pref = bridge
  ? JSON.parse(bridge.read())
  : { ids: [0, 1, 2, 3, 4, 5, 6, 7], allowed: true };
const ids = pref.ids || [];
const settings = Object.assign(
  {
    count: 0,
    compact: 0,
    bar: 0,
    floating: 0,
    horizontal: 0,
    side: 0,
    turn: 0,
    saver: 0,
    forget: 0,
    diagnostics: 0,
    manualCores: 0,
    millis: [600, 1500, 3000][pref.time || 0],
    percent: [50, 25, 100][pref.cpu || 0],
    plies: [14, 10, 18][pref.depth || 0],
    lines: [5, 3, 1][pref.candidates || 0],
  },
  pref,
);
let active = !!pref.active,
  allowed = !!pref.allowed;
const draw = [];
function el(parent, name, cls = "", text = "") {
  const node = document.createElement(name);
  node.className = cls;
  node.textContent = text;
  parent.appendChild(node);
  return node;
}
function save(key, value) {
  settings[key] = value;
  bridge?.save(key, value);
}
function change(key, value) {
  save(key, value);
  if (
    key === "manualCores" &&
    value &&
    !ids.some((id) => settings["core" + id] > 0)
  )
    save("core" + ids[0], settings.percent);
  refresh();
}
function svg(d) {
  return (
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round">' +
    d +
    "</svg>"
  );
}
const tabs = [
  [
    "overlay",
    "Overlay",
    '<path d="m2 8 10-5 10 5-10 5zM2 12l10 5 10-5M2 16l10 5 10-5"/>',
  ],
  [
    "engine",
    "Engine",
    '<rect x="5" y="5" width="14" height="14" rx="3"/><path d="M9 2v3m6-3v3M9 19v3m6-3v3M2 9h3m-3 6h3m14-6h3m-3 6h3M9 9h6v6H9z"/>',
  ],
  [
    "board",
    "Board",
    '<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M3 12h18M12 3v18"/><path fill="currentColor" d="M5 5h6v6H5zm8 8h6v6h-6z"/>',
  ],
];
let tab = "overlay";
for (const [key, name, icon] of tabs) {
  const button = el(document.querySelector("nav"), "button");
  button.innerHTML = svg(icon) + name;
  button.onclick = () => selectTab(key);
  draw.push(() => {
    button.setAttribute("aria-pressed", key === tab);
    $(key).toggleAttribute("inert", key !== tab);
    $(key).setAttribute("aria-hidden", key !== tab);
  });
}
const pager = $("pager");
const nav = document.querySelector("nav");
const tabIndex = (key) => tabs.findIndex(([id]) => id === key);

// One page of travel is one underline width. Only move the two layers while dragging.
function positionTabs(index) {
  pager.style.transform = "translateX(" + -100 * index + "%)";
  nav.style.setProperty("--offset", 100 * index + "%");
}
function selectTab(key) {
  tab = key;
  positionTabs(tabIndex(key));
  if (tab === "board") loadFailures();
  refresh();
  $(key).scrollTop = 0;
}

let swipe;
function settle(key = tab) {
  swipe = null;
  $("app").classList.remove("dragging");
  if (key === tab) positionTabs(tabIndex(tab));
  else selectTab(key);
}
document.addEventListener(
  "touchstart",
  (event) => {
    if (swipe) settle();
    if (
      event.touches.length !== 1 ||
      !event.target.closest("main, nav") ||
      event.target.closest("input, textarea, select, #scanBoard, #scanPicker")
    )
      return;
    swipe = { start: event.touches[0], index: tabIndex(tab) };
  },
  { passive: true },
);

document.addEventListener(
  "touchmove",
  (event) => {
    if (!swipe) return;
    const point = event.touches[0];
    const dx = point.clientX - swipe.start.clientX;
    if (!swipe.width) {
      const dy = Math.abs(point.clientY - swipe.start.clientY);
      if (dy > 10 && dy > Math.abs(dx)) {
        swipe = null;
        return;
      }
      if (Math.abs(dx) < 8 || Math.abs(dx) < 1.5 * dy) return;
      swipe.width = pager.clientWidth || window.innerWidth;
      $("app").classList.add("dragging");
    }
    const next = tabs[swipe.index - Math.sign(dx)]?.[0];
    if (next && next !== tab && next !== swipe.preview) {
      $(next).scrollTop = 0;
      swipe.preview = next;
    }
    const progress = Math.max(-1, Math.min(1, dx / swipe.width));
    positionTabs(
      Math.max(0, Math.min(tabs.length - 1, swipe.index - progress)),
    );
  },
  { passive: true },
);

document.addEventListener("touchcancel", () => {
  if (swipe) settle();
});
document.addEventListener(
  "touchend",
  (event) => {
    if (!swipe) return;
    const { start, index, width } = swipe;
    const end = event.changedTouches[0];
    if (!width || start.identifier !== end.identifier || event.touches.length)
      return settle();
    event.preventDefault();
    const dx = end.clientX - start.clientX;
    settle(Math.abs(dx) >= 48 ? tabs[index - Math.sign(dx)]?.[0] : tab);
  },
  { passive: false },
);

function card(parent, title) {
  if (title) el(parent, "h2", "", title);
  return el(parent, "article");
}
function item(parent, title, desc) {
  const box = el(parent, "div", "item"),
    row = el(box, "div", "row");
  el(row, "h3", "", title);
  const p = el(box, "p", "", desc);
  if (!desc) p.hidden = true;
  return { box, row, p };
}
function segment(parent, key, title, desc, labels) {
  const { box } = item(parent, title, desc);
  const group = el(box, "div", "segments");
  group.setAttribute("role", "group");
  group.setAttribute("aria-label", title);
  labels.forEach((label, i) => {
    const btn = el(group, "button", "", label);
    btn.onclick = () => change(key, i);
    draw.push(() => btn.setAttribute("aria-pressed", settings[key] === i));
  });
  return box;
}
function toggle(parent, key, title, desc, inverse = false) {
  const { box, row } = item(parent, title, desc);
  const btn = el(row, "button", "switch");
  btn.setAttribute("role", "switch");
  btn.setAttribute("aria-label", title);
  box.onclick = () => change(key, 1 - settings[key]);
  draw.push(() =>
    btn.setAttribute("aria-checked", !!settings[key] !== inverse),
  );
  return box;
}
function slider(parent, key, title, desc, min, max, step, format = (x) => x) {
  const { box, row } = item(parent, title, desc);
  const output = el(row, "output");
  const r = el(box, "input");
  r.type = "range";
  r.min = min;
  r.max = max;
  r.step = step;
  r.id = key;
  output.setAttribute("for", key);
  r.setAttribute("aria-label", title);
  r.oninput = () => {
    let n = Number(r.value);
    if (key.startsWith("core") && n === 5)
      n = (settings[key] || 0) >= 10 ? 0 : 10;
    change(key, n);
  };
  draw.push(() => {
    const n = settings[key] ?? 0;
    r.value = n;
    r.style.setProperty("--progress", (100 * (n - min)) / (max - min) + "%");
    output.textContent = format(n);
    r.setAttribute("aria-valuetext", format(n));
  });
  return box;
}
const display = card($("displaySettings"), "Move suggestions");
slider(
  display,
  "count",
  "Arrows on the board",
  "Show up to three ranked moves together.",
  0,
  2,
  1,
  (n) => n + 1,
);
segment(
  display,
  "compact",
  "Move panel",
  "Tap the piece icon to fold or expand. Tap the move to cycle.",
  ["Detailed", "Compact"],
);
const bar = card($("displaySettings"), "Evaluation");
toggle(
  bar,
  "bar",
  "Score bar",
  "Shows which side is ahead. Positive favors White.",
  true,
);
const placement = segment(
  bar,
  "floating",
  "Bar placement",
  "Keep the bar with the moves or drag it independently.",
  ["Inside panel", "Floating"],
);
const barOrientation = segment(
  bar,
  "horizontal",
  "Direction",
  "Tap the bar during play to rotate it.",
  ["Vertical", "Horizontal"],
);
const engine = $("engine");
const power = card(engine, "Power");
toggle(
  power,
  "saver",
  "Battery saver",
  "Use one worker at up to 30%, with shorter searches.",
);
const modes = segment(
  power,
  "manualCores",
  "CPU control",
  "Automatic uses one search thread. Adding cores can increase heat.",
  ["Automatic", "Per core"],
);
const percent = slider(
  power,
  "percent",
  "CPU limit",
  "Lower values give the engine more rest.",
  10,
  100,
  5,
  (n) => n + "%",
);
const coreWrap = el(engine, "div");
const summary = el(coreWrap, "p", "hint");
const coreCard = card(coreWrap);
if (!ids.length)
  el(
    power,
    "p",
    "subtle",
    "Android did not report individual cores. The CPU limit applies to one search thread.",
  );
ids.forEach((id) =>
  slider(coreCard, "core" + id, "Core " + id, "", 0, 100, 5, (n) =>
    n ? n + "%" : "Off",
  ),
);
const search = card(engine, "Search limits");
slider(
  search,
  "millis",
  "Thinking time",
  "Maximum time to analyze each position.",
  100,
  5000,
  100,
  (n) => (n / 1000).toFixed(1) + " s",
);
slider(
  search,
  "plies",
  "Search depth",
  "How many half-moves to look ahead. Search stops at the first limit.",
  4,
  24,
  1,
);
slider(
  search,
  "lines",
  "Moves to compare",
  "Tap the move panel to cycle through these choices.",
  1,
  5,
  1,
);
const caps = el(engine, "p", "hint");
caps.id = "caps";
el(engine, "p", "subtle", "Stockfish 19 Lite  ·  On-device analysis");
const board = $("board");
const scans = card(board, "Failed scans");
const scanIntro = el(scans, "div", "item");
const scanHeading = el(scanIntro, "h3");
el(
  scanIntro,
  "p",
  "",
  "BoardLens automatically keeps the last 10 failed positions on this phone, separately from the diagnostic log. No screenshots.",
);
const scanList = el(scanIntro, "select", "scanControl");
scanList.id = "scanList";
scanList.setAttribute("aria-label", "Choose a failed scan");
const editor = el(scans, "div", "scanEditor");
const scanReason = el(editor, "h3", "scanReason");
const scanNote = el(editor, "p");
const scanBoard = el(editor, "div");
scanBoard.id = "scanBoard";
scanBoard.setAttribute("role", "group");
scanBoard.setAttribute("aria-label", "Detected position");
const squareStatus = el(editor, "div", "row");
const squareName = el(squareStatus, "strong");
squareName.setAttribute("aria-live", "polite");
const resetScan = el(squareStatus, "button", "link", "Reset edits");
const scanPicker = el(editor, "div");
scanPicker.id = "scanPicker";
const scanOptions = el(editor, "div", "scanOptions");
function colorChoice(label, id) {
  const line = el(scanOptions, "label", "", label);
  const select = el(line, "select", "scanControl");
  select.id = id;
  el(select, "option", "", "White").value = "w";
  el(select, "option", "", "Black").value = "b";
  select.onchange = () => {
    draft.dirty = true;
    paintScan();
  };
  return select;
}
const scanFlip = colorChoice("Bottom side", "scanFlip");
const scanTurn = colorChoice("To move", "scanTurn");
const scanError = el(editor, "p");
scanError.id = "scanError";
scanError.setAttribute("role", "alert");
el(
  editor,
  "p",
  "",
  "Return to this position after applying. Corrections reset move counters and assume no castling or en passant rights.",
);
const scanApply = el(editor, "button", "action", "Resume analysis");
scanApply.id = "scanApply";
const scanActions = el(editor, "div", "logActions");
el(scanActions, "button", "logExport", "Export scans").onclick = () =>
  bridge?.exportHistory();
el(scanActions, "button", "logClear", "Delete scans").onclick = () =>
  bridge?.clearHistory();

let failures = [],
  draft;
const pieceTypes = "KQRBNP";
const pieceNames = ["king", "queen", "rook", "bishop", "knight", "pawn"];
function pieceName(piece) {
  if (piece === ".") return "Empty";
  return (
    (piece === piece.toUpperCase() ? "White " : "Black ") +
    pieceNames[pieceTypes.indexOf(piece.toUpperCase())]
  );
}
function pieceIcon(node, piece) {
  node.classList.toggle(
    "ivory",
    piece !== "." && piece === piece.toUpperCase(),
  );
  node.textContent =
    piece === "." ? "" : "♚♛♜♝♞♟"[pieceTypes.indexOf(piece.toUpperCase())] + "︎";
}
function squareAt(i) {
  const n = scanFlip.value === "b" ? 63 - i : i;
  return "abcdefgh"[n % 8] + (8 - Math.floor(n / 8));
}
const scanSquares = Array.from({ length: 64 }, (_, i) => {
  const btn = el(
    scanBoard,
    "button",
    (i + Math.floor(i / 8)) % 2 ? "slate" : "pale",
  );
  btn.dataset.index = i;
  btn.onclick = () => {
    draft.square = i;
    paintScan();
  };
  return btn;
});
const scanChoices = [...pieceTypes, ...pieceTypes.toLowerCase(), "."].map(
  (piece) => {
    const btn = el(scanPicker, "button");
    btn.dataset.piece = piece;
    btn.setAttribute("aria-label", pieceName(piece));
    if (piece === ".") btn.textContent = "Clear square";
    else pieceIcon(btn, piece);
    btn.onclick = () => {
      draft.cells[draft.square] = piece;
      draft.confirmed.add(draft.square);
      draft.dirty = true;
      paintScan();
    };
    return btn;
  },
);
function correctedFen() {
  const cells = draft.cells.slice();
  if (scanFlip.value === "b") cells.reverse();
  scanError.textContent = "";
  return boardFen(cells.join(""), scanTurn.value, (reason) => {
    scanError.textContent =
      {
        "invalid piece count or missing/duplicate king":
          "Check the pieces. Each side needs one king, at most eight pawns and at most 16 pieces.",
        "non-moving king in check":
          "The king in check must be on the side to move.",
        "pawn on back rank": "Replace pawns on the first or last rank.",
      }[reason] || "Check the pieces before resuming.";
    return null;
  });
}
function paintScan() {
  const { row, cells, square, confirmed } = draft;
  let flagged = 0;
  scanSquares.forEach((btn, i) => {
    const coord = squareAt(i);
    const uncertain = row.uncertain.includes(i) && !confirmed.has(i);
    if (uncertain) flagged++;
    btn.classList.toggle("uncertain", uncertain);
    btn.setAttribute("aria-pressed", i === square);
    btn.setAttribute(
      "aria-label",
      coord + " " + pieceName(cells[i]) + (uncertain ? " uncertain" : ""),
    );
    pieceIcon(btn, cells[i]);
    if (i % 8 === 0) el(btn, "span", "rank", coord[1]);
    if (i >= 56) el(btn, "span", "file", coord[0]);
  });
  scanChoices.forEach((btn) =>
    btn.setAttribute("aria-pressed", btn.dataset.piece === cells[square]),
  );
  const score = row.pieces?.[square]?.confidence;
  squareName.textContent =
    squareAt(square) +
    " · " +
    pieceName(cells[square]) +
    (confirmed.has(square)
      ? " · Edited"
      : Number.isFinite(score)
        ? " · Confidence " + Math.round(score * 100) + "%"
        : "");
  scanNote.textContent =
    (flagged ? "Amber marks uncertain squares. " : "") +
    "Tap a square, then choose a piece or clear it.";
  scanApply.disabled = !correctedFen();
}
function openScan(row) {
  draft = {
    row,
    cells: [...row.board],
    square: row.uncertain[0] ?? 0,
    confirmed: new Set(),
    dirty: false,
  };
  scanList.value = row.id;
  scanReason.textContent = row.title || row.reason;
  scanFlip.value = row.flip ? "b" : "w";
  scanTurn.value = row.turn;
  paintScan();
}
scanList.onchange = () =>
  openScan(failures.find((row) => row.id === scanList.value));
resetScan.onclick = () => openScan(draft.row);
scanApply.onclick = () => {
  const position = correctedFen();
  if (position) bridge?.correct(position, scanFlip.value === "b", draft.row.id);
};
function loadFailures(force = false) {
  const records = JSON.parse(bridge?.history?.() || "[]");
  if (
    !force &&
    failures.length &&
    records[0]?.id === failures[0].id &&
    records.length === failures.length
  )
    return;
  failures = records;
  scanHeading.textContent = failures.length
    ? failures.length + " of 10 saved"
    : "No failed scans yet";
  scanList.hidden = editor.hidden = !failures.length;
  scanList.textContent = "";
  if (!failures.length) {
    draft = null;
    return;
  }
  for (const row of failures) {
    const date = new Date(row.time);
    const label =
      date.toLocaleDateString(undefined, { month: "short", day: "numeric" }) +
      " · " +
      date.toLocaleTimeString() +
      " · " +
      row.title;
    el(scanList, "option", "", label).value = row.id;
  }
  if (
    !force &&
    draft?.dirty &&
    failures.some((row) => row.id === draft.row.id)
  ) {
    scanList.value = draft.row.id;
  } else openScan(failures[0]);
}
window.loadFailures = loadFailures;
loadFailures();
const boardCard = card(board, "Board detection");
segment(
  boardCard,
  "side",
  "Your pieces",
  "Keep your side at the bottom. Override Auto if the colors look reversed.",
  ["Auto", "White", "Black"],
);
segment(
  boardCard,
  "turn",
  "Who moves first?",
  "Used when opening an unfamiliar position. Bottom means the side nearest you.",
  ["Bottom", "White", "Black"],
);
const memory = card(board, "Resume");
toggle(
  memory,
  "forget",
  "Remember position",
  "Save one position and piece templates on this phone. Turning this off clears them.",
  true,
);
const erase = el(memory, "button", "link", "Forget saved position");
erase.onclick = () => {
  bridge?.forget();
  erase.textContent = "Position cleared";
  setTimeout(() => (erase.textContent = "Forget saved position"), 2000);
};
const logs = card(board, "Diagnostics");
toggle(
  logs,
  "diagnostics",
  "Record board scans",
  "Save recent board positions, recognition scores, retries and engine moves locally. No screenshots. Turn off after testing.",
);
el(
  logs,
  "p",
  "",
  "Reproduce the issue, then export the text file and attach it in chat. Nothing is sent automatically.",
);
const actions = el(logs, "div", "logActions");
el(actions, "button", "logExport", "Export log").onclick = () =>
  bridge?.exportLog();
el(actions, "button", "logClear", "Clear log").onclick = () =>
  bridge?.clearLog();
const advanced = card(board);
const details = el(advanced, "details");
el(details, "summary", "", "Custom position");
el(
  details,
  "p",
  "",
  "Paste a six-field FEN for exact turn and castling rights. Leave empty for automatic recognition.",
);
const fen = el(details, "textarea");
fen.id = "fen";
fen.placeholder = "Starting FEN";
fen.value = settings.fen || "";
fen.rows = 3;
fen.spellcheck = false;
fen.setAttribute("aria-label", "Starting FEN");
fen.oninput = () => {
  bridge?.fen(fen.value);
  refresh();
};
const clear = el(details, "button", "link", "Clear FEN");
clear.onclick = () => {
  fen.value = "";
  fen.oninput();
};
if (fen.value) details.open = true;
let previewRank = 0,
  previewKey = "",
  previewId = 0,
  launchHtml = "";
// Called by the app when a preview finishes rendering off the page thread.
function showPreview(id, data) {
  if (id !== previewId) return;
  $("example").src = "data:image/png;base64," + data;
}
$("preview").onclick = () => {
  previewRank = (previewRank + 1) % Math.min(3, settings.lines);
  refresh();
};
function refresh() {
  draw.forEach((update) => update());
  const {
    count,
    compact,
    bar,
    horizontal,
    manualCores,
    saver,
    lines,
    plies,
    millis,
    percent: cpu,
  } = settings;
  const per = !!manualCores && ids.length > 0;
  const chosen = ids.filter((id) => settings["core" + id] > 0);
  const nr = Math.min(lines, saver ? 3 : 5);
  const args = [
    !compact,
    !bar,
    !!horizontal,
    count + 1,
    nr,
    Math.min(plies, saver ? 10 : 24),
    previewRank % nr,
    !!settings.floating,
  ];
  if (bridge && previewKey !== args.join()) {
    previewKey = args.join();
    bridge.requestPreview(...args, ++previewId);
  }
  placement.hidden = !!bar;
  barOrientation.hidden = !!bar || !settings.floating;
  modes.hidden = !ids.length || !!saver;
  percent.hidden = per || !!saver;
  coreWrap.hidden = !per || !!saver;
  summary.textContent = chosen.length
    ? chosen.length +
      " of " +
      ids.length +
      " cores selected. Each slider sets a CPU time target. Slide left to turn a core off. Android may reassign work."
    : "Select at least one core to start.";
  caps.hidden = !saver;
  caps.textContent =
    "Saver limits this search to " +
    Math.min(millis, 400) / 1000 +
    " s, depth " +
    Math.min(plies, 10) +
    " and " +
    nr +
    " ranked " +
    (nr === 1 ? "move." : "moves.");
  erase.hidden = !!settings.forget;
  const none = per && !chosen.length && !saver;
  const text = fen.value.trim();
  const invalid =
    text &&
    (!new Chess().validate_fen(text).valid ||
      !text.split(" ")[0].includes("K") ||
      !text.split(" ")[0].includes("k"));
  const msg = none
    ? "Select a core in Engine or use Automatic"
    : invalid
      ? "Check your FEN in Board"
      : "";
  const launch = $("launch");
  launch.classList.toggle("stop", active);
  launch.disabled = !active && !!msg;
  $("returnBoard").hidden = !active;
  $("returnBoard").disabled = !!msg;
  const html =
    svg(
      active
        ? '<rect x="5" y="5" width="14" height="14" rx="2" fill="currentColor"/>'
        : '<path d="M6 4v16l14-8Z" fill="currentColor"/>',
    ) +
    (active
      ? "Stop overlay"
      : allowed
        ? "Start overlay"
        : "Allow overlay access");
  // Rebuilding the SVG markup on every slider tick forces needless layout.
  if (html !== launchHtml) launch.innerHTML = launchHtml = html;
  $("pill").textContent = active ? "On" : "Off";
  $("pill").classList.toggle("active", active);
  $("note").textContent = active
    ? msg || "Changes apply when you return to the board."
    : msg ||
      (!allowed
        ? "Allow BoardLens to appear over other apps."
        : "Share the entire screen for accurate arrows.");
}
function syncStatus(on, granted, horizontal, compact = settings.compact) {
  if (
    active === on &&
    allowed === granted &&
    horizontal === settings.horizontal &&
    compact === settings.compact
  )
    return;
  active = on;
  allowed = granted;
  settings.horizontal = horizontal;
  settings.compact = compact;
  refresh();
}
$("returnBoard").onclick = () => bridge?.returnToBoard();
$("launch").onclick = () => bridge?.toggle();
$("help").onclick = () => {
  $("guide").hidden = false;
  $("close").focus();
};
$("close").onclick = () => {
  $("guide").hidden = true;
  $("help").focus();
};
refresh();
