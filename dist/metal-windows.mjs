// Elevations plotted from CAD storefronts use a pair of opposing filled
// triangles for each pane. Work in the printed coordinate system and fit the
// whole elevation to the plan before measuring individual pieces of glass.
const inch=x=>Math.round(x*12)/12;
const midpoint=r=>(r.l+r.r)/2;
function linework(paths){
 const triangles=new Map(),glazing=[],vertical=[],horizontal=[];
 for(const path of paths){
  for(let i=1;i<path.length;i++){
   const p=path[i-1],q=path[i];
   if(Math.abs(p.x-q.x)<.01)vertical.push({x:p.x,t:Math.min(p.y,q.y),b:Math.max(p.y,q.y)});
   if(Math.abs(p.y-q.y)<.01)horizontal.push({y:p.y,l:Math.min(p.x,q.x),r:Math.max(p.x,q.x)});
  }
  if(path.length!==4||path[0].x!==path[3].x||path[0].y!==path[3].y)continue;
  const xs=path.map(p=>p.x),ys=path.map(p=>p.y);
  const l=Math.min(...xs),r=Math.max(...xs),t=Math.min(...ys),b=Math.max(...ys);
  if(l>=r||t>=b||new Set(xs).size!==2||new Set(ys).size!==2)continue;
  const mask=path.reduce((m,p)=>m|(1<<((p.x===l?0:1)+(p.y===t?0:2))),0);
  if(![7,11,13,14].includes(mask))continue;
  const k=[l,r,t,b].join('/');
  const prev=triangles.get(k);
  // Opposite right angles, not two repeated outlines.
  if(prev&&((prev&mask)===6||(prev&mask)===9)){
   glazing.push({l,r,t,b});triangles.delete(k);
  }else triangles.set(k,mask);
 }
 return {vertical,horizontal,glazing};
}
function viewFrame(side,lines,span,env,ink){
 const title=lines.find(p=>p.text.trim().toUpperCase()===side.toUpperCase()+' ELEVATION');
 if(!title)return;
 const local=lines.filter(p=>Math.abs(p.x-title.x)<title.height*12);
 const ratio=local.find(p=>p.y>title.y&&p.y<title.y+title.height*3&&/\d+\s*\/\s*\d+\s*"\s*=\s*1'/.test(p.text))?.text.match(/(\d+)\s*\/\s*(\d+)\s*"/);
 const scale=ratio?72*Number(ratio[1])/Number(ratio[2]):env.frame.scale;
 if(!(scale>0))return;
 const zero=local.filter(p=>/^0'\s*-?\s*0"/.test(p.text)&&p.y<title.y).sort((a,b)=>b.y-a.y)[0];
 if(!zero||title.y-zero.y>50*scale)return;
 const edge=ink.horizontal.filter(h=>Math.abs(h.y-zero.y)<zero.height&&h.r-h.l>span*scale*.6&&h.l>title.x-20*scale&&h.l<title.x+span*scale*.5).sort((a,b)=>(b.r-b.l)-(a.r-a.l))[0];
 if(!edge)return;
 const walls=ink.vertical.filter(v=>Math.abs(v.b-edge.y)<scale*.1&&v.b-v.t>scale*Math.min(env.parapet,env.peak)*.4&&v.x>=edge.l-scale&&v.x<=edge.r+scale);
 if(walls.length>700)return;
 let error=.12,origin;
 for(const a of walls)for(const b of walls){
  const delta=Math.abs((b.x-a.x)/scale-span);
  if(delta<error){origin=(a.x+b.x-span*scale)/2;error=delta;}
 }
 if(origin===undefined)return;
 const reverse=side==='North'||side==='East';
 return {side,scale,base:edge.y,x:origin,span,reverse};
}

// Pair touching panes across narrow mullions before fitting their outer frames.
// Work in inches so a rounded plot coordinate cannot open tiny false gaps.
function assemblies(view,ink,limit){
 const {x,span,scale,base,reverse}=view;
 const toInches=v=>Math.round(v*12/scale);
 const panes=ink.glazing.filter(g=>g.b<=base&&g.t>=base-limit*scale&&g.l>=x&&g.r<=x+span*scale)
  .map(g=>({l:toInches(g.l-x),r:toInches(g.r-x),sill:toInches(base-g.b),head:toInches(base-g.t)}))
  .filter(p=>p.r-p.l>=10&&p.head-p.sill>=10);
 if(!panes.length||panes.length>700)return [];
 const groups=panes.map((_,i)=>i),gaps=[];
 function root(i){while(groups[i]!==i)i=groups[i];return i;}
 for(let i=0;i<panes.length;i++)for(let j=i+1;j<panes.length;j++){
  const a=panes[i],b=panes[j];
  const dx=Math.max(a.l-b.r,b.l-a.r),dy=Math.max(a.sill-b.head,b.sill-a.head);
  const gap=dx<0?dy:dy<0?dx:Infinity;
  if(gap<1||gap>4)continue;
  gaps.push(gap);
  groups[root(j)]=root(i);
 }
 const map=new Map();
 panes.forEach((pane,i)=>{
  const key=root(i);
  if(!map.has(key))map.set(key,[]);
  map.get(key).push(pane);
 });
 if(!gaps.length)return [];
 const frame=gaps.sort((a,b)=>a-b)[Math.floor(gaps.length/2)];
 return Array.from(map.values(),group=>{
  const l=Math.min(...group.map(g=>g.l))-frame,r=Math.max(...group.map(g=>g.r))+frame;
  const sill=Math.min(...group.map(g=>g.sill))-frame;
  const head=Math.max(...group.map(g=>g.head))+frame;
  return {l:x+l*scale/12,r:x+r*scale/12,start:reverse?inch(span-r/12):l/12,
   width:(r-l)/12,head:head/12,sill:sill<=frame?0:sill/12};
 });
}

// Use the dimensioned window types as an independent check on the assembled
// frame size and sill. A type is not itself evidence of an installed window.
function windowSchedule(pages){
 const dimensions={width:new Set(),vertical:new Set()};
 for(const page of pages){
  const title=page.lines.find(p=>/^(?:WINDOW TYPES|WINDOW SCHEDULE)$/i.test(p.text.trim()));
  if(!title)continue;
  for(const p of page.lines){
   if(p.y>=title.y||title.y-p.y>title.height*24)continue;
   const m=p.text.trim().match(/^(\d+)'\s*-?\s*(\d+)"/);
   if(!m)continue;
   const ft=Number(m[1])+Number(m[2])/12;
   if(p.axis==='x')dimensions.width.add(ft);
   if(p.axis==='y')dimensions.vertical.add(ft);
  }
 }
 return dimensions;
}

function woodHatch(ink,frame,lower,upper){
 const bottom=frame.base-lower.head*frame.scale,top=frame.base-upper.sill*frame.scale;
 const margin=(lower.r-lower.l)*.08;
 const hatch=ink.horizontal.filter(h=>h.y>top&&h.y<bottom&&
  Math.abs(h.l-lower.l)<margin&&Math.abs(h.r-lower.r)<margin);
 const rows=new Set(hatch.map(h=>Math.floor(6*(h.y-top)/(bottom-top))));
 return rows.size>=4;
}

export async function readMetalWindows(doc,env,doors){
 const page=doc.pages.find(p=>p.number===env.sheets.elevation);
 if(!page)return [];
 const ink=linework(await doc.paths(page.number));
 const schedule=windowSchedule(doc.pages);
 const wood=page.lines.some(l=>/\b(?:WOOD (?:SIDING|INFILL)|T\s*&\s*G\s+WOOD)\b/i.test(l.text));
 const result=[];
 let estimated=0,mismatch=0;
 for(const [side,span] of [['North',env.width],['South',env.width],['East',env.officeDepth],['West',env.depth]]){
  const frame=viewFrame(side,page.lines,span,env,ink);
  if(!frame)continue;
  const items=assemblies(frame,ink,Math.max(env.peak,env.parapet)+1);
  const facade=doors.filter(d=>d.side===side);
  const openings=[];
  const add=(start,width,sill,head,kind='Window')=>{
   if(width<=0||head<=sill||start<0||start+width>span+.01)return;
   result.push({side,start,width,sill,height:inch(head-sill),kind,mark:side+'-'+kind+'-'+(result.length+1)});
  };
  for(const item of items){
   const {start,width,sill,head}=item,end=start+width;
   // Suppress leaf details inside another glazed assembly even if no door
   // was matched. They should not produce duplicate siding deductions.
   if(items.some(o=>o!==item&&o.start<=start&&o.start+o.width>=end&&o.sill<=sill&&o.head>head))continue;
   const door=facade.find(d=>start<d.start+d.width-.01&&d.start<end-.01&&sill<=d.height+.06);
   if(door){
    // Glass inside a door leaf is not an additional wall opening.
    if(head<=door.height||door.kind!=='Door'||start>door.start+.08||end<door.start+door.width-.08)continue;
    const left=door.start-start,right=end-(door.start+door.width);
    const lights=(left>.5||right>.5)&&sill===0;
    if(lights&&left>.5)add(start,inch(left),0,head);
    if(lights&&right>.5)add(door.start+door.width,inch(right),0,head);
    add(lights?door.start:start,lights?door.width:width,door.height,head);
   }else{
    if(!schedule.width.has(width)||!schedule.vertical.has(inch(head-sill))||
     (sill&&!schedule.vertical.has(sill)))estimated++;
    add(start,width,sill,head);
   }
   openings.push(item);
  }
  if(wood)for(const lower of openings){
   const above=openings.filter(p=>p.sill>lower.head+.1&&Math.abs(midpoint(p)-midpoint(lower))<frame.scale*.2&&
    Math.abs(lower.width-p.width)<.5).sort((a,b)=>a.sill-b.sill)[0];
   if(above&&woodHatch(ink,frame,lower,above)){
    add(lower.start,lower.width,lower.head,above.sill,'Infill');
    if(Math.abs(above.width-lower.width)>.04)mismatch++;
   }
  }
 }
 const glass=result.filter(o=>o.kind==='Window').length;
 const infill=result.length-glass;
 if(glass)env.notes.push('Sheet '+page.number+' · '+glass+' window units including sidelights and transoms. Positions and frames measured from plotted glazing. Check rough openings with the window supplier.');
 if(estimated)env.notes.push(estimated+' window sizes or sills lack a matching printed dimension. Verify before ordering.');
 if(mismatch)env.notes.push('Check the differing upper and lower frame widths at '+mismatch+' stacked opening'+(mismatch===1?'':'s')+'. The infill uses the lower width.');
 if(infill)env.notes.push(infill+' wood infills identified from horizontal hatching between stacked windows and excluded from metal siding.');
 return result;
}
