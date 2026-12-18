// The public World Imagery service has uneven coverage above zoom 19.
// Ask for an availability grid before requesting higher resolution imagery.
// https://developers.arcgis.com/rest/services-reference/enterprise/tile-map/
const service='https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer';
const gridSize=8;

// A child occupies exactly one cell in the ancestor's 2^delta square.
// Only the image is scaled. Leaflet retains its original geographic bounds.
function ancestor(coords,z){
 const scale=2**(coords.z-z);
 const x=Math.floor(coords.x/scale),y=Math.floor(coords.y/scale);
 return {z,x,y,scale,left:coords.x-x*scale,top:coords.y-y*scale};
}

function remember(cache,key,value,limit){
 if(cache.size>=limit)cache.delete(cache.keys().next().value);
 cache.set(key,value);
}

export function createAerialTiles(L,options){
 const layer=L.tileLayer(service+'/tile/{z}/{y}/{x}',options);
 const standard=layer.createTile.bind(layer);
 const grids=new Map(),missing=new Map(),pending=new Set(),cancel=new WeakMap();

 async function loadGrid(path){
  const controller=new AbortController();
  pending.add(controller);
  const timer=setTimeout(()=>controller.abort(),1800);
  try{
   const response=await fetch(service+'/tilemap/'+path+'?f=json',{
    signal:controller.signal,credentials:'omit',referrerPolicy:'no-referrer'
   });
   if(response.ok)return await response.json();
  }catch{ /* Existing zoom 19 tiles remain usable when metadata is offline. */ }
  finally{clearTimeout(timer);pending.delete(controller);}
  return null;
 }

 async function available({z,x,y}){
  const col=x-x%gridSize,row=y-y%gridSize;
  const key=[z,row,col,gridSize,gridSize].join('/');
  let entry=grids.get(key);
  if(!entry||entry.until<=Date.now()){
   entry={data:loadGrid(key),until:Date.now()+60000};
   remember(grids,key,entry,64);
  }
  const grid=await entry.data;
  const loc=grid?.location;
  // The service may clip a grid to a bundle boundary.
  if(!loc||loc.left!==col||loc.top!==row||!Number.isInteger(loc.width)||!Number.isInteger(loc.height)||
     loc.width>gridSize||loc.height>gridSize||x-col>=loc.width||y-row>=loc.height||
     !Array.isArray(grid.data)||grid.data.length!==loc.width*loc.height)return null;
  return grid.data[(y-row)*loc.width+x-col]===1;
 }

 layer.on('remove',()=>{
  for(const controller of pending)controller.abort();
  grids.clear();
 });
 layer.on('tileunload tileabort',({tile})=>cancel.get(tile)?.());

 layer.createTile=function(coords,done){
  if(coords.z<19)return standard(coords,done);
  const tile=document.createElement('div'),image=document.createElement('img');
  tile.style.overflow='hidden';
  image.alt='';
  if(options.crossOrigin||options.crossOrigin==='')image.crossOrigin=options.crossOrigin===true?'':options.crossOrigin;
  image.referrerPolicy=options.referrerPolicy||'no-referrer';
  tile.appendChild(image);
  let active=true,level=Math.min(coords.z,21),timer;
  function stop(){
   active=false;clearTimeout(timer);
   image.onload=image.onerror=null;
   cancel.delete(tile);
  }
  cancel.set(tile,()=>{stop();image.removeAttribute('src');});
  function finish(error){
   stop();
   tile.complete=true;
   done(error,tile);
  }
  async function next(){
   while(active&&level>=17){
    const part=ancestor(coords,level--);
    // ArcGIS returns HTTP 404 for missing imagery instead of a placeholder.
    const url=service+'/tile/'+[part.z,part.y,part.x].join('/')+'?blankTile=false';
    if(missing.get(url)>Date.now())continue;
    if(part.z>19){
     const present=await available(part);
     if(!active)return;
     if(present===null)level=19;
     if(!present)continue;
    }
    const size=part.scale*100+'%';
    Object.assign(image.style,{position:'absolute',width:size,height:size,maxWidth:'none',
     left:-part.left*100+'%',top:-part.top*100+'%'});
    image.onload=()=>finish(null);
    image.onerror=()=>{
     clearTimeout(timer);
     remember(missing,url,Date.now()+30000,256);
     void next();
    };
    timer=setTimeout(image.onerror,5000);
    image.src=url;
    return;
   }
   if(active)finish(Error('No aerial imagery loaded for this tile.'));
  }
  // Leaflet registers the tile after createTile returns.
  queueMicrotask(next);
  return tile;
 };
 return layer;
}
