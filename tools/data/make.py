import json,glob,os,re,csv,collections,unicodedata
T=json.load(open('/tmp/tdx.json'));P='/tmp/ptd/'
nz=lambda s:re.sub(r'[^a-z0-9]+','',unicodedata.normalize('NFD',s.replace('&','and')).encode('ascii','ignore').decode().lower())
en,ja2n={},{}
for r in csv.DictReader(open('/tmp/sp.csv',encoding='utf-8')):
    i=int(r['pokemon_species_id'])
    if r['local_language_id']=='9':en[i]=r['name']
    if r['local_language_id'] in('1','11','12'):ja2n[r['name']]=i
species=[en[i] for i in range(1,max(en)+1)]
FIX={'1999-2000-copyright':'1999-2000 print','no-e-reader':'No e-Reader','set-logo':'Set logo stamp','pokeball':'Poké Ball pattern','masterball':'Master Ball pattern'}
nice=lambda s:FIX.get(s,s.replace('-',' ').capitalize())
def label(v):
    st=[x for x in (v.get('stamp') or [])] if isinstance(v.get('stamp'),list) else ([v['stamp']] if v.get('stamp') else [])
    first='1st-edition' in st;st=[s for s in st if s!='1st-edition']
    b={'normal':'Normal','reverse':'Reverse holo','holo':'Holo'}.get(v.get('type'),nice(str(v.get('type','normal'))))
    ex=[nice(str(v[k])) for k in('subtype','size','foil') if v.get(k) and v[k]!='standard']+[nice(s) for s in st]
    if first:b='1st Edition' if b=='Normal' else '1st Edition holo'
    return b+(', '+', '.join(ex) if ex else '')
def variants(c):
    v=c.get('variants')
    if isinstance(v,list):r=[label(x) for x in v if x]
    elif isinstance(v,dict):r=[n for k,n in(('normal','Normal'),('holo','Holo'),('reverse','Reverse holo'),('firstEdition','1st Edition'))if v.get(k)]
    else:r=[]
    return sorted(dict.fromkeys(r),key=lambda x:(',' in x,x.startswith('1st')))
SP=json.load(open(P+'sets/en.json'));td=collections.defaultdict(list)
for k,s in T['data'].items():
    n=s.get('set',{}).get('name',{});td[nz((n.get('en') if isinstance(n,dict) else n) or k.split('/')[1])].append(s)
ALIAS={'base':'baseset','hsheartgoldsoulsilver':'heartgoldsoulsilver','wizardsblackstarpromos':'wizardsblackstarpromos','expeditionbaseset':'expeditionbaseset','pokemonrumble':'pokemonrumble'}
sets,cards,vs,miss=[],[],{},[];num=lambda x:re.sub(r'^([A-Za-z]*)0+(?=\d)',r'\1',str(x)).lower()
TY=['Colorless','Darkness','Dragon','Fairy','Fighting','Fire','Grass','Lightning','Metal','Psychic','Water'];vi=lambda l:vs.setdefault(l,len(vs))
hit=tot=0;ID=[]
for si,s in enumerate(SP):
    sets.append([s['name'],s.get('printedTotal',s.get('total',0)),s['releaseDate'][:4],s.get('ptcgoCode',''),s.get('series',''),s['id'],s['releaseDate'].replace('/','-'),s.get('total',0)])
    k=nz(s['name']);m=td.get(k) or td.get(ALIAS.get(k,'')) or td.get(re.sub('^(hs|ex)','',k)) or td.get('ex'+k) or td.get(k.replace('blackstarpromos','promos')) or []
    if not m:miss.append(s['name'])
    look={num(c['n']):variants(c) for x in m for c in x['cards']}
    for c in json.load(open(f"{P}cards/en/{s['id']}.json")) if os.path.exists(f"{P}cards/en/{s['id']}.json") else []:
        ID.append(s['id']+'-'+c['number'])
        at=[a['name'] for a in c.get('attacks')or[]]+[a['name'] for a in c.get('abilities')or[]];v=look.get(num(c['number']))or[];tot+=1;hit+=bool(v)
        if not v:v=['Holo' if re.search(r'holo|ultra|secret|rainbow|illustration|hyper|radiant|shiny|double',c.get('rarity',''),re.I) else 'Normal']
        d=c.get('nationalPokedexNumbers')or[]
        cards.append([c['name'],c['number'],si,c.get('rarity',''),c.get('hp',''),'|'.join(at),c.get('artist',''),d if len(d)!=1 else d[0],[TY.index(t) for t in c.get('types')or[] if t in TY],{'Pokémon':0,'Trainer':1,'Energy':2}[c['supertype']],'|'.join(c.get('subtypes')or[]),c.get('evolvesFrom',''),[vi(x) for x in v],1 if (c.get('legalities')or{}).get('standard')=='Legal' else 0])
J=lambda o:json.dumps(o,ensure_ascii=False,separators=(',',':'))
def write(f,sets,cards,vs,**x):
    o='{"sets":'+J(sets)+',"vars":'+J(list(vs))+''.join(f',"{k}":{J(v)}' for k,v in x.items())+',"cards":[\n'+',\n'.join(map(J,cards))+'\n]}';open('/home/claude/poke/'+f,'w').write(o);print(f,len(sets),len(cards),len(o.encode()),len(vs))
write('cards.json',sets,cards,vs,species=species,types=TY)
print('variant match',hit,tot,'unmatched sets',miss)
A,C,avs=[],[],{};
def date(x):
    if isinstance(x,dict):x=x.get('ja') or x.get('zh-cn') or next(iter(x.values()),'')
    return str(x or '')
SER={'PMCG':'Original','neo':'Neo','e':'e-Card','VS':'VS','web':'Web','ADV':'ADV','PCG':'PCG','DP':'Diamond & Pearl','DPt':'Platinum','L':'LEGEND','BW':'Black & White','XY':'XY','XYb':'XY BREAK','SM':'Sun & Moon','S':'Sword & Shield','SV':'Scarlet & Violet','M':'Mega Evolution'}
for lang in('ja','zh-cn'):
    for k,s in T['data-asia'].items():
        S=s.get('set')or{};nm=S.get('name')or{};L=[c for c in s['cards'] if (c.get('name')or{}).get(lang)]
        if not L or not nm.get(lang):continue
        sid=lang+':'+str(S.get('id') or k.split('/')[1]);cc=S.get('cardCount');of=(cc or {}).get('official',len(L)) if isinstance(cc,dict) else len(L);dt=date(S.get('releaseDate'))
        i=len(A);A.append([nm[lang],of,dt[:4],str(S.get('id') or k.split('/')[1]),SER.get(s['serie'],s['serie']),sid,dt,len(L),lang])
        for c in sorted(L,key=lambda c:(len(num(c['n'])),c['n'])):
            n=c['name'][lang];d=[x for x in (c.get('dexId')or[]) if isinstance(x,int)]
            if not d:
                b=max((z for z in ja2n if z in n),key=len,default=None) if c.get('category')=='Pokemon' else None
                if b:d=[ja2n[b]]
            v=[vi2 for vi2 in (avs.setdefault(x,len(avs)) for x in (variants(c) or ['Normal']))]
            C.append([n,c['n'],i,c.get('rarity')if c.get('rarity')not in(None,'None')else'',str(c.get('hp')or''),'',c.get('illustrator')or'',d if len(d)!=1 else d[0],[TY.index(t) for t in c.get('types')or[] if t in TY],{'Pokemon':0,'Trainer':1,'Energy':2}.get(c.get('category'),0),c.get('stage')or c.get('trainerType')or'','',v,0])
write('asia.json',A,C,avs);print(collections.Counter(a[8] for a in A),'no dex',sum(1 for c in C if c[9]==0 and not c[7]),sum(1 for c in C if c[9]==0))
print(C[4000],A[-1],A[20]);ids=[A[c[2]][5]+'-'+c[1] for c in C];print('dup ids',len(ids)-len(set(ids)))
print('dup en',[k for k,n in collections.Counter(ID).items() if n>1][:20])
# ---- server-only map: price product ids and picture addresses
M={};G={};k=0
for si,s in enumerate(SP):
    nk=nz(s['name']);m=td.get(nk) or td.get(ALIAS.get(nk,'')) or td.get(re.sub('^(hs|ex)','',nk)) or td.get('ex'+nk) or td.get(nk.replace('blackstarpromos','promos')) or []
    g=[(x.get('set',{}).get('thirdParty')or{}).get('tcgplayer') for x in m];g=[x for x in g if x]
    if g:G[s['id']]=g[0]
    look={num(c['n']):c for x in m for c in x['cards']};seen=set()
    for c in json.load(open(f"{P}cards/en/{s['id']}.json")) if os.path.exists(f"{P}cards/en/{s['id']}.json") else []:
        i=s['id']+'-'+c['number']
        while i in seen:i+='~'
        seen.add(i);e={}
        u=c['images']['small']
        if u!=f"https://images.pokemontcg.io/{s['id']}/{c['number']}.png":e['i']=u
        t=look.get(num(c['number']));v=t.get('variants') if t else None
        if isinstance(v,list):
            p={}
            for x in v:
                y=((x or {}).get('thirdParty')or{}).get('tcgplayer')
                if y:p.setdefault(label(x),y)
            if p:e['p']=p
        e['n']=c['number'];e['s']=s['id'];M[i]=e
for lang in('ja','zh-cn'):
    for k,s in T['data-asia'].items():
        S=s.get('set')or{}
        if not (S.get('name')or{}).get(lang):continue
        sid=str(S.get('id') or k.split('/')[1])
        for c in s['cards']:
            if (c.get('name')or{}).get(lang):M[f"{lang}:{sid}-{c['n']}"]={'i':f"https://assets.tcgdex.net/{lang}/{s['serie']}/{sid}/{c['n']}/low.webp"}
open('/home/claude/srv/data/map.json','w').write(J({'groups':G,'names':{s['id']:s['name'] for s in SP},'cards':M}));print('map',len(M),'priced',sum('p' in e for e in M.values()),'groups',len(G),os.path.getsize('/home/claude/srv/data/map.json'))
# ---- phone app map: price ids and picture addresses, by set with exceptions
out={'s':{},'x':{},'p':{}}
for s in SP:
    nk=nz(s['name']);m=td.get(nk) or td.get(ALIAS.get(nk,'')) or td.get(re.sub('^(hs|ex)','',nk)) or td.get('ex'+nk) or td.get(nk.replace('blackstarpromos','promos')) or []
    look={num(c['n']):(x.get('set',{}).get('id'),c['n']) for x in m for c in x['cards']};L=[(i,e) for i,e in M.items() if e.get('s')==s['id']]
    if not L:continue
    pre=f"https://images.scrydex.com/pokemon/{s['id']}-";scr=sum('scrydex' in e.get('i','') for _,e in L)>len(L)/2
    ids=collections.Counter(look[num(e['n'])][0] for _,e in L if num(e['n']) in look);t=ids.most_common(1)[0][0] if ids else None;pad=3 if t and any(look[num(e['n'])][1].startswith('0') for _,e in L if num(e['n']) in look) else 0
    out['s'][s['id']]=[1 if scr else 0,t,pad]
    for i,e in L:
        u=e.get('i') or f"https://images.pokemontcg.io/{e['s']}/{e['n']}.png";d=f"{pre}{e['n']}/small" if scr else f"https://images.pokemontcg.io/{e['s']}/{e['n']}.png"
        if u!=d or i!=e['s']+'-'+e['n']:out['x'][i]=u
        k=look.get(num(e['n']));g=(t,e['n'].zfill(pad) if e['n'].isdigit() else e['n'])
        if k is None:out['p'][i]=0
        elif k!=g:out['p'][i]=k[0]+'-'+k[1]
for a in A:
    k=next(k for k,s in T['data-asia'].items() if a[8]+':'+str((s.get('set')or{}).get('id') or k.split('/')[1])==a[5]);out['s'][a[5]]=[f"https://assets.tcgdex.net/{a[8]}/{k.split('/')[0]}/{a[5].split(':')[1]}/",a[5].split(':')[1],0]
open('/home/claude/repo/native/phone.json','w').write(J(out));print('phone map',len(out['s']),len(out['x']),len(out['p']),os.path.getsize('/home/claude/repo/native/phone.json'))
