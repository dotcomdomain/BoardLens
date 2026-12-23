#!/bin/bash
set -eu
root=$PWD
abi=${1:-arm64-v8a}
dest="$root/out/lib/$abi"
obj="$root/out/objects/$abi"
mkdir -p "$dest" "$obj"
cd vendor/stockfish.js-19.0.2/src
flags=(-std=c++17 -O3 -DNDEBUG -DIS_64BIT -DUSE_LITE_NET -DUSE_POPCNT -pthread -fPIE)
link=(-pie)
case "$abi" in
  host) cxx=g++; flags+=(-mpopcnt -flto); link+=(-flto=4 -O3 -mpopcnt);;
  arm64-v8a) target=aarch64; flags+=(-DUSE_NEON=8);;
  x86_64) target=x86_64; flags+=(-msse4.2 -mpopcnt -DUSE_SSE2 -DUSE_SSSE3 -DUSE_SSE41);;
  *) exit 1;;
esac
if [ "$abi" != host ];then
 cxx="$ANDROID_NDK_HOME/toolchains/llvm/prebuilt/linux-x86_64/bin/${target}-linux-android29-clang++"
 flags+=(-flto=full)
 link+=(-flto=full -O3 -static-libstdc++ -Wl,-z,max-page-size=16384 -s)
fi
sources=(attacks.cpp benchmark.cpp bitboard.cpp evaluate.cpp main.cpp misc.cpp movegen.cpp movepick.cpp position.cpp search.cpp thread.cpp timeman.cpp tt.cpp uci.cpp ucioption.cpp tune.cpp syzygy/tbprobe.cpp nnue/nnue_accumulator.cpp nnue/nnue_misc.cpp nnue/network.cpp nnue/features/p_hm.cpp engine.cpp score.cpp memory.cpp)
printf '%s\n' "${sources[@]}" | xargs -P4 -n1 bash -c 'obj=$1;shift; src=${!#}; "$@" -c -o "$obj/${src##*/}.o"' _ "$obj" "$cxx" "${flags[@]}"
"$cxx" "${link[@]}" "$obj"/*.o -pthread -o "$dest/libstockfish.so"
