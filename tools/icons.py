#!/usr/bin/env python3
"""Draws the app icons from one design. Needs: pip install playwright pillow"""
import io,os
from PIL import Image
from playwright.sync_api import sync_playwright
os.chdir(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
ART='<g transform="translate(50 50) scale({s}) translate(-50.500 -50)"><rect x="24" y="20" width="38" height="54" rx="5" fill="#4cc3c7" transform="rotate(-12 43 47)"/><rect x="38" y="24" width="40" height="56" rx="5" fill="#ffd447"/><rect x="43" y="31" width="30" height="22" rx="2" fill="#fff"/><path d="M43 60h30M43 67h20" stroke="#1d1416" stroke-width="4" stroke-linecap="round" opacity=".5"/></g>'
svg=lambda bg,s:f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="1024" height="1024">{bg}{ART.format(s=s)}</svg>'
with sync_playwright() as p:
    g=p.chromium.launch().new_page(viewport={'width':1024,'height':1024})
    def draw(x):g.set_content(f'<style>body{{margin:0}}svg{{display:block}}</style>{x}');return Image.open(io.BytesIO(g.screenshot(omit_background=True)))
    full=draw(svg('<rect width="100" height="100" fill="#d81e2c"/>',1.05));front=draw(svg('',.72));rnd=draw(svg('<rect width="100" height="100" rx="22" fill="#d81e2c"/>',1))
for d,n in dict(mdpi=1,hdpi=1.5,xhdpi=2,xxhdpi=3,xxxhdpi=4).items():
    rnd.resize((int(48*n),)*2,3).save(f'android/res/mipmap-{d}/icon.png');front.resize((int(108*n),)*2,3).save(f'android/res/mipmap-{d}/icon_front.png')
for n,s in(('Icon-60@2x',120),('Icon-60@3x',180),('Icon-76@2x~ipad',152),('Icon-83.5@2x~ipad',167),('Icon-1024',1024)):os.makedirs('ios/icons',exist_ok=True);full.convert('RGB').resize((s,s),3).save(f'ios/icons/{n}.png')
