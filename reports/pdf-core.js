// PDF content is drawn directly from the current model. This module never posts any project data.
let printLibPending;
async function loadWriter(){
 if(!printLibPending)printLibPending=(async()=>{
  const path=document.getElementById('shareBar')?'writer.bin':'share/writer.bin';
  const response=await fetch(path,{credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',signal:AbortSignal.timeout(30000)});
  if(!response.ok)throw Error('PDF writer unavailable.');
  const buf=await response.arrayBuffer();
  if(!buf.byteLength||buf.byteLength>2000000)throw Error('Invalid PDF writer.');
  const js=await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const url=URL.createObjectURL(new Blob([js],{type:'text/javascript'}));
  try{return (await import(url)).default}finally{URL.revokeObjectURL(url)}
 })().catch(error=>{printLibPending=null;throw error});
 return printLibPending;
}

async function buildProjectFile(input,mode,includePlans,progress){
 const {state,edges}=input;
 const {summarize,FT}=use('geometry');
 const {quoteTotals,REPORT_TYPES,REPORT_APP,REPORT_TAGLINE,reportLogoData}=use('report');
 const {panelSchedule}=use('panel-cut-list');
 const opt=mode==='cuts'?REPORT_TYPES.material:REPORT_TYPES[mode]||REPORT_TYPES.full;
 const summary=summarize(state.faces,state.origin,state.settings);
 const schedule=panelSchedule(state,summary);
 const {roof,wall,layout,total}=schedule;
 const trim=use('roof-trim').roofTrimLayout(state);
 const quote=mode==='cuts'?null:quoteTotals(state,summary,edges);
 const title=state.quote.projectName.trim()||'Roof project';
 if(!total)throw new Error('Add roof or wall panels before creating the report.');
 progress('Preparing the report…');
 const lib=await loadWriter();
 const doc=await lib.PDFDocument.create();
 // One image resource for every generated page. Appended drawings stay untouched.
 const logo=await doc.embedPng(await reportLogoData());
 const mark=logo.scaleToFit(50,31);
 let editable=false;
 if(mode==='full'){
  // A sanitized copy keeps the report useful without publishing the workspace.
  try{
   const model=use('portable-model').portableModel(state);
   const data=new TextEncoder().encode(JSON.stringify(model));
   await doc.attach(data,'roof-planner-model.json',{mimeType:'application/json',description:'Editable model for '+REPORT_APP});
   editable=true;
  }catch{ /* Still deliver the printable report and flag the missing attachment. */ }
 }
 const reg=await doc.embedFont(lib.StandardFonts.Helvetica),heavy=await doc.embedFont(lib.StandardFonts.HelveticaBold);
 doc.setTitle(title+' | '+REPORT_APP);doc.setAuthor(REPORT_APP);
 doc.setSubject(REPORT_TAGLINE);
 doc.setProducer(REPORT_APP);doc.setCreator(REPORT_APP);
 const date=new Date().toLocaleDateString('en-US',{year:'numeric',month:'long',day:'numeric'});
 const C={ink:'#102d40',navy:'#092337',teal:'#006d77',muted:'#466276',faint:'#edf5f7',rule:'#ccdde2',white:'#ffffff',alert:'#a04513',cyan:'#51d5ee'};
 const rgb=hex=>{
  const n=parseInt(hex.slice(1),16);
  return lib.rgb((n>>16)/255,((n>>8)&255)/255,(n&255)/255);
 };
 const num=(v,d=1)=>Number(v).toLocaleString('en-US',{minimumFractionDigits:d,maximumFractionDigits:d});
 const feet=v=>{const i=Math.round(v*12);return Math.floor(i/12)+"' "+i%12+'"';};
 const inch=v=>String(Number(v.toFixed(3)));
 const money=v=>Number(v).toLocaleString('en-US',{style:'currency',currency:'USD'});
 const win=new Set(reg.getCharacterSet());
 const safe=value=>Array.from(String(value??'').replace(/[‐‑‒–—−]/g,'-').replace(/[′‘’]/g,"'").replace(/[″“”]/g,'"').replace(/\s/g,' '),c=>win.has(c.codePointAt(0))?c:'?').join('');
 let sheet;
 function txt(value,x,top,size=10,opts={}){
  let text=safe(value),font=opts.bold?heavy:reg;
  if(!text)return;
  const measure=()=>font.widthOfTextAtSize(text,size);
  if(opts.maxWidth&&measure()>opts.maxWidth){
   size=Math.max(Math.min(size,7.8),size*opts.maxWidth/measure());
   if(measure()>opts.maxWidth){while(text.length&&measure()>opts.maxWidth-8)text=text.slice(0,-1);text+='...';}
  }
  const start=x-(opts.align==='center'?measure()/2:opts.align==='right'?measure():0);
  sheet.drawText(text,{x:start,y:792-top-size*.82,size,font,color:rgb(opts.color||C.ink)});
 }
 function rect(x,y,w,h,fill){sheet.drawRectangle({x,y:792-y-h,width:w,height:h,color:rgb(fill)});}
 function line(x1,y1,x2,y2,color=C.rule,width=1){sheet.drawLine({start:{x:x1,y:792-y1},end:{x:x2,y:792-y2},color:rgb(color),thickness:width});}
 function polygon(points,fill,stroke,width=.7){
  if(points.length<3)return;
  const path=points.map(([x,y],i)=>(i?'L':'M')+x.toFixed(3)+' '+y.toFixed(3)).join(' ')+' Z';
  sheet.drawSvgPath(path,{x:0,y:792,...(fill?{color:rgb(fill)}:{}),...(stroke?{borderColor:rgb(stroke),borderWidth:width}:{})});
 }
 function linesFor(value,w,size,bold){
  const out=[],font=bold?heavy:reg;
  for(const part of String(value).split(/\r?\n/)){
   let line='';
   for(let word of safe(part).split(' ')){
    if(!word)continue;
    if(line&&font.widthOfTextAtSize(line+' '+word,size)>w){out.push(line);line='';}
    if(font.widthOfTextAtSize(word,size)>w){
     let run='';
     for(const char of word){if(font.widthOfTextAtSize(run+char,size)>w){out.push(run);run='';}run+=char;}
     word=run;
    }
    line+=(line?' ':'')+word;
   }
   if(line)out.push(line);
  }
  return out;
 }
 function wrap(text,x,y,width,size=10,opts={}){
  for(const row of linesFor(text,width,size,opts.bold)){txt(row,x,y,size,opts);y+=size*1.35;}
  return y;
 }
 const labels=[];
 function page(category,name){
  sheet=doc.addPage([612,792]);labels.push(category);
  rect(0,0,612,5,C.teal);
  sheet.drawImage(logo,{x:40,y:792-9-mark.height,...mark});
  txt(REPORT_APP,98,12,13,{color:C.teal,bold:true});
  txt(String(category).toUpperCase(),572,15.28,9,{bold:true,color:C.muted,align:'right',maxWidth:300});
  txt(REPORT_TAGLINE,98,29,8.6,{color:C.muted});
  line(40,44,572,44);
  txt(name,40,58,25,{bold:true,maxWidth:530});
  return sheet;
 }
 const ctx={page,txt,rect,line,polygon,wrap,feet,num,C};
 const tag=(text,x,y)=>txt(text,x,y,9,{bold:true,color:C.teal});
 const body=(text,x,y,maxWidth=530)=>txt(text,x,y,10,{maxWidth,color:C.ink});
 function row(y,values,widths,{head=false,shade=false,h=21,right=[],emphasis=[],strong=[]}={}){
  if(head||shade)rect(40,y,532,h,head?C.navy:C.faint);
  let x=40;
  values.forEach((v,i)=>{
   const r=right.includes(i);
   txt(v,r?x+widths[i]-7:x+7,y+(h-9.6)/2,head?8.7:9.45,{maxWidth:widths[i]-14,bold:head||strong.includes(i),color:head?C.white:emphasis.includes(i)?C.alert:C.ink,align:r?'right':'left'});
   x+=widths[i];
  });
  return y+h;
 }
 const imageAt=(img,x,y,w,h)=>sheet.drawImage(img,{x,y:792-y-h,width:w,height:h});
 const images=[];
 if(opt.views){
  progress('Rendering the building from five angles…');
  const photos=await captureProjectViews(state,summary);
  if(photos.length!==5)throw Error('Could not render all model views.');
  for(const data of photos)images.push(await doc.embedJpg(data));
 }
 const scheduleName=mode==='full'?'Project report':opt.label;
 let cover;
 const totalFeet=s=>s.surfaces.reduce((n,v)=>n+v.groups.reduce((s,g)=>s+g.inches*g.qty,0),0)/12;
 const material=s=>[s.name,s.pan,s.gauge].filter(Boolean).join('  /  ');
 function coverPage(){
  cover=page(scheduleName,title);
  const brief=state.address||'Roofing and siding';
  txt(brief,40,94,11,{color:C.muted,maxWidth:360});
  txt(date,572,94,10,{align:'right',color:C.muted});
  if(images.length)imageAt(images[0],40,120,532,280);
  else if(summary.count)drawPlan(40,120,532,280,false);
  else{
   rect(40,120,532,280,C.faint);
   txt(wall.qty+' wall panels',306,210,26,{align:'center',bold:true});
   txt(num(layout.area)+' sq ft of net siding',306,250,14,{align:'center'});
  }
  rect(40,400,532,72,C.navy);
  [['TOTAL PANELS',total],['ROOF & CANOPIES',roof.qty],['WALL SIDING',wall.qty]].forEach(([label,n],i)=>{
   const x=56+i*177;
   txt(label,x,415,8.8,{color:C.cyan,bold:true});txt(num(n,0),x,432,23,{color:C.white,bold:true});
   if(i)line(x-16,414,x-16,457,'#31566a');
  });
  let y=497;
  for(const s of [roof,wall]){
   if(!s.qty)continue;
   rect(40,y,5,41,s.color||C.teal);
   tag(s.kind==='wall'?'WALLS':'ROOF',57,y+2);
   txt(material(s),125,y,12,{bold:true,maxWidth:443});
   const swatch=s.finish==='Custom color'?'Custom '+s.color:s.finish||s.color;
   txt(s.settings.width+'" coverage'+(s.settings.offsetInches?'   /   Shift '+s.settings.offsetInches+'"':'')+'   /   '+swatch+'   /   '+num(totalFeet(s),1)+' linear ft',125,y+21,10.5,{color:C.muted,maxWidth:445});
   y+=57;
  }
  line(40,616,572,616);
  tag('PROJECT GUIDE',40,631);
  if(quote.rows.length)txt('Estimate total   '+money(quote.total),572,629,11,{bold:true,align:'right',color:C.teal,maxWidth:330});
  const stepped=state.building?.parts?.some(p=>p.stepped);
  wrap(layout.masonryArea?'Exterior estimate. '+num(layout.masonryArea,1)+' sq ft of masonry excluded from siding. Check wall transitions, roof returns, porch heights, openings and infill before ordering.':stepped?'Exterior estimate. Verify returns, porch heights, openings and infill. No masonry is deducted. Confirm wall finishes and product specifications before ordering.':'Planning estimate. Verify opening locations, roof dimensions, allowances and trim with the installer and fabricator before ordering.',40,704,530,9.6,{color:C.muted});
  if(editable)txt('Open this PDF in '+REPORT_APP+' to edit the included model and panel settings.',40,732,9.5,{color:C.teal,bold:true,maxWidth:530});
 }
 function viewPage(){
  page('Model views','Exterior perspectives');
  const views=['South  /  Front','North  /  Rear','West  /  Left side','East  /  Right side'];
  for(let i=0;i<4;i++){
   const x=40+((i%2)*272),y=105+Math.floor(i/2)*183;
   imageAt(images[i+1],x,y,260,144.44);txt(views[i],x,y+153,10.5,{bold:true});
  }
  tag('SURFACE MEASUREMENTS',40,488);
  let y=508;
  const w=[154,120,118,140],right=[1,2,3];
  y=row(y,['Material','Surface (sq ft)','Blanks (sq ft)','Longest blank'],w,{head:true,right,h:24});
  for(const [i,s] of [roof,wall].entries()){
   const lengths=s.surfaces.flatMap(r=>r.groups.map(g=>g.inches/12));
   y=row(y,[i?'Net siding':'Sloped roof',num(i?layout.area:summary.surface),num(i?layout.orderArea:summary.orderArea),feet(lengths.reduce((m,v)=>Math.max(m,v),0))],w,{right,shade:i===0,h:26});
  }
  line(40,y,572,y);
  y=wrap((layout.masonryArea?num(layout.masonryArea,1)+' sq ft of masonry excluded. ':'')+'Net siding excludes openings. Blanks start at the floor or above masonry. Roof blanks include slope and end allowance.',40,y+14,532,10.2,{color:C.muted});
  y=wrap('Model views are illustrative. Surface colors vary with lighting, and the drawings govern details omitted from the 3D model.',40,y+12,532,10.2,{color:C.muted});
  const warnings=[summary.oversize?summary.oversize+' roof panels':'',layout.oversize?layout.oversize+' wall panels':''].filter(Boolean);
  if(warnings.length)wrap(warnings.join(' and ')+' exceed the current length limits. Review before ordering.',40,y+10,532,10,{color:C.alert,bold:true});
 }
 function drawPlan(x,y,w,h,markers=true){
  const all=summary.rows.flatMap(r=>r.points);
  if(!all.length)return;
  rect(x,y,w,h,'#f1f6f8');
  const xs=all.map(p=>p.x),ys=all.map(p=>p.y);
  const loX=Math.min(...xs),hiX=Math.max(...xs),loY=Math.min(...ys),hiY=Math.max(...ys);
  const scale=Math.min((w-44)/(hiX-loX),(h-30)/(hiY-loY));
  const xy=p=>[x+w/2+scale*(p.x-(loX+hiX)/2),y+h/2-scale*(p.y-(loY+hiY)/2)];
  const rows=summary.rows.map((r,i)=>({r,i})).sort((a,b)=>b.r.flat-a.r.flat);
  for(const {r,i} of rows){
   const points=r.points.map(xy);
   polygon(points,r.face.independent?'#c8e8e3':'#c9dce6',C.navy,.9);
   for(const p of r.panels)polygon(p.polygon.map(xy),null,r.face.independent?'#6caaa3':'#86aabd',.42);
   polygon(points,null,C.navy,.9);
  }
  for(const chase of schedule.chimneys||[])polygon(chase.footprint.map(xy),'#d69256',C.navy,.85);
  if(markers)for(const {r,i} of rows){
   const points=r.points.map(xy),cx=points.reduce((a,p)=>a+p[0],0)/points.length,cy=points.reduce((a,p)=>a+p[1],0)/points.length;
   sheet.drawCircle({x:cx,y:792-cy,size:8.2,color:rgb(C.navy)});
   txt(i+1,cx,cy-3.4,8.4,{color:C.white,align:'center',bold:true});
  }
  txt('N',x+w-15,y+10,9,{bold:true,align:'center'});line(x+w-15,y+24,x+w-15,y+41,C.ink,1.4);
  polygon([[x+w-15,y+21],[x+w-18,y+28],[x+w-12,y+28]],C.ink);
 }
 function roofPlan(){
  if(!summary.rows.length)return;
  page('Roof layout','Roof plan and dimensions');
  drawPlan(40,102,532,307);
  txt('Plan view   /   Panel runs shown by line direction   /   Dimensions in feet and inches'+(schedule.chimneys?'   /   Orange = chimney':''),40,418,9.4,{color:C.muted});
  let y=446;
  const widths=[26,162,73,69,61,86,55],right=[2,3,4,5,6];
  const head=()=>row(y,['ID','Roof plane','Across','Run','Pitch','Area (sq ft)','Qty'],widths,{head:true,right});
  y=head();
  for(const [i,r] of summary.rows.entries()){
   if(y>694){page('Roof layout','Roof dimensions, continued');y=102;y=head();}
   const span=k=>(Math.max(...r.uv.map(v=>v[k]))-Math.min(...r.uv.map(v=>v[k])))/FT;
   y=row(y,[i+1,r.face.name,feet(span('x')),feet(span('y')),r.face.pitch+'/12',num(r.surface/FT**2),r.panels.length],widths,{shade:i%2===0,right,strong:[0,6]});
  }
  if(y>643){page('Roof layout','Roof totals');y=102;}
  line(40,y,572,y);
  txt('Plan area  '+num(summary.flat)+' sq ft     /     Sloped area  '+num(summary.surface)+' sq ft     /     '+num(summary.surface/100,2)+' squares',40,y+12,10.6,{bold:true,maxWidth:531});
  wrap('Across and run are horizontal spans across and along the slope. Area follows the pitch. Lower planes that extend under another roof are counted in full.',40,y+34,530,10,{color:C.muted});
 }

 function drawOrders(){
  if(!roof.qty)return;
  const widths=[180,82,83,56,46,85],right=[2,3,4];
  function start(){
   page('Cut list','Roof and canopy panels');
   txt(material(roof),40,105,12,{bold:true,maxWidth:530});
   body(roof.settings.width+'" coverage    /    '+roof.settings.maxLength+' ft limit    /    '+roof.settings.allowance+'" end allowance    /    '+roof.qty+' total panels'+(roof.settings.offsetInches?'   /   Shift '+roof.settings.offsetInches+'"':''),40,127);
   return row(153,['Plane','Panels','Order length','Inches','Qty','Check'],widths,{head:true,right,h:25});
  }
  let y=start(),i=0;
  for(const r of roof.surfaces)for(const g of r.groups){
   const showEdges=r.edgeNote&&g===r.groups[0];
   if(y>(showEdges?670:690))y=start();
   if(showEdges){
    txt('Edge strips   /   '+r.edgeNote.replaceAll('″','"'),40,y+3,9.2,{color:C.muted,maxWidth:530});
    y+=17;
   }
   const check=g.chimney?(g.oversize?'Over / ':'')+'Chimney '+g.chimney:g.oversize?'Over limit':'Within limit';
   y=row(y,[r.name,g.numbers,feet(g.inches/12),g.inches,g.qty,check],widths,{h:23,shade:i++%2===0,right,strong:[4],emphasis:g.oversize||g.chimney?[5]:[]});
  }
  if(y>610){page('Cut list','Roof panel totals');y=100;}
  line(40,y,572,y);
  txt('Total roof blanks',40,y+12,11,{bold:true});txt(num(totalFeet(roof))+' linear ft   /   '+num(summary.orderArea)+' sq ft',572,y+12,11,{bold:true,align:'right'});
  y=wrap('Order lengths use each strip’s longest downslope run and round up to whole inches. '+(schedule.matched?'Required lengths within 1 inch on a single surface can share the longer order length. ':'')+'No offcut reuse or engineered laps are assumed.',40,y+37,528,10,{color:C.muted})+18;
  if(schedule.chimneys)y=wrap('Chimney crossings use full blanks. Check field cuts, flashing and clearances before cutting.',40,y,528,10,{color:C.alert})+14;
  const edgeRows=Object.entries(edges).filter(([k,n])=>n>0);
  if(edgeRows.length){
   if(y+edgeRows.length*20+90>735){page('Cut list','Roof edge measurements');y=100;}
   tag('ROOF EDGE MEASUREMENTS',40,y);
   y=row(y+19,['Edge type','Linear feet','Length'],[244,124,164],{head:true,right:[1,2]});
   for(const [i,[type,n]] of edgeRows.entries())y=row(y,[type,num(n,2),feet(n)],[244,124,164],{right:[1,2],shade:i%2===0,h:20});
   y=wrap('Shared edges count once. Edge lengths are not trim order quantities.'+(edges.Unlabeled?' Confirm the unlabeled edges before ordering.':''),40,y+9,530,9.8,{color:C.muted})+15;
  }
  if(y<650&&wall.qty){
   line(40,y,572,y);tag('SIDING',40,y+14);body(wall.qty+' siding panels are listed by wall. Check the start height on each elevation.',40,y+33);
  }
 }
 function drawNotes(){
  const parts=state.building?.parts||[];
  const notes=[...new Set(parts.flatMap(p=>p.planSource?.notes||[]))];
  const details=trim.totals||[],warnings=trim.warnings||[];
  if(!notes.length&&!details.length&&!warnings.length&&!wall.qty&&!layout.masonryArea)return;
  page('Field review','Materials and field checks');
  let y=102;
  const space=n=>{if(y+n>730){page('Field review','Field checks, continued');y=105;}};
  const section=label=>{space(42);tag(label,40,y);y+=18;};
  function paragraph(s,c=C.ink){
   const lines=linesFor(s,513,10.5,false);space(Math.min(95,lines.length*14+8));
   for(const [i,t] of lines.entries()){
    space(15);
    if(i===0)rect(41,y+3,5,5,c===C.alert?C.alert:C.teal);
    txt(t,56,y,10.5,{color:c});y+=14;
   }
   y+=8;
  }
  if(wall.qty||layout.masonryArea){
   section('WALL PANEL TOTALS');
   const widths=[197,65,89,91,90],right=[1,2,3,4];
   const head=()=>{y=row(y,['Wall','Qty','Net sq ft','Blank sq ft','Linear ft'],widths,{head:true,right});};
   head();
   for(const [i,r] of layout.rows.entries()){
    if(y>694){space(50);head();}
    const lf=r.panels.reduce((n,p)=>n+p.length,0);
    y=row(y,[r.name,r.count,num(r.area),num(lf*wall.settings.width/12),num(lf)],widths,{right,shade:i%2===0});
   }
   space(30);line(40,y,572,y);y=row(y,['All walls',wall.qty,num(layout.area),num(layout.orderArea),num(totalFeet(wall))],widths,{right,strong:[0,1,2,3,4],h:24})+16;
  }
  if(layout.masonryArea){
   section('MASONRY EXCLUDED FROM SIDING');
   paragraph(num(layout.masonryArea,1)+' sq ft net masonry after deducting openings. Verify transitions and concealed areas.');
   for(const r of layout.rows.filter(r=>r.masonryArea))paragraph(r.name+'   /   '+num(r.masonryArea,1)+' sq ft   /   '+(r.finish.height?'up to '+feet(r.finish.height)+' above floor':'entire wall'));
  }
  if(details.length){
   section('TRIM   /   '+trim.settings.stockLength+' FT STOCK');
   const w=[225,85,106,116],right=[1,2,3];
   y=row(y,['Trim','Runs','Linear feet','Stock pieces'],w,{head:true,right});
   for(const [i,t] of details.entries()){space(24);y=row(y,[t.kind,t.runs,num(t.length,2),t.pieces],w,{shade:i%2===0,right});}
   y+=12;
   paragraph('One blank per piece, without offcut reuse. Overlap '+inch(trim.settings.lapInches||0)+' in. Verify lap direction and field cuts.');
  }else paragraph('Trim is not included in these panel quantities. Verify trim locations, hems, laps and allowances separately.');
  for(const w of warnings)paragraph(w,C.alert);
  for(const r of layout.rows)if(r.cutReview)paragraph('Review '+r.name+' before ordering. Check the wall profile and openings.',C.alert);
  if(notes.length){y+=8;section('ORIGINAL IMPORT ASSUMPTIONS   /   CHECK AGAINST CURRENT MODEL');for(const t of notes)paragraph(t);}
  if(y>625)space(110);
  y+=8;line(40,y,572,y);y+=14;
  section('BEFORE ORDERING');
  paragraph('Confirm measurements against the site and current drawings. Have the fabricator verify panel lengths, material availability and installation details. This report is a planning estimate.');
  if(!quote.rows.length&&!quote.notices?.length)paragraph('No pricing has been entered. Quantities exclude costs for materials, labor and taxes.',C.muted);
 }
 function drawTrimCuts(){
  const widths=[172,63,65,56,49,58,69],right=[1,2,3,4,5,6];
  const lap=trim.settings.lapInches||0,stock=trim.settings.stockLength*12;
  function begin(){
   page('Trim cuts','Joint positions and cut lengths');
   txt('INCHES     /     '+inch(stock)+' stock     /     '+inch(lap)+' overlap     /     '+inch(stock-lap)+' seam spacing',40,98,10,{bold:true,maxWidth:532});
   wrap('Measure from the hollow start marker in Move trim. The first cut includes the lap under the next piece. Full is the number of full stock pieces between the first and last cuts. Verify laps and field cuts.',40,118,530,9.5,{color:C.muted});
   return row(155,['Run','Length','Pieces','First cut','Full','Last cut','First seam'],widths,{head:true,right,h:22});
  }
  let y=begin();
  for(const [i,m] of trim.segments.entries()){
   if(y>681)y=begin();
   const s=m.stock;
   y=row(y,[m.label,inch(m.length*12),m.pieces,inch(s.first),s.full,s.last?inch(s.last):'-',s.firstSeam?inch(s.firstSeam):'-'],widths,{right,shade:i%2===0,h:20});
   txt(m.detail,47,y+2,8.4,{color:C.muted,maxWidth:517});
   y+=16;
  }
  if(y>682)y=begin();
  txt('Total stock pieces   /   '+trim.totals.reduce((total,r)=>total+r.pieces,0)+'     ·     No offcut reuse',40,y+12,10.5,{bold:true,maxWidth:532});
 }
 function drawStripDetails(){
  // Fitted end heights and the opening intersections use the same inch coordinates as the wall sheets.
  for(const r of layout.rows){
   const groups=[];
   for(const p of r.panels){
    const rows=[];
    for(const c of p.cutouts){
     rows.push([c.kind,inch(c.xInches),inch(c.xInches+c.widthInches),inch(c.yInches),inch(c.headLeftInches),inch(c.headRightInches)]);
    }
    if(!rows.length)rows.push(['None','-','-','-','-','-']);
    groups.push({p,rows});
   }
   if(!groups.length)continue;
   // Keep each strip together, balancing the rows across the minimum sheet count.
   function pack(capacity){
    const pages=[];
    let current=[],used=0;
    for(const g of groups){
     for(let j=0;j<g.rows.length;j+=36){
      const batch=g.rows.slice(j,j+36);
      if(used+batch.length>capacity&&current.length){pages.push(current);current=[];used=0;}
      current.push({...g,rows:batch});used+=batch.length;
     }
    }
    if(current.length)pages.push(current);
    return pages;
   }
   let layouts=pack(36);
   if(layouts.length>1){
    for(let size=35;size>0;size--){
     const trial=pack(size);
     if(trial.length>layouts.length)break;
     layouts=trial;
    }
   }
   for(const [i,list] of layouts.entries()){
    page('Wall cut details',r.name);
    const first=list[0].p.stripNumber,last=list.at(-1).p.stripNumber;
    tag((first===last?'STRIP '+first:'STRIPS '+first+'-'+last)+'    /    ALL DIMENSIONS IN INCHES'+(list[0].p.gridStartFeet<0?'    /    TRIM '+inch(-12*list[0].p.gridStartFeet)+' LEFT OF #1':''),40,101);
    txt('Sheet '+(i+1)+' of '+layouts.length,572,101,9,{align:'right',color:C.muted});
    wrap(r.finish?.height?'Siding starts at the top of masonry, '+feet(r.finish.height)+' above the floor. Measure all heights from this base and X offsets from the left edge of the strip.':r.infill?'Start at the low corner of each strip. Top and base heights at left and right are measured from that corner. Check the sloped lower cut and flashing clearance on site.':'Measure from the lower left of each installed strip. X is the offset from the left edge. Sill and head are heights above the base. L and R identify the two ends of the strip or opening.',40,119,532,9.6,{color:C.muted});
    const widths=[39,44,57,57,87,44,44,44,58,58],right=[1,2,3,5,6,7,8,9];
    const lineHeight=Math.min(20,518/list.reduce((sum,g)=>sum+g.rows.length,0));
    const fields=r.infill?['Cut','X left','X right','Low','Base L','Base R']:['Opening','X left','X right','Sill','Head L','Head R'];
    let y=row(154,['Strip','Width','Top L','Top R',...fields],widths,{head:true,right,h:20});
    for(const [j,g] of list.entries()){
     const p=g.p,left=inch(p.profilePoints[0].y),rightTop=inch(p.profilePoints.at(-1).y);
     for(const [index,values] of g.rows.entries()){
      const leading=index===0?[p.stripNumber,inch(p.installedWidthInches),left,rightTop]:['','','',''];
      y=row(y,[...leading,...values],widths,{right,shade:j%2===0,strong:[0],h:lineHeight,emphasis:p.oversize||p.cutReview?[0]:[]});
     }
    }
    line(40,y,572,y);
    wrap('Top heights describe the fitted panel. Use the wall elevation for order lengths. Verify each opening, profile change and angled cut on site before cutting.',40,y+9,530,9.2,{color:C.muted});
   }
  }
 }
 function drawQuote(){
  const right=[2],widths=[176,232,124],{rows,notices=[],categories}=quote;
  let y;
  function start(heading){
   page('Estimate',heading);
   y=102;
  }
  function head(){
   y=row(y,['Item','Quantity × unit price','Amount (USD)'],widths,{head:true,right,h:22});
  }
  start(state.quote.number?'Quote '+state.quote.number:'Project estimate');
  const details=[state.customer.company,state.customer.name,state.customer.email,state.customer.phone].filter(Boolean).join('  /  ');
  const dates=[state.quote.date,state.quote.validUntil?'Valid through '+state.quote.validUntil:''].filter(Boolean).join('  /  ');
  for(const value of [title,details,state.address,dates].filter(Boolean))y=wrap(value,40,y,531,10.6)+4;
  y+=8;
  if(rows.length){
   // Use the same rounded category amounts as the calculator. A missing
   // group means there are no priced rows, not a quote for free materials.
   rect(40,y,532,50,C.faint);
   for(const [i,[key,label]] of [['roof','ROOF PANELS'],['wall','WALL PANELS'],['trim','TRIM & FLASHING'],['extras','ADDITIONAL ITEMS']].entries()){
    const x=40+133*i,priced=rows.some(r=>r.category===key);
    if(i)line(x,y+8,x,y+42);
    tag(label,x+10,y+9);
    txt(priced?money(categories[key]):'Not priced',x+10,y+25,priced?13:10,{bold:priced,color:priced?C.ink:C.muted,maxWidth:113});
   }
   y+=62;
   head();
   for(const [i,q] of rows.entries()){
    const columns=[q.description,q.detail].map((s,j)=>linesFor(s,widths[j]-14,9.45,false));
    const h=10+12*Math.max(1,...columns.map(c=>c.length));
    if(y+h>730){start('Estimate, continued');head();}
    if(i%2===0)rect(40,y,532,h,C.faint);
    for(const [j,lines] of columns.entries()){
     for(const [k,value] of lines.entries())txt(value,47+j*widths[0],y+6+12*k,9.45);
    }
    txt(money(q.amount),565,y+6,9.45,{align:'right',maxWidth:widths[2]-14});
    y+=h;
   }
   if(y+110>730)start('Estimate totals');
   line(40,y,572,y);
   y+=8;
   const how='Only listed items are priced. Calculations use unrounded quantities. Trim lengths use the run or edge shown. Stock counts include the selected overlap. Verify measurements, rates and material requirements before ordering.';
   const bottom=wrap(how,40,y+3,270,9.6,{color:C.muted});
   for(const [label,value] of [['Subtotal',quote.subtotal],['Tax ('+state.quote.taxRate+'%)',quote.tax]]){
    txt(label,328,y+5,10);
    txt(money(value),565,y+5,10,{align:'right',maxWidth:122});
    y+=22;
   }
   rect(321,y,251,29,C.navy);
   txt('Total',328,y+8,12,{bold:true,color:C.white});
   txt(money(quote.total),565,y+8,12,{bold:true,color:C.white,align:'right',maxWidth:170});
   y=Math.max(bottom,y+29)+15;
  }else{
   y=wrap(notices.length?'No priced items have matching quantities.':'No pricing has been entered.',40,y,530,11)+14;
  }
  function messages(label,values,color){
   if(!values.length)return;
   if(y+36>730)start('Estimate, continued');
   tag(label,40,y);y+=18;
   for(const value of values){
    if(y+14>730)start('Estimate, continued');
    txt(value,40,y,10,{color});y+=14;
   }
   y+=12;
  }
  messages('PRICING CHECKS',notices.flatMap(n=>linesFor(n,531,10,false)),C.alert);
  messages('NOTES',linesFor(state.quote.notes,531,10,false),C.ink);
 }
 progress('Laying out measurements and cut lists…');
 const index=[];
 function section(name,draw){
  const start=doc.getPageCount()+1;draw();
  const end=doc.getPageCount();if(end>=start)index.push([name,start,end]);
 }
 if(mode==='cuts'){
  drawOrders();
  if(wall.qty||layout.masonryArea)drawWallPages(ctx,schedule);
  if(wall.qty)drawStripDetails();
  if(trim.segments.length)drawTrimCuts();
 }else{
  if(mode!=='quote')section('Overview',()=>{coverPage();if(images.length)viewPage();});
  // Put the estimate before the detailed takeoff, even for long projects.
  const quoteDetails=state.quote.notes||state.quote.number||Object.values(state.customer).some(Boolean);
  if(mode==='quote'||quote.rows.length||quote.notices?.length||(mode==='full'&&quoteDetails))section('Estimate',drawQuote);
  if(opt.measurements)section('Roof plan',roofPlan);
  if(opt.material){
   section('Order quantities',()=>{drawOrders();drawNotes();});
   if(wall.qty||layout.masonryArea)section('Wall elevations',()=>drawWallPages(ctx,schedule));
   if(wall.qty&&opt.panels)section('Strip details',drawStripDetails);
   if(trim.segments.length)section('Trim cuts',drawTrimCuts);
  }
 }
 const reportPages=doc.getPages();
 if(includePlans){
  progress('Adding the original blueprint sheets…');
  const plans=await lib.PDFDocument.load(await input.readSheets(),{updateMetadata:false});
  const pages=await doc.copyPages(plans,plans.getPageIndices());
  section('Source drawings',()=>{for(const p of pages)doc.addPage(p);});
 }
 if(cover){
  sheet=cover;
  index.forEach(([name,start,end],i)=>{
   const col=i%3,x=40+col*180,y=650+Math.floor(i/3)*19;
   txt(name,x,y,9.5,{bold:true,maxWidth:121});
   txt(start===end?String(start):start+'-'+end,x+154,y,9.5,{color:C.teal,align:'right',bold:true});
  });
 }
 const n=doc.getPageCount();
 reportPages.forEach((p,i)=>{
  sheet=p;
  line(40,749,572,749,C.rule);
  txt(title,40,761,8.6,{bold:true,maxWidth:196});
  txt(REPORT_APP,306,761,8.6,{align:'center',color:C.muted});
  txt('Page '+(i+1)+' of '+n,572,761,8.6,{align:'right',color:C.muted});
 });
 progress('Saving '+n+' pages…');
 const bytes=await doc.save({objectsPerTick:110});
 return {bytes,n,editable};
}
