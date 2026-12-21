'use strict';
// Per-turn guidance only. The original transcript remains visible and no cue authorizes an operation.
const StudyDialogue=(()=>{
 function speech(text,subjects=[],agenda=false){
   const t=text.trim().replace(/^(?:嘿|你好|嗯|那个)?[，, ]*(?:罗梦|罗蒙|录梦|鲁梦|洛梦|罗猫|露梦|路梦|lumo)[，,。!！ ]*/i,'')||text;
   if(!agenda&&!/考[试式]|[烤拷]试|考期|开考|课表|排[课客]|重新[拍排派]|重拍课|[号日天]考|点考/.test(t))return t;
   let q=t.replace(/[烤拷]试|考式/g,'考试').replace(/(重新|重|再)(?:拍|派|排)(一下|一遍|下)?[课客]/g,'$1排$2课');
   for(const [target,words] of [['物理',/物里|雾里|无理/g],['化学',/画学|化雪/g],['英语',/英雨|英宇/g],['生物',/生务/g],['地理',/地里/g],['政治',/正治/g]]){
     if(subjects.includes(target))q=q.replace(words,w=>subjects.includes(w)?w:target);
   }
   return q;
 }
 function cue(text,history=[],evidence='',spoken=false){
   const q=text.trim(),prev=history.slice(-4),last=prev.at(-1)||'';
   const head=spoken?'这是口述转写。把停顿、称呼、重复合并，依据前文和课文消歧同音词；数值、单位、正负号、否定不能猜。':'';
   const context=/^(?:那|这|它|刚才|上一个|第二个|前面|还是|再|不是|接着|对了|然后|换个|我说的)/.test(q)||spoken?
     '承接最近讨论的对象和未答的问题。改口以最新信息为准，缺哪一项只问那一项。不要让用户重说整句。历史不是操作授权。':'';
   const hint=line=>[head,context,line].filter(Boolean).join(' ');
   if(/(?:排课|重排|考试时间|课表|倒计时|打开|设置|取消|学完了今天|换衣服)/.test(q))return hint('');
   const stuck=/没[听搞弄看]?懂|不懂|不会|不理解|不明白|卡住|没听明白|没学会/;
   let step='';
   if(/直接[说讲告诉解释给]|别[再追]?问|不要[再追]?问|不想猜|别绕/.test(q))step='先讲结论和关键理由，必要时示范一步，讲完就停，不追问。';
   else if(stuck.test(q)&&(/还是|仍然|依然|又|换个/.test(q)||prev.some(x=>stuck.test(x))))step='上一次讲法没奏效，换成不同的生活例子，替他示范卡住的一步，先不追问。';
   else if(/实验|改变.{0,5}变量|调节.{0,6}会|探究/.test(q))step='让学生先预测一个可见现象，只改变一个变量。等他报告后再对照解释。';
   else if(/肯定|百分之百|非常确定|很有把握/.test(q))step='先核对学生的判断。若错，用反例指出漏掉的条件；若对，确认理由，不预设答错。';
   else if(/又错|老是错|总是错|错在|做错|错题/.test(q)||(/再练|再来|练一下/.test(q)&&/重练未|再错|曾忘记 [1-9]|答错/.test(evidence)))step='定位有依据的错误步骤，只改一个条件出一道短练习，不提前给答案。';
   else if(/换一道|换个条件|类似题|举一反三|换个题/.test(q))step='沿用刚才的原理，换一个条件让他迁移，不提前揭晓答案。';
   else if(/学完了|我懂了|明白了|会背了|听懂了|理解了/.test(q))step='只邀请他用自己的话讲清刚才的关键一步，不重复情境、数字或结论，不替他回答。';
   else if(/复习|考考我|忘了|想不起来|记不住|回忆|抽查/.test(q))step='用实际到期或易混内容做一次主动回忆，只给一个问题或最小线索，暂不讲答案。多轮时与前一题交错，未提供到期记录就不虚构。';
   else if(/做个项目|设计一个|做个作品|做一个项目/.test(q))step='围绕想做的成品，给出一个能动手验证的小目标和验收办法。';
   else if(/辩论|反驳|反方|不同意/.test(q))step='检验论据和前提，提出一个反例，给学生反驳的空间。';
   else if(stuck.test(q)||/分不清|搞混|有什么区别/.test(q))step='抓住一个关键条件，用具体对照给一个线索，至多追问一次。';
   else if(last&&/^(因为|所以|我觉得|我认为|应该|是因为)/.test(q))step='先检查学生刚才给出的理由。指出对的部分和漏掉的一步，已经讲清楚就停。';
   return hint(step?'仅在本轮确实是学习求助且允许辅导时采用以下讲法。'+step:'');
 }
 function decision(text){
   const q=text.normalize('NFKC').replace(/[\s，。！、,!]/g,'');
   // Only an unqualified decision can authorize the visible proposal.
   if(/^(?:嗯|那|我|先|还是|这次)*(?:取消|算了|不用|别改|不要|不改|不加|不确认|放弃|先不|停下)(?:了|吧|啦|修改|保存|加入|更改|安排|添加|执行)*$/.test(q))return 'no';
   if(/^(?:嗯|那就|好[的啊]?|行|对|可以|就这样|没问题|没错|请|帮我|给我|你|我)*(?:确认|确定|同意|就按这个|就这么办|照办|执行|提交|保存|加入|加上|添加|安排|改吧|按这个办)(?:了|吧|好|啊|啦|就行|确认|确定|加入|保存|提交|执行|修改|添加|安排)*$/.test(q)||/^(?:嗯嗯|没问题|没错|好[的啊]|可以|对|行|好)$/.test(q))return 'yes';
   return '';
 }
 function start(text){
   const q=text.normalize('NFKC').replace(/[\s，。！、,!]/g,'');
   if(/^(?:请|帮我|那就|我想|我要|我们|现在|直接)*(?:接着|继续|从)(?:昨天|上次|刚才|之前)(?:的)?(?:进度|位置|内容|课件|那一节|地方)?(?:继续|接着|往下)?(?:学|学习|上课|读|看|听)(?:吧|下去)?$/.test(q))return true;
   return /^(?:嗯|啊|好[的啊]?|行|那|现在|直接|请|帮我|给我|我们|我要|我想|来|就)*(?:开始|继续|接着|进入|去|打开|回到|学习|读|上课|看|学|课件|讲义|新课|课程|上次的|今天的|下一节课)+(?:一下|吧|了|啦|啊|呀|起来|吧好)?$/.test(q)&&/学|上课|课件|讲义|新课|课程/.test(q)&&!/^课程$/.test(q);
 }
 function informational(text){
   return /^(?:如果|假如|假设|比如|举例|要是|请问怎么|怎么|如何|为什么|别|先别|暂时别|不要|我不想|不用了|不需要|我没让)|(?:不要|不用|不想|别)(?:再|给我|帮我|去)*(?:改|添加|加|设|排|打开|保存|确认|开始|执行|换|带我|跳到|进入|切到|去看)|能做什么|(?:教我|告诉我).{0,10}(?:怎么|如何)|怎么(?:才能|可以|去)?(?:加|改|打开|设置|排课)/.test(text.trim());
 }
 // Local choices refer only to the last list actually shown, never to arbitrary IDs.
 function direct(text,labels){
   if(informational(text)||/怎么|如何|能否教|告诉我|在哪|哪里|不要|先别|别再|不想|别带|别去|别打开|不需要/.test(text))return null;
   const q=text.normalize('NFKC').replace(/[\s，。！、,!]/g,'')
     .replace(/^(?:嗯|好[的啊]?|行|对了|那|现在|直接|麻烦你?|请你?|帮我|给我|能不能|带我|让我|我想|我要|先|就)+/,'')
     .replace(/(?:一下|看看|好吗|好不好|吧|啦|谢谢|页面|界面)+$/,'');
   if(/^(?:看|看看|看一下|打开|找|找到|回到)(?:刚才|上一道|之前)(?:那道|的|那道做错的)?错题$/.test(q)&&labels.includes('复习与错题'))return {page:'复习与错题'};
   if(/^(?:想|我要|我想|去|再|去再|重新|带我去)*(?:练(?:一?下)?|重做|重练|做一遍|复习)(?:刚才|之前|上次|以前|今天|曾经|我|的)*(?:答错|做错|错)(?:过|了)?的?(?:题目|题|错题)(?:带我去)?$/.test(q)&&labels.includes('复习与错题'))return {page:'复习与错题'};
   if(/^(?:看|看下|看看|查看)?(?:今天|今日)(?:我)?(?:还)?(?:有|要|该|需要|还要|还有|得)?(?:学|做|上|安排了)(?:些|点)?(?:什么|哪些)(?:课|任务|内容|安排)?[?？]?$/.test(q)){
     if(labels.includes('今日安排')||labels.includes('今天'))return {agenda:true};
   }
   const match=q.match(/^(?:打开|去|转到|进到|进入|跳到|切到|切换到|看看|看一下|看下|带我去|带我看|查看|回到|调出|调出来|帮我找一下)(?:一下|我的)?(.+)$/);
   if(match){
     const label=labels.find(x=>x.replace(/\s/g,'')===match[1])||labels.find(x=>x.replace(/\s/g,'')===('我的'+match[1]));
     if(label)return {page:label};
   }
   // A destination may follow a description of what the user needs.
   // Only a named screen from the active platform can be opened here.
   const target=q.match(/^(?:(?:.*?(?:带我去|带我到|带我进|送我去))|切换到|切到|跳到|进到|回到|转到|打开|去|到|看看|查看)(?:那个|一下|我的|可以|能够|能|查看|看到|看|查|有)*([^，。？！?!]{1,20}?)(?:的)?(?:那个)?(?:地方|那页|这一页|一页|这里|那里|那儿|入口|页面|界面)?$/);
   if(target&&!/或者|还是|然后|再打开|并且|并打开|如果|能不能教/.test(q)){
     const name=target[1].replace(/^(每天|每日|每周|每星期|每月|日度|周度|月度|这周|本周|本月|今天)(?:的)?(?:学习|学情)?(?:报告|总结|小结)$/,(_,period)=>
       /周|星期/.test(period)?'周报':/月/.test(period)?'月报':'日报');
     const label=labels.find(x=>x===name);
     if(label)return {page:label};
   }
   const index=q.match(/^(?:打开|选|看|就看|读|学|去|进入|跳到|回到|带我看|我要看|看看)?(?:刚才的?|上面的?|列表里的?)?第([一二两三123])(?:个|项|节|道|个的原文|节课|篇)?$/);
   if(index)return {index:Number(index[1])||({一:1,二:2,两:2,三:3})[index[1]]};
   return null;
 }
 // Use the active catalogue for subjects and leave open-ended lesson questions
 // to the teacher. A topic search never marks the displayed lesson as complete.
 function lessonRequest(text,names){
   if(informational(text)||/[?？]|别|不想|不要|不用|或者|还是|然后|再帮|顺延|延顺|考试|倒计时|试卷|课表|错题|进度|复习|计划/.test(text))return null;
   const q=text.normalize('NFKC').replace(/[\s，。！、,!《》「」]/g,'').replace(/^(?:那|好|请你?|帮我|给我|我想|我要|直接|麻烦你?)+/,'').replace(/(?:吧|了|呀|谢谢)$/,'');
   const match=q.match(/^(?:打开|带我去|跳到|学习|开始学|继续学|学|接着学|读)(.{1,40}?)(?:的?(?:这|那)一?节(?:课)?|的?(?:讲义|课件))?$/);
   const quote=q.match(/(?:带我到|定位到|跳到|打开|带我看)(?:对应的)?(?:原文|原来的讲义)$/);
   if(!match&&!quote)return null;
   const raw=quote?q.slice(0,quote.index).replace(/^(?:了解|看看|看一下)/,'').replace(/(?:是怎么回事|在讲什么|这一块|这部分|那个)?(?:直接)?$/,''):match[1];
   const subject=names.filter(n=>n&&raw.startsWith(n)).sort((a,b)=>b.length-a.length)[0];
   const word=raw.slice(subject?.length||0).replace(/^(?:里(?:面)?|的|那[个节]|这[个节])+/,'');
   if(!word&&subject)return {subject};
   if(word.length<2||/^(今天|开始|学习|上课|继续|接着|开始学习|一下|目录|讲义|课件|课程|设置|备考)$/.test(word))return null;
   if(!subject&&!quote&&!/(?:那|这)一?节|(?:的|本节)(?:原文|课件|讲义)|《/.test(text))return null;
   return {...(subject?{subject}:{}),keyword:word};
 }
 function claims(text){
   return /(?:带你|领你|陪你)(?:直接|马上|现在|这就)?(?:去|到|进)(?!理解|分析|思考)|(?:我(?:来|这就|已|刚|现在|会|马上|准备|正在|要|先)|已|帮你|为你|正[在要]|马上|这就|已经|刚刚|即将|给你).{0,10}(?:打开|跳转|切换|进入|设置|安排好|登记|排课|修改|调整|添加|加入|保存|换上|启动|删除|更新|记录了)|(?:操作|添加|保存|设置|修改|更新|调整|跳转|登记)(?:完成|成功)|(?:已|正在|这就|准备|我会|已经|帮你).{0,10}(?:重排|去排|安排课程|顺延|延顺|挪到明天|推迟到明天)|请(?:点击|说).{0,6}确认/.test(text);
 }
 return {cue,speech,start,decision,informational,direct,claims,lessonRequest};
})();
if(typeof module!=='undefined')module.exports=StudyDialogue;
