# 传送讲义与阅读进度

Mac 从「文件」进入，iPhone 从「设置」进入。两端直接使用当前课程。日常在自己的 Mac 和 iPhone 之间读书，建议用下方的 iCloud 同步。

1. 发送时选一章，点「导出文件」，通过隔空投送、云盘或其他方式把 JSON 文件传到自己的另一台设备。
2. 在接收端打开同一入口，选择文件，查看章节和阅读位置，确认后接收。文件有多章时，先选要接收的一章。
3. 单章文件包含正文、表格、阅读位置和收藏。练习、批注和外部模型留在原设备。文件未加密，请勿公开。

## 与 Windows 或 Android 互传

0.2.0 预览版从 Windows 侧栏「传课」或安卓「讲义 → 传送讲义」进入。接收时点「选择传课文件」。发送时选一章，点「导出文件」。旧版 0.1.0 使用「接力」入口。

## Windows 和 Android 之间迁移整库

1. 打开 Lumo，点「讲义 → 导入」。可多选 UTF-8 的 TXT、纯文字 Markdown、单元 JSON 或 JSONL。示例包选 courses 文件夹内的 JSON。每次最多 100 个文件，库容量 500 个单元、10 MiB。文档原件和外部模型请在 Mac 完整版使用。
2. 在传送讲义页点「整库备份与恢复 → 导出整库」。只发给自己的设备。文件是明文，含课程、阅读位置、笔记、收藏、作答和造型。
3. 手机点「选择传课文件」，选刚才那一份 JSON，核对课程名和数量。确认后会替换手机的接力库。普通课程文件则追加到目录。换回电脑时反向操作。
4. 不小心选错，点「整库备份与恢复 → 找回上次移除或替换前的课程库」。只保留最近一份。两边同时修改不会合并，先导出各自要留的内容。清除浏览器数据、换浏览器或卸载应用前也请导出。

<a id="safari"></a>

## 只有 Windows 和 iPhone

iPhone 原生版的这套构建流程需要 Mac 和 Xcode。没有 Mac 时，可在 Windows 运行 `py -3 Portable/build.py`，将生成的 `.build/portable/index.html` 单独放在自己控制的 HTTPS 静态站点，用 iPhone Safari 打开。不要把整个构建目录、课程、密钥或接力文件放上网。用同一个地址和普通浏览窗口，定期导出。这里用的是网页阅读器，无法使用 iOS 小组件和原生 iCloud 连接。此路径尚未在 iPhone Safari 真机验收。

## 如果你用的是 Apple 原生同步

在 Mac 选「文件 → iCloud 同步 → 我的学习」。点「开启同步」，已开启可点「在访达显示」或「立即更新」。等待 iCloud 云盘下的「Luma 自用 · 编号」出现 Study.json。在 iPhone 的「文件」确认能看到它，再回到 Lumo 的 iCloud 同步页选择整个带编号文件夹。Luma-Backups 开头的是备份。Luma 家长目录只读，含 Family.json。不要公开这些文件。

## English

Use File on Mac or Settings on iPhone to send a chapter or receive one from a file. A single chapter includes text, tables, reading position and bookmarks. Notes, exercises and external models stay on the original device. On Windows or Android, use 传课 or 讲义 → 传送讲义 in 0.2.0 to send or receive a chapter or back up the library. A full library transfer between those two platforms replaces the destination library after confirmation. Keep the unencrypted file private. For ongoing sync between Apple devices, use iCloud.
