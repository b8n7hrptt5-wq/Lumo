'use strict';
// Straight highlights can follow a text span across line wraps. Free drawings
// and diagrams keep their continuous path in the block's coordinate system.
globalThis.InkAnchor=(()=>{
  function lines(boxes){
    const result=[];
    for(const r of boxes){
      if(!(r.width>0&&r.height>0))continue;
      const y=(r.top+r.bottom)/2;
      const last=result.at(-1);
      if(last&&Math.abs(last.y-y)<r.height*.35&&r.left<=last.right+3&&r.right>=last.left-3){
        last.right=Math.max(last.right,r.right);
        last.left=Math.min(last.left,r.left);
      }else result.push({left:r.left,right:r.right,y,h:r.height});
    }
    return result;
  }
  function at(block,x,y){
    const loc=document.caretPositionFromPoint?.(x,y);
    const fallback=loc?null:document.caretRangeFromPoint?.(x,y);
    const item=block.spans.find(s=>s.node===(loc?.offsetNode||fallback?.startContainer));
    return item?item.at+(loc?loc.offset:fallback.startOffset):-1;
  }
  function capture(el,s){
    if(!el.matches('.prose')||el.querySelector('math,img,code')||s.points.length!==2)return;
    const [p,q]=s.points;
    if(p[1]!==q[1]||p.concat(q).some(v=>v<0||v>1))return;
    const rect=el.getBoundingClientRect(),y=rect.top+p[1]*rect.height;
    if(!rect.width||!rect.height||y<0||y>innerHeight)return;
    const block=Marks.describe(el);
    const [lo,hi]=[p,q].map(v=>at(block,rect.left+v[0]*rect.width,y)).sort((a,b)=>a-b);
    if(lo<0||hi-lo<2||hi-lo>500||hi>block.raw.length)return;
    const range=Marks.textRange(block,lo,hi);
    if(!range)return;
    const parts=lines(range.getClientRects());
    if(parts.length!==1||Math.abs(y-parts[0].y)>parts[0].h*.62)return;
    const box=parts[0],x=rect.left+Math.min(p[0],q[0])*rect.width;
    if(Math.abs(box.left-x)>box.h||Math.abs(box.right-x-Math.abs(p[0]-q[0])*rect.width)>box.h)return;
    s.span={lo,hi,dy:(y-box.y)/box.h,n:block.raw.length,col:el.offsetWidth,font:getComputedStyle(el).fontSize,
      quote:block.raw.slice(lo,hi),edges:[(box.left-rect.left)/rect.width,(box.right-rect.left)/rect.width]};
  }
  function segments(el,s){
    const v=s.span;
    if(!v||!Number.isInteger(v.lo)||v.lo<0||!Number.isInteger(v.hi)||v.hi<=v.lo||v.hi-v.lo>500||
       !Number.isFinite(v.dy)||Math.abs(v.dy)>.63)return;
    // An empty set of paths means the saved reference no longer matches.
    // Undefined means it is safe to use the stroke's original coordinates.
    if(!el.matches('.prose'))return [];
    const block=Marks.describe(el);
    if(v.n!==block.raw.length||v.hi>v.n||
       v.quote!=null&&v.quote!==block.raw.slice(v.lo,v.hi))return [];
    const rect=el.getBoundingClientRect();
    if(!rect.width||!rect.height)return;
    const range=Marks.textRange(block,v.lo,v.hi);
    if(!range)return [];
    const paths=lines(range.getClientRects()).map(box=>{
      const dy=(box.y+v.dy*box.h-rect.top)/rect.height;
      return [[(box.left-rect.left)/rect.width,dy],[(box.right-rect.left)/rect.width,dy]];
    });
    if(paths.length===1){
      const [left,right]=paths[0];
      // The same column width and font size can still produce different line
      // breaks after a font loads or zoom changes how glyph advances round.
      const edges=v.edges;
      if(Array.isArray(edges)&&edges.length===2&&edges.every(Number.isFinite)){
        if(Math.abs(left[0]-edges[0])*rect.width<.75&&Math.abs(right[0]-edges[1])*rect.width<.75&&
           Math.abs(left[1]-s.points[0][1])*rect.height<.75)return;
      }else if(v.col===el.offsetWidth&&v.font===getComputedStyle(el).fontSize&&
               Math.abs(left[1]-s.points[0][1])*rect.height<.75)return;
    }
    return paths;
  }
  return {capture,segments,lines};
})();
