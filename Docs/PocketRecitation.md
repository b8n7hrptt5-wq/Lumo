# 背诵讲义 · Lumo Pocket 0.6.10（16）

在「讲义 → 背诵讲义」多选小节。第一次使用在手机设置 DeepSeek，确认发送后开始编写。已有清单仍保留选节记录，点旧条目可按新模板重新编写。

## 如何使用

1. 选好小节，按需保留互动模型。开启「联网查找相关概念」会把小节标题发送到中文维基百科。关闭时只使用 DeepSeek。原文来自正文、表格和表后段落，只有图片的扫描件需要先识别文字。
2. 点生成前确认请求上限。每段通常编写、查漏各一次，遇到格式等问题最多再请求一次。每次按 API 用量计费。标题、正文、表格和可选摘要交给 DeepSeek，语音、模型文件、批注与作答记录不发送。检索结果只提示可能遗漏的概念，查不到时按所选材料编写。
3. 中途退出后到「背诵讲义 → 草稿」继续。每个课程库保留一份未完成草稿，向左滑可删除。调整选节后，只有保留且内容不变的段落能复用。更换模型或检索设置需要重新编写。
4. 成品保存在当前课程库的本机存储。无需联网即可阅读、遮词、预览 A4、导出及发起打印。默认只有背诵正文。需要自测时，点右上角「…」选择「PDF 附加默写页和答案」。要长期保存，建议把 PDF 分享到「文件」。

## 实现和限制

- Family/App/MemoryLists.swift 管理发送确认、进度及本机保存。Family/App/Recitation.swift 按每段最多 1800 字符给原文编号，先让模型重写，第二遍逐段查漏并返回完整修订或确认。手机解析行号、提示、背诵句，检查数字与带 $ 的公式，选择遮挡位置。断网时停止生成，保留已落盘的阶段，不用原文拼接冒充成品。自动检查无法保证语义和覆盖率。
- Family/Reader/book.js 将各节排成连续讲义。主知识点按顺序编号，条件、公式、辨析和短例紧跟对应段落，原文单独排版。BookPaper.swift 使用 WebKit 和 Core Graphics 写出 A4 PDF。表格分页重复表头，短小节尽量不拆页。
- Family/Reader/print.js 将内置实验转为图解或过程表，把可读的三维几何数据转为两幅灰阶投影。外部网页、离线 HTML 和动态媒体不自动执行或截入 PDF。过高的单行表格可能导致导出失败。
- 模板设计参考本地两套复习材料中的政治知识清单、数学速记、历史必背和语文默写结构，以及[江苏省淮安中学的复习建议](https://www.hazx.cn/jiaoyukeyan/jiaogaidongtai/2022-06-15/6383.html)。物理的例子与适用条件编排也参考了[清华大学出版社的力学样章](https://www.tup.tsinghua.edu.cn/upload/books/yz/102697-01.pdf#page=7)。个人原件不随应用分发。

## 验证范围

构建、模拟器、模拟模型回复、真实公开标题检索、断网续写和 A4 样张检查见[验证记录](Validation.md)。实际生成受模型输出、网络和账户额度影响。

## English

Creating a sheet requires an online DeepSeek account. Review the request limit before confirming. The optional search sends section titles to Chinese Wikipedia and includes retrieved hints in the model input. Drafts stay on this device. Finished sheets support offline reading, key word masking and A4 export. Enable practice pages in the print options menu.
