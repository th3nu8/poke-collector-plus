/* Connects the app to its own server: same storage calls, backed by /api. */
{const H={'X-PCP':'1','Content-Type':'application/json'};let me=null;
const api=window.api=async(m,p,b,raw)=>{let r;try{r=await fetch('/api/'+p,{method:m,headers:raw?{'X-PCP':'1'}:H,body:raw?b:b?JSON.stringify(b):undefined})}catch{throw Object.assign(new Error('offline'),{code:'unavailable',friendly:'No connection to the server.'})}
  if(r.status===401){location.href='/login';throw Object.assign(new Error('signed out'),{friendly:'Sign in again.'})}const j=await r.json().catch(()=>({}));if(!r.ok)throw Object.assign(new Error(j.error||r.status),{code:r.status>=500&&r.status!==507||r.status===429?'unavailable':'invalid_argument',friendly:j.error||'Something went wrong.'});return j};
window.PCP={name:'',ebay:false};
const docs=new Map(),subs=[];let rev=0,loaded=false,pend=new Map(),pulling=null;
// app paths data/users/me/<id> and data/users/me/lists/plus/<id> become cards/<id> and plus/<id>
const key=p=>{const s=p.split('/');return s[3]==='lists'?'plus/'+s[5]:'cards/'+s[3]},kind=p=>p.endsWith('/lists/plus')?'plus/':'cards/';
const snap=k=>({docs:[...docs].filter(([p])=>p.startsWith(k)).map(([p,d])=>({id:p.slice(k.length),exists:true,data:()=>d})),metadata:{fromCache:!loaded}}),fire=k=>subs.forEach(s=>(!k||k.startsWith(s.k))&&s.f(snap(s.k)));
const pull=()=>pulling??=(async()=>{const j=await api('GET','sync?since='+rev),kinds=new Set();for(const[p,d]of j.docs){if(pend.get(p))continue;d===null?docs.delete(p):docs.set(p,d);kinds.add(p.split('/')[0]+'/')}rev=j.rev;const first=!loaded;loaded=true;first?fire():kinds.forEach(fire)})().finally(()=>pulling=null);
const change=async(k,d)=>{const old=docs.get(k);pend.set(k,(pend.get(k)||0)+1);d===null?docs.delete(k):docs.set(k,d);try{await api(d===null?'DELETE':'PUT','doc',{path:k,data:d||undefined})}catch(e){if(pend.get(k)===1){old===undefined?docs.delete(k):docs.set(k,old);fire(k)}throw e}finally{const n=pend.get(k)-1;n?pend.set(k,n):pend.delete(k)}};
const N={user:{id:async()=>'me'},db:{collection:p=>({onSnapshot:(f,err)=>{subs.push({k:kind(p),f});loaded?setTimeout(()=>f(snap(kind(p)))):pull().catch(e=>err?.(e));return()=>{}}}),doc:p=>({set:d=>change(key(p),d),delete:()=>change(key(p),null)})},
  assets:{upload:b=>api('POST','photos',b,true),delete:id=>api('DELETE','photos/'+id)},
  downloads:{save:async({filename,data})=>{const f=new File([data],filename,{type:data.type});if(navigator.canShare?.({files:[f]})&&/Mobi/.test(navigator.userAgent)){try{await navigator.share({files:[f]});return}catch(e){if(e.name==='AbortError')throw Object.assign(e,{code:'cancel'})}}const a=document.createElement('a');a.href=URL.createObjectURL(data);a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),9e3)}}};
window.claude={use:async n=>N[n]??null};
const prices=async()=>{const j=await(await fetch('/api/prices')).json();if(j.p&&j.at!==lpAt){LP=j.p;lpAt=j.at;list()}};
addEventListener('load',()=>{api('GET','me').then(m=>{Object.assign(PCP,m)}).catch(()=>{});prices().catch(()=>{});const beat=()=>{if(document.visibilityState==='visible'&&loaded)pull().catch(()=>{})};document.addEventListener('visibilitychange',beat);setInterval(beat,25000);setInterval(()=>prices().catch(()=>{}),36e5)});
}
