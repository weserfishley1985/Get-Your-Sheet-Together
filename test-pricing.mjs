import assert from 'node:assert/strict';
import {previewWorkshop} from './dist/preview-workshop.mjs';
import {summarize} from './dist/geometry.mjs';
import {parseProject,snapshotProject} from './dist/project.mjs';
import {portableModel} from './dist/portable-model.mjs';
import {buildReportHtml,pricingQuantities,quoteTotals} from './dist/report.mjs';

const state=previewWorkshop();
const measure=s=>summarize(s.faces,s.origin,s.settings);
const summary=measure(state),edges={Ridge:32,Hip:4,Valley:9,Rake:53.66563146,Eave:64,Flashing:8};
const line=(t,key)=>t.lines.find(row=>row.key===key);
const calc=s=>quoteTotals(s,measure(s),edges);
const rate=(unit,rate)=>({unit,rate});
assert.equal(calc(state).rows.length,0);
assert.equal(calc(state).lines.length,10);
const initial=calc(state);
assert.equal(line(initial,'Casing').quantity,61);
assert.ok(line(initial,'Fascia').quantity>0);
assert.match(line(initial,'Casing').detail,/linear ft installed/);
assert.match(line(initial,'Ridge').detail,/linear ft installed/);
state.quote.materialPricePerSqFt=3;
state.quote.trimPrices.Ridge=4;
const legacy=calc(parseProject(snapshotProject(state)));
assert.match(line(legacy,'Ridge').detail,/linear ft of edge/);
assert.equal(line(legacy,'Casing').quantity,61);
assert.equal(legacy.categories.roof,2576);
assert.equal(legacy.categories.trim,128);
assert.equal(legacy.total,2704);

// Every rate has one basis, with no duplicate charges for older quote fields.
state.quote.pricing={
 Roof:rate('sqft',3.25),Wall:rate('lf',1.85),Ridge:rate('piece',25),
 Hip:rate('lf',2),Valley:rate('lf',3),Rake:rate('lf',2),Eave:rate('lf',1.5),
 Flashing:rate('lf',2.25),Casing:rate('lf',3.43),Fascia:rate('piece',12)
};
state.quote.taxRate=8.25;
state.quote.accessories=[{description:'<Delivery>',quantity:2,unitPrice:12.45}];
const before=JSON.stringify(state);
const t=calc(state);
assert.equal(t.rows.length,11);
assert.equal(t.notices.length,0);
assert.deepEqual(t.categories,{roof:2790.67,wall:2360.60,trim:757.56,extras:24.90});
assert.deepEqual([t.subtotal,t.tax,t.total],[5933.73,489.53,6423.26]);
assert.equal(line(t,'Ridge').quantity,4);
assert.equal(line(t,'Casing').quantity,61);
assert.match(line(t,'Wall').detail,/1,276.*linear ft.*\$1\.85/);
const cached=pricingQuantities(state,summary,edges);
assert.deepEqual(quoteTotals(state,summary,edges,cached),t);
assert.equal(before,JSON.stringify(state));
const restored=parseProject(JSON.stringify(snapshotProject(state)));
assert.deepEqual(restored.quote.pricing,state.quote.pricing);
assert.deepEqual(calc(restored),t);
const model=portableModel(state);
assert.equal(model.quote.pricing,undefined);
assert.equal(model.quote.materialPricePerSqFt,0);
assert.equal(model.quote.trimPrices.Ridge,0);
const html=buildReportHtml({state,summary,edgeTotals:edges,cutGroups:[],reportType:'material'});
for(const value of ['&lt;Delivery&gt;','Roof panels','Wall panels','Opening casing','Flashing',
 '$2,790.67','$2,360.60','$757.56','$24.90','$489.53','$6,423.26'])assert.ok(html.includes(value),value);
assert.ok(!html.includes('<Delivery>'));

// Alternate units, fresh material counts after repositioning and disabled trim.
state.quote.pricing.Roof=rate('lf',1);
state.quote.pricing.Wall=rate('sqft',1);
assert.equal(calc(state).categories.roof,644);
assert.equal(calc(state).categories.wall,1276);
state.quote.pricing.Roof=rate('piece',1);
state.quote.pricing.Wall=rate('piece',1);
assert.equal(calc(state).categories.roof,48);
assert.equal(calc(state).categories.wall,112);
state.trim.offsets={ridgeCap:12};
assert.equal(line(calc(state),'Ridge').quantity,5);
state.trim.casing=false;
state.trim.ridgeCap=false;
const missing=calc(state);
assert.match(line(missing,'Casing').notice,/Enable/);
assert.match(line(missing,'Ridge').notice,/Enable/);
assert.equal(missing.notices.length,2);
state.quote.pricing.Ridge=rate('lf',10);
assert.equal(line(calc(state),'Ridge').amount,320);
for(const item of [rate('piece',5),rate('lf',-1),rate('lf',Infinity),rate('lf',10001),rate('lf','2'),null]){
 const copy=snapshotProject(state);
 copy.quote.pricing.Valley=item;
 assert.throws(()=>parseProject(copy),/rate|pricing/);
}
console.log('PASS pricing units, stock shifts, legacy quote, tax, editable project, portable pricing exclusion and report');
