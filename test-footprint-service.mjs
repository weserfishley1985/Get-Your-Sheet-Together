import assert from 'node:assert/strict';
import {gzipSync} from 'node:zlib';
import {sourcesFor,footprintURL,readFootprints,findFootprint,googleSatelliteURL} from './dist/footprint-service.mjs';
import {pickFootprint} from './dist/footprint-geometry.mjs';

// Synthetic click at the center of tile 14/2600/5880. None of the extra
// fields may appear in any provider request or the external Google Maps link.
const oregon={lat:45.20526345616239,lng:-122.860107421875,address:'AddressPrivate',apiKey:'KeyPrivate',project:'#ProjectPrivate'};
const usa={lat:35,lng:-95},abroad={lat:50,lng:10};
const ids=point=>sourcesFor(point).map(s=>s.id);
assert.deepEqual(ids(oregon),['tiles','overture','or','usa','ms','osm','mirror']);
for(const point of [usa,{lat:61,lng:-150},{lat:20,lng:-156}]){
 assert.deepEqual(ids(point),['tiles','overture','usa','ms','osm','mirror']);
}
assert.deepEqual(ids(abroad),['tiles','overture','osm','mirror']);
const sources=Object.fromEntries(sourcesFor(oregon).map(s=>[s.id,s]));
const external=new URL(googleSatelliteURL(oregon,19.8));
assert.equal(external.origin+external.pathname,'https://www.google.com/maps/@');
assert.equal(external.hash,'');
assert.deepEqual(Object.fromEntries(external.searchParams),{
 api:'1',map_action:'map',center:'45.205263,-122.860107',zoom:'20',basemap:'satellite'
});
for(const [zoom,expected] of [[-1,'3'],[50,'21']]){
 assert.equal(new URL(googleSatelliteURL(oregon,zoom)).searchParams.get('zoom'),expected);
}
for(const source of sourcesFor(oregon).slice(2)){
 const url=new URL(footprintURL(source,oregon));
 assert.equal(url.protocol,'https:');
 assert.equal(url.hash,'');
 assert.doesNotMatch(decodeURIComponent(url.href),/(Key|Project)Private|api[_-]?key|token|address/i);
 const params=url.searchParams;
 if(['osm','mirror'].includes(source.id)){
  assert.deepEqual([...params.keys()],['data']);
  assert.match(params.get('data'),/way\["building"\].*relation\["building"\].*out geom/);
  assert.ok(params.get('data').includes('around:90,45.205263,-122.860107'));
 }else{
  assert.equal(params.get('f'),'geojson');
  assert.equal(params.get('outSR'),'4326');
  assert.equal(params.get('geometryType'),'esriGeometryEnvelope');
  assert.equal(params.get('spatialRel'),'esriSpatialRelIntersects');
  const [w,s,e,n]=params.get('geometry').split(',').map(Number);
  assert.ok(w<oregon.lng&&oregon.lng<e&&s<oregon.lat&&oregon.lat<n);
  assert.ok(e-w<.0002&&n-s<.0002);
 }
}

// Replace fetch even for the orchestration tests, so a regression cannot
// accidentally send a real lookup. Feed the transport one response at a time.
const original=globalThis.fetch,requests=[],responses=[];
const signal=new AbortController().signal;
globalThis.fetch=async(url,options)=>{
 requests.push({url,options});
 if(!responses.length)throw Error('Unexpected provider request');
 return responses.shift();
};
async function read(id,...mock){
 responses.push(...mock);
 return readFootprints(sources[id],oregon,signal);
}
try{
 const data={features:[]},osm={elements:[]};
 assert.deepEqual(await read('or',Response.json(data)),data);
 assert.deepEqual(await read('osm',Response.json(osm)),osm);
 for(const [id,response] of [
  ['usa',new Response('unavailable',{status:503})],['ms',new Response('not JSON')],
  ['usa',Response.json({features:[],error:{message:'bad geometry'}})],
  ['osm',Response.json({elements:[],remark:'timed out'})],
  ['or',Response.json(osm)],['mirror',Response.json(data)],
  ['or',Response.json(data,{headers:{'content-length':'4000001'}})],
  ['usa',new Response(JSON.stringify(data)+' '.repeat(4000001))]
 ])await assert.rejects(read(id,response));
 // Reject an unexpected catalog template before following it.
 const template='https://tiles.openfreemap.org/planet/20260101_001/{z}/{x}/{y}.pbf';
 await assert.rejects(read('overture',new Response('<Prefix>tiles/../invalid/</Prefix>')));
 await assert.rejects(read('overture',new Response('<Prefix>tiles/2025-12-02.0/</Prefix><Prefix>tiles/2025-12-02.12/</Prefix><Prefix>tiles/2025-12-02.2/</Prefix>'),new Response('full file', {status:200})));
 assert.ok(requests.at(-1).url.endsWith('/tiles/2025-12-02.12/buildings.pmtiles'));
 const start=requests.length;
 await assert.rejects(read('tiles',Response.json({tiles:[template.replace('tiles.openfreemap.org','untrusted.invalid')]})));
 assert.equal(requests.length,start+1);
 // MVT 2.x building square spanning (2016,2016) to (2080,2080).
 const field=(tag,values)=>[tag,values.length,...values];
 const geometry=[9,192,31,192,31,26,128,1,0,0,128,1,127,0,15];
 const feature=[24,3,...field(34,geometry)];
 const layer=[120,2,...field(10,new TextEncoder().encode('building')),...field(18,feature)];
 const tile=Uint8Array.from(field(26,layer));
 const buildings=await read('tiles',Response.json({tiles:[template]}),new Response(tile));
 assert.equal(pickFootprint(buildings,oregon).inside,true);
 assert.equal(requests.at(-2).url,'https://tiles.openfreemap.org/planet');
 assert.equal(requests.at(-1).url,'https://tiles.openfreemap.org/planet/20260101_001/14/2600/5880.pbf');
 // The index is cached, so only a tile response is necessary here.
 assert.deepEqual(await read('tiles',new Response(gzipSync(tile))),buildings);
 for(const bad of [new Response(tile,{headers:{'content-length':'4000001'}}),new Response(''),
  new Response(gzipSync(new Uint8Array(8000001))),new Response(new Uint8Array(8000001))]
 )await assert.rejects(read('tiles',bad));
 assert.equal(responses.length,0);
 for(const {url,options} of requests){
  assert.doesNotMatch(decodeURIComponent(url)+JSON.stringify(options),/Private/);
  assert.equal(options.credentials,'omit');
  assert.equal(options.referrerPolicy,'no-referrer');
  assert.equal(options.signal,signal);
  assert.equal(options.body,undefined);
 }

 // Inject the selector and request so the race tests don't depend on geometry.
 const hit={inside:true,distance:0},near=distance=>({inside:false,distance});
 const pick=result=>result;
 const offline=()=>{throw Error('offline');};
 const lookup=(point,request,options={})=>findFootprint(point,pick,{request,limit:1000,...options});
 const sent=[];
 const route=answers=>({id})=>{
  sent.push(id);
  return typeof answers[id]==='function'?answers[id]():answers[id]??null;
 };
 assert.equal((await lookup(oregon,route({tiles:hit}))).source.id,'tiles');
 assert.deepEqual(sent.splice(0),['tiles']);
 assert.equal((await lookup(oregon,route({overture:hit}))).source.id,'overture');
 assert.deepEqual(sent.splice(0),['tiles','overture']);
 assert.equal((await lookup(oregon,route({}))).reason,'empty');
 assert.deepEqual(sent.splice(0).sort(),['ms','or','osm','overture','tiles','usa']);
 assert.equal((await lookup(abroad,route({osm:near(1)}))).source.id,'osm');
 assert.deepEqual(sent.splice(0),['tiles','overture','osm']); // a valid near miss also suppresses the mirror
 assert.equal((await lookup(abroad,route({osm:offline,mirror:hit}))).source.id,'mirror');
 assert.deepEqual(sent.splice(0),['tiles','overture','osm','mirror']);
 assert.equal((await lookup(usa,route({tiles:near(1),ms:hit}))).source.id,'ms');
 assert.equal((await lookup(usa,route({tiles:near(2),usa:near(1)}))).hit.distance,1);
 assert.equal((await lookup(abroad,route({tiles:offline}))).reason,'partial');
 assert.equal((await lookup(oregon,offline)).reason,'unavailable');

 // Observe the overlap of OSM and regional work in either start order. A
 // successful result must abort every outstanding lookup.
 const pending=new Map(),aborted=[];
 const race=await lookup(oregon,({id},point,signal)=>{
  if(id==='tiles'||id==='overture')return null;
  return new Promise((resolve,reject)=>{
   pending.set(id,resolve);
   signal.addEventListener('abort',()=>{
    aborted.push(id);
    reject(signal.reason);
   },{once:true});
   if(pending.has('osm')&&pending.has('or'))pending.get('osm')(hit);
  });
 });
 assert.equal(race.source.id,'osm');
 assert.ok(aborted.includes('or'));
 assert.ok(!pending.has('mirror'));
 // Simulate a stalled fetch that rejects only on abort.
 const timedOut=[];
 const stall=({id},point,signal)=>new Promise((resolve,reject)=>{
  signal.addEventListener('abort',()=>{timedOut.push(id);reject(signal.reason);},{once:true});
 });
 const recovered=await lookup(abroad,(s,p,sig)=>s.id==='tiles'?stall(s,p,sig):s.id==='overture'?null:hit,{perSource:15});
 assert.equal(recovered.source.id,'osm');
 assert.deepEqual(timedOut.splice(0),['tiles']);
 assert.equal((await lookup(abroad,stall,{limit:25,perSource:500})).reason,'unavailable');
 assert.ok(timedOut.includes('tiles'));

 // A stale request may resolve after a second click. It must never reach pick.
 const stale=new AbortController();
 let release,oldSignal,picks=0;
 const old=findFootprint(oregon,()=>{picks++;return hit;},{
  signal:stale.signal,request:(source,point,signal)=>{oldSignal=signal;return new Promise(r=>{release=r;});}
 });
 stale.abort();
 assert.equal(oldSignal.aborted,true);
 release(hit);
 await assert.rejects(old,{name:'AbortError'});
 assert.equal(picks,0);
 let started=0;
 const unexpected=()=>{started++;};
 await assert.rejects(lookup(usa,unexpected,{signal:stale.signal}),{name:'AbortError'});
 for(const bad of [null,{lat:NaN,lng:0},{lat:86,lng:0},{lat:0,lng:-181}]){
  await assert.rejects(lookup(bad,unexpected));
  assert.throws(()=>footprintURL(sources.osm,bad));
 }
 assert.equal(started,0);
}finally{
 globalThis.fetch=original;
}
console.log('Offline footprint providers, privacy, tile transport, race, timeout, cancellation and fallback checks passed.');
