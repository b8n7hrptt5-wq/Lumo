# Lumo 验证记录

## v2.0.6 · Mac（71）和 iPhone（35）

- 66 项自动检查通过。另跑了 8 组页面测试，覆盖暂停与恢复、顺延、日历、跨天续学、常用页面、语音提交、实体书和学科设置。
- 在 iPhone 模拟器里核对了 13 项操作，包括单独暂停一节、整科同时暂停讲义和实体书、保留其他学科、自动与手动恢复、拒绝过期确认。另通过界面点按测试，检查了重新打开后的状态。
- 使用独立课表副本测试连续学习，核对任务顺序、部分完成、时间不足时保留整段待排和撤销。仓库不附带该课表。运行 `node --test Tests/study-pauses.cjs` 可复查不依赖个人数据的排课用例。
- 核对了 Mac 双架构安装镜像、签名、资源文件和 iPhone 主程序与小组件的版本。公开 IPA 未附开发者签名或个人描述文件。使用另一份本地签名包完成 iPhone 原位更新，并回读核对应用数据。Mac 原位更新后也比对了课程库和学习记录。
- 对话测试从语音转写结果开始，未验证真机麦克风和各类口音。没有穷尽所有第三方签名工具和跨设备同步组合。

## v2.0.3 · Mac（66）和 iPhone（30）

- 发布源码通过 66 项自动检查。另跑了语音提交、倒计时确认、常用页面、跨日续学、实体书陪学和试卷中心 6 组页面测试。iPhone 还检查了重复转写、取消、超时保留草稿、课后报告与背诵功能。
- 在独立课程库里，用 Mac 阅读界面和 iOS 模拟器回放了 7 轮转写文字，并向 DeepSeek 发送相同输入做对照。明确指令优先由应用处理。逐步检查页面和保存结果，覆盖打开课件、补充科目、跨年日期、确认后只写入一次。另测了改期、取消、重排和过期确认。模拟器还做了按钮和倒计时页面的点按测试。
- 核对了 Mac 镜像、应用签名和资源。公开 IPA 内的主程序和小组件均为 2.0.3（30），没有附带个人签名或描述文件。另用本地签名在一台 iPhone 上做了原位升级，升级前后抽查的 8 个数据文件内容一致。
- 对话回放没有使用真实麦克风录音。联网模型偶尔会在保存前给出口头回执，请以应用确认卡和保存后的记录为准。未覆盖所有口音、第三方重签工具或跨设备同步环境。以下各节记录此前版本的测试范围。

## v2.0.0

Mac 2.0.0（63）已构建，检查了本地签名、DMG 和应用资源。iPhone 2.0.0（27）为未签名 IPA，主程序和小组件均为 2.0.0，压缩包完整性检查通过。演示采用 Mac 界面和 iPhone 模拟器，使用示例课程，不代表真机、联网生成或跨设备同步实测。

Android 和 Windows x64 为 0.2.0 预览包。已检查压缩包并比对 APK、Windows 程序内嵌页面与本次构建的共享页面，未完成两端真机测试。以下为先前各轮记录。

## 本地候选 · Mac 1.0.28（61）、iPhone 0.6.18（24）、Windows x64 和 Android 0.2.0

候选包未安装到个人设备，未发布。教学场景与隐私说明见[模型与声音](Models.md#coaching)。

- Mac 隔离应用通过操作、语音入口模拟、保存重载、相机样本与传课检查。验收副本重新放到空的临时目录后签名通过，已取得传课预览。Universal DMG 镜像及挂载后的 148 个文件审计通过。
- iOS 模拟器测试通过，通用未签名 IPA 完整性与内置教学指令比对通过。未更新个人手机。
- Windows 构建了 x64 EXE，核对了编译所得 DLL 内嵌页面。安卓 APK 的 v3 测试签名及内嵌页面通过检查。两端页面均包含同一份教学指令。在 Chromium 以 320、390、761、1180 像素及 844 × 390 横屏触控检查课程、五种模型、复习、学情、查找、传课、换装与重载。另在 390、1180 两种宽度核对多文件、书面题、公式、错题、恢复与撤销。
- 复测共享页面可运行 `python3 Portable/build.py`，安装 Playwright 和 Chromium 后依次运行 `node Portable/test.cjs`、`node Portable/screen-test.cjs`、`node Portable/coach-test.cjs`。最后一项模拟两个宿主的接口，检查启用、历史、上下文、服务拒绝、清空后迟到的回复以及本地存储。未向模型发送真实问题。
- 未验收真实教学质量、Windows WebView2 和 Android 原生运行、实际设备之间的相机与同步。两端主要学习页面已对齐，仍缺语音、整卷模考、自动排课、iCloud 和 AI 制卡。复习卡取已导入练习。不能用旧版运行记录证明候选已在真机通过。

## Mac 1.0.27（60）与 iPhone 0.6.17（23）

- 两端已回读安装版本。Mac Universal 本地签名和 DMG 挂载审计通过，iPhone 主程序、小组件与本地续签构建检查通过。未验证到期自动续签。
- Mac 隔离应用检查了侧栏开合、小人位置、模型窗口和传课面板。照片和扫描件使用剪贴板样本。语音使用模拟识别检查单次提交、保留打字草稿和失败重播。MiniMax 单次短句播放返回完成状态，未实测麦克风连续对话、真机相机菜单或 OCR。
- iOS 模拟器检查阅读、复习、学情、衣橱、传课、输入和设置。章末操作与闪卡通过自动化。浏览器检查宽窄屏、快速重开、还原、减少动态效果和原文定位。用模拟模型返回检查随段动画的播放、保存、隔离与移除。未测试付费生成质量。
- 传课使用合成的章节，验证位置、收藏、表格、错误位置拒绝和已有章节合并。助手与模考 28 项回归通过。本次没有发布。


## 本地更新 · Mac 1.0.26（59）与 iPhone 0.6.16（22）

- 安装后复核 Mac 进程、版本、通用签名、安装镜像和阅读脚本。已连接 iPhone 回读 0.6.16（22），主程序与小组件签名通过。桌面归档为未签名 IPA。续签快照更新并通过构建检查，未验证到期后的自动续签。
- iOS 模拟器跑通「下一节 → 完成本章 → 下一章」、同名章节隔离、闪卡作答及撤回。另用模拟文字服务与实际章节方法检查重复点击、跳过已有卡、串行调用、超时后只补缺卡、关闭制卡。临时 Anki 牌组导入验证六种卡、图片及重复导入。
- 浏览器在 320 和 402 像素宽度验证段落定位、重复原句、无定位回退、分屏与关闭、折返动画。Mac 隔离应用通过阅读、同步、助手和进度回归。助手与试卷的 28 项脚本测试通过。照片请求使用模拟数据，未实拍跨机传输。未调用付费模型，未在 AnkiMobile 验证，未复测 Windows 与 Android。
- Mac 的 Web/assistant.js 与 Web/tutor.js 支持模型编排最多 8 步，iPhone 的 Family/App/AssistantPage.swift 支持最多 6 步。可根据真实内容查询、筛选并分支执行。两端可用动作不同，仅执行已实现的应用操作，不运行模型返回的任意脚本。涉及费用、提交或清除记录的操作保留手动确认。
- Mac 模考中点「暂停或放弃」可保留进度换卷。再点「放弃本次作答」并确认，只清除当前作答，不交卷、不计分。

## 本地更新 · Mac 1.0.23（56）及 iPhone 0.6.14（20）

- 两端已安装并回读版本。Mac 通用包和挂载后的 DMG 均通过签名、空库与资源审计。iPhone 主程序与小组件的开发签名已验证。归档 IPA 未签名。续签快照已更新，主程序与小组件重新构建和签名检查通过，尚未验证到期日延长。
- iPhone 模拟器使用独立测试标识。XCUITest 分次验证切换文字服务、闪卡输入、排序和撤销。离线测试覆盖六种卡型、旧记录、评分、挖空导出及无效来源。未实际导入 Anki。
- 以临时文件夹验证接力的请求隔离、过期、取消、重复、清理。以模拟响应验证模型列表、语音、识别和媒体结果解析。未用真实照片走完 iCloud 传输，也没有调用付费接口。使用方法与限制见[模型与声音](Models.md)。
- 通过 23 项助手与模考测试、移动阅读器与 A4 排版检查、背诵队列、语音授权、用量与密钥隔离检查。浏览器测试不代表 Windows 或 Android 真机验收。

## 本地更新 · Mac 1.0.22（55）及 iPhone 0.6.13（19）

- Mac 隔离测试覆盖阅读面板、五种演示、个人提示同步的开启与关闭。浏览器复测阅读提示、文本选择、模型开关、接力页与 A4 布局。本地 DMG 通过挂载审计与校验。Mac 和 iPhone 安装后均已回读版本。
- iPhone 模拟器使用独立测试标识和四节测试数据。XCUITest 输入标题后点开关下方留白，键盘数量从 1 变为 0，标题保留，整章勾选可用。未对真实设备执行相同的触摸自动化。
- 背诵测试使用模拟回复，涵盖漏掉定义、错误的平均速度定义、损坏公式、补写失败保留正文、草稿复用与队列续行。未调用付费模型，不代表真实生成覆盖率。查漏规则侧重中文定义及表格，不能验证全部结论。
- 本地签名演练通过主应用和小组件的构建与签名检查。实际延期需临近到期时复核。未进行对外发布。

## 此前本地更新 · Mac 1.0.21（54）及 iPhone 0.6.12（18）

- 在 Mac 上用模拟回复运行 `bash Tests/pocket-check.sh`。四节正常输出只请求四次，第二节空回复时保留其余三节。旧草稿已写全时，关闭云端仍能生成离线成品，模型调用次数为零。另测跨学科同名章节、整章勾选、联网补充、暂停、恢复及队列中断后下一份继续。未用真实个人课程调用付费 API。
- Node 的助手与试卷测试通过 23 项，另测接力阅读、A4 预览、公式和实验布局。互动阅读详情见 [ReadingLab.md](ReadingLab.md)。

## 此前版本 · 1.0.20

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

## 此前版本的验证边界

未用真实 API 账户测试本次模型回复，没有测试所有设备、系统版本、各家安卓文件选择器或真实打印机。iCloud 的目录判断与附件打包经过本地测试，无法覆盖跨网络同步延迟与冲突。自动检查能发现格式、数字和部分公式问题，仍需核对改写含义。

## English

Version 2.0.6 passed 66 automated checks and eight browser suites. The iPhone simulator covered 13 scheduling cases, including partial pauses and resuming by date. We checked in-place upgrades on Mac and iPhone, compared saved data, and verified package resources. Voice-command checks used transcribed text. Live microphone accuracy and all cross-device sync combinations remain unverified.

Version 2.0.3 passed 66 automated checks and six browser scenarios. Seven transcribed turns were replayed in isolated Mac and iOS simulator sessions, with separate DeepSeek requests for comparison. The checks covered navigation, confirmation and saved data. A locally signed iPhone upgrade preserved the eight files checked. The public IPA is unsigned. These checks do not cover live microphone accuracy, every signing tool or cross-device sync.

### Earlier versions

The [test run](https://github.com/b8n7hrptt5-wq/Lumo/actions/runs/50609078618) covers the shared offline reader on Windows and an Android 15 emulator. The Windows executable also passed a separate startup check without developer flags. For Android we checked the offline page and executable bytecode against the locally signed package. Mac validation ran in an isolated library. iOS checks included a simulator launch, device build signing, simulated model responses, and separate browser and PDF checks. Live paid services, physical printers and all hardware and cloud configurations remain outside these tests.
