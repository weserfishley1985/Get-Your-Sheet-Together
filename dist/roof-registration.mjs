import {dimensionFeet} from './plan-recognition.mjs';
import {linesOn} from './cad-measurements.mjs';
import {distance} from './geometry.mjs';

const distinct=rows=>[...new Set(rows)];
const close=(a,b,tolerance)=>Math.abs(a-b)<=tolerance;
const next=(list,i)=>list[(i+1)%list.length];
const roundInch=n=>Math.round(n*12)/12;
const show=n=>Number(n.toFixed(3));

// Compare each orthogonal wall station with the linework under the roof.
// A station must occur on the same stroke layer as the other aligned walls.
// Voting by distinct offsets prevents a heavily hatched wall winning alone.
function offsets(known,lines,max){
 const votes=new Map();
 for(const [line,length] of lines){
  if(length<.75)continue;
  for(const k of known){
   const offset=line-k;
   if(offset<-.15||offset>max+.15)continue;
   const key=roundInch(offset);
   if(!votes.has(key))votes.set(key,new Map());
   const row=votes.get(key);
   row.set(k,Math.max(row.get(k)||0,Math.min(8,length)));
  }
 }
 const ranks=[...votes].filter(([,m])=>m.size>=Math.max(3,Math.ceil(.72*known.length)))
   .map(([shift,m])=>({shift,score:m.size*10+[...m.values()].reduce((a,b)=>a+b,0)}))
   .sort((a,b)=>b.score-a.score);
 if(!ranks.length||ranks[1]?.score>=ranks[0].score*.96)return null;
 return ranks[0].shift;
}

export function alignRoof(shell,roof,paths){
 const {footprint,width,depth}=shell;
 const {left,bottom,scale}=roof.bounds;
 const points=roof.planes.flatMap(p=>p.points);
 if(footprint.length<6||footprint.length>72||points.length>3200||!scale)return null;
 const maxX=Math.max(...points.map(p=>p.x)),maxY=Math.max(...points.map(p=>p.y));
 const layers=new Map();
 const px=p=>({x:(p.x-left)/scale,y:(bottom-p.y)/scale});
 for(const path of paths){
  if(!layers.has(path.color)){
   if(layers.size>=96)continue;
   layers.set(path.color,{x:new Map(),y:new Map(),lines:[]});
  }
  const row=layers.get(path.color);
  for(let i=1;i<path.length;i++){
   const a=px(path[i-1]),b=px(path[i]);
   if(a.x<-.2||a.y<-.2||a.x>maxX+.2||a.y>maxY+.2)continue;
   const axis=close(a.x,b.x,.01)?'x':close(a.y,b.y,.01)?'y':null;
   if(!axis)continue;
   const length=distance(a,b);
   if(length<.08)continue;
   const pos=roundInch(a[axis]);
   const line=row[axis];
   line.set(pos,(line.get(pos)||0)+length);
   row.lines.push({axis,a,b});
  }
 }
 const candidates=[];
 for(const layer of layers.values()){
  if(layer.lines.length<footprint.length||layer.lines.length>24000)continue;
  const x=offsets(distinct(footprint.map(q=>q.x)),layer.x,maxX-width);
  const y=offsets(distinct(footprint.map(q=>q.y)),layer.y,maxY-depth);
  if(x===null||y===null)continue;
  const shift={x,y};
  let hits=0;
  for(const [i,p] of footprint.entries()){
   const q=next(footprint,i),axis=close(p.x,q.x,.02)?'x':'y',along=axis==='x'?'y':'x';
   const lo=Math.min(p[along],q[along])+shift[along],hi=Math.max(p[along],q[along])+shift[along];
   let coverage=0;
   for(const r of layer.lines){
    if(r.axis!==axis||!close(p[axis]+shift[axis],r.a[axis],.1))continue;
    const a=r.a[along],b=r.b[along];
    coverage+=Math.max(0,Math.min(hi,Math.max(a,b))-Math.max(lo,Math.min(a,b)));
   }
   if(coverage>.1*(hi-lo))hits++;
  }
  if(hits>=footprint.length*.75)candidates.push({x,y,hits});
 }
 if(!candidates.length||candidates.some(c=>!close(c.x,candidates[0].x,.1)||!close(c.y,candidates[0].y,.1)))return null;
 return candidates[0];
}

// Read datum labels paired vertically with a local dimension. Some CAD PDFs
// overprint every string several times to simulate heavier line weights.
export function buildingLevels(pages){
 const records=[];
 for(const page of pages){
  const lines=linesOn(page).filter(l=>l.axis==='x');
  if(lines.length>3200||!lines.some(l=>/^(?:FRONT|REAR|LEFT|RIGHT|NORTH|EAST|WEST|SOUTH) (?:EXTERIOR )?ELEVATION$/.test(l.text)))continue;
  const labels=lines.filter(l=>/^(?:HIGHEST RIDGE|RIDGE|TOP OF WALL|TOP OF POST|TOP OF SLAB|TOP OF SUBFLOOR.*)$/.test(l.text));
  if(labels.length>120)continue;
  const dims=lines.filter(l=>/^\d+.*['"]$/.test(l.text)).map(l=>({...l,ft:dimensionFeet(l.text)})).filter(l=>l.ft!=null);
  for(const item of labels){
   const matches=dims.filter(d=>d.y>item.y+.45*item.height&&d.y<item.y+1.7*item.height&&
     Math.abs((item.x+item.right-d.x-d.right)/2)<item.height*.8);
   if(distinct(matches.map(d=>d.ft)).length!==1)continue;
   records.push({key:item.text,value:matches[0].ft,page:page.number});
  }
 }
 const levels=re=>distinct(records.filter(r=>re.test(r.key)).map(r=>r.value)).sort((a,b)=>a-b);
 const tops=levels(/^HIGHEST RIDGE$/),ridges=levels(/^RIDGE$/),walls=levels(/^TOP OF WALL$/);
 const floors=levels(/^TOP OF SUBFLOOR.*(?:2ND|SECOND)/),posts=levels(/^TOP OF POST$/),slab=levels(/^TOP OF SLAB$/);
 if(tops.length!==1||!walls.length||tops[0]<=walls.at(-1)||tops[0]>200||slab.some(z=>z!==0)||
    floors.length>1||posts.length>1||ridges.some(z=>z>tops[0]))return null;
 const highest=tops[0],wallHeight=walls.at(-1),floor=floors[0],post=posts[0];
 if(floor!=null&&(floor<=walls[0]||floor>=wallHeight))return null;
 const lower=post!=null?walls.find(z=>z>=post&&z<=post+2&&z<wallHeight):undefined;
 const page=records.find(r=>r.key==='HIGHEST RIDGE').page;
 return {highest,wallHeight,floor,lower,post,ridges,page};
}

// Positive rise from the low edge at p, expressed in feet.
const directions={South:[0,-1],North:[0,1],West:[-1,0],East:[1,0]};
function surface(plane){
 const [dx,dy]=directions[plane.side];
 const station=p=>dx*p.x+dy*p.y;
 const lo=Math.max(...plane.points.map(station)),hi=Math.min(...plane.points.map(station));
 const rise=p=>(lo-station(p))*plane.pitch/12;
 return {rise,peak:(lo-hi)*plane.pitch/12,dx,dy};
}
function commonEdge(a,b,c,d){
 const den=distance(a,b);
 if(den<.45||distance(c,d)<.45)return null;
 const dx=(b.x-a.x)/den,dy=(b.y-a.y)/den;
 const off=p=>Math.abs((p.x-a.x)*dy-(p.y-a.y)*dx);
 if(off(c)>.07||off(d)>.07)return null;
 const station=p=>(p.x-a.x)*dx+(p.y-a.y)*dy;
 const u=station(c),v=station(d);
 if(v>=u)return null;
 const start=Math.max(0,v),end=Math.min(den,u);
 if(end-start<.45)return null;
 const at=t=>({x:a.x+dx*t,y:a.y+dy*t});
 return {p:at(start),q:at(end),span:end-start};
}

// Propagate a single ridge datum only through actual overlapping line segments
// whose two endpoints agree under the measured pitches. Detached porch roofs
// must have a separate lower level supported by a post and a wall callout.
export function solveElevations(planes,levels){
 if(!levels||planes.length<3||planes.length>64||
    planes.reduce((n,p)=>n+p.points.length,0)>900)return null;
 const surfaces=planes.map(surface),joints=[];
 for(let i=0;i<planes.length;i++)for(let j=0;j<i;j++){
  // A return under a rake shares the host's low corner only. Joining
  // other apparent overlaps in plan would impose a false elevation.
  if(planes[i].returnHost!=null||planes[j].returnHost!=null)continue;
  const a=planes[i].points,b=planes[j].points,s=surfaces[i],t=surfaces[j];
  for(let u=0;u<a.length;u++)for(let v=0;v<b.length;v++){
   const shared=commonEdge(a[u],next(a,u),b[v],next(b,v));
   if(!shared)continue;
   const {p,q,span}=shared;
   const dp=s.rise(p)-t.rise(p),dq=s.rise(q)-t.rise(q);
   if(!close(dp,dq,.09))continue;
   const ridge=s.dx===-t.dx&&s.dy===-t.dy&&[p,q].every(c=>close(s.rise(c),s.peak,.08)&&close(t.rise(c),t.peak,.08));
   joints.push({i,j,delta:(dp+dq)/2,ridge,span});
  }
 }
 const ridges=joints.filter(j=>j.ridge).sort((a,b)=>b.span-a.span);
 if(!ridges.length)return null;
 const anchor=ridges[0].i;
 const eaves=planes.map(()=>undefined);
 eaves[anchor]=levels.highest-surfaces[anchor].peak;
 for(let pass=0;pass<planes.length;pass++){
  let changed=false;
  for(const {i,j,delta} of joints){
   if(eaves[i]!=null&&eaves[j]==null){eaves[j]=eaves[i]+delta;changed=true;}
   if(eaves[j]!=null&&eaves[i]==null){eaves[i]=eaves[j]-delta;changed=true;}
   if(eaves[i]!=null&&!close(eaves[i]+delta,eaves[j],.12))return null;
  }
  if(!changed)break;
 }
 const lower=[];
 for(const [i,face] of planes.entries()){
  if(face.returnHost!=null){
   const host=face.returnHost;
   if(!Number.isInteger(host)||host<0||host>=i||planes[host].returnHost!=null||
      planes[host].pitch!==face.pitch||lower.includes(host))return null;
   eaves[i]=eaves[host];
  }else if(eaves[i]==null){
   if(levels.lower==null||face.pitch>=planes[anchor].pitch||ridges.some(r=>r.i===i||r.j===i))return null;
   eaves[i]=levels.lower;lower.push(i);
  }
  if(!(eaves[i]>0)||eaves[i]+surfaces[i].peak>levels.highest+.12)return null;
 }
 if(joints.some(({i,j,delta})=>!close(eaves[i]+delta,eaves[j],.12)))return null;
 const peaks=distinct(ridges.map(r=>eaves[r.i]+surfaces[r.i].peak));
 if(levels.ridges.length&&!levels.ridges.every(z=>peaks.some(h=>close(h,z,.25))||
    planes.some((p,i)=>p.returnHost==null&&!lower.includes(i)&&close(z,eaves[i]+surfaces[i].peak,.25))))return null;
 return {eaves,lower,peaks,mainPitch:planes[anchor].pitch};
}
export function describeRegistration(levels,shift,shell,roof,solution){
 return [
  'Sheet '+roof.bounds.number+' · Matched the roof underlay to '+shift.hits+' of '+shell.footprint.length+' exterior wall segments. Model north points up the plan.',
  'Sheet '+levels.page+' · Highest ridge '+show(levels.highest)+' ft'+(levels.floor?', second floor '+show(levels.floor)+' ft':'')+'. Roof heights follow the slope arrows and shared ridges and valleys.',
  ...(solution.lower.length?['Lower roof edges are estimated at the '+show(levels.lower)+' ft wall datum. Check the porch fascia, posts and flashing against the sections.']:[]),
  'Check the sloped wall tops, ridge and valley cuts, returns, and changes in siding. The model represents the exterior only.'
 ];
}
