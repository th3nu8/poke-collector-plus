#!/usr/bin/env python3
"""Assembles the shared web app into dist/www (phone apps) and dist/server (self-hosted)."""
import shutil,os,sys
R=os.path.dirname(os.path.dirname(os.path.abspath(__file__)));os.chdir(R)
NEAR='\n<button data-go="near"><svg viewBox="0 0 24 24"><path d="M12 21s-7-6-7-11a7 7 0 0114 0c0 5-7 11-7 11z"/><circle cx="12" cy="10" r="2.500"/></svg>Nearby</button>'
def page(out,shim,extra=()):
    h=open('web/index.html',encoding='utf-8').read()
    for a,b in[('<!--near-->',NEAR),('</head>','<link rel="stylesheet" href="leaflet/leaflet.css"><link rel="stylesheet" href="near.css"></head>'),('<section id="v-browse" hidden>','<section id="v-near" hidden></section><section id="v-browse" hidden>'),('<script src="engine.js"></script>',f'<script src="{shim}"></script><script src="leaflet/leaflet.js"></script><script src="engine.js"></script>'),('<script src="plus.js"></script>','<script src="plus.js"></script>\n<script src="near.js"></script>'),*extra]:
        assert a in h,a;h=h.replace(a,b,1)
    open(out+'/index.html','w',encoding='utf-8').write(h)
def base(out):
    shutil.rmtree(out,ignore_errors=True);shutil.copytree('web',out)
    for f in('near.js','near.css'):shutil.copy('server/web/'+f,out)
    shutil.copytree('server/web/leaflet',out+'/leaflet')
o='dist/server';shutil.rmtree(o,ignore_errors=True);os.makedirs(o,exist_ok=True);base(o+'/public')
for f in('shim.js','login.html','login.js','icon.svg','app.webmanifest'):shutil.copy('server/web/'+f,o+'/public')
page(o+'/public','shim.js',[('</head>','<link rel="icon" href="icon.svg"><link rel="manifest" href="app.webmanifest"><meta name="theme-color" content="#d81e2c"></head>')])
for f in('server.mjs','install.sh','.env.example','README.md'):shutil.copy('server/'+f,o)
shutil.copytree('server/data',o+'/data')
o='dist/www';base(o);shutil.copy('native/shim-app.js',o);shutil.copy('native/phone.json',o);shutil.copytree('native/fonts',o+'/fonts')
page(o,'shim-app.js',[('<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Red+Hat+Display:wght@500;700;800&family=Red+Hat+Text:wght@400;500;600&display=swap">','<style>@font-face{font-family:"Red Hat Display";src:url(fonts/display.woff2);font-weight:300 900}@font-face{font-family:"Red Hat Text";src:url(fonts/text.woff2);font-weight:300 700}*{-webkit-tap-highlight-color:transparent}body{-webkit-user-select:none;user-select:none;overscroll-behavior:none}input,textarea{-webkit-user-select:text;user-select:text}</style>'),('content="width=device-width,initial-scale=1"','content="width=device-width,initial-scale=1,viewport-fit=cover"')])
print('dist/server and dist/www are ready')
