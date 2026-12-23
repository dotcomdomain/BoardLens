"""Exercise real UCI workers on two logical CPUs in the host cpuset."""
import os, pathlib, subprocess, time

ids=sorted(os.sched_getaffinity(0))[:2]
assert len(ids)==2
env=dict(os.environ,BOARDLENS_CORES=f'{ids[0]}:25,{ids[1]}:75')
p=subprocess.Popen(['out/lib/host/libstockfish.so'],stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True,env=env)
def send(cmd):
    p.stdin.write(cmd+'\n')
    p.stdin.flush()
def until(word):
    for line in p.stdout:
        if line.startswith(word):return line.strip()
    raise RuntimeError('Engine stopped')
def sample():
    out={}
    for path in pathlib.Path('/proc',str(p.pid),'task').iterdir():
        cpu=sorted(os.sched_getaffinity(int(path.name)))
        if len(cpu)==1:
            out[cpu[0]]=int((path/'schedstat').read_text().split()[0])/1e9
    return out
try:
    send('uci')
    until('uciok')
    send('setoption name Threads value 2')
    send('isready')
    until('readyok')
    send('position startpos')
    send('go movetime 3000 depth 50')
    time.sleep(.45)
    before=sample()
    start=time.monotonic()
    time.sleep(1.8)
    after=sample()
    ratios=[round((after[i]-before[i])/(time.monotonic()-start)*100,1) for i in ids]
    print('Measured CPU use',dict(zip(ids,ratios)),until('bestmove'))
    assert abs(ratios[0]-25)<10 and abs(ratios[1]-75)<15
    send('setoption name Threads value 1')
    send('setoption name CpuBudget value 20')
    send('go movetime 600 depth 15')
    print('Throttled',until('bestmove'))
finally:
    p.communicate('quit\n',timeout=5)
