// One line per settled screen. No reference chess state is passed into vision.
const fs = require("fs"),
  cp = require("child_process"),
  readline = require("readline");
const engine = cp.spawn(
  "java",
  ["-ea", "-cp", "out/harness", "org.boardlens.app.Harness"],
  { stdio: ["pipe", "pipe", "inherit"] },
);
const send = (x) => console.log(JSON.stringify(x));
let last,
  pending = false,
  failure;
const lens = {
  config: () =>
    JSON.stringify({ plies: 9, millis: 300, lines: 3, percent: 100 }),
  generation: () => 0,
  temperature: () => 0,
  remember: () => {},
  correction: () => "",
  failure: (s) => (failure = JSON.parse(s)),
  show: (s) => {
    last = JSON.parse(s);
    if (pending && last.status !== "Thinking") reply();
  },
  command: (s) => engine.stdin.write(s + "\n"),
  done: () => send({ ready: true }),
};
const api = new Function(
  "Lens",
  "document",
  ["chess", "vision", "weights", "recovery", "session"]
    .map((n) => fs.readFileSync("assets/" + n + ".js", "utf8"))
    .join("\n;\n") +
    ";return {game,engineMessage,processImage,gridState:()=>g}",
)(lens, { createElement: () => ({ getContext: () => ({}) }) });
function reply() {
  pending = false;
  send({ ...last, fen: api.game.fen(), failure });
}
readline
  .createInterface({ input: engine.stdout })
  .on("line", (l) => api.engineMessage(l));
readline
  .createInterface({ input: process.stdin })
  .on("line", (line) => {
    const { path, width, height, reacquire } = JSON.parse(line);
    const data = fs.readFileSync(path);
    const track = !!api.gridState() && !reacquire;
    failure = undefined;
    api.processImage({ data, width, height }, 0, 0, track);
    if (last.status === "Thinking") pending = true;
    else reply();
  })
  .on("close", () => engine.stdin.end());
