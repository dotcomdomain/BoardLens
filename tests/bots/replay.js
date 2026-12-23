const fs = require("fs"),
  cp = require("child_process");
const src = ["chess", "vision", "weights", "recovery", "session"]
  .map((n) => fs.readFileSync("assets/" + n + ".js", "utf8"))
  .join("\n;\n");
const init = new Function(
  "Lens",
  "document",
  src +
    ";return {game,processImage,model:()=>model,observe,grid:()=>g,classify}",
);
for (const folder of process.argv.slice(2))
  for (const scale of [1, 0.75, 0.5]) {
    let last;
    const api = init(
      {
        config: () => "{}",
        show: (j) => (last = JSON.parse(j)),
        temperature: () => 0,
        generation: () => 0,
        command: () => {},
        remember: () => {},
      },
      { createElement: () => ({ getContext: () => ({}) }) },
    );
    const records = JSON.parse(fs.readFileSync(folder + "/data.json"));
    let ok = 0;
    for (const [n, rec] of records.entries()) {
      const path = folder + "/frame-" + String(n).padStart(3, "0") + ".jpg";
      const buf = cp.execFileSync(
        "python",
        [
          "-c",
          'from PIL import Image;import sys,struct; a=Image.open(sys.argv[1]).convert("RGBA");a=a.resize((round(a.width*float(sys.argv[2])),round(a.height*float(sys.argv[2]))));sys.stdout.buffer.write(struct.pack("<II",*a.size)+a.tobytes())',
          path,
          String(scale),
        ],
        { maxBuffer: 16777216 },
      );
      const im = {
        width: buf.readUInt32LE(),
        height: buf.readUInt32LE(4),
        data: buf.subarray(8),
      };
      const g = api.grid(),
        model = api.model();
      api.processImage(im, 0, 0, n > 0);
      if (api.game.fen() !== rec.expected || last.flip !== false) {
        console.log(folder, n, rec.expected, api.game.fen(), last.reason);
        if (g && model) {
          const obs = api.observe(im, g);
          console.log(api.classify(obs, model));
        }
        process.exitCode = 1;
        break;
      }
      ok++;
    }
    console.log(folder, scale, ok, "/", records.length);
  }
