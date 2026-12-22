import {scanRoofSheets,scanDimensions,outlineFromCanvas} from './scan-building.mjs';
import {planTypes,planSelection} from './file-import.mjs';
import {readPlanSet} from './plan-set.mjs';
import {readScanLabels} from './plan-ocr.mjs';
import {readPlanPdf} from './plan-reader.mjs';
import {readReportModel} from './report-import.mjs';
import {lookupDrawingCopy} from './reviewed-plans.mjs';
import {analyzeBlueprint} from './auto-building.mjs';
import {detectElevationOpenings} from './plan-contours.mjs';

const kinds=['Door','Window','Garage door'];
const sides=['South','East','North','West'];
const startCorners={South:'southwest',East:'southeast',North:'northeast',West:'northwest'};
const numericFields=['offset','width','height','sill'];
function el(tag,text,cls) {
  const element=document.createElement(tag);
  if(text!==undefined) element.textContent=text;
  if(cls) element.className=cls;
  return element;
}
function button(text,click) {
  const b=el('button',text);
  b.type='button';
  b.addEventListener('click',click);
  return b;
}
function field(container,title,type,options=[]) {
  const label=el('label',title);
  const input=el(options.length?'select':'input');
  if(options.length) {
    for(const [value,text] of [['','Choose…'],...options.map(option=>Array.isArray(option)?option:[option,option])]) {
      const opt=el('option',text); opt.value=value; input.append(opt);
    }
  } else {
    input.type=type;
    if(type==='number') {input.step='any';input.min='0';input.inputMode='decimal';}
  }
  label.append(input);
  container.append(label);
  return input;
}

export function setupPlanImport({onBuild,canStart,toast,findReviewed,routeFile,onOpenExample}) {
  const anchor=document.querySelector('#addPart');
  if(!anchor || document.querySelector('#importBuildingPlan')) return;
  const openButton=button('Import building plans',()=>{
    if(canStart?.()===false)return;
    reset();mode='review';modeHelp(mode);dialog.showModal();
  });
  openButton.id='importBuildingPlan';
  anchor.after(openButton);
  const pdfPicker=el('input');
  pdfPicker.type='file';pdfPicker.accept=planTypes;pdfPicker.multiple=true;pdfPicker.hidden=true;
  pdfPicker.addEventListener('change',()=>{
    const selected=planSelection(pdfPicker.files);pdfPicker.value='';
    if(selected)void routeFile(selected,'build');
  });
  const fromPlans=button('Build from plans',()=>{if(canStart?.()!==false)pdfPicker.click();});
  fromPlans.id='buildFromPdf';
  const hint=el('small','PDF · DWG · RVT · DXF · ZIP');
  hint.style.cssText='display:block;font-size:.72rem;font-weight:500;line-height:1.4';
  const refsHint=el('small','Select linked files together');
  refsHint.style.cssText='display:block;font-size:.7rem;font-weight:500;line-height:1.3;white-space:normal';
  fromPlans.append(hint,refsHint);
  fromPlans.style.display='block';
  fromPlans.title='Choose the host and its linked DWG or RVT files together, or select PDF, DXF, images or a ZIP. Undo restores the previous project.';
  const compact=matchMedia('(max-width:880px)');
  function positionAction(){
    const actions=document.querySelector('.header-actions');
    if(compact.matches&&actions) actions.prepend(fromPlans);
    else anchor.parentElement.prepend(fromPlans);
  }
  positionAction();compact.addEventListener('change',positionAction);
  document.body.append(pdfPicker);
  const style=el('style',".pi-dialog{box-sizing:border-box;width:min(1120px,96vw);max-width:96vw;max-height:92vh;padding:0;overflow:auto;background:#10283c;color:#edf5fb;border:1px solid #47718c;border-radius:12px}\n.pi-dialog [hidden]{display:none!important}.pi-dialog::backdrop{background:#061321bd}.pi-dialog h2,.pi-dialog h3{margin:0;color:#f4fbff}\n.pi-dialog>header{position:static;display:flex;align-items:center;justify-content:space-between;gap:12px;padding:14px 18px;background:#0d2234;height:auto;min-height:0;border-bottom:1px solid #335369}\n.pi-body{display:grid;grid-template-columns:minmax(0,1.12fr) minmax(0,1fr);gap:20px;padding:18px}\n.pi-body section{min-width:0}.pi-body section>*,.pi-body details>*{margin:0 0 12px}\n.pi-dialog label{display:block;margin:0;color:#c9dfec;font-size:13px;line-height:1.4}\n.pi-dialog button,.pi-dialog select,.pi-dialog input{font:inherit;box-sizing:border-box}\n.pi-dialog input:not([type=checkbox]),.pi-dialog select{margin-top:3px;padding:7px;min-height:38px;width:100%;color:#f0f8ff;background:#112738;border:1px solid #527082;border-radius:5px}\n.pi-dialog button,.pi-dialog summary{cursor:pointer}.pi-dialog button{min-height:38px;white-space:normal}\n.pi-dialog button:disabled{opacity:.55;cursor:default}\n.pi-dialog :focus-visible{outline:3px solid #5be3ff;outline-offset:2px}\n.pi-fields{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:9px}.pi-opening-fields{grid-template-columns:repeat(3,minmax(0,1fr))}\n.pi-help,.pi-ref,.pi-status,.pi-error{line-height:1.4;overflow-wrap:anywhere}.pi-help,.pi-ref{font-size:12px;color:#b6cddc}\n.pi-ref{color:#a0def2}.pi-status{color:#a9f0e5}.pi-error{color:#ffd1ab}\n.pi-links{background:#0c2030;border:1px solid #385f77;border-radius:8px;padding:12px;overflow-wrap:anywhere}.pi-links .pi-fields{margin-bottom:12px}.pi-links ul{max-height:160px;overflow:auto}.pi-dialog ul{padding-left:19px}.pi-dialog li{font-size:13px;margin:5px 0}\n.pi-dialog summary{font-weight:650;color:#a9edff;padding:6px 0}.pi-actions{display:flex;gap:6px;flex-wrap:wrap}\n.pi-scroll{max-width:100%;overflow:auto;margin:6px 0}\n.pi-sheet{width:100%;position:relative;line-height:0;background:#fff}\n.pi-large .pi-sheet{width:1100px}.pi-sheet canvas{width:100%;height:auto;display:block;max-width:none}\n.pi-sheet svg{position:absolute;inset:0;width:100%;height:100%;pointer-events:none}\n.pi-rows{display:grid;gap:8px}.pi-rows fieldset{margin:0;min-width:0;padding:10px;border:1px solid #39596f;border-radius:6px}\n.pi-dialog .pi-use{display:inline-flex;gap:5px;align-items:center}.pi-dialog .pi-check{display:flex;gap:8px;align-items:flex-start;padding:10px 0}\n.pi-dialog input[type=checkbox]{width:18px;height:18px;flex-shrink:0;accent-color:#47cbf0}\n@media(max-width:760px){.pi-body{grid-template-columns:minmax(0,1fr);padding:12px}.pi-dialog{max-height:94dvh}.pi-dialog>header{padding:10px}.pi-dialog button{min-height:44px}}\n@media(max-width:410px){.pi-opening-fields{grid-template-columns:repeat(2,minmax(0,1fr))}}");document.head.append(style);
  const dialog=el('dialog',undefined,'pi-dialog');
  dialog.setAttribute('aria-labelledby','pi-title');
  const head=el('header'),heading=el('h2','Import building plans');heading.id='pi-title';
  head.append(heading,button('Close',()=>dialog.close()));
  const body=el('div',undefined,'pi-body'), source=el('section'), review=el('section');
  const file=field(source,'Plan file','file');
  file.accept=planTypes;file.multiple=true;
  const changeFile=button('Choose another file',()=>file.click());
  source.append(changeFile);
  const helper=el('p',undefined,'pi-help');source.append(helper);
  function modeHelp(mode){
    heading.textContent=mode==='build'?'Build from plans':'Import building plans';
    helper.textContent=mode==='build'?
      'The planner reads the sheets in this browser and creates an editable exterior draft. It skips saved models. Undo restores the previous project.':
      'Choose the original drawings or a complete project PDF for review.';
    helper.textContent+=' Select the main drawing and its linked files together. Choose up to 8 native files (DWG up to 32 MB each, RVT up to 192 MB each, 256 MB total). PDF, DXF, image and compressed sets support up to 32 files and 64 MB unpacked. Check link placement and sizes before ordering.';
  }
  const status=el('p',undefined,'pi-status');status.setAttribute('role','status');source.append(status);
  const linkPanel=el('section',undefined,'pi-links');
  source.append(linkPanel);
  function showLinks(input,kind,action,pages){
    const files=pages.map(p=>p.revit||p.dwg).filter(Boolean);
    const refs=files.flatMap(f=>f.references||[]);
    const placements=files.flatMap(f=>f.placements||[]);
    if(!refs.length&&!placements.length)return;
    linkPanel.hidden=false;
    const caption=el('h3','Linked drawings');
    linkPanel.append(caption);
    const list=el('ul');
    const states=new Map([['cycle','circular link skipped'],['ambiguous','duplicate names · choose one'],['overlay','nested overlay skipped'],['failed','could not read'],['unsupported','unsupported placement']]);
    for(const item of refs){
      const row=el('li',(item.from?item.from+' → ':'')+item.name+' · '+(states.get(item.status)||item.status)+(item.file&&item.file!==item.name?' ('+item.file+')':''));
      if(!['loaded','already included','overlay'].includes(item.status))row.className='pi-error';
      list.append(row);
    }
    if(refs.length)linkPanel.append(list);
    if(refs.some(r=>['missing','failed','ambiguous'].includes(r.status))){
      linkPanel.append(el('p','Add the missing file or reselect the host and its drawings together. The app only reads files you select.','pi-help'));
      const extra=el('input');extra.type='file';extra.multiple=true;extra.accept='.dwg,.rvt,.zip';extra.hidden=true;
      extra.addEventListener('change',()=>{
        if(extra.files.length)void routeFile(planSelection([...(input.sheets||[input]),...extra.files]),action);
      });
      linkPanel.append(button('Add reference files',()=>extra.click()),extra);
    }
    const host=placements.find(p=>p.root);
    if(!host||placements.length<2)return;
    linkPanel.append(el('p','Main file · '+host.name,'pi-help'));
    if(host.context)linkPanel.append(el('p',host.context,'pi-help'));
    linkPanel.append(el('p','Teal shows linked geometry. Dark lines show the main exterior and gray lines show reference details. Check the preview before building.','pi-help'));
    const rows=[];
    for(const p of placements.filter(p=>!p.root)){
      const label=el('label',undefined,'pi-check'),box=el('input');
      box.type='checkbox';box.checked=p.enabled;
      label.append(box,document.createTextNode(p.name+(p.repeated&&p.instanceId?' · Instance '+p.instanceId:'')+(p.unmatched?' · No matching link':'')));
      const fields=el('div',undefined,'pi-fields');
      const row={...p,box,fields:{}};
      const state=p.verified?'Auto-aligned':p.method==='geometry'?'Estimated alignment · Check fit':p.method==='manual'?'Adjusted':'Check alignment';
      const note=el('p',state+' · '+p.proof+(p.mirrorX?' · Mirrored':''),'pi-help');
      note.style.color=p.verified?'#73e4b3':'#ffd18a';
      for(const [k,title] of [['x','East (ft)'],['y','North (ft)'],['z','Up (ft)'],['angle','Counterclockwise (°)']]){
        const input=field(fields,title,'number');
        input.min=k==='angle'?'-360':'-100000';input.max=k==='angle'?'360':'100000';input.defaultValue=String(Number(p[k].toFixed(6)));input.required=true;
        row.fields[k]=input;
      }
      fields.hidden=!box.checked;
      box.addEventListener('change',()=>{fields.hidden=!box.checked;});
      rows.push(row);linkPanel.append(label,note);
      if(p.context)linkPanel.append(el('p',(p.referenceOnly?'Reference only · ':'')+p.context,'pi-help'));
      linkPanel.append(fields);
    }
    const apply=button('Update link preview',()=>{
      const settings=[];
      for(const {box,fields,index,name,key,method} of rows){
        const entry={index,name,key,enabled:box.checked,manual:['manual','unmatched','unsupported'].includes(method)};
        for(const [key,f] of Object.entries(fields)){
          if(box.checked&&!f.reportValidity())return;
          if(box.checked&&Number(f.value)!==Number(f.defaultValue))entry.manual=true;
          entry[key]=box.checked?Number(f.value):Number(f.defaultValue);
        }
        settings.push(entry);
      }
      void selectFile(input,kind,action,settings);
    });
    linkPanel.oninput=()=>{
      openDraft.disabled=true;reviewReady=false;syncControls();
      setStatus('Update the preview to use the changed link positions.');
    };
    const actions=el('div',undefined,'pi-actions');
    actions.append(apply,button('Restore automatic alignment',()=>void selectFile(input,kind,action)));
    linkPanel.append(actions);
  }
  const localDrawing=el('a','View the original PDF','pi-ref');
  localDrawing.target='_blank';localDrawing.rel='noopener noreferrer';source.append(localDrawing);
  let savedExample=null,drawnDraft=null;
  const openDraft=button('Build this exterior',()=>{
    if(!drawnDraft||!dialog.open)return;
    try{onBuild(drawnDraft);dialog.close('built');}
    catch(error){setStatus('Check the model. '+error.message);}
  });
  const openExample=button('Open saved 3D model',async()=>{
    if(!savedExample)return;
    try{await onOpenExample(savedExample);}
    catch(error){setStatus('The saved model could not be opened. '+error.message);}
  });
  const modelInfo=el('section',undefined,'pi-model');
  const modelTitle=el('strong'),modelCounts=el('p'),modelHelp=el('p',undefined,'pi-help');
  modelInfo.append(modelTitle,modelCounts,openExample,openDraft,modelHelp);
  source.append(modelInfo);
  style.textContent+=' .pi-model{padding:14px;background:#12364b;border-radius:9px;border:1px solid #32708c;overflow-wrap:anywhere}.pi-model strong{font-size:18px;color:#fff}.pi-model p{font-size:13px;line-height:1.45}.pi-model button{width:100%;min-height:44px;background:#55d5fa;color:#062539;font-weight:bold}.pi-model .pi-help{margin:0}.pi-body.pi-report{grid-template-columns:minmax(0,1fr);max-width:780px;margin:auto}.pi-status{overflow-wrap:anywhere}';
  function showModel(project,report=false){
    if(!project||!onOpenExample)return;
    savedExample=project;
    modelTitle.textContent=project.quote?.projectName||'Reviewed building';
    modelCounts.textContent=project.faces.length+' roof planes · '+(project.wallOpenings?.length||0)+' openings';
    modelHelp.textContent=report?'Opens editable geometry and panel settings at a neutral location. Verify measurements before ordering.':'Opens the reviewed model. To change measurements first, use the review form and Add building to project.';
    modelInfo.hidden=false;openExample.hidden=false;
  }
  const preview=el('div'), sheetList=field(preview,'Sheet','text');
  const pagePicker=el('select');sheetList.replaceWith(pagePicker);
  const surface=el('div',undefined,'pi-sheet'), instructions=el('p',undefined,'pi-help');
  const svgNS='http://www.w3.org/2000/svg';
  const overlay=document.createElementNS(svgNS,'svg');
  overlay.setAttribute('aria-hidden','true');overlay.setAttribute('preserveAspectRatio','none');
  surface.tabIndex=0; surface.setAttribute('aria-label','Elevation preview. During calibration use arrow keys and Enter to place a point.');
  preview.append(surface,instructions); source.append(preview);
  const zoom=button('Enlarge preview',()=>{ const enlarged=source.classList.toggle('pi-large');zoom.textContent=enlarged?'Fit preview':'Enlarge preview'; });
  const scroll=el('div',undefined,'pi-scroll');surface.replaceWith(scroll);scroll.append(surface);preview.insertBefore(zoom,scroll);
  let showDetails=true;
  const detailsButton=button('Hide room and fixture details',()=>{
    showDetails=!showDetails;
    detailsButton.textContent=showDetails?'Hide room and fixture details':'Show room and fixture details';
    void showSheet(pageNumber);
  });
  detailsButton.hidden=true;preview.insertBefore(detailsButton,scroll);
  const calibrate=el('details');calibrate.append(el('summary','Find openings on an elevation'));
  calibrate.append(el('p','Use a straight-on exterior elevation. Mark its lower-left wall corner at the floor, then its upper-right wall corner at low-eave height. The wall should fill this rectangle from side to side.','pi-help'));
  const calibrationFields=el('div',undefined,'pi-fields');
  const sideField=field(calibrationFields,'Exterior wall','text',sides);
  const spanField=field(calibrationFields,'Wall span (ft)','number');
  const heightField=field(calibrationFields,'Floor to low eave (ft)','number');
  calibrate.append(calibrationFields);
  const calibrationButtons=el('div',undefined,'pi-actions');
  const pick=button('Mark wall corners',startCalibration),stopPick=button('Cancel marks',cancelCalibration),detect=button('Find openings',detectOpenings);
  calibrationButtons.append(pick,stopPick,detect);calibrate.append(calibrationButtons);preview.append(calibrate);
  const evidence=el('details'),evidenceList=el('ul');evidence.append(el('summary','Drawing notes and references'),evidenceList);source.append(evidence);
  review.append(el('h3','Building measurements'));
  const measurements=el('div',undefined,'pi-fields');review.append(measurements);
  const inputs={
    name:field(measurements,'Building name','text'),
    width:field(measurements,'East–west width (ft)','number'),
    depth:field(measurements,'North–south depth (ft)','number'),
    wallHeight:field(measurements,'Low-eave wall height (ft)','number'),
    roof:field(measurements,'Roof form','text',[['gable','Gable'],['hip','Hip'],['shed','Single slope'],['flat','Flat']]),
    pitch:field(measurements,'Pitch (rise per 12)','number'),
    ridge:field(measurements,'Gable ridge direction','text',[['EW','East–west'],['NS','North–south']]),
    downslope:field(measurements,'Single-slope direction','text',sides)
  };
  const layoutBox=el('section',undefined,'pi-layout');
  const layoutLabel=el('label',undefined,'pi-check'), includeLayout=el('input');
  includeLayout.type='checkbox';
  const layoutTitle=el('strong'), roofDetails=el('details'), roofList=el('ul');
  layoutLabel.append(includeLayout,layoutTitle);
  roofDetails.append(el('summary','Roof dimensions and heights'),roofList);
  layoutBox.append(layoutLabel,roofDetails);
  review.append(layoutBox);
  let shedLayout=null,finishes=[],returnSource=null;
  const overhang=field(measurements,'Uniform overhang (ft)','number');
  const destination=field(review,'Project destination','text',[
    ['append','Add at the current map center'],['new','Start a new project (Undo restores the current project)']
  ]);
  destination.value='append';
  inputs.name.maxLength=46;
  const openingsBox=el('details'), openingsTitle=el('summary');
  openingsBox.append(openingsTitle,el('p','Offsets run from the wall’s start corner to the first jamb. For sloping windows the heights follow the same direction. Dimensions are in feet.','pi-help'));
  const rowsArea=el('div',undefined,'pi-rows'), add=button('Add opening',()=>{appendOpening({kind:'Door'});reviewed.checked=false;});
  const confirmLabel=el('label',undefined,'pi-check'),reviewed=el('input');reviewed.type='checkbox';confirmLabel.append(reviewed,document.createTextNode('I checked the building dimensions, roof form, wall offsets and selected openings against the drawing.'));
  const build=button('Add building to project',commit),formError=el('p',undefined,'pi-error');build.classList.add('primary');formError.setAttribute('role','alert');
  openingsBox.append(rowsArea,add);
  review.append(openingsBox,confirmLabel,el('p','The building will be added at the current map center.','pi-help'),formError,build);
  body.append(source,review);dialog.append(head,body);document.body.append(dialog);

  let activeFile=null,mode='review';
  let generation=0,previewVersion=0,controller=null,doc=null,pageNumber=1;
  let rows=[],notes=[],canvas=null,corners=[],picking=false,cursor=null,reviewReady=false,matched=false,rectangles=[];
  const scanBox=el('section'),scanFields=el('div',undefined,'pi-fields');
  const scanHint=el('p',undefined,'pi-help'),scanSummary=el('p',undefined,'pi-status'),scanError=el('p',undefined,'pi-error');
  scanError.setAttribute('role','alert');
  let scanMode=false,manualTrace=false,scanPoints=[],scanCandidate=null;
  const traceButton=button('Trace corners',()=>{
    manualTrace=true;scanPoints=[];updateScan();surface.focus({preventScroll:true});
  });
  const undoTrace=button('Undo point',()=>{scanPoints.pop();updateScan();});
  const findTrace=button('Auto-trace sheet',()=>{
    if(!canvas)return;
    scanCandidate=outlineFromCanvas(canvas);useTrace();
  });
  const actions=el('div',undefined,'pi-actions');
  actions.append(findTrace,traceButton,undoTrace);
  const scaleField=field(scanFields,'Printed scale','text',[
    ['8','⅛″ = 1 ft'],['4','¼″ = 1 ft'],['5.333333333333333','3/16″ = 1 ft'],
    ['16','1/16″ = 1 ft'],['2','½″ = 1 ft'],['width','Known width']
  ]);
  const scanWidth=field(scanFields,'Full outline width (ft)','number');
  const scanShape=field(scanFields,'Roof estimate','text',[['hip','Hip'],['gable-long','Gable · long ridge'],['gable-short','Gable · short ridge'],['flat','Flat']]);
  const scanPitch=field(scanFields,'Pitch (rise per 12)','number');
  const scanEave=field(scanFields,'Low eave (ft)','number');
  const scanName=field(scanFields,'Project name','text');scanName.maxLength=46;
  const fromScan=button('Build outline in 3D',()=>{
    try{
      if(!canvas||!scanMode||scanPoints.length<3)throw Error('Mark at least three corners on the roof plan.');
      const scan={points:scanPoints,width:Number(scanWidth.value),shape:scanShape.value,pitch:Number(scanPitch.value),eave:Number(scanEave.value),sheet:pageNumber};
      if(!scan.shape||!scanWidth.value)throw Error('Select a scale or enter the full width and choose a roof estimate.');
      onBuild({scan,automatic:true,newProject:true,name:scanName.value.trim(),notes:['Scanned outline with estimated roof planes']});
      dialog.close('built');
    }catch(e){scanError.textContent=e.message;}
  });
  fromScan.classList.add('primary');
  const toggleScan=button('Enter measurements instead',()=>{
    scanMode=!scanMode;review.hidden=scanMode;calibrate.hidden=scanMode;
    scanBox.hidden=!scanMode;
    toggleScan.textContent=scanMode?'Enter measurements instead':'Use scanned outline';
    cancelCalibration();if(scanMode)updateScan();
  });
  scanBox.append(el('h3','Build from a scanned outline'),scanHint,actions,scanFields,scanSummary,
    el('p','Check the highlighted shape and scale. The walls follow this outline. One pitch is used to estimate the roof. Overhangs, dormers and openings need separate review. Undo restores the previous project.','pi-help'),
    scanError,fromScan);
  body.append(scanBox);preview.append(toggleScan);
  function useTrace(){
    manualTrace=false;scanPoints=scanCandidate?.points.slice()||[];
    scaleField.disabled=Boolean(doc?.pages[pageNumber-1]?.raster||doc?.pages[pageNumber-1]?.dxf);
    scaleField.value=scaleField.disabled?'width':'';
    scanWidth.value='';updateScan();
  }
  function updateScan(){
    scanError.textContent=scanSummary.textContent='';
    undoTrace.disabled=!manualTrace||!scanPoints.length;
    fromScan.disabled=!canvas||scanPoints.length<3;
    scanHint.textContent=manualTrace?'Click around the roof perimeter in order. The final side closes automatically.':
      scanPoints.length?'Check the '+scanPoints.length+' corners on sheet '+pageNumber+(scaleField.disabled?'. Enter the full left-to-right width in feet.':'. Select the printed scale or enter the full left-to-right width.'):
      'Choose the roof sheet and trace its corners. No isolated outline was found here.';
    scanPitch.disabled=scanShape.value==='flat';
    if(scanPitch.disabled)scanPitch.value='0';
    const box=scanPoints.length>=3?scanDimensions(scanPoints):null;
    if(scaleField.value&&scaleField.value!=='width'){
      scanWidth.value=box&&canvas?(box.width*doc.pages[pageNumber-1].width/canvas.width/72*Number(scaleField.value)).toFixed(2):'';
    }
    if(box?.width&&Number(scanWidth.value)>0)
      scanSummary.textContent=Number(scanWidth.value).toFixed(2)+' × '+(Number(scanWidth.value)*box.depth/box.width).toFixed(2)+' ft overall';
    drawOverlay();
  }
  scanWidth.addEventListener('input',()=>{scaleField.value='width';});
  scanShape.addEventListener('change',()=>{if(scanShape.value!=='flat'&&scanPitch.value==='0')scanPitch.value='';updateScan();});
  scanFields.addEventListener('input',updateScan);
  scanBox.classList.add('pi-scan');
  style.textContent+='.pi-scan .pi-fields{gap:12px}.pi-scan button.primary{width:100%;min-height:44px}.pi-scan label{min-width:0}.pi-scan input,.pi-scan select{min-width:0}.pi-sheet.is-tracing{cursor:crosshair}';
  function setStatus(message){status.textContent=message;}
  function setProgress(message,token){if(token===generation)setStatus(message);}
  function clearPreview() {
    ++previewVersion;canvas=null;surface.replaceChildren(overlay);corners=[];cursor=null;picking=false;drawOverlay();
  }
  function releaseSource() {
    ++generation;
    controller?.abort();controller=null;
    if(doc) Promise.resolve(doc.destroy()).catch(()=>{});
    doc=null;
    if(localDrawing.hasAttribute('href')) URL.revokeObjectURL(localDrawing.href);
    localDrawing.removeAttribute('href');localDrawing.hidden=true;
    rectangles=[];clearPreview();
  }
  function reset() {
    scanMode=manualTrace=false;scanPoints=[];scanCandidate=null;scanBox.hidden=toggleScan.hidden=true;
    toggleScan.textContent='Enter measurements instead';scanShape.value='hip';scanPitch.value='4';scanPitch.disabled=false;scanEave.value='10';
    drawnDraft=null;openDraft.hidden=true;openDraft.disabled=false;
    linkPanel.hidden=true;linkPanel.replaceChildren();linkPanel.oninput=null;
    releaseSource();activeFile=null;savedExample=null;openExample.hidden=true;rows=[];notes=[];rowsArea.replaceChildren();evidenceList.replaceChildren();pagePicker.replaceChildren();
    file.parentElement.hidden=false;changeFile.hidden=true;
    modelInfo.hidden=true;body.classList.remove('pi-report');calibrate.hidden=false;
    overhang.value='';overhang.parentElement.hidden=true;
    shedLayout=null;finishes=[];returnSource=null;layoutBox.hidden=true;includeLayout.checked=false;
    roofDetails.open=false;roofList.replaceChildren();openingsBox.open=true;
    for(const input of Object.values(inputs)) {input.disabled=false;input.value='';input.title='';input.classList.remove('pi-missing');}
    sideField.value='';spanField.value='';heightField.value='';pageNumber=1;reviewReady=false;matched=false;
    source.classList.remove('pi-large');zoom.textContent='Enlarge preview';
    showDetails=true;detailsButton.hidden=true;detailsButton.textContent='Hide room and fixture details';
    formError.textContent='';reviewed.checked=false;review.hidden=true;preview.hidden=true;evidence.hidden=true;calibrate.open=false;
    evidence.open=false;setStatus('');syncControls();
  }
  function listNotes(list) {
    evidenceList.replaceChildren(...list.map(note=>el('li',String(note))));
    evidence.hidden=!list.length;
  }
  function roofFields() {
    inputs.ridge.parentElement.hidden=inputs.roof.value!=='gable';inputs.downslope.parentElement.hidden=inputs.roof.value!=='shed';
    if(inputs.roof.value==='flat') inputs.pitch.value='0';
    inputs.pitch.readOnly=inputs.roof.value==='flat';
  }
  function openingSummary() {
    const count=rows.filter(row=>row.used.checked).length;
    openingsTitle.textContent='Review openings ('+count+' of '+rows.length+' included)';
  }
  function syncLayout() {
    const active=Boolean(shedLayout && includeLayout.checked);
    for (const [key,input] of Object.entries(inputs)) {
      if (key!=='name') input.disabled=active;
    }
    if (active) {
      for (const [key,value] of Object.entries(shedLayout.measurements)) inputs[key].value=value;
      roofFields();
    }
    roofDetails.hidden=!active;
    reviewed.checked=false;
  }
  includeLayout.addEventListener('change',syncLayout);
  function populate(result,filename) {
    finishes=result.ready?.finishes||[];
    returnSource=result.ready?.returns?.length?result.ready:null;
    destination.value=result.newProject?'new':'append';
    rows=[];rowsArea.replaceChildren();
    const values=result.values||result;
    for(const [key,input] of Object.entries(inputs)) {
      input.value=(key==='roof' ? (values.roof??values.roofType) : values[key])??'';
    }
    overhang.value=values.overhang??result.ready?.roofLayout?.overhang??'';
    overhang.parentElement.hidden=!!result.shedLayout||!!returnSource||overhang.value==='';
    inputs.name.value=(values.name||filename.replace(/\.[^.]+$/,'')).slice(0,46);
    if (result.shedLayout) {
      shedLayout={...result.shedLayout,measurements:{}};
      for(const [key,input] of Object.entries(inputs)) if(key!=='name') shedLayout.measurements[key]=input.value;
      layoutBox.hidden=false;
      includeLayout.checked=true;
      layoutTitle.textContent='Include the '+shedLayout.overhang+' ft main overhang and '+shedLayout.canopies.length+' lower roofs';
      const mainWidth=values.width+2*shedLayout.overhang, mainDepth=values.depth+2*shedLayout.overhang;
      roofList.append(el('li','Main roof · '+mainWidth+' × '+mainDepth+' ft · drains '+values.downslope.toLowerCase()));
      for(const roof of shedLayout.canopies) {
        const posts=roof.posts?.length ? ' · '+roof.posts.length+' posts' : '';
        roofList.append(el('li',roof.name+' · '+(roof.end-roof.start)+' × '+roof.projection+' ft · '+roof.pitch+'/12 · '+roof.eave+' ft low edge'+posts));
      }
      roofList.append(el('li','Each roof is editable in the model. Clear the layout option to start from a simple footprint instead.'));
      syncLayout();
    }
    const references=[];
    for(const [key,src] of Object.entries(result.sources||{})) {
      const input=inputs[key==='roofType'?'roof':key];
      if(input) input.title=String(src);
      references.push(String(src));
    }
    notes=[...new Set([...(result.notes||[]),...references])].slice(0,60);
    listNotes([...new Set([...notes,...references])]);
    for(const row of (result.openings||[]).slice(0,200)) appendOpening(row);
    openingSummary();
    openingsBox.open=!shedLayout;
    evidence.open=Boolean(shedLayout);
    roofFields();reviewed.checked=false;review.hidden=false;reviewReady=true;syncControls();
  }
  async function selectFile(input,kind,action,placements) {
    reset();if(!input)return;
    mode=action;modeHelp(mode);
    const fromSheets=mode==='build';
    activeFile=input;
    file.parentElement.hidden=true;changeFile.hidden=false;
    const token=generation;controller=new AbortController();
    const alive=()=>dialog.open&&token===generation;
    try {
      if(input.size<1 || (kind!=='rvt'&&kind!=='set'&&input.size>64*1024*1024)) throw Error('Select a drawing between 1 byte and 64 MB.');
      const isPdf=kind==='pdf';
      setStatus('Reading the drawing…');
      let reviewedPlan=null;
      if(isPdf && !fromSheets && findReviewed){try{reviewedPlan=await findReviewed(input);}catch{ /* Standard sheet review remains available. */ }}
      if(!alive())return;
      matched=Boolean(reviewedPlan);
      let summary='';
      if(matched){
        populate(reviewedPlan.review,input.name);
        showModel(reviewedPlan.project);
        summary=input.name+' · Reviewed measurements and '+rows.length+' openings are ready to check.';
        setStatus(summary);
      }
      let recovered=null,candidate=null,checkScan=false,scanned=false,scanNotice='';
      {
        try {
          const loaded=isPdf
            ?await readPlanPdf(input,{signal:controller.signal,onProgress:(p,n)=>setProgress((matched?summary+' ':'')+'Reading sheet '+p+' of '+n+'…',token)})
            :await readPlanSet(input,{placements,signal:controller.signal,onProgress:msg=>setProgress(msg,token)});
          if(!alive()){await loaded.destroy();return;}
          doc=loaded;
          showLinks(input,kind,action,doc.pages);
          if(!matched){
            const report=fromSheets||!isPdf?null:await readReportModel(loaded);
            if(!alive())return;
            if(report){
              matched=true;
              body.classList.add('pi-report');calibrate.hidden=true;
              summary=report.notice;setStatus(summary);
              showModel(report.project,true);
            }else{
              const copy=fromSheets||!isPdf?null:await lookupDrawingCopy(input,doc.pages,typeof loadWriter==='function'?loadWriter:null);
              if(!alive())return;
              if(copy){
                matched=true;
                populate(copy.review,input.name);
                showModel(copy.project);
                summary='The drawing content matches a reviewed model. Check for revisions before using it.';
                setStatus(summary);
              }else{
                const options={signal:controller.signal,onProgress:msg=>setProgress(msg,token)};
                recovered=await analyzeBlueprint(loaded,input.name,options);
                if(!alive())return;
                checkScan=!recovered.ready&&!recovered.conflict&&doc.pages.some(p=>!p.dxf&&(p.raster||p.lines.length<8));
                const mixedScan=recovered.ready&&!recovered.ready.network&&!recovered.ready.metal&&doc.pages.some(p=>p.raster||!p.dxf&&!p.lines.length);
                if(checkScan||mixedScan){
                  // Preserve the calibrated scan pipeline before trying slower printed-label OCR.
                  if(checkScan&&doc.pages.length>1&&doc.pages.some(p=>!p.dxf&&!p.raster&&p.lines.length<8)){
                    scanned=true;
                    candidate=await scanRoofSheets(doc,options.signal,options.onProgress);
                  }
                  if(!alive())return;
                  if(!candidate?.exterior){
                    const pages=await readScanLabels(doc,options);
                    if(!alive())return;
                    if(pages.some(p=>p.ocr?.count)){
                      const recognized=await analyzeBlueprint({...doc,pages},input.name,options);
                      if(!alive())return;
                      const warning='Printed labels read from scans. Verify dimensions, roof slopes and opening locations before ordering.';
                      for(const notes of new Set([recognized.notes,recognized.ready?.notes])){
                        if(!notes)continue;
                        if(notes[0]?.startsWith('Automatic draft ·'))notes[1]=warning+' '+(notes[1]||'');
                        else notes.unshift(warning);
                      }
                      recovered=recognized;
                    }
                    if(pages.some(p=>['unavailable','error','timeout','limit'].includes(p.ocr?.status))){
                      scanNotice=' Some sheets could not be read automatically. Check the original floor, roof and elevation sheets.';
                      if(recovered.ready)recovered.ready.notes[1]=(recovered.ready.notes[1]||'')+scanNotice;
                    }
                    if(!scanned&&checkScan&&!recovered.ready&&!recovered.conflict)candidate=await scanRoofSheets(doc,options.signal,options.onProgress);
                  }
                }
                if(!alive())return;
                const nativeReview=doc.pages.some(p=>p.dwg?.reviewOnly);
                if(recovered.ready&&(nativeReview||recovered.ready.revit?.reviewOnly)){
                  const messages=recovered.ready.notes;
                  const check=messages.find(note=>/planes were omitted|could not be measured|could not be read|pitch label differs/i.test(note))||
                    messages.find(note=>/Excluded \d+ measured roof|Roof openings excluded|Smooth mesh surfaces|Curved boundary segments|Circular and elliptical|Multilines use|closed hatch boundaries|Curved roof outlines|Curved walls use|Profiled walls use|Some wall shapes/.test(note));
                  if(check){
                    const i=messages.indexOf(check);
                    if(i>2)messages.splice(i,1);
                    messages[1]=check;
                  }
                  else if(nativeReview)messages[1]='Check the drawing notes for unverified geometry or references before using this draft.';
                }
                if((recovered.ready&&nativeReview)||(mode==='review'&&(recovered.ready?.network||recovered.ready?.metal||recovered.ready?.revit))||recovered.ready?.revit?.reviewOnly){
                  matched=true;drawnDraft=recovered.ready;
                  modelTitle.textContent=drawnDraft.name;
                  modelCounts.textContent=drawnDraft.notes[0]+' · '+drawnDraft.notes[2];
                  modelHelp.textContent=drawnDraft.revit||nativeReview?'Review the measured exterior and any omitted elements below. Building creates a new editable project. Undo restores the current project.':drawnDraft.metal?'Warehouse and office measured from these sheets. Check the cut list and material assignments after building. Undo restores the previous project.':'This multi-pitch layout starts a new project. Edit the surfaces in 3D. Undo restores your current project.';
                  modelInfo.hidden=false;openDraft.hidden=false;calibrate.hidden=true;
                  listNotes([...new Set(drawnDraft.notes)]);evidence.open=true;
                  summary=drawnDraft.notes[1];
                }else if(mode==='review'){
                  recovered.newProject=false;
                  if(recovered.ready)recovered.notes=recovered.notes.filter(note=>!note.startsWith('Automatic draft ·')&&!note.startsWith('Draft defaults'));
                }
                else if(recovered.ready){
                  try{
                    onBuild(recovered.ready);
                    dialog.close('built');return;
                  }catch(error){
                    if(recovered.ready.network||recovered.ready.metal||recovered.ready.revit)throw error;
                    recovered.reason='Check the drawing before building. '+error.message;
                  }
                }
              }
            }
          }
        } catch(err) {
          if(!alive())return;
          if(!reviewedPlan)throw err;
          localDrawing.href=URL.createObjectURL(input.slice(0,input.size,'application/pdf'));
          localDrawing.hidden=false;
          setStatus(summary+' The sheet preview is unavailable. Open the PDF separately to check the drawing.');
        }
      }
      if(!matched){
        const result=recovered||{notes:['Review the dimensions and calibrate a straight-on elevation to locate openings.'],openings:[]};
        populate(result,input.name);
        if(result.reason)for(const field of Object.values(inputs)){
          if(!field.value&&!field.parentElement.hidden)field.classList.add('pi-missing');
        }
      }
      const count=doc?.pages.length||0;
      for(let i=1;i<=count;i++){const page=doc.pages[i-1];const opt=el('option','Sheet '+i+(page.sourceFile?' · '+page.sourceFile+' ('+page.sourcePage+')':''));opt.value=String(i);pagePicker.append(opt);}
      let first=1;
      if(!matched&&doc&&checkScan&&!recovered?.ready&&!recovered.conflict){
        if(!alive())return;
        if(candidate?.exterior){
          const draft={exterior:candidate.exterior,name:inputs.name.value,fileName:input.name,automatic:true,newProject:true,notes:[]};
          if(mode==='review'){
            drawnDraft=draft;
            const {graph,openings,views,posts}=draft.exterior;
            modelTitle.textContent=draft.name;
            modelCounts.textContent=graph.faces.length+' roof planes · '+(openings.length+views.reduce((s,v)=>s+v.upper.length,0))+' opening candidates · '+posts.length+' post candidates';
            modelHelp.textContent='Build the scanned exterior with multiple pitches, or check the outline below for a simpler roof. Undo restores your current project.';
            modelInfo.hidden=false;openDraft.hidden=false;
          }else{
            try{
              onBuild(draft);
              dialog.close('built');return;
            }catch{ /* Keep the scale and manual controls if validation fails. */ }
          }
        }
        scanCandidate=candidate;
        first=scanCandidate?.number||1;
        scanMode=!!candidate?.exterior||!Object.keys(recovered.values||{}).length;
        toggleScan.hidden=false;scanBox.hidden=!scanMode;review.hidden=calibrate.hidden=scanMode;
        toggleScan.textContent=scanMode?'Enter measurements instead':'Use scanned outline';
        scanName.value=inputs.name.value;
        if(scanMode)recovered.reason='Scanned plans · '+count+' sheet'+(count===1?'':'s')+'. Check the outline and scale. Roof shape, pitch and eave height are estimates.'+
          (count>16?' The first 16 sheets were searched. Select any other sheet to trace it.':'');
        recovered.reason=(recovered.reason||'Review these sheets.')+scanNotice;
      }
      pagePicker.value=String(first);preview.hidden=!count;
      if(count)await showSheet(first);
      if(!alive())return;
      if(count && canvas) setStatus(matched?summary:recovered?.reason||'Drawing ready. Check each proposed measurement and opening.');
    } catch(err) {
      if(!alive())return;
      reset();file.value='';setStatus(err.message||'The drawing could not be opened.');
    }
  }
  async function showSheet(number) {
    pageNumber=number;clearPreview();const version=previewVersion;
    fromScan.disabled=true;
    const target=el('canvas');instructions.textContent='';
    try{
      detailsButton.hidden=!doc?.pages[number-1]?.revit?.paths.some(p=>/^(Fixture|Furniture|Room|Other mesh|Railing|Beam|Frame|Column|Stair|Stair flight)$/.test(p.layer));
      if(doc)await doc.renderPage(number,target,toggleScan.hidden?{showDetails}:{maxSide:2000,showDetails});
      else return;
      if(version!==previewVersion)return;
      canvas=target;surface.replaceChildren(canvas,overlay);overlay.setAttribute('viewBox','0 0 '+canvas.width+' '+canvas.height);
      if(!toggleScan.hidden){
        if(number!==scanCandidate?.number)scanCandidate=outlineFromCanvas(canvas);
        useTrace();
      }
      drawOverlay();syncControls();
    }catch(err){if(version===previewVersion)setStatus('The sheet preview could not render. '+err.message);}
  }
  function appendOpening(row) {
    if(rows.length>=200){formError.textContent='Up to 200 openings can be reviewed at once.';return;}
    const box=el('fieldset'),title=el('legend'),used=el('input');used.type='checkbox';used.checked=true;
    const rowNumber=el('span','Opening '+(rows.length+1)+' · ');title.append(rowNumber);
    const toggle=el('label',undefined,'pi-use');toggle.append(used,document.createTextNode('Include'));title.append(toggle);box.append(title);
    const fields=el('div',undefined,'pi-fields pi-opening-fields'), rowInputs={};
    rowInputs.kind=field(fields,'Opening','text',kinds);rowInputs.side=field(fields,'Wall','text',sides);
    for(const key of numericFields) {
      const label=key==='height' && row.endHeight!==undefined ? 'Start height' : key[0].toUpperCase()+key.slice(1);
      rowInputs[key]=field(fields,label+' (ft)','number');
    }
    if(row.endHeight!==undefined) rowInputs.endHeight=field(fields,'End height (ft)','number');
    for(const [key,input] of Object.entries(rowInputs)) input.value=row[key]??'';
    const from=el('p',undefined,'pi-help');
    const entry={used,inputs:rowInputs,box,rowNumber,source:String(row.source||row.tag||'')};
    function showSide(){const corner=startCorners[rowInputs.side.value];from.textContent=corner?'Offset from the '+corner+' wall corner.':'Choose the exterior wall to set the offset origin.';}
    rowInputs.side.addEventListener('change',showSide);showSide();box.append(fields,from);
    if(row.source||row.tag)box.append(el('p',[row.tag,row.source].filter(Boolean).join(' · '),'pi-ref'));
    const remove=button('Remove opening',()=>{rows=rows.filter(r=>r!==entry);box.remove();rows.forEach((r,i)=>r.rowNumber.textContent='Opening '+(i+1)+' · ');reviewed.checked=false;openingSummary();drawOverlay();});
    used.addEventListener('change',openingSummary);
    box.append(remove);rows.push(entry);rowsArea.append(box);openingSummary();
    return entry;
  }
  function syncControls() {
    pick.disabled=!canvas || !sideField.value;stopPick.disabled=!picking && !corners.length;
    detect.disabled=!canvas || corners.length!==2 || !sideField.value || !(Number(spanField.value)>0 && Number(heightField.value)>0);
    build.disabled=!reviewReady;
  }
  function cancelCalibration(){picking=false;corners=[];cursor=null;instructions.textContent='';drawOverlay();syncControls();}
  function startCalibration(){
    if(!canvas||!sideField.value)return;
    picking=true;corners=[];cursor={x:Math.round(canvas.width/2),y:Math.round(canvas.height/2)};
    instructions.textContent='Mark the lower-left wall corner at floor level. Use arrow keys and Enter for keyboard placement.';surface.focus();drawOverlay();syncControls();
  }
  function mark(point) {
    if(!picking || !canvas)return;
    if(corners.length===1 && (point.x-corners[0].x<15 || corners[0].y-point.y<15)){instructions.textContent='Choose the upper-right corner above and to the right of the floor corner.';return;}
    corners.push(point);cursor=point;
    if(corners.length===2){picking=false;instructions.textContent='Check the rectangle, wall span and eave height, then find the openings.';}
    else instructions.textContent='Mark the upper-right wall corner at low-eave height.';
    drawOverlay();syncControls();
  }
  function svgShape(type,attrs) {
    const s=document.createElementNS(svgNS,type);
    for(const [k,v] of Object.entries(attrs))s.setAttribute(k,v);
    overlay.append(s);return s;
  }
  function drawOverlay() {
    surface.classList.toggle('is-tracing',scanMode&&manualTrace);
    overlay.replaceChildren();if(!canvas)return;
    const scale=canvas.width/(surface.clientWidth||600);
    if(scanMode&&scanPoints.length){
      svgShape('polygon',{points:scanPoints.map(p=>p.x+','+p.y).join(' '),stroke:'#0081ac',fill:'#00bad6','fill-opacity':.18,'stroke-width':2*scale});
      for(const p of scanPoints)svgShape('circle',{cx:p.x,cy:p.y,r:2.8*scale,fill:'#ffb62e',stroke:'#182e46','stroke-width':scale});
    }
    const rect=(x,y,w,h,color)=>svgShape('rect',{x,y,width:w,height:h,stroke:color,fill:'none','stroke-width':2*scale});
    for(const item of rectangles) {
      const number=rows.indexOf(item.entry)+1;
      if(!number || !item.entry.used.checked || item.page!==pageNumber)continue;
      const b=item.box;rect(b.x,b.y,b.width,b.height,'#ffad21');
      const t=svgShape('text',{x:b.x+2*scale,y:b.y+13*scale,fill:'#151515',stroke:'white','stroke-width':3*scale,'paint-order':'stroke','font-size':14*scale,'font-weight':'bold'});t.textContent=number;
    }
    if(corners.length===2)rect(corners[0].x,corners[1].y,corners[1].x-corners[0].x,corners[0].y-corners[1].y,'#0097b2');
    for(const c of [...corners,...(picking&&cursor?[cursor]:[])])svgShape('circle',{cx:c.x,cy:c.y,r:4*scale,fill:'#ffad21',stroke:'#10161b','stroke-width':2*scale});
  }
  async function detectOpenings() {
    if(!canvas || corners.length!==2)return;
    try{
      const side=sideField.value,span=Number(spanField.value),height=Number(heightField.value);
      if(!sides.includes(side)||!(span>0&&span<=1000&&height>0&&height<=200))throw Error('Enter a wall span up to 1,000 ft and an eave height up to 200 ft.');
      const x=corners[0].x,y=corners[1].y;
      const width=corners[1].x-x,heightPx=corners[0].y-y,version=previewVersion;
      let base=canvas;
      if(doc && doc.pages[pageNumber-1]?.annotations?.length){
        base=el('canvas'); detect.disabled=true;
        await doc.renderPage(pageNumber,base,{markup:false});
        if(version!==previewVersion || !corners.length || x!==corners[0].x || y!==corners[1]?.y || side!==sideField.value || span!==Number(spanField.value) || height!==Number(heightField.value))return;
      }
      const pixels=base.getContext('2d').getImageData(x,y,width,heightPx);
      const found=detectElevationOpenings(pixels,{side,span,height});
      if(!found.length){instructions.textContent='No rectangular openings were found. Check the marks or add an opening manually.';return;}
      let added=0,duplicates=0;
      for(const opening of found){
        const tolerance=Math.max(0.16,3*span/pixels.width);
        const same=rows.find(r=>r.inputs.side.value===side && r.inputs.offset.value!=='' && r.inputs.width.value!=='' && Math.abs(Number(r.inputs.offset.value)-opening.offset)<=tolerance && Math.abs(Number(r.inputs.width.value)-opening.width)<=tolerance && r.inputs.sill.value!=='' && Math.abs(Number(r.inputs.sill.value)-opening.sill)<=Math.max(tolerance,0.3));
        const absolute={...opening.box,x:opening.box.x+x,y:opening.box.y+y};
        if(same){duplicates++;if(!rectangles.some(item=>item.entry===same&&item.page===pageNumber))rectangles.push({entry:same,box:absolute,page:pageNumber});continue;}
        const item={...opening,source:'Sheet '+pageNumber+' · calibrated '+side.toLowerCase()+' elevation'};
        for(const key of numericFields)item[key]=Math.round(item[key]*1000)/1000;
        const entry=appendOpening(item);
        if(!entry)break;
        rectangles.push({entry,box:absolute,page:pageNumber});added++;
      }
      reviewed.checked=false;drawOverlay();instructions.textContent=added+' new opening candidates. '+duplicates+' already in the list. Check the sizes and positions.';
    }catch(err){instructions.textContent=err.message||'Openings could not be measured from this view.';}finally{syncControls();}
  }
  function commit(){
    if(!dialog.open || !reviewReady || !activeFile)return;
    formError.textContent='';
    try{
      if(!reviewed.checked)throw Error('Check the dimensions and openings, then select the review checkbox.');
      const result={newProject:destination.value==='new',fileName:activeFile.name,notes:[...notes],openings:[],finishes};
      if(!overhang.parentElement.hidden&&overhang.value!==''){
        result.roofLayout={overhang:Number(overhang.value),canopies:[]};
      }
      if(shedLayout && includeLayout.checked) {
        result.shedLayout={overhang:shedLayout.overhang,canopies:shedLayout.canopies};
      }
      for(const [key,input] of Object.entries(inputs)) {
        if(input.type==='number' && !input.value.trim())throw Error('Enter '+input.parentElement.firstChild.textContent+'.');
        result[key]=input.type==='number'?Number(input.value):input.value.trim();
      }
      if(!result.name||!result.roof||result.roof==='gable'&&!result.ridge||result.roof==='shed'&&!result.downslope)throw Error('Complete the building name, roof form and roof direction.');
      for(const [index,row] of rows.entries()){
        if(!row.used.checked)continue;
        const record={};
        for(const [key,input] of Object.entries(row.inputs)){
          if(input.value==='')throw Error('Opening '+(index+1)+' needs '+key+'. Enter it or deselect this opening.');
          record[key]=input.type==='number'?Number(input.value):input.value;
        }
        if(row.source)record.source=row.source;
        result.openings.push(record);
      }
      if(shedLayout && !includeLayout.checked) {
        result.notes=['The simple footprint was selected. Check dimensions and opening positions against the drawing.'];
      }
      if(returnSource){
        if(['roof','width','depth','ridge'].every(k=>result[k]===returnSource[k])){
          result.returns=returnSource.returns;
          result.roofLayout=returnSource.roofLayout;
        }else{
          result.notes=result.notes.filter(s=>!s.includes(' · Return '));
          result.notes.unshift('The roof dimensions changed. Recheck the original gable returns. They were omitted.');
        }
      }
      onBuild(result);
      dialog.close('built');
    }catch(err){formError.textContent=err.message||'The building could not be added.';}
  }
  function selectSide(){
    const key=['North','South'].includes(sideField.value)?'width':'depth';
    spanField.value=inputs[key].value;heightField.value=inputs.wallHeight.value;
    cancelCalibration();
  }
  sideField.addEventListener('change',selectSide);
  calibrationFields.addEventListener('input',syncControls);inputs.roof.addEventListener('change',roofFields);
  file.addEventListener('change',()=>{const selected=planSelection(file.files);file.value='';if(selected)void routeFile(selected,mode);});
  pagePicker.addEventListener('change',()=>showSheet(Number(pagePicker.value)));
  surface.addEventListener('click',event=>{
    if(canvas&&scanMode&&manualTrace){
      if(scanPoints.length>=36){scanError.textContent='Use up to 36 corners.';return;}
      const b=canvas.getBoundingClientRect();
      scanPoints.push({x:(event.clientX-b.left)*canvas.width/b.width,y:(event.clientY-b.top)*canvas.height/b.height});
      updateScan();return;
    }
    if(!canvas||!picking)return;
    const b=canvas.getBoundingClientRect();
    mark({x:Math.max(0,Math.min(canvas.width,Math.round((event.clientX-b.left)*canvas.width/b.width))),y:Math.max(0,Math.min(canvas.height,Math.round((event.clientY-b.top)*canvas.height/b.height)))});
  });
  surface.addEventListener('keydown',event=>{
    if(!picking||!cursor)return;
    const step=event.shiftKey?10:1;
    if(event.key==='Enter'){event.preventDefault();mark({...cursor});return;}
    const delta={ArrowLeft:[-step,0],ArrowRight:[step,0],ArrowUp:[0,-step],ArrowDown:[0,step]}[event.key];
    if(delta){event.preventDefault();cursor={x:Math.max(0,Math.min(canvas.width,cursor.x+delta[0])),y:Math.max(0,Math.min(canvas.height,cursor.y+delta[1]))};drawOverlay();}
  });
  review.addEventListener('input',event=>{if(event.target!==reviewed){event.target.classList.remove('pi-missing');reviewed.checked=false;formError.textContent='';drawOverlay();}});
  dialog.addEventListener('close',()=>{
    if(dialog.open)return;
    const built=dialog.returnValue==='built';
    dialog.returnValue='';
    reset();file.value='';mode='review';modeHelp(mode);
    if(built){
      document.querySelector('#threeView')?.focus({preventScroll:true});
      document.querySelector('.workspace')?.scrollIntoView({block:'nearest'});
    }
  });
  reset();modeHelp(mode);
  return {
    beginSelection(){
      if(!dialog.open)return ()=>true;
      reset();setStatus('Checking selected file…');
      const token=generation;
      return ()=>dialog.open && generation===token;
    },
    openFile(input,kind,action='open'){
      if(canStart?.()===false)return;
      if(!dialog.open)dialog.showModal();
      return selectFile(input,kind,action);
    },
    close(){if(dialog.open)dialog.close();else reset();},
    reportFileError(message){if(!dialog.open)return false;setStatus(message);return true;}
  };
}
