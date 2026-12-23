// Replay classifier decisions at the acquisition boundary, without images.
const assert = require("node:assert/strict"),
  fs = require("fs");
const src = ["chess", "vision", "weights", "recovery", "session"]
  .map((f) => fs.readFileSync("assets/" + f + ".js", "utf8"))
  .join("\n;\n");
const init = new Function(
  "Lens",
  "document",
  src +
    `
grid=()=>({x:0,y:0,s:75});
observe=im=>im.samples;
glyphs=im=>im.cells;
matchGlyph=x=>x.template;
predictGlyph=(x,d)=>{if(d)Object.assign(d,x); return x.accepted;};
templates=()=>({verified:[1]});
return {feed:im=>processImage(im),fen:()=>game.fen(),retry:rescan,engineMessage};
`,
);
const start = "1k5r/2p1qp2/4p3/1BnQ3p/6pP/8/PPP2PP1/2KRR3 b - - 0 27";
const dragged = "1k5r/2p1Rp2/4p3/1BnQ3p/6pP/8/PPP2PP1/2KR4";
const real = "1kr5/2p1qp2/4p3/1BnQ3p/6pP/8/PPP2PP1/2KRR3";
const taken = "1kr5/2p2p2/4p3/1Bq4p/6pP/8/PPP2PP1/2KRR3";
function mock(placement) {
  const labels = [
    ...placement
      .split(" ")[0]
      .replaceAll("/", "")
      .replace(/\d/g, (n) => ".".repeat(+n)),
  ];
  return {
    cells: labels.map((p) =>
      p === "."
        ? null
        : {
            template: p === "q" ? "Q" : p,
            accepted: p,
            prediction: p,
            confidence: 1,
          },
    ),
    samples: labels.map((p) =>
      p === "."
        ? [0, 0, 0]
        : p === "q"
          ? [0.703, 0.584, 0.119]
          : p === p.toUpperCase()
            ? [0.68, 0.28, 0.4]
            : [0.76, 0.65, 0.11],
    ),
  };
}
function session(checkpoint) {
  const state = { writes: [], commands: [] };
  state.api = init(
    {
      config: () => JSON.stringify({ checkpoint: JSON.stringify(checkpoint) }),
      generation: () => 0,
      temperature: () => 0,
      show: (s) => (state.status = JSON.parse(s)),
      remember: (s) => state.writes.push(JSON.parse(s)),
      command: (s) => state.commands.push(s),
      retryScan: () => {},
    },
    { createElement: () => ({ getContext: () => ({}) }) },
  );
  return state;
}
const s = session({
  source: "",
  fen: start,
  flip: false,
  estimated: false,
  bank: { verified: [1] },
});
s.api.feed(mock(dragged));
assert.equal(s.status.status, "Check board");
assert.equal(s.writes.length, 0);
assert(!s.commands.some((x) => x.startsWith("position fen")));
s.api.feed(mock(real));
assert.equal(s.api.fen(), real + " w - - 1 28");
assert(s.commands.includes("position fen " + real + " w - - 1 28"));
s.api.feed(mock(taken));
assert.equal(s.api.fen(), taken + " w - - 0 29");
s.api.feed(mock(real));
assert.equal(s.api.fen(), real + " w - - 1 28");
const poisoned = session({
  fen: real.replace("qp", "Qp") + " w - - 0 1",
  estimated: true,
  flip: false,
  source: "",
  turnCfg: 0,
  bank: { Q0: [1] },
});
poisoned.api.feed(mock(real));
assert.equal(poisoned.api.fen(), real + " w - - 0 1");
console.log(
  "Rejected illegal intermediate position, resolved opposite-color queen, verified capture, takeback and stale cache",
);
