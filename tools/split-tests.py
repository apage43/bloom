# split-tests.py OUTDIR [PARTS]: every bloom test, in parts that run side by side, each with its own cache. Run in the project folder.
# Others use this computer too, so how long a test takes decides nothing. HANG only ends one that never would.
HANG='3600'
import subprocess as sp, sys, re, os, time
from concurrent.futures import ThreadPoolExecutor
out=sys.argv[1]; n=int(sys.argv[2]) if len(sys.argv)>2 else 8; os.makedirs(out,exist_ok=True)
r=sp.run(['blood','test','--list','bloom.*'],capture_output=True,text=True); txt=r.stdout+r.stderr
names=[re.sub(r' \(depth \d+,.*$','',l) for l in txt.split('\n') if l.startswith('bloom.')]
print('listed',len(names),flush=True)
def go(i):
    t=time.time(); part=names[i::n]
    r=sp.run(['blood','test','--db',f'{out}/db{i}','--release','--timeout',HANG,*part],capture_output=True,text=True)
    s=r.stdout+r.stderr; open(f'{out}/part{i}.txt','w').write(s)
    last=[l for l in s.strip().split('\n') if 'passed=' in l][-1:]
    return i,len(part),r.returncode,round(time.time()-t),last
ok=0
with ThreadPoolExecutor(n) as ex:
    for i,k,rc,t,last in ex.map(go,range(n)):
        m=re.search(r'passed=(\d+)',last[0]) if last else None; ok+=int(m[1]) if m else 0
        print(f'part {i}: asked {k} exit {rc} {t}s {last}',flush=True)
print('PASSED',ok,'of',len(names)); sys.exit(ok!=len(names))
