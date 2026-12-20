# 从源码运行 Lumo

[Windows](Windows.md) · [Android](Android.md) · [混合搭配与文件接力](Relay.md)

## Apple 平台

在 Mac 上安装 Xcode 和命令行工具，启动一次 Xcode 并完成组件安装。用带当前 macOS、iOS SDK 的完整 Xcode 打开工程。本文命令都从项目根目录执行。建议将源码解压到未开启云同步的本地目录。若严格签名检查提示 Finder information，同步服务可能给 .app 添加了元数据。请将源码移至本地目录后重新构建。

## Mac

在终端运行 `bash build.sh release`，脚本直接调用 swiftc，无需打开 Mac 工程。脚本生成 `.build/Lumo.app`，默认本地签名。用 `open .build/Lumo.app` 打开。正式构建使用与安装版相同的应用标识和数据位置，请先退出其他版本。要做隔离检查，运行下面的命令。镜像审计还需要 Node.js。

```sh
bash build.sh release-test
.build/Validation.app/Contents/MacOS/Luma
python3 Tests/audit-release.py .build/Lumo.app
```

目录 App 放 Mac 宿主，Web 放阅读器和交互，Skills 为内置指令。兼容旧版的内部文件名、目录和标识仍有 Luma 字样。演示课程单独放在 Examples，应用启动时不自动载入。

<a id="iphone"></a>

## iPhone 和小组件

1. 保留整个仓库的相对路径，打开 `Family/LumaFamily.xcodeproj`。手机也会编译 `App/MiniMaxSpeech.swift`。选择 LumaFamily 和已安装的 iPhone 模拟器，按 ⌘R。想看内置的调试示例，可在空白模拟器中给 Debug 的 Run 增加启动参数 `-preview`。
2. 真机运行时在 Xcode 的 Accounts 中登录自己的 Apple 账户。主程序和 LumaToday 小组件均选择同一 Team 和自动签名。首次安装选用自己的唯一 Bundle ID，保持小组件是主程序 ID 加 `.today`。可在 project.pbxproj、Pocket.entitlements、Today.entitlements、Pocket.plist、Today.plist 中将 `study.luma.family` 同步替换成同一新前缀，保证两端的 widgetdata 钥匙串组一致。
3. 连接并解锁手机，按系统要求信任电脑、启用开发者模式。选中设备，按 ⌘R。遇到签名错误时，分别检查两个 target 的 Team、标识和钥匙串组权限。已安装过的用户要沿用原来的 Team 和标识才能原位更新。
4. 免费个人团队签名有时效，需要定期通过 Xcode 重新构建和安装。见 [Apple 开发者账户说明](https://developer.apple.com/help/account/basics/about-your-developer-account)。公开版不会安装后台续签任务。

要生成未签名包，运行 `bash Tools/unsigned-iphone.sh`，输出在 `.build/Lumo-Pocket-unsigned.ipa`。包内不附作者的证书、描述文件或设备信息。需要自行签名才能安装，签名工具若移除扩展或共享权限，小组件可能不可用。推荐从源码用 Xcode 安装。

<a id="verify"></a>

## 核对源码与构建结果

从仓库根目录运行上面的命令。release-test 使用独立标识，启动 Validation 后会运行隔离检查。审计针对 release 生成的 Lumo.app，核对两种处理器架构、签名、文件清单、制课指令、接力资源和部分隐私标志。默认本地签名没有 Apple 公证。同一作者给出的校验值只能对照文件，无法独立证明发布者身份。

Build from the repository root. Mac uses `bash build.sh release`, then `open .build/Lumo.app`. The default local signature has no Apple notarization. The checks above exercise an isolated app and audit the release bundle. For iPhone, open `Family/LumaFamily.xcodeproj`, select LumaFamily, choose the same signing team for the app and widget, set distinct matching bundle IDs and shared keychain groups, then Run on your device.
