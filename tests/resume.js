const fs = require("fs"),
  assert = require("node:assert/strict");
const source = ["chess", "vision", "weights", "recovery", "session"]
  .map((n) => fs.readFileSync("assets/" + n + ".js", "utf8"))
  .join("\n;\n");
const create = new Function(
  "Lens",
  "document",
  source +
    '\nreturn {game,processImage,identities,rescan,engineMessage,disableNet(){predictGlyph=()=>{throw Error("unexpected neural inference")}}}',
);
function session(cfg = {}, fast = false) {
  const state = {
    writes: [],
    commands: [],
    events: [],
    failures: [],
    pending: "",
  };
  const api = create(
    {
      diagnostic: (s) => state.events.push(JSON.parse(s)),
      failure: (s) => state.failures.push(JSON.parse(s)),
      correction: () => {
        const value = state.pending;
        state.pending = "";
        return value;
      },
      config: () => JSON.stringify(cfg),
      temperature: () => 0,
      generation: () => 0,
      region: () => {},
      retryScan: () => (state.retried = true),
      command: (s) => state.commands.push(s),
      show: (s) => (state.result = JSON.parse(s)),
      remember: (s) => state.writes.push(s),
    },
    { createElement: () => ({ getContext: () => ({}) }) },
  );
  if (fast) api.disableNet();
  state.feed = (im, cropped = false) =>
    api.processImage(im, cropped && im.width === 592 ? 24 : 0,
      cropped && [592, 640].includes(im.height) ? 301 : 0, cropped);
  state.retry = api.rescan;
  state.reply = api.engineMessage;
  state.fen = () => api.game.fen();
  state.saved = () => state.writes.at(-1);
  return state;
}
const mid = (f) => ({
  width: 623,
  height: 623,
  data: fs.readFileSync("/tmp/boardlens-" + f + "base"),
});
const image = (i, crop = false) => {
  const data = fs.readFileSync("/tmp/cburnett0" + i);
  return {
    width: 640,
    height: crop ? 640 : 1250,
    data: crop ? data.subarray(301 * 2560, 941 * 2560) : data,
  };
};
const fen = "r3kn1r/1R2pp1p/2p1b3/p2pP3/3P2p1/q1NB4/P1PQN2P/4K2R";
for (let flip of [0, 1]) {
  const cold = session();
  cold.feed(mid(flip));
  assert.equal(cold.fen(), fen + (flip ? " b" : " w") + " - - 0 1");
  assert(cold.result.estimated);
  const resumed = session({ checkpoint: cold.saved() }, true);
  resumed.feed(mid(flip));
  assert.equal(resumed.fen(), cold.fen());
  const turned = session({ checkpoint: cold.saved(), turn: flip ? 1 : 2 });
  turned.feed(mid(flip));
  assert.equal(turned.fen().split(" ")[1], flip ? "w" : "b");
}
const root = session({}, true);
root.feed(image(0));
const learned = root.saved();
root.feed(image(1, true), true);
const next = session({ checkpoint: root.saved() }, true);
next.feed(image(1));
assert.equal(next.fen(), root.fen());
assert.match(next.fen(), / b KQkq e3 0 1$/);
const advanced = session({ checkpoint: root.saved() }, true);
advanced.feed(image(2));
assert.match(advanced.fen(), / w KQkq e6 0 2$/);
const fallback = session({ checkpoint: learned }, true);
fallback.feed(mid(0));
assert.equal(fallback.fen(), fen + " w - - 0 1");
const explicit = fen + " w Kkq - 0 15";
const manual = session({ fen: explicit }, true);
manual.feed(mid(0));
const again = session({ fen: explicit, checkpoint: manual.saved() }, true);
again.feed(mid(0));
assert.equal(again.fen(), explicit);
const swapped = mid(0);
for (let y = 0; y < 78; y++) {
  const offset = ((5 * 78 + y) * 623 + 2 * 78) * 4;
  const a = swapped.data.subarray(offset, offset + 78 * 4),
    b = swapped.data.subarray(offset + 78 * 4, offset + 156 * 4),
    temp = Buffer.from(a);
  a.set(b);
  b.set(temp);
}
const changed = session({ checkpoint: fallback.saved() });
changed.feed(swapped);
assert.notEqual(changed.fen(), fallback.fen());
const off = session({ forget: 1 });
off.feed(mid(0));
assert.equal(off.writes.length, 0);
console.log(
  "Resume, template-only verification, turn, FEN, swapped pieces and fallback checks passed",
);
for (const theme of ["cburnett", "merida", "chessnut", "pirouetti", "alpha"]) {
  for (const flip of [0, 1]) {
    const start = session();
    start.feed({
      width: 640,
      height: 1250,
      data: fs.readFileSync("/tmp/" + theme + flip + "0"),
    });
    const im = {
      width: 640,
      height: 1250,
      data: fs.readFileSync("/tmp/mid-" + theme + flip),
    };
    const custom = session({ checkpoint: start.saved() });
    custom.feed(im);
    const cold = session();
    cold.feed(im);
    const resume = session({ checkpoint: custom.saved() });
    resume.feed(im);
    assert.equal(custom.fen().split(" ")[0], fen);
    assert.equal(resume.fen(), custom.fen());
    if (["cburnett", "merida", "chessnut"].includes(theme))
      assert.equal(cold.fen().split(" ")[0], fen);
    else if (!cold.saved()) assert.equal(cold.result.status, "Check board");
    else assert.equal(cold.fen().split(" ")[0], fen);
  }
}

const missed = session({}, true);
missed.feed(image(0));
const small = {
  width: 640,
  height: 640,
  data: fs.readFileSync("/tmp/mid-crop"),
};
missed.feed(small, true);
assert.equal(missed.result.status, "Check board");
missed.feed(small);
assert.equal(missed.fen().split(" ")[0], fen);
console.log(
  "Five calibrated themes, both orientations, confidence rejection and missed-move recovery passed",
);
for (const flip of [0, 1]) {
  const board = (name) => ({
    width: 623,
    height: 1280,
    data: fs.readFileSync("/tmp/" + name + flip),
  });
  const position = "5r2/2pR1pkp/ppP1r3/3Nbp2/4p3/P7/1P3PPP/1K5R";
  const boot = session();
  boot.feed(board("opening"));
  assert(boot.saved());
  const manual = session({ fen: position + " w - - 2 24" }, true);
  manual.feed(board("kg7"));
  assert(manual.saved());
  for (const cfg of [{}, { checkpoint: boot.saved() }]) {
    const current = session(cfg);
    current.feed(board("kg7"));
    assert.equal(current.fen().split(" ")[0], position);
    const again = session({ checkpoint: current.saved() }, true);
    again.feed(board("kg7"));
    again.retry();
    again.feed(board("kg7"));
    assert.equal(again.fen(), current.fen());
  }
}
console.log("Ivory pieces after Kg7, calibration and restart passed");

for (const flip of [0, 1]) {
  const frame = (name) => ({
    width: 623,
    height: 1280,
    data: fs.readFileSync("/tmp/" + name + flip),
  });
  const previous = "5r2/2pR1pkp/ppPr4/3Nbp2/4p3/P7/1P3PPP/1KR5 w - - 3 25";
  const expected = "5r2/2p2pkp/ppPb4/3N1p2/4p3/P7/1P3PPP/1KR5 w - - 0 26";
  const cfg = { fen: previous };
  const live = session(cfg);
  live.feed(frame("rd6"));
  assert(live.saved());
  const checkpoint = live.saved();
  live.feed(frame("bxd6"), true);
  assert.equal(live.fen(), expected);
  const restarted = session({ ...cfg, checkpoint });
  restarted.feed(frame("bxd6"));
  assert.equal(restarted.fen(), expected);
  const blocked = session({ ...cfg, checkpoint });
  blocked.feed(frame("opening"));
  assert.equal(blocked.result.status, "Check board");
  blocked.retry();
  assert(blocked.retried);
  blocked.feed(frame("rd6"));
  assert.equal(blocked.fen(), previous);
  const fresh = session({ turn: 1 });
  fresh.feed(frame("bxd6"));
  assert.equal(fresh.fen().split(" ")[0], expected.split(" ")[0]);
  const bad = JSON.parse(fresh.saved());
  for (const key of Object.keys(bad.bank))
    if (key.startsWith("k")) {
      bad.bank["p9"] = bad.bank[key];
      delete bad.bank[key];
    }
  const retry = session({ checkpoint: JSON.stringify(bad), turn: 1 });
  retry.feed(frame("bxd6"));
  assert.equal(retry.fen(), fresh.fen());
}
console.log("Rxd6 Bxd6 live, restart and stale calibration passed");

assert.equal(root.events.length, 0);
const logged = session({ diagnostics: 1, fen: explicit });
logged.feed(image(0));
assert.equal(logged.result.status, "Check board");
logged.retry();
logged.feed(mid(0));
const entry = (name) => logged.events.find((row) => row.event === name);
assert.equal(entry("grid").inkDarkLight.length, 64);
assert(entry("rejected").pieces[0].confidence > 0);
assert(entry("custom position mismatch"));
assert(entry("manual retry"));
assert.equal(entry("engine search").fen, explicit);
assert(!JSON.stringify(logged.events).includes("jpeg"));
console.log("Opt-in recognition failure, retry and engine log passed");

// Failure history works independently of verbose logging. A correction is
// consumed once, even when the next image is a crop from the running overlay.
for (const flip of [false, true]) {
  const scan = session({ fen: root.fen(), side: flip ? 2 : 1 });
  const board = mid(Number(flip));
  scan.feed(board);
  assert.equal(scan.result.status, "Check board");
  assert.equal(scan.failures.length, 1);
  const record = scan.failures[0];
  const canonical = fen
    .replaceAll("/", "")
    .replace(/\d/g, (n) => ".".repeat(+n));
  assert.equal(
    record.board,
    flip ? [...canonical].reverse().join("") : canonical,
  );
  assert.equal(record.flip, flip);
  assert.match(record.turn, /^[wb]$/);
  assert(record.title && record.reason);
  assert(Array.isArray(record.uncertain));
  assert.equal(record.ink.length, 64);
  assert(record.ink.every((v) => Number.isInteger(v) && v >= 0 && v <= 1000));
  assert(Object.keys(record.pieces).length > 0);
  assert(!scan.commands.some((cmd) => cmd.startsWith("position fen ")));

  // Simulate replacing the c3 knight with a bishop, then override the turn.
  const corrected =
    fen.replace("q1NB4", "q1BB4") + (flip ? " w" : " b") + " - - 0 1";
  const correction = (expires) =>
    JSON.stringify({ fen: corrected, flip, expires, ink: record.ink });
  scan.pending = correction(Date.now() - 1000);
  scan.feed(board, true);
  assert.equal(scan.result.status, "Check board");
  assert.equal(scan.result.reason, "Correction mismatch");
  assert.equal(scan.pending, "");
  assert(!scan.commands.includes("position fen " + corrected));
  const other = session();
  other.pending = correction(Date.now() + 180000);
  other.feed(image(0));
  assert.equal(other.result.status, "Check board");
  assert(!other.commands.some((cmd) => cmd.startsWith("position fen ")));
  scan.pending = correction(Date.now() + 180000);
  scan.feed(board, true);
  assert.equal(scan.pending, "");
  assert.equal(scan.fen(), corrected);
  assert.equal(scan.result.flip, flip);
  assert.equal(scan.result.estimated, true);
  assert.equal(JSON.parse(scan.saved()).fen, corrected);
  assert(scan.commands.includes("position fen " + corrected));
  assert(scan.commands.some((cmd) => cmd.startsWith("go ")));
  scan.feed(board, true);
  assert.equal(scan.fen(), corrected);
  assert.equal(scan.result.status, "Thinking");
  assert.equal(scan.events.length, 0);
}
console.log(
  "Automatic failure history, expired corrections and live corrected searches passed",
);

// Auto as Black with a new game after a previously saved White-side position.
// White has already played e4 before the first full scan.
for (const checkpoint of [undefined, learned]) {
  const black = session({ checkpoint });
  black.feed({
    width: 624,
    height: 624,
    data: fs.readFileSync("/tmp/bl-green-black1"),
  });
  assert.equal(black.result.flip, true);
  assert.equal(black.result.estimated, false);
  assert.equal(black.fen(), "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1");
}
console.log("Black cold start and side switch after 1.e4 passed");

for (const flip of [0, 1]) {
  const snapshot = (n) => {
    const full = fs.readFileSync("/tmp/cburnett" + flip + n);
    const width = flip ? 592 : 640;
    const data = Buffer.alloc(width * width * 4);
    for (let y = 0; y < width; y++) {
      const start = ((301 + y) * 640 + (flip ? 24 : 0)) * 4;
      full.copy(data, y * width * 4, start, start + width * 4);
    }
    return { width, height: width, data };
  };
  for (const sequence of [[3, 6], [4], [6]]) {
    const live = session();
    live.feed({ ...image(0), data: fs.readFileSync("/tmp/cburnett" + flip + "0") });
    const reference = new (require("../assets/chess").Chess)();
    let ply = 0;
    for (const target of sequence) {
      while (ply < target)
        reference.move(["e4", "e5", "Nf3", "Nc6", "Bb5", "a6"][ply++]);
      live.feed(snapshot(target), true);
      assert.notEqual(live.result.status, "Check board");
      assert.equal(JSON.parse(live.saved()).flip, !!flip);
      assert.deepEqual(live.fen().split(" ").slice(0, 3), reference.fen().split(" ").slice(0, 3));
      assert.equal(live.failures.length, 0);
      assert.equal(live.fen().split(" ")[3], "-");
      assert.equal(JSON.parse(live.saved()).estimated, true);
    }
    // No engine reply until all snapshots have arrived. Only the newest
    // position should run once the cancelled opening search finishes.
    assert.equal(live.commands.filter((c) => c === "stop").length, 1);
    live.reply("bestmove e2e4");
    assert.equal(live.result.status, "Thinking");
    assert.equal(live.commands.at(-2), "position fen " + live.fen());
    assert.equal(live.commands.filter((c) => c.startsWith("go ")).length, 2);
    live.reply("bestmove " + (ply === 4 ? "f1b5" : "b5a4"));
    assert.deepEqual(live.result.moves, flip ? [] : [ply === 4 ? "f1b5" : "b5a4"]);
  }
}
console.log("Cropped premove bursts recovered without refresh in both orientations");
