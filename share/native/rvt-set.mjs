import {readContext,measuredWall} from './rvt-context.mjs?v=4';
import {alignReferences,transformed} from './rvt-align.mjs';
import {readRevit} from './rvt-reader.mjs?v=4';
import {revitRoofs,splitRoofEdges} from './rvt-roofs.mjs?v=4';
import {rvtBasename,readRvtLinks} from './rvt-links.mjs?v=3';

const lower=s=>s.normalize('NFC').toLowerCase();
const shortName=name=>rvtBasename(name)||'Project.rvt';
const emptyRoof=()=>({faces:[],notes:[],partial:false});
const dataError=message=>Error('Linked models · '+message);

// Keep only exterior evidence between successive WASM reads. Indices and
// coordinates belong to the source file, not the combined scene.
export function exteriorSource({model,diagnostics},info){
  if(!Array.isArray(model?.entities)||model.entities.length>250000)throw dataError('Choose smaller exterior models.');
  const roof=revitRoofs(model),context=readContext(model);
  const rows=[],indices=new Map();
  let wallPoints=0;
  for(const [i,e] of model.entities.entries()){
    if(!['IFCWALL','IFCWALLSTANDARDCASE','IFCCURTAINWALL','IFCDOOR','IFCWINDOW'].includes(e?.ifc_type))continue;
    const {name,ifc_type,type_guid,location_feet,rotation_radians,host_element_index,property_set}=e;
    const {width_feet,depth_feet,height_feet}=e.extrusion||{};
    const measured=measuredWall(e,model,i);
    wallPoints+=measured?.wallCurve?.length||1;
    if(wallPoints>32000)throw dataError('Too many wall segments. Choose smaller exterior models.');
    indices.set(i,rows.length);
    rows.push({name,ifc_type,type_guid,location_feet,rotation_radians,host_element_index,property_set,
      extrusion:{width_feet,depth_feet,height_feet},...measured,cut:model.opening_cuts?.get?.(i),size:model.filler_sizes?.get?.(i)});
    if(rows.length>16000)throw dataError('Too many walls and openings. Choose smaller exterior models.');
  }
  for(const e of rows)e.host_element_index=indices.get(e.host_element_index);
  for(const e of model.entities){
    if(e.kind!=='ElementPropertySet'||!indices.has(e.element))continue;
    const flag=e.set?.properties?.find(p=>p.name==='IsExternal')?.value?.value;
    if(typeof flag==='boolean')rows[indices.get(e.element)].external=flag;
  }
  return {...info,context,year:Number(diagnostics?.input?.revit_version)||0,rows,roof};
}

// TransmissionData identifies files, not the individual instance transforms.
// Resolve unique local names before saved aliases. No path is opened or sent.
export function resolveSet(sources){
  const records=[],targets=new Set(),active=new Set(),off=new Set(),visiting=new Set(),done=new Set();
  const links=sources.map((source,i)=>(source.links||[]).map(link=>{
    const exact=sources.filter(s=>lower(s.name)===lower(link.name));
    const matches=exact.length?exact:sources.filter(s=>s.alias&&lower(s.alias)===lower(link.name));
    const target=matches.length===1?sources.indexOf(matches[0]):-1;
    const status=matches.length>1?'ambiguous':target<0?'missing':link.state==='unloaded'?'unloaded':'loaded';
    const row={from:source.name,name:link.name,status};
    if(target>=0){targets.add(target);row.file=sources[target].name;}
    if(status==='unloaded')off.add(target);
    if(status==='loaded')active.add(target);
    records.push(row);
    return {row,target,elementId:link.elementId};
  }));
  function walk(i){
    if(done.has(i))return;
    visiting.add(i);
    for(const {row,target} of links[i]){
      if(row.status!=='loaded')continue;
      if(visiting.has(target)){row.status='cycle';continue;}
      if(done.has(target)){row.status='already included';continue;}
      walk(target);
    }
    visiting.delete(i);done.add(i);
  }
  const roots=links.map((_,i)=>i).filter(i=>!targets.has(i)&&sources[i].kind!=='dwg');
  // A back reference can leave a collection without a single root.
  // Prefer the host declaring the most links to avoid picking a discipline
  // model solely because it was selected first.
  const pool=roots.length?roots:sources.map((_,i)=>i).filter(i=>sources[i].kind!=='dwg');
  const root=pool.sort((a,b)=>links[b].length-links[a].length||sources[a].name.localeCompare(sources[b].name))[0];
  walk(root);
  const connected=new Set(done);
  for(const i of links.keys())walk(i);
  return {root,records,connections:links,connected,off:new Set([...off].filter(i=>!active.has(i)))};
}

function place(source,t,merged){
  const start=merged.entities.length;
  for(const row of source.rows){
    const i=merged.entities.length;
    const angle=row.rotation_radians||0;
    const e={...row,linked:!t.root,rotation_radians:(t.mirrorX?Math.PI-angle:angle)+t.angle*Math.PI/180};
    if(row.wallCurve)e.wallCurve=row.wallCurve.map(p=>transformed(p,t));
    if(row.location_feet){
      const [x,y,z]=row.location_feet,v=transformed({x,y,z},t);
      e.location_feet=[v.x,v.y,v.z];
    }
    if(Number.isInteger(row.host_element_index))e.host_element_index+=start;
    merged.entities.push(e);
    if(row.cut){
      const c=row.cut.centre_feet;
      merged.opening_cuts.set(i,t.mirrorX&&c?{...row.cut,centre_feet:[c[0],-c[1]]}:row.cut);
    }
    if(row.size)merged.filler_sizes.set(i,row.size);
  }
  source.rows.forEach((e,i)=>{
    if(typeof e.external==='boolean')merged.entities.push({kind:'ElementPropertySet',element:start+i,
      set:{properties:[{name:'IsExternal',value:{value:e.external}}]}});
  });
  merged.roof.partial||=source.roof.partial;
  for(const f of source.roof.faces){
    const face={...f,linked:!t.root,points:f.points.map(p=>transformed(p,t))};
    if(t.mirrorX){
      face.points.reverse();
      if(f.edgeKinds)face.edgeKinds=f.edgeKinds.map((_,i,k)=>k[(2*k.length-2-i)%k.length]);
    }
    merged.roof.faces.push(face);
  }
  if(source.roof.faces.length||source.roof.partial)merged.roof.notes.push(...source.roof.notes);
}

function assemble(items){
  const model={entities:[],opening_cuts:new Map(),filler_sizes:new Map(),roof:emptyRoof()};
  for(const item of items)place(item.source,item.t,model);
  if(model.roof.faces.length>100)throw dataError('More than 100 roof surfaces. Import smaller sections separately.');
  const seen=new Set();
  model.roof.faces=model.roof.faces.filter(f=>{
    const key=f.points.map(p=>[p.x,p.y,p.z].map(v=>Math.round(v*10000)).join('/')).sort().join('|');
    if(seen.has(key)){model.roof.partial=true;model.roof.notes.push('Duplicate roof surface counted only once.');return false;}
    seen.add(key);return true;
  });
  if(items.length>1)model.roof.faces=splitRoofEdges(model.roof.faces);
  return readRevit(model,{input:{revit_version:items[0].source.year}},model.roof);
}

export function combineRevit(sources,placements=[]){
  if(!sources.length||sources.length>8)throw dataError('Select up to eight models.');
  const graph=resolveSet(sources);
  const {root,records}=graph;
  const host=sources[root],details=alignReferences(sources,graph,placements),items=[],notes=[],overlay=[];
  let contextPoints=0,omitted=false,incomplete=false;
  for(const source of sources)if(source.dependencies?.length)for(const ref of source.dependencies)
    records.push({...ref,from:source.name});
  const linked=sources.length>1||records.length>0;
  for(const t of details){
    const i=t.index,source=sources[i];
    if(details.filter(d=>d.index===i).length>1)t.repeated=true;
    if(source.metadata==='unsupported')notes.push(source.name+' · Link metadata could not be read. Check external files.');
    if(source.kind==='dwg')notes.push(source.name+' · Only measured 3D roof faces from CAD links participate in this Revit draft.');
    if(!t.enabled){notes.push(source.name+' · '+(t.unsupported?t.proof:'Excluded from this preview.'));continue;}
    const ctx=source.context;
    if(ctx){
      if(ctx.truncated)omitted=true;
      for(const path of ctx.paths){
        if((contextPoints+=path.points.length)>100000||overlay.length>=40000){omitted=true;break;}
        overlay.push({layer:path.layer,linked:i!==root,points:path.points.map(p=>transformed(p,t))});
      }
      const count=Object.values(ctx.counts).reduce((s,n)=>s+n,0);
      if(count)t.context=Object.entries(ctx.counts).map(([name,n])=>name+' × '+n).join(' · ');
    }
    if(!source.rows.length&&!source.roof.faces.length){
      t.referenceOnly=true;
      if(source.roof.partial){incomplete=true;notes.push(...source.roof.notes);}
      notes.push(source.name+' · Reference only. No metal exterior surfaces added.');
    }else items.push({source,t});
    if(i!==root){
      const fmt=n=>Number(n.toFixed(4));
      notes.push(source.name+' · '+t.proof+' · Offset '+[t.x,t.y,t.z].map(fmt).join(', ')+' ft · '+fmt(t.angle)+'° counterclockwise.'+(t.mirrorX?' Mirrored across the local Y axis.':''));
    }
  }
  for(const row of records.slice(0,30))notes.push(row.from+' → '+row.name+' · '+row.status);
  if(records.length>30)notes.push('Additional references available in the linked file list.');
  if(!items.length&&!overlay.length)throw dataError('No usable exterior in the selected models. '+records.slice(0,4).map(r=>r.name+' · '+r.status).join(' '));
  // Multiple free-standing buildings retain their own wall and face IDs.
  // Otherwise combine complementary evidence, such as a wall model and a roof model.
  items.sort((a,b)=>Number(b.t.root)-Number(a.t.root));
  const parts=items.length>1?items.map(i=>assemble([i])):[];
  let packet;
  if(parts.length&&parts.every(p=>p.ring&&p.faces.length&&Math.abs(p.base-parts[0].base)<.01)){
    packet={...parts[0],parts:parts.map((p,i)=>({...p,name:items[i].source.name})),
      paths:parts.flatMap(p=>p.paths),notes:parts.flatMap(p=>p.notes)};
  }else if(items.length)packet=assemble(items);
  else packet={ring:null,paths:[],notes:[],faces:[],openings:[],height:0,year:host.year,reviewOnly:true};
  packet.paths.push(...overlay);
  if(!packet.paths.length)throw dataError('No usable wall or roof geometry. Check the selected references.');
  const aligned=linked&&details.length>1&&details.every(t=>t.enabled&&t.verified)&&
    records.every(row=>row.status==='loaded')&&!omitted;
  if(incomplete)notes.unshift('Some roof surfaces could not be read. Check the original model before ordering.');
  if(omitted)notes.unshift('Some reference linework exceeded the preview limit.');
  if(linked)notes.unshift(aligned?'Linked files aligned from stored Revit placements. Check the exterior against the drawings.':
    'Check each link below. Inferred or unavailable placement, missing files and manual adjustments require review.');
  if(overlay.length)notes.push('Reference outlines in the preview do not add metal to the takeoff.');
  packet.notes=[...notes,...packet.notes];
  packet.reviewOnly||=(linked&&!aligned)||omitted||incomplete||parts.some(p=>p.reviewOnly)||
    sources.some(s=>s.metadata==='unsupported'||(s.kind!=='dwg'&&![2023,2024,2025].includes(s.year)));
  packet.aligned=aligned;
  packet.references=records;
  packet.placements=linked?details:[];
  return [{name:host.name,kind:'rvt',packet}];
}

export async function readRvtSet(files,parser,drawings,placements,status){
  const sources=[];
  for(const file of files){
    if(file.kind!=='rvt')continue;
    const {bytes}=file,name=shortName(file.name);
    status('Reading '+name+' · walls, roof surfaces and links…');
    const {status:metadata,links}=readRvtLinks(bytes);
    let alias='';
    if(files.length>1)try{alias=rvtBasename(parser.fileMetadata(bytes)?.last_save_path);}catch{}
    let instances=[];
    if(links.length&&files.length>1){
      status('Matching stored link positions and rotation in '+name+'…');
      const {readRvtPlacements}=await import('./rvt-placement.mjs');
      instances=await readRvtPlacements(bytes,links);
    }
    const data=parser.openRvtBytesWithDiagnosticsModeAndOpenLimits(bytes,'scaffold',
      {maxStreamBytes:192*1024*1024,maxInflateBytes:512*1024*1024});
    sources.push(exteriorSource(data,{metadata,name,alias,links,instances,kind:'rvt'}));
  }
  for(const {name,packet} of drawings){
    sources.push({kind:'dwg',name:shortName(name),links:[],dependencies:packet.references,rows:[],year:0,
      roof:{faces:packet.faces||[],partial:true,notes:packet.notes}});
  }
  status('Fitting exterior walls, links and measured roof faces…');
  return combineRevit(sources,placements);
}
