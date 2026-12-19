'use strict';
const Panels=(()=>{
  function sources(){
    if(!reader())return;
    const quiz=st.route==='quiz';
    const evidence=quiz?book.questions.map((q,i)=>{
      const a=u.answers?.[q.id],seen=a?.done||a?.peeked||a?.retryPeeked;
      return `<li><strong>${safe(q.source)}</strong>${seen&&q.evidence&&q.source!==q.evidence?'<p>'+safe(q.evidence)+'</p>':''}</li>`;
    }).join(''):'';
    show(`<h2>${quiz?'题目来源':'单元资料'}</h2>
      <p>${safe(book.title)}</p>${quiz?'<ol>'+evidence+'</ol>':'<p class="dim">'+safe(book.source)+'</p>'}
      ${quiz?'':act('outline','查看章节与资料','link')+(Vaults.personal()?act('originals:'+book.id,'原件目录','link'):'')}`);
    panel.classList.add('sourceInfo');
  }
  function favorites(){
    const same=panel.open&&panel.classList.contains('favoritesView');
    const prior=same?$('#savedFind')?.value:'';
    const pos=same?$('#savedList')?.scrollTop:0;
    const starred=books.flatMap(b=>b.sections.filter(s=>st.units[b.id]?.stars?.includes(s.id))
      .map(s=>row('starGo:'+b.id+':'+s.id,s.title,b.subject+' · '+b.title,'star')));
    const notes=Memo.entries(books,st,Tutor.notesFor),marks=Marks.favorites();
    const rows=[notes.length?row('memoList','讲解便签',notes.length+' 张','book'):'',
      ...starred,...marks,Archives.has()?row('archives','旧版学习记录','','history'):''].join('');
    show(`<h2>收藏</h2>${rows?'<input type="search" id="savedFind" placeholder="搜索收藏" aria-label="搜索收藏"><div id="savedList">'+rows+'</div><p hidden id="noSaved">没有匹配的收藏。</p>':'<div class="emptySaved">'+icon('star')+'<p>还没有收藏</p><small>点章节旁的星标，或划选一句话保存重点。</small></div>'}`);
    panel.classList.add('favoritesView');
    if(!rows)return;
    const field=$('#savedFind'),list=$('#savedList');
    for(const button of list.querySelectorAll('.unmark')){
      button.title='移除标记';button.setAttribute('aria-label',button.title);button.innerHTML=icon('close');
    }
    field.value=prior||'';
    field.oninput=()=>{
      const text=field.value.trim().toLowerCase();
      let count=0,marks=0;
      for(const item of list.querySelectorAll(':scope > button,:scope > .markedQuote')){
        item.hidden=!item.textContent.toLowerCase().includes(text);
        if(!item.hidden){count++;if(item.matches('.markedQuote'))marks++;}
      }
      if(list.querySelector('h3'))list.querySelector('h3').hidden=!marks;
      $('#noSaved').hidden=!!count;
    };
    field.oninput();list.scrollTop=pos||0;
  }
  const tabs=[['study','学习','book'],['look','阅读','type'],['voice','模型与语音','speaker'],['files','课程库与备份','library'],['keys','快捷键','settings']];
  // The panel element is shared by workspace pages and modal sheets.
  // Track the initiating settings row, not dialog.close events during remounts.
  let origin=null;
  function remember(button){
    if(button.closest('#sidebar')){origin=null;return;}
    if(!button.closest('.preferences .prefContent')||/^(providerPortal|voiceSample|sampleStop|welcomeTour)(:|$)/.test(button.dataset.act))return;
    origin={tab:panel.dataset.settingsTab,action:button.dataset.act,top:$('.prefContent').scrollTop,page:panel.scrollTop};
  }
  function parentTab(){
    if(!panel.open)origin=null;
    return origin?.tab;
  }
  function returnToPrefs(){
    const tab=parentTab();
    if(!tab||panel.classList.contains('settingsView'))return false;
    settings(tab);
    return true;
  }
  function dismiss(){
    if(!returnToPrefs()){origin=null;panel.close();}
  }
  function backToSettings(tab){
    const close=panel.querySelector(':scope > .close');
    if(!close||panel.querySelector('[data-act^=settings]'))return;
    close.insertAdjacentHTML('afterend',act('settings:'+tab,'‹　设置','backSettings'));
  }
  const palettes=[['luma','Lumo 蓝'],['ink','墨青'],['stone','石墨'],['sky','雾蓝']];
  function palette(id){
    const key=palettes.some(([k])=>k===id)?id:'luma';
    document.documentElement.dataset.palette=key;
    return key;
  }
  function typeface(face){
    return document.documentElement.dataset.typeface=face==='song'?'song':'ping';
  }
  function facePicker(){
    return '<fieldset class="swatches typefaces"><legend>正文与解析</legend>'+
      [['ping','苹方'],['song','宋体']].map(([id,label])=>
        `<button data-face="${id}" aria-pressed="${document.documentElement.dataset.typeface===id}">${label}</button>`
      ).join('')+'</fieldset>';
  }
  function swatches(){
    return '<fieldset class="swatches"><legend>界面配色</legend>'+palettes.map(([key,title])=>
      `<button data-swatch="${key}" aria-pressed="${document.documentElement.dataset.palette===key}"><i aria-hidden="true"></i>${title}</button>`).join('')+'</fieldset>';
  }
  function settings(tab='study'){
    if(!tabs.some(([id])=>tab===id))tab='study';
    const back=parentTab()===tab?origin:null;
    origin=null;
    const toggle=(id,title)=>`<label class="settingSwitch">${title}<input type="checkbox" role="switch" id="${id}" ${(['speakMorning','autoVariant'].includes(id)?st[id]!==false:st[id])?'checked':''}></label>`;
    const sections={
      study:(globalThis.LumaLanguage?.picker()||'')+row('welcomeTour','初次见面','修改称呼或再看导入教程','lumaFace')+row('planPrefs','学习时间与考试日期','每天学多久，各科何时考试')+row('studio','课程设置','调整难度、顺序和版本')+toggle('sound','单元完成提示音')+
       toggle('autoVariant','重练时自动出变式题')+'<p class="dim">每组最多一道。将原题、解析和课文摘句发给文字模型，出题和验题各调用一次，计入答疑预算。</p>',
      look:swatches()+facePicker()+row('readingPrefs','阅读辅助','行聚焦、行距与字距')+row('buddies','侧边栏小人',Keepsakes.friends().find(x=>x.id===st.buddy)?.name||'每天轮换')+row('wardrobe','装扮收藏','连续学习 · 配饰和小人')+row('looks','Lumo 的配饰',st.outfit==null?'随课随机':st.outfit===-2?'每天换一个':costumes[outfit()][0]),
      voice:CloudVoice.providerRow(row('aiSettings','文字模型与预算',Tutor.provider()+' · '+(Tutor.enabled('chat')||Tutor.enabled('plan')?'用量与授权':'未启用')),Tutor.provider()==='DeepSeek'?'deepseek':null,'DeepSeek')+CloudVoice.controls()+row('recognition','AI 识别','可选 · 听写、图片、扫描 PDF 和手写答案')+row('memory','学习偏好与记忆','查看、改写或清除记忆')+row('studySkills','学习技能','排课、复盘和答疑')+
        toggle('speakMorning','自动播报晨间复盘')+toggle('autoMic','点 Lumo 直接开麦')+'<p class="dim">启用答疑后可用。本机转写，说完自动发送。播放时暂停收音，按空格可打断提问。</p>',
      files:row('vaults','切换课程库',Vaults.title())+row('backups','备份与恢复','iCloud 云盘或自选文件夹')+'<p class="dim">学习记录保存在这台 Mac 上。</p>',
      keys:[['切换课程库','⌘ K'],['Lumo','⌘ T'],['课程目录','⌘ L'],['单元详情','⌘ J'],['文字答疑','D 然后 Z'],['打断讲解或朗读并开麦提问','空格'],['书写工具','⌘ B'],['撤销笔迹','⌘ Z'],['打开资料','⌘ O'],['默认大小','⌘ 0'],['选答案','数字键'],['提交当前题','回车'],['退出练习','Esc']].map(([a,b])=>'<div class="settingSwitch">'+a+'<kbd>'+b+'</kbd></div>').join('')
    };
    show(`<h2>设置</h2><div class="preferences"><nav aria-label="设置类别">${tabs.map(([id,name,shape])=>`<button data-pref="${id}" aria-pressed="${id===tab}">${icon(shape)}${name}</button>`).join('')}</nav><div class="prefContent">${tabs.map(([id])=>`<section data-pane="${id}" ${tab===id?'':'hidden'}>${sections[id]}</section>`).join('')}</div></div>`);
    panel.querySelector('.backSettings')?.remove();
    panel.classList.add('settingsView');panel.dataset.settingsTab=tab;
    const fonts=$$('[data-face]');
    for(const option of fonts)option.onclick=()=>{
      const reading=reader()&&page.querySelector('article');
      if(reading){Drawing.end();snapshot();}
      st.typeface=typeface(option.dataset.face);
      for(const b of fonts)b.setAttribute('aria-pressed',String(b===option));
      if(reading){restore();Drawing.paint();progress();}
      save(true);
    };
    const colors=$$('[data-swatch]');
    for(const option of colors)option.onclick=()=>{
      st.palette=palette(option.dataset.swatch);
      for(const b of colors)b.setAttribute('aria-pressed',String(b===option));
      save(true);
    };
    $('#voiceMode').onchange=async e=>{
      const field=e.target;field.disabled=true;CloudVoice.stopSample();
      try{
        await host('voiceMode',{mode:field.value});await CloudVoice.refresh();
        if(field.isConnected&&panel.open){settings('voice');$('#voiceMode').focus();}
      }catch(err){failure(err);}
    };
    const buttons=$$('[data-pref]');
    for(const b of buttons)b.onclick=()=>{
      CloudVoice.stopSample();
      for(const t of buttons)t.setAttribute('aria-pressed',String(t===b));
      for(const section of $$('[data-pane]'))section.hidden=section.dataset.pane!==b.dataset.pref;
      panel.dataset.settingsTab=b.dataset.pref;$('.prefContent').scrollTop=0;
    };
    for(const name of ['sound','autoMic','speakMorning','autoVariant'])$('#'+name).onchange=e=>{st[name]=e.target.checked;save(true);};
    if(back){
      const target=Array.from(panel.querySelectorAll('.prefContent [data-act]')).find(el=>el.dataset.act===back.action);
      (target||buttons.find(el=>el.dataset.pref===tab))?.focus({preventScroll:true});
      $('.prefContent').scrollTop=back.top;panel.scrollTop=back.page;
    }
  }
  return {remember,parentTab,returnToPrefs,dismiss,typeface,palette,settings,backToSettings,favorites,sources};
})();
