import assert from 'node:assert/strict';
import {createAerialTiles} from './dist/aerial-tiles.mjs';

// Exercise the adapter without requesting real imagery or storing tile bytes.
const service='https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer';
const requests=[],images=[];
const options={maxNativeZoom:21,maxZoom:23,attribution:'Esri',crossOrigin:true};
const L={
 tileLayer(url,opts){
  const events={};
  return {
   options:opts,url,
   on(types,fn){for(const t of types.split(' '))events[t]=fn;},
   fire(type,tile){events[type]({tile});},
   createTile(coords){return {standard:true,coords};}
  };
 }
};
const tick=()=>new Promise(resolve=>setImmediate(resolve));
let requestGrid,missing;
const originalFetch=globalThis.fetch,originalDocument=globalThis.document;
globalThis.fetch=async(url,settings)=>{
 requests.push(url);
 assert.equal(settings.credentials,'omit');
 assert.equal(settings.referrerPolicy,'no-referrer');
 const [level,top,left]=url.split('/tilemap/')[1].split('/').map(Number);
 const json=await requestGrid(level,top,left,settings.signal);
 return {ok:true,json:async()=>json};
};
globalThis.document={
 createElement(){
  return {
   style:{},appendChild(image){this.child=image;},removeAttribute(){},
   set src(url){
    images.push(url);
    queueMicrotask(()=>missing(url)?this.onerror?.():this.onload?.());
   }
  };
 }
};
function start(grid,fail=()=>false){
 requestGrid=grid;missing=fail;
 requests.length=images.length=0;
 return createAerialTiles(L,options);
}
function tile(layer,x,y,z=21){
 return new Promise((resolve,reject)=>layer.createTile({x,y,z},(e,el)=>e?reject(e):resolve(el.child)));
}
function all(level,top,left){return {location:{top,left,width:8,height:8},data:Array(64).fill(1)};}
const imageUrl=(z,y,x)=>service+'/tile/'+z+'/'+y+'/'+x+'?blankTile=false';
try{
 const layer=start((z,y,x)=>{
  const grid=all(z,y,x);
  if(z===21)grid.data[3*8+5]=0;
  return grid;
 });
 assert.equal(layer.options,options);
 assert.equal(layer.url,service+'/tile/{z}/{y}/{x}');
 assert.ok(layer.createTile({x:0,y:0,z:18}).standard);
 assert.deepEqual([requests,images],[[],[]]);

 // Same availability block, one tile is missing, one is present.
 const [parent,native]=await Promise.all([tile(layer,21,35),tile(layer,22,35)]);
 assert.deepEqual(requests,[service+'/tilemap/21/32/16/8/8?f=json',service+'/tilemap/20/16/8/8/8?f=json']);
 assert.deepEqual(images.sort(),[imageUrl(20,17,10),imageUrl(21,35,22)]);
 assert.equal(native.style.width,'100%');
 assert.equal(native.crossOrigin,'');
 assert.equal(parent.style.width,'200%');
 assert.equal(parent.style.left,'-100%');
 assert.equal(parent.style.top,'-100%');

 // Stale positive availability after a 404. Check both ancestor offsets.
 const failed=start(all,url=>!url.includes('/tile/19/'));
 const cropped=await tile(failed,22,35);
 assert.deepEqual(images,[imageUrl(21,35,22),imageUrl(20,17,11),imageUrl(19,8,5)]);
 assert.equal(cropped.style.width,'400%');
 assert.equal(cropped.style.left,'-200%');
 assert.equal(cropped.style.top,'-300%');
 await tile(failed,22,35);
 assert.equal(images.length,4); // no repeat requests for missing children

 // Malformed or unavailable grids should drop immediately to the previous default.
 for(const grid of [()=>({error:{code:403}}),()=>{throw Error('offline');},
  ()=>({location:{left:16,top:32,width:2,height:2},data:[1,1,1,1]})]){
  const fallback=start(grid);
  await tile(fallback,22,35);
  assert.equal(requests.length,1);
  assert.deepEqual(images,[imageUrl(19,8,5)]);
 }
 const noCoverage=start(all,()=>true);
 await assert.rejects(tile(noCoverage,22,35,19),/No aerial imagery/);
 assert.equal(requests.length,0);
 assert.deepEqual(images,[imageUrl(19,35,22),imageUrl(18,17,11),imageUrl(17,8,5)]);

 // Ignore delayed metadata on pan, zoom and layer removal.
 for(const event of ['tileunload','tileabort']){
  let resolveGrid,signal;
  const active=start((z,y,x,s)=>new Promise(resolve=>{signal=s;resolveGrid=()=>resolve(all(z,y,x));}));
  let finished=false;
  const el=active.createTile({x:22,y:35,z:21},()=>{finished=true;});
  await tick();
  active.fire(event,el);active.fire('remove');
  assert.ok(signal.aborted);
  resolveGrid();await tick();
  assert.equal(finished,false);
  assert.deepEqual(images,[]);
 }
 console.log('Aerial detail, grid batching, parent alignment, unavailable imagery and cancellation passed.');
}finally{
 globalThis.fetch=originalFetch;
 if(originalDocument)globalThis.document=originalDocument;else delete globalThis.document;
}
