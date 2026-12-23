// Exercise the production session across settings visits without replacing the page.
const fs = require("node:fs");
const assert = require("node:assert/strict");
const config = { engineId: 1, workers: 1, lines: 5, plies: 14 };
let epoch = 0;
const commands = [],
  ready = [],
  updates = [],
  writes = [];
const bridge = {
  generation: () => epoch,
  temperature: () => 0,
  config: () => JSON.stringify(config),
  command: (line) => commands.push(line),
  done: (version) => ready.push(version),
  show: (data, version) => updates.push([JSON.parse(data), version]),
  remember: (data, version) => writes.push([JSON.parse(data), version]),
};
const api = new Function(
  "Lens",
  "document",
  ["chess", "vision", "weights", "recovery", "session"]
    .map((n) => fs.readFileSync("assets/" + n + ".js", "utf8"))
    .join("\n;\n") +
    ";return {applySettings,engineMessage,processImage,frame,game,checkpoint:()=>saved};",
)(bridge, { createElement: () => ({ getContext: () => ({}) }) });
function apply(patch) {
  Object.assign(config, patch);
  commands.length = 0;
  api.applySettings(++epoch);
}
function feed(n = 0, flip = 0) {
  api.processImage({
    width: 640,
    height: 1250,
    data: fs.readFileSync("/tmp/cburnett" + flip + n),
  });
}
function handshake(id) {
  api.engineMessage("uciok", id);
  assert.equal(commands.at(-1), "isready");
  assert(!commands.some((line) => line.startsWith("setoption name Hash ")));
  api.engineMessage("readyok", id);
  assert.equal(ready.at(-1), epoch);
}
assert.deepEqual(commands, ["uci"]);
handshake(1);
feed();
const original = api.checkpoint();
assert(original);
apply({ millis: 850, plies: 11, percent: 35, lines: 3 });
assert.equal(commands[0], "stop");
assert.equal(api.checkpoint(), original);
assert.equal(ready.at(-1), epoch);
feed();
api.engineMessage("bestmove d2d4", 1);
assert.deepEqual(commands.slice(-4), [
  "setoption name MultiPV value 3",
  "setoption name CpuBudget value 35",
  "position fen " + original.fen,
  "go movetime 850 depth 11",
]);
assert(!updates.at(-1)[0].moves);
apply({ engineId: 2, workers: 2, perCore: true });
assert.deepEqual(commands, ["stop", "uci"]);
assert.notEqual(ready.at(-1), epoch);
api.engineMessage("readyok", 1);
assert.notEqual(ready.at(-1), epoch);
handshake(2);
feed();
assert(commands.includes("setoption name Threads value 2"));
const previous = updates.length;
api.engineMessage("failed", 1);
api.engineMessage("bestmove e2e4", 1);
api.frame("", 0, 0, false, epoch - 1, 0);
assert.equal(updates.length, previous);
api.engineMessage(
  "info depth 11 multipv 1 score cp 15 nodes 300 nps 2000 pv e2e4\nbestmove e2e4",
  2,
);
assert.deepEqual(updates.at(-1)[0].moves, ["e2e4"]);
assert.equal(updates.at(-1)[1], epoch);
apply({ compact: 1, floating: 1, horizontal: 1, count: 2 });
feed();
assert.deepEqual(commands, []); // Same search, reuse the cache.
apply({ saver: 1, forget: 1 });
feed();
assert(commands.includes("setoption name Threads value 1"));
assert(commands.includes("setoption name CpuBudget value 30"));
assert.equal(commands.at(-1), "go movetime 400 depth 10");
api.engineMessage("bestmove e2e4", 2);
const stored = writes.length;
apply({ bar: 1 });
feed(1);
assert.equal(updates.at(-1)[0].status, "Waiting");
assert(!commands.some((line) => line.startsWith("go ")));
assert.equal(writes.length, stored);
apply({ bar: 0, forget: 0 });
feed(1);
assert(commands.includes("setoption name MultiPV value 1"));
assert.equal(writes.at(-1)[1], epoch);
api.engineMessage("bestmove e7e5", 2);
apply({ fen: "broken" });
assert.equal(updates.at(-1)[0].status, "Invalid FEN");
assert.notEqual(ready.at(-1), epoch);
apply({ fen: original.fen, side: 2, turn: 2 });
assert.equal(ready.at(-1), epoch);
assert.equal(api.checkpoint(), null);
feed(0, 1);
assert.equal(api.checkpoint().flip, true);
assert.equal(api.game.fen(), original.fen);
apply({ forgetRevision: 1 });
assert.equal(api.checkpoint(), null);
apply({ fen: "", turn: 0, side: 0, engineId: 3, workers: 1, perCore: false });
handshake(3);
feed();
assert.equal(api.checkpoint().flip, false);
console.log(
  "Live settings, stale frames and searches, worker replacement, FEN recovery and bar toggling passed",
);
