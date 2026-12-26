"""Records every line with free voices that run on this machine, and writes build/<film>/{voice.wav,cues.json}.

python3 voice.py                      every film
python3 voice.py houston              one film
python3 voice.py houston:a5,c3        only those lines, keeping the rest of the recording
"""
import sys,os,json,re,difflib,subprocess,numpy as np,soundfile as sf
sys.path.insert(0,'scripts')
from films import FILMS
import sherpa_onnx as so
M=os.environ.get('MODELS','/home/claude/dl')
S=M+'/st3/sherpa-onnx-supertonic-3-tts-int8-2026-05-11/'; K=M+'/kok/kokoro-multi-lang-v1_0/'; W=M+'/wh/sherpa-onnx-whisper-turbo/turbo-'
SR=44100; NARRATOR=7
CAST=dict(mia=3,sami=16,ben=11,khalid=16,khalid2=16,guard=17,fem=2,film=14,jack=13,amy=1,clerk=14)   # Kokoro speaker numbers
def load():
    m=so.OfflineTtsSupertonicModelConfig(duration_predictor=S+'duration_predictor.int8.onnx',text_encoder=S+'text_encoder.int8.onnx',vector_estimator=S+'vector_estimator.int8.onnx',vocoder=S+'vocoder.int8.onnx',tts_json=S+'tts.json',unicode_indexer=S+'unicode_indexer.bin',voice_style=S+'voice.bin')
    a=so.OfflineTts(so.OfflineTtsConfig(model=so.OfflineTtsModelConfig(supertonic=m,num_threads=2)))
    k=so.OfflineTtsKokoroModelConfig(model=K+'model.onnx',voices=K+'voices.bin',tokens=K+'tokens.txt',data_dir=K+'espeak-ng-data',dict_dir=K+'dict',lexicon=K+'lexicon-us-en.txt')
    return a,so.OfflineTts(so.OfflineTtsConfig(model=so.OfflineTtsModelConfig(kokoro=k,num_threads=2)))
def trim(x,sr):
    e=np.convolve(np.abs(x),np.ones(400)/400,'same'); i=np.where(e>.006)[0]
    return x[max(0,i[0]-int(.03*sr)):i[-1]+int(.08*sr)] if len(i) else x
def rs(x,sr):
    if sr==SR: return x
    n=int(len(x)*SR/sr); return np.interp(np.arange(n)*sr/SR,np.arange(len(x)),x).astype(np.float32)
def level(x):
    v=x[np.abs(x)>.02]; return x*(.11/ (np.sqrt((v**2).mean())+1e-6)) if len(v) else x
def ar(t,text,seed=0,speed=.97,lang='ar'):
    g=so.GenerationConfig(); g.sid=NARRATOR; g.num_steps=16; g.speed=speed; g.extra['lang']=lang
    a=t.generate(text,g); return level(trim(np.array(a.samples,np.float32),a.sample_rate)) if a.sample_rate==SR else level(rs(trim(np.array(a.samples,np.float32),a.sample_rate),a.sample_rate))
def en(t,text,who,speed=1.0):
    a=t.generate(text,sid=CAST[who],speed=speed); return level(rs(trim(np.array(a.samples,np.float32),a.sample_rate),a.sample_rate))
norm=lambda s:re.sub('[^ء-ي ]','',re.sub('[\u064b-\u0670ـ]','',s)).replace('أ','ا').replace('إ','ا').replace('آ','ا').replace('ة','ه').replace('ى','ي').replace('  ',' ').strip()
def main(names):
    ta,te=load(); 
    R={l:so.OfflineRecognizer.from_whisper(encoder=W+'encoder.int8.onnx',decoder=W+'decoder.int8.onnx',tokens=W+'tokens.txt',language=l,num_threads=2) for l in('ar','en')}
    def hear(x,l):
        st=R[l].create_stream(); st.set_option("max_tokens_per_second","25"); st.accept_waveform(16000,np.interp(np.arange(int(len(x)*16000/SR))*SR/16000,np.arange(len(x)),x).astype(np.float32)); R[l].decode_stream(st); return st.result.text.strip()
    def best(text):
        """Up to four takes; keep the one a listener (Whisper) understands best."""
        b=None
        for sp in(.97,.95,1.0,.93):
            x=ar(ta,text,speed=sp); h=hear(x,'ar'); r=difflib.SequenceMatcher(None,norm(h),norm(text)).ratio()
            if b is None or r>b[0]: b=(r,x,h)
            if r>.97: break
        return b
    for name in names:
        name,_,only=name.partition(':'); only=only.split(',') if only else None
        if only: was={c['id']:c for c in json.load(open(f'build/{name}/cues.json'))['cues']}; tape=sf.read(f'build/{name}/voice.wav',dtype='float32')[0]
        f=FILMS[name]; out=[np.zeros(int(.25*SR),np.float32)]; t=.25; cues=[]
        for id,who,text,o in f['lines']:
            segs=o.get('parts') or [(who,o.get('say',text))]; ch=[]; pos=0; marks=[]
            if only and id not in only:   # keep the earlier take
                c=was[id]; ch=[tape[int(c['t0']*SR):int(c['t1']*SR)]]; marks=[[round(a-c['t0']+t,3),round(b-c['t0']+t,3),w,s] for a,b,w,s in c['parts']]; segs=[]
            for i,(w,s) in enumerate(segs):
                if w=='n':
                    r,x,h=best(s); 
                    if r<.97: print(f'  {name}/{id} {r:.2f} heard: {h}',flush=True)
                elif w in('tr','nl'): x=ar(ta,s,speed=.9,lang=w); print(f'  {name}/{id} [{w}]',hear(x,'en'),flush=True)   # one foreign word, same narrator
                else:
                    x=en(te,s.replace('*','').replace('| ',''),w,o.get('speed',1.0))
                    if who!='n': print(f'  {name}/{id} [{w}] {hear(x,"en")}',flush=True)
                if i: ch.append(np.zeros(int(.13*SR),np.float32)); pos+=.13
                marks.append([round(t+pos,3),round(t+pos+len(x)/SR,3),w,re.sub('[\u064b-\u0652]','',s)]); ch.append(x); pos+=len(x)/SR
            x=np.concatenate(ch); d=len(x)/SR; gap=o.get('gap',.12)+.1
            cues.append(dict(id=id,who=who,text=o.get('cap',text),ar=o.get('ar'),t0=round(t,3),t1=round(t+d,3),parts=marks))
            out+= [x,np.zeros(int(gap*SR),np.float32)]; t+=d+len(out[-1])/SR
        v=np.concatenate(out); os.makedirs(f'build/{name}',exist_ok=True); sf.write(f'build/{name}/voice.wav',v,SR)
        hop=SR//30; n=len(v)//hop; env=[round(float(min(1,np.sqrt((v[i*hop:(i+1)*hop]**2).mean())*6)),2) for i in range(n)]
        json.dump(dict(name=name,title=f['title'],cues=cues,speech_end=round(t,3),dur=round(t+3.0,2),env=env),open(f'build/{name}/cues.json','w'),ensure_ascii=False)
        print(name,round(t+3,1),'s',flush=True)
if __name__=='__main__': main(sys.argv[1:] or list(FILMS))
