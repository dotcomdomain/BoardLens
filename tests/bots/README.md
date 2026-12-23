# BoardLens bot tests

Run these commands from the BoardLens source directory on x86-64 Linux with a JDK 17+, Node 20+, Chromium, g++ and Python 3.10+. The native host engine is compiled on first use. Set CHROMIUM if your browser executable is outside /usr/bin/chromium.

```sh
python -m pip install -r tests/bots/requirements.txt
./tests/bots/setup.sh
python tests/bots/run.py demo lichess spark --turns 20 --out out/my-run
node tests/bots/replay.js out/my-run/demo out/my-run/lichess out/my-run/spark
```

Use a new output directory for each run. A turn is one BoardLens move with the bot's reply when available. Supply one or more of the three names. Each opens a clean browser context. The suite has no multiplayer or sign-in path.

- demo plays the random computer at https://chessboardjs.com/examples/5001
- lichess uses https://lichess.org/analysis as a local board. The Black opponent is a second Stockfish process running at depth five. No Lichess player is challenged.
- spark plays Cody in SparkChess Practice using Diagram view at https://www.sparkchess.com/

Each turn goes from full JPEG viewport to the app's JavaScript recognition and tracking code, then through its Java UCI interface to Stockfish 19 Lite. A Java2D test surface draws the same Hud.moveArrow path as Android. Python finds the green pixels, computes the long axis and identifies the wider arrowhead. Only the decoded coordinates control the move. Additional promotion information comes from the move suffix. The runner stops for unsupported promotions, a changed page, an unrecognized board, an unexpected turn or position, or a mismatch between arrow and engine. It compares with python-chess and uses each site's displayed position or game record as an independent check. The reference position is never input to the detector.

The test runs White, checks settled positions after both moves and requests up to three engine lines at depth nine or 300 ms. This exercises missed-frame recovery. It does not exercise Android screen capture, the compositor, battery use, human play or native touch input. Site interface changes, network failures, ads or dialogs can interrupt the run. Only use the listed computer and analysis modes.

## Data and regression testing

Each directory saves frame-NNN.jpg, a first-arrow composite and data.json containing expected positions, reads, engine lines and confirmed moves. An unsuccessful attempt can leave screen.rgba and rejected.png. These files may include page content outside the board. Keep evidence private or review before sharing. The runner returns a failure status on any interrupted site. Replays are offline. They compare full FEN and orientation at 100%, 75% and 50% scale and fail if a read is missing or wrong. Outputs created before frame capture was added can be reviewed as move records only.

The app automatically uses session-local evidence for capture and recapture, discarding it when the model changes. A candidate must agree with a unique legal move pair and the complete square color map. No model weights or application files are rewritten from website data. Retain failed runs as regression cases, then run setup, replay and the main test suite before shipping updates. The bundled source includes synthetic partial-board and observed capture regression cases.
