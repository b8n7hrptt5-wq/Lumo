import SwiftUI

// Owned by Family for the full app session, including when the picker is dismissed.
@MainActor final class RecitationJob:ObservableObject {
    @Published private(set) var running=false
    @Published private(set) var completed=0
    @Published private(set) var status=""
    @Published private(set) var revision=0
    private(set) var total=0,owner="",failure:String?,result:UUID?
    private var task:Task<Void,Never>?
    @Published private(set) var hasUpdate=false
    func seen(_ id:String){if owner==id{hasUpdate=false}}
    private var background:UIBackgroundTaskIdentifier = .invalid
    func stop(){
        task?.cancel()
    }
    private func endBackground(){
        if background != .invalid {UIApplication.shared.endBackgroundTask(background);background = .invalid}
    }
    struct DraftRow:Identifiable{
        let id:String
        let data:Recitation.Draft
    }
    struct Pending:Identifiable{
        let id,owner,name,model:String
        let parts:[Recitation.Chunk]
        let current:Recitation.Batch
        let models,search:Bool
    }
    @Published private(set) var waiting=[Pending]()
    private(set) var activeFile="",activeTitle="",notes=[String:String]()
    static func drafts(_ owner:String)->[DraftRow]{
        let prefix="recite-draft-"+owner
        let names=(try? FileManager.default.contentsOfDirectory(atPath:LocalPocket.folder.path)) ?? []
        return names.sorted().compactMap{file in
            guard file==prefix+".json" || (file.hasPrefix(prefix+".") && file.hasSuffix(".json") &&
                UUID(uuidString:String(file.dropFirst(prefix.count+1).dropLast(5))) != nil),
                let d=LocalPocket.load(Recitation.Draft.self,file) else{return nil}
            return DraftRow(id:file,data:d)
        }
    }
    func pauseWaiting(_ id:String){
        waiting.removeAll{$0.id==id}
        revision+=1
    }
    func occupied(_ id:String)->Bool{(running && activeFile==id) || waiting.contains{$0.id==id}}
    func start(_ f:Family,items:[Topic],parts:[Recitation.Chunk],current:Recitation.Batch,
               owner:String,model:String,name:String,models:Bool,requestSearch:Bool,file:String?=nil)throws{
        guard !items.isEmpty,!parts.isEmpty,owner==f.workspaceID,(current.remaining(parts)==0 || (model==f.model && f.cloud)),
              try items.flatMap({try Recitation.chunks($0)})==parts else{throw Recitation.Issue.stale}
        let title=name.trimmingCharacters(in:.whitespacesAndNewlines)
        let label=title.isEmpty ? items[0].title+(items.count>1 ? " 等 \(items.count) 节":""):title
        let id=file ?? "recite-draft-"+owner+"."+UUID().uuidString+".json"
        guard !occupied(id) else{return}
        if running && owner != self.owner{throw Recitation.Issue.stale}
        guard !(running && activePlan==parts && label==activeTitle),
              !waiting.contains(where:{$0.parts==parts && $0.name==label}) else{
            throw NSError(domain:"Lumo",code:1,userInfo:[NSLocalizedDescriptionKey:"这份讲义已在编写队列里，可以返回查看进度。"])
        }
        try LocalPocket.store(current.draft(parts,name:label,model:model,models:models,search:requestSearch),id)
        notes.removeValue(forKey:id)
        waiting.append(Pending(id:id,owner:owner,name:label,model:model,parts:parts,current:current,models:models,search:requestSearch))
        next(f)
    }
    private var activePlan=[Recitation.Chunk]()
    private func next(_ f:Family){
        guard !running,!waiting.isEmpty else{return}
        let work=waiting.removeFirst()
        let owner=work.owner,parts=work.parts,model=work.model,name=work.name,models=work.models
        let current=work.current,requestSearch=work.search,draftFile=work.id
        let needsCloud=current.remaining(parts)>0
        activeFile=draftFile;activeTitle=name;activePlan=parts
        self.owner=owner;running=true;failure=nil;result=nil;hasUpdate=false
        total=parts.count;completed=current.count(parts);status="准备编写"
        let selected=Set(parts.map(\.id))
        let items=f.topics.filter{selected.contains($0.id)}
        let storage="recitation-"+owner+".json"
        background=UIApplication.shared.beginBackgroundTask(withName:"编写背诵讲义"){[weak self] in
            Task{@MainActor in self?.endBackground()}
        }
        let names=Dictionary(items.map{($0.id,$0.title)},uniquingKeysWith:{a,_ in a})
        @MainActor func check()throws{
            try Task.checkCancellation()
            guard owner==f.workspaceID,!needsCloud || (f.cloud && model==f.model) else{throw Recitation.Issue.stale}
        }
        task=Task{ @MainActor [self] in
            defer{
                endBackground();task=nil;running=false;hasUpdate=true
                if let failure{notes[draftFile]=failure}
                activePlan=[];activeFile="";revision+=1
                next(f)
            }
            do{
                try check()
                guard try items.flatMap({try Recitation.chunks($0)})==parts else{throw Recitation.Issue.stale}
                var hints=[String:String](),searched=Set<String>()
                @MainActor func saveProgress()async throws{
                    try check()
                    let data=current.draft(parts,name:name,model:model,models:models,search:requestSearch)
                    try await Task.detached(priority:.utility){try LocalPocket.store(data,draftFile)}.value
                }
                try await saveProgress()
                try await current.run(parts){part,issue in
                    try check()
                    let heading=names[part.id] ?? part.title
                    if requestSearch {
                        var queries=Recitation.searchTerms(heading)
                        if case .gap=issue {
                            // Use only terms from the already consented title for a second search.
                            if let key=queries.last {queries=[key]+queries.dropLast()}
                        }
                        // Try a shorter heading on an empty search or when a response needs repair.
                        for (i,key) in queries.enumerated(){
                            if i>0 && issue==nil && hints[part.id]?.isEmpty==false{break}
                            if i>1 && issue==nil{break}
                            guard searched.insert(part.id+"|"+key).inserted else{continue}
                            status=(i==0 ? "查找相关概念 · ":"换关键词补查 · ")+heading
                            let result=(try? await Transport.searchHints(key)) ?? ""
                            try check()
                            if !result.isEmpty {if hints[part.id]?.contains(result) != true{hints[part.id,default:""]+="\n"+result};break}
                        }
                        if hints[part.id]?.isEmpty != false {current.misses.insert(part.id)}
                        else{current.misses.remove(part.id)}
                    }
                    if case .gap=issue {status="补写 · "+heading}
                    else{status=(issue == nil ? "编写 · ":"修正 · ")+heading}
                    current.hints[part.id]=hints[part.id]
                    let messages=Recitation.messages(part,repair:issue,lookup:hints[part.id] ?? "")
                    let reply=try await Transport.completion(messages,model,reciting:true)
                    try check()
                    return reply
                } progress:{_,count in
                    completed=count
                    try await saveProgress()
                }
                try check()
                let latest=f.topics.filter{selected.contains($0.id)}
                guard try latest.flatMap({try Recitation.chunks($0)})==parts else{throw Recitation.Issue.stale}
                let pending=parts.enumerated().compactMap{ index,part -> String? in
                    guard current.verified[part]==nil else{return nil}
                    let note="所选文字模型未返回可用的正文。其他段落已保留。"
                    return "第 \(index+1) 段《\(names[part.id] ?? part.title)》\n"+note
                }
                if !pending.isEmpty{

                    failure="已整理 \(completed)/\(total) 段。草稿已保存，还剩 \(pending.count) 段可以继续。\n\n"+pending.prefix(2).joined(separator:"\n\n")
                    return
                }
                var new=MemoryList(items,title:name,models:models)
                new.text=try items.map{item in
                    var seen=Set<String>()
                    let lines=parts.filter{$0.id==item.id}.flatMap{current.verified[$0] ?? []}.filter{seen.insert($0.statement).inserted}
                    guard !lines.isEmpty else{throw Recitation.Issue.invalid}
                    return ReciteChapter(id:item.id,lines:lines)
                }
                new.offline=new.chapters(items)
                new.text=nil
                new.searchMisses=current.misses.intersection(selected).count
                let finished=new
                try await Task.detached(priority:.utility){
                    let url=LocalPocket.folder.appendingPathComponent(storage)
                    let prior=FileManager.default.fileExists(atPath:url.path) ? try JSONDecoder().decode([MemoryList].self,from:Data(contentsOf:url)) : []
                    try LocalPocket.store([finished]+prior,storage)
                    try LocalPocket.clear(draftFile)
                }.value
                result=new.id
            }catch{
                guard !Task.isCancelled else{return}
                if let fileError=error as? CocoaError,fileError.code.rawValue>=512 && fileError.code.rawValue<=1023 {failure="空间不足或文件暂不可写，请解锁手机并检查存储空间。";return}
                let reason:String
                if error is Recitation.Issue {reason=error.localizedDescription}
                else if (error as? URLError)?.code == .notConnectedToInternet {reason="网络断开了，联网后可以继续。"}
                else {reason="暂时连不上所选文字模型，请检查网络、密钥和额度。"}
                failure=reason+" 已完成 \(completed)/\(total) 段。下次从未完成的部分继续。"
            }
        }
    }

}

struct MemoryLists:View {
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @EnvironmentObject var f:Family
    @Environment(\.dismiss) private var dismiss
    @State private var saved=[MemoryList]()
    @State private var selected=Set<String>()
    @State private var query=""
    @State private var models=true
    @State private var name=""
    @State private var editing=false
    @State private var path=[UUID]()
    @State private var error=false
    @State private var removal:UUID?
    private var storage:String{"recitation-"+f.workspaceID+".json"}
    private var visible:[Topic] {f.topics.filter{(subject.isEmpty || $0.subject==subject) && (query.isEmpty || ($0.subject+$0.unit+$0.title).localizedCaseInsensitiveContains(query))}}
    private func store(_ data:[MemoryList])->Bool {
        do {try LocalPocket.store(data,storage);saved=data;return true}
        catch {self.error=true;return false}
    }
    @State private var consent=false
    @State private var settings=false
    @State private var failure:String?
    @ObservedObject var job:RecitationJob
    @State private var completed=0
    @State private var total=0
    @State private var batch=Recitation.Batch()
    @State private var requestOwner=""
    @State private var plan=[Recitation.Chunk]()
    @State private var requestModel=""
    @State private var search=false
    @State private var drafts=[RecitationJob.DraftRow]()
    @State private var editingFile:String?
    @State private var discardFile:String?
    @State private var preview:MemoryList?
    @State private var subject=""
    @State private var expanded=Set<RecitationPicker.Chapter.Key>()
    private var draft:Recitation.Draft?{drafts.first{$0.id==editingFile}?.data}
    private var paused:[RecitationJob.DraftRow]{drafts.filter{!job.occupied($0.id)}}
    private func create(){
        batch=Recitation.Batch();editingFile=nil
        name="";query="";subject="";expanded=[];selected=[];requestOwner="";requestModel=""
        plan=[];models=true;editing=true
    }
    @State private var requestSearch=false
    @State private var discard=false
    private func resume(_ row:RecitationJob.DraftRow){
        let d=row.data
        editingFile=row.id;query="";subject="";expanded=[]
        selected=Set(d.selection).intersection(f.topics.map(\.id))
        name=d.name;models=d.models;search=d.search;requestSearch=d.search
        requestOwner=f.workspaceID;requestModel=d.model
        batch=Recitation.Batch();plan=[]
        if let parts=try? f.topics.filter({selected.contains($0.id)}).flatMap({try Recitation.chunks($0)}) {
            plan=parts;batch.restore(d,plan:parts)
            completed=batch.count(parts);total=parts.count
        }
        editing=true
        if selected.count != d.selection.count {failure="部分小节已不在这个课程库，请确认选节。"}
    }
    private func confirmGeneration(){
        guard f.cloud else{settings=true;return}
        if let draft, draft.model != f.model || draft.search != search || Set(draft.selection) != selected {
            replaceDraft=true
            return
        }
        preparePlan()
    }
    @State private var replaceDraft=false
    private func preparePlan(){
        do{
            plan=try f.topics.filter{selected.contains($0.id)}.flatMap{try Recitation.chunks($0)}
            guard !plan.isEmpty else{return}
            if requestModel != f.model || requestOwner != f.workspaceID || search != requestSearch {
                batch=Recitation.Batch()
                if let draft,draft.model==f.model,draft.search==search{batch.restore(draft,plan:plan)}
            }
            requestOwner=f.workspaceID;requestSearch=search
            requestModel=f.model
            total=plan.count
            completed=batch.count(plan)
            if batch.remaining(plan)==0{generate()}else{consent=true}
        }catch{failure=error.localizedDescription}
    }
    private func generate(){
        do{
            try job.start(f,items:f.topics.filter{selected.contains($0.id)},parts:plan,current:batch,
                          owner:requestOwner,model:requestModel,name:name,models:models,requestSearch:requestSearch,file:editingFile)
            editing=false;editingFile=nil;query="";batch=Recitation.Batch()
            reload()
        }catch{failure=error.localizedDescription}
    }
    private func reload(){
        job.seen(f.workspaceID)
        saved=LocalPocket.load([MemoryList].self,storage) ?? []
        drafts=RecitationJob.drafts(f.workspaceID)
    }
    var body:some View{
        NavigationStack(path:$path){
            Group{
                if editing {picker} else {overview}
            }
            .navigationTitle(LocalizedStringKey(editing ? "选择讲义":"背诵讲义"))
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement:.cancellationAction){
                    Button(editing ? "取消":job.running ? "后台编写":"完成"){
                        if editing && (!saved.isEmpty || !drafts.isEmpty || job.running){editing=false;editingFile=nil}
                        else{dismiss()}
                    }
                }
                if !editing{ToolbarItem(placement:.primaryAction){Button("新建",systemImage:"plus"){create()}}}
            }
            .navigationDestination(for:UUID.self){id in
                if let savedList=saved.first(where:{$0.id==id}){
                    StudyBook(list:savedList,source:f.topics)
                }
            }
        }
        .onAppear{reload();if saved.isEmpty && drafts.isEmpty && !job.running && !editing{create()}}
        .onChange(of:job.revision){_,_ in
            reload()
            if !editing,!job.running,job.owner==f.workspaceID,let result=job.result,path.isEmpty,preview==nil,removal==nil,!discard{path=[result]}
        }
        .confirmationDialog("删除未完成的草稿？已生成的讲义不会受影响。",isPresented:$discard,titleVisibility:.visible){
            Button("删除草稿",role:.destructive){
                guard let file=discardFile,!job.occupied(file) else{return}
                do{try LocalPocket.clear(file);discardFile=nil;reload()}
                catch{self.error=true}
            }
        }
        .sheet(item:$preview){m in
            NavigationStack{
                StudyBook(list:m,source:f.topics)
                    .safeAreaInset(edge:.top){Text("初稿只含已写出的部分，仍可能有遗漏。").font(.footnote).padding(8)}
                    .toolbar{ToolbarItem(placement:.cancellationAction){Button("关闭"){preview=nil}}}
            }
        }
        .sheet(isPresented:$settings){Settings(open:{}).environmentObject(f)}
        .alert("更改草稿范围？",isPresented:$replaceDraft){
            Button("继续"){preparePlan()}
            Button("取消",role:.cancel){}
        }message:{Text("开始编写后只保留本次选中的小节。更换模型或检索方式会重新编写。")}
        .confirmationDialog("让所选文字模型按学科编写背诵讲义？",isPresented:$consent,titleVisibility:.visible){
            Button(job.running ? "确认加入队列":"开始生成"){generate()}
            Button("取消",role:.cancel){}
        }message:{Text("发送所选标题、正文和表格到所选文字模型。每段通常请求一次，缺少要点或公式时会自动补写，每段最多请求三次。按用量计费，本次最多 \(batch.remaining(plan)) 次。"+(requestSearch ? "另用小节标题及其关键词查询中文维基百科，所选文字模型可根据摘要补充知识点并标明来源。":""))}
        .alert("请检查所选讲义",isPresented:Binding(get:{failure != nil},set:{if !$0{failure=nil}})){
            Button("好",role:.cancel){failure=nil}
        }message:{Text(failure ?? "")}
        .alert("保存失败，原清单未改变。",isPresented:$error){Button("好"){}}
    }
    var overview:some View {
        List{
            Button{create()}label:{Label("新建背诵讲义",systemImage:"plus.circle")}
            if job.running {
                Section{
                    if job.owner==f.workspaceID{
                        VStack(alignment:.leading,spacing:10){
                            Text(job.activeTitle).font(.headline)
                            Text(job.status).font(.subheadline)
                            ProgressView(value:Double(job.completed),total:Double(max(job.total,1))).animation(reduceMotion ? nil:.smooth(duration:0.28),value:job.completed)
                            Text("已完成 \(job.completed)/\(job.total) 段。可以离开这里，去读书或做题。").font(.subheadline).foregroundStyle(.secondary)
                        }
                        Button("暂停并保留草稿"){job.stop()}
                    }else{Text("另一个课程库正在编写讲义")}
                }
            }
            if !job.waiting.isEmpty && job.owner==f.workspaceID{
                Section("排队中 · 按顺序编写"){
                    ForEach(job.waiting){row in
                        HStack{
                            Text(row.name)
                            Spacer()
                            Button("移到草稿"){job.pauseWaiting(row.id)}.font(.subheadline).buttonStyle(.borderless)
                        }
                    }
                }
            }
            if !paused.isEmpty{
                Section("草稿"){
                    ForEach(paused){row in
                        Button{
                            resume(row)
                            if selected.count==row.data.selection.count{
                                if !plan.isEmpty && batch.remaining(plan)==0 {generate()}
                                else{confirmGeneration()}
                            }
                        }label:{
                            VStack(alignment:.leading,spacing:5){
                                Text(row.data.name.isEmpty ? "继续编写背诵讲义":row.data.name)
                                if let reason=job.notes[row.id]{Text(reason).font(.footnote).foregroundStyle(.secondary)}
                                Text("已写好 \(row.data.completed.count+row.data.provisional.count) 段 · 点此继续").font(.caption).foregroundStyle(.secondary)
                            }
                        }.swipeActions{Button("删除",role:.destructive){discardFile=row.id;discard=true}}
                        .swipeActions(edge:.leading){Button("改选小节"){resume(row)}.tint(.luma)}
                        if !row.data.completed.isEmpty || !row.data.provisional.isEmpty{
                            Button("先读已写好的部分"){
                                preview=Recitation.preview(row.data,topics:f.topics)
                                if preview==nil{failure="原讲义已经变更，暂时无法关联这份草稿。"}
                            }
                        }
                    }
                }
            }
            ForEach(saved){item in
                Group{if item.text==nil && item.offline==nil{
                    Button{selected=Set(item.topics).intersection(f.topics.map(\.id));name=item.title;models=item.models ?? true;editing=true}label:{
                        VStack(alignment:.leading){Text(item.title);Text("旧版选节记录 · 按新模板编写").font(.caption)}
                    }.disabled(draft != nil || job.running)
                }else{
                NavigationLink(value:item.id){
                    VStack(alignment:.leading,spacing:6){
                        Text(item.title).font(.headline)
                        Text("\(item.topics.count) 节 · 连续阅读 · A4 PDF").font(.subheadline).foregroundStyle(.secondary)
                    }.padding(.vertical,6)
                }
                }
                }.swipeActions{if !job.running {Button("删除",role:.destructive){removal=item.id}}}
            }
        }
        .confirmationDialog("删除这份讲义？讲义和笔记会保留。",isPresented:Binding(get:{removal != nil},set:{if !$0{removal=nil}}),titleVisibility:.visible){
            Button("删除背诵讲义",role:.destructive){guard !job.running else{return};_ = store(saved.filter{$0.id != removal})}
        }
    }
    private var subjects:[String]{
        var seen=Set<String>()
        return f.topics.compactMap{seen.insert($0.subject).inserted ? $0.subject:nil}
    }
    private func chapter(_ g:RecitationPicker.Chapter)->some View{
        let count=g.topics.filter{selected.contains($0.id)}.count
        let open=expanded.contains(g.id) || !query.isEmpty
        let symbol=count==0 ? "circle":count==g.topics.count ? "checkmark.circle.fill":"minus.circle.fill"
        return VStack(spacing:0){
            HStack(spacing:6){
                Button{withAnimation(reduceMotion ? nil:.smooth(duration:0.2)){RecitationPicker.toggle(g.topics,in:&selected)}}label:{
                    Image(systemName:symbol).font(.title2).foregroundStyle(count==0 ? Color.secondary:Color.luma)
                        .frame(width:44,height:50).contentShape(Rectangle())
                }.accessibilityLabel((count==g.topics.count ? "取消全选":"全选")+g.id.unit)
                Button{
                    withAnimation(reduceMotion ? nil:.smooth(duration:0.28)){
                        if !expanded.insert(g.id).inserted{expanded.remove(g.id)}
                    }
                }label:{
                    HStack{
                        VStack(alignment:.leading,spacing:5){
                            Text(g.id.subject+(g.id.volume.isEmpty ? "":" · "+g.id.volume)).font(.caption).foregroundStyle(.secondary)
                            Text(g.id.unit).font(.body.weight(.medium)).foregroundStyle(.primary)
                        }
                        Spacer(minLength:4)
                        Text(count==0 ? "\(g.topics.count) 节":"\(count)/\(g.topics.count)").font(.caption.monospacedDigit()).foregroundStyle(count==0 ? Color.secondary:Color.luma)
                        if query.isEmpty{Image(systemName:"chevron.right").rotationEffect(.degrees(open ? 90:0)).font(.caption).foregroundStyle(.secondary)}
                    }.padding(.vertical,10).contentShape(Rectangle())
                }.disabled(!query.isEmpty).accessibilityValue(open ? "已展开":"已收起")
            }
            if open{
                ForEach(g.topics){t in
                    Button{
                        if !selected.insert(t.id).inserted{selected.remove(t.id)}
                    }label:{
                        HStack(spacing:12){
                            Image(systemName:selected.contains(t.id) ? "checkmark.circle.fill":"circle").foregroundStyle(selected.contains(t.id) ? Color.luma:Color.secondary)
                            Text(t.title).font(.subheadline).foregroundStyle(.primary)
                            Spacer()
                        }.padding(.leading,34).frame(minHeight:46).contentShape(Rectangle())
                    }.accessibilityValue(selected.contains(t.id) ? "已选":"未选")
                }
            }
        }.buttonStyle(.plain).multilineTextAlignment(.leading)
    }
    @FocusState private var titleFocused:Bool
    var picker:some View {
        let rows=visible
        let all = !rows.isEmpty && rows.allSatisfy{selected.contains($0.id)}
        return List{
            Section{
                TextField("讲义标题（选填）",text:$name).focused($titleFocused).submitLabel(.done).onSubmit{titleFocused=false}.onChange(of:name){_,v in name=String(v.prefix(60))}
                Picker("学科",selection:$subject){
                    Text("全部学科").tag("")
                    ForEach(subjects,id:\.self){s in Text(s).tag(s)}
                }
                Button(all ? "取消选中当前结果":"全选当前结果"){
                    let ids=rows.map(\.id)
                    if all{selected.subtract(ids)}else{selected.formUnion(ids)}
                }.disabled(rows.isEmpty)
                if f.topics.contains(where: {selected.contains($0.id) && $0.hasExperiment}){
                    Toggle("保留互动模型",isOn:$models)
                }
                Toggle("联网查找相关概念",isOn:$search)
            }footer:{Text(LocalizedStringKey(search ? "按小节标题和关键词查询中文维基百科。可以补充讲义中没有的概念、适用条件和易混点，补充内容会列出参考资料。":"所选文字模型根据所选讲义编写。保存后可以离线阅读、遮词和导出 A4 讲义。"))}
            Section(LocalizedStringKey(query.isEmpty ? "点圆圈选整章，点章名选小节":"搜索结果 · 仅选择匹配的小节")){
                ForEach(RecitationPicker.groups(rows)){group in chapter(group)}
                if rows.isEmpty{Text("没有匹配的小节").foregroundStyle(.secondary)}
            }
        }.searchable(text:$query,prompt:"搜索学科、单元或小节")
        .scrollDismissesKeyboard(.interactively)
        .background(KeyboardDismissSurface())
        .safeAreaInset(edge:.bottom){
            VStack(spacing:8){
                    Button{confirmGeneration()}label:{
                        Text(f.cloud ? ui(job.running ? "加入队列":"生成背诵讲义")+" · "+String(selected.count):ui("设置文字模型 后生成")).frame(maxWidth:.infinity,minHeight:36)
                    }.buttonStyle(.borderedProminent).disabled(selected.isEmpty && f.cloud)
            }.padding().background(.thinMaterial)
        }
    }
}

struct RecitationStatus:View{
    @ObservedObject var job:RecitationJob
    let owner:String
    var body:some View{
        if job.running && owner==job.owner{
            HStack{ProgressView().controlSize(.small);Text("编写中 \(job.completed)/\(job.total)"+(job.waiting.isEmpty ? "":" · 排队 \(job.waiting.count)"))}
                .font(.subheadline).accessibilityElement(children:.combine)
        }else if owner==job.owner && job.hasUpdate{
            Label(job.result == nil ? "继续编写":"已写好",systemImage:job.result == nil ? "pause.circle":"checkmark.circle").font(.subheadline)
        }else{Text("阅读与打印").font(.subheadline)}
    }
}

// A passive tap observer keeps list controls, text selection and search usable.
private struct KeyboardDismissSurface:UIViewRepresentable {
    final class Surface:UIView,UIGestureRecognizerDelegate {
        private lazy var tap:UITapGestureRecognizer={
            let g=UITapGestureRecognizer(target:self,action:#selector(dismissKeyboard))
            g.cancelsTouchesInView=false
            g.delaysTouchesEnded=false
            g.delegate=self
            return g
        }()
        override func didMoveToWindow(){
            super.didMoveToWindow()
            tap.view?.removeGestureRecognizer(tap)
            window?.addGestureRecognizer(tap)
        }
        @objc private func dismissKeyboard(){window?.endEditing(false)}
        func gestureRecognizer(_ gestureRecognizer:UIGestureRecognizer,shouldRecognizeSimultaneouslyWith otherGestureRecognizer:UIGestureRecognizer)->Bool{true}
        func gestureRecognizer(_ gestureRecognizer:UIGestureRecognizer,shouldReceive touch:UITouch)->Bool {
            guard window != nil,bounds.contains(touch.location(in:self)) else{return false}
            var v=touch.view
            while let node=v {
                if node is UITextField || node is UITextView || node is UISearchBar {return false}
                v=node.superview
            }
            return true
        }
    }
    func makeUIView(context:Context)->Surface{let view=Surface();view.isUserInteractionEnabled=false;return view}
    func updateUIView(_ uiView:Surface,context:Context){}
}
