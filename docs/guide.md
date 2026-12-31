# BoardLens guide

[Back to the project](../README.md)

## Settings

The Overlay tab previews how arrows, the move panel and the score bar look together. Tap the preview to cycle through sample moves. The example position and statistics are illustrative. Engine controls power and search limits. Board controls orientation, saved positions and the optional FEN. Changes save automatically. During capture, switch back to the chess app. BoardLens applies your settings together and checks the visible board again without asking you to share the screen again. Changing the active cores or their individual limits replaces only the Stockfish process. The help button opens a short guide. Settings from older releases map to their equivalent slider values.

Engine → CPU control → Per core shows the logical CPUs Android makes available to BoardLens. A slider at Off skips that core. Each selected CPU gets one search worker and an independent 10–100% CPU time target. Two cores at 50% can use about as much CPU time as one at 100%. These controls apply only to Stockfish search. Android can restrict or override CPU affinity. If a worker cannot bind, the app shows a notice and maintains its time budget. If CPU IDs are unavailable, use Automatic. Battery saver and thermal warnings reduce analysis to one worker with the stricter of the selected and thermal limits.

## Using the overlay

1. Open a board with your pieces at the bottom. Leave Starting FEN blank for automatic detection. A six-field FEN and manual orientation can supply an exact starting position.
2. Open BoardLens. Choose one to three simultaneous arrows and the search time. Start the overlay, allow display over apps, then start again and approve full-screen sharing. Screen capture includes other apps and notifications. Frames are processed in memory. The app requests no internet permission.
3. Return to the board. Move the floating controls off the squares. Green shows the selected rank, amber the next, purple the third. Tap the piece icon to fold or expand the panel. The small dot shows your side. Tap the move or rank to advance through up to five choices, then wrap to the best. A promotion suffix identifies the suggested piece. Waiting means the opponent is to play. The arrows are touch transparent. The two controls receive touches.
4. The score bar sits inside both panel sizes by default. To detach it, choose Overlay → Evaluation → Bar placement → Floating. Tap the floating bar body to switch orientation or choose it in Settings. Drag the body to move it. Drag the bottom grip in vertical mode or the right grip in horizontal mode to resize. White fills from the left on the horizontal bar. The number is in pawn units from White's perspective. A # indicates mate. Size and placement persist.
5. Long press the panel and release, tap the notification, or use Stop overlay to finish. Rotation resizes the ongoing projection and starts discovery again.

## Failed scans and manual corrections

Board → Failed scans automatically keeps up to ten rejected reads on this phone, even when detailed logging is off. This is a separate history of chess positions, square measurements, confidence scores, failure reasons and the prior checkpoint FEN where available. No screenshots are saved. Export scans creates a text file with a header and JSON array. Delete scans requires confirmation. Clearing the diagnostic log or forgetting the active position leaves this history intact.

Leave the chess app on the same position. Open BoardLens, choose the failed scan and check the entire preview. Amber squares indicate uncertainty or conflicting piece guesses. Tap a square, choose its piece or clear it, then verify Bottom side and To move. Resume analysis applies the correction to the next detected board, once, within three minutes. If the measured occupancy has changed substantially, choose the latest failed scan instead. This check cannot distinguish all boards with identical occupied squares. Confirm the visible game still matches.

A corrected position has no castling or en passant rights and starts with reset counters. Use Custom position for exact FEN rights. The overlay hides and stops reading while BoardLens settings are open.

## Diagnostic reports

Under Board → Diagnostics, enable Record board scans and return to your chess app. Reproduce the issue and tap the failure message once or twice. Stop the overlay and switch logging off. Choose Export log to save a text file using Android's file picker. Review it before attaching it to a bug report. Clear log asks for confirmation before removing the local copy.

Detailed logging is off by default. Two rotating local files retain up to 384 KiB combined across restarts. The text includes timestamps, scan geometry, square statistics, candidate positions, engine inputs and results, and failure details. It excludes screenshots, pixel buffers and raw templates. Square indexes run from 0 at the screen's top left to 63 at bottom right. Each inkDarkLight triple is scaled by 1000. On rejected boards, prediction and confidence describe the neural classifier and template describes the saved match. These can disagree. Diagnostic logging adds extra processing on failed reads.

## Position recovery

BoardLens checks strong color conflicts between piece templates and the classifier during recovery. An unverified small change is held for another scan or manual correction. The last 32 confirmed layouts in memory support review and takebacks. Estimated checkpoints from earlier builds are ignored on upgrade.

Auto keeps the established board orientation during recovery. A recognized new opening or an explicit side setting can change it. After an incorrect older save, set Your pieces to the correct color and forget the old position. A weak label on an unchanged square or a queen mistaken for a second king can be resolved if the full board agrees with a saved position or a legal continuation. Promotions default to queens. Use the correction editor for underpromotions.

Remember position is enabled by default. BoardLens stores the most recent six-field FEN, orientation, recovery settings and small numerical piece templates in private preferences. A restart checks the visible pieces before restoring the position. If the board advanced during the break or during rapid moves, the app checks a move and reply first. It can then try up to six individual moves against the visible pieces, with a fixed search budget. The ≈ symbol marks a reconstruction when intermediate moves were missed. Different move orders can produce the same board, so the turn or counters may be wrong. Burst recovery clears the en passant target. Use a FEN for exact history-dependent rights. The full move history and threefold repetition history are not persisted. Versions through 1.2 did not save positions. Choose Forget saved position to discard the current checkpoint. Disable Remember position to prevent future saves.

With no matching checkpoint, BoardLens tries the opening position, then identifies individual pieces with local templates and a small quantized classifier. The classifier runs only during acquisition or recovery. Normal moves use the original occupancy tracker. The ≈ mark indicates a reconstructed position with incomplete history. A new reconstruction assumes the bottom side is to move unless a check forces the other turn. Use “Who moves first?” to override that assumption. It starts with no castling or en passant rights and reset counters. For ambiguous endgames, choose the bottom side manually. To specify exact rights, use a FEN.

If you see an uncertain square or lost tracking message, the grid was found but the position could not be confirmed. After a failed read, tap to force a new scan without the suspect calibration. This keeps the saved position on disk until a new one is confirmed. The tracker now checks the landing piece when a capture and recapture happen between samples. Pale pieces are checked for outlines and the app learns separate light and dark tile appearances. Some themes need calibration. Open the initial position in the same theme, let the overlay recognize it and then return to your game. Tests used rendered boards with five piece sets in both orientations. The midgame worked without calibration on cburnett, merida and chessnut. Alpha and pirouetti needed calibration. Recognition may still fail or label individual pieces incorrectly on other boards.

## Engine readout

The detailed rank control shows the selected move and its evaluation from White’s perspective. D is search depth in plies, nodes is the search node count, and /s is nodes per second. The middle row shows up to three subsequent moves in standard algebraic notation. White and black dots indicate whose move it is. The numbers come from the final available engine output for that line. The evaluation bar always describes the best line. Select Compact to restore the small rank control.

## Power and recognition

The native Stockfish 19 Lite executable defaults to a single search thread, with NEON enabled on ARM64. WebView handles the local vision and chess logic. Android still projects the full screen. After automatic discovery, only the board region is sampled for motion and encoded for recognition. An incoming frame triggers a coalesced 64×64 grayscale check. Arrow paths and tips are excluded from the comparison to prevent self-triggered rescans. A change schedules a final check after at least 200 ms of stability, including when the compositor stops producing frames. The tracker returns to full-screen discovery after losing the grid. While no board is visible, discovery backs off to at most one full-screen scan every 2 s. Tap the panel during Find board to look immediately. It checks the board image, without monitoring app identities. On losing track, it attempts to reconstruct the new board.

The default CPU target is 50% of one search thread. This is a soft target measured with the thread CPU clock. Startup, capture, recognition and the UI are outside this limit. Choose 25% for cooler operation. Search ends when either the time or depth limit is reached. Moves to compare sets the maximum number of lines computed. On the opponent's turn only the score bar uses the engine, so BoardLens computes a single line, or skips the search when the bar is off. The number of visible arrows is limited by how many lines are available.

| Mode | CPU target cap | Search time cap | Depth cap | Lines cap |
|---|---|---|---|---|
| User settings | 100% | 5 s | 24 | 5 |
| Battery saver or light thermal warning | 30% | 400 ms | 10 | 3 |
| Moderate warning | 20% | 240 ms | 8 | 1 |
| Severe or higher | Analysis and sampling pause until cooling | — | — | — |

The stricter cap wins. The session keeps up to 96 results in memory keyed by position, orientation and effective search limits. Ending capture clears the analysis cache. The rank indicator displays Cooling during a thermal pause.

## Recognition limits

The grid detector looks for a high-contrast square checkerboard spanning at least about half of the shorter screen dimension. The vision model is an on-device nearest-neighbor classifier calibrated from the known starting occupancy. It measures foreground coverage, brightness and darkness per square. Auto orientation compares the colors of the two armies. It cannot identify the account owner or infer castling rights from pixels. Legal move tracking supplies piece identities. It can recover up to two plies between frames and assumes queen promotions when tracking. Undo, board flips, underpromotions, rapid play or animations may lose sync. Some themes, protected windows, floating controls covering pieces, or 3D boards can prevent recognition.

Find board means no grid was located. Check board hides recommendations when recognition is uncertain. Move controls off the board and tap Check board to rescan, or enter the current FEN in Board → Custom position and return to the board.

## Build

Use Linux, JDK 21, zip, Android SDK platform 35 and build-tools 35.0.0. Install Android NDK r27d and set ANDROID_NDK_HOME to its root. Set ANDROID_HOME to your SDK directory and run ./build.sh. Alternatively set BUILD_TOOLS to the tools directory and ANDROID_JAR to the platform jar. The script emits BoardLens-arm64.apk and BoardLens.apk. It creates a local test key in out and signs BoardLens.apk. Preserve your key for upgrades. The distributed test key is excluded from source.

## Tests

Use Linux x86-64 with g++, JDK 21, Node 22+, Python with CairoSVG and Pillow. From the project root, run bash tests/run.sh. The script downloads test-only SVGs from lichess-org/lila public/piece into /tmp. Those assets are not distributed with this app. It tests rendered positions, simulated overlay interference, move tracking and the native host engine via the Android app’s Java adapter, region tracking, motion gating, thermal limits and cache reuse. Run python tests/cpu.py after the suite for a desktop timing check. On a Linux host with at least two available CPUs, python tests/cores.py checks two independent targets and a switch back to one worker. Install jsdom 26 in your test environment and run node tests/settings.js to check the UI logic. These tests do not simulate Android permissions or measure phone battery use.

## Optional classifier rebuild

The packaged weights in assets/weights.js are ready to use. Run OPENBLAS_NUM_THREADS=2 python training/train.py with NumPy, scikit-learn, CairoSVG and Pillow to regenerate them. The script downloads training SVGs from lichess-org/lila and varies scale, alignment, contrast, board color and noise. Each occupied square supplies 16×16 pairs of foreground and brightness measurements. The classifier has 56 hidden units and 12 output classes. Weights are quantized to signed 8-bit values. See the upstream lila COPYING.md for piece credits, including Colin M. Burnett (cburnett), Armando Hernandez Marroquin (merida), Alexis Luengas (chessnut), Maurizio Monge (fantasy, spatial, celtic) and Maxime Chupin (mpchess).

## License

BoardLens is distributed under GPLv3, see assets/GPL.txt. Stockfish.js by Nathan Rugg and contributors is based on Stockfish by T. Romstad, M. Costalba, J. Kiiski, G. Linscott and contributors. The native build uses modified source in vendor/stockfish.js-19.0.2 (https://github.com/nmrugg/stockfish.js/tree/v19.0.2). BoardLens changes in main.cpp, search.cpp, engine.cpp and history.h fix the native entry point, add the CpuBudget UCI option, default the hash to 8 MB and shrink the pawn history table to 2048 entries per worker. The native.sh script compiles these sources. Its lite net by Chris Bao is nn-61e7af4bb97d.nnue, also provided there. chess.js 0.10.3 is bundled under the BSD license reproduced in assets/chess-license.txt. Provide the source archive alongside any APK redistribution.

## Browser bot tests

See [the bot test guide](../tests/bots/README.md) for automated practice matches, arrow decoding and offline replay. The runner stays separate from the Android APK.

## Measuring board recognition

Run the test suite first to render the boards, then run these commands from the repository root.

```sh
baseline=$(mktemp -d)
git archive v1.8.5 assets/chess.js assets/vision.js | tar -x -C "$baseline"
node tests/compare-vision.js "$baseline/assets"
node tests/performance.js "$baseline/assets"
node tests/performance.js
```

The comparison checks grid coordinates and sample values for 30 rendered boards, then checks legal moves and resulting FENs from six deterministic games. The timing script reports the median of seven batches after two warmups. Grid search covers five themes in both orientations. Tracking and move tests use the opening position, e4 and e5, plus a separate rejected exchange. Move times include undoing the moves to restore the test position.

These timings exclude screen capture, JPEG decoding, motion settling, engine search and drawing. Device-specific measurements are needed for overall latency and battery use. Stockfish search limits and image quality are unchanged.

## Capture and engine timing

After an idle period the first frame can be sampled immediately. While frames keep arriving, BoardLens checks motion at roughly 110 ms intervals. A changed position still needs 200 ms of stability. The last check can run at that deadline. At elevated temperatures the 230 ms sampling interval still applies.

The ARM64 build uses Stockfish’s ARMv8 NEON path for sparse network inputs. Both Android builds use link-time optimization. A completed search delivers all available ranked lines and the best move in one WebView call.

To compare two Linux host engine builds, run the following with two different executable paths.

```sh
python3 tests/search_speed.py /path/to/previous/libstockfish.so out/lib/host/libstockfish.so
```

This compares depth 11, three lines and one worker on three positions, alternating engine order. It checks the final principal variations, scores, node counts and best moves before reporting median times. Host results do not measure Android ARM64 speed.
