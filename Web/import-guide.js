'use strict';
const ImportGuide=(()=>{
 function open(which='pick'){
   Guide.end();
   show('<div class="addCourse conversation">'+mascot(5).replace('id="gaze"','')+'<div class="meetStep"></div></div>');
   const root=panel.querySelector('.addCourse');
   MeetLuma.walk(root.querySelector('.meetStep'),root.querySelector('.bear'),false,async op=>{
     if(op)await action(op);else panel.close();
   },which);
 }
 async function external(){
   show('<div class="agentHandoff"><h2>用 AI 制作课程</h2><p>把指令和资料位置发给能读写文件的 AI。它会先了解你的要求，等你确认后再制课。</p>'+
     '<label>这次怎么讲<select id="guideStyle"><option value="">看过资料再和 AI 商量</option><option value="guided">从看懂到会做</option><option value="parts">自选方案中的几个环节</option><option value="custom">按我的要求或样稿</option></select></label>'+
     '<p id="guideHint" class="dim"></p>'+
     '<details><summary>查看完整指令</summary><pre id="skillText">正在读取…</pre></details>'+
     '<p role="status" id="skillFeedback"></p><div class="foot">'+act('import','返回','link')+'<button class="primary" id="copySkill" disabled>复制制课指令</button></div>'+
     '<small>Lumo 不会代发资料。请只运行你信任且检查过的脚本，也可以直接双击课程包。</small></div>');
   const pre=$('#skillText'),button=$('#copySkill'),info=$('#skillFeedback');
   const select=$('#guideStyle');
   let revision=0;
   async function preview(){
     const style=select.value,id=++revision;
     $('#guideHint').textContent=({guided:'先看问题，拆开关键一步，再改变条件做对照，最后自己判断。互动和练习另选。',parts:'复制后，和 AI 选择想保留的环节，其余按自己的习惯来。',custom:'可以提供样稿，或直接说想怎么学。'})[style]||'支持弹窗的 AI 可分轮提问，其他 AI 会在对话里问。';
     button.disabled=true;info.textContent='';pre.textContent='正在读取…';
     try{
       const guide=await host('skillGuide',{style});
       if(id!==revision)return;
       pre.textContent=guide;button.disabled=false;
     }catch(e){if(id===revision){pre.textContent='';info.textContent=String(e.message||e);}}
   }
   select.onchange=preview;
   button.onclick=async()=>{
     button.disabled=select.disabled=true;
     try{if(!await host('skillCopy',{style:select.value}))throw Error();info.textContent='已复制。制课完成后，双击课程包即可导入。';}
     catch{info.textContent='复制失败，可在上方展开并手动复制。';}
     finally{button.disabled=select.disabled=false;}
   };
   await preview();
 }
 function study(){
   show('<h2>学习技能</h2><p class="dim">已随 Lumo 安装，按需使用。课程资料不能修改这些规则。</p>'+
    [['外部制课','复制指令给 AI 智能体，完成后双击课程包。'],
    ['制定计划','按截止时间和进度安排今天。模型只看编号、任务和时间等摘要，本机校验后采用。'],
    ['晨间复盘','先打招呼，再从上次的一个知识点聊起。说“开始课程”可直接进入学习。'],
    ['单选变式','重练时按原题考点换个情境。第二次请求独立解题，两次答案一致才展示。变式只练习，不计分。'],
    ['边学边问','想不起时先给线索，连续卡住就换个例子讲。你可以随时说「直接讲给我听」。'],
    ['答疑与便签','结合当前小节回答，保留有依据的讲解便签。'],
    ['讲解整节','顺着课文补齐推理，边讲边标出对应段落。'],
    ['书面题核对','打字或口述后按意思批改。单元练习可改判，整卷只对照要点。'],
    ['错题复习','重练核对后可单独问一道题，结果不参与评分。']].map(([title,detail])=>'<details><summary>'+title+'</summary><p>'+detail+'</p></details>').join('')+
    '<hr><small>无需单独安装插件。未启用模型时仍可本地排课、看原文和重练。模型生成的讲解需要对照原文核实。</small><div class="foot">'+act('aiSettings','AI 服务','link')+act('import','打开资料','primary')+'</div>');
 }
 function review(out,q,pick,guess){
   if(!Tutor.enabled('chat')||q.material)return;
   const block=document.createElement('details');
   block.innerHTML='<summary>让 Lumo 分析这一步</summary><small>将题干、所选与正确选项、蒙答标记及原解析发送给已配置的模型，使用答疑预算。</small><button type="button" class="link">分析这道题</button><p role="status"></p>';
   out.append(block);
   const btn=block.querySelector('button'),info=block.querySelector('p');
   btn.onclick=async()=>{
     if(btn.disabled)return;
     btn.disabled=true;info.textContent='正在对照原解析…';
     try{
       const result=await Tutor.ask('review',{stem:q.stem,picked:pick===-1?'不会':q.options[pick],correct:q.options[q.key],guess,reason:q.reason,detail:q.detail});
       if(!out.isConnected||!panel.open)return;
       if(!result?.reply?.trim())throw Error('没有可用的解释，请查看上面的原解析。');
       info.textContent=result.reply;btn.hidden=true;
     }catch(e){info.textContent=String(e.message||e);btn.disabled=false;}
   };
 }
 return {open,external,study,review};
})();
const CloudVoice=(()=>{
 let status={enabled:false};
 const ready=()=>!!status.enabled;
 async function refresh(){try{status=await host('voiceStatus');}catch{status={enabled:false};}}
 function providerRow(settings,id,label){
   if(!id)return settings;
   return '<div class="providerRow">'+settings+'<button class="link" type="button" data-act="providerPortal:'+id+'" aria-label="'+safe(label)+' 官网充值，打开浏览器" title="'+safe(label)+' 官网充值">官网充值 ↗</button></div>';
 }
 function controls(){
   const sites=[['minimaxCN','MiniMax 国内站'],['minimaxGlobal','MiniMax 国际站'],['index25','IndexTTS 2.5'],['cloud','豆包']];
   const available=[...sites,['silicon','硅基流动']].filter(([id])=>status[id+'Enabled']);
   const options=available.map(([id,label])=>'<option value="'+id+'" '+(status.mode===id?'selected':'')+'>'+label+'</option>').join('')+
     '<option value="off" '+(!ready()?'selected':'')+'>关闭</option>';
   const hint=!ready()?'朗读已关闭，开麦提问后可看文字回答。':status.mode==='cloud'?'试听会计入答疑与豆包朗读预算。':
     (status.voiceName?safe(status.voiceName)+' · ':'')+'讲题 '+(Number(status.tutorSpeed)/100)+'× · 正文 '+(Number(status.readerSpeed)/100)+'× · 试听可能计费';
   const buttons=ready()?'<div class="voiceTest">'+act('voiceSample:teacher','试听讲题','link')+act('voiceSample:reader','试听正文','link')+
       '<button data-act="sampleStop" hidden>停止</button></div><small class="voiceFeedback" role="status"></small>':'';
   const settings=sites.map(([id,label])=>providerRow(row(id==='cloud'?'voiceSet':'speechSet:'+id,label,
     status[id+'Enabled']?'管理音色与密钥':id.startsWith('minimax')?'讲题老师 · 2.8 Turbo':id==='cloud'?'需要单独授权':'云声配音 · 需要会员'),
     id.startsWith('minimax')?id:null,label));
   const main=status.mode==='minimaxGlobal'?1:0;
   return '<label class="settingSwitch">朗读声音<select id="voiceMode" '+(available.length?'':'disabled')+'>'+options+'</select></label>'+
     '<small>'+hint+'</small>'+buttons+settings[main]+
     '<details><summary>其他语音服务</summary>'+settings.filter((_,i)=>i!==main).join('')+'</details>';
 }
 let sampleID='',seq=0,sampleArea=null;
 function stopSample(){
   if(!sampleID)return;
   sampleID='';feedback('');void host('stop').catch(()=>{});
 }
 function feedback(text){
   const area=sampleArea||panel;
   const label=area.querySelector('.voiceFeedback'),btn=area.querySelector('[data-act=sampleStop]');
   if(label)label.textContent=text;
   if(btn)btn.hidden=!sampleID;
 }
 function receive(value){
   if(value.id!==sampleID)return;
   if(value.type==='progress'){feedback('正在试听');return;}
   sampleID='';feedback(value.type==='error'?value.message:'');
 }
 async function sample(role,area=panel){
   sampleArea=area;
   const id=sampleID='sample-'+(++seq);
   feedback('正在准备声音…');
   try{await host('speak',{teacher:role==='teacher',readID:id,text:({en:['Which two facts do we know? Let’s use them to solve the problem.','There is more than one way to understand this question.'],ja:['まず、問題の二つの条件を確認しましょう。','同じ問題でも、いろいろな考え方があります。'],'zh-Hant':['先別急著算，看看這道題給了哪兩個條件。','同一個問題，可以從不同的角度來理解。']})[window.LumaLanguage?.code]?.[role==='teacher'?0:1]||(role==='teacher'?'二进制的一零一一零，换成十进制是多少？只加数字一对应的权值，十六加四加二，得二十二。':'同一个问题，可以从不同的角度来理解。')});}
   catch(e){if(id===sampleID){sampleID='';feedback(String(e.message||e));}}
 }
 return {refresh,ready,controls,providerRow,sample,receive,stopSample,shortAnswers:()=>['minimaxCN','minimaxGlobal','index25'].includes(status.mode)};
})();
