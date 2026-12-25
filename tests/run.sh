#!/bin/bash
set -eu
mkdir -p /tmp/pieces
for theme in cburnett merida chessnut pirouetti alpha; do
 for p in {w,b}{K,Q,R,B,N,P}; do
  file=/tmp/pieces/$theme$p.svg
  if [ ! -s "$file" ];then
   curl -fsSL "https://raw.githubusercontent.com/lichess-org/lila/master/public/piece/$theme/$p.svg" -o "$file"
  fi
 done
done
python tests/render.py /tmp/pieces
python tests/arrows.py
python tests/flicker.py
python tests/midgames.py
python tests/kg7.py
node tests/resume.js
node tests/continuation.js
node tests/color.js
node tests/bots/regression.js
node tests/check.js
node tests/overlay.js
./native.sh host
mkdir -p out/harness
java -m jdk.compiler/com.sun.tools.javac.Main -d out/harness FramePixels.java tests/FrameCheck.java Engine.java Motion.java CorePlan.java tests/CoreCheck.java tests/Harness.java tests/Flicker.java Hud.java tests/DrawCheck.java Diagnostics.java tests/LogCheck.java
java -ea -cp out/harness org.boardlens.app.FrameCheck
java -ea -cp out/harness org.boardlens.app.LogCheck
java -Djava.awt.headless=true -ea -cp out/harness org.boardlens.app.DrawCheck
java -ea -cp out/harness org.boardlens.app.Flicker
java -ea -cp out/harness org.boardlens.app.CoreCheck
node tests/live-settings.js
node tests/session.js
node tests/session.js --hidden-bar
node tests/session.js --black
node tests/session.js --black --hidden-bar
