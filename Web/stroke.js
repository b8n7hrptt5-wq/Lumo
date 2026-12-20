'use strict';
// Points are stored in block fractions. Gesture thresholds are in screen pixels.
const Stroke = (() => {
  const holdMs=480, jitter=4, minLength=14;
  const ranges={
    pencil:[1.2,2.4,4.8],mark:[8,16,24],laser:[8,16,24],seconds:[3,5,10],
    pencilColor:[0,1,2,3,4,5],markColor:[0,1,2,3,4,5]
  };
  function preferences(raw){
    const values={pencil:2.4,mark:16,laser:16,seconds:5,pencilColor:1,markColor:3};
    for(const key of Object.keys(values)){
      if(ranges[key].includes(raw?.[key]))values[key]=raw[key];
    }
    return values;
  }
  // The first stroke owns this block's layout, including pre-spacing records.
  function rhythm(strokes,id,layout){
    const first=strokes.find(stroke=>stroke.id===id);
    const integer=(v,min,max)=>Number.isInteger(v)&&v>=min&&v<=max?v:0;
    return {rh:integer(first?first.rh:Number(layout?.readLine),-2,4),
            rg:integer(first?first.rg:Number(layout?.readGap),0,5)};
  }
  function point(p){return Array.isArray(p)&&p.length===2&&Number.isFinite(p[0])&&Number.isFinite(p[1]);}
  // A pause should only lock an already straight stroke. Reject corners and backtracking.
  function lineLike(points,w,h){
    if(points.length<2)return false;
    const [x,y]=points[0],end=points.at(-1),dx=(end[0]-x)*w,dy=(end[1]-y)*h;
    const len=Math.hypot(dx,dy);
    if(len<minLength)return false;
    let prev=0;
    for(const [a,b] of points){
      const px=(a-x)*w,py=(b-y)*h,t=(px*dx+py*dy)/len;
      if(Math.abs(px*dy-py*dx)>len*Math.min(6,Math.max(2.5,len*.045))||t<prev-jitter)return false;
      prev=Math.max(t,prev);
    }
    return true;
  }
  function straighten(points,w,h) {
    if(!Array.isArray(points)||!point(points[0])||!point(points.at(-1)))return [];
    if(!(w>0&&h>0&&Number.isFinite(w)&&Number.isFinite(h)))return points;
    const [x,y]=points[0], [u,v]=points.at(-1);
    const dx=(u-x)*w, dy=(v-y)*h;
    // A nearly horizontal underline or vertical margin stroke settles on its axis.
    const flat=Math.abs(dy)<Math.min(9,Math.abs(dx)*0.06);
    const upright=Math.abs(dx)<Math.min(9,Math.abs(dy)*0.06);
    return [[x,y],[upright?x:u,flat?y:v]];
  }
  function hit(points, rect, x,y,radius) {
    if(!Array.isArray(points)||!(rect?.width>0&&rect.height>0)||!Number.isFinite(radius)||radius<0)return false;
    let px,py;
    for(const coord of points) {
      if(!point(coord)){px=undefined;continue;}
      const [u,v]=coord;
      const ex=rect.left+rect.width*u, ey=rect.top+rect.height*v;
      if(px===undefined){px=ex;py=ey;}
      const dx=ex-px,dy=ey-py;
      const t=Math.max(0,Math.min(1,((x-px)*dx+(y-py)*dy)/(dx*dx+dy*dy||1)));
      if(Math.hypot(x-px-dx*t,y-py-dy*t)<=radius)return true;
      px=ex;py=ey;
    }
    return false;
  }
  return {holdMs,jitter,minLength,lineLike,straighten,hit,preferences,ranges,rhythm};
})();
if(typeof module!=='undefined')module.exports=Stroke;
