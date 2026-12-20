import Foundation
import AppKit
@main struct CheckAnki {
    static func main()throws{
        let folder=URL(fileURLWithPath:CommandLine.arguments[1])
        let image=NSBitmapImageRep(bitmapDataPlanes:nil,pixelsWide:40,pixelsHigh:20,bitsPerSample:8,samplesPerPixel:3,hasAlpha:false,isPlanar:false,colorSpaceName:.deviceRGB,bytesPerRow:0,bitsPerPixel:0)!
        image.bitmapData?.initialize(repeating:255,count:image.bytesPerRow*image.pixelsHigh)
        let jpeg=image.representation(using:.jpeg,properties:[:])!
        let cards=[
            RecallCard(topic:"s",front:"A < B & <script>",back:"保留符号",quote:"中文"),
            RecallCard(topic:"s",front:"时间单位是〔…〕",back:"秒",quote:"时间的单位是秒。",mode:.cloze),
            RecallCard(topic:"s",front:"默写",back:"m/s",quote:"一米每秒",mode:.typing),
            RecallCard(topic:"s",front:"描述位置变化的量",back:"位移",quote:"位置的变化",mode:.reverse),
            RecallCard(topic:"s",front:"排列步骤",back:"采样 → 量化 → 编码",quote:"",mode:.order,parts:["采样","量化","编码"]),
            RecallCard(topic:"s",front:"遮住什么",back:"图片答案",quote:"",mode:.image,mask:.init(x:0.1,y:0.2,w:0.4,h:0.3))]
        for suffix in ["","2"]{
            try AnkiPackage.make(cards,photo:{_ in jpeg}).write(to:folder.appendingPathComponent("test"+suffix+".apkg"))
        }
        do{_=try AnkiPackage.make(cards,photo:{_ in nil});fatalError("missing image")}catch AnkiPackage.Issue.missingPhoto{}
        print("PASS package, six layouts, no silently omitted images")
    }
}
