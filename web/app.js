/* Collection, scanning, grading and saving. plus.js adds browsing, binders and decks; nearby.js adds stores. */
const $=i=>document.getElementById(i);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const usd=n=>Number.isFinite(n)?n.toLocaleString('en-US',{style:'currency',currency:'USD',maximumFractionDigits:n>=1000?0:2}):'–';
const pos=v=>{const n=typeof v==='string'?parseFloat(v.replace(/[$,]/g,'')):v;return Number.isFinite(n)&&n>0?n:null};
const day=t=>new Date(t).toLocaleDateString(undefined,{month:'short',day:'numeric',year:'numeric'});
const use=n=>window.claude?.use?window.claude.use(n).catch(()=>null):Promise.resolve(null);
const HOME=window.PCP; // set by shim.js when the app runs on its own server
const CONDS=['Near mint','Lightly played','Moderately played','Heavily played','Damaged','PSA 10','PSA 9','PSA 8','CGC 10','BGS 9.5'];
const VARS=['Normal','Holo','Reverse holo','1st Edition','1st Edition holo','Shadowless','Unlimited','Full art','Promo','Other'];
const opts=(a,v)=>(a.includes(v)||!v?a:[v,...a]).map(x=>`<option${x===v?' selected':''}>${esc(x)}</option>`).join('');
const I=(p)=>`<svg viewBox="0 0 24 24" aria-hidden="true">${p}</svg>`,IC={photo:I('<rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="9" cy="10" r="1.800"/><path d="M4 18l5-4 3 2 4-5 5 6"/>'),find:I('<circle cx="11" cy="11" r="7"/><path d="M16 16l5 5"/>'),many:I('<rect x="3" y="3" width="7" height="8" rx="1.500"/><rect x="14" y="3" width="7" height="8" rx="1.500"/><rect x="3" y="14" width="7" height="8" rx="1.500"/><rect x="14" y="14" width="7" height="8" rx="1.500"/>'),tune:I('<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>'),star:I('<path d="M12 3.500l2.600 5.400 5.900.800-4.300 4.100 1 5.900L12 16.900 6.800 19.700l1-5.900L3.500 9.700l5.900-.800z"/>'),grade:I('<circle cx="12" cy="9" r="6"/><path d="M8.500 14.500L7 22l5-3 5 3-1.500-7.500"/>')};

/* ---------- storage ---------- */
let cards=[],db=null,base='',assets=null,offline=false,cardsLive=false;const chain={};
let booted=false;const boot=(async()=>{const[d,u,a]=await Promise.all([use('db'),use('user'),use('assets')]);assets=a;let id=null;try{id=u&&await u.id()}catch{}
  if(!d||!id){offline=cardsLive=true;say('Not signed in. Cards will be lost when you close this page.');return}
  db=d;base='data/users/'+id;const slow=setTimeout(()=>say('Still loading.'),10000);
  db.collection(base).onSnapshot(s=>{clearTimeout(slow);say('');cards=s.docs.map(x=>({...x.data(),id:x.id}));if(!s.metadata?.fromCache)cardsLive=true;list()},()=>{clearTimeout(slow);say('Your cards could not load. Reopen the app.')})})();
const say=t=>{$('notice').textContent=t;$('notice').hidden=!t};boot.then(()=>booted=true);
let busyW=0;const waitW=[];
async function write(path,data){ // at most four saves at once, one retry
  if(busyW>=4)await new Promise(r=>waitW.push(r));busyW++;
  try{try{await db.doc(path).set(data)}catch(e){if(!/unavailable|exhausted/.test(e?.code))throw e;await new Promise(r=>setTimeout(r,800+Math.random()*900));await db.doc(path).set(data)}}finally{busyW--;waitW.shift()?.()}}
const strip=c=>{const d=JSON.parse(JSON.stringify(c));delete d.id;return d};
async function putMany(L){if(!booted)await boot;cards.push(...L);list();if(!db)return;let bad=0;await Promise.all(L.map(c=>write(base+'/'+c.id,strip(c)).catch(()=>bad++)));if(bad)toast(`${bad} card${bad>1?'s':''} did not save. Try again.`)}
async function put(c){if(!booted)await boot;const i=cards.findIndex(x=>x.id===c.id);if(i<0)cards.push(c);else cards[i]=c;list();if(!db)return;const d=strip(c),p=(chain[c.id]||Promise.resolve()).catch(()=>{}).then(()=>write(base+'/'+c.id,d));chain[c.id]=p;try{await p}catch{toast('That did not save. Try again.')}}
async function drop(c){cards=cards.filter(x=>x.id!==c.id);list();if(db)try{await db.doc(base+'/'+c.id).delete()}catch{cards.push(c);list();return toast('Could not remove that card.')}
  let undone=false;toast(c.name+' removed','Undo',()=>{undone=true;put(c)},()=>{if(!undone&&c.photo&&assets)assets.delete(c.photo).catch(()=>{})})}
let tt,tend;function toast(m,act,fn,end){tend?.();tend=end;clearTimeout(tt);const t=$('toast');t.textContent=m;if(act){const b=document.createElement('button');b.textContent=act;b.onclick=()=>{fn();t.hidden=true;clearTimeout(tt);tend=null};t.append(b)}([$('sheet'),$('dlg')].find(d=>d.open)||document.body).append(t);t.hidden=false;tt=setTimeout(()=>{t.hidden=true;tend?.();tend=null},act?8000:2600)}

/* ---------- prices: live from the server, or typed in ---------- */
let LP={},lpAt=0;
const liveOf=(cid,v)=>{const p=LP[cid];if(!p)return null;if(p[v]!=null)return p[v];const b=String(v||'').split(',')[0];if(p[b]!=null)return p[b];const k=Object.keys(p).filter(x=>x.split(',')[0]===b);if(k.length)return Math.min(...k.map(x=>p[x]));const a=Object.values(p);return a.length===1?a[0]:null}; // a plain "Holo" takes the lowest of its kinds
const slabbed=c=>/^(PSA|CGC|BGS)/.test(c.cond||'');
const val=c=>c.price?.v??(slabbed(c)?null:liveOf(cidOf(c),c.variant));
const mine=v=>({v,manual:true,t:Date.now()});

/* ---------- collection ---------- */
const src=c=>c.photo?HOME?.photo?HOME.photo(c.photo):'/_blob/'+encodeURIComponent(c.photo):c.local||'';
const picURL=cid=>HOME?HOME.pic?HOME.pic(cid):'/img/'+encodeURIComponent(cid):''; // the printed card's own picture
const pic=c=>{const k=K.by.get(cidOf(c));return`<div class="pic">${src(c)?`<img src="${esc(src(c))}" alt="" loading="lazy">`:k?face(k):`<b>${esc(c.name)}</b>`}${c.grade?`<i>${esc(c.grade.overall)}</i>`:''}</div>`};
function list(){if(typeof tally==='function'){tally();snapDay();paint()}
  const n=cards.reduce((a,c)=>a+(c.qty||1),0);$('sum').textContent=usd(cards.reduce((a,c)=>a+(val(c)||0)*(c.qty||1),0));$('count').textContent=n===1?'1 card':n+' cards';$('full').hidden=!cards.length;$('empty').hidden=!!cards.length||!cardsLive;
  const q=$('q').value.trim().toLowerCase(),s=$('sort').value,L=cards.filter(c=>[c.name,c.set,c.number,c.note,c.from].join(' ').toLowerCase().includes(q)).sort((a,b)=>s==='val'?(val(b)||0)-(val(a)||0):s==='name'?a.name.localeCompare(b.name):b.added-a.added);
  $('none').hidden=!!L.length;$('grid').innerHTML=L.map(c=>`<button class="item" data-id="${esc(c.id)}" aria-label="${esc(c.name)}, ${usd(val(c))}">${pic(c)}<strong>${esc(c.name)}${c.qty>1?' ×'+esc(c.qty):''}</strong><span class="num">${usd(val(c))}</span></button>`).join('')}
$('q').oninput=$('sort').onchange=list;$('grid').onclick=e=>{const b=e.target.closest('[data-id]');if(b)detail(b.dataset.id)};

/* ---------- photos ---------- */
const fail=m=>Object.assign(new Error(m),{friendly:m}),oops=e=>e?.friendly||'Something went wrong. Try again.';
const jpg=(cv,q=.9)=>new Promise((y,n)=>cv.toBlob(b=>b?y(b):n(fail('That photo could not be read.')),'image/jpeg',q));
const open=async f=>{if(f instanceof HTMLCanvasElement)return f;try{return await createImageBitmap(f)}catch{throw fail('That photo could not be opened.')}};
const flat=(s,w=860)=>jpg(Engine.canvas(Engine.warp(s.im,s.quad,w,Math.round(w*1.397),[-.012,-.009,1.012,1.009])));   // s = {im, quad}
const flatURL=async(s,w=500)=>URL.createObjectURL(await flat(s,w));
let onpick=null;function pick(cam,fn){onpick=fn;const f=$(cam?'cam':'lib');f.value='';f.click()}
$('cam').onchange=$('lib').onchange=e=>{const f=e.target.files[0];if(f&&onpick)onpick(f)};

/* live camera. Scanning: every frame goes to a worker that knows each card by its picture, and cards pile up in a tray until Done.
   Grading: a card-shaped frame to line up with, and it takes the picture by itself once the card holds still in it. */
let CAM=null;
function frameIn(W,H){const b=$('live').getBoundingClientRect(),k=Math.max(b.width/W,b.height/H)||1,vw=b.width/k,vh=b.height/k,w=Math.min(vw*(CAM?.scan?.56:.68),vh*.58*.716),h=w/.716,x=(W-w)/2,y=(H-h)/2-vh*.03;return{x,y,w,h}} // in picture pixels, whatever part of the picture the screen shows
function lineUp(q,F){ // what to do next, or '' when the card is lined up; q runs clockwise from the top left
  const d=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]),T=d(q[0],q[1]),R=d(q[1],q[2]),B=d(q[2],q[3]),L=d(q[3],q[0]),w=(T+B)/2,h=(L+R)/2,size=Math.sqrt(w*h/(F.w*F.h)),mx=(q[0][0]+q[1][0]+q[2][0]+q[3][0])/4-F.x-F.w/2,my=(q[0][1]+q[1][1]+q[2][1]+q[3][1])/4-F.y-F.h/2;
  if(size<.74)return'Move closer';if(size>1.15)return'Move back';
  const top=Math.atan2(q[1][1]+q[2][1]-q[0][1]-q[3][1],q[1][0]+q[2][0]-q[0][0]-q[3][0]);if(Math.abs(top)>.13)return'Straighten the card';
  if(Math.max(T/B,B/T,L/R,R/L)>1.075||w/h<.66||w/h>.775)return'Hold the phone flat';
  return Math.abs(mx)>F.w*.13||Math.abs(my)>F.h*.11?'Center the card':''}
/* the lens: phones have several, and the wrong one cannot focus on a card */
let LENS=null;
async function openLens(){const md=navigator.mediaDevices,size={width:{ideal:2560},height:{ideal:1440}},ask=v=>md.getUserMedia({audio:false,video:{...size,...v}}),back={facingMode:{ideal:'environment'}};let st=null,was=null;try{was=localStorage.getItem('pcp-lens')}catch{}
  if(was)try{st=await ask({deviceId:{exact:was}})}catch{}
  if(!st){st=await ask(back);try{const L=(await md.enumerateDevices()).filter(d=>d.kind==='videoinput'),b=L.find(d=>/^back (triple|dual wide) camera$/i.test(d.label))||L.find(d=>/camera2? 0, facing back/i.test(d.label)),now=st.getVideoTracks()[0].getSettings().deviceId; // iPhone: the one that switches to close-up by itself. Android: the main one
    if(b&&b.deviceId&&b.deviceId!==now){st.getTracks().forEach(t=>t.stop());try{st=await ask({deviceId:{exact:b.deviceId}})}catch{st=await ask(back)}}const id=st.getVideoTracks()[0].getSettings().deviceId;if(b&&id===b.deviceId)localStorage.setItem('pcp-lens',id)}catch{if(!st.active)st=await ask(back)}}
  const t=st.getVideoTracks()[0],can=t.getCapabilities?.()||{},z=can.zoom;LENS={t,can,set:{},at:0};if(can.focusMode?.includes?.('continuous'))LENS.set.focusMode='continuous';if(z&&z.max>=2)LENS.set.zoom=z.min<1?1:Math.min(z.max,z.min*1.5);await lens();return st} // a little zoom lets you hold the phone further away, where it can focus
const lens=(o={})=>LENS?LENS.t.applyConstraints({advanced:Object.entries({...LENS.set,...o}).map(([k,v])=>({[k]:v}))}).catch(()=>{}):null;
async function refocus(x=.5,y=.5){const l=LENS;if(!l||Date.now()-l.at<1200)return;l.at=Date.now();if(l.can.focusMode?.includes?.('single-shot')){await lens({pointsOfInterest:[{x,y}],focusMode:'single-shot'});setTimeout(()=>LENS===l&&lens(),1100)}else if(l.set.zoom){await lens({zoom:l.set.zoom*1.08});setTimeout(()=>LENS===l&&lens(),180)}}

let EYES=null;const eyes=()=>{if(!EYES){EYES=new Worker('scan-worker.js');EYES.onmessage=e=>sawFrame(e.data);EYES.onerror=()=>{EYES=null}}return EYES};
async function camera(fn,scanning){if(!navigator.mediaDevices?.getUserMedia||!HOME)return pick(1,fn);const me=CAM={fn,scan:!!scanning,rows:[],id:0,hold:document.createElement('canvas'),small:document.createElement('canvas'),last:null,still:0,prev:null,run:0,since:Date.now(),blank:0};
  const v=$('vid');$('vhint').textContent='';$('vsvg').innerHTML='';tray();$('live').showModal();let st;try{st=await openLens()}catch{if(CAM===me)stopCam();return pick(1,fn)}if(CAM!==me)return st.getTracks().forEach(t=>t.stop());
  me.st=st;v.srcObject=st;$('torch').hidden=!LENS.can.torch;try{eyes()}catch{}if(scanning)me.ready=Promise.all([Engine.cards(),Engine.looks(),catalog()]).catch(()=>{});await v.play().catch(()=>{});nextFrame(me)}
function stopCam(){CAM?.st?.getTracks().forEach(t=>t.stop());CAM=LENS=null;$('vid').srcObject=null;if($('live').open)$('live').close()}
function nextFrame(me){if(CAM!==me)return;const v=$('vid'),W=v.videoWidth,H=v.videoHeight;if(!W||!EYES||me.pause)return setTimeout(nextFrame,60,me);
  const h=me.hold,c=me.small,k=720/Math.max(W,H);if(h.width!==W||h.height!==H){h.width=W;h.height=H;c.width=Math.round(W*k);c.height=Math.round(H*k)}h.getContext('2d').drawImage(v,0,0);const g=c.getContext('2d',{willReadFrequently:true});g.drawImage(h,0,0,c.width,c.height);
  const im=g.getImageData(0,0,c.width,c.height),F=frameIn(c.width,c.height);me.sent=Date.now();EYES.postMessage({id:++me.id,mode:me.scan?'scan':'side',im:{width:im.width,height:im.height,data:im.data},frame:[[F.x,F.y],[F.x+F.w,F.y],[F.x+F.w,F.y+F.h],[F.x,F.y+F.h]]},[im.data.buffer]);
  clearTimeout(me.dog);me.dog=setTimeout(()=>{if(CAM===me&&me.id&&Date.now()-me.sent>4000)nextFrame(me)},4200)}
const hint=t=>{if($('vhint').textContent!==t)$('vhint').textContent=t};
function sawFrame(r){const me=CAM;if(!me||r.id!==me.id)return;const W=me.small.width,H=me.small.height,F=frameIn(W,H),q=r.quad;
  if(!me.scan){const say=q?lineUp(q,F):'Fit the card in the frame';let d=1;if(q&&me.last)d=Math.max(...q.map((p,i)=>Math.hypot(p[0]-me.last[i][0],p[1]-me.last[i][1])))/W;me.ok=!say;me.still=me.ok&&d<.018?me.still+1:0;me.last=q;drawCam(W,H,q,me.ok,me.still>0);const t=say||'Hold still';if(!say||t===me.next||!$('vhint').textContent)hint(t);me.next=t;if(me.still>=3)return shoot();return requestAnimationFrame(()=>nextFrame(me))}
  const now=Date.now(),h=r.hit;drawCam(W,H,q,!!h,!!h);
  if(h){me.since=now;me.run=h.i===me.prev?me.run+1:1;me.prev=h.i;if(h.sure||me.run>1)got(me,h,now)}else{me.run=0;me.prev=null;me.blank++;
    const wide=q?Math.sqrt(Math.abs(q.reduce((a,p,i)=>a+p[0]*q[(i+1)%4][1]-q[(i+1)%4][0]*p[1],0))/2/1.4)/(F.w/.56):0,t=now-me.since;
    if(!r.ready)hint('Getting ready');else if(!q)t>900&&hint(me.rows.length?'Next card':'Fit the card in the frame');else if(wide>.9)hint('Move back');else if(t>4500)hint('Tap the button to read it');else if(t>1200){hint('Hold still');refocus((q[0][0]+q[2][0])/2/W,(q[0][1]+q[2][1])/2/H)}if(!q&&t>4500)me.since=now-1000}
  requestAnimationFrame(()=>nextFrame(me))}
/* a card was recognised in the frame we are holding */
function cut(me,q,i){const z=me.hold.width/me.small.width,Q=q.map(p=>[p[0]*z,p[1]*z]),xs=Q.map(p=>p[0]),ys=Q.map(p=>p[1]),m=(Math.max(...xs)-Math.min(...xs))*.2,x=Math.max(0,Math.min(...xs)-m|0),y=Math.max(0,Math.min(...ys)-m|0),w=Math.min(me.hold.width-x,Math.max(...xs)-x+m|0),h=Math.min(me.hold.height-y,Math.max(...ys)-y+m|0),im=me.hold.getContext('2d').getImageData(x,y,w,h);return{im,quad:Engine.edge(im,Q.map(p=>[p[0]-x,p[1]-y]),i,1),ok:true}}
function got(me,h,now){const l=me.rows.at(-1),cid=me.cid?.(h.i);if(!cid){if(!me.asked){me.asked=1;me.ready.then(()=>{me.cid=i=>Engine.card(i).cid})}return hint('Getting ready')}
  if(l&&l.all.has(cid)&&!(now-l.at>1500&&me.blank>3)){l.at=now;me.blank=0;hint('');if(l.conf!=='high'&&!l.busy&&l.tries<3)number(l,cut(me,h.quad,h.i));return}
  me.blank=0;hint('');addRow(me,cut(me,h.quad,h.i),Engine.prints(h.i),now)}
function addRow(me,raw,list,now=Date.now(),conf){const o=me.rows.at(-1),r={raw,list,all:new Set(list.map(c=>c.cid)),pick:0,c:list[0],v:list[0].variant,conf:conf||(list.length>1?'medium':'high'),on:true,at:now,tries:0,url:''};me.rows.push(r);navigator.vibrate?.(25);
  r.done=flat(raw,500).then(b=>{r.blob=b;r.url=URL.createObjectURL(b);if(CAM===me)tray()});tray();if(r.conf!=='high')number(r,raw);if(o)o.done.then(()=>{o.raw=null})}
let reading=Promise.resolve();
function number(r,raw){r.busy=true;r.tries++;reading=reading.then(async()=>{try{await Engine.load();const t=await Engine.tell(raw.im,raw.quad,r.list);if(t&&!r.touched){r.list=[t,...r.list.filter(c=>c.cid!==t.cid)];r.pick=0;r.c=t;r.v=t.variant;r.conf='high';if(CAM?.rows.at(-1)===r)tray();else if(D.row===r&&D.step==='done')setD({alts:r.list,conf:'high',...(r.list.some(c=>c.cid===D.info.cid)&&D.info.cid!==t.cid?{info:fresh(t)}:{})});else if(D.step==='sweep'&&SW?.rows.includes(r))scan()}}catch{}r.busy=false})}
function tray(){const R=CAM?.rows||[],r=R.at(-1);$('cdone').hidden=!R.length;$('cdone').textContent=`Done ${R.length}`;$('tray').hidden=!r;if(!r)return;const p=liveOf(r.c.cid,r.v);$('tray').innerHTML=`${r.url?`<img src="${r.url}" alt="">`:'<i></i>'}<div><b>${esc(r.c.name)}</b><small>${esc(r.c.set)} ${esc(r.c.number)}</small></div><span class="num">${p?usd(p):''}</span><button id="tundo" aria-label="Remove">×</button>`;$('tundo').onclick=()=>{const l=CAM.rows.pop();CAM.prev=null;if(l)CAM.pause=true;setTimeout(()=>{if(CAM)CAM.pause=false},1500);tray()}}
function finish(){const R=CAM?.rows||[];stopCam();if(!R.length)return;const r=R[0];ac?.abort();ac=null;if(R.length===1&&r.raw)D={step:'done',raw:r.raw,url:r.url,alts:r.list,conf:r.conf,info:fresh(r.c),row:r},r.done.then(()=>{if(D.row===r&&!D.url)setD({url:r.url})});else{SW={busy:false,rows:R,url:''};D={step:'sweep'};R.forEach(x=>x.done.then(()=>{if(D.step==='sweep')scan()}))}scan()}
async function still(t){if(!t||typeof ImageCapture!=='function')return null;try{const b=await Promise.race([new ImageCapture(t).takePhoto(),new Promise(r=>setTimeout(r,2500))]);if(!b)return null;const m=await createImageBitmap(b),v=$('vid');return m.width*m.height>v.videoWidth*v.videoHeight*1.3&&Engine.find(m,900).ok?m:null}catch{return null}}
async function shoot(){const v=$('vid'),c=document.createElement('canvas'),me=CAM;let x=0,y=0,w=v.videoWidth,h=v.videoHeight;if(!w)return;
  if(me.ok){const F=frameIn(w,h),m=F.w*.3;x=Math.max(0,F.x-m|0);y=Math.max(0,F.y-m|0);w=Math.min(w-x,F.w+m*2|0);h=Math.min(h-y,F.h+m*2|0)} // lined up: keep just the card and a margin, so more of the detail goes to the card
  c.width=w;c.height=h;c.getContext('2d').drawImage(v,x,y,w,h,0,0,w,h);if(!me.scan){me.pause=true;hint('Hold still');const s=await still(LENS?.t);if(CAM!==me)return;const f=me.fn;stopCam();return f(s||c)}if(!me.rows.length){const f=me.fn;stopCam();return f(c)}
  me.pause=true;hint('Reading');try{const r=await Engine.scan(c);await me.ready;if(CAM===me){if(r.m.list.length&&r.m.list[0].score>=3.5)addRow(me,{im:r.im,quad:r.quad,ok:r.ok},r.m.list,Date.now(),r.m.confidence);else hint("Couldn't read that card")}}catch{if(CAM===me)hint("Couldn't read that card")}me.pause=false;me.since=Date.now()}
function drawCam(W,H,q,ok,lock){const F=frameIn(W,H),r=F.w*.045,a=F.w*.13,X=F.x+F.w,Y=F.y+F.h,s=$('vsvg');s.setAttribute('viewBox',`0 0 ${W} ${H}`);
  const box=`M${F.x+r} ${F.y}H${X-r}a${r} ${r} 0 0 1 ${r} ${r}V${Y-r}a${r} ${r} 0 0 1 ${-r} ${r}H${F.x+r}a${r} ${r} 0 0 1 ${-r} ${-r}V${F.y+r}a${r} ${r} 0 0 1 ${r} ${-r}z`;
  const brk=`M${F.x} ${F.y+a}V${F.y+r}a${r} ${r} 0 0 1 ${r} ${-r}H${F.x+a}M${X-a} ${F.y}H${X-r}a${r} ${r} 0 0 1 ${r} ${r}V${F.y+a}M${X} ${Y-a}V${Y-r}a${r} ${r} 0 0 1 ${-r} ${r}H${X-a}M${F.x+a} ${Y}H${F.x+r}a${r} ${r} 0 0 1 ${-r} ${-r}V${Y-a}`;
  s.innerHTML=`${CAM?.scan?'':`<path class="shade" d="M0 0H${W}V${H}H0z${box}"/>`}${q&&(CAM?.scan||!ok)?`<polygon points="${q.map(p=>p.join()).join(' ')}" class="${ok?'lock':''}" style="stroke-width:${F.w*.012}"/>`:''}<path class="brk${ok?' lock':''}" d="${brk}" stroke-width="${F.w*(lock?.03:.02)}"/>`}
$('snap').onclick=()=>CAM&&!CAM.pause&&shoot();$('camx').onclick=()=>CAM?.rows.length?finish():stopCam();$('cdone').onclick=finish;$('torch').onclick=()=>{if(!LENS)return;LENS.set.torch=!LENS.set.torch;$('torch').setAttribute('aria-pressed',LENS.set.torch);lens()};$('vsvg').onclick=e=>{const b=$('live').getBoundingClientRect();if(LENS)LENS.at=0;refocus(e.clientX/b.width,e.clientY/b.height)};$('live').addEventListener('cancel',e=>{if(CAM?.rows.length){e.preventDefault();finish()}});$('live').addEventListener('close',()=>CAM&&stopCam());

/* corner adjuster */
let A=null;
async function adjust(s,done){const u=URL.createObjectURL(await jpg(Engine.canvas(s.im),.8));A={s,q:s.quad.map(p=>[...p]),done,i:-1};$('aimg').src=u;await $('aimg').decode().catch(()=>{});$('asvg').setAttribute('viewBox',`0 0 ${s.im.width} ${s.im.height}`);aDraw();$('adj').showModal()}
function aDraw(){const r=A.s.im.width/28;$('asvg').innerHTML=`<polygon points="${A.q.map(p=>p.join()).join(' ')}" fill="none" stroke="#ffd447" stroke-width="${r/6}"/>`+A.q.map((p,i)=>`<circle data-i="${i}" cx="${p[0]}" cy="${p[1]}" r="${r}" stroke-width="${r/6}"/>`).join('')}
const aPt=e=>{const b=$('asvg').getBoundingClientRect(),w=A.s.im.width,h=A.s.im.height;return[Math.min(w,Math.max(0,(e.clientX-b.left)/b.width*w)),Math.min(h,Math.max(0,(e.clientY-b.top)/b.height*h))]};
$('abox').onpointerdown=e=>{if(!A)return;const p=aPt(e);let b=1e18;A.q.forEach((q,i)=>{const d=(q[0]-p[0])**2+(q[1]-p[1])**2;if(d<b){b=d;A.i=i}});A.off=[A.q[A.i][0]-p[0],A.q[A.i][1]-p[1]];$('abox').setPointerCapture(e.pointerId)};
$('abox').onpointermove=e=>{if(!A||A.i<0)return;const p=aPt(e),q=A.q[A.i]=[p[0]+A.off[0],p[1]+A.off[1]];aDraw();const L=$('loupe'),g=L.getContext('2d'),z=A.s.im.width/14,k=$('aimg').naturalWidth/A.s.im.width;L.hidden=false;L.style.left=q[0]<A.s.im.width/2?'auto':'6px';L.style.right=q[0]<A.s.im.width/2?'6px':'auto';g.fillStyle='#000';g.fillRect(0,0,112,112);g.drawImage($('aimg'),(q[0]-z/2)*k,(q[1]-z/2)*k,z*k,z*k,0,0,112,112);g.strokeStyle='#ffd447';g.beginPath();g.moveTo(56,40);g.lineTo(56,72);g.moveTo(40,56);g.lineTo(72,56);g.stroke()};
$('abox').onpointerup=$('abox').onpointercancel=()=>{if(A)A.i=-1;$('loupe').hidden=true};
$('acancel').onclick=()=>$('adj').close();$('adone').onclick=()=>{const a=A;$('adj').close();a.done(a.q)};

/* ---------- scan ---------- */
let D={step:'start'},ac=null,found=[],prog=0;
const setD=o=>{D={...D,...o};scan()};
const fields=(c,p)=>`<label>Name<input id="${p}name" value="${esc(c.name)}" required maxlength="80"></label><div class="two"><label>Set<input id="${p}set" value="${esc(c.set)}" maxlength="80"></label><label>Number<input id="${p}number" value="${esc(c.number)}" maxlength="20"></label><label>Variant<select id="${p}variant">${opts([...new Set([...(K.by.get(c.cid)?.vars||[]),...VARS])],c.variant)}</select></label><label>Condition<select id="${p}cond">${opts(CONDS,c.cond||'Near mint')}</select></label></div>`;
const read=p=>Object.fromEntries(['name','set','number','variant','cond'].map(k=>[k,$(p+k).value.trim()]));
function links(c){const e=encodeURIComponent,v=['Normal','Holo','Other'].includes(c.variant)?'':c.variant,g=slabbed(c)?c.cond:'',n=[c.name,c.set,String(c.number||'').split('/')[0]].filter(Boolean).join(' ');
  return`<div class="links">${[['TCGplayer','https://www.tcgplayer.com/search/pokemon/product?productLineName=pokemon&q='+e(n)],['eBay sold','https://www.ebay.com/sch/i.html?LH_Sold=1&LH_Complete=1&_nkw='+e(['pokemon',c.name,c.set,c.number,v,g].filter(Boolean).join(' '))],['PriceCharting','https://www.pricecharting.com/search-products?type=prices&q='+e('pokemon '+n)]].map(([t,u])=>`<a href="${esc(u)}" target="_blank" rel="noopener">${t}</a>`).join('')}</div>`}
const row=(c,i,on)=>`<button type="button" data-pick="${i}" aria-pressed="${!!on}">${esc(c.name)}<span>${esc([c.set,c.number].filter(Boolean).join(' · '))}</span></button>`;
function scan(){
  const el=$('scan'),d=D,c=d.info||{},err=d.err?`<p class="err" role="alert">${esc(d.err)}</p>`:'',im=d.url?`<img src="${d.url}" alt="Your card photo">`:'';
  if(d.step==='sweep')el.innerHTML=sweepHTML();
  else if(d.step==='start')el.innerHTML=`<button class="frame" data-a="cam" aria-label="Scan a card">${im||I('<path d="M3 8V5a2 2 0 012-2h3M16 3h3a2 2 0 012 2v3M21 16v3a2 2 0 01-2 2h-3M8 21H5a2 2 0 01-2-2v-3M7 12h10"/>')}</button>${err}<button class="go" data-a="cam">Scan</button><div class="ics"><button data-a="lib">${IC.photo}Photo</button><button data-a="many">${IC.many}Page</button><button data-a="find">${IC.find}Search</button></div>${d.raw?'<button class="txt" data-a="line">Line up corners</button>':''}`;
  else if(d.step==='busy')el.innerHTML=`<div class="frame busy">${im}</div><p class="soft" role="status" style="text-align:center">${esc(d.msg)}</p>${d.prog!=null?`<div class="prog"><i id="pg" style="width:${d.prog*100}%"></i></div>`:''}<button class="txt" data-a="stop">Cancel</button>`;
  else if(d.step==='find')el.innerHTML=`<input id="fq" type="search" placeholder="Name, set or number" aria-label="Search all cards" autocomplete="off"><div class="pick" id="fr" hidden></div><p class="soft" id="fn"></p><div class="row"><button class="txt" data-a="edit">Type it in</button><button class="txt" data-a="${c.name?'back':'new'}">Cancel</button></div>`;
  else if(d.step==='edit')el.innerHTML=`<form class="stage" style="width:100%">${fields(c,'e-')}<button class="go">Done</button><button type="button" class="txt" data-a="${c.name?'back':'new'}">Cancel</button></form>`;
  else{const k=K.by.get(c.cid),v=d.price?.v??liveOf(c.cid,c.variant),own=k?qty(k):0;el.innerHTML=`<div class="frame done">${im||(k?face(k):'')}</div><div class="ttl"><h2>${esc(c.name)}</h2><p class="soft">${esc([c.set,c.number].filter(Boolean).join(' · '))}${own?`, own ${own}`:''}</p></div>
    ${d.conf&&d.conf!=='high'?'<p class="err">Not sure about this one. Check it below.</p>':''}${err}
    ${HOME||v?`<button class="amt num" data-a="setval">${v?usd(v):'Add value'}</button>`:'<button class="txt" data-a="setval">Add value</button>'}
    ${k&&k.vars.length>1?`<div class="chips mid">${k.vars.slice(0,6).map(v=>`<button data-v="${esc(v)}" aria-pressed="${v===c.variant}">${esc(v)}</button>`).join('')}</div>`:''}
    <button class="go" data-a="add"${d.saving?' disabled':''}>${d.saving?'Saving':'Add'}</button>
    ${d.conf!=='high'&&d.alts?.length>1?`<div class="pick">${d.alts.slice(0,5).map((a,i)=>row(a,i,a.cid===c.cid)).join('')}</div>`:''}
    <div class="ics"><button data-a="grade">${IC.grade}${d.grade?d.grade.overall:'Grade'}</button><button data-a="${d.conf==='high'&&d.alts?.length>1?'alts':'find'}">${IC.find}Wrong card</button><button data-a="cam">${IC.photo}Rescan</button></div>`}
}
const warm=()=>{Engine.cards().catch(()=>{});if(HOME)try{eyes()}catch{}},fresh=i=>({...i,cond:'Near mint',score:undefined});
async function imgData(u){const b=await createImageBitmap(await(await fetch(u)).blob());return Engine.pixels(b,400)}
async function settle(raw,m){ // close call between printings: compare the photo with each printing's picture
  if(!HOME||m.confidence==='high'||m.list.length<2)return m;const L=await Promise.all(m.list.slice(0,8).map(async c=>{try{return{...c,look:Engine.alike(raw.im,raw.quad,await imgData(picURL(c.cid)))}}catch{return{...c,look:0}}}));if(!L.some(c=>c.look))return m;
  const s=c=>c.score+c.look*6;L.sort((a,b)=>s(b)-s(a));return{list:L,confidence:L[0].look>.72&&L[0].look-Math.max(...L.slice(1).map(c=>c.look))>.1?'high':m.confidence}}
async function doScan(file,o={}){
  ac?.abort();ac=new AbortController();const me=ac;D={step:'busy',msg:'Looking',prog:null,grade:o.grade};scan();
  try{const bmp=o.raw?null:await open(file);if(ac!==me)return;setD({url:o.raw?await flatURL(o.raw):URL.createObjectURL(file instanceof HTMLCanvasElement?await jpg(file,.8):file)});
    await new Promise(r=>setTimeout(r,30));const get=v=>{prog=v;if(ac===me&&D.prog==null&&v<1)setD({msg:'Getting ready',prog:v});if(ac===me&&$('pg'))$('pg').style.width=v*100+'%'};
    let r;try{if(o.raw){await Engine.load(get);r={im:o.raw.im,quad:o.raw.quad,ok:true,m:Engine.match(await Engine.read(o.raw.im,o.raw.quad,true))}}else r=await Engine.scan(bmp,()=>ac===me&&setD({msg:'Looking closer',prog:null}),get)}catch(e){console.warn(e);throw fail('The scanner could not start. Check your connection.')}if(ac!==me)return;
    const raw={im:r.im,quad:r.quad,ok:r.ok},url=await flatURL(raw);await catalog();const m=r.seen?r.m:await settle(raw,r.m),l=m.list;if(ac!==me)return;
    if(!l.length||m.confidence==='low'&&l[0].score<3.5)return setD({step:'start',raw,url,err:"Couldn't read that card. Try more light."});
    setD({step:'done',raw,url,alts:l,conf:m.confidence,info:fresh(l[0])})}catch(e){if(ac===me)setD({step:'start',err:oops(e)})}}
async function add(){if(D.saving)return;setD({saving:true});await boot;const d=D;let photo=null;if(d.raw&&assets)try{photo=(await assets.upload(await flat(d.raw))).id}catch{toast('Saved without its photo.')}
  const{note,score,look,...info}=d.info,c={id:Date.now().toString(36)+Math.random().toString(36).slice(2,7),...info,qty:1,paid:null,added:Date.now(),price:d.price||null,hist:[],grade:d.grade||null,photo};if(!photo&&d.url&&offline)c.local=d.url;
  put(c);log(`Added ${c.name}`);D={step:'start'};scan();toast(c.name+' added')}
const same=(o,v)=>{const n={...o,...v};if(['name','set','number'].some(k=>(o?.[k]||'')!==(v[k]||''))){delete n.cid;const c=cidOf(n);if(c)n.cid=c}return n}; // keeps the link to the card list honest after edits
const askVal=(c,v,fn)=>{sheetHTML(`<h2>${esc(c.name)}</h2>${links(c)}<form id="vform" class="setval"><label>Value ($)<input id="s-val" inputmode="decimal" value="${esc(v??'')}" placeholder="0.00"></label><button class="go">Save</button></form>${v&&HOME?'<button class="txt" id="vlive">Use the live price</button>':''}`);$('vform').onsubmit=e=>{e.preventDefault();const n=pos($('s-val').value);$('sheet').close();fn(n?mine(n):null)};if($('vlive'))$('vlive').onclick=()=>{$('sheet').close();fn(null)}};
$('scan').addEventListener('submit',e=>{e.preventDefault();const v=read('e-');if(v.name)setD({step:'done',conf:'high',err:'',info:same(D.info,v),price:null})});
let ft;$('scan').addEventListener('input',e=>{if(e.target.id!=='fq')return;clearTimeout(ft);const q=e.target.value;ft=setTimeout(async()=>{try{found=await Engine.search(q)}catch{$('fn').textContent='The card list could not load.';return}const r=$('fr');if(!r||$('fq').value!==q)return;r.hidden=!found.length;r.innerHTML=found.map((c,i)=>row(c,i)).join('');$('fn').textContent=!found.length&&q.trim()?'No cards found.':''},180)});
$('scan').onclick=e=>{const vv=e.target.closest('[data-v]')?.dataset.v;if(vv)return setD({info:{...D.info,variant:vv}});const k=e.target.closest('[data-pick]')?.dataset.pick;if(k!=null){const c=D.step==='find'?found[k]:D.alts[k];return setD({step:'done',info:fresh(c),conf:'high',price:null,err:''})}
  const a=e.target.closest('[data-a]')?.dataset.a;if(!a)return;({cam:()=>{warm();camera(doScan,true)},lib:()=>{warm();pick(0,doScan)},many:()=>{warm();sweepAsk()},find:()=>{Engine.cards().catch(()=>{});setD({step:'find',err:''});$('fq').focus()},alts:()=>setD({conf:'pick'}),
  stop:()=>{ac?.abort();ac=null;D={step:'start'};scan()},line:()=>adjust(D.raw,q=>doScan(null,{raw:{im:D.raw.im,quad:q},grade:D.grade})),edit:()=>setD({step:'edit',err:''}),back:()=>setD({step:'done'}),setval:()=>askVal(D.info,D.price?.v,p=>setD({price:p})),add,swstop:()=>{ac?.abort();ac=null;D={step:'start'};scan()},swadd:sweepAdd,new:()=>{D={step:'start'};scan()},
  grade:()=>{G={front:D.raw,fu:D.raw?D.url:'',draft:true,name:D.info.name,cid:D.info.cid};if(G.front)runGrade();else grade();go('grade')}})[a]?.()};

/* ---------- grader ---------- */
let G={};const setG=o=>{G={...G,...o};grade()},PARTS=['centering','corners','edges','surface'];
// the measured card: border lines (they can be dragged) and a ring on every mark. r.at is where the card lies in the picture
const LN=['left','right','top','bottom'],lineAt=(i,v,A)=>{const a=i<2?A[2]-A[0]:A[3]-A[1],o=[A[0],1-A[2],A[1],1-A[3]][i];return(o+v*a)*100};
/* every mark worth looking at, with its place and a name. Specks close together along one edge count as one */
function spots(r,back){const S=r.raw?.[back?'B':'F'],hits=S?S.hits.map(h=>({x:+h[0],y:+h[1]})):back?[]:(r.marks||[]).filter(m=>m.k==='wear'),surf=S?S.surf?.marks||[]:back?[]:(r.marks||[]).filter(m=>m.k!=='wear'),o=[],E=[[],[],[],[]];
  for(const h of hits){const l=h.x<.06,q=h.x>.94,t=h.y<.045,b=h.y>.955;if((l||q)&&(t||b))o.push({k:'wear',x:h.x,y:h.y,w:.1,h:.07,t:`${t?'Top':'Bottom'} ${l?'left':'right'} corner`,s:3});else E[l?0:q?1:h.y<.5?2:3].push(h)}
  E.forEach((L,e)=>{if(!L.length)return;const c=e<2?'y':'x',gap=e<2?.05:.07,P=[];L.sort((a,b)=>a[c]-b[c]);for(const h of L){const g=P.at(-1);if(g&&h[c]-g.b<=gap){g.b=h[c];g.n++}else P.push({a:h[c],b:h[c],n:1,h})}
    const pts=P.map(g=>{const v=(g.a+g.b)/2,d=g.b-g.a;return{x:e<2?g.h.x:v,y:e<2?v:g.h.y,w:e<2?.055:d+.055,h:e<2?d+.04:.04,n:g.n}}).sort((a,b)=>b.n-a.n),q=pts[0];o.push({k:'wear',...q,pts,t:['Left','Right','Top','Bottom'][e]+' edge'+(P.length>1?`, ${P.length} places`:''),s:1+L.length/4})});
  for(const m of surf){const d=(+m.mm||0)/63,c=Math.abs(Math.cos(+m.a||0)),z=Math.abs(Math.sin(+m.a||0)),st=m.k==='stain';o.push({k:m.k,x:+m.x,y:+m.y,w:st?d+.05:d*c+.05,h:(st?d+.05:d*z+.05)/1.397,mm:+m.mm,a:st?0:+m.a||0,t:m.k==='crease'?'Crease':`${st?'Spot':'Scratch'}, ${Math.max(1,Math.round(+m.mm))} mm`,s:m.k==='crease'?9:1+(+m.mm)/12})}
  return o.sort((a,b)=>b.s-a.s).slice(0,12)}
const ringOf=(m,X,Y)=>m.pts?m.pts.map(p=>ringOf({k:'wear',x:p.x,y:p.y,w:p.w,h:p.h},X,Y)).join(''):m.k==='wear'||m.k==='stain'?`<ellipse class="${esc(m.k)}" cx="${X(m.x)}" cy="${Y(m.y)}" rx="${Math.max(9,m.w*125)}" ry="${Math.max(9,m.h*174)}"/>`:`<ellipse class="${esc(m.k)}" cx="${X(m.x)}" cy="${Y(m.y)}" rx="${Math.max(10,m.mm/63*125+5)}" ry="8" transform="rotate(${m.a*57.3} ${X(m.x)} ${Y(m.y)})"/>`;
/* the measured card. Border lines can be dragged; numbers match the close-ups below, and tapping either one zooms in */
const cent=(r,u,live,L,n0,back)=>{const A=back?FLAT:r.at||[0,0,1,1],fx=x=>A[0]+x*(A[2]-A[0]),fy=y=>A[1]+y*(A[3]-A[1]);return`<div class="cent${live?' live':''}"><div class="zm"><img src="${esc(u)}" alt="${back?'Back':'Front'} with its marks"><svg viewBox="0 0 250 349" preserveAspectRatio="none">${L.map(m=>ringOf(m,x=>fx(x)*250,y=>fy(y)*349)).join('')}</svg>${L.map((m,i)=>`<b class="${esc(m.k)}" data-m="${n0+i}" style="left:${Math.max(6,Math.min(94,(fx(m.x)+(m.x<.5?1:-1)*(Math.min(m.w,.2)/2+.05))*100))}%;top:${Math.max(4,Math.min(96,fy(m.y)*100))}%">${n0+i+1}</b>`).join('')}</div>${back?'':r.lines.map((v,i)=>v!=null||live?`<i data-ln="${i}" class="${v==null?'q':''}" style="${LN[i]}:${lineAt(i,v==null?.05:+v,A)}%;${i<2?'top:0;bottom:0;width:2px':'left:0;right:0;height:2px'}"></i>`:'').join('')}</div>`};
const FLAT=[.0117,.0088,.9883,.9912];
const near=(m,n,u,A,back)=>{const x=A[0]+m.x*(A[2]-A[0]),y=A[1]+m.y*(A[3]-A[1]),Z=m.k==='wear'?5.5:Math.max(1.3,Math.min(4.6,.8/Math.max(m.w,m.h*1.397,.01))),K=Z*1.397,ps=(p,z)=>Math.max(0,Math.min(1,(p*z-.5)/(z-1))),px=ps(x,Z),py=ps(y,K),cx=x*Z-px*(Z-1),cy=y*K-py*(K-1);
  return`<button data-m="${n}" data-z="${[x,y,Math.max(1.5,Math.min(3.6,.62/Math.max(m.w,m.h)))].map(v=>+v.toFixed(3))}"><span style="background-image:url('${esc(u)}');background-size:${Z*100}% ${K*100}%;background-position:${px*100}% ${py*100}%"><svg viewBox="0 0 100 100">${m.k==='wear'?'':ringOf({...m,w:m.w*Z*.8,h:m.h*K*.574,mm:m.mm*Z*.8},()=>cx*100,()=>cy*100)}</svg><b class="${esc(m.k)}">${n+1}</b></span>${back?'Back: '+esc(m.t.toLowerCase()):esc(m.t)}</button>`};
const report=(r,u,live,bu)=>{const f=spots(r),b=bu?spots(r,true):[];return`<div class="slab"><div class="lab"><p class="num">${esc(r.overall)}</p><p>${esc(r.low)}–${esc(r.high)}<br>${esc(r.confidence)} confidence</p></div><div class="sub">
  ${u&&r.lines?cent(r,u,live,f,0):''}${b.length?cent(r,bu,false,b,f.length,true):''}
  ${u&&f.length+b.length?`<div class="mks">${f.map((m,i)=>near(m,i,u,r.at||[0,0,1,1])).join('')}${b.map((m,i)=>near(m,f.length+i,bu,FLAT,true)).join('')}</div>`:''}
  ${PARTS.map(k=>`<div><h3><span>${k[0].toUpperCase()+k.slice(1)}${r[k].note?` <small>${esc(r[k].note)}</small>`:''}</span><span class="num">${r[k].score==null?'–':esc(r[k].score)}</span></h3><div class="bar"><i style="width:${(+r[k].score||0)*10}%"></i></div></div>`).join('')}
  ${r.defects?.length&&!(u&&f.length+b.length)?`<p class="soft">Wear: ${esc(r.defects.join(', '))}</p>`:''}</div></div>${r.warn?`<p class="err">${esc(r.warn)}</p>`:''}<p class="soft">An estimate, not an official grade.</p>`};
/* tap a number or a close-up: the card zooms to that spot. Tap the card to go back */
document.addEventListener('click',e=>{const t=e.target.closest('[data-m]'),out=e.target.closest('.cent.z');if(!t&&!out)return;const box=(t||out).closest('.slab'),was=box.querySelector('.cent.z');if(was){was.classList.remove('z');was.firstChild.style.transform=''}
  if(!t||was&&was.dataset.on===t.dataset.m&&out)return;const n=t.dataset.m,c=box.querySelector(`.cent b[data-m="${n}"]`)?.closest('.cent'),z=box.querySelector(`.mks [data-m="${n}"]`)?.dataset.z?.split(',').map(Number);if(!c||!z)return;const[x,y,k]=z,sh=v=>Math.max(1-k,Math.min(0,.5-v*k))*100;c.dataset.on=n;c.classList.add('z');c.firstChild.style.transform=`translate(${sh(x)}%,${sh(y)}%) scale(${k})`;c.scrollIntoView({block:'nearest',behavior:'smooth'})});
function grade(){const g=G,err=g.err?`<p class="err" role="alert">${esc(g.err)}</p>`:'',slot=(k,u,t)=>`<div><button class="frame slot" data-s="${k}" aria-label="${t} photo">${u?`<img src="${esc(u)}" alt="${t}">`:`<span>${t}</span>`}</button>${g[k]?`<button class="txt" data-l="${k}" style="width:100%">Corners</button>`:''}</div>`;
  $('grade').innerHTML=`<div class="crumb"><button data-a="leave" aria-label="Back">‹</button><div><h2>${esc(g.name||'Grade')}</h2></div></div>${g.busy?'<p class="soft" role="status">Measuring…</p>':g.res?report(g.res,g.fu,true,g.bu):''}<div class="slots">${slot('front',g.fu,'Front')}${slot('back',g.bu,'Back')}</div>${err}`}
let GW=null,gq=0;const waits=new Map();
function measure(front,back,ref){const slim=s=>s&&{im:{width:s.im.width,height:s.im.height,data:s.im.data},quad:s.quad},here=()=>({F:Grader.side(front.im,front.quad,ref),B:back?Grader.side(back.im,back.quad,null):null});
  try{if(!GW){GW=new Worker('grade-worker.js');GW.onmessage=e=>{const w=waits.get(e.data.id);waits.delete(e.data.id);if(w)e.data.err?w[1](Error(e.data.err)):w[0](e.data)};GW.onerror=()=>{GW=0;for(const w of waits.values())w[1](Error('worker'));waits.clear()}}return new Promise((y,n)=>{const id=++gq;waits.set(id,[y,n]);GW.postMessage({id,front:slim(front),back:slim(back),ref:ref&&{width:ref.width,height:ref.height,data:ref.data}})}).catch(e=>{if(e.message!=='worker')throw e;return here()})}catch{return new Promise(r=>setTimeout(r,30)).then(here)}}
/* the card's official picture, large if the server has it. An unnamed card is recognised first */
async function official(g){if(!HOME)return null;try{let cid=g.cid;if(!cid){await Promise.all([Engine.cards(),Engine.looks()]);const r=Engine.recognize(g.front.im,[g.front.quad]);if(!Engine.likely(r))return null;cid=Engine.card(r.i).cid;g.front={...g.front,quad:r.quad}}
  for(const u of[picURL(cid+'!'),picURL(cid)])try{const r=await fetch(u);if(r.ok)return Engine.pixels(await createImageBitmap(await r.blob()),1024)}catch{}}catch{}return null}
const keepGrade=r=>{if(G.id){const c=cards.find(x=>x.id===G.id);if(c)put({...c,grade:r})}else if(G.draft){D.grade=r;scan()}};
async function runGrade(){const g=G,bad=['front','back'].find(k=>g[k]?.ok===false);if(!g.front)return grade();if(bad)return setG({res:null,err:`Line up the corners of the ${bad} first.`});const me=G.run=(G.run||0)+1;setG({busy:true,err:'',run:me});
  try{const ref=await official(G);if(G.run!==me)return;const m=await measure(G.front,G.back,ref);if(G.run!==me)return;const r=Grader.score(m.F,m.B),f={...G.front,quad:m.F.q},o={res:r,busy:false,front:f};
    if(f.kept){const xs=f.quad.map(p=>p[0]/f.im.width),ys=f.quad.map(p=>p[1]/f.im.height);r.at=[(xs[0]+xs[3])/2,(ys[0]+ys[1])/2,(xs[1]+xs[2])/2,(ys[2]+ys[3])/2].map(v=>+v.toFixed(4))}else{r.at=FLAT;o.fu=await flatURL(f,1100)}
    if(G.back){o.back={...G.back,quad:m.B.q};o.bu=await flatURL(o.back,1100)}if(G.run!==me)return;if(G.draft&&!f.kept){D.raw={...D.raw,quad:f.quad};D.url=o.fu}setG(o);keepGrade(r)}catch(x){if(G.run===me)setG({busy:false,err:oops(x)})}}
async function side(k,f){try{const r=Engine.find(await open(f),2600),s={im:r.im,quad:r.quad,ok:r.ok};await setSide(k,s);if(!s.ok)adjust(s,q=>setSide(k,{...s,quad:q,ok:true}))}catch(x){setG({err:oops(x)})}}
const setSide=async(k,s)=>{G={...G,[k]:s,[k==='front'?'fu':'bu']:await flatURL(s),err:''};runGrade()};
$('grade').onclick=e=>{const s=e.target.closest('[data-s]')?.dataset.s,l=e.target.closest('[data-l]')?.dataset.l,a=e.target.closest('[data-a]')?.dataset.a;if(e.target.closest('.cent'))return;
  if(l)return adjust(G[l],q=>setSide(l,{...G[l],quad:Engine.refine(G[l].im,q,.006),ok:true}));if(s)return HOME?camera(x=>side(s,x)):pick(0,x=>side(s,x));if(a==='leave'){const{id,draft}=G;G={};grade();if(id){go('cards');detail(id)}else go(draft?'scan':'more')}};

/* drag a border line to where the print really ends */
$('grade').addEventListener('pointerdown',e=>{const l=e.target.closest('.cent.live i');if(!l||!G.res)return;e.preventDefault();const i=+l.dataset.ln,b=l.parentNode.getBoundingClientRect(),A=G.res.at||[0,0,1,1];let v=G.res.lines[i];l.setPointerCapture(e.pointerId);l.classList.remove('q');
  l.onpointermove=m=>{const p=i===0?(m.clientX-b.left)/b.width:i===1?(b.right-m.clientX)/b.width:i===2?(m.clientY-b.top)/b.height:(b.bottom-m.clientY)/b.height,o=[A[0],1-A[2],A[1],1-A[3]][i],s=i<2?A[2]-A[0]:A[3]-A[1];v=Math.max(0,Math.min(.2,(p-o)/s));l.style[LN[i]]=lineAt(i,v,A)+'%'};
  l.onpointerup=l.onpointercancel=()=>{l.onpointermove=l.onpointerup=l.onpointercancel=null;if(v==null)return;const m=G.res.lines.map((x,j)=>j===i?+v.toFixed(4):x),r={...Grader.score({...G.res.raw.F,m,by:'hand'},G.res.raw.B),at:G.res.at};G.res=r;grade();keepGrade(r)}});

/* ---------- card details ---------- */
let cur=null;
function detail(id){const c=cards.find(x=>x.id===id);if(!c)return;cur=id;const v=val(c),live=!c.price?.v&&v;
  $('det').innerHTML=`<div class="dhead">${pic(c)}<h2>${esc(c.name)}</h2><p class="soft">${esc([c.set,c.number].filter(Boolean).join(' · '))}</p><button class="amt num" data-a="val">${v?usd(v):'Add value'}</button>${c.paid&&v?`<p class="${v>=c.paid?'up':'down'}">${v>=c.paid?'+':'−'}${usd(Math.abs(v-c.paid))}</p>`:''}</div>
  <div class="ics"><button data-a="grade">${IC.grade}${c.grade?'Grade '+esc(c.grade.overall):'Grade'}</button><button data-a="page"${cidOf(c)?'':' disabled'}>${IC.many}Variants</button><button data-a="edit">${IC.tune}Edit</button></div>
  <form id="df" hidden style="display:grid;gap:12px">${fields(c,'d-')}<div class="two"><label>Quantity<input id="d-qty" type="number" min="1" max="999" value="${esc(c.qty||1)}"></label><label>Paid ($)<input id="d-paid" inputmode="decimal" value="${esc(c.paid??'')}"></label><label>From<input id="d-from" maxlength="80" value="${esc(c.from||'')}"></label><label>Date<input id="d-when" type="date" value="${esc(c.when||'')}"></label></div><label>Notes<textarea id="d-note" rows="2" maxlength="1000">${esc(c.note||'')}</textarea></label><button class="go">Save</button><button type="button" class="txt" data-a="del">Remove card</button></form>
  ${c.grade?`<details><summary>Grade details</summary>${report(c.grade,src(c))}</details>`:''}`;if(!$('dlg').open)$('dlg').showModal();$('dlg').scrollTop=0}
$('det').addEventListener('submit',e=>{e.preventDefault();const c=cards.find(x=>x.id===cur),v=read('d-'),o={...same(c,{...v,name:v.name||c.name}),from:$('d-from').value.trim(),when:$('d-when').value,note:$('d-note').value.trim(),qty:Math.max(1,Math.min(999,Math.round(+$('d-qty').value)||1)),paid:pos($('d-paid').value)};put(o);detail(o.id);toast('Saved')});
$('det').onclick=async e=>{const a=e.target.closest('[data-a]')?.dataset.a,c=cards.find(x=>x.id===cur);if(!a||!c)return;if(a==='edit'){$('df').hidden=!$('df').hidden}if(a==='del'){$('dlg').close();drop(c)}if(a==='page'){$('dlg').close();catalog().then(()=>openCard(cidOf(c)))}
  if(a==='val')askVal(c,c.price?.v,p=>{put({...c,price:p});if(p)log(`${c.name} valued at ${usd(p.v)}`);detail(c.id)});
  if(a==='grade'){let f=null;try{const r=await fetch(src(c));if(r.ok){const im=Engine.pixels(await createImageBitmap(await r.blob()),2000),w=im.width,h=im.height;f={im,quad:[[0,0],[w,0],[w,h],[0,h]],ok:Math.abs(w/h-.716)<.01}}}catch{}G={id:c.id,name:c.name,cid:cidOf(c),front:f&&{...f,kept:true},fu:f?src(c):''};$('dlg').close();f?runGrade():grade();go('grade')}};
for(const d of['dlg','sheet'])$(d).onclick=e=>{if(e.target===$(d))$(d).close()};$('dlg').addEventListener('close',()=>{if(!$('sheet').open)document.body.append($('toast'))});

/* ---------- tabs ---------- */
let tab='cards';const TABS=['cards','browse','scan','near','lists','more','grade'];
function go(t){tab=t;for(const k of TABS)if($('v-'+k))$('v-'+k).hidden=k!==t;$('top').hidden=t!=='cards';document.querySelectorAll('nav button').forEach(b=>b.dataset.go===t?b.setAttribute('aria-current','page'):b.removeAttribute('aria-current'));paint();if(t==='near')window.nearby?.();scrollTo(0,0)}
document.addEventListener('click',e=>{const t=e.target.closest('[data-go]')?.dataset.go;if(!t)return;if(t===tab&&NAV[t])NAV[t].length=1;go(t)});
addEventListener('claude:export',e=>e.detail.setRows('#grid',cards.map(c=>({Name:c.name,Set:c.set||'',Number:c.number||'',Condition:c.cond||'',Quantity:String(c.qty||1),Value:usd(val(c)),Grade:String(c.grade?.overall??'')}))));
window.claude?.hot?.snapshot?.(()=>({tab}));
