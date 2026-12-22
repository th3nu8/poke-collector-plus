// Raw 64x88 RGB pictures in, fingerprints out (float32), using the app's own code. node feats.mjs in.rgb out.f32
import fs from 'node:fs';import vm from 'node:vm';import{Worker,isMainThread,workerData,parentPort}from'node:worker_threads';import os from 'node:os';
const N=64*88*3,D=880;
if(isMainThread){const[,,a,b]=process.argv,n=fs.statSync(a).size/N,out=new Float32Array(new SharedArrayBuffer(n*D*4)),k=os.cpus().length;
  await Promise.all([...Array(k)].map((_,i)=>new Promise((y,x)=>{const w=new Worker(new URL(import.meta.url),{workerData:{a,out:out.buffer,from:n*i/k|0,to:n*(i+1)/k|0}});w.on('error',x);w.on('exit',y)})));fs.writeFileSync(b,'');const fd=fs.openSync(b,'w');for(let i=0;i<n;i+=20000)fs.writeSync(fd,Buffer.from(out.slice(i*D,Math.min(n,i+20000)*D).buffer));console.log(n,'fingerprints')}
else{const{a,out,from,to}=workerData,E=vm.runInThisContext(fs.readFileSync(new URL('../../web/engine.js',import.meta.url),'utf8')+';Engine'),O=new Float32Array(out),fd=fs.openSync(a),b=Buffer.alloc(N),im={width:64,height:88,data:new Uint8ClampedArray(64*88*4)};
  for(let i=from;i<to;i++){fs.readSync(fd,b,0,N,i*N);for(let p=0;p<64*88;p++){im.data[p*4]=b[p*3];im.data[p*4+1]=b[p*3+1];im.data[p*4+2]=b[p*3+2]}O.set(E.look(im),i*D)}}
