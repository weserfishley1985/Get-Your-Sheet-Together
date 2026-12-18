// Version 1 fingerprints include a fixed 13-byte namespace. Keep these bytes
// stable so existing reviewed files still open after changes to display names.
export function evidenceV1(kind,content=''){
  const namespace=Uint8Array.of(84,97,121,108,111,114,32,77,101,116,97,108,32);
  const suffix=new TextEncoder().encode(kind+' v1\0'+content);
  const input=new Uint8Array(namespace.length+suffix.length);
  input.set(namespace);
  input.set(suffix,namespace.length);
  return input;
}

// Page labels alone cannot prove that the linework or markups are the same.
// Match lossless PDF rewrites only when the embedded artwork also matches.
export async function drawingEvidence(file,pages,lib){
  const bytes=await file.arrayBuffer();
  const pdf=await lib.PDFDocument.load(bytes,{updateMetadata:false,throwOnInvalidObject:true});
  if(pdf.getPageCount()!==pages.length)return null;
  const objects=pdf.context.enumerateIndirectObjects();
  if(objects.length>12000)return null;
  const streams=[];
  const hash=async bytes=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(b=>b.toString(16).padStart(2,'0')).join('');
  for(const [,obj] of objects){
    if(!(obj instanceof lib.PDFRawStream))continue;
    const type=String(obj.dict.get(lib.PDFName.of('Type')));
    if(['/Metadata','/ObjStm','/XRef'].includes(type))continue;
    if(streams.length>=1200)return null;
    streams.push(await hash(obj.getContents()));
  }
  if(streams.length<pages.length)return null;
  const layout=pages.map(p=>[p.width,p.height,p.annotations,p.lines.map(l=>[l.text,Math.round(l.x*10),Math.round(l.y*10),l.axis])]);
  return evidenceV1('reviewed page contents',JSON.stringify([streams.sort(),layout]));
}
