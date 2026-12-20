import SwiftUI
import UniformTypeIdentifiers
import WebKit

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

struct RelayView: View {
    @State private var document: RelayDocument?
    @State private var exporting = false
    @State private var failed = false
    var body: some View {
        Group {
            if let url = Bundle.main.url(forResource: "Relay", withExtension: "html") {
                RelayReader(url: url) { data in
                    document = RelayDocument(data)
                    exporting = true
                }
            } else {
                ContentUnavailableView("接力页面未打包", systemImage: "doc.badge.gearshape")
            }
        }
        .navigationTitle(ui("跨设备接力"))
        .navigationBarTitleDisplayMode(.inline)
        .fileExporter(isPresented: $exporting, document: document, contentType: .json,
                      defaultFilename: "Lumo-relay") { result in
            if case .failure = result { failed = true }
            document = nil
        }
        .alert("导出失败，请检查可用空间或更换目录。", isPresented: $failed) {
            Button("好") {}
        }
    }
}

private struct RelayReader: UIViewRepresentable {
    let url: URL
    let save: (Data) -> Void
    func makeCoordinator() -> Bridge { Bridge(url: url, save: save) }
    func makeUIView(context: Context) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.userContentController.add(context.coordinator, name: "relay")
        let reader = WKWebView(frame: .zero, configuration: config)
        reader.navigationDelegate = context.coordinator
        reader.loadFileURL(url, allowingReadAccessTo: url)
        return reader
    }
    func updateUIView(_ view: WKWebView, context: Context) {}
    static func dismantleUIView(_ view: WKWebView, coordinator: Bridge) {
        view.configuration.userContentController.removeScriptMessageHandler(forName: "relay")
    }
    final class Bridge: NSObject, WKScriptMessageHandler, WKNavigationDelegate {
        let url: URL
        let save: (Data) -> Void
        init(url: URL, save: @escaping (Data) -> Void) { self.url = url; self.save = save }
        func webView(_ view: WKWebView, decidePolicyFor navigation: WKNavigationAction,
                     decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
            decisionHandler(navigation.targetFrame?.isMainFrame == true &&
                            navigation.request.url == url ? .allow : .cancel)
        }
        func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
            guard message.frameInfo.isMainFrame, message.webView?.url == url,
                  let text = message.body as? String, text.utf8.count <= 10 * 1024 * 1024 else { return }
            save(Data(text.utf8))
        }
    }
}
