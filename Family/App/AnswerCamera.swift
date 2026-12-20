import SwiftUI
import PhotosUI
import PDFKit
import AVFoundation

extension Drive {
    func personalAnswer(_ link:Connection,ticket:AnswerRelay.Ticket?=nil,image:Data?=nil)throws->AnswerRelay.Ticket{
        guard link.role == .student else{throw SyncIssue.invalid}
        var stale=false
        let dir=try URL(resolvingBookmarkData:link.bookmark,options:.withoutUI,relativeTo:nil,bookmarkDataIsStale:&stale)
        let scoped=dir.startAccessingSecurityScopedResource()
        defer{if scoped{dir.stopAccessingSecurityScopedResource()}}
        let active=try AnswerRelay.current(dir,token:link.token)
        if let ticket,let image {
            guard ticket==active else{throw RecognitionRequest.Failure("Mac 已换题，请重新拍照。")}
            try AnswerRelay.send(image,to:dir,ticket:ticket)
        }
        return active
    }
}

struct TakePhoto:UIViewControllerRepresentable {
    var finished:(UIImage?)->Void
    func makeCoordinator()->Handler{Handler(finished)}
    func makeUIViewController(context:Context)->UIImagePickerController{
        let vc=UIImagePickerController()
        vc.sourceType = .camera
        vc.delegate=context.coordinator
        return vc
    }
    func updateUIViewController(_ vc:UIImagePickerController,context:Context){}
    final class Handler:NSObject,UINavigationControllerDelegate,UIImagePickerControllerDelegate{
        let done:(UIImage?)->Void
        init(_ done:@escaping(UIImage?)->Void){self.done=done}
        func imagePickerControllerDidCancel(_ picker:UIImagePickerController){done(nil)}
        func imagePickerController(_ picker:UIImagePickerController,didFinishPickingMediaWithInfo info:[UIImagePickerController.InfoKey:Any]){done(info[.originalImage] as? UIImage)}
    }
}

enum AnswerPhoto {
    // Re-render to remove EXIF metadata and normalize orientation.
    static func jpeg(_ image:UIImage,maxSide:CGFloat=2200)->Data?{
        guard image.size.width>0,image.size.height>0 else{return nil}
        let factor=min(1,maxSide/max(image.size.width,image.size.height))
        let size=CGSize(width:image.size.width*factor,height:image.size.height*factor)
        let format=UIGraphicsImageRendererFormat();format.scale=1;format.opaque=true
        let rect=CGRect(origin:.zero,size:size)
        return UIGraphicsImageRenderer(size:size,format:format).jpegData(withCompressionQuality:0.84){c in
            UIColor.white.setFill();c.fill(rect);image.draw(in:rect)
        }
    }
}
struct PhotoActions:View{
    var picked:(UIImage)->Void
    @State private var showing=false
    @State private var item:PhotosPickerItem?
    @State private var error=false
    var body:some View{
        HStack(spacing:20){
            if UIImagePickerController.isSourceTypeAvailable(.camera){
                Button{showing=true}label:{Label("拍照",systemImage:"camera")}
            }
            PhotosPicker(selection:$item,matching:.images){Label("从相册选取",systemImage:"photo")}
        }.buttonStyle(.borderless).frame(minHeight:44)
        .fullScreenCover(isPresented:$showing){TakePhoto{img in showing=false;if let img{picked(img)}}.ignoresSafeArea()}
        .task(id:item){
            guard let item else{return}
            guard let data=try? await item.loadTransferable(type:Data.self),let img=UIImage(data:data) else{if !Task.isCancelled{error=true};return}
            if !Task.isCancelled{picked(img);self.item=nil}
        }
        .alert("无法读取图片",isPresented:$error){Button("好"){}}
    }
}

struct AnswerCamera:View{
    let link:Connection
    var standalone=false
    @State private var syncHint=""
    @State private var ticket:AnswerRelay.Ticket?
    @State private var image:Data?
    @State private var error=""
    @State private var busy=false
    @State private var sent=false
    @Environment(\.scenePhase) private var phase
    var body:some View{
        VStack(alignment:.leading,spacing:0){
            if sent{
                Label("已放入自用 iCloud，回 Mac 确认识别",systemImage:"checkmark.icloud").font(.subheadline)
            }else if let ticket{
                Tile{
                    Label("拍答案给 Mac",systemImage:"macbook.and.iphone").font(.headline)
                    Text(ticket.label+"  ·  "+ticket.code).font(.title3.weight(.medium)).monospacedDigit()
                    if let image,let preview=UIImage(data:image){
                        Image(uiImage:preview).resizable().scaledToFit().frame(maxHeight:220)
                        Button("发送到 Mac"){
                            guard !busy else{return}
                            busy=true
                            Task{
                                defer{busy=false}
                                do{
                                    _=try await Drive.shared.personalAnswer(link,ticket:ticket,image:image)
                                    self.image=nil;sent=true
                                }catch{self.error="未发送，请确认 Mac 仍在等待相同编号。"}
                            }
                        }.buttonStyle(.borderedProminent).disabled(busy)
                    }
                    PhotoActions{image=AnswerPhoto.jpeg($0);error=image == nil ? "无法读取图片":""}.disabled(busy)
                    Text("核对编号后发送。照片经自用 iCloud 传递，Mac 收到后会尝试移除临时文件。").font(.footnote).foregroundStyle(.secondary)
                    if !error.isEmpty{Text(ui(error)).foregroundStyle(.red).font(.footnote)}
                }
            }else if standalone{
                ContentUnavailableView{
                    Label("等待 Mac 发来题目",systemImage:"macbook.and.iphone")
                }description:{
                    Text("在 Mac 的单元练习中找到书面题，点「用 iPhone 拍答案」。两边编号一致就能拍照，五分钟内有效。")
                    if !syncHint.isEmpty{Text(ui(syncHint)).foregroundStyle(.orange)}
                }
            }
        }
        .padding(.bottom,ticket == nil && !standalone ? -21:0)
        .task(id:phase){
            guard phase == .active else{return}
            while !Task.isCancelled{
                do{
                    let active=try await Drive.shared.personalAnswer(link)
                    guard !Task.isCancelled else{return}
                    syncHint=""
                    if !busy,active != ticket{
                        ticket=active;image=nil;sent=false;error=""
                    }
                }catch{
                    guard !Task.isCancelled else{return}
                    let missing=(error as? CocoaError)?.code == .fileReadNoSuchFile || (error as? CocoaError)?.code == .fileNoSuchFile
                    syncHint=missing ? "":((error as? RecognitionRequest.Failure)?.message ?? "请检查自用文件夹是否仍可访问。")
                    if !busy,let old=ticket,old.expires <= Date() || missing || error is RecognitionRequest.Failure{
                        ticket=nil;image=nil;sent=false
                    }
                }
                do{try await Task.sleep(for:.seconds(4))}catch{return}
            }
        }
    }
}
