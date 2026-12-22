import {MM_PER_FOOT} from './plan-units.mjs';
// ASCII DXF model space only. Nothing in a drawing can request a file, font or URL.
// Keep real model-space measurements separate from the fitted preview coordinates.
const unitTable=new Map([
  [1,['in',1/12]],[2,['ft',1]],[4,['mm',1/MM_PER_FOOT]],[5,['cm',10/MM_PER_FOOT]],
  [6,['m',1000/MM_PER_FOOT]],[10,['yd',3]],[21,['US survey ft',1200/3937*1000/MM_PER_FOOT]]
]);
const invalid=()=>Error('This DXF is incomplete or invalid. Export the model space again as an ASCII DXF or PDF.');
const limit=()=>Error('This DXF is too complex. Export the exterior, roof and dimension layers separately.');
const finite=v=>v!=='' && (typeof v==='number'||/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(v)) &&
  Number.isFinite(+v) && Math.abs(+v)<1e13;
const layerName=v=>v.trim().toUpperCase().replace(/[\s_.]+/g,'-');
const layers={
  wall:/^(?:(?:A|S|C)-)?(?:FOOTPRINT|(?:BLDG|BUILDING)(?:-(?:FOOTPRINT|OUTLINE))?|(?:EXT|EXTERIOR)-WALLS?|WALLS?(?:-(?:EXT|EXTR|EXTERIOR|OUTLINE))?)$/,
  roof:/^(?:A-)?(?:ROOF(?:-(?:EDGE|OTLN|OUTLINE|PERIMETER))?|EAVES?)$/,
  ridge:/^(?:A-)?(?:ROOF-)?RIDG(?:E|ES)?$/,
  hip:/^(?:A-)?(?:ROOF-)?HIPS?$/,
  valley:/^(?:A-)?(?:ROOF-)?(?:VALL|VALLEYS?)$/
};
function role(layer){
  return Object.keys(layers).find(key=>layers[key].test(layerName(layer)));
}

// Read records incrementally to bound the live allocation for large sheets.
function *records(src){
  let offset=0,count=0,record,ended=false;
  function line(){
    if(offset>=src.length)throw invalid();
    const end=src.indexOf('\n',offset),stop=end<0?src.length:end;
    if(stop-offset>8192)throw limit();
    const value=src.slice(offset,stop).trim();
    offset=stop+1;
    return value;
  }
  while(offset<src.length){
    if(++count>600000)throw limit();
    const raw=line();
    if(!/^\d{1,4}$/.test(raw))throw invalid();
    const code=+raw, value=line();
    if(code===999)continue;
    if(code===0 || code===9){
      if(record)yield record;
      if(code===0&&value==='EOF'){ended=true;break;}
      record={type:value,fields:new Map(),vertices:[],texts:[]};
    }else{
      if(!record)throw invalid();
      const {type,fields,vertices,texts}=record;
      if(type==='LWPOLYLINE'){
        if(code===10){vertices.push({x:value});continue;}
        if(code===20){if(!vertices.length)throw invalid();vertices.at(-1).y=value;continue;}
        if(code===42&&+value!==0)record.curved=true;
      }
      if(type==='MTEXT'&&(code===1||code===3))texts.push(value);
      if(!fields.has(code))fields.set(code,value);
    }
  }
  if(!ended)throw invalid();
}

function parse(src){
  const blocks=new Map(),hidden=new Set(),entities=[];
  let section='',hasModel=false,units,poly,block,items=0;
  for(const row of records(src)){
    const {type,fields:f}=row;
    if(type==='SECTION'){
      if(section||!f.get(2))throw invalid();
      section=f.get(2);
      if(section==='ENTITIES'){if(hasModel)throw invalid();hasModel=true;}
    }else if(type==='ENDSEC'){
      if(!section||block||poly)throw invalid();
      section='';
    }else if(section==='HEADER'&&type==='$INSUNITS'){
      if(units!==undefined||!f.has(70))throw invalid();
      units=+f.get(70);
    }else if(section==='TABLES'&&type==='LAYER'){
      if(+f.get(62)<0||(+f.get(70)&1))hidden.add(f.get(2)?.toUpperCase());
    }else if(section==='ENTITIES'||section==='BLOCKS'){
      if(++items>80000)throw limit();
      if(type==='BLOCK'&&section==='BLOCKS'){
        const name=f.get(2)?.toUpperCase();
        if(!name||block||blocks.has(name))throw invalid();
        block={x:f.get(10)??0,y:f.get(20)??0,entities:[]};
        blocks.set(name,block);
      }else if(type==='ENDBLK'){
        if(!block||poly)throw invalid();
        block=null;
      }else if(poly){
        if(type==='SEQEND'){poly=null;continue;}
        if(type!=='VERTEX')throw invalid();
        poly.vertices.push({x:f.get(10),y:f.get(20)});
        if(+(f.get(42)??0)!==0)poly.curved=true;
      }else{
        if(type==='POLYLINE')poly=row;
        if(section==='BLOCKS'&&!block)throw invalid();
        (block?.entities??entities).push(row);
      }
    }
  }
  if(!hasModel||section||poly||block)throw invalid();
  return {blocks,hidden,entities,unit:unitTable.get(units)};
}

function cleanText(row){
  const raw=row.type==='MTEXT'?row.texts.join(''):row.fields.get(1)??'';
  if(raw.length>4096)throw limit();
  return raw.replace(/\\U\+([a-fA-F0-9]{4})/g,(_,h)=>String.fromCharCode(parseInt(h,16)))
    .replace(/%%[dD]/g,'°').replace(/\\[ACcFfHQTWp][^;\\]{0,150};/g,'')
    .replace(/\\[LlOoKk]|[{}]/g,'').replace(/\\~/g,' ').replace(/\\P/g,'\n')
    .replace(/\\S([^;\\]{1,60});/g,(_,s)=>s.replace(/[#^]/,'/'));
}

function collect({blocks,hidden,entities}){
  const paths=[],labels=[],omitted=new Set(),unusable=new Set();
  let items=0,points=0,characters=0;
  function visit(rows,transform,defaultLayer,depth){
    if(depth>8)throw limit();
    for(const row of rows){
      if(++items>80000)throw limit();
      const {type,fields:f}=row;
      const name=f.get(8)||'0',layer=name==='0'?defaultLayer:name;
      if(layer.length>255)throw limit();
      if(+f.get(67)===1||+f.get(60)===1||hidden.has(layer.toUpperCase()))continue;
      const skip=()=>{omitted.add(type.slice(0,32));unusable.add(role(layer));};
      if(+(f.get(210)??0)!==0||+(f.get(220)??0)!==0||+(f.get(230)??1)!==1){skip();continue;}
      const number=(code,alt)=>{
        const value=f.get(code)??alt;
        if(!finite(value))throw invalid();
        return +value;
      };
      const pos=(x,y)=>{
        if(!finite(x)||!finite(y))throw invalid();
        return transform(+x,+y);
      };
      const base=()=>pos(f.get(10),f.get(20));
      if(type==='INSERT'){
        const block=blocks.get(f.get(2)?.toUpperCase());
        if(!block||number(70,1)!==1||number(71,1)!==1){skip();continue;}
        const sx=number(41,1),sy=number(42,1),angle=number(50,0)*Math.PI/180;
        const c=Math.cos(angle),s=Math.sin(angle),x0=number(10),y0=number(20);
        if(!sx||!sy||!finite(block.x)||!finite(block.y))throw invalid();
        visit(block.entities,(x,y)=>{
          const a=(x-block.x)*sx,b=(y-block.y)*sy;
          return transform(x0+a*c-b*s,y0+a*s+b*c);
        },layer,depth+1);
      }else if(type==='LINE'||type==='LWPOLYLINE'||type==='POLYLINE'){
        const flags=number(70,0);
        if(row.curved||(type==='POLYLINE'&&(flags&118))){skip();continue;}
        if(type==='LWPOLYLINE'&&number(90,row.vertices.length)!==row.vertices.length)throw invalid();
        points+=type==='LINE'?2:row.vertices.length+1;
        if(points>160000)throw limit();
        const path=type==='LINE'?[base(),pos(f.get(11),f.get(21))]:row.vertices.map(p=>pos(p.x,p.y));
        if(path.length<2)throw invalid();
        if(flags&1&&type!=='LINE')path.push(path[0]);
        path.layer=layer;
        paths.push(path);
      }else if(['TEXT','MTEXT','ATTRIB'].includes(type)){
        if(type==='ATTRIB'&&(number(70,0)&1))continue;
        const text=row.cleaned??=cleanText(row);
        if(!text)continue;
        characters+=text.length;
        if(characters>1000000)throw limit();
        const x=number(10),y=number(20),h=number(40,1);
        const angle=type==='MTEXT'&&f.has(11)?Math.atan2(number(21,0),number(11)):number(50,0)*Math.PI/180;
        const c=Math.cos(angle),s=Math.sin(angle);
        const origin=base(),along=pos(x+h*c,y+h*s),up=pos(x-h*s,y+h*c);
        const height=Math.hypot(up.x-origin.x,up.y-origin.y);
        const rotation=Math.atan2(along.y-origin.y,along.x-origin.x);
        for(const [i,line] of text.split('\n').entries()){
          if(labels.length>=30000)throw limit();
          if(line.trim())labels.push({...pos(x+i*h*s*1.2,y-i*h*c*1.2),layer,height,rotation,text:line.trim()});
        }
      }else if(!['SEQEND','ATTDEF','POINT'].includes(type))skip();
    }
  }
  visit(entities,(x,y)=>{
    if(!finite(x)||!finite(y))throw invalid();
    return {x,y};
  },'0',0);
  if(!paths.length&&!labels.length)throw Error('No visible model-space lines or labels were found. Explode blocks and export an ASCII DXF or PDF.');
  return {paths,labels,omitted,unusable};
}

// An extent box is not proof of a footprint. Require the named linework to
// cover all four straight sides, with no gaps, extra edges or diagonals.
function rectangle(edges,near){
  if(edges.length<4)return;
  let left=Infinity,right=-Infinity,bottom=Infinity,top=-Infinity;
  for(const e of edges)for(const p of e){
    left=Math.min(left,p.x);right=Math.max(right,p.x);
    bottom=Math.min(bottom,p.y);top=Math.max(top,p.y);
  }
  if(near(left,right)||near(bottom,top))return;
  const sides=[[],[],[],[]];
  for(const [a,b] of edges){
    if(near(a.x,b.x)&&near(a.y,b.y))continue;
    let index=-1;
    if(near(a.y,b.y))index=near(a.y,bottom)?0:near(a.y,top)?1:-1;
    else if(near(a.x,b.x))index=near(a.x,left)?2:near(a.x,right)?3:-1;
    if(index<0)return;
    const key=index<2?'x':'y';
    sides[index].push([Math.min(a[key],b[key]),Math.max(a[key],b[key])]);
  }
  for(const [i,runs] of sides.entries()){
    let end=i<2?left:bottom;
    for(const [a,b] of runs.sort((p,q)=>p[0]-q[0])){
      if(a>end&&!near(a,end))return;
      end=Math.max(end,b);
    }
    if(!near(end,i<2?right:top))return;
  }
  return {left,right,bottom,top};
}

function measure({paths,omitted,unusable},unit){
  const values={},sources={},notes=[];
  const result={values,sources,notes};
  if(omitted.size)notes.push('The DXF preview omits '+Array.from(omitted).slice(0,6).join(', ')+'. Check the original or export a flattened PDF.');
  if(!unit){notes.push('DXF drawing units are missing or unsupported. Check dimensions or export with INSUNITS set.');return result;}
  const [name,scale]=unit;
  const feet=length=>+(length*scale).toFixed(8);
  const near=(a,b)=>Math.abs(a-b)*scale<1e-5;
  const edges={wall:[],roof:[],ridge:[],hip:[],valley:[]};
  for(const path of paths){
    const type=role(path.layer);
    if(type)for(let i=1;i<path.length;i++)edges[type].push([path[i-1],path[i]]);
  }
  const wall=!unusable.has('wall')&&rectangle(edges.wall,near);
  if(!wall){
    if(edges.wall.length)notes.push('The DXF exterior does not form one axis-aligned rectangle. Check each building section.');
    return result;
  }
  const width=feet(wall.right-wall.left),depth=feet(wall.top-wall.bottom);
  if(width<4||depth<4||width>500||depth>500){notes.push('Check DXF units and the exterior dimensions against the project limits.');return result;}
  values.width=width;values.depth=depth;
  sources.width=sources.depth='DXF wall outline in '+name+' · '+width+' × '+depth+' ft. Check that model X runs east and Y runs north.';
  const roof=rectangle(edges.roof,near);
  if(unusable.has('roof')||edges.roof.length&&!roof)return result;
  if(roof){
    const offset=wall.left-roof.left;
    if(offset<0||feet(offset)>20||![roof.right-wall.right,wall.bottom-roof.bottom,roof.top-wall.top].every(v=>near(v,offset))){
      notes.push('The DXF roof does not have one uniform overhang. Check all four edges.');
      return result;
    }
    values.overhang=feet(offset);
    sources.overhang='DXF roof and wall outlines · '+values.overhang+' ft on all four sides.';
  }
  if(edges.valley.length||['valley','hip','ridge'].some(k=>unusable.has(k)))return result;
  const {left:l,right:r,bottom:b,top:t}=roof||wall;
  const x=(l+r)/2,y=(b+t)/2,length=r-l,depthPlan=t-b;
  const same=(p,q)=>near(p.x,q.x)&&near(p.y,q.y);
  const links=([a,b],p,q)=>same(a,p)&&same(b,q)||same(a,q)&&same(b,p);
  if(!edges.hip.length&&edges.ridge.length===1){
    const ridge=edges.ridge[0];
    if(links(ridge,{x:l,y},{x:r,y}))values.ridge='EW';
    if(links(ridge,{x,y:b},{x,y:t}))values.ridge='NS';
    if(values.ridge){
      values.roofType='gable';
      sources.roofType=sources.ridge='DXF ridge spans the center of the '+(roof?'roof':'wall')+' outline · '+values.ridge+'.';
    }
  }else if(edges.hip.length===4){
    const halfRun=Math.min(length,depthPlan)/2, square=near(length,depthPlan);
    const p={x:l+halfRun,y:b+halfRun},q={x:r-halfRun,y:t-halfRun};
    if(square?edges.ridge.length:edges.ridge.length!==1||!links(edges.ridge[0],p,q))return result;
    const corners=[{x:l,y:b},{x:r,y:b},{x:l,y:t},{x:r,y:t}];
    for(const corner of corners){
      const end=(length>depthPlan?corner.x===l:corner.y===b)?p:q;
      if(!edges.hip.some(e=>links(e,corner,end)))return result;
    }
    values.roofType='hip';
    sources.roofType='DXF hips join all four corners to the '+(square?'peak.':'ridge.');
    if(!square){values.ridge=length>depthPlan?'EW':'NS';sources.ridge=sources.roofType;}
  }
  return result;
}

export function readPlanDxf(bytes){
  if(!(bytes instanceof Uint8Array)||!bytes.length)throw invalid();
  if(bytes.length>32*1024*1024)throw limit();
  if(bytes.includes(0))throw Error('Binary DXF cannot be read. Export an ASCII DXF or PDF.');
  let src;
  try{src=new TextDecoder('utf-8',{fatal:true}).decode(bytes);}
  catch{src=new TextDecoder('windows-1252').decode(bytes);}
  const model=parse(src.replace(/\r\n?/g,'\n').trim());
  const drawing=collect(model);
  return drawingDocument(drawing,model.unit,measure(drawing,model.unit));
}

// Native readers supply numeric paths directly. All CAD previews share the
// same fitted coordinate transform and measurement checks, with no interchange file.
export function nativeDrawing(packet,kind){
  if(!packet?.paths?.length&&!packet?.texts?.length){
    const missing=packet?.references?.filter(r=>r.status!=='loaded').map(r=>r.name).slice(0,5);
    if(missing?.length)throw Error('Select the host together with its missing drawings · '+missing.join(', '));
    throw Error('No supported geometry found. Check model space, visible layers and referenced files.');
  }
  const drawing={paths:packet.paths.map(({points,layer,linked})=>Object.assign(points,{layer,linked})),
    labels:packet.texts||[],omitted:new Set(packet.omitted),unusable:new Set((packet.unusableLayers||[]).map(role))};
  if(kind==='rvt'){
    const doc=drawingDocument(drawing,unitTable.get(2),{values:{},sources:{},notes:packet.notes});
    doc.pages[0].revit=packet;
    return doc;
  }
  const unit=unitTable.get(packet.unit),result=measure(drawing,unit);
  result.notes=[...packet.notes,...result.notes.map(s=>s.replaceAll('DXF','DWG'))];
  for(const k in result.sources)result.sources[k]=result.sources[k].replaceAll('DXF','DWG');
  const doc=drawingDocument(drawing,unit,result);
  const roles={wall:[],roof:[],ridge:[],valley:[],hip:[]};
  if(unit)for(const path of drawing.paths){
    const type=role(path.layer);
    if(type)roles[type].push(path.map(p=>({x:p.x*unit[1],y:p.y*unit[1],
      ...(Number.isFinite(p.z)?{z:p.z*unit[1]}:{})})));
  }
  const refs=packet.references||[];
  result.notes.unshift(...refs.slice(0,24).map(r=>'External drawing · '+r.name+' · '+r.status));
  doc.pages[0].dwg={roles,faces:packet.faces||[],meshFailed:packet.meshFailed,reviewOnly:packet.reviewOnly,
    references:refs,unsupported:[...drawing.unusable].filter(Boolean)};
  return doc;
}

function drawingDocument(drawing,unit,dxf){
  
  dxf.pointCount=drawing.paths.reduce((sum,path)=>sum+path.length,0);
  let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
  const include=({x,y})=>{
    minX=Math.min(minX,x);minY=Math.min(minY,y);
    maxX=Math.max(maxX,x);maxY=Math.max(maxY,y);
  };
  for(const path of drawing.paths)for(const p of path)include(p);
  for(const label of drawing.labels){
    const {x,y,text,height:h,rotation}=label;
    const c=Math.cos(rotation),s=Math.sin(rotation),w=text.length*.6*h;
    include(label);
    include({x:x+w*c,y:y+w*s});
    include({x:x-h*s,y:y+h*c});
    include({x:x+w*c-h*s,y:y+w*s+h*c});
  }
  const factor=1440/Math.max(maxX-minX,maxY-minY);
  if(!Number.isFinite(factor)||factor>1e12)throw invalid();
  // Match the range of scales supported by the vector elevation reader.
  const pointsPerFoot=unit?factor/unit[1]:0;
  dxf.scale=pointsPerFoot>=1&&pointsPerFoot<=144?pointsPerFoot:null;
  const width=(maxX-minX)*factor+60,height=(maxY-minY)*factor+60;
  const map=({x,y})=>({x:30+(x-minX)*factor,y:30+(maxY-y)*factor});
  let paths=drawing.paths.map(path=>Object.assign(path.map(map),{layer:path.layer,linked:path.linked}));
  if(paths.some(p=>typeof p.linked==='boolean')){
    // Draw reference details underneath the exterior and linked linework.
    const rank=p=>(p.linked?2:0)+(p.layer==='Roof'||p.layer==='Wall'?1:0);
    paths.sort((a,b)=>rank(a)-rank(b));
  }
  const lines=drawing.labels.map(label=>{
    const {x,y}=map(label),{rotation,text,layer}=label;
    const height=label.height*factor;
    // A printing instruction in model space cannot calibrate this preview.
    const paperScale=/^(?:SCALE\b|[\d .\/]+"[\s]*=)/i.test(text.replace(/[″“”]/g,'"'));
    return {x,y,text,height,layer,rotation:-rotation,right:x+height*.6*text.length,
      axis:paperScale?'':Math.abs(Math.sin(rotation))<.12?'x':Math.abs(Math.cos(rotation))<.12?'y':''};
  }).sort((a,b)=>a.y-b.y||a.x-b.x);
  function check(number){
    if(number!==1||!paths)throw Error('Reopen the drawing to view this sheet.');
  }
  async function renderPage(number,canvas,{maxSide=2200,showDetails=true}={}){
    check(number);
    const scale=Math.min(4096,Math.max(1,Number(maxSide)||2200))/Math.max(width,height);
    canvas.width=Math.ceil(width*scale);canvas.height=Math.ceil(height*scale);
    const ctx=canvas.getContext('2d');
    ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.scale(scale,scale);
    ctx.lineWidth=1.1;ctx.strokeStyle='#132c3c';ctx.fillStyle='#132c3c';
    for(const path of paths){
      const context=typeof path.linked==='boolean';
      const outline=path.layer==='Wall'||path.layer==='Roof';
      const detail=context&&/^(Fixture|Furniture|Room|Other mesh|Railing|Beam|Frame|Column|Stair|Stair flight)$/.test(path.layer);
      if(detail&&!showDetails)continue;
      ctx.strokeStyle=detail?(path.linked?'#78b5bd':'#b4c2cb'):path.linked?'#007b91':context&&!outline?'#758995':'#132c3c';
      ctx.lineWidth=detail?1.3:context?(outline?3.6:path.linked?3:1.9):1.1;
      ctx.beginPath();ctx.moveTo(path[0].x,path[0].y);
      for(let i=1;i<path.length;i++)ctx.lineTo(path[i].x,path[i].y);
      ctx.stroke();
    }
    for(const line of lines){
      ctx.save();ctx.translate(line.x,line.y);ctx.rotate(line.rotation);
      ctx.font=Math.max(.1,line.height)+'px sans-serif';ctx.fillText(line.text,0,0);
      ctx.restore();
    }
    return {scale,width:canvas.width,height:canvas.height};
  }
  return {pages:[{number:1,width,height,lines,annotations:[],dxf}],renderPage,
    async paths(number){check(number);return paths;},
    async modelAttachment(){return null;},destroy(){paths=null;}};
}

