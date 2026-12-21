import {R,rad} from './geometry.mjs';
import {readHeightTiff} from './height-tiff.mjs';

const services={
 dogami:'https://gis.dogami.oregon.gov/arcgis/rest/services/lidar/CANOPY_HEIGHT_MODEL_MOSAIC/ImageServer/exportImage',
 osip:'https://imagery.oregonexplorer.info/arcgis/rest/services/OSIP_2024/OSIP_2024_WM/ImageServer/exportImage',
 naip:'https://imagery.nationalmap.gov/arcgis/rest/services/USGSNAIPPlus/ImageServer/exportImage'
};

// Approximate coverage masks for routing only. The rasters can have gaps,
// particularly near state borders and where a flight did not cover the site.
const oregon=[
 [-124.8,42],[-120,42],[-117.03,42],[-117.03,43.8],[-116.45,44.3],[-117.2,45],
 [-116.9,45.6],[-116.9,46],[-119,46],[-120.7,45.7],[-121.9,45.65],[-122.4,45.56],
 [-122.75,45.65],[-122.8,45.95],[-123.2,46.18],[-124.2,46.27],[-124.8,43]
];
const conus=[
 [-125,49],[-95.2,49],[-95,49.4],[-89.5,48],[-84.7,46.9],[-83.3,46.2],
 [-82.35,43],[-83.12,42.25],[-83,41.7],[-79,42.85],[-79,43.6],[-76.8,44],
 [-74.7,45],[-71.5,45],[-71,45.3],[-70.3,45.9],[-69.3,47.5],[-67.8,47.1],
 [-67.8,45.9],[-66.85,44.9],[-69.6,40.9],[-75,34.8],[-79.8,24.4],[-82,24.4],
 [-84.5,29],[-89.8,28.8],[-95,28.6],[-97,25.8],[-98.3,26],[-99.5,27.5],
 [-100.7,29],[-101.4,29.75],[-103.3,28.95],[-104.6,29.7],[-106.5,31.78],
 [-108.2,31.78],[-108.2,31.33],[-111.1,31.33],[-114.8,32.5],[-114.8,32.72],
 [-117.2,32.53],[-121,33.7],[-125,40]
];
function covers({lng,lat},ring){
 let inside=false;
 for(let i=0,j=ring.length-1;i<ring.length;j=i++){
  const [x,y]=ring[i],[x0,y0]=ring[j];
  if((y>lat)!==(y0>lat)&&lng<x+(x0-x)*(lat-y)/(y0-y))inside=!inside;
 }
 return inside;
}

// Use one square, north-up extent for both imagery and heights. Its ground
// dimensions are independent of map zoom, click position and vertex order.
function extent(points){
 if(!Array.isArray(points)||points.length<3||points.length>301)return null;
 let west=180,east=-180,south=90,north=-90;
 for(const p of points){
  if(!Number.isFinite(p?.lng)||!Number.isFinite(p?.lat))return null;
  west=Math.min(west,p.lng);east=Math.max(east,p.lng);
  south=Math.min(south,p.lat);north=Math.max(north,p.lat);
 }
 const origin={lng:(west+east)/2,lat:(south+north)/2};
 const local=covers(origin,oregon);
 if(!local&&!covers(origin,conus))return null;
 const phi=rad(origin.lat),cos=Math.cos(phi);
 const length=R*Math.max(rad(east-west)*cos,rad(north-south));
 // Keep exact integer dimensions stable across degree-to-meter round trips.
 const span=Math.max(40,Math.ceil(length-1e-7)+20);
 if(span>120||east<=west||north<=south)return null;
 const x=R*rad(origin.lng),y=R*Math.asinh(Math.tan(phi)),half=span/(2*cos);
 const bbox=[x-half,y-half,x+half,y+half].map(n=>n.toFixed(3)).join(',');
 return {origin,span,bbox,local};
}

async function readRaster(url,signal){
 const response=await fetch(url,{signal,credentials:'omit',referrerPolicy:'no-referrer',redirect:'error'});
 const limit=1024*1024;
 if(!response.ok||!response.body||Number(response.headers.get('content-length'))>limit){
  response.body?.cancel().catch(()=>{});
  if(Number(response.headers.get('content-length'))>limit)throw new RangeError('Survey size limit');
  return null;
 }
 const reader=response.body.getReader(),chunks=[];
 let length=0;
 while(true){
  const {done,value}=await reader.read();
  if(done)break;
  if((length+=value.byteLength)>limit||signal.aborted){
   reader.cancel().catch(()=>{});
   if(length>limit)throw new RangeError('Survey size limit');
   return null;
  }
  chunks.push(value);
 }
 return new Blob(chunks,{type:response.headers.get('content-type')||''});
}

async function raster(source,{bbox,span},signal){
 const lidar=source==='dogami',n=span*(lidar?2:4);
 const url=new URL(services[source]);
 url.search=new URLSearchParams({bbox,bboxSR:3857,imageSR:3857,size:n+','+n,format:lidar?'tiff':'jpg',f:'image',
  ...(lidar?{pixelType:'F32',compression:'None'}:source==='naip'?{bandIds:'0,1,2'}:{})});
 const blob=await readRaster(url.href,signal);
 if(!blob?.size||signal.aborted)return null;
 if(lidar){
  const grid=readHeightTiff(new Uint8Array(await blob.arrayBuffer()));
  return grid.width===n&&grid.height===n&&grid.data.some(Number.isFinite)?grid:null;
 }
 const image=await createImageBitmap(blob);
 try{
  if(signal.aborted||image.width!==n||image.height!==n)return null;
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=n;
  const ctx=canvas.getContext('2d');
  ctx.drawImage(image,0,0);
  const {data}=ctx.getImageData(0,0,n,n);
  // ArcGIS can return a flat black or white image for an empty extent.
  for(let i=4;i<data.length;i+=4){
   if(data[i]!==data[0]||data[i+1]!==data[1]||data[i+2]!==data[2])return {width:n,height:n,data};
  }
  return null;
 }finally{image.close();}
}

// Send only the small projected extent. A missing raster never invalidates
// the other. A canceled lookup must not surface even a partial result.
export async function loadRoofEvidence(points,signal){
 signal?.throwIfAborted();
 const frame=extent(points);
 if(!frame)return null;
 const {origin,span,local}=frame;
 let source=local?'osip':'naip';
 const controller=new AbortController();
 const stop=()=>controller.abort();
 signal?.addEventListener('abort',stop,{once:true});
 const timer=setTimeout(stop,3300);
 // Image decoding is not abortable. Let late bitmaps close in raster().
 const canceled=new Promise(resolve=>controller.signal.addEventListener('abort',()=>resolve(null),{once:true}));
 let oversize=false;
 const load=id=>Promise.race([raster(id,frame,controller.signal).catch(error=>{if(error instanceof RangeError)oversize=true;return null;}),canceled]);
 try{
  // Retry an unavailable Oregon image with the national survey under
  // the same deadline. Never extend a canceled request or a byte limit.
  const imagery=async()=>{
   const first=await load(source);
   if(first||!local||controller.signal.aborted||oversize)return first;
   source='naip';
   return load(source);
  };
  const [heightGrid,photo]=await Promise.all([local?load('dogami'):null,imagery()]);
  signal?.throwIfAborted();
  return heightGrid||photo?{origin,span,heightGrid,photo,imagery:photo?source:null}:null;
 }finally{
  clearTimeout(timer);
  signal?.removeEventListener('abort',stop);
 }
}
