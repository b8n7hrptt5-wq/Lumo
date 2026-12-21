import AppKit
import Foundation
import Darwin

enum SnapshotError:String,LocalizedError {
    case choose="请重新选择备份文件夹。"
    case directory="请使用独立的普通文件夹，不能使用本机学习档案目录或符号链接。"
    case damage="备份或导入资料未通过完整性检查，未替换学习记录。"
    case size="文件过大，未替换学习记录。"
    case unavailable="文件尚未同步到这台 Mac，请先在 Finder 下载后再试。"
    case busy="学习记录有变化，请重新打开备份面板再试。"
    case conflict="本机已存在不同内容的同名资料，未覆盖原件。"
    case missing="请至少保存一次学习记录后再备份。"
    case version="暂不支持这个备份版本。"
    var errorDescription:String? {rawValue}
}

// A snapshot contains no user-provided paths. Only validated, digest-addressed data can be restored.
private struct RecordBundle:Codable {
    let format:Int
    let time:Int64
    let profile:Data
    let units:[String:Data]
    let exams:[String:Data]
}
private struct BackupLocation:Codable {
    var bookmark:Data
    var enabled=false
    var lastDay=""
    var owned=[String]()
}
struct SnapshotStore:Sendable {
    let root:URL
    let resources:URL?
    private var config:URL {root.appendingPathComponent("backup-folder-v1.plist")}
    private var record:URL {root.appendingPathComponent("progress-v1.json")}
    private var recovery:URL {root.appendingPathComponent("RestorePoints",isDirectory:true)}
    private var manager:FileManager { FileManager.default }
    private let limit=384*1024*1024
    private let settingsLimit=1024*1024
    private var encoder:PropertyListEncoder {let e=PropertyListEncoder();e.outputFormat = .binary;return e}
    private let directoryName:String
    init(root:URL,resources:URL?=Bundle.main.resourceURL,vault:String="main"){
        self.root=root;self.resources=resources
        directoryName=UUID(uuidString:vault).map{"Luma-Backups-"+$0.uuidString} ?? "Luma-Backups"
    }

    static func today(_ date:Date)->String {
        let d=Calendar(identifier:.gregorian).dateComponents([.year,.month,.day],from:date)
        return String(format:"%04d-%02d-%02d",d.year!,d.month!,d.day!)
    }
    private func directory(_ dir:URL,create:Bool=false)throws{
        guard dir.isFileURL else {throw SnapshotError.directory}
        var s=stat()
        if lstat(dir.path,&s) != 0 {
            guard create,errno==ENOENT else {throw SnapshotError.directory}
            try manager.createDirectory(at:dir,withIntermediateDirectories:false,attributes:[.posixPermissions:0o700])
            guard lstat(dir.path,&s)==0 else {throw SnapshotError.directory}
        }
        guard (s.st_mode & S_IFMT)==S_IFDIR else {throw SnapshotError.directory}
    }
    private func read(_ url:URL,maximum:Int,optional:Bool=false)throws->Data? {
        let fd=Darwin.open(url.path,O_RDONLY|O_NOFOLLOW|O_NONBLOCK|O_CLOEXEC)
        if fd<0 {
            if errno==ENOENT && optional{return nil}
            throw SnapshotError.unavailable
        }
        defer { Darwin.close(fd) }
        var s=stat()
        guard fstat(fd,&s)==0,(s.st_mode & S_IFMT)==S_IFREG,s.st_nlink==1 else {throw SnapshotError.damage}
        guard s.st_size>0,s.st_size<=maximum else {throw SnapshotError.size}
        let handle=FileHandle(fileDescriptor:fd,closeOnDealloc:false)
        guard let data=try handle.read(upToCount:Int(s.st_size)+1),data.count==s.st_size else {throw SnapshotError.damage}
        return data
    }
    private func readConfig()throws->BackupLocation? {
        guard let data=try read(config,maximum:settingsLimit,optional:true) else {return nil}
        return try PropertyListDecoder().decode(BackupLocation.self,from:data)
    }
    private func saveConfig(_ location:BackupLocation)throws{
        try encoder.encode(location).write(to:config,options:.atomic)
        try manager.setAttributes([.posixPermissions:0o600],ofItemAtPath:config.path)
    }
    private func folder(_ url:URL,create:Bool)throws->URL{
        try directory(url)
        let candidate=url.appendingPathComponent(directoryName,isDirectory:true)
        let a=candidate.resolvingSymlinksInPath().standardizedFileURL.path+"/"
        let b=root.resolvingSymlinksInPath().standardizedFileURL.path+"/"
        guard !a.hasPrefix(b),!b.hasPrefix(a) else {throw SnapshotError.directory}
        try directory(candidate,create:create)
        return candidate
    }
    func choose(_ url:URL)throws{
        _=try folder(url,create:true)
        let bookmark=try url.bookmarkData(options:.minimalBookmark,includingResourceValuesForKeys:nil,relativeTo:nil)
        if var old=try? readConfig(),let previous=try? resolve(old),
           previous.standardizedFileURL.path==url.standardizedFileURL.path {
            old.bookmark=bookmark;try saveConfig(old);return
        }
        try saveConfig(BackupLocation(bookmark:bookmark))
    }
    private func resolve(_ location:BackupLocation)throws->URL{
        var stale=false
        let url=try URL(resolvingBookmarkData:location.bookmark,options:[.withoutUI,.withoutMounting],relativeTo:nil,bookmarkDataIsStale:&stale)
        guard !stale else {throw SnapshotError.choose}
        return url
    }
    private func access<T>(_ location:BackupLocation,_ block:(URL)throws->T)throws->T {
        let url=try resolve(location),scope=url.startAccessingSecurityScopedResource()
        defer{if scope{url.stopAccessingSecurityScopedResource()}}
        return try block(folder(url,create:false))
    }
    func enable(_ value:Bool)throws {
        guard var loc=try readConfig() else {throw SnapshotError.choose}
        if value {try access(loc){_ in ()}}
        loc.enabled=value
        try saveConfig(loc)
    }
    private static func matches(_ s:String,_ pattern:String)->Bool{
        s.range(of:pattern,options:.regularExpression) != nil
    }
    private static func validName(_ s:String)->Bool{
        matches(s,"^[0-9]{13}-[a-f0-9]{64}[.]lumabak$")
    }
    private func sanitize(_ original:Data,local:Bool)throws->Data {
        guard var p=try JSONSerialization.jsonObject(with:original) as? [String:Any],
              p["version"] as? Int==1,
              let route=p["route"] as? String,["book","start","quiz","end"].contains(route),
              p["days"] is [String:[String:Any]],
              let units=p["units"] as? [String:[String:Any]] else {throw SnapshotError.damage}
        // The app's API authorizations, credentials, transcripts and system settings live outside this schema.
        let allowed:Set<String>=["version","route","current","resume","day","days","units","zoom","readingPrefs","penPrefs","face","sound","tip",
            "calendarView","autoDeck","resumeBySubject","graphLinks","studyLimits","studyPauses","deferredStudy","plan","previousPlan","planSettings","extraDay","earlyEnd","lastReplan","recallDrafts","exams","outfit","shelf","_builtInV1"]
        p=p.filter{allowed.contains($0.key) || (local && ["practiceRoom","fixedStudy","studyDeck","doubts","paperStudy"].contains($0.key))}
        var fields:Set<String>=["route","positions","answers","reviews","stars","models","ink","completed","confirmedSections","seconds","returning","webPractice","marks","revision"]
        // A chosen folder can be synced by iCloud even if its URL looks local.
        // Only the app's private rollback copy may contain tutor summaries.
        if local {fields.formUnion(["notes","studyDeck","doubts"])}
        p["units"]=units.mapValues{$0.filter{fields.contains($0.key)}}
        if let proof=p["_builtInV1"]{
            guard let packed=proof as? String else {throw SnapshotError.damage}
            let dict=try JSONDecoder().decode([String:CourseProof].self,from:Data(packed.utf8))
            p["_builtInV1"]=String(decoding:try JSONEncoder().encode(dict),as:UTF8.self)
        }
        if let exams=p["exams"] {
            guard let store=exams as? [String:Any],let attempts=store["attempts"] as? [[String:Any]],store["later"] is [String] else {throw SnapshotError.damage}
            for a in attempts {
                guard let status=a["status"] as? String,["running","paused","submitted"].contains(status),
                      a["paper"] is String,a["started"] is NSNumber,a["deadline"] is NSNumber,
                      a["answers"] is [String:Any],a["assessed"] is [String:Any],a["flags"] is [String:Any] else {throw SnapshotError.damage}
            }
        }
        return try JSONSerialization.data(withJSONObject:p,options:[.sortedKeys])
    }
    private func checkImport(_ data:Data,id:String,exam:Bool)throws{
        guard Self.matches(id,"^[a-f0-9]{64}$") else {throw SnapshotError.damage}
        if exam {
            guard data.count<=48*1024*1024,CourseProof.digest(data)==id,
                  let obj=try JSONSerialization.jsonObject(with:data) as? [String:Any],
                  obj["version"] as? Int==1,obj["questions"] is [[String:Any]] else {throw SnapshotError.damage}
        }else{
            guard data.count<=52*1024*1024,let object=try JSONSerialization.jsonObject(with:data) as? [String:Any],
                  object["id"] as? String==id,let raw=object["raw"] as? String,raw.utf8.count<=8*1024*1024,
                  let ext=object["ext"] as? String,["md","txt","markdown","json"].contains(ext),object["name"] is String,
                  CourseProof.digest(Data(raw.utf8))==id||CourseProof.digest(Data(("\u{feff}"+raw).utf8))==id else {throw SnapshotError.damage}
        }
    }
    private func imports(exam:Bool,remaining:inout Int)throws->[String:Data] {
        let dir=root.appendingPathComponent(exam ? "Exams":"Units",isDirectory:true)
        var s=stat()
        if lstat(dir.path,&s) != 0 && errno==ENOENT {return [:]}
        try directory(dir)
        var result=[String:Data]()
        for f in try manager.contentsOfDirectory(at:dir,includingPropertiesForKeys:nil) where f.pathExtension=="json"{
            let id=f.deletingPathExtension().lastPathComponent
            guard let data=try read(f,maximum:min(remaining,52*1024*1024)) else {throw SnapshotError.damage}
            try checkImport(data,id:id,exam:exam)
            remaining-=data.count;result[id]=data
        }
        return result
    }
    private func snapshot(_ date:Date,profile:Data,local:Bool)throws->Data{
        let progress=try sanitize(profile,local:local)
        var room=limit-progress.count
        let units=try imports(exam:false,remaining:&room)
        let exams=try imports(exam:true,remaining:&room)
        let bundle=RecordBundle(format:1,time:Int64(date.timeIntervalSince1970*1000),profile:progress,units:units,exams:exams)
        let output=try encoder.encode(bundle)
        guard output.count<=limit else {throw SnapshotError.size}
        return output
    }
    private func put(_ data:Data,in dir:URL,at date:Date)throws->String{
        let name=String(Int64(date.timeIntervalSince1970*1000))+"-"+CourseProof.digest(data)+".lumabak"
        guard Self.validName(name) else {throw SnapshotError.damage}
        let target=dir.appendingPathComponent(name)
        let temp=dir.appendingPathComponent(".luma-"+UUID().uuidString+".tmp")
        defer{try? manager.removeItem(at:temp)}
        try data.write(to:temp,options:.withoutOverwriting)
        try manager.setAttributes([.posixPermissions:0o600],ofItemAtPath:temp.path)
        try manager.moveItem(at:temp,to:target)
        return name
    }
    func due(_ date:Date)throws->Bool{
        guard let loc=try readConfig(),loc.enabled else {return false}
        return loc.lastDay != Self.today(date)
    }
    @discardableResult func backup(_ date:Date=Date())throws->String{
        guard var loc=try readConfig() else {throw SnapshotError.choose}
        guard let saved=try read(record,maximum:limit,optional:true) else {throw SnapshotError.missing}
        let data=try snapshot(date,profile:saved,local:false)
        return try access(loc){dir in
            let name=try put(data,in:dir,at:date)
            loc.owned.insert(name,at:0);loc.lastDay=Self.today(date)
            // Never prune backups from other Macs, unknown files, symlinks or altered snapshots.
            for old in loc.owned.dropFirst(7) where Self.validName(old) {
                let f=dir.appendingPathComponent(old)
                if let bytes=try? read(f,maximum:limit),old.hasSuffix("-"+CourseProof.digest(bytes)+".lumabak"){
                    try? manager.removeItem(at:f)
                }
            }
            loc.owned=Array(loc.owned.prefix(7))
            try saveConfig(loc);return name
        }
    }
    private func list(_ dir:URL,local:Bool)throws->[[String:Any]]{
        try directory(dir)
        return try manager.contentsOfDirectory(at:dir,includingPropertiesForKeys:nil).compactMap{f-> [String:Any]? in
            let name=f.lastPathComponent
            guard Self.validName(name),let n=Int64(name.prefix(13)) else {return nil}
            var s=stat()
            guard lstat(f.path,&s)==0,(s.st_mode & S_IFMT)==S_IFREG,s.st_nlink==1 else {return nil}
            return ["name":name,"local":local,"time":n,"size":s.st_size]
        }.sorted{($0["time"] as! Int64)>($1["time"] as! Int64)}
    }
    func status()->[String:Any]{
        var result:[String:Any]=["configured":false,"enabled":false,"snapshots":[]]
        result["local"]=(try? list(recovery,local:true)) ?? []
        do {
            if let loc=try readConfig(){
                result["enabled"]=loc.enabled;result["lastDay"]=loc.lastDay
                try access(loc){dir in
                    result["configured"]=true;result["directoryName"]=dir.lastPathComponent;result["folder"]=dir.deletingLastPathComponent().lastPathComponent
                    result["snapshots"]=try list(dir,local:false)
                }
            }
        }catch{result["problem"]=error.localizedDescription}
        return result
    }
    private func extract(_ name:String,dir:URL)throws->RecordBundle{
        try directory(dir)
        guard Self.validName(name),let data=try read(dir.appendingPathComponent(name),maximum:limit),
              name.hasSuffix("-"+CourseProof.digest(data)+".lumabak") else {throw SnapshotError.damage}
        let bundle=try PropertyListDecoder().decode(RecordBundle.self,from:data)
        guard bundle.format==1,Int64(name.prefix(13))==bundle.time else {throw SnapshotError.version}
        for (id,data) in bundle.units{try checkImport(data,id:id,exam:false)}
        for (id,data) in bundle.exams{try checkImport(data,id:id,exam:true)}
        return bundle
    }
    func restore(_ name:String,local:Bool,expected:Data?=nil)throws{
        let before=try read(record,maximum:limit,optional:true)
        if let expected,expected != before {throw SnapshotError.busy}
        let bundle:RecordBundle
        if local {bundle=try extract(name,dir:recovery)}
        else{
            guard let loc=try readConfig() else {throw SnapshotError.choose}
            bundle=try access(loc){try extract(name,dir:$0)}
        }
        // Run the installed reader's validation and migrations in a temporary library first.
        let temp=manager.temporaryDirectory.appendingPathComponent("luma-restore-"+UUID().uuidString,isDirectory:true)
        try manager.createDirectory(at:temp,withIntermediateDirectories:false,attributes:[.posixPermissions:0o700])
        defer{try? manager.removeItem(at:temp)}
        let scratch=try Library(at:temp,resources:resources)
        let profile=temp.appendingPathComponent("progress-v1.json")
        try sanitize(bundle.profile,local:local).write(to:profile,options:.withoutOverwriting)
        let preview=try scratch.load()
        guard var state=preview["state"] as? [String:Any],(preview["errors"] as? [String] ?? []).isEmpty else {throw SnapshotError.damage}
        // Restore the selected study timeline, retaining local-only annotations
        // under their exact content IDs. Do this after version migration so an
        // old local annotation can never prevent a newer unit being migrated.
        if !local,let before {
            guard let existing=try JSONSerialization.jsonObject(with:before) as? [String:Any],
                  let own=existing["units"] as? [String:[String:Any]],
                  var units=state["units"] as? [String:[String:Any]] else {throw SnapshotError.damage}
            for (id,record) in own {
                if let notes=record["notes"] as? [String:Any],!notes.isEmpty {
                    units[id,default:[:]]["notes"]=notes
                }
            }
            state["units"]=units
        }
        if let before {
            guard let existing=try JSONSerialization.jsonObject(with:before) as? [String:Any] else {throw SnapshotError.damage}
            try DeletedSubmissions.protect(&state,existing:existing,local:local)
        }
        try scratch.write(String(decoding:try JSONSerialization.data(withJSONObject:state),as:UTF8.self))
        let restored=try Data(contentsOf:profile)
        let lock=Darwin.open(root.appendingPathComponent(".progress.lock").path,O_CREAT|O_RDWR|O_NOFOLLOW,0o600)
        guard lock>=0 else {throw SnapshotError.busy}
        defer{Darwin.close(lock)}
        guard flock(lock,LOCK_EX|LOCK_NB)==0,try read(record,maximum:limit,optional:true)==before else{throw SnapshotError.busy}
        var additions=[(URL,Data)]()
        for (kind,items) in [("Units",bundle.units),("Exams",bundle.exams)] where !items.isEmpty{
            let dir=root.appendingPathComponent(kind,isDirectory:true);try directory(dir,create:true)
            for (id,body) in items{
                let path=dir.appendingPathComponent(id+".json")
                if let data=try read(path,maximum:52*1024*1024,optional:true){
                    do{try checkImport(data,id:id,exam:kind=="Exams")}catch{throw SnapshotError.conflict}
                }else {additions.append((path,body))}
            }
        }
        if let old=before{
            try directory(recovery,create:true)
            let now=Date()
            _=try put(snapshot(now,profile:old,local:true),in:recovery,at:now)
        }
        var added=[URL]()
        do {
            for (file,body) in additions{try body.write(to:file,options:.withoutOverwriting);added.append(file)}
            try restored.write(to:record,options:.atomic)
        }catch{
            for file in added{try? manager.removeItem(at:file)}
            throw error
        }
    }
}

@MainActor final class StudyBackup {
    private let store:SnapshotStore
    private let queue=DispatchQueue(label:"study.luma.snapshot",qos:.utility)
    private var nextCheck=Date.distantPast
    private var failure:String?
    init(root:URL,resources:URL?,vault:String){store=SnapshotStore(root:root,resources:resources,vault:vault)}
    func didSave(){
        let now=Date()
        guard now>=nextCheck else{return}
        nextCheck=now.addingTimeInterval(60)
        let store=self.store
        queue.async{
            do{
                guard try store.due(now) else{return}
                try store.backup(now)
                DispatchQueue.main.async{self.failure=nil}
            }catch{
                let reason=error.localizedDescription
                DispatchQueue.main.async{self.failure=reason}
            }
        }
    }
    func handle(_ request:[String:Any],window:NSWindow,reply:@escaping(Any?,String?)->Void){
        let op=request["action"] as? String ?? "status"
        if op=="choose"{
            let panel=NSOpenPanel()
            panel.canChooseFiles=false;panel.canChooseDirectories=true;panel.canCreateDirectories=true
            panel.allowsMultipleSelection=false
            panel.message="选择你在 iCloud 云盘中的私人文件夹。Lumo 会为当前课程库创建专用备份目录，选好后再决定是否自动备份。"
            panel.beginSheetModal(for:window){result in
                guard result == .OK,let url=panel.url else{reply(nil,nil);return}
                self.run(op,request:request,folder:url,reply:reply)
            }
        }else{run(op,request:request,folder:nil,reply:reply)}
    }
    private func run(_ op:String,request:[String:Any],folder:URL?,reply:@escaping(Any?,String?)->Void){
        let store=self.store
        queue.async{
            do{
                switch op{
                case "status":break
                case "choose":guard let folder else{throw SnapshotError.choose};try store.choose(folder)
                case "enable":try store.enable(true);if try store.due(Date()){try store.backup()}
                case "disable":try store.enable(false)
                case "save":try store.backup()
                case "restore":
                    guard let id=request["name"] as? String else {throw SnapshotError.damage}
                    try store.restore(id,local:request["local"] as? Bool==true)
                default:throw SnapshotError.damage
                }
                let status=store.status()
                DispatchQueue.main.async{
                    if op != "status"{self.failure=nil}
                    var response=status
                    if let failed=self.failure{response["problem"]="自动备份失败 · "+failed}
                    reply(response,nil)
                }
            }catch{
                let reason=error.localizedDescription
                DispatchQueue.main.async{reply(nil,reason)}
            }
        }
    }
}
