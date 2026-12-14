import Voice from "./junox/voice.js"; import Chorus from "./junox/chorus.js"; import Oscillator from "./junox/dco.js"; import DiodeLadder from "./junox/diodeladder.js"; import BassBoost from "./junox/bassboost.js"; import ADSR from "./junox/envelope.js"; import { fastTanh } from "./junox/utils.js";
const td = v => Math.max(0,(5*v-.58)/4.42);
const ladder = { feedback:0 };
export const FIXES = {
  topology() {
    DiodeLadder.prototype.setCutoff = function(fc){ this.g=Math.tan(Math.PI*Math.min(fc,21000)*this.T); };
    DiodeLadder.prototype.setResonance = function(r){ this.k=4.33*td((r-1)/9-.01); };
    DiodeLadder.prototype.render = function(x){
      const s=this.s??=[0,0,0,0],g=this.g/(1+this.g),q=1/(1+this.g);
      const S=q*(s[3]+g*(s[2]+g*(s[1]+g*s[0])));
      let u=fastTanh((x-(this.k||0)*S)/(1+(this.k||0)*g**4));
      for(let i=0;i<4;i++){const v=(u-s[i])*g,y=v+s[i];s[i]=y+v;u=y}
      return u; };
  },
  cutoff(opt) {
    const tick=Voice.prototype.tick;
    Voice.prototype.tick=function(lfo,p){ tick.call(this,lfo,p); const f=this.patch.vcf;
      const o=1.36*(10*f.frequency-3)+(f.modPositive?1:-1)*11.9*td(f.envMod)*this.env.out+3.3*td(f.lfoMod)*lfo+td(f.keyMod)*(this.note-12-(opt.data?0:this.octave??0)-60)/12;
      this.diodeLadderVCF.setCutoff(Math.min(21000,270*2**o)); };
  },
  envelope() {
    const code=s=>{const u=(1-s)*5e4,U=u*18e3/(u+18e3),l=s*5e4;return 5*l/(l+U)};
    const tau=(s,m)=>m*Math.max(1.1e-4,Math.exp(-2*(5-code(s))));
    const inv=(f)=>(ms)=>ms;
    const render=ADSR.prototype.render;
    Voice.prototype.hw=function(){const e=this.patch.env;return {a:tau(e.attack,3.86),d:tau(e.decay,5.36),r:tau(e.release,5.36),s:e.sustain*.97}};
    const vr=Voice.prototype.render;
    Voice.prototype.render=function(){ if(!this.fixed){this.fixed=true;const t=this.hw(),fs=this.sampleRate,e=this.env;let lv=0,st=0;
      e.out=0;e.tick=()=>{ if(st===0){lv+=(1.75-lv)*-Math.expm1(-1/(t.a*fs));if(lv>=1){lv=1;st=1}}else if(st===1)lv+=(t.s-lv)*-Math.expm1(-1/(t.d*fs));else lv-=lv*-Math.expm1(-1/(t.r*fs));e.out=lv};
      e.render=()=>e.out;e.noteOff=()=>{st=2};e.isFinished=()=>st===2&&lv<1e-4;} return vr.call(this) };
  },
  chorus() {
    const RB=Object.getPrototypeOf(new Chorus({sampleRate:44100,rate:1,delay:1e-3}).ringBuffer);
    RB.getSample=function(d){const N=this.buffer.length,p=((this.index-d)%N+N)%N,a=Math.trunc(p),f=p-a;return this.buffer[a]*(1-f)+this.buffer[(a+1)%N]*f};
    Chorus.prototype.render=function(x){ const r=this.lfo.frequency??.513; if(this.buf!==1){this.ringBuffer.buffer=new Float32Array(1024);this.ringBuffer.index=0;this.ringBuffer.addSample=function(s){this.buffer[this.index]=s;this.index=(this.index+1)%1024};this.buf=1;this.ph=0}
      this.ph=(this.ph+r/this.sampleRate)%1;const t=this.ph<.5?4*this.ph-1:3-4*this.ph;
      this.ringBuffer.addSample(x);
      this.out[0]=x+1.39*this.ringBuffer.getSample((3.273e-3+1.825e-3*t)*this.sampleRate);this.out[1]=x+1.37*this.ringBuffer.getSample((3.389e-3-1.942e-3*t)*this.sampleRate)};
  },
  hpf() { BassBoost.prototype.render=()=>0; },
  pitch() { Oscillator.prototype.tick=function(m,p){const f=this.frequency*2**(m/12);this.samplesPerPeriod=this.sampleRate/f;this.phase=(this.phase+1)%this.samplesPerPeriod;this.samplesPerPeriodSub=2*this.samplesPerPeriod;this.phaseSub=(this.phaseSub+1)%this.samplesPerPeriodSub;if(p>.01)this.pwm=p}; },
  pwm() { const tick=Voice.prototype.tick; Voice.prototype.tick=function(l,p){tick.call(this,l,p);const d=this.patch.dco,s={l:p,e:this.env.out}[d.pwmMod]; if(s!==undefined)this.dco.pwm=.5+.45*d.pwm*s}; },
  mix() { Oscillator.prototype.render=function(){const p=this.phase/this.samplesPerPeriod,q=this.phaseSub/this.samplesPerPeriodSub;let o=0;if(this.pulse)o+=(p>this.pwm?-.5:.5)*LV.pulse;if(this.saw)o+=(.5-p)*LV.saw;if(this.sub)o+=(q>.5?.5:-.5)*LV.sub*Math.max(0,(2.52*5*this.subAmount-.5)/12.1);if(this.noise>.01)o+=(Math.random()-.5)*this.noise;return o} },
  data() {},
};
export const LV={pulse:.95,saw:1,sub:.9};
