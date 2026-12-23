const fs = require("fs"),
  { Chess } = require("../assets/chess");
const { grid, fit, observe, classify, layout, difference, successor } =
  new Function(
    fs.readFileSync("assets/vision.js", "utf8") +
      "\nreturn {grid,fit,observe,classify,layout,difference,successor}",
  )();
for (let theme of ["arrows"])
  for (let f of [0, 1]) {
    let game = new Chess(),
      g,
      model;
    for (let i = 0; i < 3; i++) {
      let im = {
        width: 640,
        height: 1250,
        data: fs.readFileSync("/tmp/" + (i ? theme : "cburnett") + f + i),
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
