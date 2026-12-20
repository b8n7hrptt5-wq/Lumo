"""Mac -> iPhone -> Mac/portable. Synthetic local chapter, no device or network."""
import pathlib, subprocess, tempfile
P=pathlib.Path
with tempfile.TemporaryDirectory() as directory:
    folder=P(directory)
    def js(code):
        text="const costumes=[];\n"+"\n".join(P(p).read_text() for p in ['Web/core.js','Web/transfer.js','Portable/UI/store.js'])
        subprocess.run(['node','-',directory],input=text+'\nconst fs=require("fs"),root=process.argv[2],assert=require("node:assert/strict");\n'+code,text=True,check=True)
    js("""
    const b={subject:'物理',title:'运动',volume:'必修一',source:'本机示例',sections:[
      {id:'s1',title:'位置',body:['位置用 x 表示。']},
      {id:'s2',title:'位移',body:['位移是位置变化。'],table:[['符号','单位'],['Δx','m']],after:['左行或右行。']}
    ]};
    const raw=CourseTransfer.pack(b,{positions:{book:{section:'s2'}},stars:['s1']});
    const bad=JSON.parse(raw);bad.books[0].page=4;
    assert.throws(()=>CourseTransfer.decode(JSON.stringify(bad)));
    fs.writeFileSync(root+'/in.json',raw);
    """)
    model=P('Family/App/Sync.swift').read_text().split('struct Drill:')[0]+'\nstruct ReciteLine:Codable,Hashable{}\n'
    chapter=P('Family/App/RelayView.swift').read_text().split('struct ChapterFile:')[1].split('struct RelayView:')[0]
    main=folder/'main.swift'
    main.write_text(model+P('Family/App/Shelf.swift').read_text()+'\nstruct ChapterFile:'+chapter+"""
let root=URL(fileURLWithPath:CommandLine.arguments[1])
let file=try ChapterFile.read(root.appendingPathComponent("in.json"))
let chapter=file.books[file.current]
let parts=try chapter.decoded()
precondition(parts.count==2 && chapter.stars==[0] && chapter.page==1)
let bytes=try ChapterFile.bytes(parts,position:parts[1].id,stars:[1])
try bytes.write(to:root.appendingPathComponent("out.json"))
""")
    subprocess.run(['swift','-module-cache-path','.build/Modules',str(main),directory],check=True)
    js("""
    const raw=fs.readFileSync(root+'/out.json','utf8'),result=CourseTransfer.decode(raw).rows[0];
    assert.equal(result.page,1);assert.deepEqual(result.stars,[1]);
    assert.equal(result.b.sections[1].table[1][0],'Δx');
    const state=Relay.snapshot(JSON.parse(fs.readFileSync(root+'/in.json','utf8')));
    state.books[0].notes[1]='本地笔记';
    Relay.prepare(state,[{name:'test.json',size:raw.length,arrayBuffer:()=>Buffer.from(raw)}]).then(({next,restore})=>{
      assert(!restore);assert.equal(next.books.length,1);assert.deepEqual(next.books[0].stars,[0,1]);
      assert.equal(next.books[0].notes[1],'本地笔记');
      console.log('PASS chapter transfer, page, stars, formula table, reject bad position, portable merge');
    });
    """)

