const fs = require("fs"),
  cp = require("child_process"),
  assert = require("node:assert/strict");
const black = process.argv.includes("--black");
const hiddenBar = process.argv.includes("--hidden-bar");
const expectedSearches = hiddenBar ? 2 : 3;
const server = cp.spawn("java", [
  "-ea",
  "-cp",
  "out/harness",
  "org.boardlens.app.Harness",
  "--batches",
]);
server.stderr.pipe(process.stderr);
let searches = 0,
  step = 0,
  last;
const timeout = setTimeout(() => {
  server.stdin.end();
  throw Error("timeout");
}, 20000);
const document = { createElement: () => ({ getContext: () => ({}) }) };
function image(i) {
  if (black)
    return {
      width: 624,
      height: 624,
      data: fs.readFileSync("/tmp/bl-green-black" + i),
    };
  return {
    width: 640,
    height: 1250,
    data: fs.readFileSync("/tmp/cburnett0" + i),
  };
}
function crop(im) {
  const y = 301;
  return {
    width: 640,
    height: 640,
    data: im.data.subarray(y * 2560, (y + 640) * 2560),
  };
}
const Lens = {
  generation: () => 0,
  remember: () => {},
  config: () => JSON.stringify({ bar: hiddenBar ? 1 : 0 }),
  temperature: () => 0,
  command(line) {
    if (line.startsWith("go ")) searches++;
    server.stdin.write(line + "\n");
  },
  done() {
    setImmediate(() => api.processImage(image(0)));
  },
  show(json) {
    last = JSON.parse(json);
    if (!last.moves) return;
    if (step >= 3) return;
    assert.equal(last.stats.length, last.moves.length);
    for (const [i, line] of last.stats.entries()) {
      assert.equal(line.move, last.moves[i]);
      assert(Number.isFinite(line.score));
      assert(line.depth > 0 && line.nodes > 0 && line.nps > 0);
      assert(line.san.length > 0 && line.san.length <= 4);
    }
    if (black) {
      assert.equal(last.flip, true);
      assert.equal(last.estimated, false);
      if (step === 0) {
        assert.equal(last.status, "Waiting");
        assert.equal(last.moves.length, 0);
        assert.equal(searches, hiddenBar ? 0 : 1);
        step++;
        setImmediate(() => api.processImage(image(1), 0, 0, true));
      } else {
        assert.equal(last.moves.length, 5);
        assert(last.moves.every((move) => /^[a-h][78]/.test(move)));
        assert.equal(searches, hiddenBar ? 1 : 2);
        clearTimeout(timeout);
        server.stdin.end();
        console.log(
          "Black auto-detection, waiting for White and ranked Black replies passed",
        );
      }
      return;
    }
    if (step === 1 && hiddenBar) {
      assert.equal(last.status, "Waiting");
      assert.equal(last.score, undefined);
      assert.equal(searches, 1);
    } else assert(Number.isFinite(last.score));
    assert.equal(last.moves.length, step === 1 ? 0 : 5);
    step++;
    if (step < 3)
      setImmediate(() => api.processImage(crop(image(step)), 0, 301, true));
    else setImmediate(verify);
  },
};
function verify() {
  assert.equal(searches, expectedSearches);
  api.processImage(crop(image(2)), 0, 301, true);
  assert.equal(searches, expectedSearches);
  api.processImage(
    { width: 640, height: 640, data: Buffer.alloc(640 * 640 * 4) },
    0,
    301,
    true,
  );
  assert.equal(last.status, "Find board");
  const next = image(2);
  next.data.copyWithin(0, 2560 * 100);
  api.processImage(next);
  assert(Math.abs(last.y - 201) < 3);
  assert.equal(searches, expectedSearches);
  api.thermal(3);
  assert.equal(last.status, "Cooling");
  api.thermal(0);
  api.processImage(next);
  assert.equal(last.moves.length, 5);
  assert.equal(searches, expectedSearches);
  Object.assign(api.cfg, {
    perCore: true,
    workers: 2,
    millis: 1300,
    plies: 19,
    lines: 4,
  });
  assert.deepEqual(api.budget(), {
    workers: 2,
    time: 1300,
    count: 4,
    depth: 19,
    cpu: 100,
  });
  api.cfg.saver = 1;
  assert.deepEqual(api.budget(), {
    workers: 1,
    time: 400,
    count: 3,
    depth: 10,
    cpu: 30,
  });
  api.thermal(2);
  assert.deepEqual(api.budget(), {
    workers: 1,
    time: 240,
    count: 1,
    depth: 8,
    cpu: 20,
  });
  clearTimeout(timeout);
  server.stdin.end();
  console.log(
    "Motion, native UCI, crop, recovery, cache and thermal checks passed",
  );
}
const api = new Function(
  "Lens",
  "document",
  ["chess", "vision", "weights", "recovery", "session"]
    .map((n) => fs.readFileSync("assets/" + n + ".js", "utf8"))
    .join("\n;\n") + "\nreturn {cfg,engineMessage,processImage,thermal,budget}",
)(Lens, document);
require("readline")
  .createInterface({ input: server.stdout })
  .on("line", (batch) => {
    const lines = batch.split("|");
    if (batch.startsWith("info ")) {
      const expectedLines = step === (black ? 0 : 1) ? 1 : 5;
      assert.equal(lines.length, expectedLines + 1);
      assert(lines.at(-1).startsWith("bestmove "));
      for (let i = 0; i < expectedLines; i++)
        assert(lines[i].includes(" multipv " + (i + 1) + " "));
    }
    api.engineMessage(lines.join("\n"));
  });
