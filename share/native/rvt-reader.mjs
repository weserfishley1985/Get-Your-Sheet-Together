import {revitRoofs} from './rvt-roofs.mjs?v=4';
import {measuredWall} from './rvt-walls.mjs?v=4';

// rvt-rs reports project coordinates in feet, including metric Revit projects.
// Intersect actual wall centre lines at joins. A bounding box is never a footprint.
const sub=(a,b)=>({x:a.x-b.x,y:a.y-b.y});
const cross=(a,b)=>a.x*b.y-a.y*b.x;
const dot=(a,b)=>a.x*b.x+a.y*b.y;
const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const at=(a,v,t)=>({x:a.x+v.x*t,y:a.y+v.y*t});
const axis=r=>({x:Math.cos(r),y:Math.sin(r)});
const finite=a=>a.every(x=>Number.isFinite(x)&&Math.abs(x)<1e7);
const prop=(entity,name)=>entity.property_set?.properties?.find(p=>p.name===name)?.value?.value;
const area=ring=>ring.reduce((s,p,i)=>s+cross(p,ring[(i+1)%ring.length]),0)/2;

function wallsOf(model){
  const {entities}=model;
  const external=new Map();
  for(const e of entities)if(e.kind==='ElementPropertySet'){
    const flag=e.set?.properties?.find(p=>p.name==='IsExternal')?.value?.value;
    if(typeof flag==='boolean')external.set(e.element,flag);
  }
  const walls=[];
  let incomplete=false;
  for(const [index,e] of entities.entries()){
    if(!['IFCWALL','IFCWALLSTANDARDCASE','IFCCURTAINWALL'].includes(e.ifc_type))continue;
    const shape=measuredWall(e,model)??e;
    const outside=external.get(index)??e.external??(/\bexterior\b/i.test(e.name)?true:/\binterior\b/i.test(e.name)?false:null);
    if(shape.wallCurve){
      const {height_feet:height,depth_feet:thickness}=shape.extrusion;
      const path=shape.wallCurve;
      if(walls.length+path.length>8001)throw Error('Select a smaller Revit model containing just the exterior.');
      for(let i=1;i<path.length;i++){
        const a=path[i-1],b=path[i],length=dist(a,b),mid={x:(a.x+b.x)/2,y:(a.y+b.y)/2};
        const u={x:(b.x-a.x)/length,y:(b.y-a.y)/length};
        walls.push({index:index+'/'+i,sourceIndex:index,mid,u,z:a.z,length,height,thickness,outside,
          reliable:true,cuts:[],curved:true,a,b});
      }
      continue;
    }
    if(shape.wallUnsupported){incomplete||=outside!==false;continue;}
    const {width_feet:w,depth_feet:d,height_feet:height}=shape.extrusion||{};
    const [x,y,z]=shape.location_feet||[],angle=shape.rotation_radians??0;
    const thickness=Math.min(w,d),length=Math.max(w,d);
    if(!finite([x,y,z,w,d,height,angle])||length<.25||height<1||thickness<=0||thickness>6)continue;
    const mid={x,y},u=axis(angle+(d>w?Math.PI/2:0));
    const source=String(prop(e,'BodySource')||'');
    const reliable=shape.measured===true||(!/bound|bbox|proxy|approx/i.test(source)&&prop(e,'ProfileResolved')!==false);
    walls.push({index,mid,u,z,length,height,thickness,outside,reliable,cuts:shape.wallCuts||[],variable:shape.wallVariable,
      a:at(mid,u,-length/2),b:at(mid,u,length/2)});
  }
  return {walls,incomplete};
}

function outline(walls) {
  if(walls.length<3||walls.length>650)return null;
  const nodes=new Map(),stations=walls.map(()=>[]);
  function node(p){
    const key=Math.round(p.x*500)+','+Math.round(p.y*500);
    if(!nodes.has(key))nodes.set(key,{...p,links:new Set()});
    return nodes.get(key);
  }
  let count=0;
  for(const [i,a] of walls.entries())for(let j=i+1;j<walls.length;j++){
    const b=walls[j],den=cross(a.u,b.u);
    // Extensions of nearby chords can cross within the wall thickness.
    if(a.curved&&b.curved&&a.sourceIndex===b.sourceIndex&&
       Math.min(dist(a.a,b.b),dist(a.b,b.a))>1e-5)continue;
    if(Math.abs(den)<1e-5)continue;
    const offset=sub(b.mid,a.mid);
    const t=cross(offset,b.u)/den,s=cross(offset,a.u)/den;
    if(Math.abs(t)>a.length/2+b.thickness*.56+.04||Math.abs(s)>b.length/2+a.thickness*.56+.04)continue;
    const join=node(at(a.mid,a.u,t));
    stations[i].push({t,join});stations[j].push({t:s,join});
    if(++count>6000)return null;
  }
  for(const points of stations){
    points.sort((a,b)=>a.t-b.t);
    for(let i=1;i<points.length;i++){
      const a=points[i-1].join,b=points[i].join;
      if(a!==b){a.links.add(b);b.links.add(a);}
    }
  }
  // Traverse each directed edge with the face on the left. Only the outside
  // cycle is clockwise. Reject disconnected outlines instead of merging them.
  for(const a of nodes.values()){
    a.order=[...a.links].sort((b,c)=>Math.atan2(b.y-a.y,b.x-a.x)-Math.atan2(c.y-a.y,c.x-a.x));
    a.seen=new Set();
  }
  const rings=[];
  for(const start of nodes.values())for(const next of start.order){
    if(start.seen.has(next))continue;
    let a=start,b=next;
    const ring=[];
    while(!a.seen.has(b)&&ring.length<12000){
      a.seen.add(b);ring.push(a);
      const choices=b.order;
      [a,b]=[b,choices[(choices.indexOf(a)+choices.length-1)%choices.length]];
    }
    if(a!==start||b!==next||area(ring)>-12)continue;
    const clean=ring.filter((v,i,r)=>{
      const p=r[(i+r.length-1)%r.length],q=r[(i+1)%r.length];
      return Math.abs(cross(sub(v,p),sub(q,v)))>1e-6;
    }).reverse();
    if(clean.length<3||clean.length>300||new Set(clean).size!==clean.length)return null;
    const bottom=clean.reduce((a,p)=>p.y<a.y-.001||(Math.abs(p.y-a.y)<.001&&p.x<a.x)?p:a);
    const n=clean.indexOf(bottom);
    rings.push(clean.slice(n).concat(clean.slice(0,n)).map(({x,y})=>({x,y})));
  }
  return rings.length===1?rings[0]:null;
}

function fitWalls(ring,walls){
  const hosts=new Map();
  const sides=ring.map((a,i)=>{
    const b=ring[(i+1)%ring.length],length=dist(a,b);
    return {a,length,u:{x:(b.x-a.x)/length,y:(b.y-a.y)/length},segments:[]};
  });
  for(const wall of walls){
    if(wall.outside===false||!wall.reliable)continue;
    for(const [i,side] of sides.entries()){
      const {a,u,length}=side;
      if(Math.abs(cross(u,wall.u))>1e-4||Math.abs(cross(sub(wall.mid,a),u))>.04)continue;
      const center=dot(sub(wall.mid,a),u);
      const l=Math.max(0,center-wall.length/2),h=Math.min(length,center+wall.length/2);
      if(h-l<.1)continue;
      hosts.set(wall.index,{wall,i,side});
      side.segments.push([l,h,wall]);
    }
  }
  const closed=sides.every(({length,segments})=>{
    let end=0;
    for(const [l,h,wall] of segments.sort((a,b)=>a[0]-b[0])){
      if(l>end+Math.max(.12,wall.thickness*.75))return false;
      end=Math.max(end,h);
    }
    return segments.length>0&&length-end<Math.max(.12,segments.at(-1)[2].thickness*.75);
  });
  return {hosts,closed};
}

function cutOpenings(model,hosts,base){
  const openings=[];
  let skipped=0,estimated=0;
  const used=new Set();
  for(const [id,e] of model.entities.entries()){
    if(!['IFCDOOR','IFCWINDOW'].includes(e.ifc_type))continue;
    const host=hosts.get(e.host_element_index);
    if(!host){skipped++;continue;}
    const cut=model.opening_cuts?.get?.(id),size=model.filler_sizes?.get?.(id);
    const [x,y,z]=e.location_feet||[],r=e.rotation_radians||0;
    const [cx,cy]=cut?.centre_feet||[0,0];
    let centre={x:x+cx*Math.cos(r)-cy*Math.sin(r),y:y+cx*Math.sin(r)+cy*Math.cos(r)};
    // OpeningCut stores [bottom offset, height], not [bottom, top]. Choose
    // the dimension parallel to the wall if the family axes are swapped.
    const along=Math.abs(dot(host.wall.u,axis(r)));
    const span=along>.9999?cut?.x_dim_feet:along<.0001?cut?.y_dim_feet:undefined;
    let width=size?.width_feet??span,height=size?.height_feet??cut?.z_range_feet?.[1];
    let floor=z+(cut?.z_range_feet?.[0]??0)-base;
    let measured=!!(cut&&size?.cut_loop);
    const station=dot(sub(centre,host.wall.mid),host.wall.u);
    const matches=host.wall.cuts.filter(hole=>Math.abs(station-hole.station)<hole.width/2+.02&&
      Math.abs(cross(sub(centre,host.wall.mid),host.wall.u))<=host.wall.thickness+.1&&
      z>=host.wall.z-.05&&z<=host.wall.z+hole.sill+hole.height+.05);
    const hole=matches.length===1?matches[0]:null;
    if(hole&&!measured){
      centre=at(host.wall.mid,host.wall.u,hole.station);
      width=hole.width;height=hole.height;floor=host.wall.z+hole.sill-base;measured=true;
    }
    const delta=sub(centre,host.side.a);
    const offset=dot(delta,host.side.u)-width/2;
    if(!finite([offset,width,height,floor])||floor<-.04||width<=0||height<=0||offset<-.02||
       offset+width>host.side.length+.02||Math.abs(cross(delta,host.side.u))>host.wall.thickness+.1){
      skipped++;continue;
    }
    if(hole)used.add(hole);
    if(!measured)estimated++;
    const kind=e.ifc_type==='IFCWINDOW'?'Window':/garage|overhead|roll.up/i.test(e.name)?'Garage door':'Door';
    openings.push({kind,wallIndex:host.i,offset:Math.max(offset,0),width,height,sill:Math.max(0,floor),
      source:'Revit '+kind+' '+String(e.type_guid||id).slice(0,48)+' · '+(measured?'wall cut':'estimated family opening')});
  }
  const unassigned=Array.from(hosts.values()).some(h=>h.wall.cuts.some(c=>!used.has(c)));
  return {openings,estimated,skipped,unassigned};
}

export function readRevit(model,diagnostics={},measuredRoof){
  const entities=model?.entities;
  if(!Array.isArray(entities)||entities.length>250000)throw Error('The Revit project is too complex for this browser.');
  const {walls,incomplete}=wallsOf(model);
  if(walls.length>8000)throw Error('Select a smaller Revit model containing just the exterior.');
  const roof=measuredRoof??revitRoofs(model);
  if(!walls.length&&!roof.faces.length&&!measuredRoof)throw Error('No readable walls or roof surfaces in this RVT. Open a building project containing the exterior.');
  const year=Number(diagnostics.input?.revit_version)||0;
  const notes=['Native Revit '+(year||'project')+' · Wall centerlines and roof top surfaces in project coordinates. Check exterior face offsets and wall finishes.',...roof.notes];
  const candidates=walls.filter(w=>w.outside!==false&&w.reliable);
  const exterior=candidates.filter(w=>w.outside===true);
  const preferred=exterior.length>=3?exterior:candidates;
  let base=0,ring=null,hosts=new Map();
  const levels=[...new Set(preferred.map(w=>Math.round(w.z*100)/100))].sort((a,b)=>a-b);
  for(const elevation of levels.slice(0,12)){
    const ground=preferred.filter(w=>Math.abs(w.z-elevation)<.06);
    const loop=outline(ground);
    if(!loop)continue;
    const fitted=fitWalls(loop,candidates);
    if(fitted.closed){ring=loop;hosts=fitted.hosts;base=elevation;break;}
  }
  const {openings,estimated,skipped,unassigned}=cutOpenings(model,hosts,base);
  const variable=Array.from(hosts.values()).some(h=>h.wall.variable);
  const curved=walls.some(w=>w.curved&&w.outside!==false);
  if(curved)notes.push('Curved walls use straight segments within ⅛ inch of the centerline. Check panel breaks, trim and openings on the arc.');
  if(variable)notes.push('Profiled walls use measured centerlines and peak heights. Check sloping tops and wall cuts against the original model.');
  if(unassigned)notes.push('Some wall cutouts could not be matched to a door or window. Review the original wall openings.');
  if(skipped)notes.push(skipped+' interior, unhosted or unresolved window and door records excluded.');
  if(estimated)notes.push(estimated+' openings use estimated family sizes. Verify the rough openings.');
  if(!ring)notes.push('The walls did not establish one closed exterior. Check wall joins, levels and linked models.');
  if(!roof.faces.length)notes.push('No measured roof faces were recovered. Supply the roof form and pitch or draw the roof separately.');
  if(!exterior.length)notes.push('Exterior walls inferred from connected wall centerlines. Check partitions and changes of level.');
  if(incomplete)notes.push('Some wall shapes could not be measured as straight sections. Check the exterior outline.');
  const unresolved=exterior.some(w=>!hosts.has(w.index))||walls.some(w=>!w.reliable&&w.outside===true);
  if(unresolved)notes.push('Some exterior walls fall outside the connected perimeter. Check upper floors and setbacks.');
  if(![2023,2024,2025].includes(year))notes.push('Experimental Revit release. Check all geometry and openings.');
  const height=Math.max(0,...Array.from(hosts.values(),h=>h.wall.z+h.wall.height-base));
  const faces=roof.faces.map(f=>({...f,points:f.points.map(({x,y,z})=>({x,y,z:z-base}))}));
  const paths=walls.map(w=>({layer:'Wall',linked:entities[w.sourceIndex??w.index].linked,points:[w.a,w.b]}));
  for(const f of faces)paths.push({layer:'Roof',linked:f.linked,points:[...f.points,f.points[0]]});
  return {base,paths,notes,ring,faces,height,openings,year,reviewOnly:!!roof.partial||unresolved||incomplete||variable||curved||unassigned||![2023,2024,2025].includes(year)};
}
