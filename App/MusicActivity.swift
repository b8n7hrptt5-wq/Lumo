import AppKit
import CoreAudio

// No tap, samples, microphone, song metadata or playback controls. The web view
// gets a Boolean only, and polls while the companion is visible and music reactions are enabled.
enum MusicActivity {
    static func musicPlayer(_ id:String) -> Bool {
        let bundle = id.lowercased()
        let ids = ["com.apple.music","com.spotify.client","com.netease.163music",
                   "com.tencent.qqmusicmac","com.tencent.qqmusic","com.tidal.desktop",
                   "com.kugou.mac","com.apple.itunes","com.roon.roon"]
        return ids.contains { bundle == $0 || bundle.hasPrefix($0 + ".helper") }
    }
    static func playing() -> Bool {
        guard #available(macOS 14.2, *) else { return false }
        var address = AudioObjectPropertyAddress(mSelector:kAudioHardwarePropertyProcessObjectList,
             mScope:kAudioObjectPropertyScopeGlobal,mElement:kAudioObjectPropertyElementMain)
        let system = AudioObjectID(kAudioObjectSystemObject)
        var length:UInt32 = 0
        guard AudioObjectGetPropertyDataSize(system,&address,0,nil,&length)==noErr, length>=MemoryLayout<AudioObjectID>.stride, Int(length)%MemoryLayout<AudioObjectID>.stride==0 else{return false}
        let stride = MemoryLayout<AudioObjectID>.stride
        var ids = [AudioObjectID](repeating:0,count:Int(length)/stride)
        guard ids.withUnsafeMutableBytes({ AudioObjectGetPropertyData(system,&address,0,nil,&length,$0.baseAddress!) }) == noErr else{return false}
        func value(_ id:AudioObjectID,_ selector:AudioObjectPropertySelector)->UInt32 {
            var key = AudioObjectPropertyAddress(mSelector:selector,mScope:kAudioObjectPropertyScopeGlobal,mElement:kAudioObjectPropertyElementMain)
            var result:UInt32=0,size=UInt32(MemoryLayout<UInt32>.size)
            return AudioObjectGetPropertyData(id,&key,0,nil,&size,&result)==noErr ? result : 0
        }
        for id in ids.prefix(Int(length)/stride) where value(id,kAudioProcessPropertyIsRunningOutput) != 0 {
            let pid = pid_t(bitPattern:value(id,kAudioProcessPropertyPID))
            if pid>0, let bundle=NSRunningApplication(processIdentifier:pid)?.bundleIdentifier, musicPlayer(bundle){return true}
        }
        return false
    }
}
