import assert from 'node:assert/strict';
import {printCutSheets,wallCutsCsv} from './dist/wall-cut-sheet.mjs';
import {wallPanelLayout} from './dist/wall-panels.mjs';
import {FT,unproject} from './dist/geometry.mjs';

const state={address:'=1+2',settings:{groupPanelLengths:true},quote:{projectName:'=SUM(2,3)'},customer:{name:'Owner <img src=x>'}};
const layout={settings:{width:36,allowance:1.5,maxLength:20}};
const p={id:'wall-X:panel-3',stripNumber:3,startFeet:6,endFeet:8,installedWidthInches:24,rawLengthInches:136.5,length:138/12,oversize:false,
  profilePoints:[{x:0,y:120},{x:12,y:135},{x:24,y:126}],
  cutouts:[
    {openingId:'D1',kind:'Door',cutType:'notch',edges:['left','bottom'],xInches:0,yInches:0,widthInches:4,heightInches:84,points:[{x:0,y:0},{x:4,y:0},{x:4,y:84},{x:0,y:84}]},
    {openingId:'W1',kind:'Window',cutType:'cutout',edges:[],xInches:8,yInches:44,widthInches:6,heightInches:35,points:[{x:8,y:44},{x:14,y:44},{x:14,y:79},{x:8,y:79}]},
    {openingId:'G1',kind:'Garage door',cutType:'notch',edges:['right','bottom','top'],xInches:20,yInches:0,widthInches:4,heightInches:129,points:[{x:20,y:0},{x:24,y:0},{x:24,y:126},{x:20,y:129}]}
  ]};
const second={...p,id:'wall-X:panel-4',stripNumber:4,length:138/12,cutouts:[],profilePoints:[{x:0,y:126},{x:24,y:133}],cutReview:true};
const row={name:'East <b>wall</b>',cutReview:true,panels:[p,second]};
const stamp='data:image/png;base64,iVBORw0KGgo=';
const html=printCutSheets(state,layout,row,row.panels,stamp);
assert.equal(html.split(stamp).length,2,'The packet should reuse one embedded image');
assert.match(html,/<thead><tr><td><div class="report-head"><img class="report-logo"/);
assert.ok(!printCutSheets(state,layout,row,row.panels,'https://example.org/logo.png').includes('example.org'));
assert.ok(html.includes('Get Your Sheet Together'));
assert.ok(html.includes('Plan your entire metal exterior in one place'));
assert.ok(html.includes('East &lt;b&gt;wall&lt;/b&gt;'));
assert.ok(!html.includes('<img src=x>'));
assert.ok(html.includes('Owner &lt;img src=x&gt;'));
assert.ok(html.includes('Strip 3') && html.includes('Strip 4'));
assert.ok(html.includes('138″</td><td>2'));
assert.ok(html.includes('136.5″'));
assert.ok(html.includes('120″ left') && html.includes('Right 126″'));
assert.ok(html.includes('Window · cutout') && html.includes('Door · notch') && html.includes('Garage door · notch'));
assert.ok(html.includes('(12, 135)') && html.includes('(20, 129)'));
assert.ok(html.includes('Provisional cut sheet'));
assert.ok(html.includes('Length grouping enabled'));
const csv=wallCutsCsv(state,layout,row);
assert.ok(csv.startsWith('\uFEFF'));
assert.ok(csv.includes(`"'=SUM(2,3)"`));
assert.ok(csv.includes('"Opening vertex"') && csv.includes('"Top vertex"') && csv.includes('"Garage door"'));
assert.equal(csv.split('\r\n').filter(l=>l.startsWith('"Opening vertex"')).length,12);
assert.equal(csv.split('\r\n').filter(l=>l.startsWith('"Panel"')).length,2);
const single=wallCutsCsv(state,layout,row,[second]);
assert.ok(!single.includes('wall-X:panel-3'));
assert.ok(single.includes('wall-X:panel-4'));
const origin={lat:0,lng:0},point=x=>unproject({x:x*FT,y:0},origin);
const finishes={...state,origin,wallPanels:{width:36},walls:[
  {id:'stone',name:'Full wall',a:point(0),b:point(12),height:10},
  {id:'band',name:'Partial wall',a:point(12),b:point(24),height:10}
 ],wallOpenings:[{id:'entry',kind:'Door',wallId:'band',offset:1,width:3,sill:0,height:7}],
 wallFinishes:[{wallId:'stone',material:'masonry',height:null},{wallId:'band',material:'masonry',height:3}]};
const mixed=wallPanelLayout(finishes),[full,band]=mixed.rows;
const stonePrint=printCutSheets(finishes,mixed,full,full.panels);
assert.ok(stonePrint.includes('Full-height masonry · 120 sq ft excluded from siding.'));
assert.ok(stonePrint.includes('No siding strips') && !stonePrint.includes('Order length in this packet'));
assert.ok(!wallCutsCsv(finishes,mixed,full).includes('"Panel",'));
const partialPrint=printCutSheets(finishes,mixed,band,band.panels);
assert.ok(partialPrint.includes('Masonry up to 3 ft above the floor · 27 sq ft excluded from siding.'));
assert.ok(partialPrint.includes('Vertical cut reference')&&partialPrint.includes('Top of masonry'));
assert.ok(partialPrint.includes('84″ long')&&partialPrint.includes('Maximum head 48″'));
assert.ok(partialPrint.includes('Wall finishes from wall start') && !/NaN|Infinity/.test(partialPrint));
const partialCsv=wallCutsCsv(finishes,mixed,band);
assert.ok(partialCsv.includes('from the top of the masonry')&&partialCsv.includes('Maximum head 48″'));
console.log('Wall cut sheet drawing, packet, masonry, CSV and escaping checks passed.');
