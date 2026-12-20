# 背诵讲义 · Lumo Pocket 0.6.13（19）

在「讲义 → 背诵讲义」多选小节。第一次使用在手机设置 DeepSeek，确认发送后开始编写。已有清单仍保留选节记录，点旧条目可按新模板重新编写。

## 如何使用

1. 先选学科，点章名前的圆圈一次选整章，点章名展开挑选小节，按需保留互动模型。输入标题后点空白处或键盘「完成」收起键盘。开启「联网查找相关概念」会把小节标题发送到中文维基百科。没搜到或模型返回缺项时，自动换标题关键词补查。关闭时只使用 DeepSeek。原文来自正文、表格和表后段落，只有图片的扫描件需要先识别文字。
2. 每段正常请求一次。没有可用正文时会重试。已有正文但检测到缺少定义、表格要点或损坏的公式时，会在剩余额度内尝试一次定向补写。每段合计最多请求三次。补写中断仍可读已保存的正文。确认框里的次数是上限，每次按 API 用量计费。标题、正文、表格和可选检索摘要交给 DeepSeek，不发送语音、模型文件、批注与作答记录。模型可根据检索摘要补充相关概念、适用条件和易混点。新增内容列出参考条目，检索不可用时仍按讲义编写。
3. 点「后台编写」后，可以读其他讲义或做题。讲义页显示进度，完成后提示「已写好」。在其他 App 或锁屏时，系统可能挂起任务。主动暂停、断网或进程中途退出后到「背诵讲义 → 草稿」点标题继续。旧版待查漏的段落直接复用，全部写好的草稿无需联网即可成书。可先读已有内容，也可向右滑改选小节。每次提交有独立草稿，向左滑只删除这一份。上一份在写或暂时未完成时，仍可点「新建背诵讲义」。新增任务按提交顺序处理，上一份中断会自动开始下一份，可点「移到草稿」取消等待。应用被系统关闭后，重新打开草稿并确认才继续付费请求。调整选节后，只有保留且内容不变的段落能复用。更换模型或检索设置需要重新编写。
4. 成品保存在当前课程库的本机存储。无需联网即可阅读、遮词、预览 A4、导出及发起打印。默认只有背诵正文。需要自测时，点右上角「…」选择「PDF 附加默写页和答案」。要长期保存，建议把 PDF 分享到「文件」。

## 实现和限制

- Family 持有 RecitationJob。Family/App/MemoryLists.swift 管理排队、确认、进度与本地保存。每份任务单独存储，仍能读取旧版单份草稿。Family/App/Recitation.swift 按每段最多 1800 字符切分。优先使用自然语言清单，兼容段落、Markdown 和旧版结构化回复。模型在一次写作中检查概念与条件。只要有可用正文就保存，不要求再发起一次审阅请求。带引文的旧格式仍检查引文、数字与公式。手机自行选择遮挡词。每段完成后保存进度，未完成时可续写，不拼接原文冒充生成结果。无法保证每条内容正确或覆盖所有知识点。
- Family/Reader/book.js 将各节排成连续讲义。主知识点按顺序编号，条件、公式、辨析和短例紧跟对应段落，原文单独排版。BookPaper.swift 使用 WebKit 和 Core Graphics 写出 A4 PDF。表格分页重复表头，短小节尽量不拆页。
- Family/Reader/print.js 将内置实验转为图解或过程表，把可读的三维几何数据转为两幅灰阶投影。外部网页、离线 HTML 和动态媒体不自动执行或截入 PDF。过高的单行表格可能导致导出失败。
- 模板设计参考本地两套复习材料中的政治知识清单、数学速记、历史必背和语文默写结构，以及[江苏省淮安中学的复习建议](https://www.hazx.cn/jiaoyukeyan/jiaogaidongtai/2022-06-15/6383.html)。物理的例子与适用条件编排也参考了[清华大学出版社的力学样章](https://www.tup.tsinghua.edu.cn/upload/books/yz/102697-01.pdf#page=7)。个人原件不随应用分发。

## 验证范围

构建、模拟器、模拟模型回复、真实公开标题检索、断网续写和 A4 样张检查见[验证记录](Validation.md)。实际生成受模型输出、网络和账户额度影响。

## English

Creating a sheet requires an online DeepSeek account. Review the request limit before confirming. You can queue several sheets. Each gets a separate draft. If one stalls, the next can proceed. Leave the picker while writing to keep studying. Saved drafts can resume after interruptions. The optional search sends section titles and retry keywords to Chinese Wikipedia and includes retrieved hints in the model input. Drafts stay on this device. Finished sheets support offline reading, key word masking and A4 export. Enable practice pages in the print options menu.
