"""Import generated fixtures using Anki's collection backend, always in a fresh directory."""
from anki.collection import Collection, ImportAnkiPackageRequest
from pathlib import Path
from tempfile import TemporaryDirectory
import sys
folder=Path(sys.argv[1]).resolve()
with TemporaryDirectory(dir=folder) as tmp:
    c=Collection(tmp+'/empty.anki2')
    try:
        for p in ['test.apkg','test2.apkg']:
            req=ImportAnkiPackageRequest(package_path=str(folder/p))
            req.options.with_scheduling=False
            c.import_anki_package(req)
            assert c.card_count()==6 and c.note_count()==6
        cards=[c.get_card(i) for i in c.find_cards("deck:Lumo")]
        assert len(cards)==6
        qs=[x.question() for x in cards]
        answers=[x.answer() for x in cards]
        assert any('cloze' in q and '时间的单位是' in q and '>[...]</span>' in q for q in qs)
        assert any('秒' in a for a in answers)
        assert any('[[type:' in q for q in qs)
        assert any('&lt;script&gt;' in q for q in qs)
        assert any('class=cover' in q for q in qs)
        assert len(list(Path(c.media.dir()).glob('lumo-*.jpg')))==1
        print("PASS Anki import, front/back render, cloze, type, media and duplicate merge")
    finally:
        c.close()
