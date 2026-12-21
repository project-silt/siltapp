import fs from 'fs';
import {D} from './tokens.mjs'; import {hero,logo} from './heroes.mjs';
import {ratio,sim,dE} from './colour.mjs';
const OUT=new URL('./',import.meta.url).pathname;
for(const d of ['','fonts','art','adapters']) fs.mkdirSync(OUT+d,{recursive:true});
const rgb=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16));
const mix=(a,b,t)=>'#'+rgb(a).map((x,i)=>Math.round(x+(rgb(b)[i]-x)*t).toString(16).padStart(2,'0')).join('').toUpperCase();
// move colour c towards ink until it reaches `min` contrast on every surface
const reach=(c,ink,surfaces,min)=>{for(let t=0;t<=1;t+=.02){const x=mix(c,ink,t);if(surfaces.every(s=>ratio(x,s)>=min))return x}return ink.toUpperCase()};
const fail=[]; const T={};
for(const [k,d] of Object.entries(D)){ const t={name:d.name.slice(4),default:k==='estuary',fonts:{display:d.display,body:d.body,mono:'ui-monospace, Menlo, monospace',licence:'SIL OFL 1.1'},
  radius:{sm:8,control:Math.round(d.radius*.6),card:d.radius,pill:999},shadow:d.shadow,heroGradient:d.grad,modes:{}};
 for(const m of ['dark','light']){ const p=d[m]; const S=[p.bg,p.card,p.raised]; const fill=[p.bg,p.card];
  const onFill=c=>ratio('#FFFFFF',c)>=ratio(p.bg,c)&&m==='light'?'#FFFFFF':(m==='dark'?mix(p.bg,'#000000',.35):p.fg);
  const series=Object.fromEntries(Object.entries({owner:m==='dark'?'#FFD66B':'#946200',validators:m==='dark'?'#6FA8FF':'#2B62C9',miners:m==='dark'?'#C79BFF':'#7A3FC4',burn:p.down,recycle:m==='dark'?'#9A97AD':'#6F6B80'}).map(([n,c])=>[n,reach(c,p.fg,fill,3)]));
  const c={bg:p.bg,card:p.card,raised:p.raised,border:p.border,borderControl:reach(p.border,p.fg,S,3),
   fg:p.fg,muted:p.muted,disabled:mix(p.fg,p.bg,.55),
   primary:p.primary,onPrimary:p.onPrimary,link:p.link,focus:p.link,
   up:p.up,onUp:onFill(p.up),down:p.down,onDown:onFill(p.down),warn:p.warn,onWarn:onFill(p.warn),
   tooltipBg:m==='dark'?p.raised:p.fg,tooltipFg:m==='dark'?p.fg:p.bg};
  t.modes[m]={...Object.fromEntries(Object.entries(c).map(([n,v])=>[n,v.toUpperCase()])),series};
  const M=t.modes[m];
  const need=(a,b,min)=>{const r=ratio(M[a]??series[a],M[b]);if(r<min)fail.push(`${k}.${m} ${a} on ${b} ${r.toFixed(2)} < ${min}`)};
  for(const s of ['bg','card','raised']){for(const a of ['fg','muted','link','up','down','warn']) need(a,s,4.5); need('borderControl',s,3); need('focus',s,3);}
  for(const [a,b] of [['onPrimary','primary'],['onUp','up'],['onDown','down'],['onWarn','warn'],['tooltipFg','tooltipBg']]) need(a,b,4.5);
  for(const n of Object.keys(series)) for(const s of ['bg','card']) need(n,s,3);
  const cvd=Math.min(...['protan','deutan'].map(x=>dE(sim(M.up,x),sim(M.down,x)))); if(cvd<40) fail.push(`${k}.${m} up/down colour-blind ${cvd.toFixed(0)}`);
 }
 T[k]=t;
}
fs.writeFileSync(OUT+'silt-tokens.json',JSON.stringify({version:'1.0.0',decided:'2026-12-12, Lee: Estuary is the Silt identity',default:'estuary',themes:T},null,2)+'\n');

// CSS custom properties
const kebab=s=>s.replace(/[A-Z]/g,c=>'-'+c.toLowerCase());
const vars=(t,m)=>{const c=t.modes[m];return [...Object.entries(c).filter(([n])=>n!=='series').map(([n,v])=>`--silt-${kebab(n)}:${v};`),...Object.entries(c.series).map(([n,v])=>`--silt-series-${n}:${v};`),`--silt-shadow:${t.shadow[m]};`].join('')};
const shape=t=>`--silt-font-display:'${t.fonts.display}',system-ui,sans-serif;--silt-font-body:'${t.fonts.body}',system-ui,sans-serif;--silt-radius-sm:${t.radius.sm}px;--silt-radius-control:${t.radius.control}px;--silt-radius:${t.radius.card}px;--silt-hero-1:${t.heroGradient[0]};--silt-hero-2:${t.heroGradient[1]};--silt-hero-3:${t.heroGradient[2]};`;
let css='/* Silt design tokens 1.0.0. Generated from silt-tokens.json: do not edit by hand.\n   Estuary is the default. data-theme="light|dark" forces a mode; otherwise the system setting decides.\n   data-silt-theme="opal|lagoon" switches theme (the wallet offers these). */\n@import "./fonts/fonts.css";\n';
for(const [k,t] of Object.entries(T)){ const s=k==='estuary'?':root':`:root[data-silt-theme="${k}"]`;
 css+=`${s}{color-scheme:dark;${shape(t)}${vars(t,'dark')}}\n@media (prefers-color-scheme:light){${s}:not([data-theme="dark"]){color-scheme:light;${vars(t,'light')}}}\n${s}[data-theme="light"]{color-scheme:light;${vars(t,'light')}}\n`;}
fs.writeFileSync(OUT+'silt-tokens.css',css);

// fonts, self-hosted, with their licences
const fam={'Bricolage Grotesque':'bricolage-grotesque','Figtree':'figtree','Fraunces':'fraunces','Plus Jakarta Sans':'plus-jakarta-sans','Sora':'sora','Instrument Sans':'instrument-sans'};
let faces='';
for(const [name,k] of Object.entries(fam)){ const dir=`node_modules/@fontsource-variable/${k}/`;
 fs.copyFileSync(dir+'LICENSE',OUT+`fonts/${k}-OFL.txt`);
 const src=fs.readFileSync(dir+'index.css','utf8');
 for(const block of src.match(/@font-face\s*\{[^}]*\}/g)){ const f=block.match(/files\/([^)'"]+-(latin|latin-ext)-wght-normal\.woff2)/); if(!f)continue;
  fs.copyFileSync(dir+'files/'+f[1],OUT+'fonts/'+f[1]);
  faces+=block.replace(/font-family:\s*'[^']*'/,`font-family: '${name}'`).replace(`./files/${f[1]}`,`./${f[1]}`)+'\n'; } }
fs.writeFileSync(OUT+'fonts/fonts.css',faces);

// art: hero (landing), banner (app header), card (wallet balance), and the mark
const uniq=(svg,p)=>svg.replace(/id="(\w+)"/g,`id="${p}$1"`).replace(/url\(#(\w+)\)/g,`url(#${p}$1)`);
for(const [k,d] of Object.entries(D)){ for(const m of ['dark','light']) for(const [n,w,h] of [['hero',760,560],['banner',720,k==='opal'?300:220],['strip',560,96],['card',k==='opal'?420:460,k==='opal'?190:200]])
   fs.writeFileSync(OUT+`art/${k}-${n}-${m}.svg`,uniq(hero(k,d,m,w,h),`${k[0]}${n[0]}${m[0]}-`)+'\n');
 fs.writeFileSync(OUT+`art/${k}-mark.svg`,logo(T[k].modes.dark.primary,T[k].modes.dark.onPrimary)+'\n'); }

// adapters: today's variable names in each product
const portal=(k,m)=>{const t=T[k],c=t.modes[m];const gray=Object.fromEntries(Object.entries({50:0,100:.04,200:.1,300:.17,400:.34,500:.55,600:.65,700:.76,750:.82,800:.86,900:.93}).map(([n,x])=>[n,mix(c.fg,c.bg,x)]));
 return {background:c.bg,card:c.card,foreground:c.fg,mutedForeground:c.muted,border:c.border,primary:c.primary,onPrimary:c.onPrimary,up:c.up,down:c.down,warn:c.warn,neutral:t.heroGradient[1],concern:c.warn,split:c.series,tooltip:{background:c.tooltipBg,foreground:c.tooltipFg},gray,status:{ok:c.up,warn:c.warn,error:c.down},surface:c.card,outlineVariant:c.border,error:c.down,errorContainer:c.down+'3E',activeBackground:c.raised,controlBackground:c.raised}};
for(const m of ['dark','light']) fs.writeFileSync(OUT+`adapters/portal-palette.estuary-${m}.js`,`// portal-next/src/palette.js values for Estuary ${m}. Keep the rgb() helper from palette.js.\nexport const palette = ${JSON.stringify(portal('estuary',m),null,'\t')}\n`);
let w='/* Talisman wallet --color-* variables per theme and mode. Generated. */\n';
for(const [k,t] of Object.entries(T)) for(const m of ['dark','light']){ const c=t.modes[m], g=x=>mix(c.fg,c.bg,x);
 const v={black:c.bg,'black-primary':c.bg,'black-secondary':c.card,'black-tertiary':c.raised,'body-black':c.bg,field:c.card,pill:c.raised,body:c.fg,'body-secondary':c.muted,'body-inactive':c.muted,'body-disabled':c.disabled,white:c.fg,
  'grey-200':g(.1),'grey-300':g(.17),'grey-400':c.muted,'grey-500':g(.45),'grey-600':g(.62),'grey-700':c.border,'grey-750':c.raised,'grey-800':c.raised,'grey-850':c.card,'grey-900':c.card,
  primary:c.primary,'primary-500':c.primary,'primary-700':c.primary,buy:c.up,'price-up':c.up,green:c.up,'green-500':c.up,'alert-success':c.up,sell:c.down,'price-down':c.down,'red-400':c.down,'red-500':c.down,'brand-orange':c.down,'alert-error':c.down,'alert-warn':c.warn,orange:c.warn,'orange-500':c.warn};
 const sel=`:root${k==='estuary'?'':`[data-silt-theme="${k}"]`}${m==='light'?'[data-theme="light"]':''}`;
 w+=`${sel}{${Object.entries(v).map(([n,x])=>`--color-${n}:${x};`).join('')}}\n`; }
fs.writeFileSync(OUT+'adapters/wallet-colors.css',w);
console.log(fail.join('\n')||'all checks pass', '\n', JSON.stringify(T.estuary.modes,null,1));
