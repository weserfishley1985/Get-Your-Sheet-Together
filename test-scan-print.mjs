import assert from 'node:assert/strict';
import {readCoverOverhang,readEaveDimension} from './dist/scan-print.mjs';
import {readSchedules,resolveHeights,scheduleGrids} from './dist/scan-schedule.mjs';

const blank=(width=2500,height=450)=>({width,height,data:new Uint8Array(width*height).fill(255)});
const empty=blank();
assert.equal(readCoverOverhang(empty),null);
assert.equal(readEaveDimension(empty),null);
assert.deepEqual(readSchedules(empty,1),[]);
assert.equal(scheduleGrids(empty,true),0);

// Draw a dimension above a sloped eave. The same isolated measurement
// without a wall, fascia and sloped roof must not label the overhang.
function section(digit,roof=true){
 const page=blank(),w=page.width;
 function line(x,y,u,v){
  const count=Math.max(Math.abs(x-u),Math.abs(y-v));
  for(let i=0;i<=count;i++)page.data[Math.round(y+(v-y)*i/count)*w+Math.round(x+(u-x)*i/count)]=0;
 }
 line(400,120,500,120);
 for(const x of [400,500]){
  line(x-4,124,x+4,116);line(x,116,x,165);
 }
 if(roof){
  line(400,180,400,300);line(390,132,500,187);line(500,187,500,220);
 }
 const shapes={2:['011110','100001','000001','000010','000100','001000','111111'],
  4:['000010','000110','001010','010010','111111','000010','000010']};
 line(441,110,441,116);line(443,110,443,112);line(445,113,448,113);
 shapes[digit].forEach((s,j)=>[...s].forEach((c,i)=>{if(+c)page.data[(110+j)*w+450+i]=0;}));
 line(457,110,458,110);line(457,111,458,111);
 return page;
}
assert.equal(readEaveDimension(section(2))?.inches,14);
assert.equal(readEaveDimension(section(4))?.inches,16);
assert.equal(readEaveDimension(section(2,false)),null);

// Draft a different ruled schedule with independent block characters.
// Five distinct marks establish the sequence without a sheet name or position.
function table(){
 const page=blank(1600,600),w=page.width;
 const font={
  C:['01111','10000','10000','10000','10000','10000','01111'],
  D:['11110','10001','10001','10001','10001','10001','11110'],
  E:['11111','10000','10000','11110','10000','10000','11111'],
  F:['11111','10000','10000','11110','10000','10000','10000'],
  H:['10001','10001','10001','11111','10001','10001','10001'],
  X:['10001','10001','01010','00100','01010','10001','10001'],
  0:['01110','10001','10011','10101','11001','10001','01110'],
  3:['11110','00001','00001','01110','00001','00001','11110'],
  5:['11111','10000','10000','11110','00001','00001','11110'],
  q:['11','11','11'],p:['1','1','1']
 };
 function write(x,y,c){
  font[c].forEach((s,j)=>[...s].forEach((v,i)=>{
   if(+v)for(let z=0;z<2;z++){
    const a=(y+2*j+z)*w+x+2*i;page.data.fill(0,a,a+2);
   }
  }));
 }
 for(const x of [100,180,380,830,900])for(let y=100;y<=268;y++)page.data[y*w+x]=0;
 for(let i=0;i<=6;i++){
  const y=100+i*28;
  page.data.fill(0,y*w+100,y*w+901);
  if(i===6||i===4)continue;
  write(130,y+7,'CDEF H'[i]);
  for(const [x,c] of [[200,'3'],[212,'p'],[216,'0'],[228,'q'],[248,'X'],[276,'5'],[288,'p'],[292,'0'],[304,'q'],[420,'H']])write(x,y+7,c);
 }
 return page;
}
const scanned=readSchedules(table(),8);
assert(scanned.some(p=>p.mark==='E'&&p.sheet===8&&p.kind==='Window'&&p.widths.includes(36)&&p.heights.includes(60)));

// Independent 5×7 drafting stencil with a different typical dimension.
function note(lastWord){
 const page=blank(),w=page.width;
 const font={R:'uhhukih',O:'ehhhhhe',F:'vgguggg',V:'hhhaa44',E:'vgguggg',
  H:'hhhvhhh',A:'4aaahvh',N:'hppljjh',G:'fggnhhf',T:'v444444',Y:'hha4444',
  P:'uhhuggg',I:'vvvvvvv',C:'eggggge',L:'ggggggv',M:'hrllhhh',S:'fgge11u',
  U:'hhhhhhe',D:'uhhhhhu',1:'vvvvvvv',4:'266aiv2',q:'vvv0000'};
 let x=120;
 for(const c of 'ROOF OVERHANG TYPICAL 14q FROM '+lastWord){
  if(c===' '){x+=7;continue;}
  const size=({I:4,1:4,q:8,F:10,T:10,L:10,E:10})[c]||12;
  for(let j=0;j<14;j++)for(let i=0;i<size-1;i++){
   if(parseInt(font[c][j>>1],32)&(16>>Math.floor(i*5/size)))page.data[(120+j)*w+x+i]=0;
  }
  x+=size;
 }
 return page;
}
assert.equal(readCoverOverhang(note('STUD')),14);
assert.equal(readCoverOverhang(note('DOOR')),null);

const points=[{x:0,y:0},{x:30,y:0},{x:30,y:18}];
function windowTest(changes={},duplicate=false){
 const opening={kind:'Window',offset:1,width:3,height:4,wallIndex:0,sill:2,confidence:'low'};
 const visible={...opening,height:7,sill:1,confidence:'high'};
 const rows=[opening,{...visible,offset:6},{...visible,offset:12}];
 const tags=new Map(rows.map(r=>[r,{c:'K',score:.8,lead:.2}]));
 const entry={kind:'Window',mark:'K',sheet:7,widths:[36],heights:[66],extras:[18],...changes};
 const count=resolveHeights(rows,points,1,duplicate?[entry,entry]:[entry],tags);
 assert.equal(rows[1].height,7);
 return {count,opening};
}
const good=windowTest();
assert.equal(good.count,1);
assert.equal(good.opening.height,7);
assert.equal(good.opening.sill,1);
assert.match(good.opening.source,/sheet 7 · mark K .*18″ transom/);
for(const result of [windowTest({mark:'L'}),windowTest({extras:[0]}),windowTest({heights:[66,67]}),
 windowTest({widths:[40]}),windowTest({},true)]){
 assert.equal(result.count,0);
 assert.equal(result.opening.confidence,'low');
 assert.equal(result.opening.height,4);
}
const door={kind:'Door',offset:4,width:6,height:7,sill:0,wallIndex:0,confidence:'low',source:'Repeated door rails'};
const tags=new Map([[door,{c:'2',score:.9,lead:.4}]]);
const entry={kind:'Door',mark:'2',sheet:9,widths:[72],heights:[84],extras:[0],double:true};
assert.equal(resolveHeights([door],points,1,[{...entry,heights:[96]}],tags),0);
assert.equal(resolveHeights([door],points,1,[entry],tags),1);
assert.match(door.source,/double/);
console.log('PASS printed dimensions, schedule constraints and unresolved heights');
