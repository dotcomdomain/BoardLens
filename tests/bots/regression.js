const assert = require("node:assert/strict");
const fs = require("node:fs");
const { Chess } = require("../../assets/chess");
const { grid, transferredPiece, layout, successor } = new Function(
  fs.readFileSync("assets/vision.js", "utf8") +
    ";return {grid,transferredPiece,layout,successor}",
)();

// Exercise full boards, partial scrolls and both orientations without site images.
for (const s of [24, 36, 51, 76]) {
  const width = s * 10,
    height = s * 13;
  function screen(first, cols) {
    const data = Buffer.alloc(width * height * 4, 25);
    for (let row = first; row < 8; row++)
      for (let col = 0; col < cols; col++) {
        const color = (row + col) % 2 ? 185 : 240;
        for (let i = 0; i < s; i++) {
          let pos = 4 * (((row - first + 1) * s + i) * width + (col + 1) * s);
          data.fill(color, pos, pos + 4 * s);
        }
      }
    return { data, width, height };
  }
  const g = grid(screen(0, 8));
  assert(g && Math.abs(g.s - s) < 1);
  assert.equal(grid(screen(3, 8)), null);
  assert.equal(grid(screen(0, 5)), null);
  assert.equal(grid(screen(3, 8), g, true), null);
}
// Highlighted recapture from the Cody practice session. A dark king on a
// blue highlight looked like a queen. The move history and shape agree.
const game = new Chess(
  "r1bqkbnr/1p1pppp1/p6p/8/3nP3/1B2NN2/PPP2PPP/R1BQ1RK1 w kq - 0 10",
);
const after = "r1bq1bnr/1p1ppkp1/p6p/8/3nP3/4NN2/PPP2PPP/R1BQ1RK1 w - - 0 11";
const previous = { 4: [0.742, 0.432, 0.31], 13: [0.559, 0.494, 0.065] },
  current = { 13: [0.762, 0.435, 0.327] };
assert(!transferredPiece(previous, previous, 4, 13));
assert(!transferredPiece(previous, { 13: [0.77, 0.1, 0.67] }, 4, 13));
assert(
  successor(game, layout(new Chess(after)), (next, i, n) =>
    transferredPiece(
      previous,
      current,
      8 * (8 - n.from[1]) + n.from.charCodeAt(0) - 97,
      i,
    ),
  ),
);
assert.equal(game.fen(), after);
console.log("Partial boards and highlighted recapture passed");
