"""Sanity check search-thread pacing on a Linux host, not a battery benchmark."""
import resource
import subprocess
import time

for cap in (100, 50, 25):
    start = resource.getrusage(resource.RUSAGE_CHILDREN)
    p = subprocess.Popen(['out/lib/host/libstockfish.so'], stdin=subprocess.PIPE,
                         stdout=subprocess.PIPE, text=True)
    p.stdin.write('uci\n')
    p.stdin.flush()
    for line in p.stdout:
        if line.startswith('uciok'):
            break
    wall = time.monotonic()
    p.stdin.write(f'setoption name CpuBudget value {cap}\nposition startpos\ngo movetime 1500 depth 50\n')
    p.stdin.flush()
    for line in p.stdout:
        if line.startswith('bestmove'):
            break
    elapsed = time.monotonic() - wall
    p.communicate('quit\n')
    assert p.returncode == 0 and line.startswith('bestmove')
    stop = resource.getrusage(resource.RUSAGE_CHILDREN)
    cpu = stop.ru_utime + stop.ru_stime - start.ru_utime - start.ru_stime
    print(f'{cap}% target, {cpu:.2f} CPU seconds, {elapsed:.2f} elapsed, {line.strip()}')
