const fs = require("fs"),
  assert = require("node:assert/strict");
const [a, b] = [process.argv[2], "assets"].map((path) =>
  new Function(
    ["chess", "vision"]
      .map((n) => fs.readFileSync(path + "/" + n + ".js", "utf8"))
      .join("\n;\n") + ";return {Chess,grid,observe,layout,successor}",
  )(),
);
let t = [0, 0],
  n = 0;
for (const theme of ["cburnett", "merida", "chessnut", "pirouetti", "alpha"])
  for (const flip of [0, 1])
    for (const phase of [0, 1, 2]) {
      const im = {
        width: 640,
        height: 1250,
        data: fs.readFileSync("/tmp/" + theme + flip + phase),
      };
      const [g, h] = [a, b].map((lib, i) => {
        const s = performance.now(),
          grid = lib.grid(im);
        t[i] += performance.now() - s;
        return grid;
      });
      assert.deepEqual(g, h);
      assert.deepEqual(a.observe(im, g), b.observe(im, h));
    }
console.log("30 exact grids and observations, total ms", t);
let seed = 42;
for (let i = 0; i < 6; i++) {
  let truth = new a.Chess(),
    last = [truth.fen()];
  for (let j = 0; j < 65; j++) {
    let moves = truth.moves();
    if (!moves.length) break;
    seed = (seed * 16807) % 2147483647;
    truth.move(moves[seed % moves.length]);
    const seen = a.layout(truth);
    for (let fen of last) {
      let x = new a.Chess(fen),
        y = new b.Chess(fen);
      assert.deepEqual(
        b.successor(y, seen, () => true),
        a.successor(x, seen, () => true),
      );
      assert.equal(x.fen(), y.fen());
      n++;
    }
    last = [last.at(-1), truth.fen()];
  }
}
console.log(n, "matches identical");
