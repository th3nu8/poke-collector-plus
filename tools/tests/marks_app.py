import subprocess,time,os,shutil,base64
from playwright.sync_api import sync_playwright
from PIL import Image
shutil.rmtree('/tmp/pcpm',ignore_errors=True);F='http://127.0.0.1:4999';D='/tmp/r/b/images/grader_test/'
env={**os.environ,'PORT':'3390','DATA_DIR':'/tmp/pcpm','PRICES':'off','IMAGE_URL':F,'NODE_NO_WARNINGS':'1'}
fk=subprocess.Popen(['node','/home/claude/test/fake.mjs']);sv=subprocess.Popen(['node','/home/claude/poke-collector-plus/dist/server/server.mjs'],env=env);time.sleep(2)
try:
  with sync_playwright() as p:
    b=p.chromium.launch();g=b.new_page(viewport={'width':390,'height':844});er=[];g.on('pageerror',lambda e:er.append(str(e)));ref=['/tmp/gs/ref_psyduck.jpg']
    g.route('**/img/**',lambda r:r.fulfill(path=ref[0],content_type='image/jpeg') if ref[0] else r.fulfill(status=404))
    g.goto('http://127.0.0.1:3390');g.click('#sw');g.fill('#name','A');g.fill('#pass','longpassword');g.click('#go');g.wait_for_selector('nav >> text=Scan');g.wait_for_timeout(800)
    def put(k,f,cid=None):
        g.evaluate("async([k,d,c])=>{if(k==='front'){G={cid:c,name:'Test'};grade();go('grade')}const i=new Image;i.src=d;await i.decode();await side(k,await createImageBitmap(i))}",[k,'data:image/jpeg;base64,'+base64.b64encode(open(f,'rb').read()).decode(),cid])
        for _ in range(200):
            if not g.evaluate('G.busy') and g.evaluate("k=>!!G.res&&(k==='front'||G.res.back)",k):break
            time.sleep(.1)
        g.wait_for_timeout(300)
    n=0
    def shot(full=True):
        global n;g.set_viewport_size({'width':390,'height':1500 if full else 844});g.wait_for_timeout(350);g.screenshot(path=f'/tmp/m{n}.png');n+=1
    put('front','/tmp/gs/10.jpg','base3-53');print('synthetic',g.locator('.mks button').all_inner_texts());shot()
    g.locator('.mks button').nth(1).click();g.wait_for_timeout(500);print('zoomed',g.evaluate("document.querySelector('.cent.z .zm').style.transform"));shot()
    g.click('.cent.z');print('back out',g.locator('.cent.z').count());g.locator('.cent b').nth(1).click();g.wait_for_timeout(300);print('from the number',g.locator('.cent.z').count());g.click('.cent.z')
    ref[0]=None;put('front',D+'machamp.jpg','base1-8');put('back',D+'ponyta.jpg');print('real + back',g.locator('.mks button').all_inner_texts());g.set_viewport_size({'width':390,'height':1900});g.wait_for_timeout(300);g.screenshot(path='/tmp/m2.png')
    # dragging still works when not zoomed
    l=g.locator('.cent.live i[data-ln="0"]');l.scroll_into_view_if_needed();bx=l.bounding_box();a=g.inner_text('.sub h3 >> nth=0');g.mouse.move(bx['x']+1,bx['y']+330);g.mouse.down();g.mouse.move(bx['x']+12,bx['y']+330,steps=4);g.mouse.up();print('drag',a.replace('\n',' '),'->',g.inner_text('.sub h3 >> nth=0').replace('\n',' '));print('ERR',er)
    o=Image.new('RGB',(1200,1900),'white');[o.paste(Image.open(f'/tmp/m{i}.png').convert('RGB'),(i*400,0)) for i in range(3)];o.save('/tmp/look.png')
finally:sv.terminate();fk.terminate()
