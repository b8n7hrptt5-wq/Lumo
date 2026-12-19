'use strict';
const SourceLibrary = (() => {
  const unitViews=new WeakMap(),originalViews=new WeakMap();
  const collate=new Intl.Collator('zh-Hans',{numeric:true});
  const normalize=s=>s.normalize('NFKC').toLowerCase().replace(/\s+/g,'');
  const option=value=>`<option value="${safe(value)}">${safe(value)}</option>`;
  const select=(name,label,values)=>`<select aria-label="${label}" name="${name}"><option value="">全部${label}</option>${values.map(option).join('')}</select>`;

  const termsFor=text=>text.trim().split(/\s+/).map(normalize).filter(Boolean);
  const unitRow=b=>`<div class="sourceUnit"${b.id===st.current?' aria-current="true"':''}>
    ${row('switch:'+b.id,b.title,b.subject+' · '+b.sections.length+' 节 · '+b.questions.length+' 道练习','book')}
    <button class="link courseInfo" aria-label="${safe(b.title)}的单元详情和来源" title="单元详情与来源" data-act="outline:${b.id}">ⓘ</button>
  </div>`;
  const unitSearch=()=>`<div class="sourceUnitFilters">
      <input id="vaultSearch" type="search" placeholder="搜索单元、小节或来源" aria-label="搜索课程库" autocomplete="off">
      <select id="sourceUnitSubject" aria-label="按学科筛选"><option value="">全部学科</option>${[...new Set(books.map(b=>b.subject))].map(option).join('')}</select>
      <button id="unitClear">重置</button></div>`;
  function bindUnits(list,status,subject,unitsY){
    const el=$('#vaultSearch'),picker=$('#sourceUnitSubject'),reset=$('#unitClear');
    const rows=books.map(b=>[b,normalize([b.subject,b.volume,b.title,b.source,...b.sections.map(s=>s.title)].join(' '))]);
    const prior=unitsY!==null?unitViews.get(books):null;
    const positions=prior?.positions||new Map();
    let key;
    el.value=prior?.query||subject;
    picker.value=prior?.subject||'';
    function draw(){
      if(key!==undefined)positions.set(key,list.scrollTop);
      key=JSON.stringify([el.value,picker.value]);
      unitViews.set(books,{query:el.value,subject:picker.value,positions});
      const terms=termsFor(el.value);
      const matches=rows.filter(([b,s])=>(!picker.value||picker.value===b.subject)&&terms.every(t=>s.includes(t)));
      status.textContent=matches.length===books.length?'共 '+books.length+' 个单元':matches.length+' / '+books.length+' 个单元';
      list.innerHTML=matches.map(([b])=>unitRow(b)).join('')||
        '<p>'+(books.length?'没有匹配的单元。':'打开资料后会显示在这里。')+'</p>';
      list.scrollTop=positions.get(key)||0;
      reset.disabled=!picker.value&&!el.value;
    }
    el.oninput=picker.onchange=draw;
    reset.onclick=()=>{picker.value=el.value='';draw();el.focus();};
    draw();
    if(prior)list.scrollTop=unitsY;
    el.focus({preventScroll:true});
  }
  function ownCourses(subject,unitsY){
    show('<section id="sourceLibrary"><div class="sourceHead"><h2>'+safe(Vaults.title())+' · 资料库</h2></div>'+
       '<section id="sourceUnits">'+unitSearch()+'<div class="sourceList" aria-label="学习单元"></div><small role="status"></small></section>'+
       '<div class="sourceFooter">'+act('studio','课程设置')+act('import','打开资料')+'</div></section>');
    panel.classList.add('sourceDialog');
    bindUnits(panel.querySelector('.sourceList'),panel.querySelector('#sourceUnits [role=status]'),subject,unitsY);
  }
  async function open(subject='',unitsY=null){
    if(!Vaults.personal())return ownCourses(subject,unitsY);
    const prior=unitsY!==null?originalViews.get(books):null;
    let initial=subject||prior?.subject||'', backTo=prior?.y||0;
    if(!prior)originalViews.delete(books);
    show(`<section id="sourceLibrary">
      <div class="sourceHead"><h2>资料库</h2>
      <div class="sourceTabs">
        <button aria-pressed="true">桌面原件</button><button aria-pressed="false">学习单元</button>
      </div></div>
      <section id="sourceOriginals">
        <input type="search" autocomplete="off" aria-label="搜索原件" placeholder="搜索文件名、年份或专题">
        <div class="sourceFilters">${select('subject','学科',[])}${select('pack','资料包',[])}${select('kind','类型',[])}
          <button class="link" id="sourceClear">重置</button>
        </div>
        <small id="sourceNotice" role="alert"></small>
        <div class="sourceCount"><small role="status">正在读取文件目录…</small><button class="link" id="sourceReload">刷新</button></div>
        <div class="sourceList" aria-label="文件列表"></div>
        <small>点击文件在 Finder 中定位。分类按文件名和目录整理，未核验真题身份。</small>
      </section>
      <section id="sourceUnits" hidden>
        ${unitSearch()}<div class="sourceList" aria-label="学习单元"></div><small role="status"></small>
      </section>
      <div class="sourceFooter">${act('folder','打开数据文件夹')}${act('import','打开资料…')}</div>
    </section>`);
    panel.classList.add('sourceDialog');
    const root=$('#sourceLibrary');
    const by=s=>root.querySelector(s);
    const results=by('#sourceOriginals .sourceList'),search=by('input'),notice=by('#sourceNotice');
    const filters=Array.from(root.querySelectorAll('select')).filter(f=>f.name);
    if(prior)search.value=prior.query;
    const reload=by('#sourceReload'),count=by('[role=status]');
    let index=[],loaded=false,unitReady=false;
    function remember(){
      if(!loaded||!root.isConnected)return;
      originalViews.set(books,{query:search.value,y:results.scrollTop,...Object.fromEntries(filters.map(f=>[f.name,f.value]))});
    }
    results.onscroll=()=>{if(!by('#sourceOriginals').hidden)remember();};
    const tabs=root.querySelectorAll('.sourceTabs button');
    tabs.forEach((item,i)=>item.onclick=()=>{
      if(!by('#sourceOriginals').hidden)remember();
      tabs.forEach(b=>b.setAttribute('aria-pressed',b===item));
      by('#sourceOriginals').hidden=i!==0;
      by('#sourceUnits').hidden=i!==1;
      if(i===0){
        search.focus();
        if(!loaded&&!reload.disabled)scan();
      }else{
        if(!unitReady){
          bindUnits(by('#sourceUnits .sourceList'),by('#sourceUnits [role=status]'),'',unitsY);
          unitReady=true;
        }else $('#vaultSearch').focus({preventScroll:true});
      }
    });
    function draw(y=0){
      const terms=termsFor(search.value);
      const filtered=index.filter(f=>filters.every(s=>!s.value||f[s.name]===s.value)&&terms.every(t=>f.terms.includes(t)));
      const n=filtered.length;
      count.textContent=loaded?(n===index.length?`共 ${n} 个文件`:`${n} / ${index.length} 个文件`):'正在读取文件目录…';
      results.innerHTML=filtered.map(f=>`<button class="sourceItem" data-source="${safe(f.id)}" title="${safe(f.name)}">
        <span><span class="sourceName">${safe(f.name)}</span><small>${safe(f.subject)}　·　${safe(f.kind)}　·　${safe(f.pack)}</small></span>
        <span class="sourceLocate" aria-hidden="true">↗</span></button>`).join('')||
        (loaded?`<p>${index.length?'没有匹配的原件，请换个关键词或重置筛选。':'未找到原件。请确认桌面资料包的位置。'}</p>`:'');
      results.scrollTop=typeof y==='number'?y:0;
      remember();
    }
    results.onclick=async e=>{
      const target=e.target.closest('[data-source]');
      if(!target)return;
      try{await host('sourceReveal',{id:target.dataset.source});}
      catch{notice.textContent='无法定位原件，请刷新目录后再试。';}
    };
    const scan=async()=>{
      const restore=loaded?results.scrollTop:backTo;
      const preserve=loaded?null:prior;
      reload.disabled=true;
      notice.textContent='';index=[];loaded=false;draw();
      try{
        const data=await host('sourceIndex');
        if(!root.isConnected)return;
        notice.textContent=data.warnings.join(' ');
        index=data.files.map(f=>({...f,terms:normalize([f.name,f.kind,f.subject,f.pack].join(' '))}));
        // The host enumerates supported folders. Do not ship a second list
        // of subject names or personal package names in the shared reader.
        const values=key=>Array.from(new Set(index.map(f=>f[key])));
        const subjects=values('subject'),packages=values('pack');
        index.sort((a,b)=>subjects.indexOf(a.subject)-subjects.indexOf(b.subject)||packages.indexOf(a.pack)-packages.indexOf(b.pack)||collate.compare(a.name,b.name));
        for(const picker of filters){
          const options=values(picker.name);
          const saved=picker.name==='subject'&&initial?initial:preserve?.[picker.name]||picker.value;
          picker.innerHTML='<option value="">全部'+safe(picker.getAttribute('aria-label'))+'</option>'+options.map(option).join('');
          if(options.includes(saved))picker.value=saved;
        }
        initial='';
      }catch{notice.textContent='目录未读取成功，请检查桌面访问权限。';}
      finally{loaded=true;reload.disabled=false;draw(restore);backTo=0;}
    };
    by('#sourceClear').onclick=()=>{initial='';filters.forEach(s=>s.value='');search.value='';draw();search.focus();};
    reload.onclick=scan;
    search.oninput=draw;
    filters.forEach(f=>f.onchange=draw);
    if(unitsY!==null){
      tabs[1].click();
    }else{
      search.focus();
      await scan();
    }
  }
  return {show:open};
})();
