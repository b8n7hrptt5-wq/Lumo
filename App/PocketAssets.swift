import Foundation

enum PocketAssets {
    static func pack(_ json:String,root:URL?) throws -> (json:String,omitted:Int) {
        guard var payload=try JSONSerialization.jsonObject(with:Data(json.utf8)) as? [String:Any],
              var student=payload["student"] as? [String:Any],var topics=student["topics"] as? [[String:Any]]
        else {return (json,0)}
        var omitted=0
        // Keep text and progress available even if all the attachments would exceed the snapshot cap.
        for i in topics.indices {topics[i].removeValue(forKey:"labs")}
        let embedded=topics.map{$0["demo"] as? [String:Any]}
        for i in topics.indices {topics[i].removeValue(forKey:"demo")}
        student["topics"]=topics;payload["student"]=student
        let options:JSONSerialization.WritingOptions=[.withoutEscapingSlashes]
        var remaining=32*1024*1024-(try JSONSerialization.data(withJSONObject:payload,options:options).count)
        for (i,d) in embedded.enumerated(){
            guard let d else{continue}
            let size=try JSONSerialization.data(withJSONObject:d,options:options).count+10
            if size<=remaining {topics[i]["demo"]=d;remaining-=size}
            else {omitted+=1}
        }
        if let root {
            let shelf=ModelShelf(root:root)
            var budget=8*1024*1024
            for folder in (try? shelf.sources()) ?? [] {
                guard let entries=try? shelf.entries(folder) else{omitted+=1;continue}
                for e in entries {
                    let matches=topics.indices.filter { i in
                        let t=topics[i]
                        return t["unit"] as? String==e.unit && t["subject"] as? String==e.subject &&
                        (e.volume==nil || t["volume"] as? String==e.volume) &&
                        (t["id"] as? String)?.split(separator:"/").last.map(String.init)==e.section
                    }
                    guard matches.count==1,let i=matches.first else {if !matches.isEmpty{omitted+=1};continue}
                    let format:String,value:String
                    if let link=e.url,ModelShelf.Entry.trusted(link) != nil {format="phet";value=link}
                    else if let file=e.file {
                        let url=folder.appendingPathComponent(file)
                        guard let attrs=try? url.resourceValues(forKeys:[.isSymbolicLinkKey,.isRegularFileKey,.fileSizeKey]),
                              attrs.isSymbolicLink==false,attrs.isRegularFile==true,let n=attrs.fileSize,n>0,n<=budget,
                              let data=try? DocumentImport.read(url,limitMB:4) else {omitted+=1;continue}
                        let ext=url.pathExtension.lowercased()
                        format=ext=="htm" ? "html":ext
                        value=data.base64EncodedString()
                        budget-=data.count
                    }else{omitted+=1;continue}
                    let attachment=["format":format,"caption":e.title,"data":value]
                    let size=try JSONSerialization.data(withJSONObject:attachment,options:options).count+12
                    guard size<=remaining else{omitted+=1;continue}
                    var labs=topics[i]["labs"] as? [[String:String]] ?? []
                    labs.append(attachment);topics[i]["labs"]=labs
                    remaining-=size
                }
            }
        }
        student["topics"]=topics;payload["student"]=student
        let data=try JSONSerialization.data(withJSONObject:payload,options:options)
        return (String(decoding:data,as:UTF8.self),omitted)
    }
}
