"""The sound under every style sample: the first lines of can-i-bark-here, music, and a few barks."""
import sys,json,numpy as np,soundfile as sf,subprocess
sys.path[:0]=['.','scripts']
import sound as S
SR=S.SR; LEN=13.4; d=json.load(open('build/can-i-bark-here/cues.json')); c={c['id']:c for c in d['cues']}; n=int(LEN*SR)
v,_=sf.read('build/can-i-bark-here/voice.wav',dtype='float32'); V=np.zeros(n); k=int((c['a2']['t1']+.12)*SR); V[:k]=v[:k]
t=np.arange(n)/SR; e=np.array(d['env']+[0]*200); on=np.convolve((e>.06).astype(float),np.ones(13)/13,'same'); g=np.interp(t,np.arange(len(e))/30,1-.62*np.clip(on*1.6,0,1)); g*=np.clip(t/.4,0,1)*np.clip((LEN-t)/1.5,0,1)
X=np.stack([V,V],1)+S.music('F',104,LEN)[:n]*g[:,None]*.8
for q,x,a in [(c['h2']['t0']-.09,S.pop(),.45),(c['a2']['t0']-.09,S.pop(),.45)]+[(c['a2']['t1']+.2+o,S.bark(),.5) for o in(0,.42,.95,1.35)]:
    i=int(q*SR); X[i:i+len(x)]+=(x[:n-i]*a*.42)[:,None]
import os; os.makedirs('build/styles',exist_ok=True); sf.write('build/styles/mix.wav',np.clip(X,-1,1),SR)
subprocess.run('ffmpeg -y -loglevel error -i build/styles/mix.wav -af loudnorm=I=-14:TP=-1.5:LRA=11 -ar 48000 -c:a aac -b:a 192k build/styles/sound.m4a',shell=True,check=True)
