const fs = require("fs"),
  assert = require("node:assert/strict");
const { Chess, verifiedContinuation, orientation, identities } = new Function(
  ["chess", "vision", "recovery"]
    .map((n) => fs.readFileSync("assets/" + n + ".js", "utf8"))
    .join("\n;\n") +
    ";return {Chess,verifiedContinuation,orientation,identities}",
)();
function readings(game, square, prediction, confidence) {
  const index = 8 * (8 - Number(square[1])) + square.charCodeAt(0) - 97;
  return [...identities(game)].map((piece, i) =>
    i === index
      ? {
          prediction,
          confidence,
          accepted: confidence >= 0.78 ? prediction : null,
        }
      : piece === "."
        ? null
        : { template: piece },
  );
}
const start = "7r/6P1/8/1p4R1/p1k2PK1/8/8/8 w - - 0 53";
const ref = new Chess(start);
let last = start;
for (const [move, square, confidence] of [
  ["gxh8=Q", "h8", 0.847],
  ["b4", "h8", 0.887],
  ["Qc8+", "c8", 0.725],
  ["Kb3", "c8", 0.917],
]) {
  assert(ref.move(move));
  const observed = readings(ref, square, "K", confidence);
  assert.equal(verifiedContinuation(last, observed), ref.fen());
  if (square === "h8") {
    observed[15] = { template: "N" };
    observed[23] = { template: "R" };
    observed[31] = { template: "B" };
    assert.equal(verifiedContinuation(last, observed), null);
  }
  last = ref.fen();
}
assert.equal(orientation(identities(ref)), true); // Old heuristic reverses this sparse position.
assert.equal(ref.fen().split(" ")[0], "2Q5/8/8/6R1/pp3PK1/1k6/8/8");
assert.equal(ref.turn(), "w");
const early = "rn1k1b1r/p3pBpp/2p5/qp2P3/3P2b1/5N2/PP1N1PPP/R2QK2R w KQ - 1 12";
const next = new Chess(early);
next.move("h3");
assert.equal(
  verifiedContinuation(early, readings(next, "f7", "B", 0.624)),
  next.fen(),
);
assert.equal(
  verifiedContinuation(early, readings(next, "f7", "N", 0.624)),
  null,
);
assert.equal(
  verifiedContinuation(early, readings(next, "h3", "P", 0.624)),
  null,
);
console.log(
  "Promoted queen, uncertain bishop, illegal changes and promotion picker checks passed",
);

// The sampler can skip several moves while animations keep resetting its timer.
for (const moves of [
  ["e4", "e5", "Nf3"],
  ["e4", "e5", "Nf3", "Nc6"],
  ["e4", "e5", "Nf3", "Nc6", "Bb5", "a6"],
  ["e4", "d5", "exd5"],
  ["e4", "c5", "Nf3", "d6", "d4", "cxd4"],
]) {
  const board = new Chess();
  const fen = board.fen();
  for (const m of moves) assert(board.move(m));
  const observed = readings(board, "a2", "P", 1);
  const recovered = verifiedContinuation(fen, observed);
  assert(recovered, moves.join(" "));
  // A different order may have the same layout and different move counters.
  assert.deepEqual(recovered.split(" ").slice(0, 3), board.fen().split(" ").slice(0, 3));
  assert.equal(recovered.split(" ")[5], board.fen().split(" ")[5]);
}
console.log("Legal premove bursts, captures and turn recovery passed");
