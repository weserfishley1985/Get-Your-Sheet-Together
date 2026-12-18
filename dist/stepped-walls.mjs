import {drawingScale, linesOn} from './cad-measurements.mjs';

// A floor plan may dimension the outside of an open porch. Trace closed
// framing rectangles instead, preserving gaps at doors and windows.
const near=(a,b,tol)=>Math.abs(a-b)<=tol;
const inch=n=>Math.round(n*12)/12;

function rectangles(paths) {
  const boxes=new Map();
  for (const p of paths) {
    if (p.length!==5 || !near(p[0].x,p[4].x,.01) || !near(p[0].y,p[4].y,.01)) continue;
    const xs=p.map(q=>q.x), ys=p.map(q=>q.y);
    const left=Math.min(...xs), right=Math.max(...xs), top=Math.min(...ys), bottom=Math.max(...ys);
    if (!(right>left && bottom>top)) continue;
    if (!p.slice(0,4).every((a,i)=>{
      const b=p[i+1], dx=Math.abs(a.x-b.x), dy=Math.abs(a.y-b.y);
      return near(dx,right-left,.01) && dy<.01 || near(dy,bottom-top,.01) && dx<.01;
    })) continue;
    if (new Set(p.slice(0,4).map(q=>[q.x,q.y].join(','))).size!==4) continue;
    boxes.set([left,right,top,bottom].map(v=>v.toFixed(2)).join(','),{left,right,top,bottom});
  }
  return [...boxes.values()];
}

function matchingFrames(boxes,scale,stud) {
  return boxes.filter(b=>near(Math.min(b.right-b.left,b.bottom-b.top)*12/scale,stud,.18));
}

// Displayed PDF points, with Y increasing toward the bottom of the sheet.
export function wallFrames(paths,scale,stud=5.5) {
  return matchingFrames(rectangles(paths),scale,stud);
}

// Corners occur where an end of one strip is flush with a perpendicular
// strip. Only pair successive corners on a lane if the gaps are consistent
// with openings and the wall is supported at both ends.
function trace(frames,scale) {
  if (frames.length<6 || frames.length>350) return;
  const tol=scale/48;
  const strips=frames.map(({left,right,top,bottom})=>{
    const horizontal=right-left>bottom-top;
    const [a,b,lo,hi]=horizontal?[left,right,top,bottom]:[top,bottom,left,right];
    return {horizontal,a,b,lo,hi,center:(lo+hi)/2};
  });
  const h=strips.filter(s=>s.horizontal),v=strips.filter(s=>!s.horizontal);
  const corners=[];
  const abuts=(a,b)=>[a.a,a.b].some(end=>near(end,b.lo,tol)||near(end,b.hi,tol));
  for (const row of h) for (const col of v) {
    if (!abuts(row,col)||!abuts(col,row)) continue;
    corners.push({row,col,x:col.center,y:row.center,links:[]});
  }
  if (corners.length<6 || corners.length>100 || corners.length%2) return;
  for (const [parallel,axis,across] of [[h,'x','y'],[v,'y','x']]) {
    const todo=new Set(corners);
    for (const c of todo) {
      const onLane=o=>near(o[across],c[across],tol);
      const lane=[...todo].filter(onLane).sort((a,b)=>a[axis]-b[axis]);
      if (lane.length%2) return;
      for (let i=0;i<lane.length;i+=2) {
        const a=lane[i],b=lane[i+1];
        todo.delete(a);todo.delete(b);
        const members=parallel.filter(p=>near(p.center,c[across],tol) &&
          p.a<b[axis] && p.b>a[axis]).sort((u,v)=>u.a-v.a);
        if (!members.length) return;
        let covered=0;
        for (const [j,s] of members.entries()) {
          if (j && s.a-members[j-1].b>scale*24) return;
          covered+=s.b-s.a;
        }
        if (covered<(b[axis]-a[axis])*.1) return;
        a.links.push(b);b.links.push(a);
      }
    }
  }
  const path=[];
  let current=corners[0];
  while (current && !path.includes(current)) {
    const prev=path.at(-1);
    path.push(current);
    current=current.links.find(point=>point!==prev);
  }
  // Multiple loops are ambiguous. An interior courtyard or a second
  // building needs a separate review.
  if (current!==path[0] || path.length!==corners.length) return;
  const area=path.reduce((sum,a,i)=>{
    const b=path[(i+1)%path.length];
    return sum+a.x*b.y-b.x*a.y;
  },0);
  if (area>0) path.reverse(); // page Y is downward
  // Follow the outside face on the right of each directed wall.
  return path.map((a,i)=>{
    const prev=path[(i+path.length-1)%path.length],next=path[(i+1)%path.length];
    return {x:next.y<prev.y?a.col.hi:a.col.lo,y:next.x>prev.x?a.row.hi:a.row.lo};
  });
}

function outline(frames,scale) {
  const points=trace(frames,scale);
  if (!points) return;
  const left=Math.min(...points.map(p=>p.x)), bottom=Math.max(...points.map(p=>p.y));
  const vertices=points.map(p=>({x:inch((p.x-left)/scale),y:inch((bottom-p.y)/scale)}));
  const width=Math.max(...vertices.map(p=>p.x)),depth=Math.max(...vertices.map(p=>p.y));
  if (width<4||depth<4||width>500||depth>500) return;
  // Reject crossing or degenerate outlines rather than filling an open plan.
  const edges=vertices.map((a,i)=>{
    const b=vertices[(i+1)%vertices.length];
    return {l:Math.min(a.x,b.x),r:Math.max(a.x,b.x),t:Math.min(a.y,b.y),b:Math.max(a.y,b.y)};
  });
  for (const [i,e] of edges.entries()) {
    if ((e.l===e.r)===(e.t===e.b)) return;
    for (let j=i+2;j<edges.length;j++) {
      if (i===0 && j===edges.length-1) continue;
      const o=edges[j];
      if (e.l<=o.r && e.r>=o.l && e.t<=o.b && e.b>=o.t) return;
    }
  }
  const start=vertices.indexOf(vertices.filter(p=>!p.y).sort((a,b)=>a.x-b.x)[0]);
  const footprint=vertices.slice(start).concat(vertices.slice(0,start));
  return {footprint,left,bottom,width,depth};
}

function inside({x,y},poly) {
  let result=false;
  for (let i=0; i<poly.length; i++) {
    const a=poly[i],b=poly[(i+1)%poly.length];
    if (a.x>x && (a.y>y)!==(b.y>y)) result=!result;
  }
  return result;
}

function porchPosts(boxes,scale,shape) {
  const {left,bottom,width,depth,footprint}=shape;
  const candidates=[];
  for (const b of boxes) {
    const w=(b.right-b.left)*12/scale, h=(b.bottom-b.top)*12/scale;
    if (!near(w,h,.2) || w<3.3 || w>24.2) continue;
    const x=inch(((b.left+b.right)/2-left)/scale),y=inch((bottom-(b.top+b.bottom)/2)/scale);
    if (x< -30 || x>width+30 || y< -30 || y>depth+30 || inside({x,y},footprint)) continue;
    if (!candidates.some(p=>near(x,p.x,.1) && near(y,p.y,.1))) candidates.push({x,y,size:Math.round(w*2)/2});
    if (candidates.length>150) return [];
  }
  return candidates.filter(a=>candidates.some(b=>a!==b && a.size===b.size &&
    (near(a.x,b.x,.1)||near(a.y,b.y,.1)) && Math.hypot(a.x-b.x,a.y-b.y)<=30));
}

export async function readSteppedWalls(doc) {
  const floor=[];
  for (const page of doc.pages) {
    const lines=linesOn(page);
    if (!lines.some(l=>/^(?:(?:MAIN|GROUND|FIRST|1ST) )?FLOOR PLAN$/.test(l.text))) continue;
    if (lines.some(l=>/^(?:(?:SECOND|2ND) FLOOR PLAN|ROOF PLAN|FOUNDATION PLAN)$/.test(l.text))) continue;
    const scale=drawingScale(lines);
    if (scale) floor.push({number:page.number,scale,lines});
  }
  if (floor.length!==1) return null;
  const [{number,scale,lines}]=floor;
  const boxes=rectangles(await doc.paths(number));
  const shapes=[];
  // Distinct dressed lumber widths. Require exactly one viable perimeter.
  for (const stud of [3.5,5.5,7.25,9.25]) {
    const shape=outline(matchingFrames(boxes,scale,stud),scale);
    if (shape) shapes.push({...shape,stud});
  }
  if (shapes.length!==1) return null;
  const [shape]=shapes,{left,bottom,width,depth,footprint,stud}=shape;
  const posts=lines.some(l=>/\b(?:PORCH|COVERED PATIO|VERANDA)\b/.test(l.text)) ?
    porchPosts(boxes,scale,shape):[];
  const notes=['Sheet '+number+' · Traced '+footprint.length+' exterior walls. Verify the stepped outline and scaled '+width+' × '+depth+' ft wall dimensions.'];
  if (posts.length) notes.push('Check '+posts.length+' proposed porch posts and their sizes against the floor plan.');
  return {footprint,posts,bounds:{left,bottom,scale,number,stud},width,depth,notes};
}
