"""Adds music and sound effects to the voices, and joins them to the picture.

python3 sound.py <film>...    reads build/<film>/{voice.wav,cues.json,picture.mp4}, writes build/<film>/<film>.mp4
All sounds are made here with numpy, so there is nothing to license.
"""
import sys,json,subprocess,os,numpy as np,soundfile as sf
sys.path.insert(0,'scripts')
from films import FILMS
SR=44100; rng=np.random.default_rng(4)
tt=lambda d:np.arange(int(d*SR))/SR
def band(x,lo,hi):
    X=np.fft.rfft(x); f=np.fft.rfftfreq(len(x),1/SR); X*=1/(1+(lo/np.maximum(f,1))**4)/(1+(f/hi)**4); return np.fft.irfft(X,len(x))
hz=lambda m:440*2**((m-69)/12)
# ---- effects
def pop(p=0): t=tt(.09); return .5*np.sin(2*np.pi*(520+p*60)*t*(1+1.6*t))*np.exp(-t*55)
def whoosh(): t=tt(.42); return band(rng.normal(size=len(t)),500,3200)*np.sin(np.pi*t/.42)**2*.9
def beep(): t=tt(.14); return .3*np.sign(np.sin(2*np.pi*1180*t))*np.minimum(1,(.14-t)*90)*np.minimum(1,t*300)*.5
def ding(): t=tt(1.4); return sum(a*np.sin(2*np.pi*f*t)*np.exp(-t*d) for f,a,d in((1318.5,.3,3),(2637,.12,5),(1975.5,.16,4)))
def boom(): t=tt(1.8); return np.tanh(3*(np.sin(2*np.pi*(70*t-12*t*t))*np.exp(-t*2.6)+band(rng.normal(size=len(t)),30,420)*np.exp(-t*3.2)*2.2))*.9
def buzz(): t=tt(.32); return .22*np.sign(np.sin(2*np.pi*150*t))*np.minimum(1,(.32-t)*30)
def puff(): t=tt(.3); return band(rng.normal(size=len(t)),900,6000)*np.exp(-t*16)*1.6
def scratch(): t=tt(.2); return band(rng.normal(size=len(t)),1500,5000)*(1-t/.2)*np.abs(np.sin(2*np.pi*38*t))*1.3
def bark():
    t=tt(.2); f=430*np.exp(-t*4)+130; ph=2*np.pi*np.cumsum(f)/SR; x=sum(np.sin(k*ph)/k for k in range(1,14))+.5*rng.normal(size=len(t))
    return band(x,350,1900)*np.minimum(1,t*110)*np.exp(-t*13)*1.5
def clap(d=1.9):
    x=np.zeros(int(d*SR)); 
    for _ in range(260):
        i=int(rng.beta(1.3,1.9)*(len(x)-3000)); n=2400; x[i:i+n]+=band(rng.normal(size=n),700,3800)*np.exp(-np.arange(n)/300)*rng.uniform(.05,.22)
    return x*1.3
# ---- music: a soft plucked chord pattern, a round bass and a brushed beat, looped under the voice
ROOT=dict(C=60,F=65,G=67,Am=69,Dm=62)
PROG={'maj':[(0,4,7,14),(-3,0,4,7),(5,9,12,16),(7,11,14,17)],'min':[(0,3,7,14),(-4,0,3,7),(3,7,10,14),(-2,2,5,9)]}
def music(key,bpm,dur):
    r=ROOT[key]-12 if ROOT[key]>64 else ROOT[key]; prog=PROG['min' if key.endswith('m') else 'maj']; b=60/bpm; n=int((dur+3)*SR); L=np.zeros((n,2))
    def add(t0,x,g,pan=0):
        i=int(t0*SR); j=min(n,i+len(x)); 
        if i<n: L[i:j,0]+=x[:j-i]*g*(1-max(0,pan)*.5); L[i:j,1]+=x[:j-i]*g*(1+min(0,pan)*.5)
    def pluck(m,d=.9): t=tt(d); f=hz(m); return (np.sin(2*np.pi*f*t)+.35*np.sin(4*np.pi*f*t)*np.exp(-t*7)+.12*np.sin(6*np.pi*f*t)*np.exp(-t*14))*np.exp(-t*4.2)*np.minimum(1,t*250)
    def bass(m,d): t=tt(d); f=hz(m); return np.tanh(1.4*np.sin(2*np.pi*f*t))*np.exp(-t*2.4)*np.minimum(1,t*120)*np.minimum(1,(d-t)*40)
    ht=tt(.05); hat=band(rng.normal(size=len(ht)),6000,14000)*np.exp(-ht*80); kt=tt(.2); kick=np.sin(2*np.pi*(52*kt+9*(1-np.exp(-kt*30))/3))*np.exp(-kt*17); st=tt(.13); snap=band(rng.normal(size=len(st)),1200,5200)*np.exp(-st*38)
    bar=0; t=0
    while t<dur+1:
        c=prog[bar%4]; lo=c[0]+r-24+(12 if c[0]+r-24<33 else 0)
        for q,k in enumerate((0,2,1,3,2,1,3,2)): add(t+q*b/2+(.02 if q%2 else 0),pluck(c[k]+r),.085*(1 if q%4==0 else .75),(-.5 if q%2 else .5))
        add(t,bass(lo,b*1.4),.2); add(t+b*2.5,bass(lo+7 if bar%2 else lo,b*.9),.15)
        if bar>0:
            for q in(0,2): add(t+q*b,kick,.3)
            for q in(1,3): add(t+q*b,snap,.09,.2)
            for q in range(8): add(t+q*b/2,hat,.035,-.4)
        t+=4*b; bar+=1
    return L
def effects(name,d):
    C={c['id']:c for c in d['cues']}; E=[]; a=lambda i:C[i]['t0']; z=lambda i:C[i]['t1']
    e=lambda t,x,g=.5:E.append((t,x,g))
    for c in d['cues']:
        if c['who']!='n': e(c['t0']-.09,pop(),.45)
        else:
            for k,p in enumerate(c['parts']):
                if p[2]!='n': e(p[0]-.07,pop(k),.4)
    W=SWIPES[name].split()
    for i in W: e(a(i)-.36,whoosh(),.22)
    if name=='how-are-you': e(a('b1')+3.2,pop(3),.5); e(a('d4')+.2,beep(),.45); e(a('h3')+.5,scratch(),.35)
    if name=='can-i-bark-here':
        e(z('a2')+.2,bark(),.5); e(z('a2')+.42,bark(),.45); p=C['b1']['parts'][4][0]; e(p-.18,bark(),.22); e(a('d4')+.1,puff(),.45); e(a('f2')+.35,puff(),.35)
        e(z('f4')-.1,bark(),.5); e(z('f4')+.14,bark(),.45)
    if name=='houston': e(z('a2')+.12,boom(),.75); e(a('a5')-.2,beep(),.25); e(a('d1')+3.2,whoosh(),.2); e(a('d2')+2.2,scratch(),.35); e(a('d2')+2.9,pop(4),.5)
    if name=='break-a-leg': e(a('b2')+(z('b2')-a('b2'))*.5+.9,scratch(),.35); e(a('b2')+(z('b2')-a('b2'))*.5+1.5,boom()[:SR],.16); e(a('d3')+.6,buzz(),.4); e(a('e1')+1.6,clap(),.55)
    if name=='may-the-force': e(a('d1')+C['d1']['parts'][3][0]-a('d1')+.25,buzz(),.3); e(a('e1')+.3,pop(2),.4)
    if name=='already-taken': e(a('h3')+1.6,scratch(),.4); [e(a('c1')+3.1+i*.95,buzz(),.22) for i in range(3)]; e(z('d1')-.75,pop(4),.5)
    if name=='fear-itself': e(a('h1')+.1,boom()[:SR],.2); e(a('b2')+1.3,whoosh(),.25); e(a('d1')+2.2,clap(),.3)
    if name=='how-you-doin': e(z('h2')-.05,ding(),.3); e(z('a2')-.05,ding(),.3); [e(z('a2')+.5+i*.28,pop(-3),.35) for i in range(3)]; e(C['b3']['parts'][1][0]+.6,pop(-4),.5); e(a('b5')+3.7,ding(),.3); e(a('d1')+.7,ding(),.3); e(a('d1')+1.7,whoosh(),.3)
    if name=='nine-lives': e(a('h1')+1.9,pop(5),.6); e(a('a1')+1.1,whoosh(),.35); e(a('a1')+2.1,boom()[:SR//2],.25); e(a('b2')+2,whoosh(),.3); e(a('b4')-.3,buzz(),.25); e(a('c2')+1.7,boom()[:SR],.4); e(a('d1')+3.6,pop(-4),.5)
    if name=='coffee': [e(a(i)+.1,whoosh(),.2) for i in('a2','a3','a4')]; [e(a('b1')+q,pop(k),.45) for k,q in enumerate((1.2,2.4,3.7))]; e(C['d1']['parts'][1][0]-.1,scratch(),.3); e(a('d2')+1.9,whoosh(),.3)
    e(d['speech_end']+.2,ding(),.35)
    return E
SWIPES={'how-are-you':'a1 c1 c2 c3 d1 e1','can-i-bark-here':'b1 c1 d1 e1 f1','houston':'a1 a3 a4 b1 c1 d1 d2','break-a-leg':'a1 b1 b2 b4 c1 d1 d3 e1','already-taken':'a1 b1 c1 c3 d1','fear-itself':'a1 b1 c1 c2 d1','how-you-doin':'a1 b1 b2 b5 c1','nine-lives':'a1 b1 b3 c1 d1','coffee':'a1 b1 c1 d1','may-the-force':'a1 b1 c1 c3 c5 d1 e1 e2'}
def main(name):
    B=f'build/{name}'; d=json.load(open(B+'/cues.json')); v,_=sf.read(B+'/voice.wav',dtype='float32'); n=int(d['dur']*SR); V=np.zeros(n); V[:min(n,len(v))]=v[:n]
    m=music(*FILMS[name]['music'],d['dur'])[:n]
    # duck the music while someone is speaking
    e=np.array(d['env']+[0]*200); on=np.convolve((e>.06).astype(float),np.ones(13)/13,'same'); duck=1-.62*np.clip(on*1.6,0,1); g=np.interp(np.arange(n)/SR,np.arange(len(e))/30,duck)
    t=np.arange(n)/SR; g*=np.clip(t/.4,0,1)*np.clip((d['dur']-t)/1.6,0,1); X=np.stack([V,V],1)+m*g[:,None]*.8
    for q,x,a in effects(name,d):
        i=max(0,int(q*SR)); j=min(n,i+len(x)); 
        if i<n: X[i:j]+=(x[:j-i]*a*.42)[:,None]
    sf.write(B+'/mix.wav',np.clip(X/max(1,np.abs(X).max()/.97),-1,1),SR)
    r=subprocess.run(['ffmpeg','-hide_banner','-i',B+'/mix.wav','-af','loudnorm=I=-14:TP=-1.5:LRA=11:print_format=json','-f','null','-'],capture_output=True,text=True).stderr; q=json.loads(r[r.rindex('{'):])
    af=f"loudnorm=I=-14:TP=-1.5:LRA=11:measured_I={q['input_i']}:measured_TP={q['input_tp']}:measured_LRA={q['input_lra']}:measured_thresh={q['input_thresh']}:offset={q['target_offset']}"
    subprocess.run(['ffmpeg','-y','-loglevel','error','-i',B+'/picture.mp4','-i',B+'/mix.wav','-c:v','copy','-af',af,'-ar','48000','-c:a','aac','-b:a','192k','-shortest','-movflags','+faststart',f'{B}/{name}.mp4'],check=True); print(name,q['input_i'],'done')
if __name__=='__main__': [main(x) for x in (sys.argv[1:] or FILMS)]
