import {FT,unproject} from './geometry.mjs';
import {getWalls,validateOpening} from './walls.mjs';
import {coversStation} from './porch-posts.mjs';
import {parseProject} from './project.mjs';
import {ridgeHeight} from './scan-elevations.mjs';
import {fitPorchReturns,fittedReturn} from './scan-wall-fit.mjs';
import {addChase,joinFireplace} from './chimney-geometry.mjs';

// The roof plan shows visible sheet edges only. Extend a lower canopy
// beneath the projecting rake to the closest parallel wall support.
// Keep the upper roof's original edge and its pitch unchanged.
function registerOverhangs(graph,points){
 const runs=points.map((a,i)=>({a,b:points[(i+1)%points.length]}));
 for(const f of graph.faces){
  if(!f.canopy)continue;
  const u=f.axis,v=u==='x'?'y':'x',high=f.hi*12/f.pitch;
  const lo=Math.min(...f.points.map(p=>p[v])),hi=Math.max(...f.points.map(p=>p[v]));
  const candidates=runs.filter(({a,b})=>Math.abs(a[u]-b[u])<.25&&
   Math.min(hi,Math.max(a[v],b[v]))-Math.max(lo,Math.min(a[v],b[v]))>.4)
   .map(({a,b})=>f.dir*(a[u]+b[u])/2-high).filter(n=>n>.05&&n<=3.5);
  if(!candidates.length)continue;
  const distance=Math.min(...candidates);
  f.points=f.points.map(p=>Math.abs(f.dir*p[u]-high)<.25?{...p,[u]:f.dir*(high+distance)}:p);
  f.peak=Math.max(...f.points.map(p=>zAt(f,p)));
 }
 for(const e of graph.joins){
  if(e.tag!=='Ridge'||!e.owners.every(f=>f.dormer&&f.axis==='x'))continue;
  const lows=e.owners.map(f=>f.adj.find(t=>!t.e.weight&&t.other.axis==='y'&&Math.abs(t.e.a.y-t.e.b.y)<.15&&t.e.len>2));
  if(!lows[0]||lows[0].other!==lows[1]?.other)continue;
  const edge=lows[0].e.m.y,host=lows[0].other;
  const wall=runs.find(({a,b})=>Math.abs(a.y-b.y)<.2&&Math.abs((a.x+b.x)/2-e.m.x)<1&&
   Math.abs(a.y-edge)<3.5&&Math.abs(a.x-b.x)>4);
  if(!wall)continue;
  const l=Math.min(wall.a.x,wall.b.x),r=Math.max(wall.a.x,wall.b.x);
  const left=Math.min(...e.owners.flatMap(f=>f.points.map(p=>p.x))),right=Math.max(...e.owners.flatMap(f=>f.points.map(p=>p.x)));
  if(Math.abs(l-left)>3||Math.abs(right-r)>3)continue;
  host.points=host.points.map(p=>{
   if(p.x<left-.2||p.x>right+.2)return p;
   const x=Math.abs(p.x-left)<.25?l:Math.abs(p.x-right)<.25?r:p.x;
   const y=Math.abs(p.y-edge)<.25?(wall.a.y+wall.b.y)/2+host.dir*.01:p.y;
   return {...p,x,y};
  });
 }
}
// Work in local feet (north up). Fit signed gradients to the hatch
// direction, rise triangle and the shared crest on the other slope.
const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const key=p=>[p.x,p.y].join('/');
const dot=(a,b)=>a.x*b.x+a.y*b.y;
const lerp=(a,b,t)=>({x:a.x+t*(b.x-a.x),y:a.y+t*(b.y-a.y)});
export function roofGraph(rings,marks,xy){
 if(!rings.length||rings.length>64||marks.some(m=>!m||m.pitch<1||m.pitch>24))return null;
 const nodes=new Map(),edges=new Map();
 const faces=rings.map((ring,i)=>{
  const points=ring.map(p=>{
   if(!nodes.has(key(p)))nodes.set(key(p),{...xy(p),id:nodes.size});
   return nodes.get(key(p));
  });
  const x=points.map(p=>p.x),y=points.map(p=>p.y);
  return {index:i,points,axis:ring.hatch,pitch:marks[i].pitch,side:marks[i].side,adj:[],
   mx:(Math.min(...x)+Math.max(...x))/2,my:(Math.min(...y)+Math.max(...y))/2};
 });
 for(const f of faces){
  f.edges=f.points.map((a,i)=>{
   const b=f.points[(i+1)%f.points.length],k=[a.id,b.id].sort().join(':');
   if(!edges.has(k))edges.set(k,{a,b,m:lerp(a,b,.5),len:dist(a,b),owners:[]});
   const edge=edges.get(k);edge.owners.push(f);return edge;
  });
 }
 for(const e of edges.values()){
  if(e.owners.length>2||e.len<.1)return null;
  const [a,b]=e.owners;
  if(!b)continue;
  a.adj.push({e,other:b});b.adj.push({e,other:a});
 }
 for(const f of faces){
  if(!f.axis)return null;
  if(f.axis==='x')f.dir=f.side;
  else{
   const neighbor=f.adj.filter(({e,other})=>other.axis==='y'&&Math.abs(e.a.y-e.b.y)<.08&&
    (e.m.y-f.my)*(e.m.y-other.my)<0).sort((a,b)=>b.e.len-a.e.len)[0];
   if(neighbor)f.dir=Math.sign(neighbor.e.m.y-f.my);
   else{
    const eave=f.edges.filter(e=>e.owners.length===1&&Math.abs(e.a.y-e.b.y)<.1).sort((a,b)=>b.len-a.len)[0];
    if(!eave)return null;
    f.dir=Math.sign(f.my-eave.m.y);
   }
  }
  f.g={x:0,y:0};f.g[f.axis]=f.dir*f.pitch/12;
  f.bearing=f.axis==='x'?(f.dir>0?270:90):(f.dir>0?180:0);
  f.lo=Math.min(...f.points.map(p=>dot(f.g,p)));
  f.hi=Math.max(...f.points.map(p=>dot(f.g,p)));
  // A small projection attached at its high edge can pass underneath
  // another roof. Do not stretch it to the ridge of the gable above.
  f.canopy=f.pitch<=6&&f.adj.length>0&&f.adj.every(({e,other})=>Math.abs(dot(f.g,e.m)-f.hi)<.2&&other.axis!==f.axis);
  f.shed=f.adj.length>=3&&f.adj.every(({other})=>other===f.adj[0].other)&&f.adj[0].other.pitch>f.pitch;
  f.offset=0;
 }
 const joins=[];
 for(const e of edges.values()){
  const [a,b]=e.owners;
  if(!b){
   e.tag=Math.abs(dot(a.g,e.a)-dot(a.g,e.b))<.08?'Eave':'Rake';
   continue;
  }
  const gap=p=>dot(a.g,p)-dot(b.g,p);
  const mismatch=Math.abs(gap(e.a)-gap(e.b));
  e.tag='Flashing';
  if(mismatch>Math.max(.45,.065*e.len)||a.canopy||b.canopy)continue;
  if(a.axis===b.axis&&a.dir===b.dir&&!a.shed&&!b.shed)continue;
  if(a.axis!==b.axis&&e.len<1.4)continue;
  e.tag=a.axis===b.axis?(a.dir===b.dir?'Flashing':'Ridge'):'Valley';
  e.delta=gap(e.m);
  e.weight=Math.min(e.len,32)*(e.tag==='Ridge'?4:1);
  joins.push(e);
 }
 const parts=[];
 const pending=new Set(faces);
 while(pending.size){
  const stack=[pending.values().next().value],component=[];
  while(stack.length){
   const f=stack.pop();
   if(!pending.delete(f))continue;
   component.push(f);
   for(const {e,other} of f.adj)if(e.weight&&pending.has(other)){
    other.offset=f.offset+(e.owners[0]===f?e.delta:-e.delta);stack.push(other);
   }
  }
  parts.push(component);
 }
 // Weighted least squares for z intercepts. A separate datum is fitted
 // for each disconnected cap, canopy or stepped wing.
 for(let pass=0;pass<100;pass++)for(const f of faces){
  let sum=0,n=0;
  for(const {e,other} of f.adj)if(e.weight){
   n+=e.weight;sum+=e.weight*(other.offset+(e.owners[1]===f?e.delta:-e.delta));
  }
  if(n)f.offset=sum/n;
 }
 for(const comp of parts){
  const lo=Math.min(...comp.map(f=>f.lo+f.offset)),hi=Math.max(...comp.map(f=>f.hi+f.offset));
  for(const f of comp)f.offset-=lo;
  comp.rise=hi-lo;
 }
 return {faces,edges:[...edges.values()],nodes:[...nodes.values()],parts,joins};
}

// A pitch change and a vertical step are different joints. Only project a
// shared node onto intersection lines when both slopes agree along the seam.
function alignNodes(graph){
 for(const p of graph.nodes){
  let xx=.001,xy=0,yy=.001,bx=0,by=0;
  for(const e of graph.joins){
   if(e.a!==p&&e.b!==p)continue;
   const [a,b]=e.owners;
   const x=a.g.x-b.g.x,y=a.g.y-b.g.y,gap=b.offset-a.offset-x*p.x-y*p.y;
   xx+=x*x;xy+=x*y;yy+=y*y;bx+=x*gap;by+=y*gap;
  }
  const d=xx*yy-xy*xy,dx=(bx*yy-by*xy)/d,dy=(by*xx-bx*xy)/d;
  if(Math.hypot(dx,dy)>.85)return false;
  p.x+=dx;p.y+=dy;
 }
 return true;
}
export function fitRoofHeights(graph,views,width,points){
 const main=graph.parts.reduce((a,b)=>a.length>b.length?a:b);
 const ridges=graph.joins.filter(e=>e.tag==='Ridge'&&e.owners[0].axis==='y'&&main.includes(e.owners[0]));
 const at=(f,p)=>dot(f.g,p)+f.offset;
 const highest=ridges.sort((a,b)=>at(b.owners[0],b.m)-at(a.owners[0],a.m))[0];
 let anchor=10,measured=false;
 if(highest){
  const rise=at(highest.owners[0],highest.m);
  const observed=views.filter(v=>!v.lateral).map(v=>ridgeHeight(v,highest,width,rise+10)).filter(Number.isFinite);
  if(observed.length){
   anchor=observed.reduce((s,v)=>s+v,0)/observed.length-rise;
   measured=true;
  }
 }
 for(const f of graph.faces){
  f.offset+=f.canopy?Math.max(8,anchor+.5):anchor;
 }
 if(!alignNodes(graph))return false;
 for(const f of graph.faces){
  f.eave=Math.min(...f.points.map(p=>at(f,p)));
  f.peak=Math.max(...f.points.map(p=>at(f,p)));
  f.dormer=f.shed||f.axis==='x'&&f.adj.some(({e,other})=>other.axis==='y'&&!other.canopy&&
   Math.abs(e.a.y-e.b.y)<.08&&e.len>1&&at(f,e.m)-at(other,e.m)>3&&f.eave>anchor+3);
  f.independent=Boolean(f.canopy||f.dormer);
 }
 // Mark the upper part of a height step as independent so automatic
 // snapping never pulls a projecting eave down onto its lower neighbor.
 for(const e of graph.edges){
  const [a,b]=e.owners;
  if(!b||e.weight||a.independent||b.independent)continue;
  if(Math.max(...[e.a,e.b].map(p=>Math.abs(at(a,p)-at(b,p))))>.08){
   (at(a,e.m)>at(b,e.m)?a:b).independent=true;
  }
 }
 if(points){
  registerOverhangs(graph,points);
  fitPorchReturns(graph,points);
  for(const f of graph.faces){
   f.eave=Math.min(...f.points.map(p=>at(f,p)));
   f.peak=Math.max(...f.points.map(p=>at(f,p)));
  }
 }
 return {anchor,measured};
}

const zAt=(face,p)=>dot(face.g,p)+face.offset;
const feet=n=>Math.round(n*12)/12;
function addHighWindows(views,graph,walls,pts,width,depth,addWall,addOpening){
 let count=0;
 for(const view of views){
  const side=view.side;
  if(!side)continue;
  const vertical=side==='left'||side==='right';
  const coordinate=p=>vertical?p.y:p.x;
  const outside=p=>side==='left'?-p.x:side==='right'?p.x:side==='front'?-p.y:p.y;
  const frontWalls=pts.map((a,i)=>{
   const b=pts[(i+1)%pts.length];
   const delta=coordinate(b)-coordinate(a);
   const forward=side==='front'||side==='right';
   if((delta>0)!==forward||Math.abs(outside(a)-outside(b))>.35||Math.abs(delta)<1.2)return null;
   return {a,b,delta,index:i,wall:walls[i],outer:outside(a)};
  }).filter(Boolean);
  const groups=new Map();
  for(const hit of view.upper){
   const u=(hit.mid-view.x0)*view.feetPerPixel;
   const position=side==='rear'?width-u:side==='left'?depth-u:u;
   const match=frontWalls.filter(r=>Math.abs(coordinate(r.a)-position)+Math.abs(coordinate(r.b)-position)<Math.abs(r.delta)+.3)
    .sort((a,b)=>b.outer-a.outer)[0];
   if(!match)continue;
   if(!groups.has(match))groups.set(match,[]);
   groups.get(match).push({position,width:Math.round(hit.width*2)/2,height:Math.round(hit.height*4)/4,sill:feet(hit.sill),
    source:hit.source,confidence:hit.confidence});
  }
  for(const [r,list] of groups){
   // Equal-width lights in the same bank share a head and sill.
   for(const a of list)for(const b of list){
    if(a.width===b.width&&Math.abs(a.sill-b.sill)<.15&&Math.abs(a.height-b.height)<.5)a.height=b.height=Math.min(a.height,b.height);
   }
   const make=(a,b,row)=>({kind:'Window',sill:row.sill,height:row.height,width:row.width,source:row.source,confidence:row.confidence,
     offset:Math.abs(row.position-coordinate(a))-row.width/2});
   const direct=list.map(q=>make(r.a,r.b,q));
   try{
    for(const o of direct)validateOpening(r.wall,o);
    for(const o of direct)if(addOpening(r.wall.id,o,side+' elevation'))count++;
    continue;
   }catch{ /* Look above a lower projecting roof. */ }
   if(vertical)continue;
   const center=list.reduce((s,o)=>s+o.position,0)/list.length;
   const ridge=graph.joins.filter(e=>e.tag==='Ridge'&&e.owners[0].axis==='x'&&Math.abs(e.m.x-center)<2.5)
    .sort((a,b)=>Math.abs(a.m.x-center)-Math.abs(b.m.x-center))[0];
   if(!ridge)continue;
   const [left,right]=ridge.owners.slice().sort((a,b)=>a.mx-b.mx);
   const cap=graph.faces.find(f=>f.canopy&&f.adj.some(t=>t.other===left||t.other===right));
   const originX=ridge.m.x;
   const half=Math.min(cap?(Math.max(...cap.points.map(p=>p.x))-Math.min(...cap.points.map(p=>p.x)))/2:Math.abs(r.delta)/2,originX-Math.min(...left.points.map(p=>p.x)),Math.max(...right.points.map(p=>p.x))-originX);
   const edge=side==='front'?-1:1;
   const y=cap?cap.points.reduce((a,p)=>edge*p.y<edge*a?p.y:a,cap.points[0].y):r.a.y;
   const a={x:originX+edge*half,y},b={x:originX-edge*half,y};
   const peakHeight=(left.peak+right.peak)/2;
   const height=peakHeight-half*left.pitch/12;
   const below=graph.faces.filter(f=>!f.dormer&&coversStation(f.points,originX,y)).map(f=>zAt(f,{x:originX,y})).filter(h=>h<height);
   const baseHeight=Math.min(cap?.peak||Math.min(...below,r.wall.height+2),Math.min(...list.map(o=>o.sill))-.1);
   if(half<1||baseHeight<1||height<baseHeight||height>peakHeight)continue;
   const id=addWall({name:'Upper gable · '+side,a,b,height,peakHeight,baseHeight});
   if(id)for(const row of list)if(addOpening(id,make(a,b,row),side+' upper gable'))count++;
  }
 }
 return count;
}

function addReturns(graph,addWall){
 let i=0;
 for(const e of graph.edges){
  const [p,q]=e.owners;
  if(!q||e.weight||e.len<1||p.canopy||q.canopy)continue;
  const [high,low]=zAt(p,e.m)>zAt(q,e.m)?[p,q]:[q,p];
  // The dormer front is generated with the window bank.
  if(high.dormer&&!high.shed&&Math.abs(e.a.y-e.b.y)<.2)continue;
  const height=zAt(high,e.a),endHeight=zAt(high,e.b);
  const baseHeight=Math.min(height,zAt(low,e.a)),endBaseHeight=Math.min(endHeight,zAt(low,e.b));
  if(height-baseHeight+endHeight-endBaseHeight<.65)continue;
  const row=fittedReturn(graph,e,{name:(high.dormer?'Dormer side ':'Roof step ')+(++i),a:e.a,b:e.b,height,endHeight,baseHeight,endBaseHeight});
  if(row)addWall(row);
 }
}

export function buildScannedExterior(base,review,newId){
 const {graph,points,posts,openings,views,width,depth,anchor,source,overhangs,chimneys=[]}=review.exterior;
 const project={...base,wallOpenings:[],walls:[],wallFinishes:[],outlines:[],quote:{...base.quote,projectName:review.name}};
 const toGeo=p=>unproject({x:p.x*FT,y:p.y*FT},base.origin);
 const faces=project.faces=graph.faces.map(f=>{
  const type=f.canopy||f.pitch<=3?'Porch':f.dormer?'Dormer':'Main roof';
  const id=newId(),name=(f.canopy?'Canopy':type)+' '+(f.index+1)+' · '+f.pitch+'/12';
  // Independent step roofs have separate edit handles. Count each
  // shared ridge and valley only once in the edge and trim schedules.
  const edges=f.edges.map(e=>{
   if((e.tag==='Ridge'||e.tag==='Valley')&&e.owners[1]===f&&e.owners.some(a=>a.independent))return 'Unlabeled';
   return e.tag;
  });
  return {id,name,type,points:f.points.map(toGeo),edges,pitch:f.pitch,bearing:f.bearing,eave:f.eave,
    ...(f.independent?{independent:true}:{})};
 });
 let supportCount=0;
 for(const post of posts){
  const f=graph.faces.find(r=>coversStation(r.points,post.x,post.y));
  if(!f)continue;
  const face=faces[f.index];
  const ratio=key=>{
   const z=f.points.map(p=>p[key]),min=Math.min(...z);
   return Math.max(0,Math.min(1,(post[key]-min)/(Math.max(...z)-min)));
  };
  face.postBasis='bounds';
  (face.posts??=[]).push({u:ratio('x'),v:ratio('y'),size:Math.max(1,Math.round(post.width*12))});
  supportCount++;
 }
 const part={id:newId(),name:review.name,footprint:points.map(toGeo),stepped:true,fitSteppedWalls:true,wallHeight:Math.max(8,feet(anchor+1.5)),
  roofFaceIds:graph.faces.filter(f=>(!f.dormer||f.shed)&&(!f.canopy||points.some(p=>coversStation(f.points,p.x,p.y)&&zAt(f,p)<f.peak-.45))).map(f=>faces[f.index].id),
  planSource:{file:review.fileName,notes:[],openings:[]}};
 project.building={kind:'multi-gable',parts:[part]};
 const walls=getWalls(project);
 function addWall(options){
  if(dist(options.a,options.b)<(options.chimney?.group ? .24 : 1)||project.walls.length>=100)return null;
  const id=newId();
  project.walls.push({...options,id,a:toGeo(options.a),b:toGeo(options.b)});
  return id;
 }
 let adjusted=0,inferred=0,scheduled=0;
 function addOpening(wallId,row,detail){
  const w=walls.find(a=>a.id===wallId)||getWalls(project).find(a=>a.id===wallId);
  if(!w)return false;
  const {kind,width,height,sill}=row;
  const opening={id:newId(),kind,width,height,sill,wallId,offset:Math.max(0,Math.min(row.offset,w.widthFeet-width))};
  for(let i=0;i<16;i++){
   try{
    validateOpening(w,opening,project.wallOpenings);
    project.wallOpenings.push(opening);
    if(i)adjusted++;
    const fromTable=row.source?.startsWith('Schedule ·');
    if(fromTable&&!i)scheduled++;
    const indirect=row.confidence==='low'||!row.source||Boolean(fromTable&&i);
    if(indirect)inferred++;
    const evidence=(row.source?' · '+row.source:'')+(indirect?' · inferred, verify on site':'');
    part.planSource.openings.push({id:opening.id,detail:detail+evidence+(i?' · head adjusted to fit the roof':'')});
    return true;
   }catch{
    if(opening.height<=1.75)break;
    opening.height=feet(opening.height-1/12);
   }
  }
  return false;
 }
 for(const o of openings)addOpening(walls[o.wallIndex].id,o,'Floor plan · sheet '+source.floor);
 const upper=addHighWindows(views,graph,walls,points,width,depth,addWall,addOpening);
 addReturns(graph,addWall);
 const chimneyNotes=[];
 let stacks=0;
 for(const chase of chimneys.slice(0,24)){
  const id=stacks+1;
  if(!addChase(chase,id,graph,project,addWall))continue;
  stacks++;
  const fireplace=joinFireplace(project,part,points,chase.fireplace,toGeo);
  const material=chase.material==='masonry'?'masonry':chase.material==='siding'?'siding':'unconfirmed finish';
  chimneyNotes.push('Chimney '+id+' · '+material+' · '+Math.round(chase.width*12)+'″ × '+Math.round(chase.depth*12)+
    '″ · shaft top '+chase.height.toFixed(1)+' ft above floor · cap rise '+Math.round(chase.capHeight*12)+
    '″ · roof plane'+(chase.faceIndices.length===1?' ':'s ')+chase.faceIndices.map(n=>n+1).join(', ')+
    ' · elevation sheets '+chase.elevationSheets.join(', ')+'.'+(fireplace?' Angled masonry fireplace below, estimated to the porch ceiling.':''));
 }
 const builtWalls=getWalls(project);
 const fitted=builtWalls.filter(w=>w.profile?.resolution);
 const inferredNotes=[];
 const grouped=new Map();
 for(const ref of part.planSource.openings){
  if(!ref.detail.includes('inferred, verify on site'))continue;
  const o=project.wallOpenings.find(row=>row.id===ref.id);
  const wall=builtWalls.find(w=>w.id===o.wallId);
  const label=wall?.name?.split(' / ').at(-1)||'wall';
  const entry=label+' · '+o.kind.toLowerCase()+' '+Math.round(o.width*12)+'″ × '+Math.round(o.height*12)+'″';
  grouped.set(entry,(grouped.get(entry)||0)+1);
 }
 for(const [entry,n] of grouped){
  if(inferredNotes.length===10){inferredNotes.push('See Drawing references for the remaining inferred heights.');break;}
  inferredNotes.push('Verify inferred height · '+entry+(n>1?' ('+n+' openings)':'')+'.');
 }
 const byType=new Map();
 for(const w of fitted){
  const label=w.profile.resolution;
  if(!byType.has(label))byType.set(label,[]);
  byType.get(label).push(1+Number(w.id.slice(part.id.length+1)));
 }
 const omitted=openings.length+views.reduce((n,v)=>n+v.upper.length,0)-project.wallOpenings.length;
 const pitches=[...new Set(faces.map(f=>f.pitch))].sort((a,b)=>a-b).map(p=>p+'/12');
 const total=kind=>project.wallOpenings.filter(o=>o.kind===kind).length;
 const refs=(overhangs?.printed||[]).slice().sort((a,b)=>a.sheet-b.sheet);
 const printed=[];
 for(const type of ['stud','section']){
  const group=refs.filter(r=>r.type===type);
  const sizes=[...new Set(group.map(r=>r.inches))];
  if(sizes.length)printed.push(sizes.map(n=>n+'″').join(' / ')+(type==='stud'?' typical from stud face':' eave detail'));
 }
 const overhang=printed.length?printed.join(' · ')+' · ':
  overhangs?.typical!=null?'typical overhang about '+overhangs.typical+'″ · ':'';
 const notes=['Automatic draft · '+faces.length+' roof planes · '+total('Window')+' windows · '+total('Door')+' doors · '+total('Garage door')+' garage doors',
  'Scanned dimensions are estimates. Check wall cuts, setbacks and openings before ordering.',
  'Floor sheet '+source.floor+' · '+width.toFixed(1)+' × '+depth.toFixed(1)+' ft. Roof sheet '+source.roof+' · pitches '+pitches.join(', ')+'.',
  'Elevations on sheets '+[...new Set(views.map(v=>v.number))].join(', ')+' · '+upper+ ' upper windows · '+supportCount+' posts. '+adjusted+' heads adjusted. '+omitted+' candidates omitted.',
  fitted.length+' wall sections fitted · '+overhang+
    stacks+(stacks===1?' chimney':' chimneys')+' · '+(scheduled?scheduled+(scheduled===1?' height':' heights')+' from schedule · ':'')+inferred+(inferred===1?' opening height inferred.':' opening heights inferred.'),
  ...[...byType].map(([label,ids])=>label+' · wall '+ids.join(', ')+'.'),
  ...refs.slice(0,8).map(r=>'Overhang · sheet '+r.sheet+' · '+r.inches+'″ '+(r.type==='stud'?
    'typical from the face of stud unless noted otherwise.':'at the section detail, wall to fascia.')),
  ...(refs.length?['Check which edges use each detail. Plane offsets are traced estimates. No projection has been added to the drawn roof.']:[]),
  ...chimneyNotes,
  ...inferredNotes,
  stacks?'Roof cuts include full blanks. Verify shaft sizes, finishes, caps, clearances and flashing at the marked penetrations before cutting.':'No chimney confirmed. Check the roof drawing for penetrations.',
  'Verify opening heights and sills, roof steps and all field cuts. Estimates use matching openings or defaults when a view is blocked. Shared ridges and valleys at steps count once.'];
 const quoteNotes=notes.join('\n');
 if(overhangs?.notes.length){
  // When an inserted fireplace splits a run, the remaining wall and all
  // subsequent supports move forward in the numbered footprint.
  const shift=part.porchWalls;
  const updated=note=>!shift?.length?note:note.replace(/\bwall (\d+)/g,(old,id)=>
    Number(id)>shift[0]?'wall '+(Number(id)+shift.length):old);
  notes.push('Overhangs at import · estimated horizontal offsets from wall faces or post centers. Check unpaired edges against the drawings.',...overhangs.notes.map(updated));
 }
 part.planSource.notes=notes.slice(0,60);
 project.quote.notes=quoteNotes;
 const draft=parseProject(project);
 review.notes=notes;
 return draft;
}

