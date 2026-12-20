"""Bundle only the public reader, the mascot and the four example lessons."""
import base64, hashlib, json, struct, sys
from pathlib import Path

base = Path(__file__).resolve().parent
root = base.parent
ui = base / 'UI'
web = root / 'Web'
out = Path(sys.argv[1]) if len(sys.argv)>1 else root/'.build/portable/index.html'
out.parent.mkdir(parents=True,exist_ok=True)
def read(p): return p.read_text(encoding='utf-8')
courses = [json.loads(read(p)) for p in sorted((root/'Examples/课程.lumopack/courses').glob('*.json'))]
assert len(courses)==4
coach=read(root/'Skills/luma-study/references/coaching.md')
# The two portable readers import course files directly, without the Mac installer.
guideDir=root/'Skills/luma-import'
main=read(guideDir/'SKILL.md')
intro='请把指定资料制成可导入 Lumo 的单元文件。格式、写法和验收要求已附在下方。\n\n'+main[main.index('## 动笔前'):main.index('- 交付可由 Finder')]+main[main.index('## 资料和交付'):]
rules=read(guideDir/'references/format.md').split('## 整包交付给 Mac',1)[0]
assert '从看懂到会做' in intro and '确认并生成' in intro and '.command' not in intro+rules
guide='\n\n'.join([intro,read(guideDir/'references/writing.md'),rules,
   '本次目标是 Android 或 Windows 版 Lumo。交付 UTF-8 编码的单元 JSON 或逐行 JSONL，单次导入至多 100 份文件、合计 10 MiB。无需安装脚本。只用受支持的内嵌演示，不提供外部模型目录。'])
scripts=[web/name for name in ['core.js','study-exchange.js','atlas.js','practice-room.js','schedule.js','paper-session.js','editions.js','formula.js','character.js','portrait-library.js','structures.js','demonstration.js','lab-scenes.js','reading-tips.js','reading-lab.js','transfer.js']]
reader=read(web/'reader.js')
models=reader[reader.index('const pythonTrace='):reader.index('function paragraphs(')]
code='const portableGuide='+json.dumps(guide,ensure_ascii=False).replace('<',r'\u003c')+';const coaching='+json.dumps(coach,ensure_ascii=False)+';const examples='+json.dumps(courses,ensure_ascii=False).replace('<',r'\u003c')+';\n'+'\n;\n'.join([*map(read,scripts),models,read(ui/'coach.js'),read(ui/'store.js'),read(ui/'reports.js'),read(ui/'study.js'),read(ui/'calendar.js'),read(ui/'app.js')])
assert '</script' not in code.lower()
digest=base64.b64encode(hashlib.sha256(code.encode()).digest()).decode()
page=read(ui/'index.html').replace('@css@',read(web/'formula.css')+read(ui/'style.css')+read(web/'reading-lab.css')+read(web/'desk.css')+read(ui/'layout.css')+read(web/'practice-room.css')+read(web/'paper-session.css')+read(web/'portrait-library.css')).replace('@digest@',digest).replace('@js@',code)
out.write_bytes(page.encode())
if len(sys.argv)==1:
    # An ICO may contain PNG frames. Use a 256 px icon if the host has sips.
    import shutil, subprocess, tempfile
    image=root/'App/Icon.png'
    with tempfile.TemporaryDirectory() as tmp:
        resized=Path(tmp)/'icon.png'
        if shutil.which('sips'):
            subprocess.run(['sips','-z','256','256',str(image),'--out',str(resized)],check=True,stdout=subprocess.DEVNULL)
        elif sys.platform=='win32':
            import os
            command = '''Add-Type -AssemblyName System.Drawing
$original = [Drawing.Image]::FromFile($env:LUMO_INPUT)
$small = [Drawing.Bitmap]::new($original,256,256)
$small.Save($env:LUMO_OUTPUT,[Drawing.Imaging.ImageFormat]::Png)
$small.Dispose()
$original.Dispose()'''
            subprocess.run(['powershell.exe','-NoProfile','-NonInteractive','-Command',command],check=True,
                           env=dict(os.environ,LUMO_INPUT=str(image),LUMO_OUTPUT=str(resized)))
        else:
            from PIL import Image
            Image.open(image).resize((256,256)).save(resized)
        data=resized.read_bytes()
    assert struct.unpack('>II',data[16:24])==(256,256)
    out.with_name('Lumo.ico').write_bytes(struct.pack('<HHHBBBBHHII',0,1,1,0,0,0,0,1,32,len(data),22)+data)
