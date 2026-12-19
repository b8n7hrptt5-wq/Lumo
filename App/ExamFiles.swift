import Foundation
import CryptoKit
import Darwin

private enum ExamFileError:String,LocalizedError {
    case file = "请选择不超过 48 MB 的本地试卷 JSON 文件。"
    case format = "试卷应是 UTF-8 编码的完整 Lumo 试卷，含版本、科目、标题、出处、时长和题目。"
    case folder = "无法访问试卷目录。请检查目录是否被替换或设为符号链接。"
    case mismatch = "试卷内容发生变化。已保留原文件，请重新导入。"
    var errorDescription:String? { rawValue }
}

struct ExamFiles {
    let root:URL
    let resources:URL?
    private static let limit=48*1024*1024
    init(root:URL,resources:URL?=Bundle.main.resourceURL){
        self.root=root.appendingPathComponent("Exams",isDirectory:true)
        self.resources=resources?.appendingPathComponent("Exams",isDirectory:true)
    }
    static func hash(_ data:Data)->String {
        SHA256.hash(data:data).map{String(format:"%02x",$0)}.joined()
    }
    // Validate the file envelope here; Web/exam.js validates per-question and PNG details.
    private static func check(_ data:Data)throws {
        guard !data.isEmpty, data.count<=limit else {throw ExamFileError.file}
        guard !data.contains(0),
              let p=(try? JSONSerialization.jsonObject(with:data)) as? [String:Any],
              let version=p["version"] as? NSNumber,CFGetTypeID(version) != CFBooleanGetTypeID(),version==1,
              let duration=p["minutes"] as? NSNumber,CFGetTypeID(duration) != CFBooleanGetTypeID(),
              let minutes=p["minutes"] as? Int,(1...480).contains(minutes),
              ["title","subject","source"].allSatisfy({(p[$0] as? String)?.trimmingCharacters(in:.whitespacesAndNewlines).isEmpty==false}),
              let questions=p["questions"] as? [[String:Any]],(1...500).contains(questions.count)
        else {throw ExamFileError.format}
    }
    private func checkFolder(_ url:URL)throws {
        let attrs=try url.resourceValues(forKeys:[.isDirectoryKey,.isSymbolicLinkKey])
        guard attrs.isDirectory==true,attrs.isSymbolicLink != true else {throw ExamFileError.folder}
    }
    func read(_ url:URL)throws->[String:String] {
        guard url.isFileURL,url.pathExtension.lowercased()=="json" else{throw ExamFileError.file}
        // Bind size and type checks to the same descriptor that supplies the bytes.
        let fd=open(url.path,O_RDONLY|O_NOFOLLOW|O_NONBLOCK|O_CLOEXEC)
        guard fd>=0 else {throw ExamFileError.file}
        let file=FileHandle(fileDescriptor:fd,closeOnDealloc:true)
        defer {try? file.close()}
        var attrs=stat()
        guard fstat(fd,&attrs)==0,attrs.st_mode&S_IFMT==S_IFREG,attrs.st_size>0,attrs.st_size<=Self.limit,
              let data=try file.read(upToCount:Int(attrs.st_size)+1),data.count==attrs.st_size,
              let raw=exactUTF8(data) else {throw ExamFileError.file}
        try Self.check(data)
        return ["id":Self.hash(data),"name":url.lastPathComponent,"raw":raw]
    }
    func readBatch(_ urls:[URL])throws->[[String:String]] {
        guard (1...20).contains(urls.count) else{throw BatchIssue("一次可选 1 至 20 份试卷。")}
        var result=[[String:String]](),total=0
        for url in urls.sorted(by:{$0.lastPathComponent.localizedStandardCompare($1.lastPathComponent) == .orderedAscending}){
            do{
                let item=try read(url)
                total += item["raw"]?.utf8.count ?? 0
                guard total<=64*1024*1024 else{throw BatchIssue("本批试卷超过 64 MiB，请分批选择。")}
                result.append(item)
            }catch{throw BatchIssue(url.lastPathComponent+" · "+error.localizedDescription)}
        }
        return result
    }
    private struct BatchIssue:LocalizedError {
        let errorDescription:String?
        init(_ text:String){errorDescription=text}
    }
    func commit(_ item:[String:String],id:String)throws{
        guard id==item["id"],let raw=item["raw"] else {throw ExamFileError.mismatch}
        let data=Data(raw.utf8)
        guard Self.hash(data)==id else {throw ExamFileError.mismatch}
        try Self.check(data)
        try FileManager.default.createDirectory(at:root,withIntermediateDirectories:true)
        try checkFolder(root)
        let url=root.appendingPathComponent(id+".json")
        // Publish a complete copy without replacing an existing file, even on a racing import.
        let pending=root.appendingPathComponent(".import-"+UUID().uuidString)
        try data.write(to:pending,options:.withoutOverwriting)
        defer {try? FileManager.default.removeItem(at:pending)}
        if link(pending.path,url.path) != 0 && errno != EEXIST {throw ExamFileError.folder}
        guard try read(url)["id"]==id else {throw ExamFileError.mismatch}
    }
    func all() throws->[[String:String]]{
        var out=[[String:String]](),seen=Set<String>()
        for folder in [resources,root].compactMap({$0}) where FileManager.default.fileExists(atPath:folder.path) {
            let urls:[URL]
            do {
                try checkFolder(folder)
                urls=try FileManager.default.contentsOfDirectory(at:folder,includingPropertiesForKeys:nil,options:.skipsHiddenFiles)
            }catch{
                out.append(["id":"invalid","name":"试卷目录","raw":""])
                continue
            }
            for file in urls.sorted(by:{$0.lastPathComponent<$1.lastPathComponent}) where file.pathExtension.lowercased()=="json" {
                do {
                    let item=try autoreleasepool {try read(file)}
                    guard let id=item["id"],folder != root || id==file.deletingPathExtension().lastPathComponent else {throw ExamFileError.mismatch}
                    if seen.insert(id).inserted {out.append(item)}
                }catch{
                    out.append(["id":"invalid","name":file.lastPathComponent,"raw":""])
                }
            }
        }
        return out
    }
}

// The import ID covers every byte, including a UTF-8 BOM. Foundation's
// String(data:encoding:) can strip that prefix and break commit verification.
private func exactUTF8(_ data: Data) -> String? {
    if #available(macOS 15, *) { return String(validating:data,as:UTF8.self) }
    let text = String(decoding:data,as:UTF8.self)
    return text.utf8.elementsEqual(data) ? text : nil
}
