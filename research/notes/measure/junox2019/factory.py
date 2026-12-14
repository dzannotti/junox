import sys,os,subprocess,glob,json
import pathlib;sys.path.insert(0,str(pathlib.Path(__file__).resolve().parents[1]))
import factory_compare as fc, numpy as np, soundfile as sf
from factory_compare import J,R,segment,power,partials
from concurrent.futures import ThreadPoolExecutor
W=J+'out/junox2019/';CSV=W+'fork/patches/Juno60.csv'
TAPE={l.split()[0]:l.split() for l in open(J+'web/factory.txt')}
new=fc.render
def old(fix):
    def r(place,gate,length,chords):
        raw=subprocess.run(['node',W+'render.mjs',place,str(gate),str(length)]+[','.join(map(str,c)) for c in chords],env=dict(os.environ,FIX=fix,CSV=CSV,FEET=TAPE[place][1]),capture_output=True,check=True).stdout
        return np.frombuffer(raw,'<f4').reshape(len(chords),-1,2).astype(float)
    return r
fs=[f for f in sorted(glob.glob(J+'research/references/synthmania/a-*.mp3')) if int(os.path.basename(f)[2])<7]
X={}
for f in fs:
    x,_=sf.read(f);x=segment(x.mean(1) if x.ndim>1 else x)
    if len(x)>=4096:X[f]=x
def place(f): n=os.path.basename(f);return 'A'+n[2:4]
def score(f,keys,render,top=10000):
    p=place(f);x=X[f];y=render(p,5,len(x)/R,[keys])[0].mean(1)
    P,half=power(x);Q,_=power(y);feet=int(TAPE[p][1]);sub=bytes.fromhex(TAPE[p][2])[17]>>3&1
    hz=[440*2**((k-69)/12)*8/feet/(2 if sub else 1) for k in keys];n=int(top*65536/R);lo=int(30*65536/R)
    c,e=max(((c,P[:n][partials(P,half,[h*2**(c/1200) for h in hz],top)[1][:n]].sum()) for c in np.arange(-50,51,2)),key=lambda q:q[1])
    real,_=partials(P,half,[h*2**(c/1200) for h in hz],top);mine,_=partials(Q,half,hz,top)
    k=min(len(real),len(mine));real,mine=real[:k],mine[:k];a,b=10*np.log10(real[:,1]+1e-14),10*np.log10(mine[:,1]+1e-14);u=a>a.max()-50;g=np.median((b-a)[u]);d=(b-a-g)[u]
    return dict(stray=1-e/P[lo:n].sum(),count=int(u.sum()),tune=int(c),med=float(np.median(np.abs(d))),rms=float(np.sqrt(np.mean(d**2))),hz=real[u,0],err=d)
pool=ThreadPoolExecutor(12)
def keysearch(render):
    fc.render=render;r=dict(zip(X,[k for _,k in pool.map(lambda f:fc.find_keys(X[f],place(f)),X)]));fc.render=new;return r
kn=keysearch(new);ko=keysearch(old(''))
sn={f:score(f,kn[f],new) for f in X}
use=[f for f in X if sn[f]['stray']<.3 and sn[f]['count']>=10 and abs(sn[f]['tune'])<30]
print('usable bank A 11-68:',len(use))
def line(name,s):
    o=[np.median([np.median(q['err'][m]) for q in s.values() for m in [(q['hz']>=60*2**i)&(q['hz']<120*2**i)] if m.any()]) for i in range(8)]
    print(f'{name:44} median {np.median([q["med"] for q in s.values()]):5.1f}  rms {np.median([q["rms"] for q in s.values()]):5.1f} | '+' '.join(f'{v:+5.1f}' for v in o),flush=True)
def test(fix,keys=kn): r=old(fix);return dict(zip(use,pool.map(lambda f:score(f,keys[f],r),use)))
line('new engine',{f:sn[f] for f in use})
base=test('');line('2019, same notes',base)
line('2019, its own best notes',test('',ko))
F=['data','topology','cutoff','envelope','chorus','hpf','pitch','pwm','mix']
for f in F: line('2019 + only '+f,test(f))
line('2019 + only topology,cutoff',test('topology,cutoff'))
done=[]
for f in ['topology','cutoff','data','envelope','chorus','mix','pwm','hpf','pitch']:
    done.append(f);s=test(','.join(done));line('cumulative +'+f,s)
for f in use: print(os.path.basename(f)[:-4].ljust(28),f'new {sn[f]["med"]:5.1f}/{sn[f]["rms"]:5.1f}  2019 {base[f]["med"]:5.1f}/{base[f]["rms"]:5.1f}  2019 all fixed {s[f]["med"]:5.1f}/{s[f]["rms"]:5.1f}')
