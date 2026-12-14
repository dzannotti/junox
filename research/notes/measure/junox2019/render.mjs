import {readFileSync,writeSync} from "node:fs";
import Junox from "./junox/junox.js"; import shipped from "./junox/patches.js"; import {FIXES} from "./fixes.mjs"; import Voice from "./junox/voice.js";
const fix=(process.env.FIX||"").split(",").filter(Boolean); const opt={data:fix.includes("data")}; for(const f of fix)FIXES[f](opt);
const [place,gateS,lenS,...chords]=process.argv.slice(2); const R=44100, off=process.env.PATCH;
const feet=Number(process.env.FEET||8);
let patch;
if(off) patch=JSON.parse(off);
else { const i=(Number(place[1])-1)*8+Number(place[2])-1; patch=structuredClone(shipped[i]); if(!patch)throw new Error("not shipped "+place);
 if(opt.data){const L=readFileSync(process.env.CSV,"utf8").trim().split(/\r?\n/).map(l=>l.split(","));const r=Object.fromEntries(L[0].map((h,j)=>[h,L.find(q=>q[0]===place.slice(1))[j]]));const s=k=>parseFloat(r[k])/10;
  Object.assign(patch.dco,{range:{U:2,N:1,D:.5}[r.Range],subAmount:s("DCO Sub"),noise:s("DCO Noise"),pwm:s("DCO PWM"),lfo:s("DCO Lfo"),saw:r["DCO Saw"]==="1",pulse:r["DCO Pulse"]==="1",sub:r["DCO Sub Enabled"]==="1"});
  Object.assign(patch.vcf,{frequency:s("VCF Freq"),resonance:s("VCF Res"),envMod:s("VCF Env"),lfoMod:s("VCF LFO"),keyMod:s("VCF Key")});
  Object.assign(patch.env,{attack:s("ENV Attack"),decay:s("ENV Decay"),sustain:s("ENV Sustain"),release:s("ENV Release")});} }
const shift=12+(opt.data||off?0:12*Math.log2(8/feet));
const N=Math.floor(lenS*R),G=Math.floor(gateS*R); const out=new Float32Array(N*2*chords.length); let w=0;
for(const c of chords){const s=new Junox({patch,sampleRate:R,polyphony:6}); s.update(); const l=new Float32Array(1),r=new Float32Array(1);
 for(let i=0;i<R/2;i++)s.render(l,r);
 const keys=c.split(",").map(k=>Number(k)+shift); for(const k of keys){s.noteOn(k,.8); for(const v of s.voices)v.octave=shift-12}
 for(let i=0;i<N;i++){if(i===G)keys.forEach(k=>s.noteOff(k)); s.render(l,r); out[w++]=l[0];out[w++]=r[0]}}
const b=Buffer.from(out.buffer);for(let o=0;o<b.length;)o+=writeSync(1,b,o);
