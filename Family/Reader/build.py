"""Use the same bounded formula parser, five experiments and geometry renderer as the Mac."""
from pathlib import Path
import sys,base64,hashlib
here=Path(__file__).resolve().parent
web=here.parent.parent/'Web'
def read(name):return (web/name).read_text(encoding='utf8')
reader=read('reader.js')
models=reader[reader.index('const pythonTrace='):reader.index('function paragraphs(')]
script='\n;\n'.join([read(name) for name in ['core.js','formula.js','structures.js','demonstration.js']]+[models,(here/'lesson.js').read_text(encoding='utf8'),(here/'print.js').read_text(encoding='utf8'),(here/'book.js').read_text(encoding='utf8')])
assert '</script' not in script.lower()
digest=base64.b64encode(hashlib.sha256(script.encode()).digest()).decode()
output=Path(sys.argv[1])
output.parent.mkdir(parents=True,exist_ok=True)
output.write_text((here/'lesson.html').read_text(encoding='utf8').replace('@css@',read('formula.css')).replace('@digest@',digest).replace('@script@',script),encoding='utf8')
