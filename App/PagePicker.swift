import AppKit
import UniformTypeIdentifiers

@MainActor
enum PagePicker {
    // File URL and raw PDF never leave the native process. WebKit only receives
    // the selected pages, after the user has reviewed their original numbering.
    static func choose(in window:NSWindow) async throws -> [String:String]? {
        let panel=NSOpenPanel()
        panel.allowedContentTypes=[.pdf]
        panel.message="从 PDF 选取原页，保留图表、公式和可提取的文字。下一步选择页码。"
        panel.prompt="选择页码"
        guard await panel.beginSheetModal(for:window) == .OK,let url=panel.url else{return nil}
        let pdf=try await Task.detached(priority:.userInitiated) {try DocumentImport.openPDF(url)}.value
        let maxCount=DocumentImport.maxPDFPages
        var first="1",last=String(min(maxCount,pdf.pageCount)),issue=""
        while !Task.isCancelled && window.isVisible {
            let alert=NSAlert()
            alert.messageText="选择 PDF 原页"
            alert.informativeText="\(pdf.name) · 共 \(pdf.pageCount) 页\n按文件页序填写，含起止页。每批最多 \(maxCount) 页、7 MB。扫描页只保留图像，课文可以稍后补写。"
            let a=NSTextField(string:first),b=NSTextField(string:last)
            let label=NSTextField(labelWithString:"至")
            let range=NSStackView(views:[a,label,b])
            range.orientation = .horizontal
            range.spacing=12
            a.setAccessibilityLabel("起始页"); b.setAccessibilityLabel("结束页")
            a.widthAnchor.constraint(equalToConstant:90).isActive=true
            b.widthAnchor.constraint(equalToConstant:90).isActive=true
            let error=NSTextField(wrappingLabelWithString:issue)
            error.textColor = .systemRed
            error.widthAnchor.constraint(equalToConstant:300).isActive=true
            let stack=NSStackView(views:issue.isEmpty ? [range] : [range,error])
            stack.orientation = .vertical;stack.alignment = .leading
            stack.setFrameSize(stack.fittingSize)
            alert.accessoryView=stack
            alert.addButton(withTitle:"预览课程");alert.addButton(withTitle:"取消")
            alert.window.initialFirstResponder=a
            guard await alert.beginSheetModal(for:window) == .alertFirstButtonReturn else{return nil}
            first=a.stringValue.trimmingCharacters(in:.whitespacesAndNewlines)
            last=b.stringValue.trimmingCharacters(in:.whitespacesAndNewlines)
            guard let start=Int(first),let end=Int(last),start>0,end>=start,end<=pdf.pageCount else{
                issue="请填写 1 至 \(pdf.pageCount) 的整数，结束页不能小于起始页。";continue
            }
            guard end-start<maxCount else{issue="所选页数过多。可以先导入第 \(start) 至 \(start+maxCount-1) 页。";continue}
            do {
                return try await Task.detached(priority:.userInitiated){
                    try DocumentImport.pdfUnit(pdf,first:start,last:end,recognize:true)
                }.value
            } catch {
                guard start != end else{throw error}
                issue=error.localizedDescription
            }
        }
        return nil
    }
}
