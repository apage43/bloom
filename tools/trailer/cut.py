#!/usr/bin/env python3
"""The trailer's cut, as a bloodshot project. Everything sits on the score's beat: 126 to the minute.
   cut.py [garden]   'garden' goes on past the last shot: the dam falls and the garden comes"""
import json, os, subprocess, sys
garden = 'garden' in sys.argv
TOOLS = os.path.dirname(os.path.abspath(__file__))
AUDIO = TOOLS + '/../../audio/'
BEAT = 60/126; F = lambda b: round(b*BEAT*60)
# first beat, shot, seconds into it, louder or softer (dB)
# to beat 16 a grim shooter, nothing in flower; then the first field goes up; then the boss is shot, the dam falls and the garden comes
SHOTS = [(0,'tank',.30,0),(2,'court',.90,1),(4,'pit1',.10,0),(7,'maul_L',.46,1),(8,'wake',.95,3),(11,'hammer',.45,2),(14,'hammer',2.81,3),
 (16,'bridge',.55,0),(19,'launch',.93,0),(24,'sun',.2,0),(27,'furnace',.15,0),(30,'fall',.0,2)]
# first beat, last beat, file, bar it starts on, dB, fade out in beats
if garden:
    SHOTS += [(45,'lake2',.2,2)]; END = 52; TITLE = 46.25
    MUSIC = [(0,32,'bud',27,0,.9),(40,END,'bud-turn-low',3,5,4)]
else: # black as the last shot goes off, heard and not seen; one petal; then the theme's last chord, and the title
    SHOTS += [(31,'petals',0,0)]; END = 41; TITLE = 33
    MUSIC = [(0,31,'bud',27,0,.12),(33,END,'bud-turn-low',1+36.05/(4*BEAT),7,3.5)]
WORDS = [('bloom',TITLE,END,2.6,0)]
media, clips = {}, []
for i,(b,shot,t,db) in enumerate(SHOTS):
    e = SHOTS[i+1][0] if i+1 < len(SHOTS) else END
    at, n, in_ = F(b), F(e)-F(b), round(t*60)
    media[shot] = f'../shots/{shot}.mp4'; media[shot+'_s'] = f'../shots/{shot}.wav'
    clips.append(dict(id=f'p{i:02}',track=0,src=shot,at=at,**{'in':in_},duration=n,audio=False))
    clips.append(dict(id=f's{i:02}',track=10+i%2,src=shot+'_s',at=at,**{'in':in_},duration=n,gain_db=db-2,fade_in=2,fade_out=3))
os.makedirs('music', exist_ok=True)
if garden: # the roar of the dam sinks as the trees grow, and its water runs on under the next picture
    subprocess.run(['ffmpeg','-v','error','-y','-i','../shots/fall.wav','-af',"volume=eval=frame:volume='pow(10,-(13*clip((t-4.5)/2.3,0,1))/20)',afade=t=out:st=7.4:d=1.7",'-c:a','pcm_s24le','music/roar.wav'],check=True)
else:
    subprocess.run(['ffmpeg','-v','error','-y','-i','../shots/fall.wav','-af',"afade=t=out:st=0.62:d=0.75",'-c:a','pcm_s24le','music/roar.wav'],check=True)
    if not os.path.exists('petals.mp4'): subprocess.run([sys.executable,TOOLS+'/petals.py',str((F(END)-F(31))/60),'petals.mp4'],check=True)
    media['petals'] = 'petals.mp4'; del media['petals_s']; clips = [c for c in clips if c['src'] != 'petals_s']
media['fall_s'] = 'music/roar.wav'
for c in clips:
    if c['src'] == 'fall_s': c['duration'] = min((9 if garden else 2)*60, F(END)-c['at']); c['track'] = 13
for i,(b,e,f,bar,db,out) in enumerate(MUSIC):
    first = round((bar-1)*4*BEAT*48000 - (b*BEAT*48000 - F(b)*800)); n = F(e)-F(b); pad = max(0,-first); first = max(0,first)
    subprocess.run(['ffmpeg','-v','error','-y','-i',AUDIO+f+'.ogg','-af',f'atrim=start_sample={first},asetpts=N/SR/TB,adelay={pad}S:all=1,apad,atrim=end_sample={n*800}','-c:a','pcm_s24le',f'music/m{i}.wav'],check=True)
    media[f'm{i}'] = f'music/m{i}.wav'
    clips.append(dict(id=f'm{i}',track=20,src=f'm{i}',at=F(b),**{'in':0},duration=n,gain_db=db-1.5,fade_out=max(1,round(out*BEAT*60))))
for i,(w,b,e,fi,fo) in enumerate(WORDS):
    media[w] = f'letters/{w}.png'; n = F(e)-F(b); fi = round(fi*BEAT*60); fo = round(fo*BEAT*60)
    keys = ([dict(at=0,value=0,ease='smooth'),dict(at=fi,value=1)] if fi else [dict(at=0,value=1)]) + ([dict(at=n-fo,value=1,ease='smooth'),dict(at=n-1,value=0)] if fo else [])
    grow = [dict(at=0,value=1),dict(at=n-1,value=1.05)] if w in ('kill2','blooms','dam') else 1
    clips.append(dict(id='w_'+w,track=30+i,src=w,at=F(b),**{'in':0},duration=n,transform=dict(ty=0 if garden else 205,opacity=keys if len(keys)>1 else 1,scale_x=grow,scale_y=grow)))
if garden:
    media['shade'] = dict(type='gradient',**{'from':'#0a1420B0','to':'#0a142000'},angle=90)
    clips.append(dict(id='shade',track=25,src='shade',at=F(46),**{'in':0},duration=F(END)-F(46),rect=[0,0,1920,760],transform=dict(opacity=[dict(at=0,value=0,ease='smooth'),dict(at=60,value=1)])))
json.dump(dict(version=1,rate='60',size=[1920,1080],media=media,clips=clips),open('edit.json','w'),indent=1)
print(F(END),'frames',F(END)/60,'s')
