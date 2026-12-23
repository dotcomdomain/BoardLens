#!/bin/bash
set -eu
cd "$(dirname "$0")/../.."
if [ ! -x out/lib/host/libstockfish.so ]; then ./native.sh host; fi
mkdir -p out/harness
java -m jdk.compiler/com.sun.tools.javac.Main -d out/harness Engine.java CorePlan.java Motion.java Hud.java tests/Harness.java tests/DrawCheck.java tests/bots/ArrowProbe.java
node tests/bots/regression.js
python tests/bots/geometry.py
