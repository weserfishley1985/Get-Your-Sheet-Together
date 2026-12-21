import {PRICING_ITEMS} from './project.mjs';
import {roofTrimLayout} from './roof-trim.mjs';
import {getPanelProfile,selectedPan} from './panel-catalog.mjs';
import {wallPanelLayout} from './wall-panels.mjs';
export const REPORT_APP='Get Your Sheet Together';
export const REPORT_TAGLINE='Plan your entire metal exterior in one place';

// Scale the same building that appears in the header to print resolution.
// A packet is a self-contained document, even when downloaded from a shared URL.
let logoPng;
export async function reportLogoData(){
 if(logoPng)return logoPng;
 const original=document.querySelector('img.brand-mark');
 if(!original)throw Error('Building logo is unavailable.');
 await original.decode();
 const canvas=document.createElement('canvas');
 canvas.width=320;
 canvas.height=Math.round(canvas.width*original.naturalHeight/original.naturalWidth);
 const ctx=canvas.getContext('2d');
 ctx.imageSmoothingQuality='high';
 ctx.drawImage(original,0,0,canvas.width,canvas.height);
 logoPng=canvas.toDataURL('image/png');
 return logoPng;
}

// A repeating table header reserves real space on continuation pages. The
// outer row must be allowed to break, even when individual cut rows cannot.
export const REPORT_HEADER_CSS=`
.report-head{box-sizing:border-box;display:flex;gap:12px;align-items:center;padding-bottom:8px;border-bottom:2px solid #006d77;margin-bottom:16px}
.report-head .report-logo{display:block;flex:none;width:76px;height:auto}
.report-head strong{font:700 18px/1.25 Arial,sans-serif;color:#006d77}
.report-head small{display:block;font:400 12px/1.4 Arial,sans-serif;color:#466276}
table.report-frame{width:100%;table-layout:fixed;margin:0;border-spacing:0;border-collapse:collapse}
table.report-frame>thead>tr>td,table.report-frame>tbody>tr>td{padding:0;border:none;vertical-align:top}
table.report-frame>tbody>tr{break-inside:auto}
table.report-frame>thead{display:table-header-group;break-inside:avoid}
@media print{.report-head{margin-bottom:12px;print-color-adjust:exact}}`;
export function reportFrame(logo,content){
 const image=/^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(logo)?
  '<img class="report-logo" alt="" width="76" height="48" src="'+logo+'">':'';
 return '<table class="report-frame" role="presentation"><thead><tr><td><div class="report-head">'+image+'<strong>'+REPORT_APP+'<small>'+REPORT_TAGLINE+'</small></strong></div></td></tr></thead><tbody><tr><td>'+content+'</td></tr></tbody></table>';
}
export async function printDocument(win,html){
 const doc=win.document;
 doc.open();
 doc.write(html);
 doc.close();
 await Promise.all(Array.from(doc.images,img=>img.decode()));
 if(!win.closed){win.focus();win.print();}
}

export function isPlannerReport(lines){
  const header=lines.slice(0,3).map(item=>item.text);
  if(!header.includes('PROJECT REPORT'))return false;
  // Older covers have the same panel summary but a different masthead.
  return header.includes(REPORT_APP) ||
    ['TOTAL PANELS','ROOF & CANOPIES','WALL SIDING'].every(label=>lines.some(item=>item.text===label));
}

export const REPORT_TYPES={quote:{label:'Customer quote only',material:false,views:false,panels:false,measurements:false},material:{label:'Quote + material list',material:true,views:false,panels:false,measurements:true},views:{label:'Quote + 3D renderings',material:false,views:true,panels:false,measurements:true},panels:{label:'Quote + panel layout',material:true,views:true,panels:true,measurements:true},full:{label:'Full project report',material:true,views:true,panels:true,measurements:true}};
const escape=s=>String(s??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const money=value=>Number(value||0).toLocaleString('en-US',{style:'currency',currency:'USD'});
const number=(value,digits=1)=>Number(value||0).toLocaleString('en-US',{minimumFractionDigits:digits,maximumFractionDigits:digits});
const feet=value=>{const inches=Math.round(Number(value||0)*12);return `${Math.floor(inches/12)}′ ${inches%12}″`};

// Quantities are captured once while a price editor is open. On reports
// and on the next edit, derive them again from current cuts and trim runs.
export function pricingQuantities(state,summary,edgeTotals={}){
 const wall=wallPanelLayout(state),trim=roofTrimLayout(state);
 function panels(layout,width){
  const sqft=layout.orderArea||0;
  return {sqft,lf:width>0?sqft*12/width:0,piece:layout.count||0};
 }
 const items={Roof:panels(summary,state.settings?.width),Wall:panels(wall,wall.settings.width)};
 if(state.wallPanels?.overrides?.length)items.Wall.lf=wall.rows.reduce((n,r)=>n+r.panels.reduce((total,p)=>total+p.length,0),0);
 for(const {key,description,units} of PRICING_ITEMS){
  if(items[key])continue;
  const row=trim.totals.find(t=>t.kind===description);
  const edge=edgeTotals[key]||0;
  items[key]={lf:row?row.length:edge,piece:row?.pieces||0,edge,
   enabled:Boolean(row),modeled:units.includes('piece')};
 }
 return {items,trimWarnings:trim.warnings.length};
}

// Keep integer cents for sums and tax. Round each extension only after
// multiplying the unrounded takeoff quantity by its unit rate.
function priceCents(value){
 const cents=Math.round((value+value*Number.EPSILON)*100);
 if(!Number.isSafeInteger(cents)||cents<0)throw Error('Check the pricing amount.');
 return cents;
}
function basis(quantity,label,rate){
 const qty=quantity.toLocaleString('en-US',{maximumFractionDigits:3});
 const price=rate.toLocaleString('en-US',{style:'currency',currency:'USD',minimumFractionDigits:2,maximumFractionDigits:4});
 return qty+(label?' '+label:'')+' × '+price;
}
export function quoteTotals(state,summary,edgeTotals={},cached){
 const {items,trimWarnings}=cached||pricingQuantities(state,summary,edgeTotals);
 const quote=state.quote,rows=[],lines=[],notices=[];
 const cents={roof:0,wall:0,trim:0,extras:0};
 // Old quote files price measured edges even if trim has not been
 // applied. New prices replace that table, never add to it.
 const legacy=quote.pricing===undefined;
 for(const {key,description,units} of PRICING_ITEMS){
  const panel=key==='Roof'||key==='Wall',item=items[key];
  const category=panel?key.toLowerCase():'trim';
  const setting=quote.pricing?.[key],unit=setting?.unit??units[0];
  const oldRate=key==='Roof'?quote.materialPricePerSqFt:quote.trimPrices?.[key];
  const rate=(legacy?oldRate:setting?.rate)??0;
  if(!units.includes(unit)||!Number.isFinite(rate)||rate<0||rate>10000)throw Error('Check the rate and unit for '+description+'.');
  // Only a previously priced edge needs the old basis. Unpriced rows must
  // show fitted runs immediately, even before the first rate is entered.
  const edge=!panel&&unit==='lf'&&(!item.enabled||(legacy&&rate>0));
  const quantity=edge?item.edge:item[unit];
  const unitLabel=unit==='sqft'?'sq ft blanks':unit==='piece'?(panel?'panels':'stock pieces'):
   panel?'linear ft blanks':edge?'linear ft of edge':'linear ft installed';
  const detail=basis(quantity,unitLabel,rate);
  const value=priceCents(quantity*rate);
  let notice='';
  if(rate>0&&!quantity){
   const enable=item.modeled&&!item.enabled&&(unit==='piece'||key==='Fascia'||key==='Casing');
   notice=description+' excluded. '+(enable?'Enable it in Building trim.':'No quantity measured.');
   notices.push(notice);
  }
  const line={key,description,unit,quantity,rate,category,detail,amount:value/100,notice};
  lines.push(line);
  if(rate>0&&quantity>0){rows.push(line);cents[category]+=value;}
 }
 if(trimWarnings&&!legacy&&rows.some(line=>line.category==='trim'&&items[line.key].enabled))
  notices.push('Check trim locations in Building trim. Unfitted runs may be missing.');
 for(const item of quote.accessories||[]){
  const value=priceCents(item.quantity*item.unitPrice);
  rows.push({category:'extras',description:item.description,detail:basis(item.quantity,'',item.unitPrice),amount:value/100});
  cents.extras+=value;
 }
 const subtotal=cents.roof+cents.wall+cents.trim+cents.extras;
 const tax=priceCents(subtotal/100*(quote.taxRate||0)/100);
 if(!Number.isSafeInteger(subtotal+tax))throw Error('Estimate exceeds the supported range.');
 const categories=Object.fromEntries(Object.entries(cents).map(([k,v])=>[k,v/100]));
 return {rows,lines,categories,notices,subtotal:subtotal/100,tax:tax/100,total:(subtotal+tax)/100};
}

function materialName(profile,settings,name){
 const pan=selectedPan(profile,settings.width,settings.panStyle);
 return pan?name+' · '+pan.label:name;
}
function wallMaterials(state){
 const layout=wallPanelLayout(state);
 if(!layout.rows.length)return '';
 const mixed=layout.rows.some(w=>w.panelSettings);
 const rows=layout.rows.map(wall=>{
  if(wall.settings.reference)return '<tr><td>'+escape(wall.name)+'</td><td>0</td><td>Reference only</td><td>No siding</td></tr>';
  const lengths=new Map();
  for(const panel of wall.panels)lengths.set(panel.length,(lengths.get(panel.length)||0)+1);
  const cuts=Array.from(lengths).sort((a,b)=>a[0]-b[0]).map(([length,count])=>count+' × '+feet(length)).join(', ');
  return '<tr><td>'+escape(wall.name)+(mixed?'<br>'+escape([getPanelProfile(wall.settings.profileId,'wall')?.name||wall.settings.panelType||'Wall panel',wall.settings.width+'″',wall.settings.gauge,wall.settings.colorName].filter(Boolean).join(' · ')):'')+(wall.masonryArea?' · '+number(wall.masonryArea)+' ft² masonry excluded':'')+'</td><td>'+wall.count+'</td><td>'+escape(cuts||'—')+'</td><td>'+
   (wall.cutReview?'Review wall geometry':wall.panels.some(p=>p.oversize)?'Over maximum length':'Field verify')+'</td></tr>';
 }).join('');
 const profile=getPanelProfile(layout.settings.profileId,'wall');
 const name=profile?.name||layout.settings.panelType||'Wall siding';
 const spec=mixed?'<p>See the material and coverage for each wall below.</p>':'<p>'+[materialName(profile,layout.settings,name),layout.settings.gauge,layout.settings.colorName||'Custom color'].filter(Boolean).map(escape).join(' · ')+'</p>';
 return '<section><h2>Wall panel quantities</h2>'+spec+'<p>'+layout.count+' panels · '+(mixed?'':escape(layout.settings.width)+'″ effective coverage · ')+(layout.settings.offsetInches?'Panel shift '+escape(layout.settings.offsetInches)+'″ · ':'')+
  number(layout.area)+' ft² net siding · '+(layout.masonryArea?number(layout.masonryArea)+' ft² masonry excluded · ':'')+number(layout.orderArea)+' ft² ordered blanks. See the estimate for selected rates.</p>'+
  '<table><thead><tr><th>Wall</th><th>Qty</th><th>Quantity × order length</th><th>Check</th></tr></thead><tbody>'+rows+'</tbody></table></section>';
}

function trimMaterials(state){
 const layout=roofTrimLayout(state);
 if(!layout.totals.length)return '';
 const rows=layout.totals.map(row=>'<tr><td>'+escape(row.kind)+'</td><td>'+row.runs+'</td><td>'+number(row.length,2)+'</td><td>'+row.pieces+'</td></tr>').join('');
 const warnings=layout.warnings.map(message=>'<li>'+escape(message)+'</li>').join('');
 return '<section><h2>Building trim quantities</h2><p>'+number(layout.settings.stockLength,2)+' ft stock · trim color '+escape(layout.settings.color)+
  '. Overlap '+number(layout.settings.lapInches||0,3)+'″. One stock length per piece, without offcut reuse. Verify laps and field cuts. Pricing follows the rates entered on the quote.</p>'+
  '<table><thead><tr><th>Trim</th><th>Runs</th><th>Linear ft</th><th>Stock pieces</th></tr></thead><tbody>'+rows+'</tbody></table>'+
  (layout.segments.length?'<h3>Trim cuts in inches</h3><p>Start at the hollow marker. Each full middle piece advances '+number(layout.settings.stockLength*12-(layout.settings.lapInches||0),3)+'″ to the next visible seam.</p>'+
   '<table><thead><tr><th>Run</th><th>First cut</th><th>Full middle pieces</th><th>Last cut</th><th>First seam</th></tr></thead><tbody>'+
   layout.segments.map(m=>'<tr><td>'+escape(m.label)+' · '+escape(m.detail)+'</td><td>'+number(m.stock.first,3)+'</td><td>'+m.stock.full+'</td><td>'+(m.stock.last?number(m.stock.last,3):'–')+'</td><td>'+(m.stock.firstSeam?number(m.stock.firstSeam,3):'–')+'</td></tr>').join('')+'</tbody></table>':'')+
  (warnings?'<h3>Trim locations to review</h3><ul>'+warnings+'</ul>':'')+'</section>';
}

export function buildReportHtml({state,summary,edgeTotals,cutGroups,images=[],reportType='full',logo=''}){
 const option=REPORT_TYPES[reportType]||REPORT_TYPES.full,totals=quoteTotals(state,summary,edgeTotals),edgeTypes=['Ridge','Hip','Valley','Rake','Eave','Flashing'];
 const address=state.address||'Address not entered',title=state.quote.projectName||'Roofing project',date=state.quote.date||new Date().toISOString().slice(0,10);
 const estimateRows=totals.rows.length?totals.rows.map(row=>`<tr><td>${escape(row.description)}</td><td>${escape(row.detail)}</td><td class="money">${money(row.amount)}</td></tr>`).join(''):'<tr><td colspan="3">No priced quantities in this estimate.</td></tr>';
 const costSummary=totals.rows.length?'<div class="cards costs">'+
  [['Roof panels','roof'],['Wall panels','wall'],['Trim','trim'],['Additional items','extras']]
   .map(([name,key])=>'<div><span>'+name+'</span><b>'+money(totals.categories[key])+'</b></div>').join('')+'</div>':'';
 const costNotes=totals.notices.length?'<p class="notice">'+totals.notices.map(escape).join('<br>')+'</p>':'';
 const costBasis=totals.rows.length?'<p>Only priced items are included. Calculations use unrounded quantities. Panel area and length use order blanks. Trim by the foot uses installed length. Stock pieces include the selected overlap.</p>':'';
 const measurements=option.measurements?`<section><h2>Roof measurements</h2>${state.faces.some(f=>f.covering)?'<p>Gross areas include membrane and metal deck. Those surfaces are excluded from roof panel and trim quantities.</p>':''}<div class="cards"><div><span>Plan area</span><b>${number(summary.flat)} ft²</b></div><div><span>Sloped area</span><b>${number(summary.surface)} ft²</b></div><div><span>Roof squares</span><b>${number(summary.surface/100,2)}</b></div><div><span>Roof planes</span><b>${state.faces.length}</b></div></div><h3>Roof-edge totals</h3><table><thead><tr>${edgeTypes.map(type=>`<th>${type}</th>`).join('')}</tr></thead><tbody><tr>${edgeTypes.map(type=>`<td>${feet(edgeTotals[type]||0)}</td>`).join('')}</tr></tbody></table></section>`:'';
 const materials=option.material?`<section><h2>Roof material and cut summary</h2><p><b>${escape(materialName(getPanelProfile(state.settings.profileId,'roof'),state.settings,state.materials.panelType))}</b> · ${escape(state.materials.gauge)} · ${escape(state.settings.width)}″ effective coverage · ${state.settings.offsetInches?'Panel shift '+escape(state.settings.offsetInches)+'″ · ':''}${escape(state.settings.allowance)}″ total end allowance · ${state.settings.groupPanelLengths?'Lengths matched within 1″ on each surface':'Individual lengths rounded up to 1″'}</p><div class="cards"><div><span>Panels</span><b>${summary.count}</b></div><div><span>Longest cut</span><b>${feet(summary.longest)}</b></div><div><span>Blank material</span><b>${number(summary.orderArea)} ft²</b></div><div><span>Overlength</span><b>${summary.oversize}</b></div></div><table><thead><tr><th>Roof plane</th><th>Panel length</th><th>Quantity</th><th>Status</th></tr></thead><tbody>${cutGroups.map(row=>`<tr><td>${escape(row.name)}</td><td>${feet(row.length)}</td><td>${row.qty}</td><td>${row.oversize?'Exceeds entered maximum':'Field verify'}</td></tr>`).join('')||'<tr><td colspan="4">No panel cuts calculated.</td></tr>'}</tbody></table></section>`:'';
 const renders=option.views&&images.length?`<section class="page-break"><h2>${option.panels?'3D roof and calculated panel layout':'3D roof views'}</h2><div class="renders">${images.map(image=>`<figure><img src="${image.data}" alt="${escape(image.label)}"><figcaption>${escape(image.label)}</figcaption></figure>`).join('')}</div></section>`:'';
 return `<!doctype html><html><head><meta charset="utf-8"><title>${escape(title)} — ${REPORT_APP}</title><style>@page{size:letter;margin:.55in}*{box-sizing:border-box}body{font:12px/1.45 Arial,sans-serif;color:#173043;margin:0}${REPORT_HEADER_CSS}.meta{float:right;text-align:right;margin-left:12px;max-width:40%;overflow-wrap:anywhere}.customer{clear:both}tr{break-inside:avoid}h2,h3{break-after:avoid}h1{font-size:25px;margin:0 0 4px}h2{font-size:17px;color:#0b6688;border-bottom:1px solid #acd6e5;padding-bottom:5px;margin:22px 0 10px}h3{font-size:13px;margin:16px 0 6px}.customer{display:grid;grid-template-columns:1fr 1fr;gap:20px}.customer p{margin:3px 0}.cards{display:grid;grid-template-columns:repeat(4,1fr);gap:8px}.cards div{border:1px solid #b8d2dd;background:#f2f8fa;padding:9px}.cards span{display:block;color:#587587;font-size:10px;text-transform:uppercase}.cards b{font-size:14px;overflow-wrap:anywhere}.costs,.totals{break-inside:avoid}table{width:100%;border-collapse:collapse;margin-top:8px}th,td{padding:7px;border-bottom:1px solid #c9dce4;text-align:left}th{background:#e7f4f8;color:#164e67}.money{text-align:right}.totals{width:290px;margin:10px 0 0 auto}.totals div{display:flex;justify-content:space-between;padding:5px}.totals .grand{font-size:16px;font-weight:bold;border-top:2px solid #1aaed9}.renders{display:grid;grid-template-columns:1fr 1fr;gap:12px}.renders figure{margin:0;border:1px solid #b7cfda;padding:6px;break-inside:avoid}.renders img{display:block;width:100%;background:#0a2032}.renders figcaption{text-align:center;font-weight:bold;padding:5px}.notice{margin-top:25px;padding:10px;border-left:4px solid #d49a1f;background:#fff7df;font-size:10px}.notes{white-space:pre-wrap}.page-break{break-before:page}@media print{.page-break{break-before:page}.renders img{max-height:1.92in;object-fit:contain}.notice{break-inside:avoid;margin-top:12px}}</style></head><body>${reportFrame(logo,`<div class="meta"><b>${escape(state.quote.number?'Quote '+state.quote.number:'Customer estimate')}</b><br>${escape(date)}${state.quote.validUntil?`<br>Valid through ${escape(state.quote.validUntil)}`:''}</div><h1>${escape(title)}</h1><p>${escape(address)}</p><div class="customer"><div><h2>Prepared for</h2><p><b>${escape(state.customer.name||'Customer')}</b></p><p>${escape(state.customer.company)}</p><p>${escape(state.customer.phone)}</p><p>${escape(state.customer.email)}</p></div><div><h2>Roof system</h2><p><b>${escape(materialName(getPanelProfile(state.settings.profileId,'roof'),state.settings,state.materials.panelType))}</b></p><p>${escape(state.materials.gauge)} · ${escape(state.settings.width)}″ coverage</p><p>Selected color: <span style="display:inline-block;width:10px;height:10px;background:${escape(state.settings.color)};border:1px solid #666"></span> ${escape(state.settings.color)}</p></div></div>${measurements}<section><h2>Estimate</h2>${costSummary}<table><thead><tr><th>Item</th><th>Quantity / basis</th><th class="money">Amount</th></tr></thead><tbody>${estimateRows}</tbody></table><div class="totals"><div><span>Subtotal</span><b>${money(totals.subtotal)}</b></div><div><span>Tax (${number(state.quote.taxRate,2)}%)</span><b>${money(totals.tax)}</b></div><div class="grand"><span>Total</span><b>${money(totals.total)}</b></div></div>${costBasis}${costNotes}</section>${materials}${option.material?wallMaterials(state)+trimMaterials(state):''}${renders}${state.quote.notes?`<section><h2>Notes</h2><div class="notes">${escape(state.quote.notes)}</div></section>`:''}<p class="notice"><b>Estimate notice:</b> Aerial measurements, panel quantities, cut lengths, trim totals, and pricing must be verified against field measurements, manufacturer requirements, and fabricator review before ordering. Panel blanks are conservative estimates; offcut nesting and engineered laps are not included.</p>`)}</body></html>`;
}
