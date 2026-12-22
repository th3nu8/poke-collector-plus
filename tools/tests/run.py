import json,sys,threading,http.server,functools,itertools
from playwright.sync_api import sync_playwright
H=functools.partial(http.server.SimpleHTTPRequestHandler,directory='/');H.func.log_message=lambda *a:None
s=http.server.ThreadingHTTPServer(('127.0.0.1',0),H);threading.Thread(target=s.serve_forever,daemon=True).start();U=f'http://127.0.0.1:{s.server_port}'
def page(p,eng='/home/claude/poke/'):
    g=p.chromium.launch().new_page();g.on('pageerror',lambda e:print('ERR',e));open('/tmp/bn/_t.html','w').write(f'<base href="/home/claude/poke/"><script src="{eng}engine.js"></script>');g.goto(U+'/tmp/bn/_t.html');return g
IDS={'electrode':'base2-18','geodude':'base3-47','grimer':'base3-48','kangaskhan':'base2-5','krabby':'base3-51','machoke':'base1-34','mankey':'base2-55','pikachu':'base2-60','ponyta':'base1-60','psyduck':'base3-53','staryu':'base1-65','vulpix':'base1-68','weedle':'base1-69','abra':'base1-43','machamp':'base1-8'}
if __name__=='__main__':
    mode,eng=sys.argv[1],sys.argv[2]
    with sync_playwright() as p:
        g=page(p,eng)
        if mode=='quads':
            o={}
            for n in ['electrode.jpeg','geodude.jpeg','grimer.jpeg','kangaskhan.jpeg','krabby.jpeg','machoke.jpg','mankey.jpeg','pikachu.jpg','ponyta.jpg','psyduck.jpg','staryu.jpg','weedle.jpg']:
                o[n]=g.evaluate('''async u=>{const b=await createImageBitmap(await(await fetch(u)).blob()),s=Engine.pixels(b,1400),f=Engine.findCard(s);return f.quad.map(p=>p.map(v=>v*b.width/s.width))}''','/tmp/r/b/images/grader_test/'+n)
            json.dump(o,open('/tmp/bn/quads.json','w'));sys.exit()
        T=json.load(open('/tmp/bn/truth.json'));lim=int(sys.argv[3]) if len(sys.argv)>3 else 999;S={};bad=[];tt=0
        if mode=='id':g.evaluate('Engine.load()')
        for i,t in list(T.items())[:lim]:
            r=g.evaluate('''async([u,id])=>{const b=await createImageBitmap(await(await fetch(u)).blob()),t0=performance.now();if(id){const r=await Engine.scan(b),l=r.m.list;return{q:r.quad,ok:r.ok,ms:performance.now()-t0,w:r.im.width,id:l.slice(0,5).map(x=>x.cid),c:r.m.confidence}}
              const s=Engine.pixels(b,700),f=(Engine.locate||Engine.findCard)(s);return{q:f.quad,ok:f.ok,ms:performance.now()-t0,w:s.width}}''',[f'/tmp/bn/{i}.jpg',mode=='id'])
            q=[[x*1512/r['w'],y*1512/r['w']] for x,y in r['q']];d=max(max(((a-c)**2+(b-e)**2)**.5 for a,c in[(1,0)] for b,e in[(1,0)]),((t['q'][0][0]-t['q'][2][0])**2+(t['q'][0][1]-t['q'][2][1])**2)**.5)
            e=min(max(((q[(k+j)%4][0]-t['q'][k][0])**2+(q[(k+j)%4][1]-t['q'][k][1])**2)**.5 for k in range(4)) for j in range(4))/d;tt+=r['ms']
            hit=e<.02 if mode!='id' else (r['id'] or [''])[0]==IDS[t['n'].split('.')[0]]
            for k in('all',t['k'],'blur' if t['blur'] else 'sharp',*(['glare'] if t['glare'] else []),*(['rotated'] if abs(t['rot'])>60 else [])):a=S.setdefault(k,[0,0,0]);a[0]+=hit;a[1]+=1;a[2]+=(mode=='id' and IDS[t['n'].split('.')[0]] in r['id'])
            if not hit:bad.append((i,t['k'],t['n'][:6],t['rot'],round(e*100,1),r['ok'],*( [r['id'][:2],r['c']] if mode=='id' else [])))
        print({k:f'{a[0]}/{a[1]}'+(f' top5 {a[2]}' if mode=='id' else '') for k,a in S.items()},'ms',round(tt/min(lim,len(T))));print(bad[:40])
