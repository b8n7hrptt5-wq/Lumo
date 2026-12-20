import Foundation
import SQLite3
import CryptoKit
import zlib

// Anki's legacy v2 deck format. No collection, scheduler, scripts or API keys
// from the phone are copied into the archive. Stable GUIDs survive re-export.
enum AnkiPackage {
    enum Issue:Error {case database,invalidCard,missingPhoto,tooLarge}
    private static let deck=1729107451000
    private static let css="""
    .card{font-family:-apple-system,Arial,sans-serif;font-size:22px;line-height:1.55;text-align:left;margin:1em auto;max-width:34em;padding:0 16px;overflow-wrap:anywhere}
    .hint{font-size:.74em;opacity:.72;margin:1.3em 0}.cloze{font-weight:bold;color:#4077d7}
    .answer{margin-top:1em;padding-top:1em;border-top:1px solid #8885}
    .picture{display:inline-block;position:relative;max-width:100%}.picture img{display:block;max-width:100%;height:auto}.cover{position:absolute;background:#537bdf}
    """
    private enum Layout:Int,CaseIterable {
        case basic=1,cloze,typing
        var id:Int{deck+rawValue}
        var model:[String:Any]{
            let question=self == .cloze ? "{{cloze:Prompt}}" : "{{Prompt}}"+(self == .typing ? "<br>{{type:Solution}}" : "")
            let answer=self == .cloze ? "{{cloze:Prompt}}" : "{{FrontSide}}<div class=answer id=answer>{{Solution}}</div>"
            let template:[String:Any]=["name":"Lumo","ord":0,"qfmt":question,"afmt":answer+"<div class=hint>{{Context}}</div>","bqfmt":"","bafmt":"","did":NSNull()]
            let fields:[[String:Any]]=["Prompt","Solution","Context"].enumerated().map{i,n in
                ["name":n,"ord":i,"sticky":false,"rtl":false,"font":"Arial","size":20,"media":[]]
            }
            return ["id":id,"name":"Lumo "+String(describing:self),"type":self == .cloze ? 1:0,"mod":0,"usn":0,"sortf":0,"did":deck,
                    "tmpls":[template],"flds":fields,"css":css,"latexPre":"","latexPost":"","req":[[0,"all",[0]]]]
        }
    }
    private static func json(_ object:Any)throws->String {
        String(decoding:try JSONSerialization.data(withJSONObject:object,options:.sortedKeys),as:UTF8.self)
    }
    private static func safe(_ source:String)->String{
        source.components(separatedBy:.controlCharacters).joined(separator:" ")
            .replacingOccurrences(of:"&",with:"&amp;").replacingOccurrences(of:"<",with:"&lt;")
            .replacingOccurrences(of:">",with:"&gt;").replacingOccurrences(of:"{",with:"&#123;")
            .replacingOccurrences(of:"}",with:"&#125;").replacingOccurrences(of:"[sound:",with:"&#91;sound:")
    }
    private static func statement(_ db:OpaquePointer,_ query:String,_ values:[String]=[])throws{
        var stmt:OpaquePointer?
        guard sqlite3_prepare_v2(db,query,-1,&stmt,nil)==SQLITE_OK,let stmt else{throw Issue.database}
        defer{sqlite3_finalize(stmt)}
        for (index,v) in values.enumerated(){
            guard sqlite3_bind_text(stmt,Int32(index+1),v,-1,unsafeBitCast(-1,to:sqlite3_destructor_type.self))==SQLITE_OK else{throw Issue.database}
        }
        guard sqlite3_step(stmt)==SQLITE_DONE else{throw Issue.database}
    }
    static func make(_ cards:[RecallCard],photo:(UUID)->Data?)throws->Data{
        guard !cards.isEmpty else{throw Issue.invalidCard}
        let dir=FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        try FileManager.default.createDirectory(at:dir,withIntermediateDirectories:false)
        defer{try? FileManager.default.removeItem(at:dir)}
        var archive=DeckZip(),media=[String:String]()
        let url=dir.appendingPathComponent("collection.anki21")
        let now=Int(Date().timeIntervalSince1970)
        var handle:OpaquePointer?
        let status=sqlite3_open(url.path,&handle)
        defer{sqlite3_close(handle)}
        guard status==SQLITE_OK,let db=handle else{throw Issue.database}
        let schema="""
        BEGIN;
        CREATE TABLE col(id INTEGER PRIMARY KEY,crt INTEGER,mod INTEGER,scm INTEGER,ver INTEGER,dty INTEGER,usn INTEGER,ls INTEGER,conf TEXT,models TEXT,decks TEXT,dconf TEXT,tags TEXT);
        CREATE TABLE notes(id INTEGER PRIMARY KEY,guid TEXT,mid INTEGER,mod INTEGER,usn INTEGER,tags TEXT,flds TEXT,sfld INTEGER,csum INTEGER,flags INTEGER,data TEXT);
        CREATE TABLE cards(id INTEGER PRIMARY KEY,nid INTEGER,did INTEGER,ord INTEGER,mod INTEGER,usn INTEGER,type INTEGER,queue INTEGER,due INTEGER,ivl INTEGER,factor INTEGER,reps INTEGER,lapses INTEGER,left INTEGER,odue INTEGER,odid INTEGER,flags INTEGER,data TEXT);
        CREATE TABLE revlog(id INTEGER PRIMARY KEY,cid INTEGER,usn INTEGER,ease INTEGER,ivl INTEGER,lastIvl INTEGER,factor INTEGER,time INTEGER,type INTEGER);
        CREATE TABLE graves(usn INTEGER,oid INTEGER,type INTEGER);
        CREATE INDEX ix_cards_nid ON cards(nid);
        CREATE INDEX ix_notes_csum ON notes(csum);
        CREATE INDEX ix_cards_sched ON cards(did,queue,due);
        """
        guard sqlite3_exec(db,schema,nil,nil,nil)==SQLITE_OK else{throw Issue.database}
        var layouts=Set<Layout>()
        for (index,c) in cards.enumerated(){
            try Task.checkCancellation()
            var front=safe(c.front),back=safe(c.back),context=safe(c.quote)
            var layout=Layout.basic
            switch c.kind {
            case .cloze:
                if c.clozeFront != nil,!c.back.contains("::"){
                    front=c.quote.components(separatedBy:c.back).map(safe).joined(separator:"{{c1::"+back+"}}")
                    context="";layout = .cloze
                }
            case .typing:layout = .typing
            case .order:
                if let steps=c.parts,steps.count>1 {
                    let choices=Array(steps.dropFirst())+[steps[0]]
                    front+="<div class=hint>"+choices.map(safe).joined(separator:" · ")+"</div>"
                }
            case .image:
                guard let m=c.mask,m.x>=0,m.y>=0,m.w>0,m.h>0,m.x+m.w<=1.00001,m.y+m.h<=1.00001,
                      let data=photo(c.id),data.starts(with:[255,216,255]) else{throw Issue.missingPhoto}
                let name="lumo-"+c.id.uuidString+".jpg",key=String(media.count)
                try archive.add(key,data);media[key]=name
                let img="<img src=\""+name+"\">"
                front+="<br><div class=picture>"+img+"<div class=cover style='left:\(100*m.x)%;top:\(100*m.y)%;width:\(100*m.w)%;height:\(100*m.h)%'></div></div>"
                back+="<br>"+img
            case .basic,.reverse:break
            }
            layouts.insert(layout)
            let id=now*1000+index,guid=c.id.uuidString.replacingOccurrences(of:"-",with:"")
            let fields=[front,back,context].joined(separator:"\u{1f}")
            let checksum=Insecure.SHA1.hash(data:Data(front.utf8)).prefix(4).reduce(UInt32(0)){($0<<8)|UInt32($1)}
            try statement(db,"INSERT INTO notes VALUES(\(id),?,\(layout.id),\(now),-1,?,?,?,\(checksum),0,'')",[guid," Lumo::\(c.kind.rawValue) ",fields,safe(c.front)])
            try statement(db,"INSERT INTO cards VALUES(\(id),\(id),\(deck),0,\(now),-1,0,0,\(index+1),0,0,0,0,0,0,0,0,'')")
        }
        let models=Dictionary(uniqueKeysWithValues:layouts.map{(String($0.id),$0.model)})
        let info:[String:Any]=["id":deck,"name":"Lumo","mod":now,"usn":0,"desc":"","dyn":0,"conf":1,"collapsed":false,
            "browserCollapsed":false,"extendNew":0,"extendRev":0,"newToday":[0,0],"revToday":[0,0],"lrnToday":[0,0],"timeToday":[0,0]]
        let conf:[String:Any]=["schedVer":2,"curDeck":deck,"activeDecks":[deck],"nextPos":cards.count+1]
        try statement(db,"INSERT INTO col VALUES(1,\(now),\(now*1000),\(now*1000),11,0,0,0,?,?,?,'{}','{}')",[try json(conf),try json(models),try json([String(deck):info])])
        try statement(db,"COMMIT")
        try archive.add("collection.anki21",Data(contentsOf:url))
        try archive.add("media",try JSONSerialization.data(withJSONObject:media))
        return archive.finish()
    }
}

// STORE entries keep JPEGs intact. Bound the single share document on mobile.
private struct DeckZip {
    var data=Data(),directory=Data()
    var count=0
    mutating func add(_ name:String,_ bytes:Data)throws{
        guard count<65535,data.count+bytes.count<96*1024*1024 else{throw AnkiPackage.Issue.tooLarge}
        let key=Data(name.utf8),size=UInt32(bytes.count)
        let crc=bytes.withUnsafeBytes{UInt32(crc32(0,$0.bindMemory(to:Bytef.self).baseAddress,uInt(bytes.count)))}
        var record=Data()
        for n:UInt16 in [20,0,0,0,33]{record.le(n)}
        record.le(crc);record.le(size);record.le(size);record.le(UInt16(key.count));record.le(UInt16(0))
        directory.le(UInt32(0x02014b50));directory.le(UInt16(20));directory.append(record)
        directory.append(Data(count:10));directory.le(UInt32(data.count));directory.append(key)
        data.le(UInt32(0x04034b50));data.append(record);data.append(key);data.append(bytes)
        count+=1
    }
    mutating func finish()->Data{
        let start=UInt32(data.count)
        data.append(directory);data.le(UInt32(0x06054b50));data.le(UInt32(0))
        data.le(UInt16(count));data.le(UInt16(count));data.le(UInt32(directory.count));data.le(start);data.le(UInt16(0))
        return data
    }
}
private extension Data {
    mutating func le<T:FixedWidthInteger>(_ number:T){
        var value=number.littleEndian
        Swift.withUnsafeBytes(of:&value){append(contentsOf:$0)}
    }
}
