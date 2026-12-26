import sys,re
def load(p):
    r=[]
    for l in open(p):
        m=re.match(r'frame (\S+) (\S+) build (\S+) submit (\S+) card (\S+)',l)
        if m: r.append((float(m[3])+float(m[4]),float(m[5])))
    return r[20:]
def q(a,p): a=sorted(a); return a[min(len(a)-1,int(p*len(a)))]
for p in sys.argv[1:]:
    r=load(p); m=[max(x) for x in r]; c=[x[1] for x in r]; b=[x[0] for x in r]
    print(p.split('/')[-1],len(r),"card %.1f/%.1f/%.1f/%.1f cpu %.1f/%.1f/%.1f/%.1f over16.7 %.2f%% over 14 %.1f%%"%(*[q(c,z) for z in(.5,.95,.99,1)],*[q(b,z) for z in(.5,.95,.99,1)],100*sum(x>16.7 for x in m)/len(m),100*sum(x>14 for x in m)/len(m)))
    runs=[]
    for k in range(0,len(r),300):
        s=m[k:k+300]; n=sum(x>16.7 for x in s)
        if n: runs.append((n,k//60,round(q(s,.95),1),round(max(s),1)))
    print("  worst 5 s stretches (n over, start s, 95%, worst):",sorted(runs,reverse=True)[:12])
