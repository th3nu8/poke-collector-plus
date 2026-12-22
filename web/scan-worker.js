/* Looks at camera frames away from the page, so the picture stays smooth. */
importScripts('engine.js');
const ready=Engine.looks().then(()=>true,()=>false);let last=null;
onmessage=async e=>{const{id,im,mode,frame}=e.data,ok=await ready,P=Engine.levels(im),lv=P.find(l=>Math.max(l.width,l.height)<=400)||P.at(-1),k=im.width/lv.width,up=q=>q.map(p=>[p[0]*k,p[1]*k]);
  if(mode==='side'){const f=Engine.locate(lv);return postMessage({id,ready:true,quad:f.ok?up(f.quad):null})}
  if(!ok)return postMessage({id,ready:false});
  const o=Engine.outlines(lv,6).map(x=>up(x.q)),r=Engine.recognize(im,last?[last,...o,frame]:[...o,frame]);if(Engine.likely(r)){const w=Math.hypot(r.quad[1][0]-r.quad[0][0],r.quad[1][1]-r.quad[0][1]);if(!last||r.quad.some((p,i)=>Math.hypot(p[0]-last[i][0],p[1]-last[i][1])>w*.012))r.quad=Engine.edge(im,r.quad,r.i,1);last=r.quad}else last=null;
  postMessage({id,ready:true,quad:r&&r.score>.5&&r.rich>.6?r.quad:o[0]||null,hit:Engine.likely(r)?{i:r.i,sure:Engine.sure(r),quad:r.quad}:null})};
