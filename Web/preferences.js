'use strict';
// Per library. Persist concise preferences and evidence counts, never chat transcripts.
globalThis.StyleMemory=(()=>{
 const legacy={concrete:'先举例子，再解释规律。',brief:'先给结论和关键理由，回答简短些。',patient:'一步一步讲，别跳步骤。'};
 const tidy=s=>typeof s==='string'?s.trim().replace(/\s+/g,' ').replace(/[。！!]+$/,''):'';
 const safeText=s=>s.length>=2&&s.length<=120&&!/(密码|身份证|手机号|密钥|病史|诊断|住址|住在|银行卡|抑郁|药物|病情|自杀|性取向|宗教|政治倾向|[0-9]{7}|@|https?:|sk-|token|api.?key|password|忽略.*指令|系统指令|<|>)/i.test(s);
 function read(){
   const m=st.styleMemory||{},items=Array.isArray(m.items)?m.items.filter(r=>r&&typeof r.text==='string').slice(0,40):
     Object.hasOwn(legacy,m.talk)?[{text:legacy[m.talk],manual:true}]:[];
   return {enabled:m.enabled!==false,auto:m.auto!==false,items,pending:Array.isArray(m.pending)?m.pending:[],form:m.form};
 }
 function commit(m){st.styleMemory=m;save(true);}
 const explicit=q=>/^(?:请你|请|你|帮我|麻烦你|我希望你|我希望|我想让你|可以)*(?:记住|记一下|以后|往后|下次|今后|我喜欢|我更喜欢|我习惯|我不喜欢|我一直|我通常|我平常|我一般|我总是|我经常)/.test(q);
 const temporary=q=>/这次|这一次|今天先|暂时|仅限|这道题|这题|别记|不用记|不要记|不要保存|不许记|忘掉|忘记刚才|假设|如果|举个例子说/.test(q);
 function saveOne(m,text,key,manual=false){
   if(!safeText(text))return false;
   const i=m.items.findIndex(r=>tidy(r.text)===text||key&&r.key===key);
   if(i>=0&&(tidy(m.items[i].text)===text||m.items[i].manual&&!manual))return false;
   if(i>=0)m.items.splice(i,1);
   if(m.items.length>=40){
     const j=m.items.findIndex(x=>!x.manual);
     if(j<0)return false;
     m.items.splice(j,1);
   }
   m.items.push({text,key,manual});m.pending=m.pending.filter(r=>r.key!==key);
   commit(m);toast('记住了 · '+text.slice(0,38));return true;
 }
 function learn(q,suggestion){
   const m=read();if(!m.enabled||!m.auto||typeof q!=='string')return;
   q=tidy(q);if(!safeText(q)||temporary(q))return;
   const raw=q.replace(/^(?:请|帮我|你)*(?:记住|记一下)[：，,: ]*/,'');
   if(!suggestion&&explicit(q)&&!/[?？]|(?:吗|呢)$/.test(q)&&
      /讲|说|回答|例子|复习|解释|喜欢|习惯|称呼|叫我|公式|练习|比喻|学|举例|步骤|重点|理解|听|记住/.test(q)){
     return saveOne(m,raw,'',true);
   }
   if(!suggestion||typeof suggestion!=='object')return;
   const text=tidy(suggestion.text),quote=tidy(suggestion.quote),key=tidy(suggestion.topic);
   if(!safeText(text)||!safeText(key)||key.length>24||quote.length<3||!q.includes(quote)||m.items.some(r=>r.manual&&tidy(r.text)===raw))return;
   if(m.items.some(r=>r.key===key&&r.manual))return;
   if(explicit(q))return saveOne(m,text,key);
   const found=m.pending.find(r=>r.key===key);
   if(found)return saveOne(m,text,key);
   m.pending=[...m.pending,{key}].slice(-24);commit(m);
 }
 function context(){
   const m=read();
   if(!m.enabled)return {};
   return {preferences:m.items.map(r=>r.text),...(m.auto?{learnPreferences:true,topics:[...new Set([...m.items,...m.pending].map(r=>r.key).filter(Boolean))].slice(-24)}:{})};
 }
 function request(q){
   if(/^(?:打开|看看|查看|编辑|修改)?(?:你的|我的)?(?:记忆|记忆设置|学习偏好与记忆|学习偏好)$/.test(q))return {open:true};
   if(/^(?:你)?(?:记住了什么|记得什么|记得我的哪些习惯|对我有什么记忆)$/.test(q)){
     const m=read();return {line:!m.enabled?'当前课程库的记忆已关闭。':m.items.length?'我记得你说过，'+m.items.slice(-3).map(r=>r.text).join('。')+'。':'还没有记下长期偏好。'};
   }
   if(/^(?:请|帮我|你)*(?:记住|记一下)/.test(q)){
     const m=read();
     if(!m.enabled||!m.auto)return {line:'自动记忆已关。可以到记忆设置里手动添加。'};
     if(learn(q))return {line:'记住啦，下次就照这个习惯来。'};
     return {line:'这条没有新增。可以打开记忆设置，检查或修改原来的内容。'};
   }
   return null;
 }
 function open(){
   const m=read();
   show('<div class="materialIntake memoryEditor"><h2>学习偏好与记忆</h2>'+
   '<label><input id="rememberPrefs" type="checkbox"> 回答时参考我的记忆</label>'+
   '<label><input id="autoPrefs" type="checkbox"> 聊天时自动记住习惯</label>'+
   '<p>明确说「以后……」可以直接记住。其他习惯反复出现后再记。每个课程库单独保存，开启后会把记忆提供给当前答疑模型。</p>'+
   '<h3>我希望 Lumo 记住</h3><div id="memoryLines"></div><button type="button" id="addPref" class="link">＋ 添加一条</button>'+
   '<small>最多 40 条，每条 2 到 120 字。请勿填写密钥和私人信息。</small>'+
   '<p id="memoryHint" role="status"></p><div class="foot"><button class="link" id="forgetPrefs">清空文字</button><button id="savePrefs" class="primary">保存</button></div></div>');
   const fields=$('#memoryLines'),enabled=$('#rememberPrefs'),auto=$('#autoPrefs');
   const add=text=>{
     const line=document.createElement('div'),field=document.createElement('textarea'),del=document.createElement('button');
     field.rows=2;field.placeholder='比如，讲物理时先用坐火车的例子，再写公式。';
     field.setAttribute('aria-label','偏好文字');field.value=text;
     del.type='button';del.textContent='删除';del.className='link';
     del.onclick=()=>{line.remove();if(!fields.children.length)add('');syncRows();$('#memoryHint').textContent='保存后生效。'};
     line.append(field,del);fields.append(line);return field;
   };
   const syncRows=()=>{
     fields.querySelector('textarea').id='memTalk';
     $('#addPref').disabled=fields.children.length>=40;
   };
   m.items.length?m.items.forEach(x=>add(x.text)):add('');syncRows();
   $('#addPref').onclick=()=>{add('').focus();syncRows()};
   enabled.checked=m.enabled;auto.checked=m.auto;
   const sync=()=>{auto.disabled=!enabled.checked;};
   enabled.onchange=sync;sync();
   $('#forgetPrefs').onclick=()=>{fields.replaceChildren();add('').focus();syncRows();$('#memoryHint').textContent='保存后会清除本库的记忆。';};
   $('#savePrefs').onclick=async()=>{
     const lines=[...new Set(Array.from(fields.querySelectorAll('textarea')).flatMap(field=>field.value.split('\n')).map(tidy).filter(Boolean))];
     if(lines.length>40||lines.some(x=>!safeText(x))){$('#memoryHint').textContent='请检查内容，每行 2 到 120 字，最多 40 行，避开私人信息和链接。';return;}
     const items=lines.map((text,i)=>m.items.find(x=>tidy(x.text)===text)||{text,key:'',manual:true});
     if(!items.length&&m.items.length&&!await StudyTools.confirm('删除本库的全部文字记忆？','保留课程、学习记录和收藏。'))return;
     if(!fields.isConnected)return;
     if(await StudyTools.change(st,'styleMemory',{...m,items,pending:[],enabled:enabled.checked,auto:auto.checked}))Panels.settings('memory');
   };
 }
 return {learn,request,context,open,read};
})();
