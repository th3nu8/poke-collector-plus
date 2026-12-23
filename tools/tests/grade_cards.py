"""Cards cut off centre by a known amount, with known wear and scratches, then photographed. truth in /tmp/gs/truth.json"""
import cv2,numpy as np,json,glob,os,random,sys
from PIL import Image,ImageOps
random.seed(11);R=np.random.default_rng(11);D='/tmp/r/b/images/';OUT='/tmp/gs/';os.makedirs(OUT,exist_ok=True)
Q=json.load(open('/tmp/bn/quads.json'))
def rd(f):return cv2.cvtColor(np.array(ImageOps.exif_transpose(Image.open(f)).convert('RGB')),cv2.COLOR_RGB2BGR)
W,H=1000,1397;base=[]
# pictures that are the whole card: (name, picture, border print position known?) corners are filled in
def fill(im): # square corners: rounded ones are cut again later
    for (y,x) in((0,0),(0,1),(1,0),(1,1)):
        r=60;ys=slice(0,r) if y==0 else slice(H-r,H);xs=slice(0,r) if x==0 else slice(W-r,W);im[ys,xs]=np.median(im[(slice(r,r+30) if y==0 else slice(H-r-30,H-r)),(slice(12,30) if x==0 else slice(W-30,W-12))].reshape(-1,3),0) 
    return im
C={'8fd3bf4e517040c398f98e66154d920c':1,'s-l1200':1,'040089_P_SORAWOTOBUPIKACHIXYUUVMAX_full':0,'b9d19187c6b4450f8fe7371a89bb4c9e':0,'c4ff56448286496dba5412c32227022d':0,'d5bbaac503a64d80a21b7656d8cb16bf':0,'b9f9217a632d4aabb894557619ffeb7c':0}
seen=set()
for f in open('/tmp/cardlike.txt').read().split('\n'):
    n=os.path.basename(f).rsplit('.',1)[0]
    if n in C and n not in seen:seen.add(n);im=rd(f);base.append((n[:8],cv2.resize(im,(W,H),interpolation=cv2.INTER_AREA if im.shape[1]>W else cv2.INTER_CUBIC),C[n]))
for n in('machoke.jpg','electrode.jpeg','ponyta.jpg','psyduck.jpg','krabby.jpeg'):
    im=rd(D+'grader_test/'+n);base.append((n.split('.')[0],cv2.warpPerspective(im,cv2.getPerspectiveTransform(np.float32(Q[n]),np.float32([[0,0],[W,0],[W,H],[0,H]])),(W,H),flags=cv2.INTER_AREA),1))
bgs=[f for f in glob.glob('/tmp/r/b/data/datasetNN/train/*/*') if f.lower().endswith(('jpg','jpeg','png'))];random.shuffle(bgs)
def bgr(k,w,h):
    if k=='photo':
        while 1:
            b=cv2.imread(bgs.pop())
            if b is not None and min(b.shape[:2])>200:return cv2.GaussianBlur(cv2.resize(b,(w,h)),(0,0),6)*.7
    if k=='wood':y=np.linspace(0,60,h)[:,None]+R.normal(0,1,(1,w)).cumsum(1)*.05;return np.clip(np.array(random.choice([(60,95,140),(40,55,80)]),float)+(np.sin(y+np.sin(y*.37)*2)*14+R.normal(0,4,(h,w)))[...,None],0,255)
    if k=='fabric':return np.clip(np.array([random.randint(30,200) for _ in'abc'],float)+(cv2.GaussianBlur(R.normal(0,60,(h,w)).astype('float32'),(0,0),2)*2)[...,None],0,255)
    return np.clip(np.array([{'black':22,'white':228}[k]]*3,float)+R.normal(0,3,(h,w,1)),0,255)
raw={n:im.copy() for n,im,_ in base}
def corners(im): # the source pictures have pale rounded corners; print goes right to the corner before cutting
    m=np.zeros((H,W),'uint8');yy,xx=np.mgrid[0:H,0:W];ox=np.minimum(xx,W-1-xx);oy=np.minimum(yy,H-1-yy);r=60;m[(ox<r)&(oy<r)&(np.hypot(r-ox,r-oy)>r-9)]=255;m[(ox<5)|(oy<5)]=255;return cv2.inpaint(im,m,5,cv2.INPAINT_TELEA)
base=[(n,corners(im),b) for n,im,b in base]
T={};N=int(sys.argv[1]) if len(sys.argv)>1 else 96;kinds=['black','wood','photo','fabric','white','black']
for i in range(N):
    n,im,bord=base[i%len(base)];im=im.copy();k=kinds[(i*5+i//6)%6];t={'n':n,'bg':k,'bord':bord}
    # cut: the picture is moved under the knife. borders are stretched, borderless prints lose a sliver
    TR=16 if n[:4]=='8fd3' else 8;lim=.018 if bord else .012;dx,dy=(R.uniform(-lim,lim,2)*(0 if i%5==0 else 1)).tolist();t['shift']=[dx,dy] # in card widths, + = print moved right / down
    e=30;big=cv2.copyMakeBorder(im[TR:H-TR,TR:W-TR],e+TR,e+TR,e+TR,e+TR,cv2.BORDER_REPLICATE) if bord else (cv2.copyMakeBorder(im[16:H-16,16:W-16],e+16,e+16,e+16,e+16,cv2.BORDER_REPLICATE) if n[:4] in('b9d1','c4ff') else cv2.copyMakeBorder(im[8:H-8,8:W-8],e+8,e+8,e+8,e+8,cv2.BORDER_REFLECT))
    if bord:big=cv2.addWeighted(big,1,big,0,0)
    M=np.float32([[1,0,dx*W],[0,1,dy*W]]);card=cv2.warpAffine(big,M,(W+2*e,H+2*e),flags=cv2.INTER_CUBIC,borderMode=cv2.BORDER_REPLICATE)[e:e+H,e:e+W].astype(np.float32);t['ref']=n
    # wear: 0 none, else strength. whitened, ragged rim
    t['corner']=[0]*4;t['edge']=[0]*4
    if i%3:
        for c in range(4):
            if R.random()<.45:
                s=float(R.choice([6,11,18,28]));cx,cy=[(0,0),(W,0),(0,H),(W,H)][c];yy,xx=np.mgrid[0:H,0:W];# distance to the rounded corner's rim
                r=48;ox,oy=abs(xx-cx),abs(yy-cy);z=(ox<r*1.9)&(oy<r*1.9);dd=np.where((ox<r)&(oy<r),r-np.hypot(r-ox,r-oy),np.minimum(ox,oy));rag=cv2.GaussianBlur(R.normal(0,1,(H,W)).astype('float32'),(0,0),4)*4*s*.5;fo=np.exp(-(np.hypot(ox-r*.3,oy-r*.3)/(s*2.6+14))**2);a=np.clip((s*fo+rag*fo-dd)/2,0,1)*z;card=card*(1-a[...,None])+np.float32([226,232,236])*a[...,None];t['corner'][c]=round(float(a.sum())*(63/W)**2,2)
        for s in range(4):
            if R.random()<.4:
                L=H if s<2 else W;w=float(R.choice([4,6,10]));cov=float(R.choice([.05,.12,.3]));prof=cv2.GaussianBlur(R.normal(0,1,(L,1)).astype('float32'),(0,0),14,borderType=cv2.BORDER_REFLECT)[:,0];th=np.quantile(prof,1-cov);dep=np.clip((prof-th)/(prof.max()-th+1e-6),0,1)**.4*w;dep[:100]=dep[-100:]=0
                yy,xx=np.mgrid[0:H,0:W];d=[xx,W-1-xx,yy,H-1-yy][s];p=dep[yy] if s<2 else dep[xx];a=np.clip(p-d,0,1);card=card*(1-a[...,None])+np.float32([226,232,236])*a[...,None];t['edge'][s]=round(float((dep>2).mean()),3)
    # surface: scratches, a stain, a crease
    t['surf']=[]
    if i%4 in(1,2):
        for _ in range(int(R.integers(1,5))):
            a=R.uniform(0,3.14);l=R.uniform(120,520);x,y=R.uniform(200,800),R.uniform(250,1150);p=np.array([[x-np.cos(a)*l/2,y-np.sin(a)*l/2],[x+R.uniform(-20,20),y+R.uniform(-20,20)],[x+np.cos(a)*l/2,y+np.sin(a)*l/2]]);m=np.zeros((H,W),np.float32);cv2.polylines(m,[p.astype(int)],False,1.,int(R.choice([2,3])),cv2.LINE_AA);m=cv2.GaussianBlur(m,(0,0),.8);s=R.uniform(45,95)*R.choice([1,1,-.7]);card=np.clip(card+m[...,None]*s,0,255);t['surf'].append(['scratch',round(l),round(float(s)),x/W,y/H,a])
        if R.random()<.35:x,y=R.uniform(200,800),R.uniform(250,1150);r=R.uniform(18,45);yy,xx=np.mgrid[0:H,0:W];m=np.exp(-((((xx-x)**2+(yy-y)**2)**.5/r)**4));card=card*(1-.45*m[...,None])+np.float32([70,90,110])*.45*m[...,None];t['surf'].append(['stain',round(r),0,x/W,y/H,0])
        if R.random()<.25:x=R.uniform(150,850);p=np.array([[x,0],[x+R.uniform(-90,90),H]]);m=np.zeros((H,W),np.float32);cv2.polylines(m,[p.astype(int)],False,1.,5,cv2.LINE_AA);m=cv2.GaussianBlur(m,(0,0),1.6);card=np.clip(card+m[...,None]*70-np.roll(m,5,1)[...,None]*50,0,255);t['surf'].append(['crease',H,0,float(p[:,0].mean())/W,.5,1.57])
    # photo
    pw,ph=1500,2000;b=bgr(k,pw,ph).astype(np.float32);h=R.uniform(.62,.84)*ph;w=h/1.397
    if w>pw*.9:w=pw*.9;h=w*1.397
    a=np.radians(R.uniform(-6,6));P=np.float32([[-w/2,-h/2],[w/2,-h/2],[w/2,h/2],[-w/2,h/2]])@np.float32([[np.cos(a),np.sin(a)],[-np.sin(a),np.cos(a)]])+R.normal(0,h*.006,(4,2)).astype('float32')+[pw/2,ph/2];P=P.astype(np.float32);S=np.float32([[0,0],[W,0],[W,H],[0,H]]);X=cv2.getPerspectiveTransform(S,P)
    m=np.zeros((H,W),'uint8');r=48;cv2.rectangle(m,(r,0),(W-r,H),255,-1);cv2.rectangle(m,(0,r),(W,H-r),255,-1);[cv2.circle(m,z,r,255,-1) for z in((r,r),(W-1-r,r),(r,H-1-r),(W-1-r,H-1-r))]
    t['sleeve']=bool(i%4==3)
    if t['sleeve']: # clear sleeve: a lighter strip around the card
        g=[R.uniform(8,32) for _ in range(4)];s4=np.float32([[-g[0],-g[2]],[W+g[1],-g[2]],[W+g[1],H+g[3]],[-g[0],H+g[3]]]);p4=cv2.perspectiveTransform(s4[None],X)[0];sm=np.zeros((ph,pw),'uint8');cv2.fillConvexPoly(sm,p4.astype(int),255,cv2.LINE_AA);sm=sm[...,None]/255.;b=b*(1-sm)+(b*.72+R.uniform(28,60))*sm;cv2.polylines(b,[p4.astype(int)],True,[170]*3,2,cv2.LINE_AA)
    A=cv2.warpPerspective(m,X,(pw,ph),flags=cv2.INTER_AREA)[...,None]/255.;sh=cv2.GaussianBlur(np.roll(A[...,0],(7,5),(0,1)),(0,0),9)[...,None];o=b*(1-.4*sh*(1-A))*(1-A)+cv2.warpPerspective(card,X,(pw,ph),flags=cv2.INTER_LINEAR)*A
    if t['sleeve']:o=o*(1-A*.06)+A*14
    o=o*(np.linspace(R.uniform(.72,1),R.uniform(.85,1.1),pw)[None,:,None]*np.linspace(R.uniform(.85,1.05),R.uniform(.8,1.05),ph)[:,None,None])*np.float32([R.uniform(.88,1.08),1,R.uniform(.9,1.1)])
    o=cv2.GaussianBlur(o,(0,0),R.uniform(.5,1.1));o=np.clip(o+R.normal(0,R.uniform(1.5,4),o.shape),0,255).astype('uint8');cv2.imwrite(f'{OUT}{i}.jpg',o,[1,90]);t['q']=P.tolist();T[i]=t
for n,im,_ in base:cv2.imwrite(f'{OUT}ref_{n}.jpg',cv2.GaussianBlur(cv2.resize(raw[n],(734,1024),interpolation=cv2.INTER_AREA),(0,0),.5),[1,95])
json.dump({'t':T,'w':{n:b for n,_,b in base}},open(OUT+'truth.json','w'))
