/* On-device card engine: finds the card, recognises it by its picture or, failing that, reads it with a pre-trained
   text model (Tesseract), matches it to a bundled card list, and measures condition. Nothing here calls Claude or leaves the device. */
const Engine=(()=>{
const med=a=>{a=[...a].sort((x,y)=>x-y);return a[a.length>>1]};
const pixels=(bmp,max)=>{const k=Math.min(1,max/Math.max(bmp.width,bmp.height)),c=document.createElement('canvas');c.width=Math.round(bmp.width*k);c.height=Math.round(bmp.height*k);const g=c.getContext('2d',{willReadFrequently:true});g.imageSmoothingQuality='high';g.drawImage(bmp,0,0,c.width,c.height);return g.getImageData(0,0,c.width,c.height)};

/* ---- find the card: background colour from the photo's rim, biggest blob, then a line fitted to each side ---- */
function blobs(im){
  const {width:W,height:H,data:d}=im,rim=[[],[],[]],m=Math.max(2,Math.round(Math.min(W,H)*.02));
  for(let y=0;y<H;y+=2)for(let x=0;x<W;x+=2)if(x<m||y<m||x>=W-m||y>=H-m){const i=(y*W+x)*4;for(let c=0;c<3;c++)rim[c].push(d[i+c])}
  const bg=rim.map(med),dist=new Uint8Array(W*H),hist=new Float64Array(256);
  for(let i=0;i<W*H;i++){const v=Math.min(255,Math.abs(d[i*4]-bg[0])*.6+Math.abs(d[i*4+1]-bg[1])*.6+Math.abs(d[i*4+2]-bg[2])*.6);dist[i]=v;hist[v|0]++}
  let sum=0,sB=0,wB=0,best=0,t=30;for(let i=0;i<256;i++)sum+=i*hist[i];
  for(let i=0;i<256;i++){wB+=hist[i];if(!wB)continue;const wF=W*H-wB;if(!wF)break;sB+=i*hist[i];const q=wB*wF*((sB/wB-(sum-sB)/wF)**2);if(q>best){best=q;t=i}}
  t=Math.max(18,t*.6);
  const lab=new Int32Array(W*H),st=new Int32Array(W*H);let n=0,big=0,bigN=0;const box=[null];
  for(let s=0;s<W*H;s++){if(lab[s]||dist[s]<t)continue;n++;let p=0,c=0,bx=[W,H,0,0];st[p++]=s;lab[s]=n;while(p){const i=st[--p],x=i%W,y=(i/W)|0;c++;if(x<bx[0])bx[0]=x;if(x>bx[2])bx[2]=x;if(y<bx[1])bx[1]=y;if(y>bx[3])bx[3]=y;for(const j of[x?i-1:-1,x<W-1?i+1:-1,i-W,i+W])if(j>=0&&j<W*H&&!lab[j]&&dist[j]>=t){lab[j]=n;st[p++]=j}}box.push([...bx,c]);if(c>bigN){bigN=c;big=n}}
  return{lab,big,bigN,box}}
function findCard(im){
  const{width:W,height:H}=im,{lab,big,bigN}=blobs(im);
  const e=Math.abs(W/H-.716)<.025?0:.04,full=[[e*W,e*H],[(1-e)*W,e*H],[(1-e)*W,(1-e)*H],[e*W,(1-e)*H]];
  if(bigN<W*H*.06)return{quad:full,ok:false};
  let ext=[null,null,null,null],ev=[1e9,-1e9,-1e9,1e9];
  const row=Array.from({length:H},()=>[1e9,-1]),col=Array.from({length:W},()=>[1e9,-1]);
  for(let y=0;y<H;y++)for(let x=0;x<W;x++)if(lab[y*W+x]===big){const r=row[y],c=col[x];if(x<r[0])r[0]=x;if(x>r[1])r[1]=x;if(y<c[0])c[0]=y;if(y>c[1])c[1]=y;
    const a=x+y,b=x-y;if(a<ev[0]){ev[0]=a;ext[0]=[x,y]}if(b>ev[1]){ev[1]=b;ext[1]=[x,y]}if(a>ev[2]){ev[2]=a;ext[2]=[x,y]}if(b<ev[3]){ev[3]=b;ext[3]=[x,y]}}
  const line=(P,Q,vert,side)=>{ // robust fit u = a*v + b along one side
    let pts=[];const [s,e]=vert?[P[1],Q[1]]:[P[0],Q[0]],lo=Math.min(s,e),hi=Math.max(s,e);
    for(let v=Math.ceil(lo+(hi-lo)*.12);v<hi-(hi-lo)*.12;v++){const r=vert?row[v]:col[v];if(r&&r[1]>=0)pts.push([v,r[side]+side])}
    let a=0,b=0;for(let k=0;k<4;k++){const N=pts.length;if(N<8)return null;let sx=0,sy=0,xx=0,xy=0;for(const[v,u]of pts){sx+=v;sy+=u;xx+=v*v;xy+=v*u}a=(N*xy-sx*sy)/(N*xx-sx*sx||1);b=(sy-a*sx)/N;const r=pts.map(([v,u])=>Math.abs(u-a*v-b)),q=Math.max(1,med(r)*2.5);pts=pts.filter((_,i)=>r[i]<=q)}return[a,b]};
  const L=line(ext[0],ext[3],1,0),R=line(ext[1],ext[2],1,1),T=line(ext[0],ext[1],0,0),B=line(ext[3],ext[2],0,1);
  if(!L||!R||!T||!B)return{quad:full,ok:false};
  const X=(v,h)=>{const y=(h[0]*v[1]+h[1])/(1-h[0]*v[0]);return[v[0]*y+v[1],y]},quad=[X(L,T),X(R,T),X(R,B),X(L,B)];
  const D=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]),w=(D(quad[0],quad[1])+D(quad[2],quad[3]))/2,h=(D(quad[1],quad[2])+D(quad[3],quad[0]))/2;
  let ar=0;for(let i=0;i<4;i++){const p=quad[i],q=quad[(i+1)%4];ar+=p[0]*q[1]-q[0]*p[1]}ar=Math.abs(ar)/2;
  const asp=w/h,inside=quad.every(([x,y])=>x>-W*.03&&x<W*1.03&&y>-H*.03&&y<H*1.03);
  return{quad:inside?quad:full,ok:inside&&asp>.6&&asp<.84&&bigN/ar>.72&&bigN/ar<1.15,asp,fill:bigN/ar};
}
/* ---- card finder: strong straight edges -> every card-shaped set of four -> best supported one ---- */
function edges(im){
  const{width:W,height:H,data:d}=im,n=W*H,b=new Float32Array(n*3),t=new Float32Array(n*3);
  for(let y=0;y<H;y++)for(let x=0;x<W;x++){const i=y*W+x,l=y*W+Math.max(0,x-1),r=y*W+Math.min(W-1,x+1);for(let c=0;c<3;c++)t[i*3+c]=(d[l*4+c]+2*d[i*4+c]+d[r*4+c])/4}
  for(let y=0;y<H;y++)for(let x=0;x<W;x++){const i=y*W+x,u=Math.max(0,y-1)*W+x,v=Math.min(H-1,y+1)*W+x;for(let c=0;c<3;c++)b[i*3+c]=(t[u*3+c]+2*t[i*3+c]+t[v*3+c])/4}
  const mag=new Float32Array(n),ang=new Float32Array(n);
  for(let y=1;y<H-1;y++)for(let x=1;x<W-1;x++){const i=y*W+x;let gx=0,gy=0,m=-1;for(let c=0;c<3;c++){const p=(j)=>b[j*3+c],X=p(i-W+1)+2*p(i+1)+p(i+W+1)-p(i-W-1)-2*p(i-1)-p(i+W-1),Y=p(i+W-1)+2*p(i+W)+p(i+W+1)-p(i-W-1)-2*p(i-W)-p(i-W+1),q=X*X+Y*Y;if(q>m){m=q;gx=X;gy=Y}}mag[i]=Math.sqrt(m);ang[i]=Math.atan2(gy,gx)}
  const I=new Float64Array((W+1)*(H+1));for(let y=0;y<H;y++){let s=0;for(let x=0;x<W;x++){s+=mag[y*W+x];I[(y+1)*(W+1)+x+1]=I[y*(W+1)+x+1]+s}}
  const e=new Float32Array(n),R=18;
  for(let y=1;y<H-1;y++)for(let x=1;x<W-1;x++){const i=y*W+x,m=mag[i];if(m<10)continue;const a=ang[i],ux=Math.round(Math.cos(a)),uy=Math.round(Math.sin(a));if(m<mag[i+uy*W+ux]||m<=mag[i-uy*W-ux])continue;
    const x0=Math.max(0,x-R),x1=Math.min(W,x+R+1),y0=Math.max(0,y-R),y1=Math.min(H,y+R+1),av=(I[y1*(W+1)+x1]-I[y0*(W+1)+x1]-I[y1*(W+1)+x0]+I[y0*(W+1)+x0])/((x1-x0)*(y1-y0)),v=m/(av*1.3+14);if(v>.8)e[i]=Math.min(2,v)}
  return{W,H,e,ang,mag};
}
const NT=120,TA=Math.PI/NT;
function support(E,x0,y0,x1,y1){ // share of a segment that sits on an edge running the same way
  const L=Math.hypot(x1-x0,y1-y0),n=Math.max(8,L/2|0),nx=-(y1-y0)/L,ny=(x1-x0)/L,na=Math.atan2(ny,nx);let s=0,k=0;
  for(let i=0;i<n;i++){const f=(i+.5)/n,x=x0+(x1-x0)*f,y=y0+(y1-y0)*f;if(x<1||y<1||x>=E.W-1||y>=E.H-1)continue;k++;for(const o of[0,1,-1,2,-2]){const X=Math.round(x+nx*o),Y=Math.round(y+ny*o);if(X<0||Y<0||X>=E.W||Y>=E.H)continue;const j=Y*E.W+X;if(E.e[j]&&Math.abs(Math.cos(E.ang[j]-na))>.93){s++;break}}}
  return k>n*.6?s/k:0}
function sides(E,cap){ // strong lines, then every set of four that is shaped like a card
  const{W,H,e,ang}=E,D=Math.hypot(W,H),NR=Math.ceil(D/2)+2,acc=new Float32Array(NT*NR*2),cs=[],sn=[];for(let t=0;t<NT;t++){cs.push(Math.cos(t*TA));sn.push(Math.sin(t*TA))}
  const cx=W/2,cy=H/2;for(let y=1;y<H-1;y++)for(let x=1;x<W-1;x++){const v=e[y*W+x];if(!v)continue;let a=ang[y*W+x]/TA;for(let o=-2;o<=2;o++){let t=Math.round(a)+o;t=((t%NT)+NT)%NT;const r=((x-cx)*cs[t]+(y-cy)*sn[t]+D/2)/2;acc[t*NR*2+(r|0)]+=v*(1-Math.abs(o)*.2)}}
  const P=[];for(let t=0;t<NT;t++)for(let r=0;r<NR;r++){const v=acc[t*NR*2+r];if(v>D*.045)P.push([v,t,r])}P.sort((a,b)=>b[0]-a[0]);
  const L=[];for(const[v,t,r]of P){if(L.length>=cap)break;let ok=1;for(const l of L){let dt=Math.abs(l.t-t),lr=l.r;if(dt>NT/2){dt=NT-dt;lr=D/2-l.r}if(dt<=2&&Math.abs(lr-r)<=2){ok=0;break}}if(ok)L.push({t,r,v,a:t*TA,p:r*2+1-D/2})}
  const X=(a,b)=>{const c1=cs[a.t],s1=sn[a.t],c2=cs[b.t],s2=sn[b.t],d=c1*s2-c2*s1;return[(a.p*s2-b.p*s1)/d+cx,(c1*b.p-c2*a.p)/d+cy]};
  const pairs=[];for(let i=0;i<L.length;i++)for(let j=i+1;j<L.length;j++){let d=Math.abs(L[i].t-L[j].t),pj=L[j].p;if(d>NT/2){d=NT-d;pj=-pj}if(d>11)continue;const sep=Math.abs(L[i].p-pj);if(sep<Math.min(W,H)*.16)continue;pairs.push([L[i],L[j],sep,(L[i].t+(L[j].t-L[i].t>NT/2?L[j].t-NT:L[i].t-L[j].t>NT/2?L[j].t+NT:L[j].t))/2])}
  const C=[],M=Math.max(W,H)*.04,dst=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
  for(let i=0;i<pairs.length;i++)for(let j=i+1;j<pairs.length;j++){const p=pairs[i],q=pairs[j];let d=Math.abs(p[3]-q[3])%NT;if(d>NT/2)d=NT-d;if(Math.abs(d-NT/2)>13)continue;const s=p[2]/q[2];if(!(s>.52&&s<.94||s>1.06&&s<1.92))continue;
    const Q=[X(p[0],q[0]),X(p[1],q[0]),X(p[1],q[1]),X(p[0],q[1])];if(Q.some(([x,y])=>x<-M||y<-M||x>W+M||y>H+M))continue;const a=(dst(Q[0],Q[1])+dst(Q[2],Q[3]))/2,b=(dst(Q[1],Q[2])+dst(Q[3],Q[0]))/2,r=Math.min(a,b)/Math.max(a,b);if(r<.55||r>.88)continue;
    C.push({Q,ar:a*b/(W*H),r,v:(p[0].v+p[1].v)/b+(q[0].v+q[1].v)/a})}
  return{C,M,dst}}
function locate(im){
  const E=edges(im),{W,H}=E,{C,M}=sides(E,70);
  C.sort((a,b)=>b.v*Math.sqrt(b.ar+.05)-a.v*Math.sqrt(a.ar+.05));const T=C.slice(0,1500);
  const o=findCard(im);T.push({Q:o.quad.map(p=>[...p]),ar:.3,r:.716,old:o.ok});
  for(const c of T){const Q=c.Q,S=[],out=[];for(let k=0;k<4;k++){const a=Q[k],b=Q[(k+1)%4],f=(z)=>[a[0]+(b[0]-a[0])*z,a[1]+(b[1]-a[1])*z];S.push(support(E,...f(.06),...f(.94)));if(S[k]<.2){break}out.push(support(E,...f(-.16),...f(-.02)),support(E,...f(1.02),...f(1.16)))}
    if(S.length<4||S[3]<.2){c.s=0;continue}const mn=Math.min(...S),av=(S[0]+S[1]+S[2]+S[3])/4,ar=quadArea(Q)/(W*H);c.ar=ar;c.sup=av;c.mn=mn;c.s=av+mn*.6-out.reduce((a,x)=>a+x,0)/8*.35-Math.abs(c.r-.716)*1.3+Math.min(.34,Math.sqrt(ar)*.42)+(c.old?.05:0)}
  T.sort((a,b)=>b.s-a.s);const N=T.slice(0,60).filter(c=>c.s>0);for(const c of N)c.s+=ring(im,c.Q);N.sort((a,b)=>b.s-a.s);let best=N[0];if(!best||best.s<.6)return{quad:o.quad,ok:false,score:best?.s||0};
  // the printed frame inside a card is card-shaped too: look for a real edge just outside each side
  const pool=[];for(const c of N)if(c.s>best.s-.5&&pool.length<9&&pool.every(p=>Math.abs(p.ar-c.ar)>.03*p.ar||shift(p.Q,c.Q)>.03))pool.push(c);for(const c of pool.slice(0,6)){ // half a card has a card's proportions too: also try the whole card it could be part of
    const q=order(c.Q),L=k=>Math.hypot(q[(k+1)%4][0]-q[k][0],q[(k+1)%4][1]-q[k][1]),k0=L(0)+L(2)>L(1)+L(3)?0:1;for(const k of[k0,k0+2]){const a=q[k],b=q[(k+1)%4],d=q[(k+3)%4],c2=q[(k+2)%4],f=1.96;const Q=[a,b,[b[0]+(c2[0]-b[0])*f,b[1]+(c2[1]-b[1])*f],[a[0]+(d[0]-a[0])*f,a[1]+(d[1]-a[1])*f]];if(Q.every(([x,y])=>x>-M&&y>-M&&x<W+M&&y<H+M))pool.push({Q,s:c.s-.1})}}
  let win=null;for(const c of pool){const g=grow(E,im,c.Q);if(!win||g.s>win.s)win=g}best={...best,Q:win.Q,mn:win.mn,sup:win.sup,r:win.r,s:win.s};
  return{quad:upright(best.Q),ok:best.mn>.42&&best.sup>.6,score:best.s,sup:best.sup,asp:best.r};
}
/* the live finder: a handful of likely outlines, fast. Which one is really a card is settled by the fingerprint, not here */
function outlines(im,want=6){const E=edges(im),{W,H}=E,{C}=sides(E,30);C.sort((a,b)=>b.v*Math.sqrt(b.ar+.05)-a.v*Math.sqrt(a.ar+.05));const T=C.slice(0,220),o=[];
  for(const c of T){const Q=c.Q;let mn=1,av=0;c.s=0;for(let k=0;k<4;k++){const a=Q[k],b=Q[(k+1)%4],s=support(E,a[0]+(b[0]-a[0])*.07,a[1]+(b[1]-a[1])*.07,a[0]+(b[0]-a[0])*.93,a[1]+(b[1]-a[1])*.93);if(s<.2){mn=0;break}mn=Math.min(mn,s);av+=s/4}if(!mn)continue;const ar=quadArea(Q)/(W*H);if(ar<.03)continue;c.s=av+mn*.6-Math.abs(c.r-.716)*1.3+Math.min(.34,Math.sqrt(ar)*.42)}
  T.sort((a,b)=>b.s-a.s);for(const c of T){if(o.length>=want||!(c.s>.55))break;const q=upright(c.Q),z=Math.sqrt(quadArea(q))*.035;if(o.every(p=>Math.max(...p.q.map((v,i)=>Math.hypot(v[0]-q[i][0],v[1]-q[i][1])))>z))o.push({q,s:c.s})}return o}
const quadArea=Q=>{let a=0;for(let i=0;i<4;i++){const p=Q[i],q=Q[(i+1)%4];a+=p[0]*q[1]-q[0]*p[1]}return Math.abs(a)/2};
const shift=(a,b)=>{const m=Q=>[0,1].map(k=>Q.reduce((s,p)=>s+p[k],0)/4),u=m(a),v=m(b);return Math.hypot(u[0]-v[0],u[1]-v[1])/Math.sqrt(quadArea(a))};
function grow(E,im,Q0){
  const q=upright(Q0),w=Math.sqrt(quadArea(q)/1.4),cx=q.reduce((s,p)=>s+p[0],0)/4,cy=q.reduce((s,p)=>s+p[1],0)/4,S=[];
  for(let k=0;k<4;k++){const a=q[k],b=q[(k+1)%4],l=Math.hypot(b[0]-a[0],b[1]-a[1]);let nx=(b[1]-a[1])/l,ny=-(b[0]-a[0])/l;if((cx-a[0])*nx+(cy-a[1])*ny>0){nx=-nx;ny=-ny}
    const mk=(o,t)=>[[a[0]+nx*(o-t),a[1]+ny*(o-t)],[b[0]+nx*(o+t),b[1]+ny*(o+t)]],ev=(o,t)=>{const[p,z]=mk(o,t),f=u=>[p[0]+(z[0]-p[0])*u,p[1]+(z[1]-p[1])*u];return support(E,...f(.05),...f(.95))};
    const opts=[[mk(0,0),ev(0,0),0]],peaks=[];for(let o=w*.018;o<=w*.115;o+=1){let m=0,mt=0;for(const t of[0,-1.5,1.5,-3,3]){const v=ev(o,t);if(v>m+.02){m=v;mt=t}}peaks.push([m,o,mt])}
    peaks.sort((a,b)=>b[0]-a[0]);const take=[];for(const p of peaks){if(p[0]<.3||take.length>=2)break;if(take.every(z=>Math.abs(z[1]-p[1])>3))take.push(p)}for(const[m,o,t]of take)opts.push([mk(o,t),m,o/w]);S.push(opts)}
  const X=([a,b],[c,d])=>{const x=b[0]-a[0],y=b[1]-a[1],u=d[0]-c[0],v=d[1]-c[1],D=x*v-y*u,t=((c[0]-a[0])*v-(c[1]-a[1])*u)/D;return[a[0]+x*t,a[1]+y*t]};let best=null;
  for(const A of S[0])for(const B of S[1])for(const C of S[2])for(const D of S[3]){const Q=[X(D[0],A[0]),X(A[0],B[0]),X(B[0],C[0]),X(C[0],D[0])],h=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]),r=(h(Q[0],Q[1])+h(Q[2],Q[3]))/(h(Q[1],Q[2])+h(Q[3],Q[0])),v=[A[1],B[1],C[1],D[1]],av=(v[0]+v[1]+v[2]+v[3])/4,mn=Math.min(...v),g=[A[2],B[2],C[2],D[2]],n=g.filter(x=>x).length,sp=n===4?Math.max(...g)-Math.min(...g):0;
    const s=av+mn*.5+ring(im,Q)*1.6-Math.abs(r-.716)*1.6+n*.05-sp*1.5+Math.min(.62,Math.sqrt(quadArea(Q)/(E.W*E.H))*.75);if(!best||s>best.s)best={Q,s,sup:av,mn,r}}
  return best}
function order(Q){const c=[0,1].map(k=>Q.reduce((s,p)=>s+p[k],0)/4),q=[...Q].sort((a,b)=>Math.atan2(a[1]-c[1],a[0]-c[0])-Math.atan2(b[1]-c[1],b[0]-c[0]));return q} // clockwise from the left-top side
function upright(Q){let q=order(Q),best=null,bs=-1e9;for(let r=0;r<4;r++){const z=[0,1,2,3].map(i=>q[(i+r)%4]),w=Math.hypot(z[1][0]-z[0][0],z[1][1]-z[0][1])+Math.hypot(z[2][0]-z[3][0],z[2][1]-z[3][1]),h=Math.hypot(z[3][0]-z[0][0],z[3][1]-z[0][1])+Math.hypot(z[2][0]-z[1][0],z[2][1]-z[1][1]);if(w>h)continue;const s=(z[2][1]+z[3][1]-z[0][1]-z[1][1])+(z[3][0]+z[2][0]-z[0][0]-z[1][0])*.001;if(s>bs){bs=s;best=z}}return best||q}
function ring(im,Q){ // a printed border is one even colour all the way round, and differs from what is outside it
  const q=upright(Q),W=im.width,H=im.height,d=im.data,cx=q.reduce((s,p)=>s+p[0],0)/4,cy=q.reduce((s,p)=>s+p[1],0)/4,sm=(k)=>{const o=[];for(let i=0;i<4;i++)for(let f=.1;f<.95;f+=.08){let x=q[i][0]+(q[(i+1)%4][0]-q[i][0])*f,y=q[i][1]+(q[(i+1)%4][1]-q[i][1])*f;x=cx+(x-cx)*k|0;y=cy+(y-cy)*k|0;if(x>=0&&y>=0&&x<W&&y<H){const j=(y*W+x)*4;o.push([d[j],d[j+1],d[j+2]])}else o.push(null)}return o},I=sm(.972),O=sm(1.035);
  const v=I.filter(Boolean);if(v.length<30)return 0;const m=[0,1,2].map(c=>med(v.map(p=>p[c]))),dev=med(v.map(p=>Math.abs(p[0]-m[0])+Math.abs(p[1]-m[1])+Math.abs(p[2]-m[2])));let c=0,n=0;I.forEach((p,i)=>{if(p&&O[i]){n++;if(Math.abs(p[0]-O[i][0])+Math.abs(p[1]-O[i][1])+Math.abs(p[2]-O[i][2])>36)c++}});
  return(dev<45?.22*(1-dev/45):0)+(n?c/n:.5)*.22}
function refine(im,Q,reach=.012){ // slide each side onto the true edge at full resolution, to a fraction of a pixel
  const{width:W,height:H,data:d}=im,w=Math.sqrt(quadArea(Q)/1.4),R=Math.max(3,w*reach),L=[],cx=Q.reduce((s,p)=>s+p[0],0)/4,cy=Q.reduce((s,p)=>s+p[1],0)/4,g=(x,y,c)=>{x=Math.min(W-2,Math.max(0,x));y=Math.min(H-2,Math.max(0,y));const a=x|0,b=y|0,u=x-a,v=y-b,i=(b*W+a)*4+c;return(d[i]*(1-u)+d[i+4]*u)*(1-v)+(d[i+W*4]*(1-u)+d[i+W*4+4]*u)*v};
  for(let k=0;k<4;k++){const a=Q[k],b=Q[(k+1)%4],l=Math.hypot(b[0]-a[0],b[1]-a[1]),tx=(b[0]-a[0])/l,ty=(b[1]-a[1])/l;let nx=-ty,ny=tx;if((cx-a[0])*nx+(cy-a[1])*ny<0){nx=-nx;ny=-ny}
    let P=[];for(let f=.08;f<=.92;f+=.012){const x=a[0]+tx*l*f,y=a[1]+ty*l*f,s=[],st=Math.max(.5,R/14),h=Math.max(1,R*.16);for(let o=-R;o<=R;o+=st){let v=0;for(let c=0;c<3;c++){let i=0,u=0;for(const z of[.5,1,1.6]){i+=g(x+nx*(o+h*z),y+ny*(o+h*z),c);u+=g(x+nx*(o-h*z),y+ny*(o-h*z),c)}v+=Math.abs(i-u)}s.push(v)}
      let m=0,bi=0;s.forEach((v,i)=>{const z=v*(1-.35*Math.abs(-R+i*st)/R);if(z>m){m=z;bi=i}});if(s[bi]<40)continue;const p=s[bi-1]??0,q=s[bi+1]??0,den=p-2*s[bi]+q,off=-R+(bi+(den<0?.5*(p-q)/den:0))*st;P.push([l*f,off])}
    if(P.length<14){L.push([a[0],a[1],tx,ty]);continue}let A=0,B=0;for(let it=0;it<6;it++){let sw=0,sx=0,sy=0,xx=0,xy=0;const r=P.map(([t,o])=>Math.abs(o-A*t-B)),s=it?Math.max(.4,med(r)*1.5):R;P.forEach(([t,o],i)=>{const w=it?1/(1+(r[i]/s)**2):1;sw+=w;sx+=w*t;sy+=w*o;xx+=w*t*t;xy+=w*t*o});A=(sw*xy-sx*sy)/(sw*xx-sx*sx||1);B=(sy-A*sx)/sw}
    const p0=[a[0]+nx*B,a[1]+ny*B],p1=[b[0]+nx*(A*l+B),b[1]+ny*(A*l+B)],m=Math.hypot(p1[0]-p0[0],p1[1]-p0[1]);L.push([p0[0],p0[1],(p1[0]-p0[0])/m,(p1[1]-p0[1])/m])}
  const I=(a,b)=>{const D=a[2]*b[3]-a[3]*b[2];if(Math.abs(D)<.2)return null;const t=((b[0]-a[0])*b[3]-(b[1]-a[1])*b[2])/D;return[a[0]+a[2]*t,a[1]+a[3]*t]},o=[I(L[3],L[0]),I(L[0],L[1]),I(L[1],L[2]),I(L[2],L[3])];return o.every((p,i)=>p&&Math.hypot(p[0]-Q[i][0],p[1]-Q[i][1])<R*3)?o:Q}
/* ---- perspective: flat view of any part of the card ---- */
function warp(im,q,W,H,[u0,v0,u1,v1]=[0,0,1,1]){
  const[[x0,y0],[x1,y1],[x2,y2],[x3,y3]]=q,sx=x0-x1+x2-x3,sy=y0-y1+y2-y3,a1=x1-x2,a2=x3-x2,b1=y1-y2,b2=y3-y2,D=a1*b2-a2*b1;
  const g=(sx*b2-a2*sy)/D,h=(a1*sy-sx*b1)/D,a=x1-x0+g*x1,b=x3-x0+h*x3,d=y1-y0+g*y1,e=y3-y0+h*y3;
  const o=new ImageData(W,H),O=o.data,S=im.data,w=im.width,hh=im.height;let k=0;
  for(let j=0;j<H;j++){const v=v0+(v1-v0)*(j+.5)/H;for(let i=0;i<W;i++){const u=u0+(u1-u0)*(i+.5)/W,z=g*u+h*v+1;let X=(a*u+b*v+x0)/z-.5,Y=(d*u+e*v+y0)/z-.5;X=Math.min(w-1.001,Math.max(0,X));Y=Math.min(hh-1.001,Math.max(0,Y));const xi=X|0,yi=Y|0,fx=X-xi,fy=Y-yi,p=(yi*w+xi)*4;
    for(let c=0;c<3;c++)O[k+c]=(S[p+c]*(1-fx)+S[p+4+c]*fx)*(1-fy)+(S[p+w*4+c]*(1-fx)+S[p+w*4+4+c]*fx)*fy;O[k+3]=255;k+=4}}
  return o}
const canvas=im=>{const c=document.createElement('canvas');c.width=im.width;c.height=im.height;c.getContext('2d').putImageData(im,0,0);return c};
function ink(im){const d=im.data,h=new Uint32Array(256),n=d.length/4;for(let i=0;i<d.length;i+=4){const v=(d[i]*.3+d[i+1]*.55+d[i+2]*.15)|0;d[i]=v;h[v]++}
  let lo=0,hi=255,s=0;while((s+=h[lo])<n*.02)lo++;s=0;while((s+=h[hi])<n*.05)hi--;const k=255/Math.max(30,hi-lo);for(let i=0;i<d.length;i+=4){const v=Math.min(255,Math.max(0,(d[i]-lo)*k));d[i]=d[i+1]=d[i+2]=v}return im}

/* ---- text model + card list ---- */
let ready=null,worker=null,DB=null;
async function bytes(url,on){const r=await fetch(url);if(!r.ok)throw Error('load '+url);if(!r.body?.getReader)return new Uint8Array(await r.arrayBuffer());const g=r.body.getReader(),a=[];let n=0;for(;;){const{done,value}=await g.read();if(done)break;a.push(value);n+=value.length;on?.(n)}const o=new Uint8Array(n);n=0;for(const c of a){o.set(c,n);n+=c.length}return o}
const norm=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
const grams=s=>{s=' '+norm(s)+' ';const r=[];for(let i=0;i<s.length-2;i++)r.push(s.slice(i,i+3));return r};
function cards(){return cards.p??=fetch('cards.json').then(r=>{if(!r.ok)throw Error('cards');return r.json()}).then(j=>{const n=new Map();j.ids=j.cards.map(c=>{let i=j.sets[c[2]][5]+'-'+c[1];while(n.has(i))i+='~';n.set(i,1);return i});return DB=j}).catch(e=>{cards.p=null;throw e})}
function load(on){return ready??=(async()=>{
  const got=[0,0],rep=()=>on?.(Math.min(1,(got[0]+got[1])/8.1e6));
  const[b64]=await Promise.all([bytes('ocr/eng.txt',n=>{got[0]=n;rep()}),bytes('ocr/core.wasm.js',n=>{got[1]=n;rep()}),cards()]);
  if(!self.Tesseract)await new Promise((y,n)=>{const s=document.createElement('script');s.src='ocr/tesseract.min.js';s.onload=y;s.onerror=()=>n(Error('ocr'));document.head.append(s)});
  const bin=atob(new TextDecoder().decode(b64)),data=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)data[i]=bin.charCodeAt(i);
  const at=f=>new URL(f,document.baseURI).href;
  worker=await new Promise((yes,no)=>{setTimeout(()=>no(Error('reader timed out')),60000);
    Tesseract.createWorker([{code:'eng',data}],1,{workerPath:at('ocr/worker.min.js'),corePath:at('ocr/core.wasm.js'),workerBlobURL:false,cacheMethod:'none',errorHandler:e=>no(Error(String(e)))}).then(yes,no)});
})().catch(e=>{ready=null;throw e})}
const PARTS={name:[[.03,.015,.97,.125],1300,'6'],name2:[[.07,.045,.93,.125],1100,'11'],foot:[[.02,.895,.98,.99],1900,'6'],body:[[.03,.5,.97,.92],1200,'6']};
function level(im,R){ // even out light and glare: each pixel against the average around it
  const{width:W,height:H,data:d}=im,g=new Float32Array(W*H),I=new Float64Array((W+1)*(H+1));for(let y=0;y<H;y++){let s=0;for(let x=0;x<W;x++){const i=(y*W+x)*4,v=d[i]*.3+d[i+1]*.55+d[i+2]*.15;g[y*W+x]=v;s+=v;I[(y+1)*(W+1)+x+1]=I[y*(W+1)+x+1]+s}}
  for(let y=0;y<H;y++)for(let x=0;x<W;x++){const a=Math.max(0,x-R),b=Math.min(W,x+R),c=Math.max(0,y-R),e=Math.min(H,y+R),m=(I[e*(W+1)+b]-I[c*(W+1)+b]-I[e*(W+1)+a]+I[c*(W+1)+a])/((b-a)*(e-c)),i=(y*W+x)*4;d[i]=d[i+1]=d[i+2]=Math.max(0,Math.min(255,190+(g[y*W+x]-m)*1.9))}return im}
async function read(im,q,deep){const out={};if(deep){const A=await read(im,q);for(const k of['name','foot','body']){const[r,W,psm]=PARTS[k],H=Math.round(W*(r[3]-r[1])/(r[2]-r[0])*1.397);await worker.setParameters({tessedit_pageseg_mode:k==='name'?'11':psm});A[k]+='\n'+(await worker.recognize(canvas(level(warp(im,q,W,H,r),Math.round(W*.035))))).data.text}return A}for(const k in PARTS){const[r,W,psm]=PARTS[k],H=Math.round(W*(r[3]-r[1])/(r[2]-r[0])*1.397);await worker.setParameters({tessedit_pageseg_mode:psm});out[k]=(await worker.recognize(canvas(ink(warp(im,q,W,H,r))))).data.text}out.name+='\n'+out.name2;return out}
function match(t){
  const G=s=>new Set(grams(s)),gn=G(t.name),gb=G(t.body+' '+t.foot),all=t.foot+'\n'+t.body.split('\n').slice(-4).join('\n');
  const pairs=[...all.replace(/[oO](?=\d)|(?<=\d)[oO]/g,'0').matchAll(/([A-Z]{0,3}\d{1,3})\s?[\/|\\]\s?([A-Z]{0,3}\d{2,3})/g)].map(m=>[m[1],m[2]].map(s=>s.replace(/^([A-Z]*)0+(?=\d)/,'$1')));
  const nums=new Set((all.match(/\d{1,3}/g)||[]).map(Number)),hp=new Set(t.name.match(/\d{2,3}/g)||[]),codes=new Set(all.match(/[A-Z]{3}/g)||[]),memo=new Map();
  const has=(s,g,k)=>{if(!s)return 0;const key=k+s;let v=memo.get(key);if(v===undefined){const a=grams(s);v=a.length?a.filter(x=>g.has(x)).length/a.length:0;memo.set(key,v)}return v};
  const R=[];
  DB.cards.forEach((c,i)=>{const s=DB.sets[c[2]],n=has(c[0],gn,'n'),num=c[1].replace(/^([A-Z]*)0+(?=\d)/,'$1');let v=n*n*5+(n>.8?Math.min(12,c[0].length)*.05:0);
    const at=c[5]?c[5].split('|'):[];if(at.length)v+=at.reduce((a,x)=>a+has(x,gb,'b')**2,0)/at.length*3;
    let hit=0;for(const[a,b]of pairs){const x=a===num,y=+b===s[1]||b===String(s[1]);hit=Math.max(hit,x&&y?5:x?1.6:y?1.4:0)}
    if(!hit&&nums.has(+num)&&nums.has(s[1]))hit=1.8;v+=hit;
    v+=has(c[6],gb,'b')**2*1.2;if(c[4]&&hp.has(c[4]))v+=.8;if(s[3]&&codes.has(s[3]))v+=1.2;
    if(v>2.2)R.push({i,score:v,name:n,hit})});
  R.sort((a,b)=>b.score-a.score);const top=R.slice(0,8),gap=top[1]?top[0].score-top[1].score:9;
  return{list:top.map(r=>({...card(r.i),score:r.score})),confidence:!top.length||top[0].score<4?'low':(top[0].hit>=5&&top[0].name>.6)||(gap>1.2&&top[0].score>6)?'high':'medium'};
}
function split(bmp,grid){ // boxes of single cards inside one photo: [x, y, w, h]
  const W=bmp.width,H=bmp.height,g={2:[2,2],3:[3,3],4:[4,3],5:[4,4]}[grid];
  if(g){const o=[];for(let r=0;r<g[1];r++)for(let c=0;c<g[0];c++)o.push([W*c/g[0],H*r/g[1],W/g[0],H/g[1]].map(Math.round));return o}
  const im=pixels(bmp,1000),k=W/im.width,A=im.width*im.height,L=blobs(im).box.slice(1).filter(b=>b[4]>A*.008),m=Math.max(0,...L.map(b=>b[4])),C=L.filter(b=>{const w=b[2]-b[0],h=b[3]-b[1];return b[4]>m*.3&&w/h>.5&&w/h<1.05&&b[4]/(w*h)>.5});
  const h=C.length?med(C.map(b=>b[3]-b[1])):1;return C.sort((a,b)=>Math.round((a[1]-b[1])/(h*.6))||a[0]-b[0]).slice(0,24).map(b=>{const p=(b[2]-b[0])*.09,x=Math.max(0,b[0]-p),y=Math.max(0,b[1]-p);return[x*k,y*k,(Math.min(im.width,b[2]+p)-x)*k,(Math.min(im.height,b[3]+p)-y)*k].map(Math.round)})}
function find(bmp,size=2600){const im=pixels(bmp,size),sm=pixels(bmp,700),k=im.width/sm.width,f=locate(sm);let quad=f.quad.map(p=>p.map(v=>v*k));if(f.ok)quad=refine(im,quad);return{im,quad,ok:f.ok,score:f.score}}
async function scan(bmp,on,get){ // by its picture; if that is unsure, by its text: best outline first; then upside down; then the whole photo
  try{const r=await quick(bmp);if(r){const L=prints(r.i);let conf='high';if(L.length>1){let t=null;try{await load(get);t=await tell(r.im,r.quad,L)}catch{}if(t)L.sort((a,b)=>(b.cid===t.cid)-(a.cid===t.cid));else conf='medium'}return{im:r.im,quad:r.quad,ok:true,seen:true,m:{list:L,confidence:conf}}}}catch(e){console.warn(e)}
  await load(get);
  const f=find(bmp),{im}=f,W=im.width,H=im.height,shape=Math.abs(W/H-.716)<.06,flip=q=>[q[2],q[3],q[0],q[1]];let best=null;
  const go=async(quad,ok,deep)=>{const t=await read(im,quad,deep),m=match(t),r={im,quad,ok,m,top:(m.list[0]?.score||0)+(m.confidence==='high'?3:0)};if(!best||r.top>best.top)best=r;return m.confidence==='high'};
  if(await go(f.quad,f.ok))return best;on?.();
  if(best.top<4&&await go(flip(f.quad),f.ok))return best;
  if(await go(best.quad,best.ok,true))return best;
  if((shape||!f.ok)&&best.top<6)await go([[0,0],[W,0],[W,H],[0,H]],shape);
  return best}
const card=i=>{const c=DB.cards[i],s=DB.sets[c[2]];return{cid:DB.ids[i],name:c[0],number:/^\d+$/.test(c[1])?c[1]+'/'+s[1]:c[1],set:s[0],year:s[2],rarity:c[3],variant:DB.vars[c[12][0]],language:'English'}};
async function search(q){await cards();const w=norm(q).split(' ').filter(Boolean),o=[];if(!w.length)return o;
  for(let i=0;i<DB.cards.length&&o.length<400;i++){const c=DB.cards[i],s=DB.sets[c[2]],h=' '+norm(c[0]+' '+s[0]+' '+c[1]+' '+s[1]+' '+s[3]);if(w.every(x=>h.includes(' '+x)))o.push(i)}
  const l=norm(q);return o.sort((a,b)=>(norm(DB.cards[b][0])===l)-(norm(DB.cards[a][0])===l)||DB.sets[DB.cards[b][2]][2]-DB.sets[DB.cards[a][2]][2]).slice(0,30).map(card)}

/* ---- looks: every card's picture as a tiny fingerprint, so a live frame can be recognised without reading any text ---- */
const LW=64,LH=88,CX=8,CY=11;
function look(im){ // im is the flat card at LW x LH. Edges by direction in 8x11 cells, evened out locally, plus the colour of each cell
  const d=im.data,g=new Float32Array(LW*LH),f=new Float32Array(CX*CY*10);for(let i=0;i<g.length;i++)g[i]=Math.sqrt(d[i*4]*.3+d[i*4+1]*.55+d[i*4+2]*.15);
  for(let y=1;y<LH-1;y++)for(let x=1;x<LW-1;x++){const i=y*LW+x,a=g[i+1]-g[i-1],b=g[i+LW]-g[i-LW],m=Math.sqrt(a*a+b*b);if(m<.05)continue;
    let t=(Math.atan2(b,a)/Math.PI+1)*4;const t0=t|0,tf=t-t0,u=(x+.5)/8-.5,v=(y+.5)/8-.5,u0=Math.floor(u),v0=Math.floor(v),uf=u-u0,vf=v-v0;
    for(let p=0;p<2;p++)for(let q=0;q<2;q++){const cx=u0+p,cy=v0+q;if(cx<0||cy<0||cx>=CX||cy>=CY)continue;const w=m*(p?uf:1-uf)*(q?vf:1-vf),k=(cy*CX+cx)*8;f[k+(t0&7)]+=w*(1-tf);f[k+(t0+1&7)]+=w*tf}}
  const e=new Float32Array(CX*CY);for(let c=0;c<e.length;c++){let s=0;for(let k=0;k<8;k++)s+=f[c*8+k]**2;e[c]=s}
  const o=new Float32Array(CX*CY*10);for(let cy=0;cy<CY;cy++)for(let cx=0;cx<CX;cx++){let s=0,n=0;for(let y=Math.max(0,cy-1);y<=Math.min(CY-1,cy+1);y++)for(let x=Math.max(0,cx-1);x<=Math.min(CX-1,cx+1);x++){s+=e[y*CX+x];n++}const z=1/Math.sqrt(s/n+4),c=(cy*CX+cx)*8;for(let k=0;k<8;k++)o[c+k]=Math.sqrt(f[c+k]*z)}
  const B=CX*CY*8,C=[0,0];for(let cy=0;cy<CY;cy++)for(let cx=0;cx<CX;cx++){let r=0,G=0,b=0;for(let y=0;y<8;y++)for(let x=0;x<8;x++){const i=((cy*8+y)*LW+cx*8+x)*4;r+=d[i];G+=d[i+1];b+=d[i+2]}const s=r+G+b+1500,j=B+(cy*CX+cx)*2;o[j]=(r-G)/s;o[j+1]=(b-(r+G)/2)/s;C[0]+=o[j];C[1]+=o[j+1]}
  for(let c=0;c<CX*CY;c++){o[B+c*2]=(o[B+c*2]-C[0]/(CX*CY))*3;o[B+c*2+1]=(o[B+c*2+1]-C[1]/(CX*CY))*3}
  return o}

/* the fingerprint list: looks.bin holds every card at 96 bytes. see tools/looks */
let LB=null;
function looks(){return looks.p??=fetch('looks.bin').then(r=>{if(!r.ok)throw Error('looks');return r.arrayBuffer()}).then(openLooks).catch(e=>{looks.p=null;throw e})}
function openLooks(b){const[n,D]=new Uint32Array(b,4,2),F=CX*CY*10;let p=12;const ids=new Uint16Array(b,p,n);p+=(n+n%2)*2;const mu=new Float32Array(b,p,F);p+=F*4;const sc=new Float32Array(b,p,D);p+=D*4;const M=new Int8Array(b,p,F*D);p+=F*D;const K=new Int8Array(b,p,n*D);return LB={n,D,ids,mu,sc,M,K}}
function print(f){const{D,mu,sc,M}=LB,y=new Float32Array(D);for(let i=0;i<f.length;i++){const v=f[i]-mu[i];if(v)for(let j=0,k=i*D;j<D;j++)y[j]+=v*M[k+j]}let s=0;for(let j=0;j<D;j++){y[j]*=sc[j];s+=y[j]*y[j]}s=1/Math.sqrt(s||1);for(let j=0;j<D;j++)y[j]*=s;return y}
const dot=(y,a)=>{const{D,K}=LB;let s=0;for(let j=0,k=a*D;j<D;j++)s+=y[j]*K[k+j];return s/254},kin=(a,b)=>{const{D,K}=LB;let s=0;for(let j=0;j<D;j++)s+=K[a*D+j]*K[b*D+j];return s/64516};
function nearest(y){const{n,D,K}=LB,top=[];let lo=-1;for(let a=0,k=0;a<n;a++){let s=0;for(let j=0;j<D;j+=4,k+=4)s+=y[j]*K[k]+y[j+1]*K[k+1]+y[j+2]*K[k+2]+y[j+3]*K[k+3];
    if(s>lo){let i=top.length;while(i&&top[i-1].s<s)i--;top.splice(i,0,{a,s});if(top.length>12)top.pop();if(top.length===12)lo=top[11].s}}for(const t of top)t.s/=254;return top}
const rich=im=>{const d=im.data;let n=0;for(let cy=0;cy<CY;cy++)for(let cx=0;cx<CX;cx++){let s=0,q=0;for(let y=0;y<8;y++)for(let x=0;x<8;x++){const i=((cy*8+y)*LW+cx*8+x)*4,v=d[i]*.3+d[i+1]*.55+d[i+2]*.15;s+=v;q+=v*v}if(q/64-(s/64)**2>49)n++}return n/(CX*CY)}; // share of the card with something printed on it: a plain box is not a card
/* half-size copies, so a big card is averaged down instead of skipped over */
function levels2(a){const w=a.width>>1,h=a.height>>1,d=new Uint8ClampedArray(w*h*4),s=a.data,W=a.width*4;for(let y=0,k=0;y<h;y++)for(let x=0;x<w;x++,k+=4){const i=y*2*W+x*8;for(let c=0;c<3;c++)d[k+c]=(s[i+c]+s[i+4+c]+s[i+W+c]+s[i+W+4+c]+2)>>2;d[k+3]=255}return{width:w,height:h,data:d}}
function levels(im){const o=[im];while(Math.min(o.at(-1).width,o.at(-1).height)>150)o.push(levels2(o.at(-1)));return o}
function small(P,q){const w=Math.sqrt(quadArea(q)/1.4),l=Math.min(P.length-1,Math.max(0,Math.floor(Math.log2(w/70)))),k=1/2**l;return warp(P[l],q.map(p=>[p[0]*k,p[1]*k]),LW,LH)}
const peek=(P,q)=>print(look(small(P,q)));
/* which card is this? qs are outlines in im. Answers with the best match, its lead over the next different picture, and printings that look the same */
function recognize(im,qs){if(!LB)return null;const P=levels(im);let best=null;
  const go=q=>{const N=nearest(peek(P,q)),t=N[0];if(!best||t.s>best.s)best={q,s:t.s,N};return t.s};
  for(const q of qs)if(go(q)>.72)break;if(!best||best.s<.6)for(const q of qs.slice(0,3))if(go([q[2],q[3],q[0],q[1]])>.72)break;if(!best)return null;
  if(best.s>.3&&best.s<.8){const a=best.N[0].a;let q=best.q,s=best.s;const r=Math.sqrt(quadArea(q)/1.4);for(const d of[.02,.01])for(let i=0;i<4;i++)for(const[x,y]of[[1,0],[-1,0],[0,1],[0,-1]]){const z=q.map((p,j)=>j===i?[p[0]+x*d*r,p[1]+y*d*r]:p),v=dot(peek(P,z),a);if(v>s+.002){s=v;q=z}}if(q!==best.q){const N=nearest(peek(P,q));if(N[0].s>best.s)best={q,s:N[0].s,N}}}
  const t=best.N[0],next=best.N.find(o=>o!==t&&kin(o.a,t.a)<=.8);return{quad:best.q,i:LB.ids[t.a],score:t.s,lead:next?t.s-next.s:.5,rich:rich(small(P,best.q))}}
const sure=r=>!!r&&r.score>.74&&r.lead>.1&&r.rich>.6,likely=r=>!!r&&r.score>.64&&r.lead>.08&&r.rich>.6;
/* the card's real outer edge. A match only needs roughly the right outline, and the line printed inside the border is roughly right, so look again up close */
function edge(im,q,i,how=3){const xs=q.map(p=>p[0]),ys=q.map(p=>p[1]),w=Math.sqrt(quadArea(q)/1.4),m=w*.2,x=Math.max(0,Math.min(...xs)-m|0),y=Math.max(0,Math.min(...ys)-m|0),W=Math.min(im.width-x,Math.max(...xs)-x+m|0),H=Math.min(im.height-y,Math.max(...ys)-y+m|0),d=new Uint8ClampedArray(W*H*4);
  for(let r=0;r<H;r++)d.set(im.data.subarray(((y+r)*im.width+x)*4,((y+r)*im.width+x+W)*4),r*W*4);
  const P=levels({width:W,height:H,data:d}),k=Math.min(1,440/Math.max(W,H)),n=Math.max(0,P.findLastIndex(l=>l.width>=W*k)),B=P[n],cw=Math.round(W*k),ch=Math.round(H*k),c=warp(B,[[0,0],[B.width,0],[B.width,B.height],[0,B.height]],cw,ch),to=p=>[(p[0]-x)*k,(p[1]-y)*k],back=p=>[p[0]/k,p[1]/k],L=[];
  if(how&1)L.push(grow(edges(c),c,q.map(to)).Q);if(how&2){const f=locate(c);if(f.ok)L.push(f.quad)}
  const a=LB?LB.ids.indexOf(i):-1;let best=null;for(const Q of L){const o=turn(Q.map(back),q.map(p=>[p[0]-x,p[1]-y])),s=Math.sqrt(quadArea(o)/quadArea(q));if(s<.93||s>1.3)continue;const v=a<0?1:dot(peek(P,o),a);if(!best||v>best.v+.03||v>best.v-.03&&s>best.s)best={q:o.map(p=>[p[0]+x,p[1]+y]),v,s}}
  return refine(im,best&&best.v>.5?best.q:q,.012)}
const turn=(Q,q)=>{let b=Q,m=1e18;for(let r=0;r<4;r++){const z=[0,1,2,3].map(i=>Q[(i+r)%4]),d=z.reduce((s,p,i)=>s+Math.hypot(p[0]-q[i][0],p[1]-q[i][1]),0);if(d<m){m=d;b=z}}return b}; // same corner first
/* every printing with this picture, closest first. Also the ones that share name, attacks and artist, since a few pictures in the public list are wrong */
function prints(i){const c=DB.cards[i],a=LB.ids.indexOf(i),o=[[i,1]];for(let b=0;b<LB.n;b++){const k=LB.ids[b];if(k===i)continue;const x=DB.cards[k],v=kin(a,b);if(v>.8||x[0]===c[0]&&x[6]===c[6]&&(v>.5||c[5]&&x[4]===c[4]&&x[5]===c[5]))o.push([k,v])}return o.sort((x,y)=>y[1]-x[1]).slice(0,24).map(x=>({...card(x[0]),score:9}))}
/* the number in the corner says which printing it is */
async function tell(im,q,list){const num=s=>s.replace(/^([A-Z]*)0+(?=\d)/,'$1'),of=c=>c.number.split('/').map(num).join('/'),near1=(a,b)=>a.length===b.length&&[...a].filter((v,i)=>v!==b[i]).length===1;
  const eye=async(r,W,f,psm)=>{await worker.setParameters({tessedit_pageseg_mode:psm});const H=Math.round(W*(r[3]-r[1])/(r[2]-r[0])*1.397);return(await worker.recognize(canvas(f(warp(im,q,W,H,r))))).data.text};
  const lv=R=>x=>level(x,R),old=[[[.74,.93,.97,.962],620,ink,'7'],[[.55,.93,.97,.962],1000,ink,'7'],[[.55,.93,.97,.962],1000,lv(60),'7']],now=[[[.03,.93,.42,.965],900,ink,'7'],[[.03,.925,.42,.985],900,lv(50),'6']];
  for(const p of[...(+list[0].year>=2017?[...now,...old]:[...old,...now]),[[.02,.915,.98,.985],1500,ink,'6'],[[.62,.925,.98,.985],900,lv(26),'6']]){
    const t=(await eye(...p)).replace(/[oO](?=[\d/])|(?<=[\d/])[oO]/g,'0').replace(/[lI|](?=\d)|(?<=\d)[lI|](?=[\d/])/g,'1'),P=[...t.matchAll(/([A-Z]{0,4}\d{1,3})\s?[\/\\]\s?([A-Z]{0,3}\d{2,3})/g)].map(m=>[num(m[1]),num(m[2])]);
    let h=list.filter(c=>P.some(p=>p.join('/')===of(c)));if(!h.length)h=list.filter(c=>P.some(([a,b])=>{const[x,y]=of(c).split('/');return y&&(a===x&&near1(b,y)||b===y&&a.length>1&&near1(a,x))}));
    if(!h.length){const raw=t.replace(/[^\d\/\n]/g,' ');h=list.filter(c=>{const[x,y]=of(c).split('/');return y&&/^\d+$/.test(x)&&new RegExp('(^|\\D|1)0*'+x+'[17/]0*'+y+'(?!\\d{2})').test(raw)})} // the slash is easily taken for a 1 or a 7
    if(h.length===1)return h[0]}return null}
/* a still photo: fingerprint first, reading only when that is unsure */
async function quick(bmp){await Promise.all([cards(),looks()]);const im=pixels(bmp,720),sm=levels(im),lv=sm.find(l=>Math.max(l.width,l.height)<=400)||sm.at(-1),k=im.width/lv.width,W=im.width,H=im.height,qs=outlines(lv,8).map(o=>o.q.map(p=>[p[0]*k,p[1]*k]));if(Math.abs(W/H-.716)<.08)qs.push([[0,0],[W,0],[W,H],[0,H]]);
  let r=recognize(im,qs);if(!likely(r)){const f=locate(pixels(bmp,700)),z=W/Math.min(W,Math.round(700*W/Math.max(W,H)));if(f.ok)r=recognize(im,[f.quad.map(p=>[p[0]*z,p[1]*z])])}if(!likely(r))return null;
  const big=pixels(bmp,2600),z=big.width/W;return{im:big,quad:edge(big,r.quad.map(p=>[p[0]*z,p[1]*z]),r.i),ok:true,i:r.i}}

/* ---- condition, measured from pixels ---- */
function measure(im,q){
  const W=900,H=1257,c=warp(im,q,W,H),d=c.data,at=(x,y)=>(y*W+x)*4,sides=[],max=Math.round(W*.15),px=(s,k,p)=>s===0?at(p,k):s===1?at(W-1-p,k):s===2?at(k,p):at(k,H-1-p);
  const width=(Math.hypot(q[1][0]-q[0][0],q[1][1]-q[0][1])+Math.hypot(q[2][0]-q[3][0],q[2][1]-q[3][1]))/2;
  for(let s=0;s<4;s++){const len=s<2?H:W,hits=[],cols=[];let n=0;
    for(let k=Math.round(len*.12);k<len*.88;k+=4){n++;const ref=[0,1,2].map(o=>{const v=[];for(let j=-6;j<=6;j+=3)for(const p of[11,14,17,20])v.push(d[px(s,k+j,p)+o]);return med(v)});cols.push(ref);
      let prev=0,f=null;for(let p=12;p<max;p++){let v=0;for(let o=0;o<3;o++){let m=0;for(let j=-1;j<=1;j++)m+=d[px(s,k+j,p)+o];v+=Math.abs(m/3-ref[o])}if(v>40&&p>14){let ok=0;for(let z=1;z<=6;z++){let w=0;for(let o=0;o<3;o++)w+=Math.abs(d[px(s,k,Math.min(max,p+z))+o]-ref[o]);if(w>34)ok++}if(ok>=4){f=p-1+(40-prev)/Math.max(1,v-prev);break}}prev=v}
      if(f!=null)hits.push([k,f])}
    let v=null,fit=0;if(hits.length>n*.45){let A=0,B=med(hits.map(h=>h[1])),r;for(let i=0;i<8;i++){r=hits.map(([k,f])=>Math.abs(f-A*(k-len/2)-B));const z=Math.max(.8,med(r)*1.5);let sw=0,sx=0,sy=0,xx=0,xy=0;hits.forEach(([k,f],j)=>{const w=1/(1+(r[j]/z)**4),x=k-len/2;sw+=w;sx+=w*x;sy+=w*f;xx+=w*x*x;xy+=w*x*f});A=(sw*xy-sx*sy)/(sw*xx-sx*sx||1);B=(sy-A*sx)/sw}
      fit=r.filter(x=>x<2.5).length/n;if(fit>.42&&B>13&&Math.abs(A)*len<16)v=B}
    sides.push({v,fit,ref:[0,1,2].map(o=>med(cols.map(c=>c[o])))})}
  const[L,R,T,B]=sides.map(s=>s.v),pct=(a,b)=>a&&b?Math.round(a/(a+b)*1000)/10:null,chr=(r,i=0)=>Math.max(r[i],r[i+1],r[i+2])-Math.min(r[i],r[i+1],r[i+2]),lum=(r,i=0)=>r[i]*.3+r[i+1]*.59+r[i+2]*.11;
  const C=med(sides.map(s=>chr(s.ref))),coloured=C>42,rad=W*.05;
  // wear: pixels near the rim that turned paler than the same rim a little further along
  const strip=(s,k0,k1)=>{const len=s<2?H:W,loc=[];let n=0,w=0;for(let k=k0;k<k1;k+=1){const kk=Math.min(len-70,Math.max(70,k));loc[k]??=k%12===0||k===k0?[0,1,2].map(o=>{const v=[];for(let j=-48;j<=48;j+=12)for(const p of[13,17,21])v.push(d[px(s,Math.min(len-20,Math.max(20,kk+j)),p)+o]);return med(v)}):loc[k-1];const ref=loc[k],rc=chr(ref),rl=lum(ref);
      for(let p=3;p<13;p++){const a=Math.min(k,len-1-k);if(a<rad&&p<rad&&Math.hypot(rad-a,rad-p)>rad-3)continue;const i=px(s,k,p),l=lum(d,i),h=chr(d,i);n++;if(coloured?h<rc*.62&&l>rl*.86:l>rl+17&&h<34)w++}}return n?w/n:0};
  const z=Math.round(W*.09),cn=[[0,0],[1,0],[0,1],[1,1]].map(([r,b])=>(strip(r?1:0,b?H-z:2,b?H-2:z)+strip(b?3:2,r?W-z:2,r?W-2:z))/2),edges=[strip(0,z,H-z),strip(1,z,H-z),strip(2,z,W-z),strip(3,z,W-z)];
  let lap=0,n=0,gl=0;for(let y=2;y<H-2;y+=2)for(let x=2;x<W-2;x+=2){const i=at(x,y),v=4*d[i+1]-d[i-3]-d[i+5]-d[i+1-W*4]-d[i+1+W*4];lap+=v*v;n++;if(d[i]>250&&d[i+1]>250&&d[i+2]>250)gl++}
  return{lr:pct(L,R),tb:pct(T,B),lines:[L,R,T,B].map((v,i)=>v?v/(i<2?W:H):null),corners:cn,edges,coloured,sharp:lap/n,glare:gl/n,width};
}
const curve=(v,P)=>{if(v<=P[0][0])return P[0][1];for(let i=1;i<P.length;i++)if(v<=P[i][0]){const[a,s]=P[i-1],[b,t]=P[i];return s+(t-s)*(v-a)/(b-a)}return P.at(-1)[1]};
const FC=[[54,10],[55.5,9.6],[60.5,8.8],[65.5,7.8],[70.5,6.8],[80.5,5.8],[85.5,4.8],[92,3]],BC=[[74,10],[76,9.6],[91,8.6],[96,5]],WC=[[.008,10],[.025,9.2],[.06,8.2],[.12,7],[.22,5.8],[.38,4.4],[.6,3]],WE=[[.004,10],[.014,9.2],[.035,8.2],[.075,7],[.15,5.8],[.3,4.4],[.5,3]],half=x=>Math.max(1,Math.min(10,Math.round(x*2)/2));
function grade(f,b,surface){
  const off=m=>[m.lr,m.tb].filter(x=>x!=null).map(x=>Math.max(x,100-x)),both=[f,b].filter(Boolean),fo=off(f),bo=b?off(b):[],wm=(k,m)=>Math.max(...m[k])*.6+m[k].reduce((a,x)=>a+x,0)/4*.4,side=(k,P)=>Math.min(...both.map(m=>curve(wm(k,m),P)));
  let cen=fo.length?curve(Math.max(...fo),FC):null;if(cen!=null&&bo.length)cen=Math.min(cen,curve(Math.max(...bo),BC));if(fo.length===1)cen=Math.min(cen,9);
  const co=side('corners',WC),ed=side('edges',WE),su={clean:10,light:8,heavy:6,crease:4}[surface]??null,P=[cen,co,ed,su].filter(x=>x!=null).sort((a,b)=>a-b),avg=P.reduce((a,x)=>a+x,0)/P.length;
  const o=half(Math.min(P[0]*.72+avg*.28,P[0]+1,9.5)),names=['top left','top right','bottom left','bottom right'],sn=['left','right','top','bottom'],def=[];
  both.forEach((m,i)=>{const s=i?'Back':'Front';m.corners.forEach((v,j)=>v>.05&&def.push([v,`${s} ${names[j]} corner`]));m.edges.forEach((v,j)=>v>.03&&def.push([v*1.5,`${s} ${sn[j]} edge`]))});
  const weak=[!b,fo.length<2,su==null,!f.coloured,Math.min(...both.map(m=>m.width))<700,Math.min(...both.map(m=>m.sharp))<60,Math.max(...both.map(m=>m.glare))>.06].filter(Boolean).length,sp=weak>=3?1.5:1,pc=x=>`${Math.round(x)}/${100-Math.round(x)}`;
  const warn=Math.min(...both.map(m=>m.sharp))<60?'Blurry photo. Retake it for a better read.':Math.max(...both.map(m=>m.glare))>.06?'Glare on the card may look like wear.':Math.min(...both.map(m=>m.width))<700?'Get closer for a better read.':'';
  return{overall:o,low:half(o-sp),high:half(Math.min(10,o+sp)),confidence:weak>=3?'Low':weak?'Medium':'High',engine:'device',
    centering:{score:cen==null?null:half(cen),note:fo.length?[f.lr!=null&&pc(f.lr)+' across',f.tb!=null&&pc(f.tb)+' down'].filter(Boolean).join(', '):'No even border to measure'},corners:{score:half(co),note:''},edges:{score:half(ed),note:''},surface:{score:su,note:''},
    defects:def.sort((x,y)=>y[0]-x[0]).slice(0,4).map(x=>x[1]),warn,tip:'',lines:f.lines,back:!!b,t:Date.now()};
}
function alike(im,q,ref){ // how closely a photo matches a card picture, 0 to 1: colours compared cell by cell, lighting evened out
  const X=18,Y=25,a=warp(im,q,X*6,Y*6),w=ref.width,h=ref.height,b=warp(ref,[[0,0],[w,0],[w,h],[0,h]],X*6,Y*6),cells=m=>{const o=[];for(let c=0;c<3;c++){const v=[];for(let y=1;y<Y-1;y++)for(let x=1;x<X-1;x++){let s=0;for(let j=0;j<6;j++)for(let i=0;i<6;i++)s+=m.data[((y*6+j)*X*6+x*6+i)*4+c];v.push(s/36)}const n=v.length,u=v.reduce((p,z)=>p+z,0)/n,d=Math.sqrt(v.reduce((p,z)=>p+(z-u)**2,0)/n)||1;o.push(...v.map(z=>(z-u)/d))}return o},A=cells(a),B=cells(b);return Math.max(0,A.reduce((s,v,i)=>s+v*B[i],0)/A.length)}
return{edge,look,looks,openLooks,levels,outlines,recognize,sure,likely,prints,tell,card,alike,pixels,findCard,locate,refine,find,split,scan,warp,canvas,load,cards,read,match,search,measure,grade};
})();
