import {execFileSync} from "node:child_process"; import {writeFileSync,mkdirSync} from "node:fs";
const base=()=>({vca:.7,vcaType:"gate",lfo:{autoTrigger:true,frequency:.3,delay:0},dco:{range:1,saw:true,pulse:false,sub:false,subAmount:0,noise:0,pwm:0,pwmMod:"m",lfo:0},hpf:0,vcf:{type:"diode-ladder",frequency:1,resonance:0,modPositive:true,envMod:0,lfoMod:0,keyMod:0},env:{attack:0,decay:.5,sustain:.5,release:.5},chorus:0});
const T={"dco/saw-a1-55hz":[33,{}],"dco/saw-a4-440hz":[69,{}],"dco/saw-a7-3520hz":[105,{}],
"dco/pulse-a4-pwm-0":[69,{d:{saw:false,pulse:true}}],"dco/pulse-a4-pwm-5":[69,{d:{saw:false,pulse:true,pwm:.5}}],"dco/pulse-a4-pwm-10":[69,{d:{saw:false,pulse:true,pwm:1}}],
"dco/sub-a4-level-10":[69,{d:{saw:false,sub:true,subAmount:1}}],"dco/mix-pulse-saw-a4":[69,{d:{pulse:true}}],"dco/mix-pulse-saw-sub10-a4":[69,{d:{pulse:true,sub:true,subAmount:1}}],
"hpf/position-0-a2":[45,{}],"hpf/position-1-a2":[45,{h:1/3}],"hpf/position-2-a2":[45,{h:2/3}],"hpf/position-3-a2":[45,{h:1}],
"vcf/cutoff-7-5-a1":[33,{v:{frequency:.75}}],"vcf/cutoff-5-a1":[33,{v:{frequency:.5}}],"vcf/cutoff-2-5-a1":[33,{v:{frequency:.25}}],
"vcf/resonance-5-cutoff-2-5-a1":[33,{v:{frequency:.25,resonance:.5}}],"vcf/resonance-7-5-cutoff-2-5-a1":[33,{v:{frequency:.25,resonance:.75}}],"vcf/resonance-10-cutoff-2-5-a1":[33,{v:{frequency:.25,resonance:1}}]};
const dir=process.argv[2];
for(const [f,[k,o]] of Object.entries(T)){const p=base();Object.assign(p.dco,o.d||{});Object.assign(p.vcf,o.v||{});if(o.h!==undefined)p.hpf=o.h;
 const b=execFileSync("node",[new URL("render.mjs",import.meta.url).pathname,"A11","2","2",String(k)],{env:{...process.env,PATCH:JSON.stringify(p)},maxBuffer:1e8});
 mkdirSync(`${dir}/${f.split("/")[0]}`,{recursive:true});writeFileSync(`${dir}/${f}.f32`,b);}
