const test=require('node:test'),assert=require('node:assert/strict');
require('../Web/study-exchange.js');
const {pack,preview}=StudyExchange;
const original={subject:'物理',unit:'运动',title:'位置',stem:'示例____',detail:'解析',source:'讲义改编',options:[],key:null};
const topics=[{...original,id:'course',items:[original]}];
const encode=items=>pack('papers',{attempts:[{id:'f'.repeat(32),status:'done',started:5,finished:10,title:'模拟交卷',minutes:1,items,answers:[],issues:[],flags:[]}]});
const receive=data=>preview(data,{attempts:[]},topics).add[0].items;
test('接力保留题型和改编、生成标记，只关联原题，外部交卷不计掌握',()=>{
 const items=[original,{...original,subtype:'blank',adapted:true},{...original,subtype:'short',aiSuggested:true},
   {...original,subtype:'experiment'},{...original,subtype:'choice',options:['A','B'],key:0,aiSuggested:true,verified:true}];
 const received=receive(encode(items));
 assert.deepEqual(received.map(q=>q.subtype),[undefined,'blank','short','experiment','choice']);
 assert.equal(received[0].topic,'course');
 assert.equal(received[1].adapted,true);
 for(const i of [2,4])assert.equal(received[i].aiSuggested,true);
 for(const i of [1,2,4])assert.match(received[i].topic,/^foreign:/);
 assert(received.every(q=>!q.verified));
});
test('接力拒绝损坏的题型或来源标记',()=>{
 for(const invalid of [{subtype:'choice'},{subtype:'x'},{adapted:1},{aiSuggested:'true'},{adapted:true,subtype:'experiment'}]){
   const entry=JSON.parse(encode([original]));Object.assign(entry.attempts[0].items[0],invalid);
   assert.throws(()=>receive(JSON.stringify(entry)),/接力文件/);
 }
});
