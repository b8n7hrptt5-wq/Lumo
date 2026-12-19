'use strict';
const Structures=(()=>{
 const requireValid=v=>{if(!v)throw Error('模型不完整、数据越界或使用了暂不支持的格式。')};
 function molecule(format,bytes,vertex){
   requireValid(bytes.length<=32*1024*1024);
   const rows=new TextDecoder().decode(bytes).split(/\r?\n/);
   const edges=[],labels=[];
   function atom(x,y,z,symbol,label){
     requireValid([x,y,z].every(n=>typeof n==='string'&&n.trim()!=='')&&/^[A-Za-z]{1,3}$/.test(symbol));
     labels.push(label.slice(0,64));vertex([+x,+y,+z],symbol.toUpperCase());
   }
   if(format==='sdf'){
     const v3=rows[3]?.includes('V3000');
     const counts=v3?rows.find(s=>s.startsWith('M  V30 COUNTS '))?.split(/\s+/).slice(3,5):[rows[3]?.slice(0,3),rows[3]?.slice(3,6)];
     requireValid(counts&&(+counts[0]>0)&&+counts[0]<=12000&&+counts[1]<=30000);
     const a=v3?rows.indexOf('M  V30 BEGIN ATOM')+1:4;
     const b=v3?rows.indexOf('M  V30 BEGIN BOND')+1:4+Number(counts[0]);
     requireValid(a>0&&(b>0||+counts[1]===0));
     for(let i=0;i<+counts[0];i++){
       const line=rows[a+i];requireValid(line);
       const [k,s,x,y,z]=v3?line.trim().split(/\s+/).slice(2):[i+1,line.slice(31,34).trim(),line.slice(0,10),line.slice(10,20),line.slice(20,30)];
       requireValid(+k===i+1);atom(x,y,z,s,s+k);
     }
     for(let i=0;i<+counts[1];i++){
       const l=rows[b+i];requireValid(l);
       const [p,q,order]=v3?l.trim().split(/\s+/).slice(3,6).reverse():[l.slice(0,3),l.slice(3,6),l.slice(6,9)];
       requireValid(labels[+p-1]&&labels[+q-1]&&+p!==+q);
       edges.push([+p-1,+q-1,+order]);
     }
     return {edges,labels};
   }
   // Parse the atom_site loop by column name. Quoted atom names may contain apostrophes.
   const start=rows.findIndex(line=>/^\s*_atom_site\./i.test(line));
   requireValid(start>=0);
   let last=start,model;
   const keys=[];
   while(last<rows.length&&/^\s*_atom_site\./i.test(rows[last]))keys.push(rows[last++].trim().split(/\s/)[0].toLowerCase().slice(11));
   const index=k=>keys.indexOf(k);
   const coords=['cartn_x','cartn_y','cartn_z'].map(index);
   requireValid(coords.every(n=>n>=0)&&index('type_symbol')>=0);
   let parts=[];
   for(let n=last;n<rows.length;n++){
     const raw=rows[n].trim();
     if(!raw)continue;
     if(/^(?:#|_|loop_|stop_|data_)/i.test(raw))break;
     requireValid(raw.length<65536);
     const tokens=raw.match(/"(?:[^"]*)"(?=\s|$)|'(?:[^']*)'(?=\s|$)|\S+/g)||[];
     for(const token of tokens){
       if(token.startsWith('#'))break;
       parts.push(token.replace(/^(["'])(.*)\1$/,'$2'));
       if(parts.length!==keys.length)continue;
       const values=parts;parts=[];
       const value=k=>values[index(k)]||'';
       model??=value('pdbx_pdb_model_num');
       if(model!==value('pdbx_pdb_model_num')||!['','.','?','A','1'].includes(value('label_alt_id')))continue;
       const label=['label_asym_id','label_comp_id','label_seq_id','label_atom_id'].map(value).filter(v=>v&&v!=='.'&&v!=='?').join(' ');
       atom(...coords.map(k=>values[k]),value('type_symbol'),label||value('type_symbol'));
     }
   }
   requireValid(parts.length===0&&labels.length);
   return {edges,labels};
 }
 function glb(bytes,vertex,face){
   const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.length),u=i=>v.getUint32(i,true);
   requireValid(v.byteLength>=28&&u(0)===0x46546c67&&u(4)===2&&u(8)===bytes.length&&u(16)===0x4e4f534a&&u(12)<4*1024*1024);
   const doc=JSON.parse(new TextDecoder().decode(bytes.slice(20,20+u(12))));
   const offset=28+u(12);
   requireValid(offset<=bytes.length&&u(offset-4)===0x004e4942&&offset+u(offset-8)<=bytes.length&&doc.buffers?.length===1&&!doc.buffers[0].uri);
   function accessor(id,position){
     const a=doc.accessors[id],b=doc.bufferViews[a.bufferView];
     const w=position?12:({5121:1,5123:2,5125:4})[a.componentType],stride=b.byteStride??w;
     const start=b.byteOffset??0,within=a.byteOffset??0;
     requireValid(!a.sparse&&b.buffer===0&&w&&(position?a.type==='VEC3'&&a.componentType===5126:a.type==='SCALAR')&&[start,within,stride,b.byteLength,a.count].every(n=>Number.isSafeInteger(n)&&n>=0)&&a.count<=180000&&stride>=w&&start+b.byteLength<=u(offset-8)&&within+stride*(a.count-1)+w<=b.byteLength);
     return {count:a.count,at(i){
       const k=offset+start+within+i*stride;
       return position?[0,4,8].map(x=>v.getFloat32(k+x,true)):w===1?v.getUint8(k):w===2?v.getUint16(k,true):u(k);
     }};
   }
   const identity=[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1];
   function matrix(n){
     if(n.matrix)return n.matrix;
     const [x,y,z,w]=n.rotation||[0,0,0,1],[a,b,c]=n.scale||[1,1,1];
     return [(1-2*(y*y+z*z))*a,2*(x*y+w*z)*a,2*(x*z-w*y)*a,0,2*(x*y-w*z)*b,(1-2*(x*x+z*z))*b,2*(y*z+w*x)*b,0,2*(x*z+w*y)*c,2*(y*z-w*x)*c,(1-2*(x*x+y*y))*c,0,...(n.translation||[0,0,0]),1];
   }
   let base=0;
   const visited=new Set();
   function walk(i,parent,depth){
     requireValid(depth<64&&!visited.has(i));visited.add(i);
     const n=doc.nodes[i],local=matrix(n);
     requireValid(local.length===16&&local.every(Number.isFinite));
     const mat=identity.map((_,i)=>[0,1,2,3].reduce((s,j)=>s+parent[i%4+4*j]*local[4*Math.floor(i/4)+j],0));
     if(n.mesh!=null)for(const p of doc.meshes[n.mesh].primitives){
       requireValid((p.mode??4)===4&&!p.extensions?.KHR_draco_mesh_compression);
       const xyz=accessor(p.attributes.POSITION,true);
       for(let r=0;r<xyz.count;r++){
         const [x,y,z]=xyz.at(r);
         vertex([0,1,2].map(k=>mat[k]*x+mat[k+4]*y+mat[k+8]*z+mat[k+12]));
       }
       const idx=p.indices==null?{count:xyz.count,at:k=>k}:accessor(p.indices,false);
       requireValid(idx.count%3===0);
       for(let k=0;k<idx.count;k+=3)face(base+idx.at(k),base+idx.at(k+1),base+idx.at(k+2));
       base+=xyz.count;
     }
     for(const j of n.children||[])walk(j,mat,depth+1);
   }
   for(const root of doc.scenes[doc.scene??0].nodes)walk(root,identity,0);
 }
 return {molecule,glb};
})();
if(typeof module!=='undefined')module.exports=Structures;

