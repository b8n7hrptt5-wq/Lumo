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
scripts=[web/'core.js',web/'editions.js',web/'formula.js',web/'character.js',ui/'store.js',ui/'app.js']
code='const examples='+json.dumps(courses,ensure_ascii=False).replace('<',r'\u003c')+';\n'+'\n;\n'.join(map(read,scripts))
assert '</script' not in code.lower()
digest=base64.b64encode(hashlib.sha256(code.encode()).digest()).decode()
page=read(ui/'index.html').replace('@css@',read(web/'formula.css')+read(ui/'style.css')).replace('@digest@',digest).replace('@js@',code)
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
