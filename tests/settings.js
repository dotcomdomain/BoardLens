const { JSDOM } = require("jsdom"),
  assert = require("node:assert/strict"),
  fs = require("fs");
const dom = new JSDOM(fs.readFileSync("assets/settings.html", "utf8"), {
  runScripts: "outside-only",
});
const win = dom.window,
  doc = win.document,
  state = { ids: [0, 2, 4], allowed: true, depth: 1, time: 1, cpu: 1 };
const find = (id) => doc.getElementById(id);
win.Controls = {
  history: () => JSON.stringify(state.history || []),
  correct: (...args) => (state.corrected = args),
  exportHistory: () => (state.exportHistory = true),
  clearHistory: () => (state.clearHistory = true),
  requestPreview: (...args) => {
    state.preview = args;
  },
  read: () => JSON.stringify(state),
  save: (k, v) => (state[k] = v),
  fen: (v) => (state.fen = v),
  toggle: () => (state.pressed = true),
  returnToBoard: () => (state.returned = true),
  exportLog: () => (state.exported = true),
  clearLog: () => (state.cleared = true),
  forget: () => (state.forgot = true),
};
win.eval(
  ["chess", "recovery", "settings"]
    .map((f) => fs.readFileSync("assets/" + f + ".js", "utf8"))
    .join("\n;\n") +
    "\nwindow.syncStatus=syncStatus;window.showPreview=showPreview",
);
const click = (label) => {
  const candidates = [...doc.querySelectorAll("button")].filter(
    (el) => el.textContent === label && !el.closest("[hidden], [inert]"),
  );
  assert.equal(candidates.length, 1, label);
  candidates[0].click();
};
function move(id, n) {
  const input = find(id);
  input.value = n;
  input.dispatchEvent(new win.Event("input"));
}
assert.equal(find("plies").value, "10");
assert.equal(find("millis").value, "1500");
assert.equal(find("percent").value, "25");
const main = doc.querySelector("main");
function touch(target, type, x, y, count = 1) {
  const point = { identifier: 0, clientX: x, clientY: y };
  const event = new win.Event(type, { bubbles: true, cancelable: true });
  event.touches = Array(count).fill(point);
  event.changedTouches = [point];
  target.dispatchEvent(event);
}
function swipe(target, dx, dy = 0) {
  touch(target, "touchstart", 150, 100);
  touch(target, "touchmove", 150 + dx, 100 + dy);
  touch(target, "touchend", 150 + dx, 100 + dy, 0);
}
function active(name) {
  assert.equal(
    doc.querySelector('nav [aria-pressed="true"]').textContent,
    name,
  );
  assert.equal(find(name.toLowerCase()).hasAttribute("inert"), false);
}
Object.defineProperty(find("pager"), "clientWidth", { value: 400 });
touch(main, "touchstart", 300, 100);
touch(main, "touchmove", 100, 100);
assert.equal(find("pager").style.transform, "translateX(-50%)");
assert.equal(
  doc.querySelector("nav").style.getPropertyValue("--offset"),
  "50%",
);
active("Overlay");
touch(main, "touchmove", 260, 100);
assert.equal(find("pager").style.transform, "translateX(-10%)");
touch(main, "touchend", 260, 100, 0);
assert.equal(find("pager").style.transform, "translateX(0%)");
assert(!find("app").classList.contains("dragging"));
swipe(main, 90);
active("Overlay");
swipe(main, -100);
active("Engine");
swipe(find("plies"), -100);
active("Engine");
swipe(main, -25);
active("Engine");
swipe(main, -85, 120);
active("Engine");
for (const cancel of ["touchcancel", "touchstart", "touchmove"]) {
  touch(main, "touchstart", 150, 100);
  touch(main, cancel, 150, 150, cancel === "touchstart" ? 2 : 1);
  touch(main, "touchend", 20, 100, 0);
  active("Engine");
}
swipe(doc.querySelector("nav"), -100);
active("Board");
swipe(main, -90);
active("Board");
swipe(find("scanBoard"), 100);
active("Board");
swipe(main, 90);
active("Engine");
swipe(main, 90);
active("Overlay");
move("count", 2);
assert.equal(state.count, 2);
assert.equal(state.preview[3], 3);
find("preview").click();
assert.equal(state.preview[6], 1);
click("Compact");
assert.equal(state.preview[0], false);
assert.equal(state.preview[7], false);
click("Floating");
assert.equal(state.floating, 1);
click("Detailed");
assert.equal(state.preview[7], true);
click("Horizontal");
assert.equal(state.preview[2], true);
click("Inside panel");
assert.equal(state.preview[7], false);
click("Compact");
assert.equal(state.preview[7], false);
assert.equal(state.horizontal, 1);
click("Engine");
click("Per core");
assert.equal(state.core0, 25);
move("core0", 0);
assert(find("launch").disabled);
move("core2", 70);
assert(!find("launch").disabled);
assert.equal(state.core2, 70);
move("lines", 2);
move("millis", 1300);
move("plies", 19);
doc.querySelector('[aria-label="Battery saver"]').click();
assert.equal(state.saver, 1);
assert(!find("caps").hidden);
click("Board");
const record = doc.querySelector('[aria-label="Record board scans"]');
assert.equal(record.getAttribute("aria-checked"), "false");
record.click();
assert.equal(state.diagnostics, 1);
click("Export log");
click("Clear log");
assert(state.exported && state.cleared);
move("fen", "abc");
assert(find("launch").disabled);
find("fen").closest("details").open = true;
click("Clear FEN");
assert(find("returnBoard").hidden);
click("Start overlay");
assert(state.pressed);
win.syncStatus(true, true, 0);
assert.equal(find("launch").textContent, "Stop overlay");
assert(!find("returnBoard").hidden);
move("fen", "8/8/8/8/8/8/8/8 w - - 0 1");
assert(find("returnBoard").disabled);
assert(!find("launch").disabled);
move("fen", "");
state.pressed = false;
click("Return to board");
assert(state.returned && !state.pressed);
console.log("Settings interactions and preset migration passed");

const example = {
  board: "....k..." + ".".repeat(48) + "....K...",
  uncertain: [4],
  id: "one",
  time: Date.now(),
  title: "Uncertain on e8",
  turn: "w",
  flip: false,
};
state.history = [example];
win.loadFailures();
assert.equal(doc.querySelectorAll("#scanBoard button").length, 64);
assert(doc.querySelector("#scanBoard .uncertain"));
click("Clear square");
assert(find("scanApply").disabled);
doc.querySelector("#scanPicker [data-piece=k]").click();
assert(!find("scanApply").disabled);
assert(!doc.querySelector("#scanBoard .uncertain"));
click("Resume analysis");
assert.deepEqual(state.corrected, [
  "4k3/8/8/8/8/8/8/4K3 w - - 0 1",
  false,
  "one",
]);
click("Export scans");
click("Delete scans");
assert(state.exportHistory && state.clearHistory);
const priorId = state.preview[8];
find("preview").click();
assert(state.preview[8] > priorId);
win.showPreview(state.preview[8], "abc");
win.showPreview(priorId, "stale");
assert(find("example").src.endsWith("base64,abc"));
const launchNode = find("launch").firstChild;
move("count", 2);
assert.equal(
  find("launch").firstChild,
  launchNode,
  "unchanged launch markup is reused",
);
console.log(
  "Editor validation, corrections and independent history controls passed",
);
