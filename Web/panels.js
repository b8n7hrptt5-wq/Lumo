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
      .map(s=>({b,s})));
    const notes=Memo.entries(books,st,Tutor.notesFor),marks=Marks.favorites();
    const rows=[notes.length?row('memoList','讲解便签',notes.length+' 张','book'):'',
      ...notes.map(({b,s,note},i)=>'<div class="savedEntry">'+act('memoItem:'+i,'<span>'+safe(note.text)+'<small>'+safe(b.subject+' · '+b.title+' / '+s.title)+'</small></span>','row')+'<button class="dangerLink link" data-remove-note="'+i+'">删除</button></div>'),
      ...starred.map(({b,s},i)=>'<div class="savedEntry">'+row('starGo:'+b.id+':'+s.id,s.title,b.subject+' · '+b.title,'star')+'<button class="link" data-unstar="'+i+'">取消收藏</button></div>'),...marks,Archives.has()?row('archives','旧版学习记录','','history'):''].join('');
    show(`<h2>收藏</h2>${rows?'<input type="search" id="savedFind" placeholder="搜索收藏" aria-label="搜索收藏"><div id="savedList">'+rows+'</div><p hidden id="noSaved">没有匹配的收藏。</p>':'<div class="emptySaved">'+icon('star')+'<p>还没有收藏</p><small>点章节旁的星标，或划选一句话保存重点。</small></div>'}`);
    panel.classList.add('favoritesView');
    if(!rows)return;
    const field=$('#savedFind'),list=$('#savedList');
    for(const button of list.querySelectorAll('.unmark')){
      button.title='移除标记';button.setAttribute('aria-label',button.title);button.innerHTML=icon('close');
    }
    list.addEventListener('click',async e=>{
      const t=e.target.closest('button');if(!t)return;
      if(t.dataset.act?.startsWith('memoItem:')){
        e.stopPropagation();
        const {b,s,note}=notes[Number(t.dataset.act.split(':')[1])];
        switchTo(b.id,'book','s-'+s.id);
        const pin=$$('#s-'+s.id+' .notePin').find(p=>p.dataset.anchor===note.anchor);
        if(pin){pin.scrollIntoView({block:'center'});pin.click()}
        return;
      }
      if(t.dataset.unstar!=null){
        const {b,s}=starred[+t.dataset.unstar],unit=st.units[b.id];
        if(await StudyTools.change(unit,'stars',unit.stars.filter(id=>id!==s.id))){
          if(book===b){const star=$('#s-'+s.id+' .star');star?.classList.remove('active');star?.setAttribute('aria-pressed','false')}
          favorites();
        }
      }
      if(t.dataset.removeNote!=null){
        const {b,s,note}=notes[+t.dataset.removeNote];
        if(!await StudyTools.confirm('删除这张讲解便签？',note.text.slice(0,100))||!list.isConnected)return;
        const rec=st.units[b.id],saved=rec.notes[s.id],keep=[saved,...(saved.related||[])].filter(n=>(n.anchor||'h-'+s.id)!==note.anchor);
        const next=keep.length?{...keep[0],related:keep.slice(1)}:undefined;
        if(await StudyTools.change(rec.notes,s.id,next)){if(book===b&&reader())Tutor.markers();favorites()}
      }
    });
    field.value=prior||'';
    field.oninput=()=>{
      const text=field.value.trim().toLowerCase();
      let count=0,marks=0;
      for(const item of list.querySelectorAll(':scope > button,:scope > .savedEntry,:scope > .markedQuote')){
        item.hidden=!item.textContent.toLowerCase().includes(text);
        if(!item.hidden){count++;if(item.matches('.markedQuote'))marks++;}
      }
      if(list.querySelector('h3'))list.querySelector('h3').hidden=!marks;
      $('#noSaved').hidden=!!count;
    };
    field.oninput();list.scrollTop=pos||0;
  }
  const tabs=[['study','学习','book'],['look','阅读','type'],['files','课程与备份','library'],['voice','模型与声音','speaker'],['memory','记忆与隐私','lumaFace'],['keys','快捷键','settings']];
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
      study:(globalThis.LumaLanguage?.picker()||'')+row('welcomeTour','初次见面','修改称呼或再看导入教程','lumaFace')+row('planPrefs','学习时间与考试日期','每天学多久，各科何时考试')+toggle('sound','单元完成提示音')+
       toggle('autoVariant','重练时自动出变式题')+'<p class="dim">每组最多一道。将原题、解析和课文摘句发给文字模型，出题和验题各调用一次，计入答疑预算。</p>',
      look:swatches()+facePicker()+'<div class="typePreview"><small>阅读预览</small><p>车停在站台旁。以车厢为参考系，座位上的书包始终在原处。</p></div>'+'<label class="settingSwitch">触控板反馈<input type="checkbox" role="switch" id="touchFeedback"></label>' +row('readingPrefs','阅读辅助','行聚焦、行距与字距')+row('buddies','侧边栏小人',Keepsakes.friends().find(x=>x.id===st.buddy)?.name||'每天轮换')+row('wardrobe','装扮收藏','连续学习 · 配饰和小人')+row('looks','Lumo 的配饰',st.outfit==null?'随课随机':st.outfit===-2?'每天换一个':costumes[outfit()][0]),
      voice:'<h3>聊天与学习</h3><p class="prefHelp">答疑、出题和讲解共用文字模型。先设置月预算，再选择服务商。</p>'+CloudVoice.providerRow(row('aiSettings','文字模型与预算',Tutor.provider()+' · '+(Tutor.enabled('chat')||Tutor.enabled('plan')?'用量与授权':'未启用')),Tutor.provider()==='DeepSeek'?'deepseek':null,'DeepSeek')+'<h3>朗读与录音</h3>'+CloudVoice.controls()+'<h3>听写与识图</h3>'+CloudVoice.providerRow(row('modelHub','硅基流动','共用密钥、各用途的模型和音色'),'siliconflow','硅基流动'),
      memory:'<h3>学习偏好</h3>'+row('memory','学习偏好与记忆','查看、改写或清除记忆')+row('studySkills','学习技能','排课、复盘和答疑')+
        toggle('speakMorning','自动播报晨间复盘')+toggle('autoMic','点 Lumo 直接开麦')+'<p class="dim">启用答疑后可用。本机转写，说完自动发送。播放时暂停收音，按空格可打断提问。</p>',
      files:row('studio','课程设置','调整单元顺序、隐藏单元或删除学科')+row('vaults','切换课程库',Vaults.title())+row('backups','备份与恢复','iCloud 云盘或自选文件夹')+'<p class="dim">学习记录保存在这台 Mac 上。</p>',
      keys:[['切换课程库','⌘ K'],['Lumo','⌘ T'],['课程目录','⌘ L'],['单元详情','⌘ J'],['文字答疑','D 然后 Z'],['打断讲解或朗读并开麦提问','空格'],['书写工具','⌘ B'],['撤销笔迹','⌘ Z'],['打开资料','⌘ O'],['默认大小','⌘ 0'],['选答案','数字键'],['提交当前题','回车'],['退出练习','Esc']].map(([a,b])=>'<div class="settingSwitch">'+a+'<kbd>'+b+'</kbd></div>').join('')
    };
    show(`<h2>设置</h2><div class="preferences"><nav aria-label="设置类别"><input type="search" id="settingFind" placeholder="搜索设置" aria-label="搜索设置">${tabs.map(([id,name,shape])=>`<button data-pref="${id}" aria-pressed="${id===tab}">${icon(shape)}${name}</button>`).join('')}</nav><div class="prefContent">${tabs.map(([id])=>`<section data-pane="${id}" ${tab===id?'':'hidden'}>${sections[id]}</section>`).join('')}</div></div>`);
    panel.querySelector('.backSettings')?.remove();
    panel.classList.add('settingsView');panel.dataset.settingsTab=tab;
    const touch=$('#touchFeedback');
    touch.disabled=true;
    host('feedbackSetting').then(enabled=>{touch.checked=enabled!==false;touch.disabled=false}).catch(()=>{touch.title='无法读取触控板设置'});
    touch.onchange=async()=>{
      touch.disabled=true;
      try{await host('feedbackSetting',{enabled:touch.checked});if(touch.checked)void host('feedback',{kind:'select'}).catch(()=>{})}
      catch{touch.checked=!touch.checked;touch.title='设置未保存，请重试'}
      finally{touch.disabled=false}
    };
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
    const buttons=Array.from($$('[data-pref]'));
    const query=$('#settingFind');
    const panes=Array.from($$('[data-pane]'));
    const search=()=>{
      const term=query.value.toLowerCase().trim();
      for(const b of buttons){
        const pane=panes.find(p=>p.dataset.pane===b.dataset.pref);
        b.hidden=!!term&&![b.textContent,pane.textContent].join(' ').toLowerCase().includes(term);
      }
      const hit=buttons.find(b=>!b.hidden);
      if(hit&&term)hit.click();
      $('.prefContent').hidden=!hit;
      $('#noSetting').hidden=!!hit;
    };
    $('.prefContent').insertAdjacentHTML('afterend','<p id="noSetting" role="status" hidden>没有匹配的设置，试试“考试”或“声音”。</p>');
    query.oninput=search;
    query.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing)buttons.find(b=>!b.hidden)?.focus()};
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
