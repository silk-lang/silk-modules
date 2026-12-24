#!/usr/bin/env python3
"""Differential fuzzing of the CFF charstring evaluator against the Silk original.

Builds the probe in cff_probe_original from the given the original Silk sources and cff_probe.silk,
then compares (1) fonts whose charstrings, subroutines and optionally Private
DICTs are mutated in place, including the production renderer, and (2) random
standalone Type 1 and Type 2 programs.
"""
import argparse, concurrent.futures as cf, glob, os, random, shutil, struct, subprocess, sys, tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DICTS = False

def tables(b):
    n=struct.unpack('>H',b[4:6])[0]
    t={}
    for i in range(n):
        tag,cs,off,ln=struct.unpack('>4sIII',b[12+16*i:28+16*i])
        t[tag]=(off,ln)
    return t

def index(b,at,v2):
    cw=4 if v2 else 2
    count=int.from_bytes(b[at:at+cw],'big')
    if count==0: return [],at+cw
    osz=b[at+cw]
    base=at+cw+1
    offs=[int.from_bytes(b[base+i*osz:base+(i+1)*osz],'big') for i in range(count+1)]
    data=base+(count+1)*osz-1
    return [(data+offs[i],data+offs[i+1]) for i in range(count)],data+offs[-1]

def dict_(b):
    ops={};stack=[];i=0
    while i<len(b):
        v=b[i]
        if v<=21:
            op=v;i+=1
            if v==12: op=1200+b[i];i+=1
            ops[op]=stack;stack=[]
        elif v==28: stack.append(struct.unpack('>h',b[i+1:i+3])[0]);i+=3
        elif v==29: stack.append(struct.unpack('>i',b[i+1:i+5])[0]);i+=5
        elif v==30:
            i+=1
            while True:
                x=b[i];i+=1
                if (x>>4)==15 or (x&15)==15: break
            stack.append(0)
        elif 32<=v<=246: stack.append(v-139);i+=1
        elif 247<=v<=250: stack.append((v-247)*256+b[i+1]+108);i+=2
        elif 251<=v<=254: stack.append(-(v-251)*256-b[i+1]-108);i+=2
        else: i+=1
    return ops

def regions(font):
    t=tables(font)
    v2=b'CFF2' in t
    off,ln=t[b'CFF2'] if v2 else t[b'CFF ']
    c=font[off:off+ln]
    out=[]
    if v2:
        hs=c[2];tl=struct.unpack('>H',c[3:5])[0]
        top=dict_(c[hs:hs+tl])
        topRange=(hs,hs+tl)
        g,_=index(c,hs+tl,True)
    else:
        hs=c[2]
        _,p=index(c,hs,False)
        tops,p=index(c,p,False)
        _,p=index(c,p,False)
        g,_=index(c,p,False)
        top=dict_(c[tops[0][0]:tops[0][1]])
        topRange=tops[0]
    out+= [('g',r) for r in g]
    if DICTS: out.append(('t',topRange))
    if 17 in top:
        cs,_=index(c,top[17][0],v2)
        out+=[('c',r) for r in cs]
    privs=[]
    if 1236 in top:
        fds,_=index(c,top[1236][0],v2)
        for s,e in fds:
            if DICTS: out.append(('f',(s,e)))
            d=dict_(c[s:e])
            if 18 in d: privs.append(d[18])
    elif 18 in top: privs.append(top[18])
    for pv in privs:
        if len(pv)<2: continue
        size,po=pv[0],pv[1]
        if DICTS: out.append(('p',(po,po+size)))
        d=dict_(c[po:po+size])
        if 19 in d:
            ls,_=index(c,po+d[19][0],v2)
            out+=[('l',r) for r in ls]
    lim=min(len(c),len(font)-off)
    return off,[(k,(s+off,min(e,lim)+off)) for k,(s,e) in out if min(e,lim)>s and s>=0]

OPS=list(range(0,32))+[255,28,12]
def mutate(font,rng):
    off,regs=regions(font)
    b=bytearray(font)
    for _ in range(rng.choice([1,1,2,3,5])):
        k,(s,e)=rng.choice(regs)
        i=rng.randrange(s,e)
        m=rng.randrange(8)
        if m==0: b[i]=rng.randrange(256)
        elif m==1: b[i]=rng.choice(OPS)
        elif m==2 and i+1<e: b[i]=12; b[i+1]=rng.choice([0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,20,21,22,23,24,26,27,28,29,30,33,34,35,36,37,38])
        elif m==3: b[i]=rng.choice([139,140,138,32,246,247,251,28,255])
        elif m==4: b[i]^=1<<rng.randrange(8)
        elif m==5:
            # random number then operator
            j=i
            for _ in range(rng.randrange(1,6)):
                if j<e: b[j]=rng.randrange(32,247); j+=1
            if j<e: b[j]=rng.choice(OPS)
        elif m==6:
            b[i]=rng.choice([10,29,11,14,15,16,23,24,1,3,18,19,20])
        else:
            for j in range(i,min(e,i+rng.randrange(2,12))): b[j]=rng.randrange(256)
    return bytes(b)


def run(exe, path, extra=()):
    try:
        p = subprocess.run([exe, *extra, path], capture_output=True, timeout=60)
        return p.returncode, p.stdout
    except subprocess.TimeoutExpired:
        return 'timeout', b''

def production_check(out):
    lines=out.decode().split('\n')
    draws={};prod=[]
    cur=None
    for ln in lines:
        if ln.startswith('g='):
            parts=ln.split()
            cur=(parts[0][2:],parts[1][2:])
            if 'nosubfont' in ln or 'subfont=' in ln:
                draws[cur+('draw0',)]=None;draws[cur+('draw1',)]=None
        elif ln.startswith(' draw0=') or ln.startswith(' draw1='):
            k,v=ln[1:].split('=',1)
            toks=v.split(' ')
            head=toks[0];vals=' '.join(toks[1:])
            draws[cur+(k,)]=(head,vals)
        elif ln.startswith('p='):
            prod.append(ln)
    bad=[]
    for ln in prod:
        a,b,c=ln.split(' ',2)
        k,v=c.split('=',1)
        key=(a[2:],b[2:],k)
        failed=v.endswith(' failed')
        if failed: v=v[:-7]
        v=v.strip()
        exp=draws.get(key)
        if exp is None:
            ok = failed and v==''
        else:
            head,vals=exp
            err=not (head=='none' or head.lstrip('-').isdigit())
            ok = (failed==err) and v==vals.strip()
        if not ok: bad.append((ln,exp))
    return bad


def mutation(args):
    original, silk, work, src, seed = args
    m = mutate(open(src, 'rb').read(), random.Random(seed))
    path = f'{work}/m{seed}.otf'
    open(path, 'wb').write(m)
    a = run(original, path)
    b = run(silk, path, ('--production',))
    main = b'\n'.join(l for l in b[1].split(b'\n') if not l.startswith(b'p=') and not l.startswith(b'production='))
    if a[1] == b'nocff\n' and main.startswith(b'font='):
        # The sfnt table reader of the original rejected the mutated header.
        os.remove(path)
        return None
    if a[0] != b[0] or a[1] != main:
        return path
    if production_check(b[1]):
        return path + ' (production)'
    os.remove(path)
    return None

def num(rng, v, type1):
    r=rng.random()
    if -107<=v<=107 and r<0.8: return bytes([v+139])
    if 108<=v<=1131 and r<0.9: v-=108; return bytes([247+v//256, v%256])
    if -1131<=v<=-108 and r<0.9: v=-v-108; return bytes([251+v//256, v%256])
    if -32768<=v<=32767 and r<0.95: return b'\x1c'+struct.pack('>h',v)
    return b'\xff'+struct.pack('>i',v if type1 else v*65536 if -32768<=v<32768 else v)

ONE=[1,3,4,5,6,7,8,9,10,11,13,14,15,16,18,19,20,21,22,23,24,25,26,27,29,30,31,0,2,17]
ESC=[0,1,2,3,4,5,6,7,9,10,11,12,14,15,16,17,18,20,21,22,23,24,26,27,28,29,30,33,34,35,36,37,8,13,19,25,31,38]
VALS=[0,1,2,3,-1,-2,4,5,7,10,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26,27,65,194,100,-100,500,-500,1000,32767,-32768,-107,-106,-105,-104]

def anyval(rng):
    r=rng.random()
    if r<0.6: return rng.choice(VALS)
    if r<0.85: return rng.randint(-300,300)
    if r<0.95: return rng.randint(-40000,40000)
    return rng.randint(-2**31,2**31-1)

def program(rng, type1, top):
    out=b''
    def n(v): return num(rng,v,type1)
    if top and rng.random()<0.7:
        if type1:
            if rng.random()<0.7: out+=n(rng.randint(-50,100))+n(rng.randint(0,900))+b'\x0d'
            else: out+=n(rng.randint(-50,100))+n(rng.randint(-20,20))+n(rng.randint(0,900))+n(rng.randint(-5,5))+b'\x0c\x07'
        elif rng.random()<0.5:
            out+=n(rng.randint(0,900))
    for _ in range(rng.randint(1,14)):
        r=rng.random()
        if r<0.35:
            for _ in range(rng.randint(1,7)): out+=n(anyval(rng))
        elif r<0.6:
            out+=bytes([rng.choice(ONE)])
        elif r<0.75:
            out+=bytes([12,rng.choice(ESC)])
        elif r<0.80 and type1:
            # flex
            out+=n(0)+n(1)+b'\x0c\x10'
            for _ in range(rng.choice([7,7,7,6,8])): out+=n(rng.randint(-50,50))+n(rng.randint(-50,50))+b'\x15'
            out+=n(rng.choice([50,20]))+n(rng.randint(-100,100))+n(rng.randint(-100,100))+n(3)+n(0)+b'\x0c\x10'
            out+=rng.choice([b'\x0c\x11\x0c\x11\x0c\x21',b'\x0c\x21',b'\x0c\x11\x0c\x21',b''])
        elif r<0.85 and type1:
            # hint replacement
            out+=n(rng.randint(0,5))+n(1)+n(3)+b'\x0c\x10'+rng.choice([b'\x0c\x11',b''])+b'\x0a'
        elif r<0.9:
            out+=n(rng.randint(-50,50))+n(rng.randint(-200,200))+n(rng.randint(-200,200))+n(rng.choice([65,66,194,195,0,300,-1]))+n(rng.choice([194,193,65,0,-5]))+(b'\x0c\x06' if rng.random()<0.6 else b'\x0e')
        elif r<0.95:
            # stems and masks
            for _ in range(rng.randint(1,6)): out+=n(rng.randint(-100,200))
            out+=bytes([rng.choice([1,3,18,23,19,20])])
            if rng.random()<0.5: out+=bytes([rng.randrange(256)])
        else:
            out+=n(rng.randint(-110,10))+bytes([rng.choice([10,29])])
    if rng.random()<0.6: out+=rng.choice([b'\x0e',b'\x09\x0e',b'\x0b'])
    if rng.random()<0.1 and len(out)>2:
        out=out[:rng.randrange(1,len(out))]
    return out

def build(seed):
    rng=random.Random(seed)
    type1=rng.random()<0.6
    hasW=rng.random()<0.4 and type1
    weights=[]
    if hasW:
        k=rng.choice([0,1,2,3,4])
        weights=[rng.randint(-65536,131072) for _ in range(k)]
    buildLen=rng.choice([0,8,32,40,64])
    chars=[b'']*130
    for g in [0,1,2,3,34,125,35,126]:
        chars[g]=program(rng,type1,True)
    subrs=[program(rng,type1,False) for _ in range(rng.choice([0,3,6]))]
    globs=[program(rng,type1,False) for _ in range(rng.choice([0,2,4]))]
    out=bytes([1 if type1 else 2, 1 if hasW else 0, len(weights)])
    for w in weights: out+=struct.pack('>i',w)
    out+=struct.pack('>HHHH',buildLen,len(chars),len(subrs),len(globs))
    for p in chars+subrs+globs: out+=struct.pack('>H',len(p))+p
    return out


def programs(args):
    original, silk, work, seed = args
    path = f'{work}/p{seed}.bin'
    open(path, 'wb').write(build(seed))
    a = run(original, path, ('--programs',))
    b = run(silk, path, ('--programs',))
    if a != b:
        return path
    os.remove(path)
    return None


def main():
    global DICTS
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--build-reference', type=Path, required=True, metavar='FONTS', help='path to modules/lib/fonts')
    parser.add_argument('--silk', default=os.environ.get('SILK', 'silk'))
    parser.add_argument('--mutations', type=int, default=2000)
    parser.add_argument('--programs', type=int, default=2000)
    parser.add_argument('--seed', type=int, default=0)
    parser.add_argument('--dicts', action='store_true', help='also mutate Top, Font and Private DICTs')
    args = parser.parse_args()
    DICTS = args.dicts
    temp = Path(tempfile.mkdtemp(prefix='cff-fuzz-'))
    shutil.copytree(args.build_reference/'modules/types', temp/'modules/types')
    shutil.copytree(args.build_reference/'modules/parse', temp/'modules/parse')
    shutil.copytree(ROOT/'fonts/parse_harness/cff_probe_original', temp/'cffprobe')
    subprocess.run([os.environ.get('ORIGINAL_SILKC', 'silkc'), 'build', '--ignore-silk-version', '--ignore-warnings', '--release'],
                   cwd=temp/'cffprobe', check=True, capture_output=True)
    original, = (temp/'cffprobe/build').glob('*/release/cffprobe')
    silk = temp/'silk-probe'
    subprocess.run([args.silk, '--root', '.', '--backend=direct', '-O3', '-o', silk, 'fonts/parse_harness/cff_probe.silk'],
                   cwd=ROOT, check=True)
    fixtures = temp/'fixtures'
    subprocess.run([args.silk, 'task', 'generate-cff', fixtures], cwd=ROOT/'fonts/maintenance', check=True, capture_output=True)
    fonts = []
    for path in sorted(glob.glob(str(fixtures/'*'))) + sorted(glob.glob(str(ROOT/'fonts/fixtures/*.otf'))) + sorted(glob.glob(str(ROOT/'fonts/fixtures/axes/*.otf'))):
        try:
            if regions(open(path, 'rb').read())[1] and 'offset-11' not in path:
                fonts.append(path)
        except Exception:
            pass
    work = temp/'work'
    work.mkdir()
    failures = []
    with cf.ThreadPoolExecutor(os.cpu_count() or 4) as ex:
        jobs = [(original, silk, work, fonts[i % len(fonts)], args.seed+i) for i in range(args.mutations)]
        failures += [r for r in ex.map(mutation, jobs) if r]
        jobs = [(original, silk, work, args.seed+i) for i in range(args.programs)]
        failures += [r for r in ex.map(programs, jobs) if r]
    print(f'{args.mutations} font mutations over {len(fonts)} fonts and {args.programs} program sets, {len(failures)} differences')
    for f in failures[:20]:
        print(f)
    if failures:
        sys.exit(1)
    shutil.rmtree(temp)


if __name__ == '__main__':
    main()
