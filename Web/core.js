'use strict';
const Core = (() => {
  const text = s => typeof s === 'string' && !!s.trim();
  const id = s => text(s) && /^[a-zA-Z0-9_-]{1,96}$/.test(s) && !Object.hasOwn(Object.prototype,s);
  const strings = list => Array.isArray(list) && list.length && list.every(text);
  function check(ok, error) { if (!ok) throw Error(error); }
  function validPage(p){
    if(!p||![p.page,p.total,p.width,p.height].every(n=>Number.isSafeInteger(n)&&n>0)||
      p.page>p.total||Math.max(p.width,p.height)>2400||typeof p.hasText!=='boolean'||
      typeof p.jpeg!=='string'||p.jpeg.length>3000000||p.jpeg.length%4||
      !/^\/9j\/[A-Za-z0-9+/]*={0,2}$/.test(p.jpeg))return false;
    // Confirm reported geometry before allocating an image for an imported course.
    const bytes=atob(p.jpeg),at=i=>bytes.charCodeAt(i),word=i=>at(i)*256+at(i+1);
    if(word(bytes.length-2)!==0xffd9)return false;
    for(let i=2;i+9<bytes.length;){
      if(at(i)!==255)return false;
      while(at(i)===255)i++;
      const type=at(i++),length=word(i);
      if(length<2||i+length>bytes.length||type===0xda)return false;
      if([0xc0,0xc1,0xc2].includes(type))return length>=8&&word(i+3)===p.height&&word(i+5)===p.width;
      i+=length;
    }
    return false;
  }
  function validateWritten(q){
    // Optional source material must stay absent when unavailable. Never invent
    // an answer or a scoring key, and never infer one from a rubric.
    const allowed=['kind','id','section','source','stem','material','hint','reason','detail','evidence','reference','rubric',
                   'sealed','simulation','quarantine','subtype','type'];
    for(const k of ['subtype','type'])if(q[k]!==undefined)check(['text','written','blank','short','experiment','填空题','问答题','实验题'].includes(q[k]),'书面题型无效。');
    const plain=v=>text(v)&&!/<!|<\?|<\s*\/?\s*[a-z][\w:-]*(?:\s+[^<>]*)?\/?>|\b(?:https?|s?ftp|file|javascript|vbscript|blob):|\bdata:\s*(?:[a-z][a-z0-9.+-]*[;/]|[,;])|!\[[^\]\n]*\]\s*\(|!\[\[|\]\s*\(\s*\/\/|(?:^|\s)\/\/[a-z0-9.-]+\.[a-z]{2,}/iu.test(v);
    check(!Object.hasOwn(q,'options')&&!Object.hasOwn(q,'key'),'书面题不能带选项或单选答案下标。');
    check(Object.keys(q).every(k=>allowed.includes(k)),'书面题含不支持的字段。');
    check(plain(q.source)&&plain(q.stem),'书面题需要完整题干和原题出处，请使用纯文字。');
    for(const key of ['hint','reason','detail','evidence','reference']){
      if(Object.hasOwn(q,key))check(plain(q[key]),'书面题的 '+key+' 应为非空纯文字，缺少原文时请省略该字段。');
    }
    if(Object.hasOwn(q,'rubric'))check(strings(q.rubric)&&q.rubric.every(plain),'书面题评分要点应逐条填写为非空纯文字。');
    if(q.material!==undefined){
      const m=q.material;
      check(m&&Object.keys(m).every(k=>['text','caption','alt','png','note'].includes(k))&&
        [m.text,m.caption,m.alt].every(plain)&&(m.note===undefined||plain(m.note)),'书面题材料缺失或含外部资源。');
    }
  }
  function validate(b) {
    check(b?.version === 1 && text(b.title) && text(b.subject) && text(b.source),'单元缺少标题、学科、出处或版本不受支持。');
    check(Array.isArray(b.sections) && b.sections.length && b.sections.length <= 500 && Array.isArray(b.questions),'请检查正文与练习清单。');
    const ids = new Set();
    for (const s of b.sections) {
      check(id(s?.id) && !ids.has(s.id) && text(s.title) && strings(s.body),'段落缺失、编号不规范或重复。');
      if(s.demo!==undefined){
        const d=s.demo;
        check(d&&Object.keys(d).every(k=>['format','caption','data'].includes(k))&&['sdf','cif','mmcif','glb','xyz','pdb','obj','stl','gif','webp','mp4','mov','m4v','webm'].includes(d.format)&&text(d.caption)&&d.caption.length<=160&&text(d.data)&&d.data.length<=5592408&&d.data.length%4===0&&/^[A-Za-z0-9+/]+={0,2}$/.test(d.data),'请检查教学演示的格式、说明和文件大小。');
      }
      if (s.originalPage!==undefined)check(validPage(s.originalPage),'PDF 原页的图片或尺寸不完整，请重新导入。');
      if (s.references!==undefined)check(strings(s.references),'小节出处须为非空文字列表。');
      if (s.table) check(Array.isArray(s.table) && s.table.length && s.table.every(row=>strings(row) && row.length===s.table[0].length),'表格列数或内容有误。');
      if (s.after) check(strings(s.after),'段落末尾格式有误。');
      check(!s.model || ['oxygen','levels','motion','trace','refs'].includes(s.model),'此版本暂不能呈现资料中的模型。');
      ids.add(s.id);
    }
    const keys = new Set();
    for (const q of b.questions) {
      check(id(q?.id) && !keys.has(q.id) && ids.has(q.section),'题目编号无效、重复或找不到对应小节。');
      if(q.kind==='written'){
        validateWritten(q);
      }else{
        check([q.source,q.evidence,q.stem,q.hint,q.reason,q.detail].every(text),'题目编号、依据、提示、解析或回读位置不完整。');
        check(strings(q.options) && q.options.length >= 2 && q.options.length <= 9 && new Set(q.options).size === q.options.length &&
          Number.isInteger(q.key) && q.key >= 0 && q.key < q.options.length,'选项重复、缺失或答案越界。');
      }
      check(!q.sealed && !q.simulation && !q.quarantine,'不能导入封存、模拟或隔离的题。');
      if (q.material !== undefined) {
        const m=q.material;
        check(m && [m.text,m.caption,m.alt,m.png].every(text) && m.png.length<3000000 &&
          /^iVBORw0KGgo[A-Za-z0-9+/]+={0,2}$/.test(m.png),'共用材料或 PNG 题图不完整。');
      }
      keys.add(q.id);
    }
    return b;
  }
  // Accept a safe text subset only. HTML, scripts and remote resources are never executed.
  function markdown(name, source) {
    const raw = source.replace(/\r\n?/g,'\n').trim();
    check(raw.length < 500000,'文字过长，请分单元导入。');
    check(!/!\[.*?\]\(|<img\b|!\[\[/.test(raw),'这份资料含外部图片。当前文字导入会丢图，暂未导入。');
    let title=name, sections=[], section;
    const subjects=['信息技术','物理','化学','生物','政治','历史','地理','数学','英语','语文'];
    const metadata=raw.match(/^(?:#\s+[^\n]+\n+)?(?:学科|科目|subject)\s*[:：]\s*([^\n]{1,60})(?:\n|$)/i);
    const subject=metadata?.[1]?.trim()||subjects.find(s=>name.includes(s)||raw.slice(0,80).includes(s)) || '自选资料';
    function next(heading) {
      if (section && !section.body.length) sections.pop();
      section = {id:'p'+(sections.length+1),title:heading,body:[]};
      sections.push(section);
    }
    const content=metadata?raw.replace(/^(#\s+[^\n]+\n+)?(?:学科|科目|subject)\s*[:：]\s*[^\n]+(?:\n|$)/i,'$1'):raw;
    for (let line of content.split('\n')) {
      line = line.trim();
      if (!line || /^---+$/.test(line)) continue;
      if (/^#\s+/.test(line) && !section) { title=line.slice(1).trim(); next('正文'); }
      else if (/^#{1,6}\s+/.test(line)) next(line.replace(/^#+\s+/,''));
      else {
        if (!section) next('正文');
        section.body.push(line);
      }
    }
    if (section && !section.body.length) sections.pop();
    // Preserve uncertain pages intact until their text has been reviewed.
    const divided=[];
    for(const sec of sections){
      if(sec.body.some(t=>/【需对照原件】|〔原件(?:图形|公式)〕/.test(t)) || (sec.body.length<=100 && sec.body.join('').length<=7000)){
        divided.push(sec);continue;
      }
      let block=[],size=0,part=1;
      const flush=()=>{if(block.length)divided.push({title:sec.title+' · '+part++,body:block});block=[];size=0;};
      for(let line of sec.body){
        if(size+line.length>6400||block.length>=90)flush();
        while(line.length>6400){
          let end=Math.max(...['。','！','？','；','. '].map(c=>line.lastIndexOf(c,6399)))+1;
          if(end<3000)end=/[\uD800-\uDBFF]/.test(line[6399])?6399:6400;
          block.push(line.slice(0,end));flush();line=line.slice(end);
        }
        block.push(line);size+=line.length;
      }
      flush();
    }
    sections=divided.map((s,i)=>({...s,id:'p'+(i+1)}));
    return {version:1,title,subject,source:name+' · 本地文本导入',sections,questions:[]};
  }
  function parse(file) {
    check(id(file?.id) && text(file.raw),'没有可读内容。');
    const raw=file.raw.replace(/^\uFEFF/,'');
    const b = file.ext==='json' ? JSON.parse(raw) : markdown(file.name,raw);
    validate(b);
    return {...b,id:file.id,slot:file.slot};
  }
  function fresh() {return {version:1,route:'start',units:{},days:{},zoom:100,sound:true};}
  function profile(saved) {
    if (!saved) return fresh();
    // WKScriptMessageHandlerWithReply can intern empty NSDictionary/NSArray
    // instances. JSON is a tree. Recreate it before any mutable defaults are used.
    saved=JSON.parse(JSON.stringify(saved));
    const dictionary=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
    check(saved.version===1&&dictionary(saved.units)&&dictionary(saved.days)&&['start','book','quiz','end'].includes(saved.route),'学习记录版本异常，未覆盖原件。');
    check(Object.entries(saved.units).every(([key,rec])=>id(key)&&dictionary(rec))&&
      Object.values(saved.days).every(dictionary),'学习记录损坏，未覆盖原件。');
    // Older sessions could have saved matching copies of a day in units
    // or a unit in days. Only drop an exact mirror with an unambiguous shape.
    for(const key of Object.keys(saved.days)){
      const row=saved.days[key];
      if(!Object.hasOwn(saved.units,key)||JSON.stringify(row)!==JSON.stringify(saved.units[key]))continue;
      const date=/^\d{4}-\d\d-\d\d$/.test(key);
      if(date&&!('answers' in row)&&('submits' in row||'opened' in row||'seconds' in row))delete saved.units[key];
      else if(!date&&dictionary(row.answers)&&dictionary(row.positions))delete saved.days[key];
    }
    saved.zoom=Number.isFinite(saved.zoom)?Math.max(65,Math.min(210,Math.round(saved.zoom))):100;
    if(!Array.isArray(saved.face)||saved.face.length!==2||!saved.face.every(Number.isFinite))delete saved.face;
    if(typeof saved.sound!=='boolean')saved.sound=true;
    return saved;
  }
  function unit(st, key) {
    const rec=st.units[key]??={};
    // Older profiles may predate quiz positions, saved model states or separate drawing layers.
    rec.answers??={};rec.positions??={};rec.stars??=[];rec.models??={};
    rec.ink??={};rec.ink.book??=[];rec.ink.quiz??=[];
    return rec;
  }
  // A location is a bookmark, never evidence of a finished lesson.
  function sections(b,rec={}){
    const rows=b.sections.map(s=>({s,total:0,answered:0,open:null}));
    const byId=new Map(rows.map(r=>[r.s.id,r]));
    for(const q of b.questions){
      const r=byId.get(q.section);
      if(!r)continue;
      const a=rec.answers?.[q.id];
      r.total++;
      if(a?.done&&!a.skipped&&!a.flagged&&!q.flagged&&a.first&&
         (q.kind==='written'?a.first.paper===true||!!a.first.text?.trim():Number.isInteger(a.first.pick)))r.answered++;
      else if(!a?.done&&!a?.flagged&&!q.flagged)r.open??=q;
    }
    for(const r of rows){
      const marked=rec.confirmedSections?.[r.s.id];
      r.manual=typeof marked==='string'&&/^\d{4}-\d\d-\d\d$/.test(marked);
      r.done=!!rec.completed||r.manual||r.total>0&&r.answered===r.total;
    }
    return rows;
  }
  function nextSection(b,rec){
    return sections(b,rec).find(r=>!r.done)?.s;
  }
  function resumePath(b,rec={},allow=()=>true){
    const row=sections(b,rec).find(r=>!r.done&&allow(r.s));
    if(!row&&b.sections.some(s=>!allow(s))){
      const first=b.sections.find(allow);
      if(first)return [b.id,'book','s-'+first.id];
    }
    if(!row)return [b.id,'book'];
    const pos=rec.positions?.book;
    if(rec.route==='quiz'&&row.open&&(row.answered||rec.answers?.[row.open.id]?.first))return [b.id,'quiz','q-'+row.open.id];
    if(pos?.section===row.s.id&&!pos.atEnd||!pos?.section&&!pos?.y&&row.s===b.sections[0])return [b.id,'book'];
    return [b.id,'book','s-'+row.s.id];
  }
  function finishIfReady(b,rec,date){
    if(rec.completed||!b.sections.length||nextSection(b,rec))return false;
    rec.completed=date;
    delete rec.revision;
    return true;
  }
  function enter(st, books, today) {
    // Older versions required a separate chapter button after the last submission.
    for(const b of books){
      const u=st.units[b.id];
      if(!u||u.completed||u.revision||!b.questions?.length)continue;
      const dates=b.questions.map(q=>u.answers?.[q.id]?.firstDay).filter(d=>typeof d==='string'&&/^\d{4}-\d\d-\d\d$/.test(d)&&d<=today);
      if(dates.length===b.questions.length)finishIfReady(b,u,dates.sort().at(-1));
    }
    const last=books.find(b=>b.id===st.current);
    if (!last) { st.current=books[0]?.id; st.route='start'; st.resume='book'; }
    if (!st.current) return;
    const rec=unit(st,st.current);
    if (!(last||books[0])?.questions.length) {
      if(st.route==='quiz')st.route='book';
      if(st.resume==='quiz')st.resume='book';
      if(rec.route==='quiz')rec.route='book';
      rec.returning=false;
    }
    // Copy the old global resume route before navigating elsewhere from the welcome page.
    if(last){
      if(st.route==='book'||st.route==='quiz')rec.route=st.route;
      else if(st.route==='start'&&st.resume==='quiz')rec.route='quiz';
    }
    if (st.day!==today) {
      if(st.route!=='start')st.resume=st.route;
      st.route='start'; st.day=today;
    }
    return rec;
  }
  function answer(a, action, q, value) {
    if(action==='flag'){
      if(a.flagged)delete a.flagged;
      else{a.flagged=true;delete a.makeup;}
      return true;
    }
    if(a.done||a.flagged)return false;
    // Both formats use peeked for the first attempt only. A voluntary look
    // after an incorrect first submission belongs to the pending retry.
    if(action==='peek'){
      if(!a.first)a.peeked=true;
      else if(q.kind!=='written')a.retryPeeked=true;
      return true;
    }
    if(q.kind==='written')return false;
    const valid=v=>Number.isInteger(v)&&v>=0&&v<q.options.length;
    if(action==='choose'){
      if(!valid(value))return false;
      a.pick=value;return true;
    }
    if(action==='guess'){
      if(a.first)return false;
      a.guess=!a.guess;return true;
    }
    if (action==='skip') {
      a.first ??= {pick:null,guess:false};
      a.skipped=true;a.done=true;delete a.pick;delete a.makeup;
      return true;
    }
    if(action!=='submit'||!valid(a.pick))return false;
    const retry=!!a.first;
    a.first ??= {pick:a.pick,guess:!!a.guess};
    if(!retry&&a.pick!==q.key){delete a.pick;return true;}
    a.done=true;delete a.makeup;
    return true;
  }
  function difficult(q,a) {
    if(q.kind==='written')return !!(q.reference&&q.evidence&&a?.done&&!a.flagged&&(a.skipped||['partial','wrong'].includes(a.selfCheck)));
    return !a?.flagged && a?.first && (a.peeked || a.first.guess || a.first.pick!==q.key);
  }
  function oxygen(n) {
    return n===0?'只有 O₂，氧气为纯净物。':n===6?'只有 O₃，臭氧为纯净物。':'同时有 O₂ 和 O₃，样品是混合物。';
  }
  // A fixed teaching example. Each frame records the state after the highlighted line.
  // Imported text never runs as code.
  function trace(){
    const lines=['s = 0','for i in range(1, 7):','    if i % 2 == 1:','        s += i','print(s)'];
    const frames=[];
    let s=0,i=null;
    function step(line,note,output=null){frames.push({line,i,s,note,output});}
    step(1,'先把累加器 s 设为 0。循环还没开始，i 还没有值。');
    for(let value=1;value<7;value++){
      i=value;
      step(2,i===1?'从 1 开始取数。range(1, 7) 包含 1，不包含 7。':`本轮取到 ${i}。上一轮的和 ${s} 保留在 s 中。`);
      const odd=i%2===1;
      step(3,odd?`${i} 除以 2 余 1，条件成立。下一步执行缩进的第 4 行。`:
        `${i} 除以 2 余 0，跳过第 4 行。s 仍是 ${s}，回到第 2 行。`);
      if(odd){
        const before=s;
        s+=i;
        step(4,`把本轮的 i 加到旧的 s 上。s = ${before} + ${i} = ${s}。`);
      }
    }
    step(2,'6 已经是最后一个数。没有新值，循环结束，i 保留为 6。');
    step(5,`print(s) 没有缩进，位于循环外。只输出一次，结果是 ${s}。`,s);
    return {lines,frames};
  }
  // D contains subtotals. Copying to E can safely read D because the original stays in place.
  function refs(options={}){
    const from=/^D[234]$/.test(options.from)?options.from:'D2';
    const to=/^[DE][234]$/.test(options.to)?options.to:'D3';
    const lockCol=!!options.lockCol,lockRow=!!options.lockRow,discount=!!options.discount;
    const cells={B2:12,C2:3,B3:20,C3:4,B4:9,C4:5,H1:0.8};
    for(const row of [2,3,4])cells['D'+row]=cells['B'+row]*cells['C'+row];
    function fill(address){
      const right=address[0]==='E',row=address[1];
      const first=(lockCol?'$':'')+(right&&!lockCol?'C':'B')+(lockRow?'$':'')+(lockRow?from[1]:row);
      const second=(right?'D':'C')+row;
      const terms=[first,second];
      if(discount)terms.push('$H$1');
      const factors=terms.map(s=>cells[s.replaceAll('$','')]);
      const value=Math.round(factors.reduce((a,b)=>a*b,1)*100)/100;
      cells[address]=value;
      return {address,formula:'='+terms.join('*'),factors,value};
    }
    const source=fill(from),target=fill(to);
    return {cells,source,target,options:{from,to,lockCol,lockRow,discount}};
  }
  return {parse,fresh,profile,unit,enter,sections,nextSection,resumePath,finishIfReady,answer,difficult,oxygen,trace,refs};
})();
if (typeof module!=='undefined') module.exports=Core;
