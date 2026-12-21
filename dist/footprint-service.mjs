import {loadRoofEvidence} from './roof-evidence.mjs';
import {pickFootprint,hasSameFootprint} from './footprint-geometry.mjs';
import {alignRoofOutline,betterFootprint} from './roof-alignment.mjs';
import {inferAerialRoof} from './aerial-roof.mjs';
import {detectRoofSections} from './roof-sections.mjs';
import {readBuildingTile} from './footprint-pmtiles.mjs';
import {buildingsFromTile} from './footprint-vector.mjs';
// Query building records only on an explicit map click. Keep the project, address,
// share fragment and measurements out of every request.
const sources={
 overture:{id:'overture',label:'Overture Maps',credit:'© OpenStreetMap contributors, Overture Maps Foundation',info:'https://docs.overturemaps.org/attribution/#buildings'},
 tiles:{id:'tiles',label:'OpenFreeMap',credit:'OpenFreeMap · OpenMapTiles · © OpenStreetMap contributors',info:'https://openfreemap.org/'},
 or:{id:'or',label:'Oregon DOGAMI / GEO',credit:'Oregon DOGAMI, SBFO 1.1',info:'https://www.oregon.gov/dogami/pubs/pages/dds/p-sbfo-1.1.aspx',
  endpoint:'https://services8.arcgis.com/8PAo5HGmvRMlF2eU/arcgis/rest/services/Building_Footprints/FeatureServer/0/query'},
 usa:{id:'usa',label:'USA Structures',credit:'ORNL / FEMA, USA Structures',info:'https://catalog.data.gov/dataset/usa-structures',
  endpoint:'https://services2.arcgis.com/FiaPA4ga0iQKduv3/arcgis/rest/services/USA_Structures_View/FeatureServer/0/query'},
 ms:{id:'ms',label:'Microsoft US Buildings',credit:'Microsoft Building Footprints (ODbL)',info:'https://github.com/microsoft/USBuildingFootprints',
  endpoint:'https://services.arcgis.com/P3ePLMYs2RVChkJx/arcgis/rest/services/MSBFP2/FeatureServer/0/query'},
 osm:{id:'osm',label:'OpenStreetMap',credit:'© OpenStreetMap contributors',info:'https://www.openstreetmap.org/copyright',
  endpoint:'https://overpass-api.de/api/interpreter'}
};
sources.mirror={...sources.osm,id:'mirror',label:'OpenStreetMap via Private.coffee',endpoint:'https://overpass.private.coffee/api/interpreter'};

export function sourcesFor({lat,lng}){
 const oregon=lat>=41.94&&lat<46.32&&lng>=-124.8&&lng<-116.4;
 const usa=oregon||(lat>=24&&lat<=49.5&&lng>=-125&&lng<=-66.8)||(lat>=51&&lat<72&&lng<-129)||(lat>=18.8&&lat<=22.4&&lng>=-161&&lng<=-154);
 return [sources.tiles,sources.overture,...(oregon?[sources.or]:[]),...(usa?[sources.usa,sources.ms]:[]),sources.osm,sources.mirror];
}

export function footprintURL(source,{lat,lng}){
 if(!Number.isFinite(lat)||!Number.isFinite(lng)||Math.abs(lat)>85||Math.abs(lng)>180)throw Error('Outside the map.');
 const url=new URL(source.endpoint);
 if(source.id==='osm'||source.id==='mirror'){
  const at='(around:90,'+lat.toFixed(6)+','+lng.toFixed(6)+')';
  url.search=new URLSearchParams({data:'[out:json][timeout:6];(way["building"]["building"!="no"]'+at+';relation["building"]["building"!="no"]'+at+';);out geom;'});
 }else{
  // Intersect a small box with polygons, including roofs wider than the box.
  const dy=5/111320,dx=dy/Math.cos(lat*Math.PI/180);
  const geometry=[lng-dx,lat-dy,lng+dx,lat+dy].map(x=>x.toFixed(6)).join(',');
  url.search=new URLSearchParams({f:'geojson',geometry,geometryType:'esriGeometryEnvelope',inSR:'4326',outSR:'4326',
   spatialRel:'esriSpatialRelIntersects',outFields:'OBJECTID',returnGeometry:'true',returnZ:'false',resultRecordCount:'40'});
 }
 return url.href;
}

// Cap each response as it arrives, including chunked or compressed data.
async function readBounded(stream,limit){
 const reader=stream.getReader(),chunks=[];
 let size=0;
 while(true){
  const {done,value}=await reader.read();
  if(done)break;
  if((size+=value.length)>limit){await reader.cancel();throw Error('Building data too large.');}
  chunks.push(value);
 }
 return new Uint8Array(await new Blob(chunks).arrayBuffer());
}
async function loadData(url,signal,limit=4000000){
 const response=await fetch(url,{signal,credentials:'omit',referrerPolicy:'no-referrer',redirect:'error'});
 if(!response.ok||!response.body||Number(response.headers.get('content-length'))>limit)throw Error('Building map unavailable.');
 return readBounded(response.body,limit);
}
async function loadJSON(url,signal,limit){
 return JSON.parse(new TextDecoder().decode(await loadData(url,signal,limit)));
}

// The public archive rotates with Overture releases. Read only the building
// layer from the latest dated directory on the fixed distribution host.
// https://docs.overturemaps.org/examples/overture-tiles/
const archiveHost='https://overturemaps-extras-us-west-2.s3.us-west-2.amazonaws.com/';
let archiveIndex;
async function overtureURL(signal){
 if(archiveIndex&&archiveIndex.until>Date.now())return archiveIndex.url;
 const bytes=await loadData(archiveHost+'?list-type=2&prefix=tiles%2F&delimiter=%2F',signal,100000);
 const xml=new TextDecoder().decode(bytes);
 const releases=Array.from(xml.matchAll(/<Prefix>tiles\/(20\d\d-\d\d-\d\d\.\d{1,3})\/<\/Prefix>/g),m=>m[1]);
 if(!releases.length)throw Error('No available archive.');
 releases.sort((a,b)=>a.slice(0,10).localeCompare(b.slice(0,10))||Number(a.slice(11))-Number(b.slice(11)));
 const url=archiveHost+'tiles/'+releases.at(-1)+'/buildings.pmtiles';
 archiveIndex={url,until:Date.now()+3600000};
 return url;
}
async function overtureFootprints(click,signal){
 const tile=await readBuildingTile(await overtureURL(signal),click,signal);
 if(!tile)return {type:'FeatureCollection',features:[]};
 return nearbyBuildings(tile.bytes,tile,click);
}

let tileSet;
async function tilePath(signal){
 if(tileSet&&tileSet.until>Date.now())return tileSet.template;
 const data=await loadJSON('https://tiles.openfreemap.org/planet',signal,250000),template=data.tiles?.[0];
 if(typeof template!=='string'||!/^https:\/\/tiles\.openfreemap\.org\/planet\/[a-zA-Z0-9_-]+\/\{z\}\/\{x\}\/\{y\}\.pbf$/.test(template))throw Error('Unknown map format.');
 tileSet={template,until:Date.now()+3600000};
 return template;
}

async function vectorFootprints(click,signal){
 const z=14,n=2**z,x=Math.floor((click.lng+180)/360*n);
 const y=Math.floor((1-Math.asinh(Math.tan(click.lat*Math.PI/180))/Math.PI)/2*n);
 const template=await tilePath(signal);
 const url=template.replace('{z}',z).replace('{x}',x).replace('{y}',y);
 let bytes=await loadData(url,signal);
 if(bytes[0]===31&&bytes[1]===139){
  bytes=await readBounded(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip')),8000000);
 }
 if(!bytes.length||bytes.length>8000000)throw Error('Unexpected map tile.');
 return nearbyBuildings(bytes,{x,y,z},click);
}
function nearbyBuildings(bytes,coords,click){
 const collection=buildingsFromTile(bytes,coords);
 // A city tile can cover thousands of buildings. Only pass nearby rings to the selector.
 const near=(ring)=>{
  const dx=.00006/Math.cos(click.lat*Math.PI/180);
  return ring.some(p=>p[0]<=click.lng+dx)&&ring.some(p=>p[0]>=click.lng-dx)&&
    ring.some(p=>p[1]<=click.lat+.00006)&&ring.some(p=>p[1]>=click.lat-.00006);
 };
 return {type:'FeatureCollection',features:collection.features.filter(f=>near(f.geometry.coordinates[0]))};
}


export async function readFootprints(source,click,signal){
 if(source.id==='tiles')return vectorFootprints(click,signal);
 if(source.id==='overture')return overtureFootprints(click,signal);
 const data=await loadJSON(footprintURL(source,click),signal);
 if(data.error||data.remark||!Array.isArray(source.id==='osm'||source.id==='mirror'?data.elements:data.features))throw Error('Incomplete building records.');
 return data;
}

// Equally near buildings on opposite sides of a gap need another click.
function oppositeSides(click,a,b){
 const center=points=>points.reduce((p,q)=>({
  x:p.x+(q.lng-click.lng)*Math.cos(click.lat*Math.PI/180),y:p.y+q.lat-click.lat
 }),{x:0,y:0});
 const u=center(a),v=center(b);
 return u.x*v.x+u.y*v.y<0;
}
export async function findFootprint(click,pick,{signal,progress=()=>{},request=readFootprints,limit=15000,perSource=9500}={}){
 if(!Number.isFinite(click?.lat)||!Number.isFinite(click.lng)||Math.abs(click.lat)>85||Math.abs(click.lng)>180)throw Error('Outside the supported map.');
 const end=Date.now()+limit,requests=new Set(),near=[];
 let answers=0,failures=0,found=null,osmResponded=false;
 const cancel=()=>{for(const c of requests)c.abort();};
 signal?.throwIfAborted();
 signal?.addEventListener('abort',cancel,{once:true});
 async function check(source,timeout){
  if(found||signal?.aborted)return;
  const remaining=end-Date.now();
  if(remaining<=0){failures++;return;}
  const controller=new AbortController();
  requests.add(controller);
  const timer=setTimeout(()=>controller.abort(),Math.min(remaining,timeout));
  try{
   const data=await request(source,click,controller.signal);
   controller.signal.throwIfAborted();
   const hit=pick(data,click);
   answers++;
   if(source.id==='osm')osmResponded=true;
   if(hit?.inside){found={hit,source};cancel();}
   else if(hit)near.push({hit,source});
  }catch{
   if(!found&&!signal?.aborted)failures++;
  }finally{
   clearTimeout(timer);
   requests.delete(controller);
  }
 }
 try{
  const [tiles,overture,...rest]=sourcesFor(click);
  progress('Checking the building map…');
  await check(tiles,Math.min(perSource,2600));
  if(!found){
   signal?.throwIfAborted();
   progress('Checking Overture Maps…');
   await check(overture,Math.min(perSource,3900));
  }
  if(!found){
   signal?.throwIfAborted();
   progress('Checking other building records…');
   const maps=rest.filter(s=>s.id!=='osm'&&s.id!=='mirror');
   const osm=async()=>{
    await check(sources.osm,Math.min(perSource,6200));
    if(!found&&!osmResponded)await check(sources.mirror,perSource);
   };
   // Run the available public datasets together. Slow regional services
   // cannot use up the time needed to try a national source.
   await Promise.all([osm(),...maps.map(source=>check(source,perSource))]);
  }
  signal?.throwIfAborted();
  near.sort((a,b)=>a.hit.distance-b.hit.distance);
  if(!found&&near[0]?.hit.points&&near.slice(1).some(({hit})=>hit.points&&hit.distance-near[0].hit.distance<.5&&
    !hasSameFootprint(near[0].hit.points,hit.points)&&oppositeSides(click,near[0].hit.points,hit.points))){
   return {hit:null,reason:'ambiguous'};
  }
  return found||near[0]||{hit:null,reason:!answers?'unavailable':failures?'partial':'empty'};
 }finally{
  signal?.removeEventListener('abort',cancel);
  cancel();
 }
}


// Compare one more public record while the independent surveys load.
// Do not wait for an unresponsive provider after the comparison deadline.
async function secondRecord(result,click,pick,{signal,request=readFootprints,perSource=9500}){
 if(!result.hit.inside||!['tiles','overture'].includes(result.source.id))return null;
 const region=sourcesFor(click).find(s=>s.id==='or'||s.id==='usa');
 if(!region)return null;
 const controller=new AbortController(),stop=()=>controller.abort();
 signal?.addEventListener('abort',stop,{once:true});
 const timer=setTimeout(stop,Math.min(perSource,2100));
 try{
  const canceled=new Promise(resolve=>controller.signal.addEventListener('abort',()=>resolve(null),{once:true}));
  const data=await Promise.race([request(region,click,controller.signal),canceled]);
  if(controller.signal.aborted||!data)return null;
  const hit=pick(data,click);
  if(hit?.inside&&hit.points?.length&&!hasSameFootprint(hit.points,result.hit.points))return {hit,source:region};
 }catch{/* The first record remains usable. */}
 finally{clearTimeout(timer);signal?.removeEventListener('abort',stop);}
 return null;
}

function verifyClick(points,click,hit){
 const ring=[...points,points[0]].map(p=>[p.lng,p.lat]);
 const check=pickFootprint({type:'Polygon',coordinates:[ring]},click);
 if(!check||hit.inside&&!check.inside||!hit.inside&&check.distance>hit.distance+.05)return null;
 return {inside:check.inside,distance:check.distance};
}

export async function findRoofOutline(click,pick,options={}){
 let result=await findFootprint(click,pick,options);
 const {signal,progress,evidence=loadRoofEvidence}=options;
 let originalPoints=result.hit?.points;
 if(!originalPoints||originalPoints.length>180)return result;
 signal?.throwIfAborted();
 progress?.('Checking the roof edges and attached sections…');
 try{
  const [grid,other]=await Promise.all([evidence(originalPoints,signal),secondRecord(result,click,pick,options)]);
  signal?.throwIfAborted();
  if(!grid)return result;
  if(other&&betterFootprint(originalPoints,other.hit.points,grid)&&inferAerialRoof(other.hit.points,grid)){
   result=other;originalPoints=other.hit.points;
  }
  // Keep the survey and original click classification in the preview only.
  result.hit={...result.hit,evidence:grid};
  const detail=detectRoofSections(originalPoints,grid);
  const initial=detail?.points||originalPoints;
  const alignment=alignRoofOutline(initial,grid);
  const choices=[];
  if(alignment)choices.push({points:alignment.points,detail,alignment});
  if(detail){
   choices.push({points:initial,detail,alignment:null});
   if(!alignment||!verifyClick(initial,click,result.hit)){
    const bare=alignRoofOutline(originalPoints,grid);
    if(bare)choices.push({points:bare.points,detail:null,alignment:bare});
   }
  }
  let buildable;
  for(const candidate of choices){
   const match=verifyClick(candidate.points,click,result.hit);
   if(!match)continue;
   if(!inferAerialRoof(candidate.points,grid)){
    buildable??=!!inferAerialRoof(originalPoints,grid);
    if(buildable||candidate!==choices.at(-1))continue;
   }
   const layers=[grid.heightGrid&&'DOGAMI lidar',grid.imagery==='osip'?'OSIP':grid.imagery==='naip'?'USGS NAIP':null].filter(Boolean);
   const originalPick={inside:result.hit.inside,distance:result.hit.distance};
   const hit={...result.hit,...candidate.detail,...match,points:candidate.points,alignment:candidate.alignment,
    originalPoints,originalPick,detailSource:layers.join(' + ')};
   return {...result,hit};
  }
 }catch{
  signal?.throwIfAborted();
 }
 return result;
}

export function googleSatelliteURL({lat,lng},zoom){
 const query=new URLSearchParams({api:'1',map_action:'map',center:lat.toFixed(6)+','+lng.toFixed(6),
  zoom:String(Math.max(3,Math.min(21,Math.round(zoom)))),basemap:'satellite'});
 return 'https://www.google.com/maps/@?'+query;
}

