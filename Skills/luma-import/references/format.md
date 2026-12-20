## 交付给 Lumo

UTF-8。单个单元可交 .json，多个单元用 .jsonl，每行一个完整 JSON 对象，不加外层数组或代码围栏。每批最多 20 行、总计不超过 8 MiB，单元控制在 7 MiB 内。分批时不要切断题干和材料。按以下字段写入，不要写用户路径、脚本、HTML、外部链接或其他字段。

- 单元必须有 version（数字 1）、subject（学科）、title（单元名）、source（资料名和具体位置）、sections（基础版小节数组）、questions（练习数组）。可选 volume（册次文字）、minutes（正整数，估算学习分钟）。
- sections 含 1 至 500 个小节。每节有 id、title、body。body 为非空段落字符串数组，不写 Markdown 标题。references 可放具体来源字符串数组。对照表用 table 二维非空字符串数组，首行表头，每行等宽，表后解释用 after 字符串数组。不要把表格画成字符图。公式保留原符号与上下标。
- 有依据时另加 advancedSections，给出完整、独立可读的拔高正文。若需保留原文层，可同时加 originalSections。各数组的小节数量、顺序、id 一致，题目由两版共用。无法写全拔高时只交有依据的基础内容，并单列缺口。
- 所有 id 用 1 至 96 位英文字母、数字、下划线或短横线，如 s01、q01。同类 id 不重复，不用对象保留名。所有文字字段非空。
- questions 可为 []，也可混排单选和书面题。只收用户允许、出处可定位、题面完整的原题。每题必填 id、section（对应小节 id）、source（原资料名称、年份、页码或题号）、stem（原题干）。保留小问顺序、单位、图表和限制条件。

## 题目和答案出处

- 单选题保持原格式。另填 options（原顺序排列的 2 至 9 个不同选项）、key（从 0 开始的正确下标）、evidence（原答案所在资料及位置）、hint（不泄题的提示）、reason（关键理由）、detail（完整推理）。没有可靠答案的单选题放入「待核对.md」。
- 书面题另填 kind 为 "written"，不要写 options 或 key。能定位答案时填 reference（原参考答案，非空字符串）和 evidence（答案所在资料及页码、题号）。有原评分要点时将 rubric 写成非空字符串数组，一项对应原文一条。hint、reason、detail 有可靠内容才填。
- 书面题题面可核实，缺原参考答案或其出处时仍可保留。只写已有字段，并在「待核对.md」列出缺项。不要填空串、null、「待核」或自己推测的答案。缺 reference 或 evidence 时不能把解析或评分点当成可对照答案。
- 两类题均可附 material，包含 text（共用材料）、caption（图题）、alt（替代文字）、png（仅 PNG 的 Base64 内容）和可选 note。不要把答案写进题干、材料或提示。图片不能可靠保留时只登记原件位置，别把残缺题面混入练习。

不自编题，不改选项顺序，不猜评分点。模拟题、封存题、题源不明、有冲突或缺少题面材料的题单列，不混进练习。按资料中的原题号逐一核对，标出未纳入的题及原因。基础版和拔高版共用同一份 questions。

实际运行 JSON 解析，逐行核对必填字段和类型、小节对应、题号唯一、答案下标、引文与原件、两版差异。能使用项目代码时复用 Web/core.js 和 Web/editions.js 的校验。格式通过仍要抽回原文逐项核对关键公式、数据、限定词和答案。无法实测 Lumo 时明确说明。不要把题目登记表、文件索引或示例当成课程包交付。

## Mac 1.0.7 可选教学演示

小节可含 demo 对象，字段为 format、caption、data。format 仅允许小写 sdf、cif、mmcif、glb、xyz、pdb、obj、stl、gif、webp、mp4、mov、m4v、webm。caption 是不超过 160 字的可读说明，data 是文件原始字节的标准 Base64，不加前缀。单个文件不超过 4 MiB，计入整个单元的体积。保留资料名、位置和授权来源。只使用来源明确、可合法嵌入的资料，禁止脚本或外链。模型只显示几何面或首帧原子坐标，不能据此断定成键、比例或运动过程。设备和版本的支持范围可能不同，正文需独立可读。

## 整包交付给 Mac 版 Lumo 1.0.14 及以后版本

交付一个文件夹，内有「双击安装.command」和「课程.lumopack」。后者是带扩展名的真实目录，不能把压缩文件改名。内部仅建以下非空子目录，顺序用文件名前缀 001、002 等固定，文件名不可含路径。可只做课程或只做试卷。只使用普通文件，不放符号链接。讲义和试卷文件合计 1 至 1000 份，整个包不超过 1 GiB。超出时分为多个交付文件夹，每个模型放在对应课程所在包。清单、许可说明和待核对.md 放在包外。

- courses/ 放上面定义的课程 JSON 或 JSONL。所有文件和字段用 UTF-8。按学科、册次、单元顺序排列。课程主题和学科使用统一名称，目录由 Lumo 自动建立。每个单元只出现一次。
- papers/ 每份整卷单独一个 .json，最大 48 MiB。根对象为 version 数字 1、subject、title、source、minutes 正整数 1 至 480、questions 数组 1 至 500 题。原卷未给时长时先问，不能擅定考试要求。这里的题型与单元练习不同。每题必须有唯一 id、type（single、multi 或 text）和完整 stem，可有 label、points（正分值）、png（纯 Base64 PNG）。选择题 options 为 2 至 26 个不同的非空原选项，key 为单选的零起始整数或多选的不重复整数数组。书面题用 text，原评分依据写在 rubric 字符串。只有核对原答案后才写 verified 为 true 和 evidence 出处，缺答案时省略 key、verified，登记缺项。绝不把推测答案标为核实。题面和答案必须分开，不能把解析留在题干或题图里。原卷图片用 pages、answerPages，均为按原页码递增的对象数组，每项为 page 正整数和 png。题目对应的 page 必须存在且不倒序。图片合计不超过 1.2 亿像素。页码和题面请逐项复核。
- models/ 放 models.json 和它引用的同级文件。清单最大 1 MiB，格式如 {"version":1,"models":[{"subject":"物理","volume":"必修一","unit":"运动","section":"s01","title":"对比两次运动","file":"motion.glb"}]}。这是结构说明，禁止直接当作成品。subject、unit、section 必须精确匹配同一个课程的学科、单元标题和小节 id。册次不唯一时必须填 volume。每个条目只用 file 或 url 之一，1 至 2000 条。模型文件名不含路径或隐藏前缀，单个最多 48 MiB。支持小分子 sdf、蛋白质和核酸 cif/mmcif 或 pdb、xyz、glb、obj、stl、gif、webp、mp4、mov、m4v、webm。请实际检查文件可读、比例、方向和标签，不把示意图当实验数据。离线交互仿真限可信自包含 html/htm，建议最多 4 MiB，不能依赖网络或外部文件，核验调参、暂停、重置。在线仅允许 PhET 官方 HTTPS 链接，格式为 https://phet.colorado.edu/zh_CN/simulations/仿真英文短名 或 https://phet.colorado.edu/sims/html/仿真英文短名/latest/实际文件名.html，不含参数或锚点。仅在此清单中使用允许的链接。使用经核实的真实地址。
- 先确认用户是否允许检索和下载。获准时优先核验 PhET、PubChem、RCSB PDB 和高校博物馆等机构原始资源及分发许可。只选能说明当前概念的模型，正文写明看哪里、调整什么、什么变化支持哪个判断。即使手机或离线环境不能展示，正文仍应独立可读。来源、编号、许可及变动另列包外说明。

生成后逐行校验课程，逐卷校验试题，逐一核对模型对应关系与文件。可用项目代码时调用 Core.parse、Editions.unpack 和 Exam.parse。不得提前运行安装脚本或写入真实库。报告已校验、未验证和缺项。交付文件夹若需传输，整体压缩并保留脚本执行位，提醒先解压。

安装脚本只负责打开同目录课程包，禁止添加其他操作。将下列完整内容原样保存为「双击安装.command」，赋予执行权限。不能制作脚本时说明原因，仍需交付可直接双击的 .lumopack 目录。

#!/bin/zsh -f
set -eu
pack="${0:A:h}/课程.lumopack"
if [[ ! -d "$pack" || -L "$pack" ]]; then
  print -u2 '找不到同目录的「课程.lumopack」。请先解压整个文件夹。'
  exit 1
fi
print '正在打开 Lumo，请在应用内查看校验与写入进度。'
/usr/bin/open -a Lumo "$pack" || { print -u2 '请先安装并运行一次 Lumo 1.0.14 或更新版本。'; exit 1; }
