import {FT,area,distance,project,unproject,validPolygon,junctionReport,vertexJunctionReport} from './geometry.mjs';

// Model in a local metric frame. For each maximal inscribed rectangle,
// the nearest supporting edge determines its roof height. Taking the upper
// envelope joins the wings. The creases below that envelope are discarded.
const EPS=1e-7;
const cross=(a,b,c)=>(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
const dot=(u,v)=>u.x*v.x+u.y*v.y;
const turn=(points,i)=>cross(points[(i+points.length-1)%points.length],points[i],points[(i+1)%points.length]);
const mean=ps=>({x:ps.reduce((s,p)=>s+p.x,0)/ps.length,y:ps.reduce((s,p)=>s+p.y,0)/ps.length});
const wrap=a=>(a+360)%360;
const rotate=(p,t)=>({x:p.x*Math.cos(t)-p.y*Math.sin(t),y:p.x*Math.sin(t)+p.y*Math.cos(t)});
const normal=(a,b)=>({x:(a.y-b.y)/distance(a,b),y:(b.x-a.x)/distance(a,b)});
const same=(a,b)=>distance(a,b)<EPS;
const coord=p=>Math.round(p.x*1e6)+','+Math.round(p.y*1e6);
const run=(line,p)=>dot(line,p)+line.c;
const azimuth=(n,angle)=>wrap(Math.atan2(-n.x,-n.y)*180/Math.PI-angle*180/Math.PI);

// Remove redundant points, preserving the entire outside ring.
function simplify(ps){
 return ps.filter((p,i)=>Math.abs(turn(ps,i))>EPS);
}
function frame(points){
 const edges=points.map((a,i)=>{
  const b=points[(i+1)%points.length];
  return {length:distance(a,b),angle:Math.atan2(b.y-a.y,b.x-a.x)};
 });
 const phase=fn=>edges.reduce((s,e)=>s+e.length*fn(4*e.angle),0);
 let angle=Math.atan2(phase(Math.sin),phase(Math.cos))/4;
 // Project files represent azimuth through 359 degrees inclusive.
 const adjusted=angle>0&&angle<Math.PI/180?Math.round(angle*180/Math.PI)*Math.PI/180:angle;
 const xy=points.map(p=>rotate(p,-angle));
 const lines=xy.map((a,i)=>{
  const b=xy[(i+1)%xy.length],key=Math.abs(b.x-a.x)<Math.abs(b.y-a.y)?'x':'y';
  return {key,value:(a[key]+b[key])/2,err:Math.abs(a[key]-b[key])/distance(a,b)};
 });
 if(lines.some((l,i)=>l.err>.16||l.key===lines[(i+1)%lines.length].key))return null;
 // Coalesce short quantization discrepancies between aligned walls.
 for(const key of ['x','y']){
  const ordered=lines.filter(l=>l.key===key).sort((a,b)=>a.value-b.value);
  for(let i=0;i<ordered.length;){
   let j=i+1;
   while(j<ordered.length&&ordered[j].value-ordered[i].value<.18)j++;
   const value=ordered.slice(i,j).reduce((s,l)=>s+l.value,0)/(j-i);
   for(;i<j;i++)ordered[i].value=value;
  }
 }
 const raw=lines.map((l,i)=>{
  const prev=lines[(i+lines.length-1)%lines.length];
  return {[l.key]:l.value,[prev.key]:prev.value};
 });
 if(!validPolygon(raw))return null;
 // Match nominally equal spans across different tangent-plane origins.
 for(const key of ['x','y']){
  const zero=Math.min(...raw.map(p=>p[key]));
  for(const p of raw)p[key]=zero+Math.round((p[key]-zero)*1000)/1000;
 }
 const scale=Math.sqrt(area(xy)/area(raw));
 if(Math.abs(scale-1)>.025)return null;
 const ring=raw.map(p=>({x:p.x*scale,y:p.y*scale}));
 const offset=Math.max(...ring.map((p,i)=>distance(rotate(p,adjusted),points[i])));
 if(offset>.65)return null;
 return {ring,offset,angle:adjusted};
}

function inside(p,ring){
 let ok=false;
 for(let i=0,j=ring.length-1;i<ring.length;j=i++){
  const a=ring[i],b=ring[j];
  if((a.y>p.y)!==(b.y>p.y)&&p.x<a.x+(b.x-a.x)*(p.y-a.y)/(b.y-a.y))ok=!ok;
 }
 return ok;
}
function cover(ring,lines){
 const sorted=k=>[...new Set(ring.map(p=>p[k]))].sort((a,b)=>a-b);
 const x=sorted('x'),y=sorted('y');
 const columns=x.slice(1).map((right,i)=>y.slice(1).map((top,j)=>inside({x:(x[i]+right)/2,y:(y[j]+top)/2},ring)));
 const sets=[];
 const find=(nx,ny,c)=>lines.findIndex(l=>Math.abs(l.x-nx)<EPS&&Math.abs(l.y-ny)<EPS&&Math.abs(l.c-c)<EPS);
 for(let i=0;i<columns.length;i++){
  let rows=columns[i].slice();
  for(let j=i;j<columns.length;j++){
   rows=rows.map((v,k)=>v&&columns[j][k]);
   for(let k=0;k<rows.length;k++){
    if(!rows[k])continue;
    const lo=k;
    while(rows[k+1])k++;
    const canGrow=a=>a&&a.slice(lo,k+1).every(Boolean);
    if(canGrow(columns[i-1])||canGrow(columns[j+1]))continue;
    const sides=[find(1,0,-x[i]),find(-1,0,x[j+1]),find(0,1,-y[lo]),find(0,-1,y[k+1])];
    if(sides.includes(-1))return null;
    sets.push(sides);
   }
  }
 }
 return sets;
}

function prepare(xy){
 const ortho=frame(xy);
 if(!ortho&&xy.some((p,i)=>turn(xy,i)<-EPS))return null;
 const {ring,angle,offset}=ortho||{ring:xy,angle:0,offset:0};
 const lines=[],ends=[];
 for(let i=0;i<ring.length;i++){
  const a=ring[i],b=ring[(i+1)%ring.length],n=normal(a,b);
  if(lines.some(l=>Math.abs(run(l,a))<EPS&&dot(l,n)>1-EPS))continue;
  const direction=azimuth(n,angle);
  if(direction>359+EPS&&direction<360-EPS)return null;
  if(ortho&&turn(ring,i)>0&&turn(ring,(i+1)%ring.length)>0)ends.push(lines.length);
  lines.push({...n,c:-dot(n,a),bearing:direction>359.5?0:Math.min(359,direction)});
 }
 const sets=ortho?cover(ring,lines):[lines.map((_,i)=>i)];
 if(!sets?.length||sets.length>60)return null;
 return {ring,angle,offset,lines,sets,ends,orthogonal:!!ortho};
}

// cover() orders the supports west, east, south, north in the local
// frame. On a square use the local x axis for the long-ridge option.
function gableEnds(model,set,long){
 const [w,e,s,n]=set.map(i=>model.lines[i].c);
 return (w+e>=s+n-EPS)===long?set.slice(0,2):set.slice(2);
}

// A supporting line may be a gable end of one wing and an eave of
// another. Retain both clipping boundaries and compare heights only
// on the slopes that are active in that particular wing.
function gabledModel(model,long){
 if(!model.orthogonal)return null;
 const sets=model.sets.map(set=>{
  const wing=set.slice();
  wing.ends=gableEnds(model,set,long);
  return wing;
 });
 const inactive=new Set(model.lines.map((_,i)=>i));
 for(const set of sets)for(const j of set)if(!set.ends.includes(j))inactive.delete(j);
 return {...model,sets,inactive};
}

// Signed distances are in metres. An end modeled as a gable still clips
// the footprint, but it does not contribute a descending roof face.
function envelope(ds,sets,gables){
 let best=-Infinity;
 for(const set of sets){
  let lo=Infinity;
  for(const j of set){
   if(ds[j]<-EPS){lo=-Infinity;break;}
   if(!gables.has(j)&&!set.ends?.includes(j))lo=Math.min(lo,ds[j]);
  }
  if(lo>best)best=lo;
 }
 return best;
}

// The public height grid measures feet above local ground and also includes
// trees. Ignore the mixed boundary pixels. Use a robust, bounded fit so a
// vent, chimney or isolated high return cannot determine the pitch.
function observations(model,evidence,origin){
 const grid=evidence?.heightGrid,span=evidence?.span;
 if(!grid?.data||!evidence.origin||!Number.isFinite(span)||span<=0||
    ![grid.width,grid.height].every(n=>Number.isInteger(n)&&n>0)||
    grid.width*grid.height>260000||grid.data.length!==grid.width*grid.height)return [];
 const {width:w,height:h,data}=grid,shift=project(evidence.origin,origin);
 // A patch covering just one slope must not turn a gable into a shed.
 if(model.ring.some(v=>{
  const p=rotate(v,model.angle);
  return !(Math.max(Math.abs(p.x-shift.x),Math.abs(p.y-shift.y))<=span/2+.5);
 }))return [];
 const stride=Math.max(1,Math.round(.45*w/span)),samples=[],closed=new Set();
 let expected=0;
 for(let j=0;j<h;j+=stride)for(let i=0;i<w;i+=stride){
  const p=rotate({x:shift.x+span*((i+.5)/w-.5),y:shift.y+span*(.5-(j+.5)/h)},-model.angle);
  const ds=model.lines.map(l=>run(l,p));
  if(envelope(ds,model.sets,closed)<.5)continue;
  expected++;
  const z=data[j*w+i];
  if(z>=4&&z<175&&Number.isFinite(z))samples.push({ds,z});
 }
 if(samples.length<Math.max(28,expected*.6))return [];
 const skip=Math.ceil(samples.length/1800);
 return samples.filter((p,i)=>i%skip===0);
}
function regression(samples,x){
 let base=0,slope=0,error=Infinity;
 const n=x.length;
 for(let pass=0;pass<5;pass++){
  let w=0,a=0,b=0,c=0,d=0;
  for(let i=0;i<n;i++){
   const t=x[i],y=samples[i].z,r=Math.abs(y-base-slope*t);
   const k=!pass?1:1/(1+(r/1.4)**2);
   w+=k;a+=k*t;b+=k*y;c+=k*t*t;d+=k*t*y;
  }
  slope=(w*d-a*b)/(w*c-a*a||1);
  base=(b-a*slope)/w;
 }
 const loss=(p,b)=>samples.reduce((s,r,i)=>s+Math.min(4,(r.z-b-p*x[i])**2),0)/n;
 error=loss(slope,base);
 return {pitch:slope*12*FT,base,error};
}
function chooseRoof(model,obs){
 const none=new Set(),assumed={pitch:4,eave:10,gables:none,basis:'assumed'};
 if(!obs.length)return assumed;
 const evaluate=gs=>regression(obs,obs.map(s=>envelope(s.ds,model.sets,gs)));
 let fit=evaluate(none),gables=none;
 const flat=regression(obs,obs.map(()=>0));
 // Test complete ridges in both directions before the greedy search.
 // Two shallow end faces can each be below the improvement threshold
 // alone. Require actual height samples in both disputed end regions.
 if(model.orthogonal&&model.ring.length===4){
  const set=model.sets[0];
  for(const long of [true,false]){
   const pair=gableEnds(model,set,long);
   if(!pair.every(j=>obs.filter(({ds})=>set.every(k=>k===j||ds[k]>ds[j]+.35)).length>=5))continue;
   const candidate=new Set(pair),alt=evaluate(candidate);
   if(alt.pitch>=.49&&alt.pitch<=20&&alt.error<fit.error-Math.max(.003,fit.error*.1)){
    fit=alt;gables=candidate;
   }
  }
 }
 // Test exposed rectangular ends individually. Changing an end must explain
 // a measurable fraction of the residual, not merely remove a tiny facet.
 for(let pass=0;pass<Math.min(8,model.ends.length);pass++){
  let next=null;
  for(const j of model.ends){
   if(gables.has(j))continue;
   const candidate=new Set([...gables,j]);
   // Each wing needs at least one pair of opposing eaves.
   if(model.sets.some(set=>{
    const active=set.filter(id=>!candidate.has(id));
    return !active.some(a=>active.some(b=>dot(model.lines[a],model.lines[b])<-.999));
   }))continue;
   const alt=evaluate(candidate);
   if(alt.pitch>=1&&alt.pitch<=20&&alt.error<fit.error-Math.max(.026,fit.error*.075)&&
      (!next||alt.error<next.fit.error))next={fit:alt,gables:candidate};
  }
  if(!next)break;
  fit=next.fit;gables=next.gables;
 }
 const quarter=x=>Math.round(x*4)/4;
 // A consistently tilted single plane may be a shed roof.
 let shed=null;
 for(const [i,line] of model.lines.entries()){
  if(model.ring.some(p=>run(line,p)<-EPS))continue;
  const alt=regression(obs,obs.map(s=>s.ds[i]));
  if(alt.pitch>=.49&&alt.pitch<=20&&alt.base>=4&&alt.error<Math.min(.65,fit.error*.55,flat.error*.45)&&
     (!shed||alt.error<shed.error))shed={...alt,i};
 }
 if(shed)return {pitch:quarter(shed.pitch),eave:quarter(shed.base),shed:shed.i,gables:none,basis:'lidar'};
 if(flat.error<.16&&(fit.pitch<.49||fit.error>=flat.error*.8)){
  return {pitch:0,eave:quarter(flat.base),gables:none,basis:'lidar'};
 }
 if(fit.pitch<.49||fit.pitch>20||fit.base<4||fit.base>155||fit.error>1.25||fit.error>flat.error*.83)return assumed;
 const pitch=quarter(fit.pitch);
 const offsets=obs.map(s=>s.z-envelope(s.ds,model.sets,gables)*pitch/12/FT).sort((a,b)=>a-b);
 return {pitch,eave:quarter(offsets[Math.floor(offsets.length/2)]),gables,basis:'lidar'};
}

// A rectangle may have gables even where height coverage is missing.
// Look for a strong, consistent brightness break along its center ridge,
// including both ends where a hip would instead slope in one direction.
// Only the independent OSIP/NAIP raster is passed here. A photo cannot
// establish scale in the vertical direction, so keep the assumed heights.
function photoGable(model,evidence,origin){
 if(model.ring.length!==4||model.ends.length!==4||!evidence?.photo||!evidence.origin)return null;
 const {width,height,data}=evidence.photo,span=evidence.span;
 if(!data||!Number.isFinite(span)||span<=0||![width,height].every(n=>Number.isInteger(n)&&n>0)||
    data.length!==4*width*height)return null;
 const offset=project(evidence.origin,origin);
 function gray(pt){
  const p=rotate(pt,model.angle);
  const x=Math.floor(width*(.5+(p.x-offset.x)/span)),y=Math.floor(height*(.5-(p.y-offset.y)/span));
  if(x<0||y<0||x>=width||y>=height)return NaN;
  const i=4*(y*width+x),r=data[i],g=data[i+1],b=data[i+2];
  if(data[i+3]<200||g>Math.max(r,b)+10||r+g+b<60)return NaN;
  return .3*r+.59*g+.11*b;
 }
 const median=values=>values.slice().sort((a,b)=>a-b)[Math.floor(values.length/2)];
 const ring=model.ring;
 function along(index){
  const a=ring[index],b=ring[index+1],c=ring[index+2];
  const half=distance(a,b)/2,length=distance(b,c);
  if(half<2.5||length<7)return null;
  const center=mean([a,b]),axis=normal(a,b),across=normal(b,c);
  const steps=[];
  for(let i=0;i<15;i++){
   const inset=Math.min(half*.3,length*.12);
   const s=inset+(length-2*inset)*i/14;
   const tone=d=>gray({x:center.x+s*axis.x+d*across.x,y:center.y+s*axis.y+d*across.y});
   const plus=[],minus=[];
   for(const f of [.12,.22,.34,.47]){
    plus.push(tone(half*f));minus.push(tone(-half*f));
   }
   if(![...plus,...minus].every(Number.isFinite)){steps.push(NaN);continue;}
   const left=median(plus),right=median(minus);
   const spread=median([...plus.map(v=>Math.abs(v-left)),...minus.map(v=>Math.abs(v-right))]);
   // A broad shadow or a smooth brightness ramp does not establish
   // a ridge. Require a sharp local break near the proposed center.
   const near=Math.max(span/width,.25);
   const delta=tone(near)-tone(-near);
   steps.push(spread<=9&&delta*(left-right)>.45*(left-right)**2?left-right:NaN);
  }
  const jump=median(steps.filter(Number.isFinite));
  const agrees=v=>Math.sign(v)===Math.sign(jump)&&Math.abs(v)>=Math.max(12,Math.abs(jump)*.55);
  if(!(Math.abs(jump)>=19)||steps.filter(agrees).length<12||!agrees(steps[0])||!agrees(steps.at(-1)))return null;
  return new Set([index,index+2]);
 }
 const first=along(0),second=along(1);
 return first&&second?null:first||second;
}

// Build the exact planar subdivision for one support at a time. A cell
// needs to split only where another plane crosses this plane, or where an
// open gable stops. Cancel paired edges before returning whole roof faces.
function bisect(poly,l){
 const a=[],b=[];
 for(let i=0;i<poly.length;i++){
  const p=poly[i],q=poly[(i+1)%poly.length],u=run(l,p),v=run(l,q);
  if(u>=-EPS)a.push(p);
  if(u<=EPS)b.push(p);
  if(Math.min(u,v)<-EPS&&Math.max(u,v)>EPS){
   const t=u/(u-v),r={x:p.x+(q.x-p.x)*t,y:p.y+(q.y-p.y)*t};
   a.push(r);b.push(r);
  }
 }
 return [a,b].filter(r=>r.length>=3&&area(r)>1e-9);
}
function boundary(cells){
 const edges=new Map();
 for(const ps of cells)ps.forEach((a,i)=>{
  const b=ps[(i+1)%ps.length],key=coord(a),end=coord(b);
  if(key===end)return;
  if(!edges.delete(end+'|'+key))edges.set(key+'|'+end,{a,key,end});
 });
 const loops=[];
 while(edges.size){
  const first=edges.values().next().value;
  let step=first;
  const poly=[];
  do{
   if(!step||poly.length>1200)return null;
   poly.push(step.a);edges.delete(step.key+'|'+step.end);
   if(step.end===first.key)break;
   step=Array.from(edges.values()).find(e=>e.key===step.end);
  }while(true);
  // Two equal-height patches may meet at a single ridge vertex. Split
  // the walk at repeated vertices before dropping collinear points.
  const path=[],seen=new Map();
  for(const p of [...poly,poly[0]]){
   const key=coord(p);
   if(seen.has(key)){
    const loop=path.splice(seen.get(key));
    for(const q of loop)seen.delete(coord(q));
    const points=simplify(loop);
    if(!validPolygon(points)||points.reduce((sum,q,i)=>sum+cross({x:0,y:0},q,points[(i+1)%points.length]),0)<=0)return null;
    loops.push(points);
   }
   seen.set(key,path.length);
   path.push(p);
  }
 }
 return loops;
}
// Offset wings can imply different heights at the same wall. For an
// explicitly chosen gable, try a single centered ridge axis clipped to
// the actual footprint. Subdivide first so a recess can split a slope
// into distinct patches without bridging across the empty space.
function singleRidge(model,long){
 const {ring,lines}=model;
 const sorted=k=>[...new Set(ring.map(p=>p[k]))].sort((a,b)=>a-b);
 const xs=sorted('x'),ys=sorted('y');
 const acrossY=(xs.at(-1)-xs[0]>=ys.at(-1)-ys[0]-EPS)===long;
 const axis=acrossY?'y':'x',stations=acrossY?ys:xs;
 const low=stations[0],high=stations.at(-1),mid=(low+high)/2;
 if(!stations.some(v=>Math.abs(v-mid)<EPS))stations.push(mid);
 stations.sort((a,b)=>a-b);
 const halves=[[],[]];
 for(let i=1;i<xs.length;i++)for(let j=1;j<ys.length;j++){
  const x=xs[i-1],y=ys[j-1],right=xs[i],top=ys[j];
  const center={x:(x+right)/2,y:(y+top)/2};
  if(!inside(center,ring))continue;
  halves[center[axis]<mid?0:1].push([{x,y},{x:right,y},{x:right,y:top},{x,y:top}]);
 }
 const pieces=[];
 for(const [side,cells] of halves.entries()){
  const line=lines.find(l=>Math.abs(l[axis]-(side?-1:1))<EPS&&Math.abs(l.c-(side?high:-low))<EPS);
  const loops=boundary(cells);
  if(!line||!loops?.length)return null;
  for(const points of loops)pieces.push({points,line});
 }
 return pieces;
}
function facets(model,roof){
 if(model.singleRidge)return singleRidge(model,model.singleRidge==='gable-long');
 const {lines,sets,ring}=model,{gables}=roof;
 if(roof.pitch===0||roof.shed!=null)return [{points:ring,line:lines[roof.shed??0]}];
 const xs=ring.map(p=>p.x),ys=ring.map(p=>p.y);
 const w=Math.min(...xs),e=Math.max(...xs),s=Math.min(...ys),n=Math.max(...ys);
 const box=[{x:w,y:s},{x:e,y:s},{x:e,y:n},{x:w,y:n}];
 const faces=[];
 for(const [i,f] of lines.entries()){
  if(gables.has(i)||model.inactive?.has(i))continue;
  let cells=[box];
  for(let j=0;j<lines.length;j++){
   const g=lines[j],l=j===i||gables.has(j)?g:{x:g.x-f.x,y:g.y-f.y,c:g.c-f.c};
   cells=cells.flatMap(p=>bisect(p,l));
   if(model.inactive&&j!==i)cells=cells.flatMap(p=>bisect(p,g));
   if(cells.length>2600)return null;
  }
  const patches=cells.filter(c=>{
   const p=mean(c),d=lines.map(l=>run(l,p));
   return d[i]>0&&Math.abs(envelope(d,sets,gables)-d[i])<EPS;
  });
  const loops=boundary(patches);
  if(!loops)return null;
  for(const points of loops)faces.push({points,line:f});
 }
 return faces;
}

function between(a,b,p){
 return Math.abs(cross(a,b,p))<EPS&&dot({x:p.x-a.x,y:p.y-a.y},{x:p.x-b.x,y:p.y-b.y})<=EPS;
}
function join(model,roof,origin){
 const pieces=facets(model,roof);
 if(!pieces?.length||pieces.length>64)return null;
 const {ring,angle}=model;
 const geo=p=>unproject(rotate(p,angle),origin);
 const all=[...new Map([...ring,...pieces.flatMap(f=>f.points)].map(p=>[coord(p),p])).values()];
 // Split collinear edges on both sides of each junction so shared length
 // and trim are counted once. The same endpoint must share a height.
 const edges=new Map(),counts={ridge:0,hip:0,valley:0},faces=[];
 let total=0,perimeter=0;
 for(const {points:ps,line} of pieces){
  const points=ps.flatMap((a,i)=>{
   const b=ps[(i+1)%ps.length];
   return all.filter(p=>between(a,b,p)&&!same(p,b)).sort((p,q)=>distance(a,p)-distance(a,q));
  });
  if(!validPolygon(points)||points.length>100||new Set(points.map(coord)).size!==points.length)return null;
  total+=area(points);
  const low=Math.min(...points.map(p=>run(line,p)));
  const bottom=low<EPS?0:low;
  const eave=roof.eave+bottom*roof.pitch/12/FT;
  const face={id:'aerial-'+faces.length,points:points.map(geo),edges:[],bearing:line.bearing,eave,pitch:roof.pitch};
  faces.push(face);
  for(let i=0;i<points.length;i++){
   const a=points[i],b=points[(i+1)%points.length];
   const key=[coord(a),coord(b)].sort().join('|');
   if(!edges.has(key))edges.set(key,[]);
   edges.get(key).push({a,b,face,line,i});
  }
 }
 if(Math.abs(total-area(ring))>.001)return null;
 for(const list of edges.values()){
  const {a,b,face,line,i}=list[0];
  const level=Math.abs(run(line,a)-run(line,b))<EPS;
  if(list.length===1){
   if(!ring.some((p,j)=>between(p,ring[(j+1)%ring.length],a)&&between(p,ring[(j+1)%ring.length],b)))return null;
   perimeter+=distance(a,b);
   const drains=model.singleRidge&&dot(normal(a,b),line)>0;
   face.edges[i]=!roof.pitch?'Eave':!level?'Rake':drains||run(line,a)<=.01?'Eave':'Flashing';
  }else{
   const other=list[1];
   if(list.length!==2||!same(a,other.b)||!same(b,other.a))return null;
   const along=normal(a,b),u=dot(along,line),v=dot(along,other.line);
   if(u*v>=-1e-9)return null;
   const kind=u>0?'Valley':level?'Ridge':'Hip';
   face.edges[i]=other.face.edges[other.i]=kind;
   counts[kind.toLowerCase()]++;
  }
 }
 const outside=ring.reduce((v,p,i)=>v+distance(p,ring[(i+1)%ring.length]),0);
 if(Math.abs(perimeter-outside)>.001||junctionReport(faces,origin,.001).some(j=>j.status!=='aligned')||
    vertexJunctionReport(faces,origin,.001).some(j=>j.status!=='aligned'))return null;
 return {origin,footprint:ring.map(geo),faces,counts,wallHeight:roof.eave};
}

function inferredShape(model,roof){
 if(!roof.pitch)return 'flat';
 if(roof.shed!=null)return 'shed';
 if(!roof.gables.size)return 'hip';
 if(model.ring.length===4&&roof.gables.size===2){
  return gableEnds(model,model.sets[0],true).every(i=>roof.gables.has(i))?'gable-long':'gable-short';
 }
 return 'mixed';
}

export function inferAerialRoof(points,evidence,options={}){
 if(!options||typeof options!=='object'||Array.isArray(options))return null;
 const {shape='auto',pitch:rise,eave:height}=options;
 if(!['auto','hip','flat','gable-long','gable-short'].includes(shape)||
    (rise!==undefined&&(!Number.isFinite(rise)||rise<0||rise>24))||
    (height!==undefined&&(!Number.isFinite(height)||height<=0||height>200))||
    (shape==='flat'&&rise>0)||(shape!=='auto'&&shape!=='flat'&&rise===0))return null;
 if(!Array.isArray(points)||points.length<3||points.length>100||
    points.some(p=>!Number.isFinite(p?.lat)||Math.abs(p.lat)>85||!Number.isFinite(p.lng)||Math.abs(p.lng)>180))return null;
 const origin={lat:points.reduce((s,p)=>s+p.lat,0)/points.length,lng:points.reduce((s,p)=>s+p.lng,0)/points.length};
 const ps=points.map(p=>project(p,origin));
 if(!validPolygon(ps)||ps.some(p=>Math.hypot(p.x,p.y)>160)||area(ps)<6)return null;
 const xy=simplify(ps);
 if(xy.length<3||xy.length>36||!validPolygon(xy))return null;
 if(xy.reduce((s,p,i)=>s+cross({x:0,y:0},p,xy[(i+1)%xy.length]),0)<0)xy.reverse();
 let model=prepare(xy);
 if(!model)return null;
 const samples=observations(model,evidence,origin);
 let roof=chooseRoof(model,samples);
 if(shape==='auto'&&rise!==0&&roof.basis==='assumed'&&!samples.length){
  const ends=photoGable(model,evidence,origin);
  if(ends)roof={...roof,gables:ends,basis:'imagery'};
 }
 const forced=shape!=='auto'||rise!==undefined||height!==undefined;
 const detected=inferredShape(model,roof);
 let resolved=detected;
 if(shape!=='auto'||rise===0||(rise>0&&resolved==='flat')){
  resolved=rise===0?'flat':shape==='auto'?'hip':shape;
  if(resolved.startsWith('gable-')){
   model=gabledModel(model,resolved==='gable-long');
   if(!model)return null;
  }
  roof={pitch:resolved==='flat'?0:roof.pitch||4,eave:roof.eave,gables:new Set(),basis:roof.basis};
 }
 roof={...roof,pitch:rise??roof.pitch,eave:height??roof.eave};
 let result=join(model,roof,origin);
 if(shape.startsWith('gable-')&&model.orthogonal&&(!result||!result.counts.ridge)){
  model={...model,singleRidge:shape};
  result=join(model,roof,origin);
 }
 if(!result&&shape==='auto'&&roof.gables.size){
  roof={pitch:rise??4,eave:height??10,gables:new Set(),basis:'assumed'};
  resolved='hip';
  result=join(model,roof,origin);
 }
 if(!result||result.faces.some(f=>f.eave>200)||(resolved.startsWith('gable-')&&!result.counts.ridge))return null;
 const {pitch,eave}=roof;
 const autoShape=shape==='auto'&&rise!==0;
 const fittedShape=autoShape&&resolved===detected&&roof.basis!=='assumed';
 const fittedPitch=rise===undefined&&pitch>0&&roof.basis==='lidar'&&detected!=='flat';
 const fittedHeight=height===undefined&&roof.basis==='lidar';
 const basis=forced&&!fittedShape&&!fittedPitch&&!fittedHeight?'manual':roof.basis;
 const label={'gable-long':'Gable along long side','gable-short':'Gable along short side',hip:'Hip',flat:'Flat',shed:'Shed',mixed:'Mixed roof'};
 const source=forced?([label[resolved]+(autoShape&&!fittedShape?' (assumed)':''),
  basis==='lidar'?'lidar estimate with edits':basis==='imagery'?'imagery estimate with edits':'selected settings',
  rise===undefined&&pitch>0&&!fittedPitch?'assumed pitch':'',
  height===undefined&&!fittedHeight?'assumed eave':''].filter(Boolean).join(' · ')):
  basis==='lidar'?'Lidar estimate':basis==='imagery'?'Likely gable from imagery · assumed dimensions':'Assumed hip roof';
 const note=source+' · '+pitch+'/12 · '+eave+' ft eaves. Verify shape, pitch and heights.'+
  (model.singleRidge?' Separate wings could not be joined. Assumed a single ridge axis clipped to the outline.':'')+
  (model.offset>.04?' Squared corners may shift up to '+Math.ceil(model.offset/FT*12)+' in.':'');
 return {...result,pitch,basis,note,shape:resolved,singleRidge:!!model.singleRidge};
}

