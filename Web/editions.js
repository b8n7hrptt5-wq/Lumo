'use strict';
// A shelf is a local index over immutable, content-addressed course files.
// Only roots enter the order/hidden lists. Reading state stays keyed by file ID.
const Editions=(()=>{
 const levels=['基础','扩展'],original='原资料';
 const label=level=>level==='扩展'?'拔高':level;
 const id=k=>typeof k==='string'&&/^[a-zA-Z0-9_-]{1,96}$/.test(k)&&!Object.hasOwn(Object.prototype,k);
 const list=v=>[...new Set((Array.isArray(v)?v:[]).filter(id))];
 const edition=b=>levels.includes(b?.editionLevel)&&id(b.editionOf)&&b.editionOf!==b.id;
 const requested=(shelf,s)=>[original,...levels].includes(shelf.levels[s])?shelf.levels[s]:'基础';
 // A different title, AI attribution, quote or display style is not a lesson.
 function text(lines){
   return lines.filter(p=>!/^\s*(?:###\s*讲解\s*·|原文依据[　\s]*「)/u.test(p))
     .join('').replace(/\*\*|[\s\u200b-\u200d\ufeff]/gu,'');
 }
 const content=b=>b.sections.map(s=>text([...s.body,...(s.after||[])])).join('');
 function changedSections(root,b){
   // Merely removing the other layer from an old combined handout is not new teaching.
   return b.sections.filter((s,i)=>{
     const prior=root.sections[i];
     if(!prior||prior.id!==s.id)return false;
     const body=text(s.body),known=new Set((prior.after||[]).map(p=>text([p])));
     return (body&&body!==text(prior.body))||(s.after||[]).some(line=>{
       const value=text([line]);
       return value&&!known.has(value);
     });
   });
 }
 function check(root,b,other){
   if(root.subject!==b.subject||root.source!==b.source||
     root.sections.length!==b.sections.length||root.sections.some((s,i)=>s.id!==b.sections[i].id))
     throw Error('版本与原资料不匹配，请重新选择单元。');
   const body=content(b);
   if(!body||body===content(root)||!changedSections(root,b).length)throw Error('请先补充或改写讲解。只有标题或格式变化不能单独成版。');
   if(other&&body===content(other))throw Error('两版讲解相同，请写清这一版要补充的内容。');
 }
 // A portable two-edition package is data, never an instruction to load a URL
 // or use a library's local IDs. Plain, single-edition imports retain Core's protocol.
 function unpack(unit){
   if(!Object.hasOwn(unit,'advancedSections')&&!Object.hasOwn(unit,'originalSections'))return;
   const fail=msg=>{throw Error('双版课程 · '+msg);};
   function fields(record,allowed,where){
     if(!record||typeof record!=='object'||Array.isArray(record))fail(where+'格式不正确。');
     if(Object.keys(record).some(k=>!allowed.includes(k)))fail(where+'含有不支持的字段。');
   }
   const textOnly=value=>{
     if(Array.isArray(value)){for(const x of value)textOnly(x);return;}
     if(typeof value!=='string')fail('请使用纯文字。');
     // Preserve common math comparisons such as x < y, without interpreting markup.
     if(/<\s*\/?\s*[a-z][\w:-]*(?:\s+[^<>\n]*)?\/?>|<![\[!-]|<\?|\b(?:https?|s?ftp|file|javascript|vbscript|blob):|\bdata:\s*(?:[a-z][a-z0-9.+-]*[;/]|[,;])|!\[.*?\]\s*\(|!\[\[|\]\s*\(\s*\/\/|(?:^|\s)\/\/[a-z0-9.-]+\.[a-z]{2,}/iu.test(value))
       fail('请移除 HTML、脚本、链接和外部资源，出处请写资料名和页码。');
   };
   const allowed=['version','subject','volume','title','source','minutes','sections','advancedSections','originalSections','questions','id','slot','documentID'];
   fields(unit,allowed,'单元');
   if('documentID' in unit && unit.documentID!==unit.id)fail('请移除内部版本编号。');
   const {sections,originalSections,advancedSections,...common}=unit;
   for(const v of [unit.title,unit.subject,unit.source,unit.volume??''])textOnly(v);
   if(unit.volume!==undefined&&typeof unit.volume!=='string'||unit.minutes!==undefined&&(!Number.isSafeInteger(unit.minutes)||unit.minutes<1))
     fail('请检查学册和预计分钟数。');
   for(const q of unit.questions){
     const written=q.kind==='written';
     const extra=written?['kind','reference','rubric']:['options','key'];
     fields(q,['id','section','source','evidence','stem','hint','reason','detail','material','quarantine','simulation','sealed',...extra],'题目');
     for(const k of ['source','evidence','stem','hint','reason','detail',...(written?['reference','rubric']:['options'])]){
       if(Object.hasOwn(q,k))textOnly(q[k]);
     }
     for(const k of ['quarantine','simulation','sealed'])if(k in q&&q[k]!==false)fail('请检查题目状态。');
     if(q.material){
       const m=q.material;
       fields(m,['text','caption','alt','png','note'],'题图');
       if(m.note!==undefined&&typeof m.note!=='string')fail('题图说明须为纯文字。');
       for(const v of [m.text,m.alt,m.caption,m.note??''])textOnly(v);
     }
   }
   const make=(rows,name)=>{
     if(!Array.isArray(rows)||rows.length!==sections.length||rows.some((s,i)=>s?.id!==sections[i].id))
       fail(name+'的小节数量、顺序和编号要与基础版对应。');
     const doc={...common,sections:rows};
     // Core validates the table shape, model allowlist, media and all references.
     try{Core.parse({id:doc.id,ext:'json',raw:JSON.stringify(doc)});}
     catch(e){fail(name+' · '+e.message);}
     for(const s of rows){
       fields(s,['id','title','body','after','table','model','demo','references','originalPage'],name+'小节');
       for(const k of ['title','body','references','table','after'])if(k in s)textOnly(s[k]);
       if(s.model!==undefined&&typeof s.model!=='string')fail('请检查互动演示名称。');
       if(s.originalPage)fields(s.originalPage,['jpeg','width','height','page','total','hasText'],name+'原页');
     }
     return doc;
   };
   const basic=make(sections,'基础版'),higher=make(advancedSections,'拔高版');
   const root=originalSections===undefined?basic:make(originalSections,'原资料');
   const alias=root===basic||JSON.stringify(root.sections)===JSON.stringify(basic.sections);
   if(alias)root.embeddedBasic=true;
   else check(root,basic);
   check(root,higher,basic);
   return {root,variants:alias?[['扩展',higher]]:[['基础',basic],['扩展',higher]]};
 }
 function create(items,old){
   const byId=new Map(items.map(b=>[b.id,b]));
   const roots=[...byId.values()].filter(b=>!edition(b));
   const known=new Map(roots.map(b=>[b.id,b])),slots=new Map(roots.filter(b=>b.slot).map(b=>[b.slot,b]));
   const owners=new Map(known),variants=new Map(),history=new Map(),detached=[];
   const shelf={
     hidden:list(old?.hidden),order:list(old?.order),
     levels:Object.fromEntries(Object.entries(old?.levels||{}).filter(([,v])=>[original,...levels].includes(v))),
     editions:{}
   };
   const rank=new Map(shelf.order.map((k,i)=>[k,i]));
   roots.sort((a,b)=>(rank.get(a.id)??Infinity)-(rank.get(b.id)??Infinity));
   // Retain unavailable IDs across more than one restart. The user's selected
   // revision can be recovered when its file comes back from a backup.
   for(const [k,v] of Object.entries(old?.editions||{})){
     if(!id(k))continue;
     for(const level of levels)if(id(v?.[level]))(shelf.editions[k]??={})[level]=v[level];
   }
   for(const b of byId.values()){
     if(!edition(b))continue;
     const r=known.get(b.editionOf)||slots.get(b.editionSlot);
     if(!r||r.subject!==b.subject||r.source!==b.source){detached.push(b);continue;}
     owners.set(b.id,r);
     if(!history.has(r))history.set(r,[]);
     history.get(r).push(b);
   }
   for(const [r,all] of history){
     const current={};
     for(const level of levels){
       const rows=all.filter(b=>b.editionLevel===level);
       const saved=shelf.editions[r.id]?.[level];
       // A missing or ambiguous pointer must not choose a different revision.
       const priorIds=new Set(rows.map(x=>x.previousID));
       const heads=rows.filter(b=>!priorIds.has(b.id));
       const target=saved?rows.find(b=>b.id===saved):heads.length===1?heads[0]:null;
       if(!target)continue;
       try{check(r,target,current['基础']);}catch{continue;}
       current[level]=target;
       (shelf.editions[r.id]??={})[level]=target.id;
     }
     variants.set(r,current);
   }
   const owner=b=>owners.get(b?.id);
   const versions=b=>variants.get(owner(b))||{};
   const active=b=>{
     const root=owner(b);
     return root&&(versions(root)[requested(shelf,root.subject)]||root);
   };
   const visible=()=>roots.filter(r=>!shelf.hidden.includes(r.id)).map(active);
   function addRoot(b,prior){
     if(known.has(b.id))return known.get(b.id);
     if(byId.has(b.id)||edition(b))throw Error('这份资料已有其他版本，请检查单元来源。');
     known.set(b.id,b);byId.set(b.id,b);owners.set(b.id,b);
     roots.splice(prior?roots.indexOf(prior):roots.length,0,b);
     return b;
   }
   function install(r,b){
     if(!known.has(r?.id)||!edition(b)||b.editionOf!==r.id&&owner(b)!==r)
       throw Error('原资料已变化，请重新选择。');
     const level=b.editionLevel;
     const current=versions(r);
     check(r,b,current[levels.find(x=>x!==level)]);
     if(!byId.has(b.id)){
       byId.set(b.id,b);owners.set(b.id,r);
       if(!history.has(r))history.set(r,[]);
       history.get(r).push(b);
     }else if(owner(b)!==r)throw Error('版本编号冲突。');
     variants.set(r,{...current,[level]:byId.get(b.id)});
     (shelf.editions[r.id]??={})[level]=b.id;
     return byId.get(b.id);
   }
   function order(){
     const rest=roots.map(b=>b.id);
     shelf.order=shelf.order.map(k=>known.has(k)?rest.shift():k).filter(Boolean).concat(rest);
   }
   const previous=r=>(history.get(r)||[]).filter(b=>versions(r)[b.editionLevel]!==b);
   return {shelf,roots,byId,owner,versions,active,visible,addRoot,install,order,previous,detached};
 }
 return {create,levels,original,label,requested,check,changedSections,unpack};
})();
