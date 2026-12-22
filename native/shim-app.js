/* The phone apps' link to the server. Every request goes to the one address in server.json.
   Cards and photos are also kept on the phone, so the app works offline and sends changes later. */
{const idb=new Promise((y,n)=>{const r=indexedDB.open('pokeplus',1);r.onupgradeneeded=()=>['docs','photos','kv'].forEach(s=>r.result.createObjectStore(s));r.onsuccess=()=>y(r.result);r.onerror=()=>n(r.error)});
const st=(s,m,f)=>idb.then(d=>new Promise((y,n)=>{const t=d.transaction(s,m),q=f(t.objectStore(s));t.oncomplete=()=>y(q?.result);t.onerror=t.onabort=()=>n(t.error)}));
const get=(s,k)=>st(s,'readonly',o=>o.get(k)),put=(s,k,v)=>st(s,'readwrite',o=>o.put(v,k)),del=(s,k)=>st(s,'readwrite',o=>o.delete(k)),wipe=s=>st(s,'readwrite',o=>o.clear()),all=s=>idb.then(d=>new Promise((y,n)=>{const o=[],q=d.transaction(s).objectStore(s).openCursor();q.onsuccess=()=>{const c=q.result;if(!c)return y(o);o.push([c.key,c.value]);c.continue()};q.onerror=()=>n(q.error)}));
navigator.storage?.persist?.().catch(()=>{});
const oops=(m,code)=>Object.assign(new Error(m),{friendly:m,code}),SERVER='__SERVER__'; // filled in by tools/bundle.py

let link=null;const H=()=>({'X-PCP':'1',Authorization:'Bearer '+link.token});
const call=async(m,p,b,raw,open)=>{if(!link&&!open)throw oops('Sign in first.','signedout');const mine=link;let r;try{r=await fetch(SERVER+'/api/'+p,{method:m,headers:{...(open?{'X-PCP':'1'}:H()),...(raw?{}:{'Content-Type':'application/json'})},body:raw?b:b?JSON.stringify(b):undefined,signal:AbortSignal.timeout(45000)})}catch{throw oops("Can't reach the server.",'offline')}
  const j=await r.json().catch(()=>({}));if(r.status===401&&!open){if(link===mine)await lock();throw oops('Sign in again.','signedout')}if(!r.ok)throw oops(j.error||"The server isn't answering.",r.status>=500&&r.status!==507||r.status===429?'offline':'invalid_argument');return j};
window.api=(m,p,b,raw)=>call(m,p,b,raw);

/* ---- cards and lists: saved here first, then sent ---- */
const docs=new Map(),dirty=new Set(),subs=[];let rev=0,loaded=false,owner='';
const key=p=>{const s=p.split('/');return s[3]==='lists'?'plus/'+s[5]:'cards/'+s[3]},kind=p=>p.endsWith('/lists/plus')?'plus/':'cards/',snap=k=>({docs:[...docs].filter(([p])=>p.startsWith(k)).map(([p,d])=>({id:p.slice(k.length),exists:true,data:()=>d})),metadata:{fromCache:!loaded}}),fire=k=>subs.forEach(s=>(!k||k.startsWith(s.k))&&s.f(snap(s.k)));
const boot=(async()=>{if(document.readyState==='loading')await new Promise(r=>addEventListener('DOMContentLoaded',r));gate(false);const[d,k]=await Promise.all([all('docs'),all('kv')]),kv=Object.fromEntries(k);for(const[p,v]of d)docs.set(p,v);rev=kv.rev||0;owner=kv.owner||'';(kv.dirty||[]).forEach(x=>dirty.add(x));
  if(kv.link&&(!kv.link.url||kv.link.url===SERVER)){link={token:kv.link.token,name:kv.link.name};owner=owner||link.name.toLowerCase()}else if(kv.link)await del('kv','link');if(kv.prices){LP=kv.prices.p;lpAt=kv.prices.at}
  loaded=true;PCP.name=link?.name||'';gate(!link);fire();if(link)start()})();
const mark=()=>put('kv','dirty',[...dirty]);
const change=async(k,d)=>{await boot;d===null?docs.delete(k):docs.set(k,d);dirty.add(k);d===null?await del('docs',k):await put('docs',k,d);await mark();sync()};
let going=null,again=false;const sync=()=>{if(!link)return Promise.resolve();if(going){again=true;return going}return going=(async()=>{try{
    for(const k of[...dirty]){const d=docs.get(k);try{if(k.startsWith('photo/')){const b=await get('photos',k.slice(6));if(b)await call('POST','photos?id='+k.slice(6),b,true)}else await call(d?'PUT':'DELETE','doc',{path:k,data:d})}catch(e){if(e.code!=='invalid_argument')throw e;toast(e.friendly)}if(k.startsWith('photo/')||docs.get(k)===d)dirty.delete(k);await mark()}
    const since=rev,j=await call('GET','sync?since='+since),kinds=new Set(),seen=new Set();for(const[p,d]of j.docs){seen.add(p);if(dirty.has(p))continue;if(d===null){docs.delete(p);await del('docs',p)}else{docs.set(p,d);await put('docs',p,d)}kinds.add(p.split('/')[0]+'/')}
    if(!since)for(const p of[...docs.keys()])if(!seen.has(p)&&!dirty.has(p)){docs.delete(p);await del('docs',p);kinds.add(p.split('/')[0]+'/')} // removed elsewhere while signed out
    rev=j.rev;await put('kv','rev',rev);kinds.forEach(fire)}catch(e){if(!e.code)console.warn(e)}finally{going=null;if(again){again=false;setTimeout(sync,400)}}})()};

/* ---- signing in and out ---- */
async function enter({name,pass,invite,join}){const j=await call('POST',join?'join':'login',{name,pass,invite:invite||undefined,app:true},false,true);if(!j.token)throw oops('The server needs updating first.');await boot;const who=name.trim().toLowerCase();
  if(owner&&owner!==who){for(const s of['docs','photos'])await wipe(s);docs.clear();dirty.clear();urls.clear();asked.clear();rev=0;fire()}
  link={token:j.token,name:name.trim()};rev=0;if(!owner){ // cards saved before this phone had an account
    const s=new Set((await call('GET','sync?since=0')).docs.map(x=>x[0]));for(const k of docs.keys())if(!s.has(k)&&k!=='plus/settings')dirty.add(k);for(const[id]of await all('photos'))dirty.add('photo/'+id)}
  owner=who;await put('kv','link',link);await put('kv','owner',owner);await put('kv','rev',0);await mark();PCP.name=link.name;gate(false);list();start()}
async function lock(){link=null;await del('kv','link');PCP.name='';PCP.ebay=false;gate(true)} // keeps what is on the phone, for the same account to pick up
async function leave(){await sync();if(dirty.size){toast("Some changes aren't on the server yet. Try again when you're online.");return}const t=H();for(const s of['docs','photos'])await wipe(s);docs.clear();urls.clear();asked.clear();rev=0;owner='';await del('kv','owner');await put('kv','rev',0);await lock();fetch(SERVER+'/api/logout',{method:'POST',headers:t}).catch(()=>{});fire();go('cards')}
let joining=false;function gate(on){let g=document.getElementById('gate');if(!on){g?.remove();return}if(!g){document.querySelectorAll('dialog[open]').forEach(d=>d.close());g=document.createElement('div');g.id='gate';document.body.append(g)}
  g.innerHTML=`<form><h1>Poke Collector Plus</h1><input id="g-name" placeholder="Name" aria-label="Name" autocomplete="username" autocapitalize="off" maxlength="24" required><input id="g-pass" type="password" placeholder="Password" aria-label="Password" autocomplete="${joining?'new':'current'}-password" required><input id="g-inv" placeholder="Invite code" aria-label="Invite code" autocapitalize="off" hidden><p id="g-err" role="alert" hidden></p><button>${joining?'Create account':'Sign in'}</button><button type="button" id="g-sw">${joining?'I have an account':'Create account'}</button></form>`;
  const $=i=>document.getElementById('g-'+i);$('sw').onclick=()=>{joining=!joining;gate(true)};g.firstChild.onsubmit=async e=>{e.preventDefault();const b=e.submitter||g.querySelector('button');b.disabled=true;try{await enter({name:$('name').value,pass:$('pass').value,invite:$('inv').value,join:joining})}catch(x){if(!$('err'))return;if(joining&&/invite/i.test(x.friendly||''))$('inv').hidden=false;$('err').textContent=x.friendly||'Something went wrong. Try again.';$('err').hidden=false;b.disabled=false}}}

/* ---- pictures, photos and prices ---- */
const via=p=>link?'/srv?p='+encodeURIComponent(p)+'&t='+link.token:''; // the native side fetches this from the server and adds the sign-in
const urls=new Map(),asked=new Set(),later=()=>{clearTimeout(later.t);later.t=setTimeout(()=>list(),120)};
const photo=id=>{if(urls.has(id))return urls.get(id);if(!asked.has(id)){asked.add(id);(async()=>{let b=await get('photos',id);if(!b){if(!link)throw 0;const r=await fetch(SERVER+'/_blob/'+id,{headers:H()});if(!r.ok)throw 0;b=await r.blob();await put('photos',id,b)}urls.set(id,URL.createObjectURL(b));later()})().catch(()=>asked.delete(id))}return''};
const prices=async()=>{const r=await fetch(SERVER+'/api/prices',{headers:H()});if(!r.ok)return;const j=await r.json();if(j.p&&j.at!==lpAt){LP=j.p;lpAt=j.at||1;await put('kv','prices',{p:LP,at:lpAt});list()}};
const start=()=>{sync();prices().catch(()=>{});call('GET','me').then(m=>PCP.ebay=m.ebay).catch(()=>{})};

/* ---- what the app sees ---- */
window.PCP={app:true,name:'',ebay:false,photo,pic:c=>via('/img/'+encodeURIComponent(c)),tile:(z,x,y)=>via(`/tile/${z}/${x}/${y}`),signout:leave};
const b64=b=>new Promise((y,n)=>{const r=new FileReader();r.onload=()=>y(r.result.split(',')[1]);r.onerror=n;r.readAsDataURL(b)});
const N={user:{id:async()=>'me'},db:{collection:p=>({onSnapshot:f=>{subs.push({k:kind(p),f});if(loaded)setTimeout(()=>f(snap(kind(p))));return()=>{}}}),doc:p=>({set:d=>change(key(p),d),delete:()=>change(key(p),null)})},
  assets:{upload:async b=>{const id=[...crypto.getRandomValues(new Uint8Array(16))].map(x=>x.toString(16).padStart(2,'0')).join('');await put('photos',id,b);urls.set(id,URL.createObjectURL(b));dirty.add('photo/'+id);await mark();return{id}},delete:async id=>{await del('photos',id);urls.delete(id);dirty.delete('photo/'+id);await mark();call('DELETE','photos/'+id).catch(()=>{})}},
  downloads:{save:async({filename,data})=>{const d=await b64(data);if(window.Native?.share)Native.share(filename,data.type,d);else if(window.webkit?.messageHandlers?.share)webkit.messageHandlers.share.postMessage({name:filename,data:d});else throw new Error('no share')}}};
window.claude={use:async n=>N[n]??null};
window.appBack=()=>{if(document.getElementById('gate'))return false;if(CAM){stopCam();return true}const d=[...document.querySelectorAll('dialog[open]')].pop();if(d){d.close();return true}if(tab==='grade'){document.querySelector('#grade [data-a=leave]')?.click();return true}if(D.step!=='start'&&tab==='scan'){ac?.abort();D={step:'start'};scan();return true}if(NAV[tab]?.length>1){back();return true}if(tab!=='cards'){go('cards');return true}return false};
addEventListener('load',()=>{const beat=()=>{if(document.visibilityState==='visible')sync()};document.addEventListener('visibilitychange',()=>{if(document.hidden&&CAM)stopCam();beat()});addEventListener('online',beat);setInterval(beat,25000);setInterval(()=>link&&prices().catch(()=>{}),36e5)});
}
