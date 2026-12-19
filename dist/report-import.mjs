import {isPlannerReport} from './report.mjs';
import {readPortableModel} from './portable-model.mjs';
import {lookupPrintedReport} from './reviewed-plans.mjs';
import {summarize} from './geometry.mjs';
import {wallPanelLayout} from './wall-panels.mjs';

function printedCount(lines,header){
  // The three metrics share one row of captions and one row of numbers.
  const label=lines.find(item=>item.text===header);
  if(!label)return null;
  const number=lines.find(item=>Math.abs(item.x-label.x)<2 && item.y>label.y && item.y-label.y<46 && /^[0-9,]+$/.test(item.text));
  return number?Number(number.text.replaceAll(',','')):null;
}

export function verifyReportModel(raw,pages){
  const project=readPortableModel(raw);
  const {faces,origin,settings}=project;
  const roof=summarize(faces,origin,settings),walls=wallPanelLayout(project);
  const lines=pages[0].lines;
  if(printedCount(lines,'ROOF & CANOPIES')!==roof.count ||
     printedCount(lines,'WALL SIDING')!==walls.count ||
     printedCount(lines,'TOTAL PANELS')!==roof.count+walls.count){
    throw Error('The model panel counts disagree with this PDF. Use the original drawings or a saved project JSON.');
  }
  return project;
}

export async function readReportModel(doc){
  const first=doc.pages[0]?.lines || [];
  if(!isPlannerReport(first)){
    // A scan can carry a separate editable attachment. Offer it explicitly
    // without implying that its dimensions were verified against the sheets.
    if(doc.pages.every(page=>!page.lines.length)&&doc.modelAttachment){
      try{
        const bytes=await doc.modelAttachment();
        if(bytes)return {project:readPortableModel(bytes),notice:'These scans include an attached model. Check it against the drawings before using quantities.'};
      }catch{ /* Invalid attachments must not prevent reading the scans. */ }
    }
    return null;
  }
  // Never feed cut table rows to the generic door and window parser.
  try {
    const bytes=await doc.modelAttachment();
    const raw=bytes || (await lookupPrintedReport(doc.pages))?.project;
    if(!raw)return {notice:'This older report has no matching editable model. Open the original plan PDF or saved project JSON to build it.'};
    const project=verifyReportModel(raw,doc.pages);
    return {project,notice:bytes?'Editable model included in this PDF.':'Reviewed model matched to the printed schedule. Check any later drawing changes.'};
  }catch{
    return {notice:'The model in this report could not be validated. Open the original drawings or a saved project JSON.'};
  }
}
