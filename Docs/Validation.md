# Lumo 1.0.20 验证记录

Mac 为 1.0.20（53），iPhone 和小组件为 0.6.10（16）。Windows x64 与 Android 为接力预览版 0.1.0。各平台的功能范围见[使用指南](Relay.md)。

| 环境 | 本次验证 |
| --- | --- |
| Mac | 构建 arm64 和 x86_64，检查安装包签名、资源、内置制课指令和隐私标记。在隔离资料库运行初次设置、四种语言、导入、试卷切换、重练、导航返回、助手操作和存取检查。用相同单元名和不同册次验证可选实验绑定 |
| iPhone | Xcode 编译应用和小组件，模拟器启动，真机版签名验证。分别测试八种文件夹状态、公式、表格、五个实验、窄屏排版、遮词、无横线的默认讲义和可选默写页。用模拟回复复现四段中第二段失败，确认补做时只请求第二段。检查关键词改写、错误数字和不匹配的公式。第二遍前断网，恢复草稿后只请求尚未完成的步骤。移除输入后读取已保存的讲义。用公开标题「加速度」验证检索接口 |
| Windows x64 | GitHub 托管 Windows 运行器中以 WebView2 执行接力测试。另用 Windows UI 自动化检查未开启调试的 EXE 能打开主页。测试原生保存和文件选择窗口，并对照导出的 JSON |
| Android 15 | GitHub 托管的 x86_64 模拟器中运行接力测试。用无调试标志的 APK 检查启动和接力入口。发布包在本机单独签名，与流水线比对 classes.dex 和阅读页的 SHA-256 |

[Windows 和 Android 测试日志](https://github.com/b8n7hrptt5-wq/Lumo/actions/runs/50609078618)对应测试分支上与此版本相同的接力代码。脚本覆盖示例、换装、路程实验、收藏、笔记、答题与重练、删除和撤销、恢复、导入取消、重复与无效文件、JSON/JSONL、Markdown、TXT、多选、切换讲义版本及书面题。

## 可以自己复查

- [Mac 和 iPhone 构建](Build.md)列出本机构建与审计命令。Mac 的签名由构建者提供，默认本机签名未经 Apple 公证。
- 使用 Node.js 运行 `node --test Tests/assistant.cjs Tests/Exam/session.cjs`。课堂模型和预算保护通过离线 CHECK 版本测试，无需提供密钥。
- 在安装 Playwright 与 Chromium 的环境，依次运行 `python3 Portable/build.py`、`node Portable/test.cjs`、`python3 Family/Reader/build.py .build/Lesson.html`、`node Tests/pocket-reader.cjs .build/Lesson.html`。可用 CHROME 指定浏览器可执行文件。A4 样张还在 macOS 用 WebKit 和 PDFKit 检查了分表、图解和页脚。
- 在 Mac 上运行 `bash Tests/pocket-check.sh`，用当前 iPhone 工程的 Topic 和 SyncIssue 声明测试背诵与目录判断。

## 验证边界

未用真实 API 账户测试本次模型回复，没有测试所有设备、系统版本、各家安卓文件选择器或真实打印机。iCloud 的目录判断与附件打包经过本地测试，无法覆盖跨网络同步延迟与冲突。自动检查能发现格式、数字和部分公式问题，仍需核对改写含义。

## English

The [test run](https://github.com/b8n7hrptt5-wq/Lumo/actions/runs/50609078618) covers the shared offline reader on Windows and an Android 15 emulator. The Windows executable also passed a separate startup check without developer flags. For Android we checked the offline page and executable bytecode against the locally signed package. Mac validation ran in an isolated library. iOS checks included a simulator launch, device build signing, simulated model responses, and separate browser and PDF checks. Live paid services, physical printers and all hardware and cloud configurations remain outside these tests.
