"""Compare two local UCI binaries at identical depth, one worker and three lines."""
import re
import statistics
import subprocess
import sys
import time

positions = (
    "startpos",
    "startpos moves e2e4 e7e5 g1f3 b8c6 f1b5 a7a6",
    "fen 5r2/2pR1pkp/ppPr4/3Nbp2/4p3/P7/1P3PPP/1KR5 w - - 3 25",
)


def search(binary, position):
    with subprocess.Popen([binary], stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                          text=True) as engine:
        try:
            print("uci", file=engine.stdin, flush=True)
            for line in engine.stdout:
                if line.startswith("uciok"):
                    break
            print("setoption name Hash value 8\nsetoption name MultiPV value 3\nisready",
                  file=engine.stdin, flush=True)
            for line in engine.stdout:
                if line.startswith("readyok"):
                    break
            start = time.monotonic()
            lines = {}
            print("position", position, "\ngo depth 11", file=engine.stdin, flush=True)
            for line in engine.stdout:
                if line.startswith("info depth 11 ") and " pv " in line:
                    rank = line.split(" multipv ")[1].split()[0]
                    lines[rank] = re.sub(r" (nps|time) \d+", "", line.strip())
                if line.startswith("bestmove"):
                    elapsed = time.monotonic() - start
                    assert len(lines) == 3
                    return elapsed, lines, line.strip()
            raise RuntimeError("Missing engine result")
        finally:
            engine.communicate("quit\n", timeout=10)


if __name__ == "__main__":
    old, new = sys.argv[1:]
    for pos in positions:
        results = {old: [], new: []}
        for i in range(6):
            order = [old, new] if i % 2 == 0 else [new, old]
            a, b = [search(binary, pos) for binary in order]
            assert a[1:] == b[1:], (a, b)
            if i:
                results[order[0]].append(a[0])
                results[order[1]].append(b[0])
        x, y = (statistics.median(results[k]) * 1000 for k in (old, new))
        print(f"{pos}: {x:.1f} -> {y:.1f} ms ({x/y:.2f}x), {a[2]}", flush=True)
