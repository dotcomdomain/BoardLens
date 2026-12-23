// Run after tests/render.py, tests/midgames.py and tests/kg7.py.
// Compare piece placement independently from inferred turn and castling rights.
const fs = require("fs");
const src = fs.readFileSync("tests/resume.js", "utf8").split("const fen =")[0];
const session = new Function("require", src + "\nreturn session;")(require);
const rows = [];
for (const theme of [
  "cburnett",
  "merida",
  "chessnut",
  "pirouetti",
  "alpha",
  "ivory-kg7",
  "ivory-bxd6",
]) {
  const ivory = theme.startsWith("ivory-");
  const expected = !ivory
    ? "r3kn1r/1R2pp1p/2p1b3/p2pP3/3P2p1/q1NB4/P1PQN2P/4K2R"
    : theme.endsWith("kg7")
      ? "5r2/2pR1pkp/ppP1r3/3Nbp2/4p3/P7/1P3PPP/1K5R"
      : "5r2/2p2pkp/ppPb4/3N1p2/4p3/P7/1P3PPP/1KR5";
  const frame = (path) => ({
    width: ivory ? 623 : 640,
    height: ivory ? 1280 : 1250,
    data: fs.readFileSync("/tmp/" + path),
  });
  for (const flip of [0, 1]) {
    const initial = session();
    initial.feed(frame(ivory ? "opening" + flip : theme + flip + "0"));
    for (const calibrated of [false, true]) {
      const s = session(calibrated ? { checkpoint: initial.saved() } : {});
      s.feed(frame((ivory ? theme.slice(6) : "mid-" + theme) + flip));
      const accepted = s.saved() ? s.fen().split(" ")[0] : null;
      rows.push({
        theme,
        flip,
        calibrated,
        expected,
        accepted,
        outcome: !accepted
          ? "rejected"
          : accepted === expected
            ? "correct"
            : "wrong",
        reason: s.result?.reason,
      });
    }
  }
}
for (const cal of [false, true])
  console.log(
    { calibrated: cal },
    rows
      .filter((r) => r.calibrated === cal)
      .reduce((m, r) => (m[r.outcome]++, m), {
        correct: 0,
        wrong: 0,
        rejected: 0,
      }),
  );
console.log(
  rows
    .filter((r) => r.outcome !== "correct")
    .map(({ theme, flip, calibrated, outcome, reason }) => ({
      theme,
      flip,
      calibrated,
      outcome,
      reason,
    })),
);
fs.writeFileSync(
  process.argv[2] || "out/acquisition.json",
  JSON.stringify(
    {
      description:
        "Rendered midgames. Only piece placement is scored. Calibrated runs use an opening position from the same theme.",
      rows,
    },
    null,
    2,
  ),
);
