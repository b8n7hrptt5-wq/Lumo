# 换台设备接着读

比如晚上在 Windows 上练了「路程与位移」，第二天想在手机上重做错题。两边都要用接力库，Mac 与 iPhone 原有的 iCloud 课程库另行保存。

| 设备 | 从哪打开 |
| --- | --- |
| [Windows](Windows.md) | 打开 Lumo.exe |
| [Android](Android.md) | 打开 Lumo |
| [Mac](Build.md#mac) | 文件 → 跨设备接力，在默认浏览器打开本地页面。请固定使用同一个浏览器和用户配置 |
| [iPhone](Build.md#iphone) | 设置 → 跨设备接力 |

1. 在电脑打开接力库，点「课程 → 导入」。可多选 UTF-8 的 TXT、纯文字 Markdown、单元 JSON 或 JSONL。示例包选 courses 文件夹内的 JSON。每次最多 100 个文件，库容量 500 个单元、10 MiB。文档原件和外部模型请在 Mac 完整版使用。
2. 学完点右上角「接力 → 导出接力文件」。只发给自己的设备。文件是明文，含课程、阅读位置、笔记、收藏、作答和造型。
3. 手机点「接力 → 导入文件」，选刚才那一份 JSON，核对课程名和数量。确认后会替换手机的接力库。普通课程文件则追加到目录。换回电脑时反向操作。
4. 不小心选错，点「接力 → 找回上次移除或替换前的接力库」。只保留最近一份。两边同时修改不会合并，先导出各自要留的内容。清除浏览器数据、换浏览器或卸载应用前也请导出。

<a id="safari"></a>

## 只有 Windows 和 iPhone

iPhone 原生版的这套构建流程需要 Mac 和 Xcode。没有 Mac 时，可在 Windows 运行 `py -3 Portable/build.py`，将生成的 `.build/portable/index.html` 单独放在自己控制的 HTTPS 静态站点，用 iPhone Safari 打开。不要把整个构建目录、课程、密钥或接力文件放上网。用同一个地址和普通浏览窗口，定期导出。这里用的是网页阅读器，无法使用 iOS 小组件和原生 iCloud 连接。此路径尚未在 iPhone Safari 真机验收。

## 如果你用的是 Apple 原生同步

在 Mac 选「文件 → iCloud 同步 → 我的学习」。点「开启同步」，已开启可点「在访达显示」或「立即更新」。等待 iCloud 云盘下的「Luma 自用 · 编号」出现 Study.json。在 iPhone 的「文件」确认能看到它，再回到 Lumo 的 iCloud 同步页选择整个带编号文件夹。Luma-Backups 开头的是备份。Luma 家长目录只读，含 Family.json。不要公开这些文件。

## English

Open Relay on both devices. Windows and Android open it directly. On Mac, use the File menu. On iPhone, open Settings. Choose 课程 to import lesson files. Use 接力 → 导出接力文件 to export, then 接力 → 导入文件 on the destination. Check the preview before replacing your library. There is one undo snapshot. Keep the unencrypted JSON private. This is a manual transfer, separate from Apple iCloud sync. With Windows and no Mac, you can serve only the generated index.html from your own trusted HTTPS origin and open it in Safari. This browser path has not been verified on an iPhone.
