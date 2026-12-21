import SwiftUI
import UniformTypeIdentifiers

extension Family {
    var student:Student?{snapshot?.payload.student}
    var reviewDrills:[Drill]{(student?.drills ?? []).filter{!progress.removed($0)}}
    func changeReview(_ drill:Drill,remove:Bool,owner:String?){
        guard owner==snapshot?.token,student?.drills.contains(drill)==true else{return}
        var updated=progress
        updated.setRemoved(drill,remove)
        if let link,link.role == .student,owner==link.token {
            do{try LocalPocket.store(updated,link.token+".progress")}
            catch{self.error=ui("未能保存，请重试。");return}
        }
        progress=updated
    }
    var lastUpdate:String{
        if let snapshot {return Date(timeIntervalSince1970:Double(snapshot.revision)/1000).formatted(date:.abbreviated,time:.shortened)}
        return FileManager.default.fileExists(atPath:Self.local.path) ? "手动导入":"尚未连接"
    }
    func restorePocket(){
        snapshot=nil;link=nil;progress=StudyProgress();synced=0;status="";selected=6
        report = .empty;demo=false
        let last=UserDefaults.standard.string(forKey:"pocket.role")
        let source=last.flatMap(ReaderRole.init(rawValue:))
        let stored=source.flatMap{LocalPocket.load(Connection.self,$0.rawValue)}
        if let stored,stored.role==source,UUID(uuidString:stored.token) != nil{
            let role=stored.role
            link=stored
            if let d=try? Data(contentsOf:LocalPocket.folder.appendingPathComponent(stored.token)),let saved=try? Snapshot.checked(d,role:role,token:stored.token){
                apply(saved,first:true)
            }
            if role == .student{
                progress=LocalPocket.load(StudyProgress.self,stored.token+".progress") ?? StudyProgress()
                if UserDefaults.standard.string(forKey:"pocket.look")==nil,let previous=progress.outfit{outfit=previous}
                synced=UserDefaults.standard.double(forKey:"sent."+stored.token)
            }
        }else if FileManager.default.fileExists(atPath:Self.local.path){
            do{report=try Report.decode(Data(contentsOf:Self.local));selected=report.days.lastIndex(where:\.active) ?? 6;demo=false}
            catch{self.error="本机摘要无法读取，请重新导入。"}
        }
    }
    func apply(_ incoming:Snapshot,first:Bool){
        let old=day.date,keep=selected != 6
        snapshot=incoming;report=incoming.payload.report;demo=false
        selected=first ? (report.days.lastIndex(where:\.active) ?? 6) : (keep ? report.days.firstIndex(where:{$0.date==old}) ?? 6:6)
        if first || day.date != old {reset()}
    }
    func disconnect(){
        guard let role=link?.role,!syncing else{return}
        do{
            try LocalPocket.clear(role.rawValue)
            if let link{try LocalPocket.clear(link.token)}
            reset();readingPath=[];tab=0;restorePocket()
        }catch{self.error="无法断开连接，请检查本机空间。"}
    }
    func update(_ folder:URL?=nil,force:Bool=false){
        guard !syncing,folder != nil || link != nil else{return}
        let role:ReaderRole
        if let folder{
            let study=FileManager.default.fileExists(atPath:folder.appendingPathComponent("Study.json").path)
            let family=FileManager.default.fileExists(atPath:folder.appendingPathComponent("Family.json").path)
            guard !study || !family else{status=ui(SyncIssue.mixed.rawValue);error=status;return}
            role=family || (!study && folder.lastPathComponent.hasPrefix("Luma 家长")) ? .parent:.student
        }else if let link{role=link.role}else{return}
        syncing=true;status=""
        let fresh = folder==nil && role == .student && blockConflict==nil && blockRevision==snapshot?.revision && snapshot?.payload.student?.bookBlocks != nil
        let packet = fresh ? blockCall("packet")["packet"] as? String:nil
        let changes = packet==sentBlocks ? nil:packet
        Task{
            defer{syncing=false}
            do{
                let result:Drive.Result
                var retries=0
                while true {
                    do {
                        result=try await Drive.shared.update(folder:folder,role:role,link:folder==nil ? link:nil,current:folder==nil ? snapshot:nil,progress:progress.edited>synced ? progress:nil,force:force,blocks:changes)
                        break
                    } catch let issue as SyncIssue where (issue == .download || issue == .pending) && retries < 4 && folder != nil {
                        retries += 1
                        status=ui("正在等 iCloud 更新文件…")
                        try await Task.sleep(for:.seconds(2))
                    }
                }
                if let next=result.book {try LocalPocket.store(next,next.token)}
                if result.link.bookmark != link?.bookmark || result.link.token != link?.token {try LocalPocket.store(result.link,role.rawValue)}
                let previous=link
                UserDefaults.standard.set(role.rawValue,forKey:"pocket.role")
                link=result.link
                if let next=result.book {apply(next,first:folder != nil || snapshot==nil)}
                else if let changes {sentBlocks=changes}
                if role == .student,bookOwner==workspaceID {refreshBlocks()}
                if let previous,previous.role==role,previous.token != link?.token{try? LocalPocket.clear(previous.token)}
                if folder != nil{
                    readingPath=[];weekly=false
                    progress=LocalPocket.load(StudyProgress.self,result.link.token+".progress") ?? StudyProgress()
                    if UserDefaults.standard.string(forKey:"pocket.look")==nil,let previous=progress.outfit{outfit=previous}
                    synced=UserDefaults.standard.double(forKey:"sent."+result.link.token)
                    tab=0
                }
                if result.written>0 {synced=result.written;UserDefaults.standard.set(synced,forKey:"sent."+result.link.token)}
                status=""
            }catch{
                let note=(error as? SyncIssue)?.rawValue ?? "暂时无法同步，请检查 iCloud 云盘或重新选择文件夹。"
                status=ui(note)
                if force || folder != nil {self.error=status}
            }
        }
    }
    func saveProgress(send:Bool=true){
        guard let link,link.role == .student else{return}
        if send {progress.edited=Date().timeIntervalSince1970}
        do{try LocalPocket.store(progress,link.token+".progress")}
        catch{self.error="手机进度暂时无法保存。"}
        if send{update()}
    }
}

struct CloudGuide:View {
    @EnvironmentObject var f:Family
    @Environment(\.dismiss) var dismiss
    @State private var picking=false
    @State private var removing=false
    var body:some View{
        NavigationStack{
            Form{
                Group{
                    Section {
                        Label(f.link.map{ $0.role.folder+" · "+String($0.token.prefix(8))} ?? "尚未连接",systemImage:"icloud")
                        if f.link != nil {Text("Mac 更新于 "+f.lastUpdate);Button("立即刷新"){f.update(force:true)}}
                        if f.syncing{ProgressView("正在同步…")}
                        if !f.status.isEmpty{Text(f.status).foregroundStyle(.orange)}
                    }header:{Text("当前连接")}
                    Section{
                        if let link=f.link,link.role == .student,!f.demo{
                            NavigationLink{
                                ScrollView{AnswerCamera(link:link,standalone:true).id(link.token).padding()}
                                    .navigationTitle("拍答案给 Mac")
                            }label:{Label("拍答案给 Mac",systemImage:"camera")}
                        }else{
                            Label("拍答案给 Mac",systemImage:"camera")
                            Text("连接 Mac 的「我的学习」自用文件夹后，就可以拍照传答案。").font(.footnote).foregroundStyle(.secondary)
                        }
                    }
                    Section{
                        Text(ui("在 Mac 打开「文件 → iCloud 同步 → 我的学习」。开启后，选择含 Study.json 的整个「Luma 自用 · 编号」文件夹。"))
                        Text("收到共享邀请时，选「Luma 家长」文件夹即可看学情。要读讲义，可在「讲义」页另加课程包。")
                        Button(f.link==nil ? "选择 iCloud 文件夹":"重新选择文件夹",systemImage:"folder"){picking=true}.disabled(f.syncing)
                    }footer:{Text("自用文件夹会收到手机续读位置和练习统计，请勿共享。共享摘要只读。")}
                    ForEach(ReaderRole.allCases,id:\.self){source in
                        if let other=LocalPocket.load(Connection.self,source.rawValue),other.token != f.link?.token{
                            Button("连接已授权的 "+source.folder+" · "+String(other.token.prefix(8))){
                                f.reset();f.readingPath=[];f.tab=0;UserDefaults.standard.set(source.rawValue,forKey:"pocket.role");f.restorePocket();f.update(force:true);dismiss()
                            }.disabled(f.syncing)
                        }
                    }
                    if f.link != nil{
                        Section{Button("断开同步",role:.destructive){removing=true}.disabled(f.syncing)}
                    }
                }
            }.navigationTitle("iCloud 同步").navigationBarTitleDisplayMode(.inline).toolbar{Button("完成"){dismiss()}}
            .fileImporter(isPresented:$picking,allowedContentTypes:[.folder]){result in
                if case let .success(url)=result{
                    let scoped=url.startAccessingSecurityScopedResource()
                    f.update(url,force:true)
                    Task{
                        while f.syncing{try? await Task.sleep(for:.milliseconds(100))}
                        if scoped{url.stopAccessingSecurityScopedResource()}
                        if f.status.isEmpty{dismiss()}
                    }
                }
            }
            .alert("断开并移除手机上的同步副本？",isPresented:$removing){Button("断开",role:.destructive){f.disconnect()};Button("取消",role:.cancel){}}message:{Text("保留手机练习进度。不会删除 iCloud 文件或撤销已有共享。")}
            .alert("请检查同步",isPresented:Binding(get:{f.error != nil},set:{if !$0{f.error=nil}})){Button("知道了"){f.error=nil}}message:{Text(f.error ?? "")}
        }
    }
}
