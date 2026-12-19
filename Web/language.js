'use strict';
// Translate exact interface labels only. Keep the source alongside each live label
// so changing languages never requires a page reload or rewriting study state.
window.LumaLanguage=(()=>{
  const words=window.lumaWords||{}, languages=[['zh-Hans','简体中文'],['zh-Hant','繁體中文'],['en','English'],['ja','日本語']];
  let code='zh-Hans';
  const cache=new WeakMap();
  const scope='.noMistakes,.mistakeConfirm,.mistakePage>h2,.mistakeItems>p,.examBar,#examMatches,.examIntro>h1,.examIntro>h2,.examIntro>p,#examResults>h2,#examResults>p,button,label,legend,kbd,summary,option,nav,.preferences,.meetStep,.materialIntake,#draftBatch,#generator,#edition,.emptySaved,.foot,.bar,#toast,#panel>h2,#panel>p,#panel>small,.languageRow,.agentHandoff,.incomingPack';
  const skip='.examItem>span,.examPaper,.examResultTitle,.examIntro:has(#examStart)>h1,.opt,[data-ans],.studyContent,.classParagraph,script,style,pre,textarea,code,[contenteditable=true],[translate=no],.prose,.sub,.draftResult,.draftArchive,.batchResult,.batchUnit,.manuscriptPages,.row[data-act^="starGo:"],.row[data-act^="vault:"],.railVault,.marks,.noteBody,[data-section],.question,.stem,.answerText';
  function label(node,attr,original){
    if(!original)return;
    const stored=cache.get(node)||{};
    const source=stored[attr]?.last===original?stored[attr].source:original;
    const key=source.trim();
    let translated=key;
    if(Object.hasOwn(words['zh-Hans']||{},key)){
      translated=words[code]?.[key]||key;
    }else if(node.parentElement?.matches('.lessonCount,#examMatches')){
      translated=key.replace(/份试卷|条记录|节已生成/g,s=>words[code]?.[s]||s);
    }else if(node.parentElement?.id==='meetTitle'&&key.endsWith('想怎么一起学？')){
      translated=key.replace('想怎么一起学？',words[code]?.['想怎么一起学？']||'想怎么一起学？');
    }else return;
    const last=source.replace(key,()=>translated);
    stored[attr]={source,last};cache.set(node,stored);
    if(last===original)return;
    if(attr==='text'){
      const el=node.parentElement;
      if(el?.tagName==='OPTION'&&!el.hasAttribute('value'))el.value=el.value;
      node.data=last;
    }else node.setAttribute(attr,last);
  }
  function visit(node){
    if(node.nodeType===3){
      const el=node.parentElement;
      if(el?.closest(scope)&&!el.closest(skip))label(node,'text',node.data);
      return;
    }
    if(node.nodeType!==1||node.matches(skip))return;
    for(const name of ['title','aria-label','placeholder'])label(node,name,node.getAttribute(name));
    for(const child of node.childNodes)visit(child);
  }
  const observer=new MutationObserver(changes=>{
    for(const m of changes){
      if(m.type==='childList'){for(const node of m.addedNodes)if(node.isConnected)visit(node)}
      else if(m.type==='attributes')label(m.target,m.attributeName,m.target.getAttribute(m.attributeName));
      else visit(m.target);
    }
  });
  function set(id){
    if(!languages.some(([k])=>k===id))return;
    observer.disconnect();
    code=id;document.documentElement.lang=id;
    visit(document.body);
    for(const select of document.querySelectorAll('[data-ui-language]'))select.value=id;
    if(code!=='zh-Hans')observer.observe(document.body,{childList:true,subtree:true,characterData:true,attributeFilter:['aria-label','placeholder','title']});
  }
  function picker(){
    return '<label class="languageRow"><span>界面语言</span><select data-ui-language>'+languages.map(([key,name])=>
      '<option value="'+key+'" lang="'+key+'" '+(key===code?'selected':'')+'>'+name+'</option>').join('')+'</select></label>';
  }
  document.addEventListener('change',async e=>{
    if(!e.target.matches('[data-ui-language]'))return;
    const old=code;
    try{set(await host('interfaceLanguage',{code:e.target.value}))}
    catch{set(old);toast('无法保存界面语言。')}
  });
  set(window.lumaInitialLanguage||'zh-Hans');
  return {set,picker,get code(){return code}};
})();
