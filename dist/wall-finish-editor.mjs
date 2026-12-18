import {getWalls,wallFinishCells} from './walls.mjs';

// Hold edits in the dialog so closing it never changes the estimate.
export function editWallFinishes({state,checkpoint,render,showDialog}){
 const walls=getWalls(state);
 if(!walls.length){showDialog('Wall finishes','<p>Add a wall or import the exterior first.</p>');return;}
 showDialog('Wall finishes',
  '<div id="finishReview"><p>Check each wall against the elevations. Only siding is included in the panel order. Measure a masonry base from the finished floor.</p>'+
  '<div id="finishRows"></div><div class="wf-footer"><span id="finishFeedback" role="status"></span>'+
  '<button class="primary" id="applyFinishes">Apply finishes</button></div></div>');
 const dialog=document.getElementById('dialog'),list=document.getElementById('finishRows');
 const feedback=document.getElementById('finishFeedback');
 const rows=walls.map((wall,i)=>{
   const block=document.createElement('div');
   block.className='wf-row';
   block.innerHTML='<div><strong></strong><small></small></div><select></select>'+
    '<label hidden>Base height (ft)<input type="number" min="0.01" max="200" step="any" inputmode="decimal"></label>';
   const name=block.querySelector('strong'),detail=block.querySelector('small');
   const select=block.querySelector('select'),base=block.querySelector('label'),input=block.querySelector('input');
   name.textContent=wall.name;
   select.setAttribute('aria-label','Finish for '+wall.name);
   input.setAttribute('aria-label','Masonry height in feet for '+wall.name);
   select.add(new Option('Siding','siding'));
   select.add(new Option('Masonry','full'));
   select.add(new Option('Siding over masonry','base'));
   select.value=!wall.finish?'siding':wall.finish.height===null?'full':'base';
   input.value=String(wall.finish?.height??3);
   const value=()=>{
     if(select.value==='siding')return;
     const height=select.value==='full'?null:input.valueAsNumber;
     if(height!==null&&!(height>0&&height<=200))return false;
     return {wallId:wall.id,material:'masonry',height};
   };
   function update(){
     const f=value();
     base.hidden=select.value!=='base';
     input.setAttribute('aria-invalid',String(f===false));
     const label=wall.widthFeet.toFixed(1)+' ft wide';
     if(f===false){detail.textContent='Enter a height above 0 and up to 200 ft.';return;}
     const {masonry,siding}=wallFinishCells({...wall,finish:f});
     const area=cells=>cells.reduce((n,c)=>n+(c.right-c.left)*(c.top-c.bottom),0).toFixed(1);
     detail.textContent=label+' · '+area(siding)+' ft² siding'+(f?' · '+area(masonry)+' ft² masonry':'');
   }
   list.append(block);
   select.onchange=input.oninput=()=>{update();summarize();};
   update();
   return {value,input};
 });
 function summarize(){
   const values=rows.map(r=>r.value());
   const count=values.filter(Boolean).length;
   feedback.textContent=values.includes(false)?'Check the masonry heights.':count+' of '+rows.length+' walls include masonry';
 }
 summarize();
 document.getElementById('applyFinishes').onclick=()=>{
   const invalid=rows.find(r=>r.value()===false);
   if(invalid){invalid.input.focus();return;}
   const next=rows.map(r=>r.value()).filter(Boolean);
   if(JSON.stringify(state.wallFinishes||[])!==JSON.stringify(next)){
     checkpoint();
     state.wallFinishes=next;
     render();
   }
   dialog.close();
 };
 dialog.scrollTop=0;
 list.querySelector('select').focus({preventScroll:true});
}
