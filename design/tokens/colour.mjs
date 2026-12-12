// WCAG contrast, Machado 2009 colour-blindness simulation, CIE76 difference.
const lin = c => { c/=255; return c<=0.04045?c/12.92:((c+0.055)/1.055)**2.4; };
const rgb = h => [1,3,5].map(i=>parseInt(h.slice(i,i+2),16));
const L = h => { const [r,g,b]=rgb(h).map(lin); return 0.2126*r+0.7152*g+0.0722*b; };
export const ratio = (a,b) => { const x=L(a), y=L(b); return (Math.max(x,y)+0.05)/(Math.min(x,y)+0.05); };
const M = { // Machado 2009, severity 1.0, operate on linear RGB
  protan: [[0.152286,1.052583,-0.204868],[0.114503,0.786281,0.099216],[-0.003882,-0.048116,1.051998]],
  deutan: [[0.367322,0.860646,-0.227968],[0.280085,0.672501,0.047413],[-0.011820,0.042940,0.968881]],
  tritan: [[1.255528,-0.076749,-0.178779],[-0.078411,0.930809,0.147602],[0.004733,0.691367,0.303900]],
};
const toHex = v => '#'+v.map(x=>Math.round(Math.max(0,Math.min(1,x))*255).toString(16).padStart(2,'0')).join('');
const inv = c => c<=0.0031308?c*12.92:1.055*c**(1/2.4)-0.055;
export const sim = (h,k) => { const l=rgb(h).map(lin); const m=M[k]; return toHex(m.map(r=>inv(r[0]*l[0]+r[1]*l[1]+r[2]*l[2]))); };
// CIE Lab deltaE76 for up vs down as seen by the simulation
const lab = h => { const [r,g,b]=rgb(h).map(lin); let X=(0.4124*r+0.3576*g+0.1805*b)/0.95047, Y=0.2126*r+0.7152*g+0.0722*b, Z=(0.0193*r+0.1192*g+0.9505*b)/1.08883; const f=t=>t>0.008856?Math.cbrt(t):7.787*t+16/116; return [116*f(Y)-16,500*(f(X)-f(Y)),200*(f(Y)-f(Z))]; };
export const dE = (a,b) => { const x=lab(a), y=lab(b); return Math.hypot(x[0]-y[0],x[1]-y[1],x[2]-y[2]); };
