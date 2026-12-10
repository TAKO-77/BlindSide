// Casino sound: Jazz & Blues ambient music and table effects, synthesised with the Web Audio API.
// To use recordings instead, give a pack a `stems` object with URLs under `music` (looped) or under
// an effect name (deal, bet, check, fold, allin, win, emote). Whatever has no stem is synthesised.
(()=>{
'use strict';
const pick=a=>a[Math.random()*a.length|0],rnd=(a,b)=>a+Math.random()*(b-a),chance=p=>Math.random()<p;
const hz=n=>440*Math.pow(2,(n-69)/12);

// ---------- settings ----------
const load=(k,d)=>{try{const v=localStorage.getItem(k);return v===null?d:v}catch(e){return d}};
const save=(k,v)=>{try{localStorage.setItem(k,v)}catch(e){}};
const vol=k=>{const v=parseFloat(load(k,'0.7'));return v>=0&&v<=1?v:.7};
// Both switches start off: nothing plays until the player asks for it.
const settings={sfx:load('bs-sfx','off')==='on',music:load('bs-music','off')==='on',
  musicVol:vol('bs-vol-music'),sfxVol:vol('bs-vol-sfx')};
const KEYS={sfx:'bs-sfx',music:'bs-music',musicVol:'bs-vol-music',sfxVol:'bs-vol-sfx'};

// ---------- graph ----------
let AC=null,OUT=null,MUSIC=null,FX=null,FXVERB=null,NOISE=null,ROOM=null;
function init(){
  if(AC)return AC;
  AC=new (window.AudioContext||window.webkitAudioContext)();
  OUT=AC.createDynamicsCompressor();OUT.threshold.value=-14;OUT.ratio.value=4;OUT.connect(AC.destination);
  MUSIC=AC.createGain();MUSIC.connect(OUT);
  FX=AC.createGain();FX.connect(OUT);
  const sr=AC.sampleRate;
  NOISE=AC.createBuffer(1,sr,sr);const n=NOISE.getChannelData(0);for(let i=0;i<n.length;i++)n[i]=Math.random()*2-1;
  ROOM=AC.createBuffer(2,sr*2|0,sr);
  for(let c=0;c<2;c++){const d=ROOM.getChannelData(c);for(let i=0;i<d.length;i++)d[i]=(Math.random()*2-1)*Math.pow(1-i/d.length,3.2)}
  FXVERB=AC.createConvolver();FXVERB.buffer=ROOM;
  const wet=AC.createGain();wet.gain.value=.12;FXVERB.connect(wet).connect(FX);
  levels();
  return AC;
}
function levels(){if(AC){MUSIC.gain.value=settings.musicVol;FX.gain.value=settings.sfxVol;if(PREVIEW)PREVIEW.gain.gain.value=settings.musicVol||.7}}

// ---------- building blocks ----------
function envelope(out,at,len,v,attack){
  const g=AC.createGain();
  g.gain.setValueAtTime(0,at);g.gain.linearRampToValueAtTime(v,at+attack);g.gain.exponentialRampToValueAtTime(.0001,at+len);
  g.connect(out);return g;
}
function tone(out,f,at,len,v,type='sine',attack=.008,bend){
  const o=AC.createOscillator();o.type=type;o.frequency.setValueAtTime(f,at);
  if(bend)o.frequency.exponentialRampToValueAtTime(bend,at+len);
  o.connect(envelope(out,at,len,v,attack));o.start(at);o.stop(at+len+.05);
}
function noise(out,at,len,v,type,freq,q=.7,attack=.002,sweep){
  const s=AC.createBufferSource(),f=AC.createBiquadFilter();
  s.buffer=NOISE;s.loop=true;f.type=type;f.Q.value=q;f.frequency.setValueAtTime(freq,at);
  if(sweep)f.frequency.exponentialRampToValueAtTime(sweep,at+len);
  s.connect(f).connect(envelope(out,at,len,v,attack));s.start(at,Math.random()*.8);s.stop(at+len+.05);
}
// A sustained voice through a low-pass filter, with vibrato that arrives late, like a player's.
function voice(out,m,at,len,v,{type='sawtooth',cut=1400,attack=.07,vib=0,detune=0}={}){
  const o=AC.createOscillator(),f=AC.createBiquadFilter(),g=AC.createGain(),end=at+len;
  o.type=type;o.frequency.value=hz(m);o.detune.value=detune;f.type='lowpass';f.frequency.value=cut;f.Q.value=.8;
  g.gain.setValueAtTime(0,at);g.gain.linearRampToValueAtTime(v,at+attack);g.gain.setTargetAtTime(v*.7,at+attack,.25);
  g.gain.setTargetAtTime(0,Math.max(at+attack,end-.1),.07);
  o.connect(f).connect(g).connect(out);o.start(at);o.stop(end+.3);
  if(vib){const l=AC.createOscillator(),d=AC.createGain();l.frequency.value=5.2;
    d.gain.setValueAtTime(0,at);d.gain.linearRampToValueAtTime(vib,at+Math.min(len,.6));
    l.connect(d).connect(o.detune);l.start(at);l.stop(end+.3)}
}

// ---------- instruments ----------
const rhodes=(out,m,at,len,v)=>{const f=hz(m);tone(out,f,at,len,v);tone(out,f*1.002,at,len*.7,v*.4,'triangle');tone(out,f*4,at,.12,v*.08)};
const piano=(out,m,at,len,v)=>{const f=hz(m);tone(out,f,at,len,v,'triangle',.004);tone(out,f*1.003,at,len*.8,v*.5,'sine',.004);
  tone(out,f*2,at,len*.4,v*.2,'sine',.003);tone(out,f*3,at,len*.18,v*.07,'sine',.002)};
const upright=(out,m,at,len,v)=>{const f=hz(m);tone(out,f,at,len,v,'sine',.012);tone(out,f*2,at,len*.35,v*.35,'triangle',.006);noise(out,at,.025,v*.25,'lowpass',900)};
const vibes=(out,m,at,len,v)=>{const f=hz(m);tone(out,f,at,len,v);tone(out,f*1.006,at,len*.9,v*.5);tone(out,f*4,at,len*.2,v*.12)};
const horn=(out,m,at,len,v)=>voice(out,m,at,len,v,{cut:1100,attack:.05,vib:16});
function sax(out,m,at,len,v){
  voice(out,m,at,len,v,{cut:1250,attack:.09,vib:22});
  voice(out,m,at,len,v*.5,{type:'square',cut:800,attack:.11,vib:22,detune:5});
  noise(out,at,Math.min(len,.7),v*.35,'bandpass',hz(m)*3,1.4,.06);
}
const strings=(out,m,at,len,v)=>[-9,9].forEach(d=>voice(out,m,at,len,v,{cut:1700,attack:.45,vib:6,detune:d}));
const ride=(out,at,v)=>{noise(out,at,.35,v,'highpass',7800);tone(out,5200,at,.2,v*.12,'square',.002)};
const brush=(out,at,len,v)=>noise(out,at,len,v,'bandpass',3200,.6,len*.35);
const kick=(out,at,v)=>tone(out,90,at,.16,v,'sine',.004,45);

// ---------- harmony ----------
// Rootless voicings, in semitones above the root. A chord is [pitch class, quality].
const VOICE={maj9:[4,7,11,14],m9:[3,7,10,14],m7:[3,7,10,15],dom9:[4,10,14,19],dom13:[10,14,16,21],b9:[4,10,13,19],m6:[3,7,9,14],half:[3,6,10,15]};
const voicing=c=>{const root=48+c[0];return VOICE[c[1]].map(i=>{let m=root+i;while(m>72)m-=12;while(m<52)m+=12;return m}).sort((a,b)=>a-b)};
const low=pc=>36+(pc+8)%12-4;
// Four to the bar: the root, two chord notes, then a half step into the next chord.
function walk(c,next){
  const r=low(c[0]),third=/^(m|half)/.test(c[1])?3:4,fifth=c[1]==='half'?6:7,to=low(next[0]);
  return[r,r+pick([2,third]),r+pick([fifth,third+5,fifth,9]),to+pick([1,-1])];
}
// A phrase that moves by small steps through a scale.
function phrase(s,scale,rhythm){
  return rhythm.map(([x,len])=>{s.at=Math.max(0,Math.min(scale.length-1,s.at+pick([-2,-1,-1,1,1,2])));return[x,len,scale[s.at]]});
}
const scaleOf=(base,steps)=>[0,12].flatMap(o=>steps.map(i=>base+i+o));

// ---------- the packs ----------
// music(s, out, t, b) writes one bar: s keeps state between bars, t(x) is the time of beat x, b one beat.
const PACKS={
velvet_lounge:{bpm:72,swing:.6,cut:3200,wet:.22,
  forms:[[[2,'m9'],[7,'dom13'],[0,'maj9'],[9,'m9']],[[0,'maj9'],[9,'m9'],[2,'m9'],[7,'dom13']],[[5,'maj9'],[4,'m7'],[2,'m9'],[7,'dom13']],[[4,'m7'],[9,'b9'],[2,'m9'],[7,'dom13']]],
  music(s,out,t,b){
    const notes=voicing(s.chord),line=walk(s.chord,s.next);
    notes.forEach((m,i)=>rhodes(out,m,t(0)+i*.022,b*rnd(2.4,3),.032));
    if(chance(.6))notes.slice(1).forEach(m=>rhodes(out,m,t(pick([2.5,3])),b*1.2,.017));
    upright(out,line[0],t(0),b*1.8,.14);upright(out,line[pick([1,2])],t(2),b*1.6,.11);
    if(chance(.4))upright(out,line[3],t(3),b*.9,.09);
    if(chance(.3))rhodes(out,pick(notes)+12,t(pick([1,1.5,3.5])),b*1.5,.02);
  }},
smoky_blues:{bpm:68,swing:.66,cut:2600,wet:.24,bed:'crackle',
  // Twelve bars of C minor blues.
  forms:[[[0,'m7'],[0,'m7'],[0,'m7'],[0,'m7'],[5,'m7'],[5,'m7'],[0,'m7'],[0,'m7'],[8,'dom9'],[7,'b9'],[0,'m7'],[7,'b9']]],
  music(s,out,t,b){
    const notes=voicing(s.chord),line=walk(s.chord,s.next);
    [1,3].forEach(x=>notes.forEach(m=>rhodes(out,m,t(x),b*.8,.022)));
    line.forEach((m,i)=>{upright(out,m,t(i),b*.7,.12);if(chance(.5))upright(out,m,t(i+.5),b*.28,.05)});
    for(let i=0;i<4;i++){brush(out,t(i),b*.6,i%2?.05:.022);brush(out,t(i+.5),b*.25,.018)}
    kick(out,t(0),.07);kick(out,t(2),.05);
    // The horn answers: two bars of line, two of space more often than not.
    if(s.bar%4<2||chance(.25))phrase(s,scaleOf(60,[0,3,5,6,7,10]),pick([[[0,1.4],[1.5,.6],[2,1.8]],[[.5,.5],[1,1],[2.5,1.4]],[[0,2.6],[3,.9]],[[1,.5],[1.5,.5],[2,.5],[2.5,1.4]]]))
      .forEach(([x,len,m])=>horn(out,m,t(x),b*len,.05));
  }},
midnight_speakeasy:{bpm:112,swing:.67,cut:4200,wet:.16,
  forms:[[[0,'maj9'],[9,'b9'],[2,'m9'],[7,'dom13']],[[4,'m7'],[9,'b9'],[2,'m9'],[7,'dom13']],[[0,'dom9'],[0,'dom9'],[5,'dom9'],[6,'half']],[[0,'maj9'],[9,'dom9'],[2,'dom9'],[7,'dom13']]],
  music(s,out,t,b){
    const notes=voicing(s.chord);
    walk(s.chord,s.next).forEach((m,i)=>upright(out,m,t(i),b*.95,.13));
    pick([[0,1.5],[.5,2.5],[1.5,3],[0,2.5,3.5],[1,3.5]]).forEach(x=>notes.forEach(m=>piano(out,m,t(x),b*.55,.032)));
    [0,1,1.5,2,3,3.5].forEach(x=>ride(out,t(x),x%1?.012:.022));
    [1,3].forEach(x=>noise(out,t(x),.06,.03,'highpass',6500));
    if(s.bar%8>=4&&chance(.7))phrase(s,scaleOf(72,[0,2,4,7,9]),pick([[[0,.4],[.5,.4],[1,.9]],[[1.5,.4],[2,.4],[2.5,.4],[3,.8]],[[0,.9],[2.5,.9]]]))
      .forEach(([x,len,m])=>piano(out,m,t(x),b*len*1.4,.04));
  }},
noir_sax:{bpm:64,swing:.62,cut:2400,wet:.34,echo:.28,bed:'rain',
  forms:[[[2,'m9'],[2,'m9'],[7,'m7'],[9,'b9']],[[2,'m6'],[10,'maj9'],[4,'half'],[9,'b9']],[[7,'m9'],[4,'half'],[9,'b9'],[2,'m6']]],
  music(s,out,t,b){
    const notes=voicing(s.chord),r=low(s.chord[0]);
    notes.filter((_,i)=>i!==2).forEach((m,i)=>piano(out,m,t(0)+i*.05,b*3.4,.027));
    if(chance(.35))piano(out,pick(notes)+12,t(pick([2,2.5,3])),b*2,.022);
    upright(out,r,t(0),b*2.6,.17);upright(out,r+pick([7,10,12]),t(pick([2.5,3])),b*1.4,.1);
    brush(out,t(1),b,.014);brush(out,t(3),b,.014);
    if(s.bar%2===0||chance(.4))phrase(s,scaleOf(62,[0,2,3,5,7,9,10]),pick([[[.5,1.5],[2,2]],[[1,3]],[[0,.7],[.5,.7],[1,2.6]],[[1.5,.5],[2,1],[3,1]]]))
      .forEach(([x,len,m])=>sax(out,m,t(x),b*len,.045));
  }},
monte_carlo_vip:{bpm:88,swing:.62,cut:4800,wet:.3,
  forms:[[[0,'maj9'],[9,'m9'],[2,'m9'],[7,'dom13']],[[5,'maj9'],[10,'dom13'],[4,'m7'],[9,'b9']],[[2,'m9'],[7,'b9'],[0,'maj9'],[5,'maj9']],[[8,'maj9'],[1,'dom9'],[0,'maj9'],[7,'dom13']]],
  music(s,out,t,b){
    const notes=voicing(s.chord);
    notes.forEach(m=>strings(out,m,t(0),b*3.9,.009));
    walk(s.chord,s.next).forEach((m,i)=>upright(out,m,t(i),b*.95,.11));
    // A rolled arpeggio up and back down the voicing.
    [0,1,2,3,2,1,2,3].forEach((n,i)=>piano(out,notes[n]+12,t(i/2),b*1.4,i?.019:.03));
    [0,1,1.5,2,3,3.5].forEach(x=>ride(out,t(x),x%1?.007:.013));
    if(chance(.6))[pick([1,1.5]),3].forEach(x=>vibes(out,pick(notes)+12,t(x),b*2,.028));
    // The brass section marks the end of each four bars.
    if(s.bar%4===3)[2.5,3].forEach(x=>notes.forEach(m=>horn(out,m,t(x),b*.35,.016)));
  }}
};

// ---------- table effects ----------
// Each pack shapes the same few gestures: card flicks, chip clinks and a win phrase.
const clink=(out,at,f,len,v)=>{tone(out,f,at,len,v,'sine',.001);tone(out,f*1.52,at,len*.6,v*.5,'sine',.001);noise(out,at,.018,v*1.4,'bandpass',f*1.3,2)};
const chips=(out,at,n,f,len,v,gap=.045)=>{for(let i=0;i<n;i++)clink(out,at+i*gap*rnd(.7,1.3),f*rnd(.9,1.1),len,v)};
const flick=(out,at,freq,len,v)=>noise(out,at,len,v,'bandpass',freq,.8,len*.15,freq*.5);
const knock=(out,at,f,v)=>[0,.11].forEach(d=>{tone(out,f,at+d,.09,v,'sine',.002,f*.6);noise(out,at+d,.03,v*.5,'lowpass',700)});
const thud=(out,at,v)=>{tone(out,130,at,.3,v,'sine',.003,50);noise(out,at,.08,v*.4,'lowpass',500)};
const SFX={
velvet_lounge:{deal:(o,t)=>flick(o,t,4200,.07,.2),bet:(o,t)=>chips(o,t,3,2600,.08,.09),check:(o,t)=>knock(o,t,190,.28),
  win:(o,t)=>{chips(o,t,8,2700,.1,.07,.06);[60,64,67,71].forEach((m,i)=>rhodes(o,m+12,t+.25+i*.08,1.2,.07))}},
smoky_blues:{deal:(o,t)=>flick(o,t,1900,.14,.2),bet:(o,t)=>chips(o,t,3,1300,.09,.09),check:(o,t)=>knock(o,t,140,.28),
  win:(o,t)=>{chips(o,t,6,1300,.1,.07,.07);clink(o,t+.45,3300,.6,.07);clink(o,t+.55,3950,.5,.05)}},
midnight_speakeasy:{deal:(o,t)=>flick(o,t,5200,.045,.24),bet:(o,t)=>chips(o,t,6,2100,.07,.08,.032),check:(o,t)=>knock(o,t,230,.26),
  win:(o,t)=>{chips(o,t,10,2200,.07,.05,.03);[[60,0],[64,.09],[67,.18],[69,.27],[72,.4],[76,.4],[79,.4]].forEach(([m,d])=>piano(o,m,t+d,d===.4?.9:.25,.08))}},
noir_sax:{deal:(o,t)=>flick(o,t,2400,.12,.17),bet:(o,t)=>{thud(o,t,.2);chips(o,t+.02,2,950,.1,.08)},check:(o,t)=>knock(o,t,110,.3),
  allin:(o,t)=>{thud(o,t,.25);chips(o,t,8,900,.1,.07);voice(o,26,t,1.8,.2,{cut:320,attack:1.2});voice(o,27,t,1.8,.14,{cut:300,attack:1.2});noise(o,t,1.6,.07,'lowpass',150,1,1.3,900)},
  win:(o,t)=>{chips(o,t,6,1000,.1,.05);[[62,0,.2],[65,.18,.2],[69,.36,.2],[72,.54,.35],[69,.9,.16],[74,1.06,1]].forEach(([m,d,l])=>sax(o,m,t+d,l,.09))}},
monte_carlo_vip:{deal:(o,t)=>flick(o,t,3000,.1,.14),bet:(o,t)=>{thud(o,t,.1);chips(o,t,3,1750,.22,.07,.06)},check:(o,t)=>knock(o,t,170,.26),
  win:(o,t)=>{chips(o,t,6,1800,.25,.05,.06);[[0,.18],[.18,.18],[.36,.9]].forEach(([d,l],i)=>[[60,64,67],[62,65,69],[64,67,71,74]][i].forEach(m=>horn(o,m,t+d,l,.045)));
    [76,79,83,86].forEach((m,i)=>vibes(o,m,t+.45+i*.09,1.4,.05))}}
};
const packOf=id=>PACKS[id]?id:'velvet_lounge';
function effect(id,kind,out,at){
  const s=SFX[id];
  if(kind==='fold')flick(out,at,1100,.22,.12);
  else if(kind==='allin'){if(s.allin)s.allin(out,at);else{s.bet(out,at);s.bet(out,at+.14);s.bet(out,at+.27)}}
  else if(kind==='emote'){vibes(out,76,at,.3,.07);vibes(out,83,at+.09,.45,.06)}
  else(s[kind]||s.bet)(out,at);
}

// ---------- recordings ----------
const STEMS={};
function stem(url){
  if(!(url in STEMS)){STEMS[url]=null;fetch(url).then(r=>r.arrayBuffer()).then(a=>AC.decodeAudioData(a)).then(b=>STEMS[url]=b).catch(()=>delete STEMS[url])}
  return STEMS[url];
}
function playBuffer(b,out,at,loop){const s=AC.createBufferSource();s.buffer=b;s.loop=loop;s.connect(out);s.start(at);return s}

// ---------- music ----------
// Vinyl crackle or rain, looped under a pack's music.
function bedBuffer(kind){
  const sr=AC.sampleRate,b=AC.createBuffer(1,sr*4,sr),d=b.getChannelData(0);
  if(kind==='crackle'){for(let i=0;i<d.length;i++)d[i]=(Math.random()*2-1)*.012;
    for(let n=0;n<70;n++){const i=Math.random()*(d.length-40)|0,a=rnd(.1,.55);for(let k=0;k<30;k++)d[i+k]+=(Math.random()*2-1)*a*(1-k/30)}}
  else{let last=0;for(let i=0;i<d.length;i++){last=last*.6+(Math.random()*2-1)*.4;d[i]=last*.35}
    for(let n=0;n<500;n++){const i=Math.random()*(d.length-200)|0,a=rnd(.05,.3);for(let k=0;k<180;k++)d[i+k]+=Math.sin(k*.5)*a*(1-k/180)}}
  return b;
}
// One playing groove: everything goes through its own filter and room, so it can be faded as a whole.
function groove(id,dest){
  const p=PACKS[id],input=AC.createGain(),filter=AC.createBiquadFilter(),verb=AC.createConvolver(),wet=AC.createGain(),out=AC.createGain();
  filter.type='lowpass';filter.frequency.value=p.cut;verb.buffer=ROOM;wet.gain.value=p.wet;
  input.connect(filter);filter.connect(out);filter.connect(verb).connect(wet).connect(out);out.connect(dest);
  if(p.echo){const d=AC.createDelay(2),fb=AC.createGain(),mix=AC.createGain();d.delayTime.value=60/p.bpm*.75;fb.gain.value=p.echo;mix.gain.value=.22;
    filter.connect(d);d.connect(fb).connect(d);d.connect(mix).connect(out)}
  out.gain.setValueAtTime(0,AC.currentTime);out.gain.linearRampToValueAtTime(1,AC.currentTime+.4);
  const g={id,p,input,out,sources:[],at:AC.currentTime+.08,state:{bar:0,at:3,form:[],chord:null,next:null}};
  if(p.bed&&!p.stems?.music){const level=AC.createGain();level.gain.value=p.bed==='rain'?.35:.5;level.connect(out);
    g.sources.push(playBuffer(bedBuffer(p.bed),level,AC.currentTime,true))}
  return g;
}
// Picks the chords: a new form at random whenever the last one runs out.
function advance(s,p){
  if(!s.form.length)s.form=pick(p.forms).slice();
  const c=s.next||s.form.shift();
  if(!s.form.length)s.form=pick(p.forms).slice();
  s.chord=c;s.next=s.form.shift();
}
function bar(g){
  const{p,state:s}=g,b=60/p.bpm,start=g.at;
  advance(s,p);
  // Off-beats land late: the swing.
  p.music(s,g.input,x=>start+(Math.floor(x)+(x%1===.5?p.swing:x%1))*b+rnd(0,.006),b);
  s.bar++;g.at+=b*4;
}
function fill(g,until){
  if(g.p.stems?.music){const buf=stem(g.p.stems.music);if(buf&&!g.looped){g.looped=true;g.sources.push(playBuffer(buf,g.input,AC.currentTime,true))}return}
  if(g.at<AC.currentTime)g.at=AC.currentTime+.05;
  while(g.at<until)bar(g);
}
function drop(g){
  if(!g)return;
  g.out.gain.cancelScheduledValues(AC.currentTime);g.out.gain.setTargetAtTime(0,AC.currentTime,.1);
  setTimeout(()=>{g.out.disconnect();g.sources.forEach(s=>s.stop())},600);
}

// ---------- the table ----------
let BG=null,TIMER=0,WANT={id:null,table:false},PREVIEW=null;
function apply(){
  const play=!!AC&&settings.music&&settings.musicVol>0&&WANT.table&&!document.hidden&&!PREVIEW;
  if(BG&&(!play||BG.id!==WANT.id)){clearInterval(TIMER);drop(BG);BG=null}
  if(play&&!BG){BG=groove(WANT.id,MUSIC);const tick=()=>{if(BG&&AC.state==='running')fill(BG,AC.currentTime+.9)};TIMER=setInterval(tick,150);tick()}
}
// The page says which pack is in use and whether a table is showing.
function sync(id,table){WANT={id:packOf(id),table};apply()}
// Browsers only start audio from a tap or a key.
function wake(){
  if(!(settings.sfx||settings.music))return;
  try{init();if(AC.state==='suspended')AC.resume().then(apply);apply()}catch(e){}
}
function sfx(kind,id=WANT.id){
  if(!settings.sfx||!AC||AC.state!=='running'||document.hidden)return;
  id=packOf(id);
  const url=PACKS[id].stems?.[kind],buf=url&&stem(url),at=AC.currentTime+.005;
  const out=AC.createGain();out.connect(FX);out.connect(FXVERB);
  if(buf)playBuffer(buf,out,at,false);else effect(id,kind,out,at);
  setTimeout(()=>out.disconnect(),4000);
}
function set(key,value){
  settings[key]=value;save(KEYS[key],typeof value==='boolean'?(value?'on':'off'):String(value));
  levels();wake();apply();
}

// ---------- store preview ----------
// Six seconds of the groove with a chip and a win, whatever the switches say: the player asked to hear it.
function stopPreview(){
  const p=PREVIEW;if(!p)return;
  PREVIEW=null;clearTimeout(p.timer);drop(p.g);p.gain.gain.setTargetAtTime(0,AC.currentTime,.05);
  setTimeout(()=>p.gain.disconnect(),600);p.done();apply();
}
// Returns false when the device has no audio. done() runs when the sample ends or is stopped.
function preview(id,done){
  try{init()}catch(e){return false}
  stopPreview();
  id=packOf(id);
  const gain=AC.createGain();gain.connect(OUT);gain.gain.value=settings.musicVol||.7;
  const mine=PREVIEW={id,done,gain,timer:setTimeout(stopPreview,6000)};
  apply();
  AC.resume().then(()=>{
    if(PREVIEW!==mine)return;
    const g=mine.g=groove(id,gain);fill(g,AC.currentTime+6);
    effect(id,'bet',gain,AC.currentTime+1.6);effect(id,'win',gain,AC.currentTime+3.8);
  }).catch(stopPreview);
  return true;
}
const previewing=()=>PREVIEW&&PREVIEW.id;

document.addEventListener('visibilitychange',()=>{if(document.hidden)stopPreview();apply()});
document.addEventListener('pointerdown',wake);document.addEventListener('keydown',wake);
window.CasinoAudio={PACKS,settings,set,wake,sync,sfx,preview,stopPreview,previewing};
})();
