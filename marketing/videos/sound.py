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
# one sound for "a word lands" and one for "the scene changes", per look
def spark(): t=tt(.26); return (band(rng.normal(size=len(t)),2500,9000)*.8+.35*np.sign(np.sin(2*np.pi*120*t)))*np.exp(-t*13)*(rng.random(len(t)//400+1).repeat(400)[:len(t)]>.35)
def hum(): t=tt(.7); return .3*np.tanh(2*np.sin(2*np.pi*120*t))*np.minimum(1,t*60)*np.exp(-t*5)+spark_pad(.7)
def spark_pad(d): x=np.zeros(int(d*SR)); s=spark(); x[:len(s)]=s; return x
def paper(): t=tt(.3); return band(rng.normal(size=len(t)),1200,7500)*(np.exp(-t*20)+.5*np.exp(-((t-.13)/.03)**2))*1.5
def slap(): t=tt(.12); return band(rng.normal(size=len(t)),500,4500)*np.exp(-t*60)*1.7+.5*np.sin(2*np.pi*170*t)*np.exp(-t*45)
def thump(): t=tt(.4); return np.sin(2*np.pi*(62*t+5*(1-np.exp(-t*40))))*np.exp(-t*11)*1.1+band(rng.normal(size=len(t)),700,3500)*np.exp(-t*70)
def tick(): t=tt(.06); return band(rng.normal(size=len(t)),1800,6500)*np.exp(-t*110)*1.8
def static(): t=tt(.24); return band(rng.normal(size=len(t)),900,8000)*np.minimum(1,(.24-t)*20)*.8
LOOK={'camera':(pop,static,.4,.2),'neon':(spark,hum,.3,.4),'titles':(tick,thump,.5,.5),'collage':(slap,paper,.45,.4)}
SCENES={'can-i-bark-here':('camera','b1 c1 f1'),'how-are-you':('camera','a1 c2 c3 e1'),
 'houston':('neon','h2 a1 a2 a4 b1 c1 d1 d2'),'may-the-force':('neon','a1 b1 c1 c3 c5 d1 e1 e2'),'how-you-doin':('neon','a1 b1 b2 b5 c1 d1'),
 'already-taken':('titles','h2 a1 b1 c1 c3 d1'),'fear-itself':('titles','a1 b1 b2 c1 c2 d1'),
 'break-a-leg':('collage','h2 a1 b1 b2 b4 c1 d1 d2 d3 e1'),'nine-lives':('collage','h2 a1 b1 b2 b3 b4 c1 c2 d1'),'coffee':('collage','a1 a2 a3 a4 b1 c1 c2 c3 d1 d2')}
def effects(name,d):
    """Every sound sits on something that moves: times are the same beats the film's drawing uses."""
    C={c['id']:c for c in d['cues']}; E=[]; a=lambda i:C[i]['t0']; z=lambda i:C[i]['t1']; b=lambda i,f:a(i)+(z(i)-a(i))*f
    e=lambda t,x,g=.5:E.append((t,x,g)); look,sc=SCENES[name]; word,cut,gw,gc=LOOK[look]
    for i in sc.split(): e(a(i)-.16,cut(),gc)
    for c in d['cues']:
        if c['who']!='n':
            if c['id'] not in sc.split(): e(c['t0']-.07,word(),gw)
        else: [e(p[0]-.07,word(),gw) for p in c['parts'] if p[2]!='n']
    w=lambda i,*fs:[e(b(i,f),word(),gw) for f in fs]
    if name=='can-i-bark-here':
        e(z('a2')+.2,bark(),.5); e(z('a2')+.42,bark(),.45); e(C['b1']['parts'][3][0]-.2 if len(C['b1']['parts'])>3 else b('b1',.7),bark(),.18); e(z('f4')-.1,bark(),.5); e(z('f4')+.14,bark(),.45)
        for i,f in(('d4',0),('e2',.6),('e3',.6)): e(b(i,f)+.08,puff(),.35)
    if name=='how-are-you': e(a('h3')+.45,scratch(),.35); w('b2',.16,.5,.74); w('c1',.55); w('c2',.1,.5,.63,.82); w('c3',.72); e(b('d4',.3),ding(),.3); e(a('d2'),beep(),.3); e(b('e3',.75),pop(2),.4)
    if name=='houston': e(b('h2',.62),buzz(),.3); e(z('a2')+.12,boom(),.75); e(a('a5')-.2,beep(),.25); e(b('c1',.42),spark(),.4); e(b('d1',.27),buzz(),.25); [e(b('d1',.62)+.3+i*.2,ding(),.12) for i in range(3)]; e(b('d2',.4),scratch(),.35); e(b('d2',.4)+.5,spark(),.35); e(b('d2',.78),slap(),.5)
    if name=='may-the-force': e(a('h1')+.8,hum(),.45); e(b('h1',.68),spark(),.3); e(b('a1',.78),spark(),.3); e(a('b1')+.7,whoosh(),.25); e(C['d1']['parts'][3][0]+.25,buzz(),.3)
    if name=='how-you-doin': e(z('h2')-.25,ding(),.25); e(a('a3')-.05,spark(),.4); w('b1',.56); e(b('b1',.56)+.3,ding(),.2); e(C['b3']['parts'][1][1]+.1,spark(),.4); e(C['b3']['parts'][1][1]+.75,thump(),.45); w('b3',.62); [e(b('b5',.4)+.3+i*.55,spark(),.35) for i in range(3)]; e(a('b5')+3.7,ding(),.25); w('c1',.7); e(a('d1')+.7,ding(),.25); e(a('d1')+1.7,hum(),.5); e(a('d1')+1.9,whoosh(),.3)
    if name=='already-taken': w('h1',.25); h=lambda t,g=.4:e(t-.03,thump(),g); h(b('h1',.55)); h(b('h1',.62)); h(a('h2')+(z('h2')-a('h2'))*.7,.4); h(b('h3',.45)+.1); w('h3',.75); h(b('a1',.2)-.2); w('a1',.45); [e(b('a1',.62)+.3+i*.14,tick(),.3) for i in range(20)]; e(b('a1',.9),ding(),.25); h(a('b1')+1.6,.3); h(b('b1',.55)); w('b1',.75); h(a('b3')+(z('b3')-a('b3'))*.55); w('c1',.22); [e(a('c1')+3.55+i*.95,buzz(),.2) for i in range(3)]; [e(a('d1')+i*.07,tick(),.25) for i in range(15)]; h(b('d1',.28)); h(b('d1',.5)); h(z('d1')-1.25); w('d1',(z('d1')-.75-a('d1'))/(z('d1')-a('d1')))
    if name=='fear-itself': h=lambda t,g=.4:e(t-.03,thump(),g); h(.18); h(.43); h(b('h1',.44)); h(b('h1',.44)+1,.5); [e(b('h1',.72)+.2+i*.17,ding()[:SR//3]*np.linspace(1,0,SR//3),.09) for i in range(8)]; h(b('a1',.3)); h(b('a1',.3)+.3); w('a1',.6); [h(a('a2')+(z('a2')-a('a2'))*f,.35) for f in(.55,.68)]; h(b('b1',.4)-.3,.3); w('b1',.4); e(a('b2')+1.25,whoosh(),.3); [h(b('c1',.32)+i*.5,.3) for i in range(3)]; [h(b('c1',.62)+i*.35,.3) for i in range(3)]; h(a('d1')+1.3); [e(b('d1',.46)+.2+i*.17,ding()[:SR//3]*np.linspace(1,0,SR//3),.08) for i in range(8)]; w('d1',.72); e(b('d1',.8),scratch(),.35)
    if name=='break-a-leg': w('h1',.28); [e(b('a1',.42+i*.16)+.3,thump(),.28) for i in range(4)]; w('b1',.5); e(a('b2')+.7,slap(),.45); w('b2',.5); e(b('b2',.8),scratch(),.4); w('b2',.92); e(b('b4',.3),scratch(),.2); [e(b('b4',.5)+i*.23,pop(i),.35) for i in range(3)]; w('c1',.22,.42,.74); w('d1',.3); e(b('d1',.6),ding(),.25); w('d3',.15,.3); e(b('d3',.55),buzz(),.35); e(b('e1',.62),ding(),.3); e(a('e1')+.9,clap(),.45)
    if name=='nine-lives': e(b('h1',.62),scratch(),.35); e(b('h1',.62)+.15,slap(),.5); e(b('a1',.2),whoosh(),.4); e(b('a1',.4),thump(),.5); w('a1',.72); e(b('a1',.72)+.5,slap(),.45); e(b('b1',.72),scratch(),.2); e(b('b1',.72)+.2,slap(),.45); w('b2',.28); e(b('b2',.58),whoosh(),.4); e(b('b3',.62),buzz(),.3); w('b5',.4); e(b('b5',.55),ding(),.2); w('c1',.5); e(b('c2',.8),thump(),.6); w('d1',.2,.58)
    if name=='coffee': w('h1',.5); e(b('h1',.66),whoosh(),.25); [e(a(i)+.05,whoosh(),.22) for i in('a2','a3','a4')]; w('a1',.12,.5,.62); [e(a('b1')+q+.3,slap(),.45) for q in(1.15,2.35)]; e(a('b1')+3.65,scratch(),.35); w('c1',.2); e(a('c4')+.05,scratch(),.2); e(C['d1']['parts'][1][0]+.05,scratch(),.25); e(a('d2')+.4,whoosh(),.3); e(a('d2')+1.8,slap(),.4)
    e(d['speech_end']+.2,ding(),.35)
    return E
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
