import cv2,numpy as np,glob,json,random,sys
from PIL import Image,ImageOps
SD=int(sys.argv[2]) if len(sys.argv)>2 else 7;random.seed(SD);R=np.random.default_rng(SD)
D='/tmp/r/b/images/grader_test/'
# true corners of the source photos come from the old finder's good results, stored by quads.json
Q=json.load(open('/tmp/bn/quads.json'));Q.pop('weedle.jpg',None);cards=[]
for n,q in Q.items():
    im=cv2.cvtColor(np.array(ImageOps.exif_transpose(Image.open(D+n)).convert('RGB')),cv2.COLOR_RGB2BGR)
    H=cv2.getPerspectiveTransform(np.float32(q),np.float32([[0,0],[1000,0],[1000,1397],[0,1397]]));cards.append((n,cv2.warpPerspective(im,H,(1000,1397),flags=cv2.INTER_AREA)))
bgs=[f for f in glob.glob('/tmp/r/b/data/datasetNN/*/*/*') if f.lower().endswith(('jpg','jpeg','png'))];random.shuffle(bgs)
def bg(k,W,H):
    if k=='photo':
        while 1:
            b=cv2.imread(bgs.pop())
            if b is not None and min(b.shape[:2])>150:return cv2.GaussianBlur(cv2.resize(b,(W,H),interpolation=cv2.INTER_CUBIC),(0,0),1.5)
    if k=='wood':
        y=np.linspace(0,60,H)[:,None]+R.normal(0,1,(1,W)).cumsum(1)*.05;v=np.sin(y+np.sin(y*.37)*2)*18+R.normal(0,5,(H,W));c=np.array(random.choice([(60,95,140),(120,160,190),(40,55,80)]),float);return np.clip(c+v[...,None],0,255).astype('uint8')
    if k=='fabric':
        v=cv2.GaussianBlur(R.normal(0,60,(H,W)).astype('float32'),(0,0),2)*3;c=np.array([random.randint(30,220) for _ in'abc'],float);return np.clip(c+v[...,None],0,255).astype('uint8')
    if k=='yellow':c=np.array([70,190,225],float)+R.normal(0,6,(H,W,1));return np.clip(c,0,255).astype('uint8') # close to the card border
    c=np.array([random.choice([20,235])]*3,float)+R.normal(0,4,(H,W,1));return np.clip(c,0,255).astype('uint8')
truth={};kinds=['photo']*3+['wood','fabric','yellow','plain'];N=int(sys.argv[1])
for i in range(N):
    n,c=cards[i%len(cards)];k=kinds[i%len(kinds)];W,H=1512,2016;b=bg(k,W,H);h=random.uniform(.45,.86)*H;w=h*.716
    if w>W*.92:w=W*.92;h=w/.716
    a=random.uniform(-14,14)+(random.choice([90,-90,180]) if i%9==8 else 0);t=np.radians(a);p=np.float32([[-w/2,-h/2],[w/2,-h/2],[w/2,h/2],[-w/2,h/2]])*(.72 if abs(a)>60 and abs(a)<120 else 1)
    p=p@np.float32([[np.cos(t),np.sin(t)],[-np.sin(t),np.cos(t)]]);p+=R.normal(0,h*.018,(4,2)).astype('float32');mn,mx=p.min(0),p.max(0);s=min(1,(W-40)/(mx-mn)[0],(H-40)/(mx-mn)[1]);p*=s;mn,mx=p.min(0),p.max(0);p+=np.float32([random.uniform(20-mn[0],W-20-mx[0]),random.uniform(20-mn[1],H-20-mx[1])])
    M=cv2.getPerspectiveTransform(np.float32([[0,0],[1000,0],[1000,1397],[0,1397]]),p);m=np.zeros((1397,1000),'uint8');r=48;cv2.rectangle(m,(r,0),(1000-r,1397),255,-1);cv2.rectangle(m,(0,r),(1000,1397-r),255,-1);[cv2.circle(m,z,r,255,-1) for z in((r,r),(999-r,r),(r,1396-r),(999-r,1396-r))]
    A=cv2.warpPerspective(m,M,(W,H),flags=cv2.INTER_AREA)[...,None]/255.;sh=cv2.GaussianBlur(np.roll(A[...,0],(10,8),(0,1)),(0,0),14)[...,None];o=b*(1-.45*sh*(1-A))*(1-A)+cv2.warpPerspective(c,M,(W,H),flags=cv2.INTER_AREA)*A
    g=np.linspace(random.uniform(.55,1),random.uniform(.8,1.15),W)[None,:,None]*np.linspace(random.uniform(.8,1.1),random.uniform(.7,1.1),H)[:,None,None];o=o*g
    if i%4==1:cv2.ellipse(z:=np.zeros((H,W),'float32'),(int(p[:,0].mean()+random.uniform(-w/4,w/4)),int(p[:,1].mean()+random.uniform(-h/3,h/3))),(int(w*.25),int(w*.08)),random.uniform(0,180),0,360,230,-1);o+=cv2.GaussianBlur(z,(0,0),35)[...,None]
    if i%3==2:o=cv2.GaussianBlur(o,(0,0),random.uniform(1,2.2))
    o=np.clip(o+R.normal(0,random.uniform(2,8),o.shape),0,255).astype('uint8');cv2.imwrite(f'/tmp/bn/{i}.jpg',o,[1,86]);truth[i]={'q':p.tolist(),'k':k,'n':n,'rot':round(a),'blur':i%3==2,'glare':i%4==1}
json.dump(truth,open('/tmp/bn/truth.json','w'))
