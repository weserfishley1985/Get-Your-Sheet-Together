import assert from 'node:assert/strict';
import {detectElevations} from './dist/auto-elevations.mjs';
import {buildPlanProject} from './dist/plan-building.mjs';
import {createProjectState} from './dist/project.mjs';

// Generate elevations without storing drawings or relying on PDF.js in Node.
function sheets({span=36,length=65,height=12,pitch=4,ridge='EW',below=true,triangle=false,
                  withMarks=false,badPitch=false,badLength=false,missingWall=false}={}) {
  const views=new Map(), pages=[];
  let hasHeights=false;
  for (const [i,side] of ['East','North','South','West'].entries()) {
    const scale=i%2+1;
    const gable=(ridge==='EW')===(side==='West'||side==='East');
    const run=gable?span:length+(badLength && i===1?10:0);
    const step=5+i;
    const left=70, right=left+step*run;
    const rise=gable?span*pitch/24:0;
    const top=50+Math.round(rise*step), floor=top+height*step;
    const w=right+56,h=floor+55;
    const pixels=new Uint8ClampedArray(4*w*h).fill(255);
    function put(x,y,v=0) {
      pixels.set([v,v,v,255],4*(y*w+x));
    }
    for (let x=left; x<=right; x++) {
      put(x,floor);
      put(x,top-Math.round(Math.min(x-left,right-x)*pitch/12)*Number(gable));
    }
    for (let y=top; y<=floor; y++) {
      if (!(missingWall && i===3)) put(left,y);
      put(right,y);
    }
    for (const [offset,width,tall,sill] of [[3,3,7,0],[10,10,9,0],[24,6,3,5]]) {
      for (let x=offset*step; x<(offset+width)*step; x++)
        for (let y=sill*step; y<(sill+tall)*step; y++) put(left+x,floor-1-y,176);
    }
    const lines=[],annotations=[];
    function label(text,x,y) {
      lines.push({text,x:x/scale,y:y/scale,right:(x+text.length*5)/scale,height:8/scale});
    }
    label(side.toUpperCase()+' ELEVATION',left,below?floor+28:24);
    if (gable && !hasHeights) {
      hasHeights=true;
      label(height+'′',16,top+4);
      label((height+rise)+'′',16,top-rise*step+4);
      const printed=badPitch?pitch+1:pitch;
      if (triangle) {
        label(String(printed),right-50,top-18);
        label('12',right-26,top-9);
      } else label(printed+':12',right-20,top-20);
    }
    if (withMarks && !gable) {
      for (let j=0; j<2; j++) annotations.push({
        type:'Line',text:Math.floor(length/2)+"'-"+(length%2?6:0)+'"',
        x:(left+j*step*run/2)/scale,y:(top-12)/scale,width:step*run/(2*scale),height:6/scale
      });
    }
    const number=i+1;
    pages.push({number,lines,annotations,width:w/scale,height:h/scale});
    views.set(number,{width:w,height:h,scale,getImageData(x,y,width,height) {
      const data=new Uint8ClampedArray(4*width*height);
      for(let j=0;j<height;j++) {
        const k=4*((y+j)*w+x);
        data.set(pixels.subarray(k,k+width*4),j*4*width);
      }
      return {width,height,data};
    }});
  }
  return {pages,async renderPage(n,canvas,options) {
    assert.equal(options.markup,false);
    canvas.getContext=()=>views.get(n);
    return views.get(n);
  }};
}

const original=globalThis.document;
globalThis.document={createElement(tag) {
  assert.equal(tag,'canvas');
  return {};
}};
try {
  for (const config of [
    {span:36,length:65,height:12,pitch:4,ridge:'EW',withMarks:true},
    {span:48,length:93,height:16,pitch:3.5,ridge:'NS',triangle:true,below:false}
  ]) {
    const result=await detectElevations(sheets(config));
    assert.equal(result.complete,true);
    const {span,length,height,pitch,ridge}=config;
    assert.deepEqual(result.values,{width:ridge==='NS'?span:length,depth:ridge==='NS'?length:span,
      wallHeight:height,pitch,roofType:'gable',ridge});
    assert.equal(result.openings.length,12);
    for (const key of Object.keys(result.values)) assert.match(result.sources[key],/Sheet \d/);
    assert.ok(result.notes.some(note=>note.includes('estimated '+length+' ft')));
    if (config.withMarks) assert.ok(result.notes.some(note=>note.includes('Dimension marks')));
    for(const side of ['North','South','East','West']) {
      const rows=result.openings.filter(o=>o.side===side);
      assert.deepEqual(rows.map(o=>o.kind),['Door','Garage door','Window']);
      assert.ok(Math.abs(rows[1].width-10)<.25 && Math.abs(rows[2].sill-5)<.25);
      assert.ok(rows.every(o=>o.source.includes(side)));
    }
    const state=createProjectState();
    const built=buildPlanProject(state,{...result.values,roof:result.values.roofType,openings:result.openings},state.origin);
    assert.equal(built.faces.length,2);
    assert.equal(built.wallOpenings.length,12);
  }

  const incomplete=sheets();
  incomplete.pages.pop();
  const duplicate=sheets();
  duplicate.pages[0].lines[0].text='SOUTH ELEVATION';
  const unsupported=sheets();
  for (const page of unsupported.pages) page.lines=page.lines.slice(0,1);
  const conflict=sheets({withMarks:true});
  for (const mark of conflict.pages[1].annotations) mark.text="50'";
  for (const doc of [incomplete,duplicate,unsupported,conflict,sheets({badPitch:true}),sheets({badLength:true}),sheets({missingWall:true})]) {
    const result=await detectElevations(doc);
    assert.equal(result.complete,false);
    assert.deepEqual(result.values,{});
    assert.equal(result.openings.length,0);
  }
} finally {
  if (original===undefined) delete globalThis.document;
  else globalThis.document=original;
}
console.log('Automatic elevation reader tests passed.');
