import SwiftUI
import UniformTypeIdentifiers

private struct RelayDocument: FileDocument {
    static var readableContentTypes: [UTType] { [.json] }
    let bytes: Data
    init(_ data: Data) { bytes = data }
    init(configuration: ReadConfiguration) throws {
        guard let data = configuration.file.regularFileContents else { throw CocoaError(.fileReadCorruptFile) }
        bytes = data
    }
    func fileWrapper(configuration: WriteConfiguration) throws -> FileWrapper {
        FileWrapper(regularFileWithContents: bytes)
    }
}

struct ChapterFile:Codable {
    struct Chapter:Codable {
        struct Unit:Codable{
            struct Section:Codable{
                let id,title:String
                let body:[String]
                let after:[String]?
                let table:[[String]]?
                let model:String?
            }
            let version:Int,subject,title,source:String,volume:String?,sections:[Section]
            // Only the reading layer crosses devices.
            var questions=[String]()
            enum CodingKeys:String,CodingKey{case version,subject,title,source,volume,sections}
        }
        let course:Unit,page:Int,stars:[Int]
        func decoded() throws ->[Topic]{
            let items=try LocalCourse.decode(JSONEncoder().encode(course))
            guard items.indices.contains(page),stars.allSatisfy({items.indices.contains($0)}) else{throw PackProblem.invalid}
            return items
        }
    }
    let format:String,version:Int,current:Int,books:[Chapter]
    static func read(_ url:URL)throws->ChapterFile{
        let granted=url.startAccessingSecurityScopedResource()
        defer{if granted{url.stopAccessingSecurityScopedResource()}}
        let file=try FileHandle(forReadingFrom:url);defer{try? file.close()}
        guard let bytes=try file.read(upToCount:10485761),bytes.count<=10485760,
              let result=try? JSONDecoder().decode(Self.self,from:bytes),result.format=="lumo-relay",result.version==1,result.books.count<=500,result.books.indices.contains(result.current) else{throw PackProblem.invalid}
        return result
    }
    static func bytes(_ items:[Topic],position:String?,stars:[Int])throws->Data{
        guard let t=items.first,!items.contains(where:{$0.pageOnly}) else{throw PackProblem.invalid}
        let parts=items.map{item in Chapter.Unit.Section(id:String(item.id.split(separator:"/").last ?? ""),title:item.title,body:item.body,after:item.after?.isEmpty==true ? nil:item.after,table:item.table,model:item.model=="motion" ? item.model:nil)}
        let unit=Chapter.Unit(version:1,subject:t.subject,title:t.unit,source:"Lumo · "+t.unit,volume:t.volume,sections:parts)
        let chapter=Chapter(course:unit,page:items.firstIndex{$0.id==position} ?? 0,stars:stars)
        _=try chapter.decoded()
        let data=try JSONEncoder().encode(Self(format:"lumo-relay",version:1,current:0,books:[chapter]))
        guard var packet=try JSONSerialization.jsonObject(with:data) as? [String:Any],var rows=packet["books"] as? [[String:Any]],var course=rows[0]["course"] as? [String:Any] else{throw PackProblem.invalid}
        packet["chapterOnly"]=true;course["questions"]=[String]();rows[0]["course"]=course;packet["books"]=rows
        let result=try JSONSerialization.data(withJSONObject:packet)
        guard result.count<=8388608 else{throw PackProblem.large}
        return result
    }
}

struct RelayView:View {
    @EnvironmentObject var f:Family
    @Environment(\.accessibilityReduceMotion) private var reduced
    @State private var document:RelayDocument?
    @State private var exporting=false
    @State private var receiving=false
    @State private var selected=""
    @State private var notice=""
    @State private var incoming:ChapterFile?
    @State private var index=0
    private func receive(_ chapter:ChapterFile.Chapter){
        do{
            let items=try chapter.decoded()
            let old=f.shelf.topics.filter{$0.sameChapter(as:items[0])}
            if !old.isEmpty && (old.count != items.count || !zip(old,items).allSatisfy({a,b in a.id==b.id && a.title==b.title && a.body==b.body && a.table==b.table && a.after==b.after})){
                notice="有不同内容的同名章节，已保留本机讲义。";return
            }
            if old.isEmpty{try f.replaceCourses(f.shelf.adding(items))}
            f.mutateShelf{next in
                next.recent=items[chapter.page].id
                for i in chapter.stars{next.stars[items[i].id]=true}
            }
            notice="已加入「讲义」，可从第 \(chapter.page+1) 节继续读。";incoming=nil
        }catch{notice="无法接收这章，请检查文件格式和可用空间。"}
    }
    var body:some View{
        let topics=f.topics
        let heads=topics.indices.compactMap{i in i==0 || !topics[i].sameChapter(as:topics[i-1]) ? topics[i]:nil}
        let chosen=heads.first{$0.id==selected} ?? heads.first
        Form{
            Section("发到另一台设备"){
                if let chosen{
                    Picker("章节",selection:Binding(get:{chosen.id},set:{selected=$0})){
                        ForEach(heads){t in Text([t.subject,t.volume,t.unit].compactMap{$0}.joined(separator:" · ")).tag(t.id)}
                    }.pickerStyle(.navigationLink)
                    let chapter=topics.filter{$0.sameChapter(as:chosen)}
                    if let position=chapter.firstIndex(where:{$0.id==(f.shelf.recent ?? f.progress.topic)}){
                        Label("第 \(position+1) 节 · "+chapter[position].title,systemImage:"book").font(.subheadline).foregroundStyle(.secondary)
                    }
                    Button{
                        let items=topics.filter{$0.sameChapter(as:chosen)}
                        let stars=items.indices.filter{i in
                            let t=items[i]
                            return f.shelf.stars[f.shelf.key(t,workspace:f.workspaceID)] ?? f.progress.favorites[t.id] ?? t.starred
                        }
                        do{
                            document=RelayDocument(try ChapterFile.bytes(items,position:f.shelf.recent ?? f.progress.topic,stars:stars))
                            notice="";exporting=true
                        }catch{notice="这一章含无正文的原页、格式不兼容或超过 8 MiB。"}
                    }label:{Label("导出文件",systemImage:"square.and.arrow.up")}
                }else{Text("添加讲义后就可以发送。").foregroundStyle(.secondary)}
            }
            Section{
                Button{incoming=nil;notice="";receiving=true}label:{Label("选择传课文件",systemImage:"folder")}
                if let incoming{
                    Picker("章节",selection:$index){
                        ForEach(incoming.books.indices,id:\.self){i in Text(incoming.books[i].course.title).tag(i)}
                    }
                    if incoming.books.indices.contains(index){
                        let row=incoming.books[index]
                        if row.course.sections.indices.contains(row.page){
                            Text(row.course.sections[row.page].title).font(.subheadline).foregroundStyle(.secondary)
                        }
                        Button("加入本机讲义"){receive(row)}
                    }
                }
                if !notice.isEmpty{Text(notice).font(.callout).foregroundStyle(.secondary)}
            }header:{Text("接收文件")}footer:{
                Text("每次传一章，包含正文、表格、阅读位置和收藏。文件未加密，请只发给自己的设备。Mac 和 iPhone 日常同步请使用 iCloud。")
            }
        }.animation(reduced ? nil:.smooth(duration:0.26),value:incoming != nil)
        .animation(reduced ? nil:.smooth(duration:0.22),value:notice)
        .navigationTitle("传送讲义").navigationBarTitleDisplayMode(.inline)
        .onAppear{
            if selected.isEmpty,let t=topics.first(where:{$0.id==(f.shelf.recent ?? f.progress.topic)}){selected=heads.first{$0.sameChapter(as:t)}?.id ?? ""}
        }.fileExporter(isPresented:$exporting,document:document,contentType:.json,defaultFilename:"Lumo"){r in
            if case .failure=r{notice="未能导出，请检查可用空间。"}else{notice="已导出，请在另一台设备上接收文件。"};document=nil
        }.fileImporter(isPresented:$receiving,allowedContentTypes:[.json]){r in
            do{let file=try ChapterFile.read(r.get());index=file.current;incoming=file;notice=""}
            catch let e as CocoaError where e.code == .userCancelled{}
            catch{incoming=nil;notice="请选择从 Lumo 导出的传课文件。"}
        }
    }
}
