"""Create a local, versioned backup. Supply a verified DMG, an unsigned IPA and a desktop folder."""
from pathlib import Path
import hashlib, os, plistlib, re, shutil, subprocess, sys, tempfile, zipfile

def digest(p):
    h=hashlib.sha256()
    with p.open("rb") as f:
        for block in iter(lambda:f.read(1024*1024),b""):
            h.update(block)
    return h.hexdigest()

def snapshot(dmg,ipa,dest):
    root=Path(__file__).resolve().parents[1]
    if not dest.is_dir() or dest.is_symlink():raise ValueError("请指定已存在的本地目录")
    info=plistlib.loads((root/"App/Info.plist").read_bytes())
    mac=info["CFBundleShortVersionString"]
    assert dmg.name=="Lumo-Mac-"+mac+".dmg"
    with zipfile.ZipFile(ipa) as z:
        assert z.testzip() is None
        assert not any("mobileprovision" in s or "_CodeSignature" in s for s in z.namelist())
        pocket=plistlib.loads(z.read("Payload/LumaFamily.app/Info.plist"))
        assert pocket["CFBundleIdentifier"]=="study.luma.family"
        phone=pocket["CFBundleShortVersionString"]
        assert "MARKETING_VERSION="+phone+";" in (root/"Family/LumaFamily.xcodeproj/project.pbxproj").read_text()
    label="Mac-"+mac+"-iPhone-"+phone
    latest=dest/"最新版本"
    if latest.exists() and (latest.is_symlink() or not (latest/"版本.txt").is_file()):
        raise ValueError("同名目录未经本工具管理，已保留")
    with tempfile.TemporaryDirectory(dir=dest,prefix=".Lumo-stage-") as d:
        staging=Path(d)/"packages"
        staging.mkdir()
        for src,name in [(dmg,dmg.name),(ipa,"Lumo-Pocket-"+phone+"-unsigned.ipa")]:
            shutil.copyfile(src,staging/name)
            assert digest(src)==digest(staging/name)
        files=subprocess.check_output(["git","ls-files","-z","--cached","--others","--exclude-standard"],cwd=root).decode().split("\0")
        with zipfile.ZipFile(staging/("Lumo-"+label+"-源码.zip"),"w",zipfile.ZIP_DEFLATED) as z:
            for filename in sorted(set(files)):
                if not filename:continue
                p=root/filename
                if not p.exists():continue
                assert not p.is_symlink() and p.is_file()
                assert p.suffix.lower() not in {".ipa",".apk",".dmg",".p12",".mobileprovision",".env",".key"}
                assert not re.search(rb"sk-[A-Za-z0-9_-]{20,}|BEGIN [A-Z ]*PRIVATE KEY",p.read_bytes())
                z.write(p,"Lumo/"+filename)
        (staging/"版本.txt").write_text(label+"\n\nMac 更新包为本地签名，未公证。iPhone 的 IPA 不附个人证书，重新安装需要自行签名。\n开发时请先看源码里的 Docs/PocketRecitation.md、Docs/ReadingLab.md 和 Docs/Build.md。\n此目录由本地更新流程维护。上一级的旧安装包、宣传片和交接文档独立保留。\n",encoding="utf8")
        checks={p.name:digest(p) for p in staging.iterdir()}
        (staging/"SHA256SUMS.txt").write_text("".join(f"{v}  {k}\n" for k,v in sorted(checks.items())))
        archived=None
        if latest.exists():
            archive=dest/"历史版本"
            if archive.is_symlink():raise ValueError("请检查历史版本目录")
            archive.mkdir(exist_ok=True)
            archived=archive/("更新前-"+str(os.stat(latest).st_mtime_ns))
            latest.rename(archived)
        try:staging.rename(latest)
        except Exception:
            if archived:archived.rename(latest)
            raise
        assert all(digest(latest/k)==v for k,v in checks.items())
        print(latest,label)

if __name__=="__main__":snapshot(*(Path(x).resolve() for x in sys.argv[1:]))
