const wrap=(w,h,body)=>`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" preserveAspectRatio="xMidYMid slice">${body}</svg>`;
const R=seed=>()=>(seed=(seed*16807)%2147483647)/2147483647;
const grad=(id,g,x2=1,y2=0)=>`<linearGradient id="${id}" x1="0" y1="0" x2="${x2}" y2="${y2}">${g.map((c,i)=>`<stop offset="${i/(g.length-1)}" stop-color="${c}"/>`).join('')}</linearGradient>`;
export function hero(key,d,mode,w=680,h=460){
 const g=d.grad,P=d[mode];
 if(key==='estuary'){
  let b=`<defs>${grad('s',[g[2],g[1]],0,1)}${grad('b0',[g[0],g[1],g[2]])}<linearGradient id="f" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".3" stop-color="#fff"/></linearGradient><mask id="m"><rect width="${w}" height="${h}" fill="url(#f)"/></mask></defs><g mask="url(#m)"><circle cx="${w*.66}" cy="${h*.34}" r="${h*.24}" fill="url(#s)"/>`;
  const cols=[g[2],'#F07C7C',g[1],'#A94FB4','#7A45CC',g[0],'#3B2C93'];
  cols.forEach((c,i)=>{const y=h*(.42+i*.082),a=h*.028+i*1.2,ph=i*1.7;let p=`M0 ${y}`;for(let x=0;x<=w+8;x+=8)p+=` L${x} ${(y+Math.sin(x/w*6+ph)*a+Math.sin(x/w*13+ph*2)*a*.35).toFixed(1)}`;
   b+=`<path d="${p} L${w} ${h} L0 ${h}Z" fill="${c}"/><path d="${p}" fill="none" stroke="#FFE3D0" stroke-opacity="${.55-i*.06}" stroke-width="1.2"/>`});
  return wrap(w,h,b+'</g>');
 }
 if(key==='opal'){
  const rib='M88 149h107l70-42h159v57H265l-70 42H88z';
  let b=`<defs>${grad('a',[g[0],g[1]],1,1)}${grad('b',[g[1],g[2]],1,1)}${grad('c',[g[2],'#FFE3A8',g[0]],1,1)}<filter id="bl" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="${h*.09}"/></filter><filter id="sh" x="-30%" y="-30%" width="160%" height="180%"><feDropShadow dx="0" dy="14" stdDeviation="14" flood-color="#3A20A8" flood-opacity=".28"/></filter></defs>
  <g filter="url(#bl)" opacity="${mode==='dark'?.55:.85}"><circle cx="${w*.3}" cy="${h*.35}" r="${h*.24}" fill="${g[0]}"/><circle cx="${w*.66}" cy="${h*.4}" r="${h*.27}" fill="${g[1]}"/><circle cx="${w*.55}" cy="${h*.72}" r="${h*.2}" fill="${g[2]}"/></g>`;
  const s=Math.min(w/512,h/380)*1.12, tx=w/2-256*s, ty=h/2-206*s;
  [['c',200],['b',100],['a',0]].forEach(([id,dy],i)=>{b+=`<g transform="translate(${tx+(i-1)*16*s} ${ty}) scale(${s})" filter="url(#sh)"><path transform="translate(0 ${dy})" d="${rib}" fill="url(#${id})" fill-opacity=".9" stroke="#fff" stroke-opacity=".8" stroke-width="1.6" stroke-linejoin="round"/></g>`});
  return wrap(w,h,b);
 }
 const rnd=R(11);let paths='';
 const ch=(x,y,ang,wd,depth)=>{ if(depth>6||x>w+20||wd<.6)return; const len=w*.14*(.8+rnd()*.5); const nx=x+Math.cos(ang)*len, ny=y+Math.sin(ang)*len; const mx=(x+nx)/2+(rnd()-.5)*len*.5, my=(y+ny)/2+(rnd()-.5)*len*.5;
  paths+=`<path d="M${x.toFixed(1)} ${y.toFixed(1)} Q${mx.toFixed(1)} ${my.toFixed(1)} ${nx.toFixed(1)} ${ny.toFixed(1)}" stroke-width="${wd.toFixed(1)}"/>`;
  ch(nx,ny,ang*.5+(rnd()-.62)*.9,wd*.74,depth+1); if(rnd()<.85&&depth<5) ch(nx,ny,ang*.5+(rnd()-.3)*1.1,wd*.58,depth+1); };
 ch(-20,h*.52,0,h*.085,0); ch(w*.14,h*.55,.5,h*.035,2); ch(w*.2,h*.46,-.55,h*.035,2);
 return wrap(w,h,`<defs><linearGradient id="r" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="${w}" y2="0"><stop offset="0" stop-color="${g[1]}"/><stop offset=".55" stop-color="#7FD6B4"/><stop offset="1" stop-color="#FFD166"/></linearGradient></defs><g fill="none" stroke="url(#r)" stroke-linecap="round">${paths}</g>`);
}
export const logo=(fill,ink)=>`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" rx="110" fill="${fill}"/><path fill="${ink}" d="M88 149h107l70-42h159v57H265l-70 42H88zM88 249h107l70-42h159v57H265l-70 42H88zM88 349h107l70-42h159v57H265l-70 42H88z"/></svg>`;
export const uri=s=>'data:image/svg+xml;base64,'+Buffer.from(s).toString('base64');
