import Foundation

// A Finder package is a folder of data. Never launch anything from it or follow links.
final class CoursePack {
    let id=UUID().uuidString
    let root:URL
    let stage:URL
    let library:Library
    let files:[URL]
    let models:[ModelShelf.Entry]
    private static func check(_ url:URL,folder:Bool)throws{
        let attr=try url.resourceValues(forKeys:[.isSymbolicLinkKey,.isDirectoryKey,.isRegularFileKey])
        guard attr.isSymbolicLink==false,(folder ? attr.isDirectory:attr.isRegularFile)==true else{throw LibraryError.format}
    }
    init(_ url:URL,root:URL)throws{
        let fm=FileManager.default
        self.root=root
        guard ["lumopack","lumapack"].contains(url.pathExtension.lowercased()) else{throw LibraryError.format}
        try Self.check(url,folder:true)
        let stage=root.appendingPathComponent(".incoming-"+id,isDirectory:true)
        self.stage=stage
        var total=0,queue=[URL](),entries=[ModelShelf.Entry]()
        func count(_ file:URL)throws{
            try Self.check(file,folder:false)
            let bytes=try file.resourceValues(forKeys:[.fileSizeKey]).fileSize ?? 0
            guard bytes>0,bytes<=48*1024*1024,total<=1024*1024*1024-bytes else{throw LibraryError.large}
            total+=bytes
        }
        let dirs=try fm.contentsOfDirectory(at:url,includingPropertiesForKeys:nil,options:.skipsHiddenFiles)
        for dir in dirs.sorted(by:{$0.lastPathComponent<$1.lastPathComponent}){
            try Self.check(dir,folder:true)
            let name=dir.lastPathComponent
            guard ["courses","papers","models"].contains(name) else{throw LibraryError.format}
            if name=="models"{continue}
            let list=try fm.contentsOfDirectory(at:dir,includingPropertiesForKeys:nil,options:.skipsHiddenFiles)
            for file in list.sorted(by:{$0.lastPathComponent.localizedStandardCompare($1.lastPathComponent) == .orderedAscending}){
                guard file.pathExtension=="json" || (name=="courses" && file.pathExtension=="jsonl") else{throw LibraryError.format}
                try count(file);queue.append(file)
            }
        }
        guard (1...1000).contains(queue.count) else{throw LibraryError.format}
        files=queue
        do{
            library=try Library(at:stage,resources:nil)
            if let dir=dirs.first(where:{$0.lastPathComponent=="models"}){
                let shelf=ModelShelf(root:root)
                let manifest=dir.appendingPathComponent("models.json")
                try count(manifest)
                let data=try DocumentImport.read(manifest,limitMB:1)
                let temp=stage.appendingPathComponent("assets",isDirectory:true)
                try fm.createDirectory(at:temp,withIntermediateDirectories:false)
                try data.write(to:temp.appendingPathComponent("models.json"))
                entries=try shelf.entries(temp)
                var signature=CourseProof.digest(data)
                let links=dir.appendingPathComponent("anchors.json")
                if fm.fileExists(atPath:links.path){
                    try count(links)
                    let bytes=try DocumentImport.read(links,limitMB:1)
                    try bytes.write(to:temp.appendingPathComponent("anchors.json"))
                    _ = try shelf.links(in:temp)
                    signature+=CourseProof.digest(bytes)
                }
                for name in Set(entries.compactMap(\.file)).sorted(){
                    let file=dir.appendingPathComponent(name)
                    try count(file)
                    let bytes=try DocumentImport.read(file,limitMB:["html","htm"].contains(file.pathExtension.lowercased()) ? 8:48)
                    try bytes.write(to:temp.appendingPathComponent(name),options:.withoutOverwriting)
                    signature+=CourseProof.digest(bytes)
                }
                try fm.moveItem(at:temp,to:stage.appendingPathComponent("Models-"+CourseProof.digest(Data(signature.utf8))))
            }
        }catch{try? fm.removeItem(at:stage);throw error}
        models=entries
    }
    func read(_ index:Int)throws->[String:any Sendable]{
        guard files.indices.contains(index) else{throw LibraryError.format}
        let file=files[index]
        try Self.check(file.deletingLastPathComponent(),folder:true)
        try Self.check(file,folder:false)
        if file.deletingLastPathComponent().lastPathComponent=="papers"{
            let paper=try ExamFiles(root:stage).read(file)
            try ExamFiles(root:stage).commit(paper,id:paper["id"]!)
            return ["paper":paper]
        }
        return ["items":try DocumentImport.courseFiles([file]),"errors":[String](),"atomic":true]
    }
    func publish()throws{
        let fm=FileManager.default
        var created=[URL]()
        do{
            for dir in try fm.contentsOfDirectory(at:stage,includingPropertiesForKeys:nil){
                let name=dir.lastPathComponent,dst=root.appendingPathComponent(name)
                if name.hasPrefix("Models-"){
                    if !fm.fileExists(atPath:dst.path){try fm.moveItem(at:dir,to:dst);created.append(dst)}
                    continue
                }
                guard name=="Units" || name=="Exams" else{continue}
                try fm.createDirectory(at:dst,withIntermediateDirectories:true)
                try Self.check(dst,folder:true)
                for file in try fm.contentsOfDirectory(at:dir,includingPropertiesForKeys:nil){
                    let target=dst.appendingPathComponent(file.lastPathComponent)
                    if fm.fileExists(atPath:target.path){
                        try Self.check(target,folder:false)
                        guard fm.contentsEqual(atPath:file.path,andPath:target.path) else{throw LibraryError.changed}
                    }else{try fm.moveItem(at:file,to:target);created.append(target)}
                }
            }
        }catch{for url in created.reversed(){try? fm.removeItem(at:url)};throw error}
    }
    deinit{try? FileManager.default.removeItem(at:stage)}
}

extension ModelShelf {
    func sources()throws->[URL]{
        var dirs=[URL]()
        if let manual=try? folder(){dirs.append(manual)}
        let files=try FileManager.default.contentsOfDirectory(at:root,includingPropertiesForKeys:nil)
        for dir in files.sorted(by:{$0.lastPathComponent<$1.lastPathComponent}) where dir.lastPathComponent.range(of:"^Models-[a-f0-9]{64}$",options:.regularExpression) != nil {
            let attrs=try dir.resourceValues(forKeys:[.isDirectoryKey,.isSymbolicLinkKey])
            if attrs.isDirectory==true && attrs.isSymbolicLink==false{dirs.append(dir)}
        }
        return dirs
    }
}
