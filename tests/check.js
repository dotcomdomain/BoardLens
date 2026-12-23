const fs = require("fs"),
  { Chess } = require("../assets/chess");
const { grid, fit, observe, classify, layout, difference, successor } =
  new Function(
    fs.readFileSync("assets/vision.js", "utf8") +
      "\nreturn {grid,fit,observe,classify,layout,difference,successor}",
  )();
for (let theme of ["cburnett", "merida", "chessnut", "pirouetti", "alpha"])
  for (let f of [0, 1]) {
    let game = new Chess(),
      g,
      model;
    for (let i = 0; i < 3; i++) {
      let im = {
        width: 640,
        height: 1250,
        data: fs.readFileSync("/tmp/" + theme + f + i),
      };
      g = grid(im, g);
      if (!g) throw Error("grid");
      let obs = observe(im, g);
      if (!i) model = fit(obs, layout(game), 0);
      let seen = classify(obs, model);
      if (i) successor(game, seen);
      let errors = difference(layout(game), seen);
      if (errors || +model.flip !== f || game.history().length !== i) {
        console.log(theme, f, i, g, errors, seen, layout(game));
        process.exitCode = 1;
      }
    }
  }
const assert = require("node:assert/strict");
for (const sequence of [
  ["e4", "e5", "Nf3", "Nc6", "Bb5", "a6", "Bxc6", "dxc6", "O-O"],
  ["e4", "a6", "e5", "d5", "exd6"],
]) {
  const reference = new Chess(),
    actual = new Chess();
  for (const m of sequence) {
    assert(reference.move(m));
    assert(successor(actual, layout(reference)));
    assert.equal(actual.fen(), reference.fen());
  }
}
const after = new Chess(),
  before = new Chess();
after.move("e4");
after.move("e5");
assert.equal(successor(before, layout(after)).length, 2);
assert.equal(before.fen(), after.fen());
for (const flip of [0, 1]) {
  const game = new Chess();
  const im = {
    width: 640,
    height: 1250,
    data: fs.readFileSync("/tmp/cburnett" + flip + "1"),
  };
  const obs = observe(im, grid(im));
  const model = fit(obs, layout(game), 0);
  assert.equal(+model.flip, flip);
  assert.equal(successor(game, classify(obs, model))[0].san, "e4");
}
// Do not infer a recapture from two missing pieces without matching the landing piece.
const startExchange = "5r2/2pR1pkp/ppPr4/3Nbp2/4p3/P7/1P3PPP/1KR5 w - - 3 25";
const endExchange = "5r2/2p2pkp/ppPb4/3N1p2/4p3/P7/1P3PPP/1KR5 w - - 0 26";
const exchange = new Chess(startExchange),
  seen = layout(new Chess(endExchange));
assert.equal(
  successor(exchange, seen, () => false),
  null,
);
assert.equal(exchange.fen(), startExchange);
assert.equal(
  successor(
    exchange,
    seen,
    (next, i) => i === 19 && next.get("d6").type === "b",
  ).length,
  2,
);
assert.equal(exchange.fen(), endExchange);

// Nested legal probes must unwind even when the verification callback throws.
const interrupted = new Chess(startExchange);
assert.throws(
  () =>
    successor(interrupted, seen, () => {
      throw Error("verification interrupted");
    }),
  /verification interrupted/,
);
assert.equal(interrupted.fen(), startExchange);
assert.deepEqual(interrupted.history(), []);
const promoted = new Chess("7k/P7/8/8/8/8/8/7K w - - 0 1");
const promotedTarget = new Chess(promoted.fen());
assert(promotedTarget.move("a8=Q+"));
assert.equal(successor(promoted, layout(promotedTarget))[0].san, "a8=Q+");
assert.equal(promoted.fen(), promotedTarget.fen());
