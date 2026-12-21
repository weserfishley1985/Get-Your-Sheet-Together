import {trimTypes,trimDimensions,readTrimSettings,roofTrimLayout} from './roof-trim.mjs';
export function setupRoofTrimControls({getState,currentEdge,applyOverhang,checkpoint,render,showDialog,viewTrim,moveTrim}){
 const $=id=>document.getElementById(id),button=document.createElement('button');button.id='addRoofOverhang';button.className='full';button.textContent='Add eave / rake overhang';$('edgeEditor').append(button);
 button.onclick=()=>{const edge=currentEdge();if(!edge)return;showDialog('Add roof overhang','<p class="source">Adds horizontal distance to the selected exterior Eave or Rake, preserving the pitched roof surface and wall positions. Connected collinear rake edges extend together.</p><label>Additional overhang (inches)<input id="overhangInches" type="number" min="0.125" max="48" step="0.125" value="12"></label><button id="applyRoofOverhang" class="primary full">Extend selected roof edge</button><p id="overhangFeedback" role="status"></p>');$('applyRoofOverhang').onclick=()=>{try{applyOverhang(edge,+$('overhangInches').value);$('dialog').close()}catch(error){$('overhangFeedback').textContent=error.message}}};
 const section=document.createElement('section');
 section.className='report-controls';
 section.innerHTML='<h2>Building trim</h2><button id="roofTrimSetup" class="full">Choose trim &amp; quantities</button>';
 $('panelSettings').after(section);
 const types={
  ridgeCap:'Ridge caps on adjoining roof planes',casing:'Casing around doors, garage doors and windows',
  eave:'Eave trim',rake:'Rake trim',fascia:'Fascia on eaves and rakes'
 };
 const ids={ridgeCap:'enableRidgeCap',casing:'enableCasing',eave:'enableEaveTrim',rake:'enableRakeTrim',fascia:'enableFasciaTrim'};
 function open(){
  const current=readTrimSettings(getState().trim||{});
  const choices=trimTypes.map(([key])=>'<label class="check"><input type="checkbox" id="'+ids[key]+'"> '+types[key]+'</label>').join('');
  const sizes=trimDimensions.map(([key,label,min,max])=>'<label>'+label+'<input type="number" id="trim-'+key+'" min="'+min+'" max="'+max+'" step="any" inputmode="decimal"></label>').join('');
  showDialog('Building trim','<div id="trimForm"><fieldset class="trim-options"><legend>Apply to this building</legend>'+choices+'<button type="button" id="selectAllTrim">Select all trim</button></fieldset>'+
    '<div class="form-grid">'+sizes+'<label>Overlap at joints (in)<input type="number" id="trimLap" min="0" max="24" step="any" inputmode="decimal"></label><label>Trim color<input id="trimColor" type="color"></label></div>'+
    '<h3>Material quantities</h3><div id="trimTotals" aria-live="polite"></div>'+
    '<p class="source">Close, aligned windows share a head and sill. Check fitted jamb widths between windows before cutting. The next piece covers the overlap. Stock is counted per piece with no offcut reuse. Verify field cuts and lap direction.</p>'+
    (moveTrim?'<button type="button" id="applyMoveTrim" class="full">Apply &amp; move seams</button>':'')+
    '<button id="applyRoofTrim" class="primary full">Apply trim &amp; view in 3D</button></div>');
  for(const [key] of trimTypes)$(ids[key]).checked=current[key];
  for(const [key] of trimDimensions)$('trim-'+key).value=current[key];
  $('trimColor').value=current.color;
  $('trimLap').value=current.lapInches||0;
  const form=$('trimForm'),totals=$('trimTotals');
  function values(){
   const raw={...current,color:$('trimColor').value,lapInches:$('trimLap').valueAsNumber};
   for(const [key] of trimTypes)raw[key]=$(ids[key]).checked;
   for(const [key,,,,option] of trimDimensions){
    const input=$('trim-'+key);
    input.disabled=Boolean(option&&!raw[option]);
    if(!input.disabled)raw[key]=input.value;
   }
   return readTrimSettings(raw);
  }
  function update(){
   try{
    const draft=values(),layout=roofTrimLayout({...getState(),trim:draft});
    totals.replaceChildren();
    if(layout.totals.length){
     const table=document.createElement('table');
     const header=table.createTHead().insertRow();
     for(const label of ['Trim','Linear ft','Stock pieces']){const cell=document.createElement('th');cell.textContent=label;header.append(cell);}
     const body=table.createTBody();
     for(const row of layout.totals){
      const tr=body.insertRow();
      for(const value of [row.kind,row.length.toFixed(2),String(row.pieces)])tr.insertCell().textContent=value;
     }
     totals.append(table);
     const coverage=[];
     if(draft.ridgeCap)coverage.push(layout.totals.find(r=>r.kind==='Ridge cap').runs+' ridge cap runs');
     if(draft.casing){
      const windows=(getState().wallOpenings||[]).filter(o=>o.kind==='Window');
      const covered=new Set(layout.segments.filter(m=>m.kind==='Opening casing').flatMap(m=>m.openingIds||[m.openingId]));
      if(windows.length)coverage.push(windows.filter(o=>covered.has(o.id)).length+' of '+windows.length+' windows cased');
     }
     if(coverage.length){
      const summary=document.createElement('p');
      summary.textContent=coverage.join(' · ');
      totals.append(summary);
     }
     if(layout.segments.length){
      const notes=document.createElement('details'),title=document.createElement('summary');
      title.textContent='Run lengths, cuts and seams ('+layout.segments.length+')';notes.append(title);
      const inch=v=>Number(v.toFixed(3))+'″';
      for(const m of layout.segments){
       const p=document.createElement('p'),s=m.stock;
       const cuts=[inch(s.first),s.full?s.full+' × '+inch(draft.stockLength*12):'',s.last?inch(s.last):''].filter(Boolean).join(' + ');
       const seams=m.limited?'See display limit warning':m.seams.length>24?inch(s.firstSeam)+' then every '+inch(s.step):m.seams.map(inch).join(', ');
       p.textContent=m.label+' · '+m.detail+' · '+inch(12*m.length)+' run · Cuts '+cuts+(seams?' · Seams from start '+seams:' · One piece');
       notes.append(p);
      }
      totals.append(notes);
     }
    }else totals.textContent='Select the trim you want to apply.';
    if(layout.warnings.length){
     const notes=document.createElement('details'),title=document.createElement('summary');
     title.textContent=layout.warnings.length+' trim locations need review';notes.append(title);
     for(const message of layout.warnings){const p=document.createElement('p');p.textContent=message;notes.append(p);}
     totals.append(notes);
    }
    if($('applyMoveTrim'))$('applyMoveTrim').disabled=!layout.segments.length;
    $('applyRoofTrim').disabled=false;
    return draft;
   }catch(error){totals.textContent=error.message;if($('applyMoveTrim'))$('applyMoveTrim').disabled=true;$('applyRoofTrim').disabled=true;return null;}
  }
  $('selectAllTrim').onclick=()=>{
   for(const [key] of trimTypes)$(ids[key]).checked=true;
   update();
  };
  form.addEventListener('input',update);update();
  function apply(move){
   const draft=update();if(!draft)return;
   if(JSON.stringify(draft)!==JSON.stringify(getState().trim)){checkpoint();getState().trim=draft;}
   $('dialog').close();
   if(move)moveTrim();
   else{render();viewTrim();}
  }
  $('applyRoofTrim').onclick=()=>apply(false);
  if($('applyMoveTrim'))$('applyMoveTrim').onclick=()=>apply(true);
 }
 $('roofTrimSetup').onclick=open;
 $('trim3d').onclick=open;
}
