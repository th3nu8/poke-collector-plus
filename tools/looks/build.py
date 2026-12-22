"""Builds web/looks.bin, the picture fingerprints of every English card. Runs in GitHub Actions, which can reach the picture sites.
   Pictures are only measured, never kept in the repository."""
import json,os,sys,subprocess,time,threading,urllib.request,concurrent.futures as cf
import numpy as np,cv2
R=os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))));P=os.path.join(R,'pics');os.makedirs(P,exist_ok=True);T='/tmp/looks';os.makedirs(T,exist_ok=True)
db=json.load(open(R+'/web/cards.json'));mp=json.load(open(R+'/server/data/map.json'))['cards'];ids=[];seen=set()
for c in db['cards']:
    i=db['sets'][c[2]][5]+'-'+c[1]
    while i in seen:i+='~'
    seen.add(i);ids.append(i)
rep=[];say=lambda *a:(print(*a,flush=True),rep.append(' '.join(map(str,a))))
def url(i):
    m=mp.get(i)
    if not m:return None
    return m.get('i') or f"https://images.pokemontcg.io/{m['s']}/{m['n']}.png"
why={}
def fetch(k):
    f=f'{P}/{k}.jpg'
    if os.path.exists(f):return
    u=url(ids[k])
    if not u:why[k]='no address';return
    for t in range(4):
        try:
            b=urllib.request.urlopen(urllib.request.Request(u,headers={'User-Agent':'PokeCollectorPlus/1.3 (+https://github.com/th3nu8/poke-collector-plus)'}),timeout=30).read();im=cv2.imdecode(np.frombuffer(b,np.uint8),cv2.IMREAD_UNCHANGED)
            if im is None:raise ValueError('not a picture')
            if im.dtype!=np.uint8:im=(im/257).astype(np.uint8)
            if im.ndim==2:im=cv2.cvtColor(im,cv2.COLOR_GRAY2BGR)
            if im.shape[2]==4:
                a=im[...,3:]/255.;im=(im[...,:3]*a+(1-a)*np.median(im[8:-8,4:12,:3],axis=(0,1))).astype(np.uint8)
            if im.shape[1]>im.shape[0]*1.15:im=cv2.rotate(im,cv2.ROTATE_90_CLOCKWISE)
            cv2.imwrite(f,cv2.resize(im,(240,336),interpolation=cv2.INTER_AREA),[1,93]);return
        except Exception as e:
            why[k]=str(e)[:60]
            if '404' in str(e):return
            time.sleep(2*(t+1))
t=time.time()
with cf.ThreadPoolExecutor(12) as x:list(x.map(fetch,range(len(ids))))
ok=[k for k in range(len(ids)) if os.path.exists(f'{P}/{k}.jpg')];say(len(ok),'of',len(ids),'pictures',round(time.time()-t),'s; missing',[(ids[k],why.get(k)) for k in range(len(ids)) if k not in set(ok)][:12])
if len(ok)<len(ids)*.9:open(T+'/report.txt','w').write('\n'.join(rep));sys.exit('too few pictures')
with cf.ThreadPoolExecutor(8) as x:pics=np.stack(list(x.map(lambda k:cv2.imread(f'{P}/{k}.jpg'),ok)))
S=np.float32([[0,0],[64,0],[64,88],[0,88]])
def flat(im,q):return cv2.warpPerspective(im,cv2.getPerspectiveTransform(np.float32(q),S),(64,88),flags=cv2.INTER_LINEAR,borderMode=cv2.BORDER_REPLICATE)
def clean(im):return cv2.resize(im,(64,88),interpolation=cv2.INTER_AREA)
def photo(im,r,hard=1.):
    """what a phone camera might make of this card"""
    w=int(r.uniform(85,240));h=int(w*1.4);im=cv2.resize(im,(w,h),interpolation=cv2.INTER_AREA).astype(np.float32);b=abs(r.normal(0,.9*hard))*w/150
    if b>.3:im=cv2.GaussianBlur(im,(0,0),b)
    if r.random()<.25:k=int(r.integers(2,max(3,int(w*.05))));ker=np.zeros((k,k),np.float32);ker[k//2 if r.random()<.5 else slice(None),:]=1;ker/=ker.sum();im=cv2.filter2D(im,-1,ker)
    im=255*(im/255)**r.uniform(.65,1.6);im*=r.uniform(.55,1.15)*np.float32([r.uniform(.8,1.2),1,r.uniform(.8,1.2)])
    y,x=np.mgrid[0:h,0:w].astype(np.float32);x/=w;y/=h;a=r.uniform(0,6.28);im*=(1+r.uniform(0,.45)*((x-.5)*np.cos(a)+(y-.5)*np.sin(a)))[...,None]
    for _ in range(r.choice([0,0,1,1,2,3])):
        a=r.uniform(0,3.14);dx,dy=x-r.random(),y-r.random();u=dx*np.cos(a)+dy*np.sin(a);v=-dx*np.sin(a)+dy*np.cos(a);im+=(r.uniform(30,210)*hard*np.exp(-(u/r.uniform(.04,.18))**2-(v/r.uniform(.1,.9))**2))[...,None]*np.float32([r.uniform(.8,1),1,r.uniform(.8,1)])
    if r.random()<.35:ph=r.uniform(4,14)*(x*np.cos(a)+y*np.sin(a))+r.uniform(0,6);im+=r.uniform(8,38)*hard*np.stack([np.sin(ph),np.sin(ph+2.1),np.sin(ph+4.2)],-1)
    if r.random()<.15:s=r.uniform(.03,.13);m=(x<s) if r.random()<.5 else (y>1-s);im[m&(np.abs(y-r.random())<.2 if r.random()<.6 else m)]=np.float32([120,150,200])*r.uniform(.6,1.1)
    im=np.clip(im+r.normal(0,r.uniform(1,9),im.shape),0,255).astype(np.uint8);im=cv2.copyMakeBorder(im,20,20,20,20,cv2.BORDER_CONSTANT,value=[int(v) for v in r.integers(10,240,3)])
    j=np.clip(r.normal(0,.011*hard,(4,2)),-.035,.035)*w;q=np.float32([[0,0],[w,0],[w,h],[0,h]])+20+j;k=w/64
    if k>1.4:s=1.4/k;im=cv2.resize(im,None,fx=s,fy=s,interpolation=cv2.INTER_AREA);q=q*s
    return flat(im,q)
def feats(a,n):
    a[...,::-1].tofile(f'{T}/{n}.rgb');subprocess.run(['node',R+'/tools/looks/feats.mjs',f'{T}/{n}.rgb',f'{T}/{n}.f32'],check=True);return np.fromfile(f'{T}/{n}.f32',np.float32).reshape(-1,880)
def many(idx,seed,hard):
    def f(j):return photo(pics[idx[j]],np.random.default_rng([seed,j]),hard)
    with cf.ThreadPoolExecutor(4) as x:return np.stack(list(x.map(f,range(len(idx)))))
rng=np.random.default_rng(7);n=len(ok);F=feats(np.stack([clean(p) for p in pics]),'ref')
ti=np.repeat(rng.choice(n,6000,replace=False),8);A=feats(many(ti,1,1.),'aug')
mu=F.mean(0);Z=A-F[ti];bias=Z.mean(0);Z=Z-bias;Sw=(Z.T@Z/len(Z)).astype(np.float64);Sb=np.cov(F.T).astype(np.float64);Sw+=np.eye(880)*np.trace(Sw)/880*.12
w,V=np.linalg.eigh(Sw);Wh=V/np.sqrt(w);e,U=np.linalg.eigh(Wh.T@Sb@Wh);say('spread',np.round(e[::-1][:3],1),np.round(e[::-1][[63,95,127]],2))
DIM=96;M=(Wh@U[:,::-1][:,:DIM]).astype(np.float32);M/=np.sqrt(np.maximum(e[::-1][:DIM],1e-6))**.35
def proj(X,off):Y=(X-off)@M;return Y/np.linalg.norm(Y,axis=1,keepdims=True)
G=proj(F,mu);sc=127/np.abs(M).max(0);Mi=np.round(M*sc).astype(np.int8);Mq=Mi/sc
K=np.clip(np.round(G*254),-127,127).astype(np.int8)
names=[db['cards'][k][0] for k in ok]
def test(tag,seed,hard,m=4000):
    qi=np.random.default_rng(seed).choice(n,m,replace=False);X=feats(many(qi,seed,hard),'q');Y=(X-mu)@Mq;Y/=np.linalg.norm(Y,axis=1,keepdims=True);s=Y@(K.T/254.);o=np.argsort(-s,1)[:,:12];top=s[np.arange(m)[:,None],o]
    hit=o[:,0]==qi;five=(o[:,:5]==qi[:,None]).any(1);nm=np.array([names[a]==names[b] for a,b in zip(o[:,0],qi)])
    diff=np.array([next((top[j,0]-top[j,t] for t in range(1,12) if (G[o[j,t]]@G[o[j,0]])<.8),.5) for j in range(m)])
    say(tag,'exact',round(hit.mean()*100,2),'in first 5',round(five.mean()*100,2),'right name',round(nm.mean()*100,2))
    look=np.array([G[a]@G[b]>.8 for a,b in zip(o[:,0],qi)])|hit
    for a in(.45,.5,.55,.6,.65):
        for d in(.05,.08,.12):
            y=(top[:,0]>a)&(diff>d);say(f'  score>{a} lead>{d}: answers {y.mean()*100:.1f}%, wrong picture {(~look[y]).mean()*100:.3f}%')
    say('  scores right',np.round(np.percentile(top[hit,0],[1,5,25,50]),2),'wrong',np.round(np.percentile(top[~look,0],[50,95,99]) if (~look).any() else 0,2))
test('ordinary',21,1.);test('hard',22,1.6)
# how many cards share their picture with another printing
s=0;tw=[]
for a in range(0,n,2000):
    q=G[a:a+2000]@G.T;q[np.arange(len(q)),a+np.arange(len(q))]=-1;tw.append((q>.8).sum(1))
tw=np.concatenate(tw);say('cards with a lookalike printing',int((tw>0).sum()),'most',int(tw.max()))
# file: 'PKL1', count, dims, then card numbers, mean, scale, matrix, fingerprints
with open(R+'/web/looks.bin','wb') as f:
    f.write(b'PKL1');np.array([n,DIM],np.uint32).tofile(f);np.array(ok,np.uint16).tofile(f)
    if n%2:f.write(b'\0\0')
    mu.astype(np.float32).tofile(f);(1/sc).astype(np.float32).tofile(f);Mi.tofile(f);K.tofile(f)
say('size',os.path.getsize(R+'/web/looks.bin'));open(T+'/report.txt','w').write('\n'.join(rep))
