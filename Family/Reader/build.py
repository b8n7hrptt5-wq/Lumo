"""Use the same bounded formula parser, five experiments and geometry renderer as the Mac."""
from pathlib import Path
import sys,base64,hashlib
here=Path(__file__).resolve().parent
web=here.parent.parent/'Web'
def read(name):return (web/name).read_text(encoding='utf8')
reader=read('reader.js')
models=reader[reader.index('const pythonTrace='):reader.index('function paragraphs(')]
script='\n;\n'.join([read(name) for name in ['core.js','formula.js','structures.js','demonstration.js','lab-scenes.js','reading-tips.js','sketch.js','reading-lab.js']]+[models,(here/'lesson.js').read_text(encoding='utf8'),(here/'print.js').read_text(encoding='utf8'),(here/'book.js').read_text(encoding='utf8')])
assert '</script' not in script.lower()
digest=base64.b64encode(hashlib.sha256(script.encode()).digest()).decode()
output=Path(sys.argv[1])
output.parent.mkdir(parents=True,exist_ok=True)
output.write_text((here/'lesson.html').read_text(encoding='utf8').replace('@css@',read('formula.css')+read('reading-lab.css')).replace('@digest@',digest).replace('@script@',script),encoding='utf8')

room='\n;\n'.join(read(n) for n in ['book-blocks.js','schedule.js','character.js','atlas.js','paper-session.js','study-exchange.js'])+'\n;\n'+read('practice-room.js')+"""
let mounted=false,activePaperGuard=null;
function maySendPaper(){
  return !!activePaperGuard && !!document.querySelector('.practiceRoom[open][data-page="build"]') && !!activePaperGuard();
}
async function fillPaper(params,canContinue){
  if(typeof canContinue!=='function'||!canContinue())throw Error('已取消本次补题。');
  activePaperGuard=canContinue;
  try{return await window.webkit.messageHandlers.practice.postMessage({fillPaper:JSON.stringify(params)})}
  finally{if(activePaperGuard===canContinue)activePaperGuard=null}
}
function mountRoom(payload,request){
  const data=JSON.parse(payload);
  const channel=window.webkit.messageHandlers.practice;
  if(request.startsWith('paper:')){
    const cmd=request.slice(6);
    PaperSession.open({...data.paper,pauses:()=>channel.postMessage({studyPauses:true}),handoff:id=>channel.postMessage({paperStudy:id}),save:value=>channel.postMessage({paperValue:JSON.stringify(value)}),
      ask:q=>channel.postMessage({paperAsk:JSON.stringify(q)}),close:()=>channel.postMessage({close:true})},
      StudySchedule.paperIntent(cmd)||cmd);
    mounted=true;return;
  }
  const options=PracticeRoom.request(request);
  PracticeRoom.open({...data,canSearch:true,fillPaper,sendFile:text=>channel.postMessage({exchange:text}),saveDates:dates=>channel.postMessage({dates}),feedback:feedback=>channel.postMessage({feedback}).catch(()=>{}),save:json=>channel.postMessage({json}),close:()=>channel.postMessage({close:true}),
    read:i=>channel.postMessage({read:i})},options?'build':['notes','map','find','sheets','build','overview'].includes(request)?request:'list',options||{});
  mounted=true;
}
"""
digest=base64.b64encode(hashlib.sha256(room.encode()).digest()).decode()
output.with_name('Practice.html').write_text(f"""<!doctype html><html lang="zh-Hans"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none';img-src data:;style-src 'unsafe-inline';script-src 'sha256-{digest}'">
<style>{read('practice-room.css')}{read('paper-session.css')}</style><body><script>{room}</script></body></html>""",encoding='utf8')
output.with_name('Schedule.js').write_text(read('book-blocks.js')+'\n;\n'+read('schedule.js')+'\n;\n'+read('dialogue.js'),encoding='utf8')

# The phone can import unit files directly, not Mac packages or install scripts.
source=web.parent/'Skills'/'luma-import'
main=(source/'SKILL.md').read_text(encoding='utf8')
intro=main[main.index('## 动笔前'):main.index('- 交付可由 Finder')]+main[main.index('## 资料和交付'):]
rules=(source/'references/format.md').read_text(encoding='utf8').split('## Mac ',1)[0]
guide='\n\n'.join(['请将指定资料制作成 iPhone 版 Lumo 可导入的单元 JSON 或 JSONL 文件。无需安装脚本。',intro,
    (source/'references/writing.md').read_text(encoding='utf8'),rules,
    '本次面向 iPhone。每份至多 20 个单元、8 MiB，每次至多导入 20 份、合计 32 MiB。本机导入以 sections 为阅读正文。要保留多个版本时分别交付供用户选择，提醒同名单元重新导入会替换。题库限可独立作答的文字题。图文附件不完整的题单列待核对。不要承诺本机支持外部模型目录。'])
assert '确认并生成' in guide and '.command' not in guide
output.with_name('CourseGuide.md').write_text(guide,encoding='utf8')

# Bundle the wardrobe preview in isolation from the course and study bridges.
poses='\n;\n'.join([read('character.js'),read('portrait-library.js'),
    "LumoPoses.mount(document.querySelector('.portraitShow'),0);"])
assert '</script' not in poses.lower()
digest=base64.b64encode(hashlib.sha256(poses.encode()).digest()).decode()
output.with_name('Portraits.html').write_text(f"""<!doctype html><html lang="zh-Hans">
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'sha256-{digest}'">
<title>动作与表情</title>
<style>
*{{box-sizing:border-box}}
body{{margin:0;font: -apple-system-body;color:CanvasText;background:Canvas;color-scheme:light dark}}
button,input,select{{font:inherit;color:inherit}}
{read('portrait-library.css')}
.portraitShow{{padding:12px 14px}}
.portraitShow select{{min-height:44px;font-size:16px}}
@media(orientation:portrait){{
  .portraitShow{{display:flex;flex-direction:column;height:100dvh}}
  .portraitShow select{{align-self:center}}
  .portraitShow>.bear{{flex:none;width:clamp(100px,27dvh,240px)}}
  .portraitShow .poseGrid{{max-height:none;min-height:0;flex:1;align-content:start;gap:8px}}
  .portraitShow .poseGrid button[data-pose]{{font-size:15px}}
}}
</style><body><section class="portraitShow"></section><script>{poses}</script></body></html>""",encoding='utf8')
