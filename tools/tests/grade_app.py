import subprocess,time,os,shutil,json,re
from playwright.sync_api import sync_playwright
import sys;sys.path.insert(0,'/home/claude/bench')
shutil.rmtree('/tmp/pcpg',ignore_errors=True);F='http://127.0.0.1:4999';D='/tmp/r/b/images/grader_test/'
env={**os.environ,'PORT':'3392','DATA_DIR':'/tmp/pcpg','TCGCSV_URL':F,'IMAGE_URL':F,'SYNC_PAUSE':'1','NODE_NO_WARNINGS':'1'}
fk=subprocess.Popen(['node','/home/claude/test/fake.mjs']);sv=subprocess.Popen(['node','/home/claude/poke-collector-plus/dist/server/server.mjs'],env=env);time.sleep(4)
try:
  with sync_playwright() as p:
    b=p.chromium.launch();g=b.new_page(viewport={'width':390,'height':844});er=[];g.on('pageerror',lambda e:er.append(str(e)));g.on('console',lambda m:m.type=='error' and '404' not in m.text and er.append(m.text[:200]))
    seen=[]
    def pic(r):
        seen.append(r.request.url.split('/img/')[1]);r.fulfill(path='/tmp/mankey_ref.png',content_type='image/png') if 'base2-55' in r.request.url else r.continue_()
    g.route('**/img/**',pic)
    g.goto('http://127.0.0.1:3392');g.click('#sw');g.fill('#name','A');g.fill('#pass','longpassword');g.click('#go')
    # flat reference made from another copy of the card
    g.evaluate("window.zz=1");g.click('nav >> text=Scan')
    with g.expect_file_chooser() as f:g.click('[data-a=lib]')
    f.value.set_files(D+'mankey.jpeg');g.wait_for_selector('[data-a=add]',timeout=60000);t=time.time();g.click('[data-a=grade]');g.wait_for_selector('#grade .slab',timeout=60000);print('graded in %.1fs'%(time.time()-t),g.inner_text('#grade').replace('\n',' / ')[:330]);g.wait_for_timeout(500);g.screenshot(path='/tmp/a0.png')
    print('worker used',g.evaluate('!!GW'),'pictures',seen[-3:]);g.screenshot(path='/tmp/a1.png',full_page=True)
    # drag the left line inwards
    l=g.locator('.cent i[data-ln="0"]');bx=l.bounding_box();g.mouse.move(bx['x']+1,bx['y']+150);g.mouse.down();g.mouse.move(bx['x']+14,bx['y']+150,steps=5);g.mouse.up();print('after drag',g.inner_text('.sub h3 >> nth=0').replace('\n',' '))
    bx=l.bounding_box();g.mouse.move(bx['x']+1,bx['y']+150);g.mouse.down();g.mouse.move(bx['x']-12,bx['y']+150,steps=5);g.mouse.up();print('dragged back',g.inner_text('.sub h3 >> nth=0').replace('\n',' '))
    # a back photo
    g.click('[data-s=back]') if 0 else g.evaluate("async()=>{const r=await fetch('/x').catch(()=>0)}");g.set_input_files('input[type=file]',D+'machoke.jpg') if 0 else None
    import base64;d='data:image/jpeg;base64,'+base64.b64encode(open(D+'machoke.jpg','rb').read()).decode()
    g.evaluate("async d=>{const i=new Image;i.src=d;await i.decode();await side('back',await createImageBitmap(i))}",d);g.wait_for_function if 0 else None
    for _ in range(100):
        if not g.evaluate('G.busy') and g.evaluate('!!G.res?.back'):break
        time.sleep(.1)
    print('with back',g.inner_text('#grade').replace('\n',' / ')[:360]);g.screenshot(path='/tmp/a2.png',full_page=True)
    g.click('[data-a=leave]');g.click('[data-a=add]');g.wait_for_timeout(1200);g.click('nav >> text=Cards');g.click('.item');g.wait_for_selector('#dlg[open]');g.click('#dlg summary');g.wait_for_timeout(600);g.screenshot(path='/tmp/a3.png');print('saved lines',g.locator('#dlg .cent i').count(),'draggable',g.locator('#dlg .cent.live').count())
    g.click('#dlg [data-a=grade]');g.wait_for_selector('#grade .slab',timeout=60000);g.wait_for_timeout(300);print('regraded from saved photo',g.inner_text('#grade').replace('\n',' / ')[:200]);g.screenshot(path='/tmp/a4.png',full_page=True)
    # grade straight from More, card not named
    g.click('[data-a=leave]');g.keyboard.press('Escape');g.evaluate("G={};grade();go('grade')");d=d='data:image/jpeg;base64,'+base64.b64encode(open(D+'mankey.jpeg','rb').read()).decode()
    seen.clear();g.evaluate("async d=>{const i=new Image;i.src=d;await i.decode();await side('front',await createImageBitmap(i))}",d)
    for _ in range(150):
        if not g.evaluate('G.busy') and g.evaluate('!!G.res'):break
        time.sleep(.1)
    print('unnamed card used picture',seen[:2],g.evaluate('G.res.surface'));print('ERR',er)
    from PIL import Image
    S=[Image.open(f'/tmp/a{i}.png').convert('RGB') for i in(1,2,3,4)];o=Image.new('RGB',(400*4,max(s.height for s in S)),'white');[o.paste(s,(i*400,0)) for i,s in enumerate(S)];o.save('/tmp/look.png')
finally:sv.terminate();fk.terminate()
