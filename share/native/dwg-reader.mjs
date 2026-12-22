// Read the DWG's own model-space entities. File references, OLE objects, VBA,
// plot styles and custom proxies never supply executable content or external URLs.
const versions=/^AC(?:1009|1012|1014|1015|1018|1021|1024|1027|1032)$/;
const invalid=()=>Error('The DWG could not be read. Check the original file for damage, locked content or an unsupported version.');
const limit=()=>Error('This DWG exceeds the import limits. Save the relevant exterior layers in a smaller DWG and try again.');
function scalar(n){
  if(!Number.isFinite(n)||Math.abs(n)>=1e13)throw invalid();
  return n;
}
function point(x,y){return {x:scalar(x),y:scalar(y)};}

function geometry(doc,unit,notes){
  const paths=[],texts=[],omitted=new Set(),unusableLayers=new Set(),stack=new Set();
  let total=0,visited=0,characters=0,curved=false;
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
  function visit(entities,transform,defaultLayer,depth,dimension=false){
    if(depth>8)throw limit();
    const pos=p=>transform(scalar(p.x),scalar(p.y));
    for(const e of entities){
      if(++visited>80000)throw limit();
      const type=e.objectName,rawLayer=e.layer?.name||'0';
      if(rawLayer.length>255)throw limit();
      const layer=dimension?'DWG-DIMENSION':rawLayer==='0'?defaultLayer:rawLayer;
      if(e.isInvisible||e.layer?.isOn===false||(e.layer?.layerFlags&1))continue;
      const skip=()=>{
        omitted.add(String(type||'object').slice(0,32));
        if(!dimension)unusableLayers.add(layer);
      };
      if(e.normal&&(e.normal.x!==0||e.normal.y!==0||e.normal.z!==1)){skip();continue;}
      if(type==='INSERT'||type==='MINSERT'||type==='DIMENSION'){
        const block=e.block;
        if(!block||block.isUnloaded||(block.blockFlags&28)||e.isMultiple||stack.has(block)){skip();continue;}
        stack.add(block);
        if(type==='DIMENSION'){
          // Render the stored annotation, without mistaking its witness lines for a wall.
          visit(block.entities,transform,layer,depth+1,true);
        }else{
          const sx=scalar(e.xScale),sy=scalar(e.yScale),angle=scalar(e.rotation);
          const x0=scalar(e.insertPoint.x),y0=scalar(e.insertPoint.y);
          const bx=scalar(block.blockEntity?.basePoint?.x??0),by=scalar(block.blockEntity?.basePoint?.y??0);
          if(!sx||!sy)throw invalid();
          const c=Math.cos(angle),s=Math.sin(angle);
          visit(block.entities,(x,y)=>{
            const dx=(x-bx)*sx,dy=(y-by)*sy;
            return transform(x0+dx*c-dy*s,y0+dx*s+dy*c);
          },layer,depth+1,dimension);
          // ATTRIB coordinates already include the owning insert's transform.
          if(e.hasAttributes)visit(e.attributes,transform,layer,depth+1,dimension);
        }
        stack.delete(block);
      }else if(type==='LINE'){
        addPath(layer,[pos(e.startPoint),pos(e.endPoint)]);
      }else if(type==='LWPOLYLINE'||type==='POLYLINE'){
        if(type==='POLYLINE'&&(e.flags&118)){skip();continue;}
        const pts=[];
        let bulged=false;
        for(const v of e.vertices){
          if(pts.length+total>=160000)throw limit();
          if(v.bulge)bulged=true;
          pts.push(pos(v.location));
        }
        if(bulged||pts.length<2){skip();continue;}
        if(e.isClosed)pts.push(pts[0]);
        addPath(layer,pts);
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
  if(!paths.length&&!texts.length)throw Error('No supported DWG lines or labels are visible. Enable the relevant model-space layers and bind any external references.');
  if(curved)notes.push('Arcs and circles are approximated for viewing. Verify curved edges before using the measurements.');
  return {paths,texts,unit,notes,omitted:[...omitted],unusableLayers:[...unusableLayers]};
}

export function readDwg(bytes,acad){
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
  return geometry(doc,Number.isInteger(unit)?unit:0,notes);
}
