# Reads the downloaded card files as plain text. Nothing from them is executed.
import re,json,os,collections
TOK=re.compile(r'''\s+|//[^\n]*|/\*.*?\*/|("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`)|(-?\d+(?:\.\d+)?)|([A-Za-z_$][\w$]*)|([{}\[\]:,])|(.)''',re.S)
def unq(s):
    q=s[1:-1];return re.sub(r'\\(u[0-9a-fA-F]{4}|.)',lambda m:chr(int(m[1][1:],16)) if m[1][0]=='u' and len(m[1])==5 else {'n':'\n','t':'\t'}.get(m[1],m[1]),q,flags=re.S)
def toks(s):
    for m in TOK.finditer(s):
        if m[1]:yield('s',unq(m[1]))
        elif m[2]:yield('n',float(m[2]) if '.' in m[2] else int(m[2]))
        elif m[3]:yield('i',m[3])
        elif m[4]:yield('p',m[4])
        elif m[5]:yield('x',m[5])
def val(t,i):
    k,v=t[i]
    if (k,v)==('p','{'):
        o={};i+=1
        while t[i]!=('p','}'):
            if t[i]==('p',','):i+=1;continue
            key=str(t[i][1]);assert t[i][0] in'sin';i+=1
            if t[i]==('p',':'):o[key],i=val(t,i+1)
            else:o[key]=None
        return o,i+1
    if (k,v)==('p','['):
        a=[];i+=1
        while t[i]!=('p',']'):
            if t[i]==('p',','):i+=1;continue
            x,i=val(t,i);a.append(x)
        return a,i+1
    if k=='i':return{'true':True,'false':False}.get(v),i+1
    assert k in'sn',(k,v);return v,i+1
def load(f):
    s=open(f,encoding='utf-8').read();m=re.search(r'const \w+\s*:\s*\w+\s*=\s*',s)
    return val(list(toks(s[m.end():])),0)[0]
out={};bad=[]
for root in('data','data-asia'):
    S={};b='/tmp/tdx/'+root
    for d,_,fs in os.walk(b):
        for f in fs:
            if not f.endswith('.ts'):continue
            p=os.path.join(d,f);r=os.path.relpath(p,b).split(os.sep)
            if len(r)==1:continue
            try:o=load(p)
            except Exception as e:bad.append((p,repr(e)[:80]));continue
            s=S.setdefault(r[0]+'/'+(r[1][:-3] if len(r)==2 else r[1]),{'serie':r[0],'cards':[]})
            if len(r)==2:s['set']=o
            else:s['cards'].append({'n':r[2][:-3],**o})
    out[root]=S
json.dump(out,open('/tmp/tdx.json','w'),ensure_ascii=False)
print('bad',len(bad),bad[:4]);V=collections.Counter()
for s in out['data'].values():
    for c in s['cards']:
        v=c.get('variants')
        if isinstance(v,list):
            for x in v:V['+'.join(str(x[k]) for k in('type','subtype','size','stamp','foil') if x.get(k))]+=1
        else:V[json.dumps(v)]+=1
print(len(V),V.most_common(45))
L=collections.Counter()
for r in out:print(r,len(out[r]),sum(len(s['cards'])for s in out[r].values()))
for s in out['data-asia'].values():
    for l in {x for c in s['cards'] for x in (c.get('name') or {})}:L[l]+=1
print(L);j=[(k,s) for k,s in out['data-asia'].items() if s['serie']=='SV'];print(json.dumps(j[3][1],ensure_ascii=False)[:900])
