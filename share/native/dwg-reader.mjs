import {planarBody} from './dwg-body.mjs?v=4';
import {readExtraEntity} from './dwg-extra.mjs?v=4';

const modelers=new Set(['3DSOLID','BODY','REGION','PLANESURFACE','SURFACE','EXTRUDEDSURFACE']);
const cross=(a,b)=>({x:a.y*b.z-a.z*b.y,y:a.z*b.x-a.x*b.z,z:a.x*b.y-a.y*b.x});
function normalize({x,y,z}){
  const r=Math.hypot(x,y,z);
  if(!r||!Number.isFinite(r))throw invalid();
  return {x:x/r,y:y/r,z:z/r};
}
// DWG object coordinates use the arbitrary axis algorithm. Preserve Z through
// nested inserts, but keep previews as projected XY in native drawing units.
function objectSpace(parent,normal,elevation){
  const w=normalize(normal);
  const axis=Math.abs(w.x)<1/64&&Math.abs(w.y)<1/64?{x:0,y:1,z:0}:{x:0,y:0,z:1};
  const u=normalize(cross(axis,w)),v=cross(w,u);
  return (x,y,z)=>{
    const h=z??elevation;
    const p=parent(x*u.x+y*v.x+h*w.x,x*u.y+y*v.y+h*w.y,x*u.z+y*v.z+h*w.z);
    return z===undefined?point(p.x,p.y):p;
  };
}
// Read the DWG's own model-space entities. File references, OLE objects, VBA,
// plot styles and custom proxies never supply executable content or external URLs.
const versions=/^AC(?:1009|1012|1014|1015|1018|1021|1024|1027|1032)$/;
const invalid=()=>Error('The DWG could not be read. Check the original file for damage, locked content or an unsupported version.');
const limit=()=>Error('This DWG exceeds the import limits. Save the relevant exterior layers in a smaller DWG and try again.');
function scalar(n){
  if(!Number.isFinite(n)||Math.abs(n)>=1e13)throw invalid();
  return n;
}
function point(x,y,z){return z===undefined?{x:scalar(x),y:scalar(y)}:{x:scalar(x),y:scalar(y),z:scalar(z)};}

// Evaluate rational B-splines with bounded de Boor interpolation, in the
// original local frame. Fit-only splines have no unique control polygon.
function splinePoints(e,transform){
  const p=e.controlPoints,k=e.knots,w=e.weights,d=e.degree,n=p.length;
  if(n>2048||k.length>4096||w.length>2048)throw limit();
  if(!n&&e.fitPoints?.length>1){
    if(e.fitPoints.length>4096)throw limit();
    return e.fitPoints.map(q=>transform(q.x,q.y));
  }
  if(!Number.isInteger(d)||d<1||d>8||n<=d||k.length!==n+d+1||k[n]<=k[d]||
     k.some((v,i)=>!Number.isFinite(v)||v<k[i-1])||(w.length&&w.length!==n))return [];
  const samples=Math.max(24,Math.min(256,4*n)),points=[];
  let span=d;
  for(let i=0;i<=samples;i++){
    const t=k[d]+(k[n]-k[d])*i/samples;
    while(span<n-1&&t>=k[span+1])span++;
    const a=[];
    for(let j=span-d;j<=span;j++){
      const weight=scalar(w[j]??1);
      a.push([p[j].x*weight,p[j].y*weight,weight]);
    }
    for(let r=1;r<=d;r++)for(let j=d;j>=r;j--){
      const index=span-d+j,range=k[index+d-r+1]-k[index];
      const f=range?(t-k[index])/range:0;
      for(let b=0;b<3;b++)a[j][b]+= (1-f)*(a[j-1][b]-a[j][b]);
    }
    const [x,y,weight]=a[d];
    if(!weight)return [];
    points.push(transform(x/weight,y/weight));
  }
  return points;
}
const toFeet={1:1/12,2:1,4:1/304.8,5:10/304.8,6:1000/304.8,10:3,21:1200/3937/.3048};
function geometry(root,resolve,open){
  const {doc,unit}=root,notes=[...root.notes],feet=toFeet[unit];
  const paths=[],texts=[],faces=[],references=[],omitted=new Set(),unusableLayers=new Set(),stack=new Set();
  const linked=new Set([root]),reported=new Set();
  let total=0,visited=0,characters=0,curved=false,reviewOnly=false,cells=0,controlCount=0,bodyBytes=0,usedBody=false,voidCount=0,curvedBodies=false;
  function reference(name,status){
    if(status!=='loaded'&&status!=='overlay')reviewOnly=true;
    const key=fold(name)+'|'+status;
    if(reported.has(key))return;
    if(references.length>=1024)throw limit();
    reported.add(key);
    references.push({name,status});
  }
  function addPath(layer,points){
    if(points.length<2)return;
    total+=points.length;
    if(total>160000)throw limit();
    paths.push({layer,points});
  }
  function addText(e,layer,transform){
    if(typeof e.value!=='string'||!e.value.trim())return;
    if(e.value.length>4096)throw limit();
    if((characters+=e.value.length)>1000000)throw limit();
    const raw=e.value.replace(/\\U\+([a-f\d]{4})/gi,(_,h)=>String.fromCharCode(parseInt(h,16)))
      .replace(/%%d/gi,'°').replace(/\\[ACcFfHQTWp][^;\\]{0,150};/g,'')
      .replace(/\\[LlOoKk]|[{}]/g,'').replace(/\\~/g,' ').replace(/\\P/g,'\n')
      .replace(/\\S([^;\\]{1,60});/g,(_,s)=>s.replace(/[#^]/,'/'))
      .replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g,' ');
    const x=scalar(e.insertPoint.x),y=scalar(e.insertPoint.y);
    const h=scalar(e.height),angle=scalar(e.rotation);
    if(h<=0)return;
    const c=Math.cos(angle),s=Math.sin(angle);
    const origin=transform(x,y),along=transform(x+h*c,y+h*s),up=transform(x-h*s,y+h*c);
    const height=scalar(Math.hypot(up.x-origin.x,up.y-origin.y));
    const rotation=Math.atan2(along.y-origin.y,along.x-origin.x);
    for(const [i,line] of raw.split('\n').entries()){
      const text=line.trim();
      if(!text)continue;
      if(texts.length>=30000)throw limit();
      texts.push({...transform(x+i*h*s*1.2,y-i*h*c*1.2),text,layer,height,rotation});
    }
  }
  function visit(entities,parent,defaultLayer,depth,dimension=false,owner=root,parents=[]){
    if(depth>8)throw limit();
    for(const e of entities){
      let transform=parent;
      const pos=p=>{
        if(p.z===undefined||type==='POLYLINE'&&!(e.flags&8))return transform(scalar(p.x),scalar(p.y));
        const q=transform(scalar(p.x),scalar(p.y),scalar(p.z));
        return point(q.x,q.y);
      };
      if(++visited>80000)throw limit();
      const type=e.objectName,rawLayer=e.layer?.name||'0';
      if(rawLayer.length>255)throw limit();
      const layer=dimension?'DWG-DIMENSION':rawLayer==='0'?defaultLayer:rawLayer;
      if(e.isInvisible||e.layer?.isOn===false||(e.layer?.layerFlags&1)||
         parents.some(p=>p.hidden.has(p.prefix+fold(rawLayer))))continue;
      const skip=()=>{
        omitted.add(String(type||'object').slice(0,32));
        if(modelers.has(type)||type==='ACAD_PROXY_ENTITY')reviewOnly=true;
        if(!dimension)unusableLayers.add(layer);
      };
      const curve=points=>{
        if(points.length<2){skip();return;}
        addPath(layer,points);
        unusableLayers.add(layer);
        curved=true;
      };
      const face=(vertices,planar=false,holes=[])=>{
        if(++cells>40000||vertices.length>4096||holes.length>32)throw limit();
        const lift=ring=>{
          if(ring.length>4096)throw limit();
          const pts=[];
          for(const v of ring){
            if(!v)return [];
            const t=transform(v.x,v.y,v.z??0),q=pts.at(-1);
            if(!q||q.x!==t.x||q.y!==t.y||q.z!==t.z)pts.push(t);
          }
          const first=pts[0],last=pts.at(-1);
          if(last&&last.x===first.x&&last.y===first.y&&last.z===first.z)pts.pop();
          return pts;
        };
        const loops=[lift(vertices),...holes.map(lift)];
        if(loops.some(r=>r.length<3)){skip();return;}
        for(const ring of loops){
          const xy=ring.map(({x,y})=>({x,y}));
          addPath(layer,[...xy,xy[0]]);
        }
        if(planar&&loops[0].every(p=>p.z===0)){
          if(holes.length){reviewOnly=true;unusableLayers.add(layer);}
          return;
        }
        if(!/(^|[^A-Z])(?:ROOFS?|ROOFING|RF)(?:[^A-Z]|$)/i.test(layer))return;
        if(!feet){reviewOnly=true;unusableLayers.add(layer);return;}
        for(const [index,pts] of loops.entries()){
          const first=pts[0];
          const area=pts.reduce((sum,a,i)=>{
            const b=pts[(i+1)%pts.length];
            return sum+(a.x-first.x)*(b.y-first.y)-(a.y-first.y)*(b.x-first.x);
          },0);
          if(Math.abs(area)*feet*feet<1e-6){
            if(holes.length){skip();reviewOnly=true;}
            return;
          }
          if((area<0)===(index===0))pts.reverse();
        }
        const [points,...voids]=loops.map(ring=>ring.map(p=>point(p.x*feet,p.y*feet,p.z*feet)));
        if(voids.length)voidCount+=voids.length;
        faces.push({layer,source:'DWG '+type+' '+layer,points,...(voids.length?{holes:voids}:{})});
      };
      // LINE, mesh and spline coordinates are already expressed in world space.
      if(e.normal&&!['LINE','3DFACE','SPLINE','ELLIPSE','MLINE'].includes(type)&&
         (e.normal.x!==0||e.normal.y!==0||e.normal.z!==1)){
        if(['HATCH','INSERT','MINSERT','LWPOLYLINE','POLYLINE','TEXT','ATTRIB','CIRCLE','ARC','SOLID','TRACE'].includes(type)){
          transform=objectSpace(parent,e.normal,e.elevation?.z??e.elevation??e.center?.z??e.insertPoint?.z??0);
        }else{skip();continue;}
      }
      if(readExtraEntity(e,{type,layer,transform,dimension,feet,face,addPath,splinePoints,skip,limit,
        review:()=>{reviewOnly=true;},notes}))continue;
      if(type==='INSERT'||type==='MINSERT'||type==='DIMENSION'){
        const block=e.block;
        if(!block){skip();continue;}
        let child=owner,scope=parents,items=block.entities,base=block.blockEntity?.basePoint;
        const external=!!(block.blockFlags&12);
        if(external){
          const {target,name,status}=resolve(owner,block);
          // Overlays are visible in the immediate host only.
          if((block.blockFlags&8)&&owner!==root){reference(name,'overlay');continue;}
          if(block.isUnloaded){reference(name,'unloaded');continue;}
          if(!target){reference(name,status);continue;}
          if(linked.has(target)){reference(name,'cycle');continue;}
          try{child=open(target);}catch{reference(name,'failed');continue;}
          if(block.name.length>255)throw limit();
          const label=fold(block.name)+'|';
          scope=[...parents.map(p=>({...p,prefix:p.prefix+label})),{prefix:label,hidden:owner.hidden}];
          items=child.doc.modelSpace.entities;
          if(!(base?.x||base?.y||base?.z))base=child.doc.header?.modelSpaceInsertionBase;
          // INSERT scales already include the user's effective drawing-unit
          // conversion. A second conversion would distort the linked geometry.
          if(!reported.has(fold(name)+'|loaded'))notes.push(...child.notes.slice(1));
          reference(name,'loaded');
          linked.add(child);
        }else if(block.isUnloaded||(block.blockFlags&16)||stack.has(block)){skip();continue;}
        stack.add(block);
        if(type==='DIMENSION'){
          visit(items,transform,layer,depth+1,true,child,scope);
        }else{
          const sx=scalar(e.xScale),sy=scalar(e.yScale),sz=scalar(e.zScale??1),angle=scalar(e.rotation);
          const x0=scalar(e.insertPoint.x),y0=scalar(e.insertPoint.y),z0=scalar(e.insertPoint.z??0);
          const bx=scalar(base?.x??0),by=scalar(base?.y??0),bz=scalar(base?.z??0);
          if(!sx||!sy||!sz)throw invalid();
          const c=Math.cos(angle),s=Math.sin(angle);
          const rows=e.rowCount||1,cols=e.columnCount||1;
          if(!Number.isInteger(rows)||!Number.isInteger(cols)||rows<1||cols<1||rows*cols>4096)throw limit();
          for(let row=0;row<rows;row++)for(let col=0;col<cols;col++){
            if(++cells>40000)throw limit();
            visit(items,(x,y,z)=>{
              const dx=(x-bx)*sx+col*(e.columnSpacing||0),dy=(y-by)*sy+row*(e.rowSpacing||0);
              const p=transform(x0+dx*c-dy*s,y0+dx*s+dy*c,z0+((z??0)-bz)*sz);
              return z===undefined?point(p.x,p.y):p;
            },layer,depth+1,dimension,child,scope);
          }
          if(e.hasAttributes)visit(e.attributes,parent,layer,depth+1,dimension,owner,parents);
        }
        if(external)linked.delete(child);
        stack.delete(block);
      }else if(type==='LINE'){
        const line=[e.startPoint,e.endPoint].map(p=>transform(scalar(p.x),scalar(p.y),scalar(p.z??0)));
        addPath(layer,line.some(p=>p.z!==0)?line:line.map(({x,y})=>({x,y})));
      }else if(modelers.has(type)){
        if((bodyBytes+=e.binaryData?.length||0)>32*1024*1024)throw limit();
        const rings=planarBody(e.binaryData,transform,type==='3DSOLID'||type==='BODY'||type==='EXTRUDEDSURFACE',feet);
        if(!rings){skip();continue;}
        usedBody=true;
        for(const ring of rings){
          if(ring.curved){curvedBodies=true;reviewOnly=true;}
          face(ring.points,true,ring.holes);
        }
      }else if((type==='SOLID'||type==='TRACE')&&!dimension){
        if(e.thickness){skip();continue;}
        // Unlike 3DFACE, SOLID stores the last two corners in strip order.
        face([e.firstCorner,e.secondCorner,e.fourthCorner,e.thirdCorner],true);
      }else if(type==='3DFACE'){
        face([e.firstCorner,e.secondCorner,e.thirdCorner,e.fourthCorner]);
      }else if(type==='MESH'){
        if(e.vertices.length>160000||e.faces.length>40000)throw limit();
        if(e.subdivisionLevel||!e.faces.length){skip();continue;}
        for(const indices of e.faces){
          if(indices.length>4096)throw limit();
          face(indices.map(i=>e.vertices[i]));
        }
      }else if(type==='POLYLINE'&&(e.flags&80)){
        const pts=[];
        for(const v of e.vertices){
          if(pts.length>=160000)throw limit();
          pts.push(v.location);
        }
        if(e.flags&64){
          if(!e.faces?.length){skip();continue;}
          for(const f of e.faces){
            const idx=[f.index1,f.index2,f.index3,f.index4].filter(Boolean);
            face(idx.map(i=>pts[Math.abs(i)-1]));
          }
        }else{
          const m=e.mVertexCount,n=e.nVertexCount;
          if(m<2||n<2||m*n!==pts.length){skip();continue;}
          const at=(i,j)=>pts[(i%m)*n+(j%n)];
          for(let i=0;i<m-1+(e.flags&1?1:0);i++)for(let j=0;j<n-1+(e.flags&32?1:0);j++)
            face([at(i,j),at(i+1,j),at(i+1,j+1),at(i,j+1)]);
        }
      }else if(type==='LWPOLYLINE'||type==='POLYLINE'){
        if(type==='POLYLINE'&&(e.flags&6)){skip();continue;}
        const vertices=[];
        for(const v of e.vertices){
          if(vertices.length+total>=160000)throw limit();
          vertices.push(v);
        }
        if(vertices.length<2){skip();continue;}
        if(type==='POLYLINE'&&(e.flags&8)){
          if(e.isClosed&&vertices.length>=3)face(vertices.map(v=>v.location));
          else addPath(layer,vertices.map(({location:p})=>transform(scalar(p.x),scalar(p.y),scalar(p.z??0))));
          continue;
        }
        const pts=[pos(vertices[0].location)];
        let bulged=false;
        for(let i=0;i<vertices.length-(e.isClosed?0:1);i++){
          const p=vertices[i].location,q=vertices[(i+1)%vertices.length].location;
          const b=scalar(vertices[i].bulge??0);
          if(Math.abs(b)>1e-10){
            const dx=q.x-p.x,dy=q.y-p.y,offset=(1-b*b)/(4*b);
            const cx=(p.x+q.x)*.5-dy*offset,cy=(p.y+q.y)*.5+dx*offset;
            const sweep=4*Math.atan(b),n=Math.max(2,Math.ceil(24*Math.abs(sweep)/Math.PI));
            const r=Math.hypot(p.x-cx,p.y-cy),start=Math.atan2(p.y-cy,p.x-cx);
            for(let j=1;j<n;j++){
              const t=start+sweep*j/n;
              pts.push(transform(cx+r*Math.cos(t),cy+r*Math.sin(t)));
            }
            bulged=true;
          }
          pts.push(pos(q));
          if(pts.length+total>160000)throw limit();
        }
        if(bulged)curve(pts);else addPath(layer,pts);
      }else if(type==='SPLINE'){
        if((controlCount+=e.controlPoints.length+e.knots.length)>500000)throw limit();
        curve(splinePoints(e,transform));
      }else if(type==='ELLIPSE'){
        const v=e.majorAxisEndPoint,r=scalar(e.radiusRatio),p=e.center;
        const a=scalar(e.startParameter),b=scalar(e.endParameter);
        const minor=cross(normalize(e.normal||{x:0,y:0,z:1}),v);
        let sweep=b-a;
        if(sweep<=0)sweep+=2*Math.PI;
        if(r<=0||sweep<=0||sweep>2*Math.PI+.00001){skip();continue;}
        const n=Math.max(4,Math.ceil(24*sweep/Math.PI)),pts=[];
        for(let i=0;i<=n;i++){
          const t=a+sweep*i/n,c=Math.cos(t),s=Math.sin(t)*r;
          const q=transform(p.x+v.x*c+minor.x*s,p.y+v.y*c+minor.y*s,(p.z??0)+(v.z??0)*c+minor.z*s);
          pts.push(point(q.x,q.y));
        }
        curve(pts);
      }else if(type==='CIRCLE'||type==='ARC'){
        // A polygonal preview of an arc must never certify a straight roof edge.
        const x=scalar(e.center.x),y=scalar(e.center.y),r=scalar(e.radius);
        if(r<=0){skip();continue;}
        const a=type==='ARC'?scalar(e.startAngle):0;
        const b=type==='ARC'?scalar(e.endAngle):Math.PI*2;
        const sweep=b<a?b-a+Math.PI*2:b-a;
        if(sweep<=0||sweep>Math.PI*2+.00001){skip();continue;}
        const n=Math.min(48,Math.max(4,Math.ceil(24*sweep/Math.PI)));
        const points=[];
        for(let i=0;i<=n;i++){
          const t=a+i*sweep/n;
          points.push(transform(x+r*Math.cos(t),y+r*Math.sin(t)));
        }
        addPath(layer,points);
        unusableLayers.add(layer);
        curved=true;
      }else if(type==='LEADER'){
        if(e.vertices.length+total>160000)throw limit();
        addPath('DWG-DIMENSION',e.vertices.map(pos));
      }else if(type==='SOLID'&&dimension){
        addPath(layer,[e.firstCorner,e.secondCorner,e.fourthCorner,e.thirdCorner,e.firstCorner].map(pos));
      }else if(type==='TEXT'||type==='MTEXT'||type==='ATTRIB'){
        if(type==='ATTRIB'&&(e.flags&1))continue;
        addText(e,layer,transform);
      }else if(!['ATTDEF','POINT','SEQEND'].includes(type))skip();
    }
  }
  visit(doc.modelSpace.entities,point,'0',0);
  if(!paths.length&&!texts.length&&!reviewOnly)throw Error('No supported DWG lines or labels are visible. Enable the relevant model-space layers and select the linked DWGs together.');
  if([...omitted].some(name=>modelers.has(name)))notes.push('Some DWG bodies could not be measured. Unsupported surfaces, broken loops and incomplete records are excluded.');
  if(voidCount)notes.push('DWG roof openings · '+voidCount+'. Check opening positions and perimeter flashing.');
  if(curvedBodies)notes.push('Circular and elliptical body edges use sampled points. Check curved surfaces and opening sizes before ordering.');
  if(usedBody)notes.push('DWG planar regions and upper solid surfaces use their stored boundaries. Verify roof layers, levels and any omitted objects.');
  if(curved)notes.push('Curves use sampled points for viewing. Fit-only splines connect their fit points. Verify these edges before using measurements.');
  if(references.some(r=>r.status==='overlay'))notes.push('Nested DWG overlays are not displayed in the host drawing.');
  if(reviewOnly)notes.push('Review this DWG before measuring. Check the drawing units, unresolved links and unsupported objects.');
  return {paths,texts,faces,references,reviewOnly,unit,notes,omitted:[...omitted],unusableLayers:[...unusableLayers]};
}

function decode(bytes,acad){
  if(!(bytes instanceof Uint8Array)||bytes.length<256)throw invalid();
  if(bytes.length>32*1024*1024)throw limit();
  const version=String.fromCharCode(...bytes.subarray(0,6));
  if(!versions.test(version))throw Error('Unsupported DWG version. Save as an AutoCAD 2018 DWG and try again.');
  let doc,issues=0;
  try{
    const config=new acad.DwgReaderConfiguration();
    config.readSummaryInfo=false;
    config.ignoreProxyGraphics=true;
    const buffer=bytes.byteOffset||bytes.byteLength!==bytes.buffer.byteLength?new Uint8Array(bytes).buffer:bytes.buffer;
    doc=acad.DwgReader.readFromStreamWithConfig(buffer,config,(_,event)=>{
      if(event.notificationType)issues++;
    });
    if(!doc?.modelSpace?.entities)throw invalid();
  }catch{throw invalid();}
  const unit=doc.header?.insUnits;
  const notes=['Native DWG '+version+' · Visible model space. Check orientation and referenced drawings.'];
  if(issues)notes.push('The DWG reader reported '+issues+' warning'+(issues===1?'':'s')+'. Check the original for missing details.');
  return {doc,unit:Number.isInteger(unit)?unit:0,notes};
}

// Resolve references strictly inside the file selection. The embedded DWG path
// can be a drive, network or relative path. Never request it from disk or web.
const fold=s=>String(s).normalize('NFC').replaceAll('\\','/').toLowerCase();
const basename=s=>String(s).replaceAll('\\','/').split('/').pop().replace(/[\0-\x1f\x7f]/g,'').slice(0,255);
function relative(dir,name){
  const parts=[];
  for(const item of (dir+name).split('/')){
    if(!item||item==='.')continue;
    if(item==='..'){if(!parts.length)return '';parts.pop();}
    else parts.push(item);
  }
  return parts.join('/');
}
function project(files,acad){
  if(files.length>8||files.reduce((n,f)=>n+f.bytes.byteLength,0)>256*1024*1024)throw limit();
  const entries=files.map(({name,bytes})=>{
    if(!name||name.length>2048)throw invalid();
    const path=relative('',fold(name));
    return {name,bytes,path,dir:path.slice(0,path.lastIndexOf('/')+1),leaf:fold(basename(name)),links:new Map()};
  });
  function open(file){
    if(file.error)throw file.error;
    if(!file.doc){
      try{
        Object.assign(file,decode(file.bytes,acad));
        file.hidden=new Set();
        for(const l of file.doc.layers||[])if(l.isOn===false||(l.layerFlags&1))file.hidden.add(fold(l.name));
      }catch(err){file.error=err;throw err;}
    }
    return file;
  }
  function resolve(file,block){
    if(file.links.has(block))return file.links.get(block);
    let raw=(block.blockEntity?.xRefPath||block.name||'drawing').trim();
    if(raw.length>2048)throw limit();
    if(!/\.[^\\/]+$/.test(raw))raw+='.dwg';
    const name=basename(raw),key=fold(raw),leaf=fold(name);
    const path=/^(\/|[a-z]+:)/i.test(key)?'':relative(file.dir,key);
    let candidates=path?entries.filter(e=>e.path===path):[];
    if(!candidates.length)candidates=entries.filter(e=>e.leaf===leaf);
    const status=candidates.length>1?'ambiguous':candidates.length?'loaded':'missing';
    const match={name,status,candidates,target:status==='loaded'?candidates[0]:null};
    file.links.set(block,match);
    return match;
  }
  function roots(){
    if(entries.length<=1)return entries;
    const targeted=new Set(),seen=new Set(),roots=[];
    for(const file of entries){
      try{open(file);}catch{continue;} // Bad attachments must not hide a usable host.
      const expanded=new Set();
      let count=0;
      function scan(entities,depth){
        if(depth>8)throw limit();
        for(const e of entities){
          if(++count>80000)throw limit();
          if(!['INSERT','MINSERT'].includes(e.objectName)||!e.block||expanded.has(e.block))continue;
          expanded.add(e.block);
          if(e.block.blockFlags&12){
            for(const child of resolve(file,e.block).candidates)targeted.add(child);
          }else scan(e.block.entities,depth+1);
        }
      }
      scan(file.doc.modelSpace.entities,0);
    }
    function mark(file,group=seen){
      if(group.has(file))return;
      group.add(file);
      for(const link of file.links.values())for(const child of link.candidates)mark(child,group);
    }
    for(const file of entries)if(!targeted.has(file)){roots.push(file);mark(file);}
    // A cycle has no unreferenced host. Start with the drawing that reaches
    // the most unvisited files so a leaf cannot become a second standalone job.
    while(seen.size<entries.length){
      let choice,best=0;
      for(const file of entries){
        if(seen.has(file))continue;
        const group=new Set(seen);
        mark(file,group);
        if(group.size>best){choice=file;best=group.size;}
      }
      roots.push(choice);
      mark(choice);
    }
    return roots;
  }
  const render=file=>geometry(open(file),resolve,open);
  return {entries,roots,render};
}

export function readDwgSet(files,acad){
  const set=project(files,acad);
  return set.roots().map(file=>({name:file.name,packet:set.render(file)}));
}

export function readDwg(bytes,acad,{files=[],name}={}){
  name=name||files.find(f=>f.bytes===bytes)?.name||'drawing.dwg';
  const i=files.findIndex(f=>f.bytes===bytes||f.name===name);
  const set=project([{name,bytes},...files.filter((_,j)=>j!==i)],acad);
  return set.render(set.entries[0]);
}
