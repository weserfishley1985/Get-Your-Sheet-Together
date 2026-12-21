import {getPanelProfile,selectedPan} from './panel-catalog.mjs';
import {project,validPolygon} from './geometry.mjs';
import {wallPanelDefaults} from './wall-panels.mjs';
import {getWalls,validateOpening} from './walls.mjs';
import {trimDefaults,readTrimSettings} from './roof-trim.mjs';

export const PROJECT_VERSION=16;
export const EDGE_TYPES=['Unlabeled','Ridge','Hip','Valley','Rake','Eave','Flashing'];
export const REPORT_EDGE_TYPES=['Ridge','Hip','Valley','Rake','Eave'];

// The first unit is the default. Only modeled trim has a stock-piece count.
export const PRICING_ITEMS=[
 ['Roof','Roof panels',['sqft','lf','piece']],
 ['Wall','Wall panels',['sqft','lf','piece']],
 ['Ridge','Ridge cap',['lf','piece']],
 ['Hip','Hip trim',['lf']],
 ['Valley','Valley trim',['lf']],
 ['Rake','Rake trim',['lf','piece']],
 ['Eave','Eave trim',['lf','piece']],
 ['Flashing','Flashing',['lf']],
 ['Casing','Opening casing',['lf','piece']],
 ['Fascia','Fascia',['lf','piece']]
].map(([key,description,units])=>({key,description,units}));

function readPricing(raw){
 if(!raw||typeof raw!=='object'||Array.isArray(raw))throw Error('Invalid item pricing');
 const result={};
 for(const key of Object.keys(raw)){
  const item=PRICING_ITEMS.find(p=>p.key===key),line=raw[key];
  if(!item||!line||Array.isArray(line)||!item.units.includes(line.unit))throw Error('Invalid pricing item or unit');
  if(!Number.isFinite(line.rate)||line.rate<0||line.rate>10000)throw Error('Invalid rate for '+item.description);
  result[key]={unit:line.unit,rate:line.rate};
 }
 return result;
}

const FACE_TYPES=['Main roof','Dormer','Porch','Garage'];
const cleanText=(value,max=300)=>String(value??'').replace(/[\u0000-\u001f\u007f]/g,' ').trim().slice(0,max);
const finite=(value,min,max,name)=>{const number=Number(value);if(!Number.isFinite(number)||number<min||number>max)throw Error(`Invalid ${name}`);return number};
const id=(value,prefix,index,used)=>{let next=cleanText(value,100);if(!next||used.has(next))next=`${prefix}-${index+1}-${Math.random().toString(36).slice(2,10)}`;used.add(next);return next};

export function createProjectState(){
 return {version:PROJECT_VERSION,trim:{...trimDefaults},address:'',origin:{lat:44.9385,lng:-123.0303},outlines:[],faces:[],building:null,walls:[],wallOpenings:[],wallFinishes:[],settings:{groupPanelLengths:true,width:16,maxLength:32,allowance:0,color:'#477785',autoSnap:true,snapTolerance:6,gridSnap:true},materials:{panelType:'Standing seam',gauge:'26 ga',colorName:'Slate blue'},customer:{name:'',company:'',phone:'',email:''},quote:{projectName:'',number:'',date:new Date().toISOString().slice(0,10),validUntil:'',taxRate:0,materialPricePerSqFt:0,trimPrices:{Ridge:0,Hip:0,Valley:0,Rake:0,Eave:0},accessories:[],notes:''},panelOverrides:[],ui:{step:1,view:'map',showPanels:false,selectedFaceId:null,selectedOutlineId:null,selectedEdge:null,map:null,camera:null}};
}

export function snapshotProject(state,ui={}){
 const copy=structuredClone(state);
 copy.version=PROJECT_VERSION;
 copy.ui={...createProjectState().ui,...copy.ui,...structuredClone(ui)};
 return copy;
}

// Only a single full wall or horizontal band is supported per exterior
// wall. Heights are feet from the floor, clipped at the current roof.
function readWallFinishes(raw,allWalls){
 if(raw.version<13||raw.wallFinishes===undefined)return [];
 const finishes=raw.wallFinishes;
 if(!Array.isArray(finishes)||finishes.length>allWalls.length)throw Error('Invalid wall finishes. Use one finish per wall.');
 if(!finishes.length)return [];
 const counts=new Map(),seen=new Set();
 for(const wall of allWalls)counts.set(wall.id,(counts.get(wall.id)||0)+1);
 // Older standalone walls can have duplicate IDs that the reader repairs.
 // A finish referring to such an ID cannot be unambiguously assigned.
 const originalIds=new Set();
 for(const wall of raw.walls||[]){
  const key=cleanText(wall.id,100);
  if(originalIds.has(key))counts.set(key,2);
  originalIds.add(key);
 }
 return Array.from(finishes,entry=>{
  if(entry?.material!=='masonry')throw Error('Invalid wall finish material');
  const {wallId,material,height}=entry;
  if(!counts.has(wallId))throw Error('Wall finish references a missing wall');
  if(seen.has(wallId)||counts.get(wallId)!==1)throw Error('Duplicate wall finish or ambiguous wall identifier');
  seen.add(wallId);
  if(height!==null&&(!Number.isFinite(height)||height<=0||height>200))throw Error('Invalid masonry height. Enter a positive height up to 200 ft or choose the full wall.');
  return {wallId,material,height};
 });
}

export function parseProject(input){
 const raw=typeof input==='string'?JSON.parse(input):structuredClone(input);
 if(!raw||![2,3,4,5,6,7,8,9,10,11,12,13,14,15,PROJECT_VERSION].includes(raw.version)||!Array.isArray(raw.faces))throw Error('Unsupported or missing project-file version');
 if(raw.faces.length>100)throw Error('Project has too many roof planes');
 const origin={lat:finite(raw.origin?.lat,-85,85,'project latitude'),lng:finite(raw.origin?.lng,-180,180,'project longitude')};
 const validatePoints=(points,label)=>{
  if(!Array.isArray(points)||points.length<3||points.length>300)throw Error(`${label} has an invalid number of points`);
  const clean=points.map((point,index)=>({lat:finite(point?.lat,-85,85,`${label} point ${index+1} latitude`),lng:finite(point?.lng,-180,180,`${label} point ${index+1} longitude`)}));
  if(!validPolygon(clean.map(point=>project(point,origin))))throw Error(`${label} crosses itself or is too small`);
  return clean;
 };
 const used=new Set();
 const faces=raw.faces.map((face,index)=>{
  const points=validatePoints(face.points,`Roof plane ${index+1}`);
  const extras = {};
  if(face.covering!==undefined){
   if(!['membrane','deck'].includes(face.covering))throw Error('Unsupported roof covering');
   extras.covering=face.covering;
  }
  if (raw.version >= 11) {
   if (face.independent !== undefined && typeof face.independent !== 'boolean') throw Error('Invalid roof connection setting');
   if (face.independent) extras.independent = true;
   if (face.posts !== undefined) {
    if (raw.version>=12 && face.postBasis!==undefined) {
     if(face.postBasis!=='bounds')throw Error('Invalid porch post reference frame');
     extras.postBasis='bounds';
    }
    if (!Array.isArray(face.posts) || face.posts.length > 64) throw Error('Invalid porch support list');
    extras.posts = face.posts.map(post => {
     if (![post?.u, post?.v, post?.size].every(Number.isFinite)) throw Error('Invalid porch support dimensions');
     return {
      u:finite(post.u, 0, 1, 'post location across roof'),
      v:finite(post.v, 0, 1, 'post location along roof'),
      size:finite(post.size, 1, 36, 'post width in inches')
     };
    });
   }
  }
  return {...extras,id:id(face.id,'plane',index,used),name:cleanText(face.name||`Plane ${index+1}`,60)||`Plane ${index+1}`,type:FACE_TYPES.includes(face.type)?face.type:'Main roof',pitch:finite(face.pitch,0,24,`plane ${index+1} pitch`),bearing:finite(face.bearing,0,359,`plane ${index+1} direction`),eave:finite(face.eave,0,200,`plane ${index+1} low-edge height`),points,edges:points.map((_,edgeIndex)=>EDGE_TYPES.includes(face.edges?.[edgeIndex])?face.edges[edgeIndex]:'Unlabeled')};
 });
 const rawOutlines=raw.version>=3&&Array.isArray(raw.outlines)?raw.outlines:[];
 if(rawOutlines.length>20)throw Error('Project has too many outlines');
 const outlines=rawOutlines.map((outline,index)=>({id:id(outline.id,'outline',index,used),name:cleanText(outline.name||`Roof outline ${index+1}`,60)||`Roof outline ${index+1}`,points:validatePoints(outline.points,`Roof outline ${index+1}`)}));
 const defaults=createProjectState(),settings=raw.settings||{};
 if (raw.version >= 8 && settings.groupPanelLengths !== undefined && typeof settings.groupPanelLengths !== 'boolean') throw Error('Invalid panel length grouping setting');
 const cleanSettings={groupPanelLengths:raw.version>=8 && settings.groupPanelLengths===true,width:finite(settings.width,1,120,'panel coverage width'),maxLength:finite(settings.maxLength,1,200,'maximum panel length'),allowance:finite(settings.allowance,0,48,'panel allowance'),color:/^#[a-f\d]{6}$/i.test(settings.color||'')?settings.color:defaults.settings.color,autoSnap:settings.autoSnap!==false,snapTolerance:finite(settings.snapTolerance??6,.5,24,'junction snap tolerance'),gridSnap:settings.gridSnap!==false};
 if(settings.offsetInches!==undefined)cleanSettings.offsetInches=finite(settings.offsetInches,-120,120,'roof panel shift');
 const roofProfile=getPanelProfile(settings.profileId,'roof');
 if(roofProfile?.widths?.includes(cleanSettings.width)){
  cleanSettings.profileId=roofProfile.id;
  const savedPan=raw.version<9?(roofProfile.pans?.includes('flat')?'flat':undefined):settings.panStyle;
  const pan=selectedPan(roofProfile,cleanSettings.width,savedPan);
  if(raw.version>=9&&savedPan!=null&&pan?.id!==savedPan)throw Error('Unsupported pan style for '+roofProfile.name);
  if(pan)cleanSettings.panStyle=pan.id;
 }
 const materials={panelType:cleanText(raw.materials?.panelType||'Standing seam',80)||'Standing seam',gauge:cleanText(raw.materials?.gauge||'26 ga',30)||'26 ga',colorName:cleanText(raw.materials?.colorName||'Custom color',60)||'Custom color'};
 const customer={name:cleanText(raw.customer?.name,100),company:cleanText(raw.customer?.company,100),phone:cleanText(raw.customer?.phone,50),email:cleanText(raw.customer?.email,120)};
 const sourceQuote=raw.quote||{},trimPrices={};for(const type of REPORT_EDGE_TYPES)trimPrices[type]=finite(sourceQuote.trimPrices?.[type]??0,0,10000,`${type.toLowerCase()} price`);
 const accessories=Array.isArray(sourceQuote.accessories)?sourceQuote.accessories.slice(0,100).map((item,index)=>({description:cleanText(item?.description||`Additional item ${index+1}`,120),quantity:finite(item?.quantity??0,0,100000,`additional item ${index+1} quantity`),unitPrice:finite(item?.unitPrice??0,0,1000000,`additional item ${index+1} price`)})).filter(item=>item.description&&item.quantity>0):[];
 const quote={projectName:cleanText(sourceQuote.projectName,120),number:cleanText(sourceQuote.number,50),date:cleanText(sourceQuote.date,20),validUntil:cleanText(sourceQuote.validUntil,20),taxRate:finite(sourceQuote.taxRate??0,0,100,'tax rate'),materialPricePerSqFt:finite(sourceQuote.materialPricePerSqFt??0,0,10000,'panel material price'),trimPrices,accessories,notes:cleanText(sourceQuote.notes,5000)};
 if(sourceQuote.pricing!==undefined)quote.pricing=readPricing(sourceQuote.pricing);
 const sourceUi=raw.ui||{},views=['map','plan','three'],mapView=sourceUi.map||raw.view||null;
 const mapState=mapView?.center&&Number.isFinite(Number(mapView.center.lat))&&Number.isFinite(Number(mapView.center.lng))?{center:{lat:finite(mapView.center.lat,-85,85,'map latitude'),lng:finite(mapView.center.lng,-180,180,'map longitude')},zoom:finite(mapView.zoom??18,3,23,'map zoom')}:null;
 const selectedFaceId=faces.some(face=>face.id===sourceUi.selectedFaceId)?sourceUi.selectedFaceId:null,selectedOutlineId=outlines.some(outline=>outline.id===sourceUi.selectedOutlineId)?sourceUi.selectedOutlineId:null;
 const camera=sourceUi.camera&&['target','radius','theta','phi'].every(key=>key==='target'||Number.isFinite(Number(sourceUi.camera[key])))?{target:{x:finite(sourceUi.camera.target?.x,-100000,100000,'camera target x'),y:finite(sourceUi.camera.target?.y,-100000,100000,'camera target y'),z:finite(sourceUi.camera.target?.z,-100000,100000,'camera target z')},radius:finite(sourceUi.camera.radius,.35,10000,'camera radius'),theta:finite(sourceUi.camera.theta,-1000,1000,'camera angle'),phi:finite(sourceUi.camera.phi,.01,Math.PI/2,'camera elevation')}:null;
 const ui={step:Math.round(finite(sourceUi.step??1,1,5,'workflow step')),view:views.includes(sourceUi.view)?sourceUi.view:'map',showPanels:Boolean(sourceUi.showPanels),selectedFaceId,selectedOutlineId,selectedEdge:cleanText(sourceUi.selectedEdge,200)||null,map:mapState,camera};
 let building=null;
 if(raw.building?.parts){
  if(!Array.isArray(raw.building.parts)||raw.building.parts.length>50)throw Error('Too many building sections');
  const faceIds=new Set(faces.map(face=>face.id));
  building={kind:'multi-gable',parts:raw.building.parts.map((part,index)=>{
   const section={id:cleanText(part.id,100)||`section-${index}`,name:cleanText(part.name,80)||'Building section',wallHeight:finite(part.wallHeight,0,200,'wall height'),footprint:validatePoints(part.footprint,'Section footprint')};
   if(raw.version>=12&&part.stepped!==undefined){
    if(typeof part.stepped!=='boolean')throw Error('Invalid wall profile setting');
    if(part.stepped)section.stepped=true;
   }
   if(raw.version>=15&&part.fitSteppedWalls!==undefined){
    if(typeof part.fitSteppedWalls!=='boolean'||(part.fitSteppedWalls&&!section.stepped))throw Error('Invalid stepped wall fit');
    if(part.fitSteppedWalls)section.fitSteppedWalls=true;
   }
   if(raw.version>=16&&part.wallNames!==undefined){
    if(!Array.isArray(part.wallNames)||part.wallNames.length!==section.footprint.length)throw Error('Invalid wall labels');
    section.wallNames=part.wallNames.map(name=>cleanText(name,80));
   }
   if(raw.version>=15&&part.porchWalls!==undefined){
    const indices=part.porchWalls;
    if(!Array.isArray(indices)||indices.length>section.footprint.length||
       indices.some(n=>!Number.isInteger(n)||n<0||n>=section.footprint.length))throw Error('Invalid porch wall reference');
    section.porchWalls=[...new Set(indices)];
   }
   if(raw.version>=7 && part.roofFaceIds!==undefined){
    const ids=part.roofFaceIds;
    if(!Array.isArray(ids)||ids.length>64||new Set(ids).size!==ids.length||ids.some(id=>typeof id!=='string'||!id.length||id.length>100))throw Error('Invalid roof links for building section');
    // A user may have deleted a roof plane since import. Keep the section
    // linked (including []) so missing wall coverage can be reported.
    section.roofFaceIds=ids.filter(id=>faceIds.has(id));
   }
   if (raw.version >= 7 && part.planSource) {
    const ref = part.planSource;
    if (!Array.isArray(ref.notes) || ref.notes.length > 60 || !Array.isArray(ref.openings) || ref.openings.length > 200) throw Error('Invalid drawing references');
    section.planSource = {
     file:cleanText(ref.file,160), notes:ref.notes.map(note=>cleanText(note,500)),
     openings:ref.openings.map(row=>({id:cleanText(row.id,100),detail:cleanText(row.detail,240)}))
    };
    const south=ref.southProjection;
    if(south&&section.roofFaceIds?.includes(south.faceId)){
     section.planSource.southProjection={faceId:south.faceId,depth:finite(south.depth,.01,1500,'south projection depth'),
      confirmed:south.confirmed===true};
    }
   }
   return section;
  })};
 }
 else if(raw.building?.footprint)building={kind:'gable',wallHeight:finite(raw.building.wallHeight,0,200,'wall height'),footprint:validatePoints(raw.building.footprint,'House footprint')};
 if(camera && Number.isFinite(sourceUi.camera.zoom) && Number.isFinite(sourceUi.camera.tilt)){
  camera.zoom=finite(sourceUi.camera.zoom,.45,80,'compatibility zoom');
  camera.tilt=finite(sourceUi.camera.tilt,.08,.7,'compatibility tilt');
 }
 const sourceWall=raw.wallPanels||wallPanelDefaults,wallPanels={show:Boolean(sourceWall.show),width:finite(sourceWall.width??36,1,120,'wall panel coverage'),maxLength:finite(sourceWall.maxLength??20,1,200,'wall panel maximum length'),allowance:finite(sourceWall.allowance??0,0,48,'wall panel allowance'),color:/^#[a-f\d]{6}$/i.test(sourceWall.color||'')?sourceWall.color:wallPanelDefaults.color};
 const point=p=>({lat:finite(p?.lat,-85,85,'wall latitude'),lng:finite(p?.lng,-180,180,'wall longitude')});
 if(raw.walls!==undefined&&(!Array.isArray(raw.walls)||raw.walls.length>100))throw Error('Invalid standalone walls');
 const wallIds=new Set(),walls=(raw.walls||[]).map((wall,i)=>{
  const row={id:id(wall.id,'wall',i,wallIds),name:cleanText(wall.name,80)||'Wall',height:finite(wall.height,1,200,'wall height'),a:point(wall.a),b:point(wall.b)};
  if(raw.version>=15&&wall.chimney!==undefined){
   const {group,axis,rise,flat}=wall.chimney||{};
   if(!Number.isInteger(group)||group<1||group>24||!['x','y'].includes(axis)||
    !Number.isFinite(rise)||rise<=0||rise>15||!Number.isFinite(flat)||flat<0||flat>1)throw Error('Invalid chimney cap dimensions');
   row.chimney={group,axis,rise,flat};
  }
  // Dormer elevations use the same finished-floor datum as opening sills.
  if(raw.version>=14){
   for(const key of ['baseHeight','endBaseHeight','endHeight','peakHeight']){
    if(wall[key]===undefined)continue;
    if(!Number.isFinite(wall[key]))throw Error('Invalid wall elevation');
    row[key]=finite(wall[key],0,200,'wall elevation');
   }
   const {height:h,endHeight:end=h,baseHeight:base=0,endBaseHeight:other=base,peakHeight:peak}=row;
   if(base>h||other>end||peak<Math.max(h,end))throw Error('Check wall base, top and peak elevations.');
   if(base===h&&other===end&&!(peak>(h+end)/2)){
    throw Error('A raised wall must have some height above its base.');
   }
  }
  return row;
 });
 if(raw.wallOpenings!==undefined&&(!Array.isArray(raw.wallOpenings)||raw.wallOpenings.length>200))throw Error('Invalid wall openings');
 const wallOpenings=[],allWalls=getWalls({building,walls,origin,faces});
 const wallFinishes=readWallFinishes(raw,allWalls);
 if(sourceWall.overrides!==undefined){
  const list=sourceWall.overrides;
  if(!Array.isArray(list)||list.length>allWalls.length)throw Error('Invalid per-wall profiles');
  const seen=new Set();
  wallPanels.overrides=list.map(v=>{
   if(!v||seen.has(v.wallId)||allWalls.filter(w=>w.id===v.wallId).length!==1)
    throw Error('Panel profile references a missing or duplicate wall.');
   seen.add(v.wallId);
   if(v.reference===true)return {wallId:v.wallId,reference:true};
   const p=getPanelProfile(v.profileId,'wall');
   if(!p||!p.widths.includes(v.width))throw Error('Invalid wall profile or coverage');
   const entry={wallId:v.wallId,profileId:p.id,width:v.width};
   if(v.panStyle!=null){
    if(selectedPan(p,v.width,v.panStyle)?.id!==v.panStyle)throw Error('Unsupported pan for '+p.name);
    entry.panStyle=v.panStyle;
   }
   if(v.color!=null){
    if(!/^#[0-9a-f]{6}$/i.test(v.color))throw Error('Invalid wall finish color');
    entry.color=v.color;
    entry.colorName=cleanText(v.colorName,60)||'Custom color';
   }
   if(v.gauge)entry.gauge=cleanText(v.gauge,30);
   return entry;
  });
 }
 // A roof step can split one side of a chase into short flashing runs.
 for(const wall of allWalls.filter(w=>walls.some(x=>x.id===w.id)))if(wall.widthFeet<(wall.chimney ? .24 : .99)||wall.widthFeet>(wall.chimney?16:500.01))throw Error('Invalid standalone wall length');
 for(const o of raw.wallOpenings||[]){
  const wall=allWalls.find(w=>w.id===o.wallId);
  if(!wall) throw Error('Opening references a missing wall');
  const opening={
   id:cleanText(o.id,100)||'opening-'+wallOpenings.length,wallId:wall.id,
   kind:o.kind==='Infill'?'Infill':o.kind==='Window'?'Window':o.kind==='Garage door'?'Garage door':'Door',
   offset:finite(o.offset,0,10000,'opening offset'),width:finite(o.width,.01,500,'opening width'),
   height:finite(o.height,.01,200,'opening height'),sill:finite(o.sill,0,200,'opening sill')
  };
  if(raw.version>=11 && o.endHeight!==undefined){
   if(!Number.isFinite(o.endHeight)) throw Error('Invalid opening end height');
   opening.endHeight=finite(o.endHeight,.01,200,'opening end height');
  }
  validateOpening(wall,opening,wallOpenings);
  wallOpenings.push(opening);
 }
 if(sourceWall.offsetInches!==undefined)wallPanels.offsetInches=finite(sourceWall.offsetInches,-120,120,'wall panel shift');
 const trim=readTrimSettings(raw.trim||{});
 const wallProfile=getPanelProfile(sourceWall.profileId,'wall');
 if(wallProfile?.widths?.includes(wallPanels.width)){
  wallPanels.profileId=wallProfile.id;
  const savedPan=raw.version<9?(wallProfile.pans?.includes('flat')?'flat':undefined):sourceWall.panStyle;
  const pan=selectedPan(wallProfile,wallPanels.width,savedPan);
  if(raw.version>=9&&savedPan!=null&&pan?.id!==savedPan)throw Error('Unsupported pan style for '+wallProfile.name);
  if(pan)wallPanels.panStyle=pan.id;
 }
 if(!wallPanels.profileId&&sourceWall.panelType)wallPanels.panelType=cleanText(sourceWall.panelType,80);
 if(sourceWall.gauge)wallPanels.gauge=cleanText(sourceWall.gauge,30);
 if(sourceWall.colorName)wallPanels.colorName=cleanText(sourceWall.colorName,60);
 return {trim,walls,wallOpenings,wallFinishes,wallPanels,version:PROJECT_VERSION,address:cleanText(raw.address,300),origin,outlines,faces,building,settings:cleanSettings,materials,customer,quote,panelOverrides:Array.isArray(raw.panelOverrides)?structuredClone(raw.panelOverrides.slice(0,500)):[],ui};
}
