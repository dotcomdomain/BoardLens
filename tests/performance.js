// Run after tests/run.sh. Pass another assets directory to compare revisions.
const fs = require("fs"),
  assert = require("node:assert/strict");
const root = process.argv[2] || "assets";
const { Chess, grid, observe, layout, successor, fit, classify } = new Function(
  ["chess", "vision"]
    .map((n) => fs.readFileSync(root + "/" + n + ".js", "utf8"))
    .join("\n;\n") +
    ";return {Chess,grid,observe,layout,successor,fit,classify}",
)();
function bench(label, count, fn) {
  const samples = [];
  for (let k = 0; k < 9; k++) {
    const start = performance.now();
    for (let n = 0; n < count; n++) fn(n);
    if (k >= 2) samples.push((performance.now() - start) / count);
  }
  console.log(label, samples.sort((a, b) => a - b)[3].toFixed(4), "ms");
}
const frames = [0, 1, 2].map((n) => ({
  width: 640,
  height: 1250,
  data: fs.readFileSync("/tmp/cburnett0" + n),
}));
const g = grid(frames[0]),
  model = fit(observe(frames[0], g), layout(new Chess()), 0);
const seen = frames.map((f) => classify(observe(f, g), model));
const boards = [];
for (const theme of ["cburnett", "merida", "chessnut", "pirouetti", "alpha"])
  for (const flip of [0, 1])
    for (const phase of [0, 1, 2])
      boards.push({
        width: 640,
        height: 1250,
        data: fs.readFileSync("/tmp/" + theme + flip + phase),
      });
const grids = boards.map((im) => grid(im));
assert(grids.every(Boolean));
bench("grid (five themes, both orientations)", boards.length, (i) =>
  assert.deepEqual(grid(boards[i]), grids[i]),
);
bench("tracked vision", 100, (i) => {
  const im = frames[i % 3];
  assert.equal(classify(observe(im, grid(im, g, true)), model), seen[i % 3]);
});
for (const n of [1, 2]) {
  const game = new Chess();
  bench(n + " ply", 100, () => {
    assert.equal(successor(game, seen[n]).length, n);
    for (let i = 0; i < n; i++) game.undo();
  });
}
const fen = "5r2/2pR1pkp/ppPr4/3Nbp2/4p3/P7/1P3PPP/1KR5 w - - 3 25";
const rejected = layout(
  new Chess("5r2/2p2pkp/ppPb4/3N1p2/4p3/P7/1P3PPP/1KR5 w - - 0 26"),
);
const game = new Chess(fen);
bench("rejected exchange", 50, () =>
  assert.equal(
    successor(game, rejected, () => false),
    null,
  ),
);
