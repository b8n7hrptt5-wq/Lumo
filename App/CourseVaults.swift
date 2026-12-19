import Foundation
import Darwin

/// The first vault keeps its original folder. User-visible names are never paths.
final class CourseVaults {
    struct Entry: Codable, Equatable {
        let id: String
        var name: String
    }
    private struct Index: Codable {
        var version=1
        var active="main"
        var entries:[Entry]
    }
    private struct Issue:LocalizedError {
        let errorDescription:String?
        init(_ message:String){errorDescription=message}
    }
    private let base:URL
    private let bundled:URL?
    private let file:URL
    private let manager=FileManager.default
    private var previous:Data?
    private var index:Index
    var active:String {index.active}
    var personal:Bool {active=="main" && bundled != nil}
    var resources:URL? {personal ? bundled:nil}
    var title:String {index.entries.first(where:{$0.id==active})!.name}
    var summary:[String:Any] {
        ["active":active,"personal":personal,"protectedMain":bundled != nil,"entries":index.entries.map{["name":$0.name,"id":$0.id]}]
    }
    init(at base:URL,bundled:URL?)throws{
        self.base=base
        self.bundled=bundled
        file=base.appendingPathComponent("course-vaults-v1.json")
        index=Index(entries:[Entry(id:"main",name:"我的课程")])
        try manager.createDirectory(at:base,withIntermediateDirectories:true)
        if let data=try currentFile(){
            guard let decoded=try? JSONDecoder().decode(Index.self,from:data),
                (decoded.version==1 && decoded.entries.first?.id=="main") || (decoded.version==2 && !decoded.entries.contains(where:{$0.id=="main"})),
                decoded.entries.allSatisfy({($0.id=="main" || UUID(uuidString:$0.id)?.uuidString==$0.id) && !$0.name.isEmpty}),
                Set(decoded.entries.map(\.id)).count==decoded.entries.count,
                decoded.entries.contains(where:{$0.id==decoded.active})
            else{throw Issue("课程库目录异常，已保留原文件。")}
            index=decoded;previous=data
        }
        if active != "main" {
            do { _=try directory(active) }
            catch {
                guard let other=index.entries.first(where:{(try? directory($0.id)) != nil}) else{throw error}
                index.active=other.id
            }
        }
    }
    private func currentFile()throws->Data?{
        var s=stat()
        if lstat(file.path,&s) != 0 {
            if errno==ENOENT{return nil}
            throw Issue("无法读取课程库目录。")
        }
        guard (s.st_mode & S_IFMT)==S_IFREG,s.st_size>0,s.st_size<=4_194_304 else{throw Issue("课程库目录格式异常。")}
        return try Data(contentsOf:file)
    }
    private func persist(_ updated:Index)throws{
        let fd=Darwin.open(base.appendingPathComponent(".vault-index.lock").path,O_CREAT|O_RDWR|O_NOFOLLOW,0o600)
        guard fd>=0 else{throw Issue("无法写入课程库目录。")}
        defer{Darwin.close(fd)}
        guard flock(fd,LOCK_EX|LOCK_NB)==0,try currentFile()==previous else{throw Issue("另一窗口修改了课程库，请重新打开应用。")}
        let data=try JSONEncoder().encode(updated)
        guard data.count<=4_194_304 else{throw Issue("课程库目录已满。")}
        try data.write(to:file,options:.atomic)
        previous=data;index=updated
    }
    private func directory(_ id:String,create:Bool=false)throws->URL{
        if id=="main"{return base}
        guard UUID(uuidString:id)?.uuidString==id else{throw Issue("课程库编号无效。")}
        var url=base
        for part in ["CourseVaults",id] {
            url.appendPathComponent(part,isDirectory:true)
            var s=stat()
            if lstat(url.path,&s) != 0,create,errno==ENOENT{
                try manager.createDirectory(at:url,withIntermediateDirectories:false,attributes:[.posixPermissions:0o700])
            }
            guard lstat(url.path,&s)==0,(s.st_mode & S_IFMT)==S_IFDIR else{throw Issue("找不到该课程库。其他课程不受影响。")}
        }
        return url
    }
    func library()throws->Library {try Library(at:directory(active),resources:resources)}
    @discardableResult func name(_ value:String,for existing:String?=nil)throws->String {
        let name=value.trimmingCharacters(in:.whitespacesAndNewlines).precomposedStringWithCanonicalMapping
        guard (1...60).contains(name.count),name.rangeOfCharacter(from:.controlCharacters)==nil else{throw Issue("请输入 1 到 60 个字符的课程库名称。")}
        guard !index.entries.contains(where:{$0.id != existing && $0.name.localizedCaseInsensitiveCompare(name) == .orderedSame}) else{throw Issue("已有同名课程库。")}
        var updated=index
        if let id=existing {
            guard let pos=index.entries.firstIndex(where:{$0.id==id}) else{throw Issue("没有这个课程库。")}
            updated.entries[pos].name=name
            try persist(updated);return id
        }
        let id=UUID().uuidString
        _=try directory(id,create:true)
        updated.entries.append(Entry(id:id,name:name))
        try persist(updated);return id
    }
    func open(_ id:String)throws->Library {
        guard index.entries.contains(where:{$0.id==id}) else{throw Issue("未找到该课程库。")}
        let library=try Library(at:directory(id),resources:id=="main" ? bundled:nil)
        _=try library.load()
        var updated=index;updated.active=id
        try persist(updated)
        return library
    }
    func removal(_ id:String)throws->(name:String,impact:String) {
        guard let item=index.entries.first(where:{$0.id==id}),id != "main" || bundled==nil else{throw Issue("这个课程库不能删除。")}
        let folder=try directory(id)
        func count(_ part:String)throws->Int {
            let url=folder.appendingPathComponent(part)
            var s=stat()
            if lstat(url.path,&s) != 0 && errno==ENOENT{return 0}
            guard (s.st_mode & S_IFMT)==S_IFDIR else{throw Issue("课程库目录异常，未删除。")}
            return try manager.contentsOfDirectory(atPath:url.path).filter{$0.hasSuffix(".json")}.count
        }
        let next=index.entries.first(where:{$0.id != id})
        let notice=next==nil ? "将新建一个空白课程库。":active==id ? "将切换到「"+next!.name+"」。":"当前课程库保持不变。"
        return (item.name,"本库的 \(try count("Units")) 份课程文件（含旧版本）、\(try count("Exams")) 份试卷，以及课表、笔迹和学习记录将移到废纸篓。原始资料、其他库和钥匙串密钥会保留。\n\n"+notice)
    }
    // The main vault shares its parent with the index and all sibling vaults.
    // Only move explicitly owned payloads. Keep the index lock through rollback.
    func remove(_ id:String,recycle:((URL)throws->Void)?=nil)throws->Library? {
        _=try removal(id)
        let source=try directory(id)
        let fd=Darwin.open(base.appendingPathComponent(".vault-index.lock").path,O_CREAT|O_RDWR|O_NOFOLLOW,0o600)
        guard fd>=0 else{throw Issue("无法锁定课程库。")}
        defer{Darwin.close(fd)}
        guard flock(fd,LOCK_EX|LOCK_NB)==0,try currentFile()==previous else{throw Issue("课程库已变化，请重新打开应用。")}
        let lock=Darwin.open(source.appendingPathComponent(".progress.lock").path,O_CREAT|O_RDWR|O_NOFOLLOW,0o600)
        guard lock>=0 else{throw Issue("无法锁定学习记录。")}
        defer{Darwin.close(lock)}
        guard flock(lock,LOCK_EX|LOCK_NB)==0 else{throw Issue("正在保存记录，请稍后再试。")}
        var updated=index
        updated.entries.removeAll{$0.id==id}
        if updated.entries.isEmpty {
            let newID=UUID().uuidString
            _=try directory(newID,create:true)
            updated.entries=[Entry(id:newID,name:"我的课程")]
        }
        if id=="main" {updated.version=2}
        var next:Library?
        if active==id {
            updated.active=updated.entries[0].id
            let lib=try Library(at:directory(updated.active),resources:updated.active=="main" ? bundled:nil)
            _=try lib.load()
            next=lib
        }
        let payload=try JSONEncoder().encode(updated)
        let stage=base.appendingPathComponent("Luma-课程库-"+UUID().uuidString,isDirectory:true)
        try manager.createDirectory(at:stage,withIntermediateDirectories:false,attributes:[.posixPermissions:0o700])
        var moved=[(URL,URL)](),published=false
        do {
            let paths:[URL]
            if id=="main" {
                let owned:Set<String>=["Units","Exams","CourseArchive","RestorePoints","progress-v1.json","progress-v1.previous.json","backup-folder-v1.plist"]
                paths=try manager.contentsOfDirectory(at:source,includingPropertiesForKeys:nil).filter{
                    owned.contains($0.lastPathComponent) || $0.lastPathComponent.range(of:"^progress-original-[0-9a-f]{64}[.]json$",options:.regularExpression) != nil
                }
            }else{paths=[source]}
            for url in paths {
                let dest=stage.appendingPathComponent(url.lastPathComponent)
                try manager.moveItem(at:url,to:dest)
                moved.append((dest,url))
            }
            try payload.write(to:file,options:.atomic);published=true
            if let recycle {try recycle(stage)}
            else {try manager.trashItem(at:stage,resultingItemURL:nil)}
        }catch{
            do{
                for (from,to) in moved.reversed(){try manager.moveItem(at:from,to:to)}
                if published {
                    if let previous {try previous.write(to:file,options:.atomic)}
                    else {try manager.removeItem(at:file)}
                }
                _=rmdir(stage.path)
            }catch{throw Issue("还原未完成。请保留课程目录下的「"+stage.lastPathComponent+"」并退出应用。")}
            throw Issue("无法移到废纸篓，原课程库已保留。")
        }
        previous=payload;index=updated
        return next
    }
}
