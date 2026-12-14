import pathlib

import numpy as np
import soundfile as sf

ROOT = pathlib.Path(__file__).resolve().parents[3]
TAPE = ROOT / 'research/references/factory-tape'
BANK = ROOT / 'web/factory.txt'

def words(path):
    x,r=sf.read(path);x=x[:,0] if x.ndim>1 else x
    x=x-np.convolve(x,np.ones(101)/101,'same')
    t=np.arange(len(x));N=65
    e=lambda p:np.abs(np.convolve(x*np.exp(-2j*np.pi*t/p),np.hanning(N),'same'))
    hi=e(9.3)>e(16.5)
    U=65.3;out=[];i=int(2*r)
    while i<46*r and i<len(hi)-800:
        if hi[i] or not hi[i-1]: i+=1;continue
        s=lambda k:int(hi[int(i+(k+.5)*U)])
        if s(0): i+=1;continue
        bits=[s(k) for k in range(1,11)]
        out.append((i,bits)); i=int(i+9.3*U)
    return out


def bank(letter):
    v=[sum(c<<k for k,c in enumerate(q[1][:8])) for q in words(TAPE/f'JUNO-60 Bank {letter}.wav')]
    records=[v[1+18*i:19+18*i] for i in range(64)]
    assert [r[0] for r in records]==list(range(64))
    assert all(sum(r)%256==0 for r in records)
    switches=sum((r[1:17] for r in records[56:]),[])
    return [bytes(records[i][1:17]+switches[2*i:2*i+2]).hex() for i in range(56)]


if __name__=='__main__':
    tape={f'{b}{(i//8+1)*10+i%8+1}':m for b in 'AB' for i,m in enumerate(bank(b))}
    shipped={l.split()[0]:l.split()[2] for l in open(BANK)}
    assert tape==shipped
    print(len(tape),'patches on tape equal web/factory.txt')
