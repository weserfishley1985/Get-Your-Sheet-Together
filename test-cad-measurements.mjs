import assert from 'node:assert/strict';
import {cadMeasurements} from './dist/cad-measurements.mjs';

// A synthetic plan at 1/8 inch per foot. Porch projections are outside the
// enclosed rectangle. Units for x,y are displayed PDF points after rotation.
const label=(text,x,y,axis='x')=>({text,x,y,right:x+14,height:8,axis});
const dimension=(feet,x,y,axis='x')=>label(feet+'′-0″',axis==='x'?x-7:x,axis==='y'?y+7:y,axis);
const scale=()=>label('1/8" = 1\'-0"',80,72);
const sheet=(number,lines)=>({number,lines,width:1200,height:900});
function floorPlan(){
  const lines=[scale(),label('Floor plan',555,720),label('Front porch',570,565),label('Rear entry',570,315)];
  for(const sign of [-1,1]) {
    const y=440+sign*200,x=600+sign*340;
    lines.push(dimension(48,600,y),dimension(8,348,y),dimension(10,861,y),dimension(66,609,y+sign*30));
    lines.push(dimension(24,x,440,'y'),dimension(4,x,314,'y'),dimension(4,x,566,'y'),dimension(32,x+sign*30,440,'y'));
  }
  return sheet(1,lines);
}
const schedule=[label('Living area:',50,180),label('952 SF',155,180),label('Garage: 200 SQ FT',50,200),
  label('Total floor area: 1,968 SF',50,240)];
const roof=sheet(2,[label('ROOF FRAMING PLAN',520,700),label('2:12',390,300),label('2/12',540,300)]);
function elevation(side,ft,base) {
  return [label(side+' ELEVATION',500,base+40),label('FLOOR LVL.',1080,base),label('CEILING LVL.',1080,base-9*ft),
    dimension(ft,100,base-4.5*ft,'y'),dimension(8,550,base-36,'y'),dimension(22,70,base-99,'y')];
}
const elevations=sheet(3,[scale(),...elevation('FRONT',16,300),...elevation('REAR',12,600)]);
const enclosed={width:48,depth:24};
const sloped={...enclosed,pitch:2,wallHeight:12,roofType:'shed',downslope:'North'};
const combined=(floor,top=roof,ends=elevations)=>cadMeasurements([floor,top,ends]);
const floor=floorPlan();
const result=combined(floor);
assert.deepEqual(result.values,sloped);
assert.match(result.sources.depth,/matching dimension chains/);
assert.match(result.sources.wallHeight,/Sheet 3/);
assert.match(result.notes.join(' '),/model south/);
assert.deepEqual(cadMeasurements([floor]).values,enclosed);
assert.deepEqual(cadMeasurements([floor,floor]).values,{});
assert.deepEqual(cadMeasurements([sheet(1,[label('FLOOR PLAN',220,88)]),floor,roof,elevations]).values,sloped);

const areaPlan=sheet(1,[...floor.lines.filter(l=>!/66′|32′/.test(l.text)),...schedule]);
assert.deepEqual(combined(areaPlan).values,sloped);
assert.match(combined(areaPlan).sources.width,/1152 sq ft/);
const conflict=sheet(1,[...floor.lines,...schedule,label('Enclosed area: 800 SF',110,10)]);
assert.deepEqual(combined(conflict).values,{});
assert.deepEqual(combined(sheet(1,[...floor.lines,label('1/2" = 1\'',45,22)])).values,{});
assert.deepEqual(combined(sheet(1,floor.lines.filter(l=>!l.text.startsWith('10′')))).values,{});
assert.deepEqual(combined(sheet(1,floor.lines.map(l=>({...l,axis:'x'})))).values,{});
assert.deepEqual(combined(sheet(1,floor.lines.filter(l=>l.y!==240))).values,{});
const mixed=sheet(2,[...roof.lines,label('4/12',120,80)]);
assert.deepEqual(combined(floor,mixed).values,enclosed);
const steep=sheet(2,roof.lines.map(l=>({...l,text:l.text==='2/12'||l.text==='2:12'?'6:12':l.text})));
assert.deepEqual(combined(floor,steep).values,{...enclosed,pitch:6});
const noDatum=sheet(3,elevations.lines.filter(l=>!l.text.startsWith('CEILING')));
assert.deepEqual(combined(floor,roof,noDatum).values,{...enclosed,pitch:2});
const missingFront=sheet(1,floor.lines.filter(l=>!l.text.startsWith('Front')));
assert.deepEqual(combined(missingFront).values,{...enclosed,pitch:2});
const flipped=sheet(1,floor.lines.map(l=>/^(Rear|Front)/.test(l.text)?{...l,y:880-l.y}:l));
assert.deepEqual(combined(flipped).values,{...sloped,downslope:'South'});
const compass=sheet(3,[scale(),...elevation('WEST',12,300),...elevation('EAST',20,600)]);
assert.deepEqual(combined(floor,roof,compass).values,{...sloped,downslope:'West'});
assert.deepEqual(combined(sheet(1,[...floor.lines,...Array(800).fill(dimension(9,300,310))])).values,{});
assert.deepEqual(combined(sheet(1,[...floor.lines,...Array(100).fill(label('Living area:',22,20))])).values,{});
assert.deepEqual(combined(floor,roof,sheet(3,[...elevations.lines,...Array(100).fill(label('NORTH ELEVATION',600,70))])).values,{...enclosed,pitch:2});
console.log('CAD dimension chain, schedule and paired elevation checks passed.');
