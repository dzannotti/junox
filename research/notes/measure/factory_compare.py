import pathlib
import soundfile as sf,numpy as np,glob,os,subprocess
from concurrent.futures import ThreadPoolExecutor
J=str(pathlib.Path(__file__).resolve().parents[3])+'/';S=J+'out/';R=44100
def render(place,gate,length,chords):
    raw=subprocess.run([J+'target/release/render',place,str(gate),str(length)]+[','.join(map(str,c)) for c in chords],capture_output=True,check=True).stdout
    return np.frombuffer(raw,'<f4').reshape(len(chords),-1,2).astype(float)
F=np.arange(0,120*4)/4;HZ=440*2**((F-57)/12);HZ=HZ[(HZ>40)&(HZ<12000)]  # quarter semitone grid
def spec(x):
    n=1<<15;w=np.hanning(len(x));X=np.abs(np.fft.rfft(x*w,n))*2/w.sum();f=np.fft.rfftfreq(n,1/R)
    e=np.concatenate([[HZ[0]*2**(-1/96)],HZ*2**(1/96)]);c=np.concatenate([[0],np.cumsum(X**2)])
    i=np.clip(np.searchsorted(f,e),0,len(f));return np.sqrt(np.maximum(c[np.maximum(i[1:],i[:-1]+1)]-c[i[:-1]],0))
def smooth(x):
    n=16384 if len(x)>=16384 else 8192 if len(x)>=8192 else 4096
    frames=[spec(x[a:a+n])**2 for a in range(0,len(x)-n+1,n//2)]
    return np.convolve(np.mean(frames,0),[.5,1,.5],'same')


def find_keys(x,place):
    L=min(len(x),int(1.5*R));x=x[:L]
    M=np.array([smooth(m) for m in render(place,5,L/R,[[k] for k in range(36,97)]).mean(2)])
    h=smooth(x);db=lambda p:10*np.log10(p+1e-12)
    H=np.maximum(db(h)-db(h).max(),-45)
    def cost(keys):
        q=db(M[list(keys)].sum(0));best=1e9
        for g in (q.max(),np.median((q-db(h))[H>-20])+db(h).max()):
            best=min(best,np.sqrt(np.mean((np.maximum(q-g,-45)-H)**2)))
        return best
    singles=sorted(range(61),key=lambda k:cost([k]))[:6];found=[]
    for first in singles:
        keys=frozenset([first]);c=cost(keys)
        while True:
            moves=[keys|{k} for k in range(61) if k not in keys and len(keys)<6]
            moves+=[keys-{k} for k in keys if len(keys)>1]
            moves+=[(keys-{a})|{b} for a in keys for b in range(61) if b not in keys]
            c2,best=min(((cost(m)+.12*len(m),m) for m in moves),key=lambda q:q[0])
            if c2>=c+.12*len(keys)-1e-9: break
            keys,c=best,c2-.12*len(best)
        found.append((c,sorted(36+k for k in keys)))
    return min(found)


def segment(x):
    s=int(np.argmax(np.abs(x)>.02*np.abs(x[:3*R]).max()))
    e=np.sqrt(np.convolve(x*x,np.ones(882)/882,'same'))[::441];d=20*np.log10(e+1e-5);j=d[3:]-d[:-3]
    k0=s//441+12;nx=next((k for k in range(k0,len(j)) if j[k]>5),len(j))
    return x[s:s+min((nx-3)*441-s,int(4*R))]


def power(x):
    n=16384 if len(x)>=16384 else 8192 if len(x)>=8192 else 4096
    w=np.blackman(n);h=n//4
    P=[np.abs(np.fft.rfft(x[a:a+n]*w,65536))**2 for a in range(0,max(1,len(x)-n+1),h) if a+n<=len(x)]
    return np.mean(P,0)*(2/w.sum())**2,3*R/n


def partials(P,half,notes_hz,top):
    f=np.arange(len(P))*R/65536
    want=sorted({round(h*k,2) for h in notes_hz for k in range(1,int(top/h)+1)})
    groups=[]
    for q in want:
        if groups and q-groups[-1][-1]<half: groups[-1].append(q)
        else: groups.append([q])
    out=[];mask=np.zeros(len(P),bool)
    for g in groups:
        a,b=np.searchsorted(f,[g[0]*.997-half*.6,g[-1]*1.003+half*.6]);mask[a:b]=True;out.append((g[0],P[a:b].max()))
    return np.array(out),mask


def spectrum(file,top=10000,place=None):
    n=os.path.basename(file)[:-4];place=place or n[0].upper()+n[2:4]
    x,_=sf.read(file);x=segment(x.mean(1) if x.ndim>1 else x)
    if len(x)<4096: return None
    fit,keys=find_keys(x,place)
    y=render(place,5,len(x)/R,[keys])[0].mean(1)
    P,half=power(x);Q,_=power(y)
    feet={l.split()[0]:int(l.split()[1]) for l in open(J+'web/factory.txt')}[place]
    base=[440*2**((k-69)/12)*8/feet for k in keys]
    sub=bytes.fromhex(next(l for l in open(J+'web/factory.txt') if l.startswith(place)).split()[2])[17]>>3&1
    hz=[h/2 if sub else h for h in base]
    best=None
    for c in np.arange(-50,51,2):
        r,m=partials(P,half,[h*2**(c/1200) for h in hz],top)
        e=P[:int(top*65536/R)][m[:int(top*65536/R)]].sum()
        if best is None or e>best[0]: best=(e,c,r,m)
    e,tune,real,_=best
    mine,_=partials(Q,half,[h*2**(-.98/1200) for h in hz],top)
    lo=int(30*65536/R);stray=1-e/P[lo:int(top*65536/R)].sum()
    k=min(len(real),len(mine));a,b=10*np.log10(real[:k,1]+1e-14),10*np.log10(mine[:k,1]+1e-14)
    use=(a>a.max()-50)
    g=np.median((b-a)[use]);d=(b-a-g)[use]
    return dict(n=n,fit=fit,place=place,keys=keys,tune=int(tune),stray=stray,gain=g,rms=float(np.sqrt(np.mean(d**2))),median=float(np.median(np.abs(d))),close=float(np.mean(np.abs(d)<3)),count=int(use.sum()),hz=real[:k,0][use],err=d,real=a[use],mine=(b-g)[use],length=len(x)/R)


if __name__=='__main__':
    fs=sorted(glob.glob(J+'research/references/synthmania/*.mp3'))
    with ThreadPoolExecutor(12) as ex: r=[q for q in ex.map(spectrum,fs) if q]
    r.sort(key=lambda q:q['median'])
    print('patch                        seconds tune  stray  partials  median  rms  within 3 dB | error by octave 60 120 250 500 1k 2k 4k 8k | keys')
    for q in r:
        o=[q['err'][(q['hz']>=60*2**i)&(q['hz']<120*2**i)] for i in range(8)]
        print(q['n'].ljust(28),'%6.2f %+4d  %4.0f%%  %6d %8.1f %5.1f %6.0f%%     |'%(q['length'],q['tune'],100*q['stray'],q['count'],q['median'],q['rms'],100*q['close']),' '.join('%5.1f'%np.median(v) if len(v) else '    .' for v in o),'|',q['keys'])

    usable=[q for q in r if q['stray']<.3 and q['count']>=10 and abs(q['tune'])<30]
    print('\nusable (notes explain >70% of the energy, 10+ partials, tuning found):',len(usable),'of',len(r))
    places=[l.split()[0] for l in open(J+'web/factory.txt')]
    def wrong(q):
        file=next(f for f in fs if os.path.basename(f)[:-4]==q['n']);i=places.index(q['place'])
        return [spectrum(file,place=places[(i+k)%56+i//56*56]) for k in (5,17,31)]
    with ThreadPoolExecutor(12) as ex: w=list(ex.map(wrong,usable))
    print('control: right patch, then three wrong patches; note-search distance and partial rms')
    for q,c in zip(usable,w):
        print(q['n'].ljust(28),'distance %5.1f |'%q['fit'],' '.join('%5.1f'%v['fit'] for v in c),'  rms %5.1f |'%q['rms'],' '.join('%5.1f'%v['rms'] for v in c))
    print('right patch has the smallest distance:',sum(q['fit']<min(v['fit'] for v in c) for q,c in zip(usable,w)),'of',len(usable))
    print('median over usable: right median %.1f rms %.1f | wrong median %.1f rms %.1f'%(np.median([q['median'] for q in usable]),np.median([q['rms'] for q in usable]),np.median([v['median'] for c in w for v in c]),np.median([v['rms'] for c in w for v in c])))
    print('common error by octave, median and quartiles over usable patches')
    for i in range(8):
        v=[np.median(q['err'][m]) for q in usable for m in [(q['hz']>=60*2**i)&(q['hz']<120*2**i)] if m.any()]
        if v: print('%6d Hz  n %2d  %+5.1f  (%+.1f .. %+.1f)'%(60*2**i,len(v),np.median(v),*np.percentile(v,[25,75])))
