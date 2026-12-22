import cv2,numpy as np,json,random,base64,sys
from PIL import Image,ImageOps
from playwright.sync_api import sync_playwright
from run import page
random.seed(3);R=np.random.default_rng(3);D='/tmp/r/b/images/grader_test/';Q=json.load(open('/tmp/bn/quads.json'));T=[]
inner={'electrode.jpeg':0,'machoke.jpg':0,'pikachu.jpg':0,'ponyta.jpg':0,'psyduck.jpg':0,'staryu.jpg':0}
def make(i):
    n=list(inner)[i%6];im=cv2.cvtColor(np.array(ImageOps.exif_transpose(Image.open(D+n)).convert('RGB')),cv2.COLOR_RGB2BGR);c=cv2.warpPerspective(im,cv2.getPerspectiveTransform(np.float32(Q[n]),np.float32([[0,0],[1000,0],[1000,1397],[0,1397]])),(1000,1397),flags=cv2.INTER_AREA)
    art=c[75:1322,70:930];lr=random.uniform(30,70);tb=random.uniform(32,68);w,h=1000-art.shape[1]+20,1397-art.shape[0]+30;bw,bh=110,130;art=cv2.resize(art,(1000-bw,1397-bh));L=round(bw*lr/100);U=round(bh*tb/100)
    col=np.array([60,190,225],float) if i%3 else np.array([205,205,208],float);o=np.clip(col+R.normal(0,4,(1397,1000,3)),0,255).astype('uint8');o[U:U+art.shape[0],L:L+art.shape[1]]=art
    wear=[0,.0,.04,.12,.3][i%5];tgt=0
    if wear:
        x0,y0=0,0;s=90;p=np.zeros((1397,1000),'uint8')
        for _ in range(int(wear*160)):
            a=random.randint(0,s);cv2.circle(p,(a,random.randint(0,11)) if random.random()<.5 else (random.randint(0,11),a),random.randint(2,5),255,-1)
        p=cv2.GaussianBlur(p,(0,0),1)[...,None]/255.;o=(o*(1-p)+np.array([240,242,243])*p).astype('uint8')
    W,H=1512,2016;b=np.clip(np.array([45,40,38.])+R.normal(0,5,(H,W,3)),0,255);hh=random.uniform(1450,1800);ww=hh*.716;a=np.radians(random.uniform(-6,6));q=np.float32([[-ww/2,-hh/2],[ww/2,-hh/2],[ww/2,hh/2],[-ww/2,hh/2]])@np.float32([[np.cos(a),np.sin(a)],[-np.sin(a),np.cos(a)]])+np.float32([W/2,H/2])+R.normal(0,16,(4,2)).astype('float32')
    m=np.zeros((1397,1000),'uint8');r=48;cv2.rectangle(m,(r,0),(1000-r,1397),255,-1);cv2.rectangle(m,(0,r),(1000,1397-r),255,-1);[cv2.circle(m,z,r,255,-1) for z in((r,r),(999-r,r),(r,1396-r),(999-r,1396-r))]
    M=cv2.getPerspectiveTransform(np.float32([[0,0],[1000,0],[1000,1397],[0,1397]]),q);A=cv2.warpPerspective(m,M,(W,H))[...,None]/255.;o=b*(1-A)+cv2.warpPerspective(o,M,(W,H),flags=cv2.INTER_AREA)*A;o*=np.linspace(random.uniform(.75,1),1,W)[None,:,None];o=np.clip(cv2.GaussianBlur(o,(0,0),.8)+R.normal(0,3,o.shape),0,255).astype('uint8');cv2.imwrite(f'/tmp/bn/g{i}.jpg',o,[1,92]);return dict(lr=lr,tb=tb,wear=wear,c='yellow' if i%3 else 'silver',n=n)
T=[make(i) for i in range(30)]
with sync_playwright() as p:
    for eng in('/home/claude/old/','/home/claude/poke/'):
        g=page(p,eng);E=[];miss=0;W={}
        for i,t in enumerate(T):
            r=g.evaluate('''async u=>{const b=await createImageBitmap(await(await fetch(u)).blob());let im,q;if(Engine.find){const f=Engine.find(b);im=f.im;q=f.quad}else{im=Engine.pixels(b,2000);const s=Engine.pixels(b,700),k=im.width/s.width;q=Engine.findCard(s).quad.map(p=>p.map(v=>v*k))}const m=Engine.measure(im,q);return{m,g:Engine.grade(m,null,'clean')}}''',f'/tmp/bn/g{i}.jpg')
            for k in('lr','tb'):
                v=r['m'][k]
                if v is None:miss+=1
                else:
                    E.append(abs(v-t[k]))
                    if E[-1]>2:print('   off',i,k,v,round(t[k],1),t['n'],t['c'],[round(x*100,1) if x else x for x in r['m']['lines']])
            W.setdefault((t['c'],t['wear']),[]).append((round(r['m']['corners'][0],3),round(max(r['m']['corners'][1:]),3),r['g']['corners']['score']))
        E=np.array(E);print(eng,'centering: median err',round(float(np.median(E)),2),'p90',round(float(np.percentile(E,90)),2),'max',round(float(E.max()),1),'unmeasured',miss,'/60')
        for k in sorted(W):print('  ',k,W[k])
