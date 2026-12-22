import json,cv2,numpy as np
from PIL import Image,ImageOps
from playwright.sync_api import sync_playwright
from run import page
Q=json.load(open('/tmp/bn/quads.json'));T=json.load(open('/tmp/bn/truth.json'));D='/tmp/r/b/images/grader_test/';N=[n for n in Q if n!='weedle.jpg']
for n in N:
    im=cv2.cvtColor(np.array(ImageOps.exif_transpose(Image.open(D+n)).convert('RGB')),cv2.COLOR_RGB2BGR);cv2.imwrite('/tmp/bn/r_'+n+'.png',cv2.warpPerspective(im,cv2.getPerspectiveTransform(np.float32(Q[n]),np.float32([[0,0],[245,0],[245,342],[0,342]])),(245,342)))
with sync_playwright() as p:
    g=page(p);S=[];O=[];ok=0;c=0
    for i in range(0,60):
        r=g.evaluate('''async([u,N])=>{const L=async(u,m)=>Engine.pixels(await createImageBitmap(await(await fetch(u)).blob()),m);const b=await createImageBitmap(await(await fetch(u)).blob()),f=Engine.find(b,1500);const o={};for(const n of N)o[n]=Engine.alike(f.im,f.quad,await L('/tmp/bn/r_'+n+'.png',400));return o}''',[f'/tmp/bn/{i}.jpg',N])
        t=T[str(i)]['n'];S.append(r[t]);O.append(max(v for k,v in r.items() if k!=t));c+=1;ok+=max(r,key=r.get)==t
    print('picture match right',ok,'/',c,'same',np.percentile(S,[10,50]).round(2),'best other',np.percentile(O,[50,90,100]).round(2))
