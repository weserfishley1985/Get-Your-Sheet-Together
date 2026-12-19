import assert from 'node:assert/strict';
import {scanFaces} from './dist/scan-faces.mjs';
import {scanPosts} from './dist/scan-posts.mjs';
import {validPolygon} from './dist/geometry.mjs';

const width=560,height=400,data=new Uint8Array(width*height).fill(255);
const page={width,height,data};
function ink(x,y,w,h,tone=0){
 for(let row=y;row<y+h;row++)data.fill(tone,width*row+x,width*row+x+w);
}
function box(x,y,w,h){
 ink(x,y,w,2);ink(x,y,2,h);ink(x+w-2,y,2,h);ink(x,y+h-2,w,2);
 return [{x,y},{x:x+w,y},{x:x+w,y:y+h},{x,y:y+h}];
}
const rgba=()=>{
 const bytes=new Uint8ClampedArray(4*data.length).fill(255);
 for(let i=0;i<data.length;i++)bytes[i*4]=bytes[i*4+1]=bytes[i*4+2]=data[i];
 return {width,height,data:bytes};
};
assert.deepEqual(scanFaces(page),[]);
assert.deepEqual(scanFaces(page,[{x:1000,y:80},{x:1200,y:90},{x:1300,y:170}]),[]);
// New four-plane hip roof with light perpendicular hatching.
const outline=box(90,85,360,200);
for(let x=94;x<448;x++)for(let y=90;y<280;y++){
 const alongY=Math.min(x-90,450-x)>Math.min(y-85,285-y);
 if((alongY?x:y)%11===0)ink(x,y,1,1,156);
}
ink(190,184,160,3);
for(let i=0;i<100;i++)for(const x of [90+i,447-i])for(const y of [85+i,282-i])ink(x,y,3,3);
for(const rings of [scanFaces(page,outline),scanFaces(rgba())]){
 assert.equal(rings.length,4);
 assert.deepEqual(rings.map(r=>r.hatch).sort(),['x','x','y','y']);
 const counts=new Map();
 for(const ring of rings){
  assert(validPolygon(ring));
  for(const [i,a] of ring.entries()){
   const b=ring[(i+1)%ring.length];
   const key=[a.x+','+a.y,b.x+','+b.y].sort().join('/');
   counts.set(key,(counts.get(key)||0)+1);
  }
 }
 assert.equal([...counts.values()].filter(n=>n===2).length,5);
 assert.equal(counts.size,9);
}
// Two columns along the porch. Two window tags, one stray symbol and a
// matching pair of interior boxes must not turn into additional posts.
data.fill(255);
const walls=box(100,60,350,190);
for(const x of [125,230,340,410])box(x,315,18,18);
for(const x of [230,340])ink(x+7,319,4,10);
for(const x of [125,410])box(x,145,18,18);
box(290,269,18,18);
for(const source of [page,rgba()]){
 const posts=scanPosts(source,walls,1/24);
 assert.equal(posts.length,2);
 assert(posts.every(p=>p.width>14&&p.width<18));
 assert(posts[0].x<140&&posts[1].x>400);
}
assert.deepEqual(scanPosts(page,walls,0),[]);
console.log('Scanned hip faces, shared junctions, hatch direction and exterior post checks passed.');
