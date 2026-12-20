# 安卓上的 Lumo

接力预览版 0.1.0 适用于 Android 9 及以上，需要较新的系统 WebView。代码在 [Portable/Android](../Portable/Android)。APK 没有声明网络权限。

[下载接力预览版 0.1.0](https://github.com/b8n7hrptt5-wq/Lumo/releases/download/v1.0.20/Lumo-Android-0.1.0.apk)。下载后打开 APK。发布签名与自己构建的测试版不同，换签名前请先导出接力库。

## 自行构建

1. 在 macOS 或 Linux 安装 JDK 17、Python 3、zip 和 Android SDK。用 SDK Manager 安装 Android SDK Platform 35 和 Build Tools 35.0.0。Windows 用户可用 WSL 内的 Linux 版工具。
2. 完整解压 [main 源码](https://github.com/b8n7hrptt5-wq/Lumo/archive/refs/heads/main.zip)，在仓库根目录运行下面的命令。将 ANDROID_HOME 改为实际 SDK 路径。
3. 将生成的 `.build/portable/Lumo-Android.apk` 传到手机，在文件管理器中打开，按系统提示安装自己构建的应用。

```sh
export ANDROID_HOME="$HOME/Library/Android/sdk"
bash Portable/Android/build.sh
```

脚本会创建仅供本机测试的 `.build/portable/local-test.jks`。请保留同一份签名用于后续更新，不要提交或分享。换签名之前先导出接力库。当前包名为 `study.lumo.relay`。

## English

Use macOS, Linux or Linux tools in WSL. Install JDK 17, Python 3, zip, Android SDK Platform 35 and Build Tools 35.0.0. Set ANDROID_HOME to your SDK and run the script above. Transfer the generated APK to a phone with a current Android System WebView. Keep the local test keystore private and reuse it for updates. Export your [Relay](Relay.md) records before uninstalling.
