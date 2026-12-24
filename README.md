# BoardLens

Study a chess position without switching apps. BoardLens reads a flat 2D board on your Android screen and draws Stockfish 19 suggestions over the pieces. The arrows let taps and drags pass through to the board underneath.

**[Download for ARM64 phones](https://raw.githubusercontent.com/dotcomdomain/BoardLens/downloads/BoardLens-arm64.apk)** · [All releases](https://github.com/dotcomdomain/BoardLens/releases) · [User guide](docs/guide.md) · [Build from source](#build-from-source)

<p align="center">
  <img src="docs/images/overlay.png" width="32%" alt="Overlay settings with two move arrows and a detailed evaluation panel">
  <img src="docs/images/engine.png" width="32%" alt="Engine settings for battery use, CPU limits and search time">
  <img src="docs/images/board.png" width="32%" alt="Board settings for orientation, side to move and failed scans">
</p>

The screenshots show the three settings tabs with a sample position. Swipe between tabs or tap a tab name.

## Install

Use Android 10 or newer with an up-to-date Android System WebView. Both packages include the Stockfish 19 lite network and work offline.

| Device | Download |
| --- | --- |
| Most modern Android phones and tablets | [ARM64 APK](https://raw.githubusercontent.com/dotcomdomain/BoardLens/downloads/BoardLens-arm64.apk) |
| x86-64 emulators or ARM64 devices | [Combined APK](https://raw.githubusercontent.com/dotcomdomain/BoardLens/downloads/BoardLens.apk) |

Open the APK on your device. If Android prompts you, allow your browser or file manager to install it. These builds use a development signing key.

## Analyze your first position

1. Open a puzzle, saved game or practice board. Keep the whole board visible with your pieces at the bottom.
2. In BoardLens, grant **Allow overlay access** and tap **Start overlay**. Choose the entire screen when Android asks what to share.
3. Return to the board. Drag the panel away from the squares and tap the displayed move to cycle through suggestions.
4. To change settings mid-session, open BoardLens, adjust the controls and switch back to your chess app. Screen sharing stays active.
5. To end capture, long-press and release the panel or tap **Stop overlay** in BoardLens.

Use BoardLens only where engine assistance is allowed. Keep it off during games against other people.

## Read the overlay

| Control | What it tells you |
| --- | --- |
| Green, amber and purple arrows | Green marks the selected move. Amber and purple show the next two choices when enabled. |
| Move rank | Tap to cycle through up to five lines. Tap the piece icon to switch between compact and detailed views. |
| Evaluation | Positive scores favor White. The bar follows the best line even when you inspect another move. |
| Depth and speed | **D** counts half-moves searched. Nodes count positions explored, and **/s** shows nodes per second. |
| ≈ | BoardLens reconstructed the position. Check whose turn it is and supply a FEN if castling or en passant matters. |

For a separate evaluation bar, choose **Overlay → Evaluation → Bar placement → Floating**. Tap the bar to rotate it, drag its body to move it, or drag the end grip to resize it.

## Troubleshooting

- **Check board** — Wait for animations to finish, move anything covering the board, then tap the panel to rescan. If that fails, open **Board → Failed scans** to inspect and correct the position.
- **Wrong side** — Set **Your pieces** to White or Black. **Who moves first?** controls the turn when opening an unfamiliar position.
- **Phone getting warm** — Enable **Battery saver** under Engine, shorten thinking time or reduce the CPU limit. Adding cores can increase heat.

See the [full guide](docs/guide.md) for recognition limits, position recovery and diagnostic exports.

## Privacy

Full-screen capture can include notifications and other apps. BoardLens processes frames in memory and requests no internet permission. It can remember the last position and keeps up to ten failed scans locally as board data, without screenshots. Detailed logging is off by default. Review any exported reports before sharing them.

## Build from source

On Linux, install JDK 21, zip, Android SDK Platform 35, Build Tools 35.0.0 and NDK r27d.

```sh
git clone https://github.com/dotcomdomain/BoardLens.git
cd BoardLens
export ANDROID_HOME="$HOME/Android/Sdk"
export ANDROID_NDK_HOME="$ANDROID_HOME/ndk/27.3.13750724"
./build.sh
```

The build produces `BoardLens-arm64.apk` and `BoardLens.apk`. Keep your local signing key in `out/dev.jks` to update your own builds. Keep it out of version control.

[Run the tests](docs/guide.md#tests) · [Practice-board test harness](tests/bots/README.md) · [Rebuild the classifier](docs/guide.md#optional-classifier-rebuild)

## License

BoardLens is free software under the [GNU General Public License version 3](LICENSE) (GPL-3.0-only). If you distribute a modified version, you must keep the covered work under the GPL. When distributing binaries, provide the corresponding source to recipients under the terms of the license.

BoardLens includes [modified Stockfish.js sources and the lite network](vendor/stockfish.js-19.0.2) and [chess.js under its BSD license](assets/chess-license.txt). See [credits and modifications](docs/guide.md#license).
