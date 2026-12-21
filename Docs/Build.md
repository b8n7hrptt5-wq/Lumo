# 从源码运行 Lumo

[Windows](Windows.md) · [Android](Android.md) · [混合搭配与文件接力](Relay.md)

<a id="packages"></a>

## 下载安装包 · Downloads

[Mac 和 iPhone 2.0.6 · Release notes](https://github.com/b8n7hrptt5-wq/Lumo/releases/tag/v2.0.6)　·　[Windows 和 Android 0.2.0 · Previews](https://github.com/b8n7hrptt5-wq/Lumo/releases/tag/v2.0.0)　·　[预览版 SHA-256](https://github.com/b8n7hrptt5-wq/Lumo/releases/download/v2.0.0/SHA256SUMS)

[macOS 14+ · DMG](https://github.com/b8n7hrptt5-wq/Lumo/releases/download/v2.0.6/Lumo-Mac-2.0.6.dmg)　·　[iPhone · iOS 17+ · 未签名 IPA](https://github.com/b8n7hrptt5-wq/Lumo/releases/download/v2.0.6/Lumo-Pocket-2.0.6-unsigned.ipa)　·　[SHA-256](https://github.com/b8n7hrptt5-wq/Lumo/releases/download/v2.0.6/SHA256SUMS)

**Mac**　打开 DMG，把 Lumo 拖进「应用程序」。此版本采用本地签名，未经 Apple 公证。首次打开如果提示无法验证开发者，请先确认下载来源和文件完整性。确认可信后，可在「系统设置 → 隐私与安全性」中选择「仍要打开」（如有）。如果提示含恶意软件、会损坏电脑或文件已损坏，请停止安装。[Apple 官方说明](https://support.apple.com/zh-cn/102445)

**iPhone**　把 IPA 存到「文件」，需要自行签名，不能直接点开安装。可在电脑上配置 [AltServer 和 AltStore Classic](https://faq.altstore.io/altstore-classic/altserver)，在手机 AltStore 的 My Apps 里导入 IPA。个人签名有时效，需要续签。第三方重签可能影响小组件和共享钥匙串，建议用 Xcode 同时签名主程序和小组件。更换签名团队前请先备份学习资料。

[macOS 14+ · DMG](https://github.com/b8n7hrptt5-wq/Lumo/releases/download/v2.0.6/Lumo-Mac-2.0.6.dmg)　·　[iPhone · iOS 17+ · unsigned IPA](https://github.com/b8n7hrptt5-wq/Lumo/releases/download/v2.0.6/Lumo-Pocket-2.0.6-unsigned.ipa)　·　[SHA-256](https://github.com/b8n7hrptt5-wq/Lumo/releases/download/v2.0.6/SHA256SUMS)

**Mac**　Open the DMG and drag Lumo into Applications. This build has a local signature and no Apple notarization. If macOS cannot verify the developer, check the source and file first. If you trust this copy, try opening it once, then use System Settings → Privacy & Security → Open Anyway, if available. Stop if macOS reports malware or damage. [Apple guidance](https://support.apple.com/en-us/102445)

**iPhone**　Save the IPA to Files. It needs your own signature before installation. You can use [AltStore Classic with AltServer](https://faq.altstore.io/altstore-classic/altserver) on a computer and import the IPA in My Apps. Personal signatures expire and need refreshing. Re-signing may disable the widget or shared keychain. We recommend signing both targets in Xcode. Back up your library before changing the signing team.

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
