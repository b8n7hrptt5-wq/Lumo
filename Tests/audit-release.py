"""Audit staged or mounted Luma.app. No app data or keychain access."""
from pathlib import Path
import plistlib, re, subprocess, sys
app=Path(sys.argv[1]).resolve()
contents=app/'Contents'
resources=contents/'Resources'
info=plistlib.loads((contents/'Info.plist').read_bytes())
assert info['CFBundleIdentifier']=='study.luma.mac'
assert info['CFBundleShortVersionString']=='1.0.20' and info['CFBundleVersion']=='53'
for key in ('NSMicrophoneUsageDescription','NSSpeechRecognitionUsageDescription'):
    assert info[key].strip(),key
assert set(subprocess.check_output(['lipo','-archs',contents/'MacOS/Luma'],text=True).split())=={'arm64','x86_64'}
subprocess.run(['codesign','--verify','--strict','--deep',app],check=True)
for arch in ('arm64','x86_64'):
    signed=subprocess.check_output(['codesign','-d','--arch',arch,'--entitlements','-','--xml',app])
    assert plistlib.loads(signed).get('com.apple.security.device.audio-input') is True,arch
expected={'Info.plist','MacOS/Luma','_CodeSignature/CodeResources','Resources/Icon.icns','Resources/Web/index.html'}
expected.update('Resources/Web/'+f for f in re.findall(r'(?:src|href)="([^"]+)"',(resources/'Web/index.html').read_text()))
expected.update('Resources/Web/assets/'+n+'.svg' for n in 'cat chemist geometry headphones laptop pilot starreader telescope'.split()+['friend-'+str(i) for i in range(1,21)])
expected.add('Resources/Web/assets/readers.png')
expected.add('Resources/Relay.html')
import tempfile
with tempfile.TemporaryDirectory() as tmp:
    relay=Path(tmp)/'Relay.html'
    subprocess.run([sys.executable,'Portable/build.py',str(relay)],check=True)
    assert relay.read_bytes()==(resources/'Relay.html').read_bytes()
for skill,refs in [('luma-import','writing format'),('luma-study','ask explain morning plan review spoken-question variant verify-variant written paper-layout paper-answer class-report')]:
    for part in ['SKILL']+['references/'+name for name in refs.split()]:
        rel='Skills/'+skill+'/'+part+'.md'
        expected.add('Resources/'+rel)
        assert (resources/rel).read_bytes()==Path(rel).read_bytes()
for code in ('zh-Hans','zh-Hant','en','ja'):
    rel=code+'.lproj/Localizable.strings'
    expected.add('Resources/'+rel)
    assert (resources/rel).read_bytes()==Path('Family/App',rel).read_bytes()
actual=set()
for path in app.rglob('*'):
    assert not path.is_symlink(),path
    if not path.is_file():continue
    actual.add(str(path.relative_to(contents)))
    raw=path.read_bytes()
    assert not re.search(rb'/Users/|study\.luma\.(?:trial|check|personal|releasecheck)|2027-01-|sk-[a-zA-Z0-9_-]{18,}|BEGIN [A-Z ]*PRIVATE KEY',raw),path
    assert not any(x.encode() in raw for x in ('江苏合格考','试用版',Path.home().name)),path
    if path.suffix=='.js':
        assert path.name not in {'it-review.js','labs.js','reserve.js','practice.js'}
        assert not re.search(rb'[0-9a-f]{64}',raw),path
        subprocess.run(['node','--check',path],check=True)
assert expected==actual,expected^actual
print(f'PASS {len(actual)} files, universal, strict signature, empty library, Skill match, JS, private markers')
