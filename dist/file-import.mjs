export const planTypes = '.pdf,application/pdf,.dwg,.rvt,.dxf,.png,.jpg,.jpeg,.webp,.bmp,.gif,.avif,.tif,.tiff,.zip,.gz,.gzip,.zlib,.zz,image/png,image/jpeg,image/webp,image/tiff';

export function planSelection(files) {
  const selected=Array.from(files);
  return selected.length<2 ? selected[0] : {
    sheets:selected, name:selected[0].name, size:selected.reduce((n,file)=>n+file.size,0)
  };
}

// Read just the header to route local files without trusting the filename or MIME type.
export function plannerFileKind(header, size, name, mime) {
  // CFB is shared with other binary document formats. Require the project
  // extension too, then have the reader verify Revit streams inside the worker.
  if (/\.rvt$/i.test(name)&&[208,207,17,224,161,177,26,225].every((n,i)=>header[i]===n)){
    if(size<512||size>192*1024*1024)throw Error('Choose a complete RVT project up to 192 MB.');
    return 'rvt';
  }
  if (!size || size > 64 * 1024 * 1024) throw Error('Choose a nonempty drawing up to 64 MB or a saved project up to 5 MB.');
  const has = (offset, signature) => signature.every((byte, i) => header[offset + i] === byte);
  if (has(0, [137,80,78,71,13,10,26,10])) return 'png';
  if (has(0, [255,216,255])) return 'jpeg';
  if (has(0, [82,73,70,70]) && has(8, [87,69,66,80])) return 'webp';
  if (has(0,[73,73,42,0]) || has(0,[77,77,0,42])) return 'tiff';
  if (has(0,[66,77])) return 'bmp';
  if (has(0,[71,73,70,56]) && [55,57].includes(header[4]) && header[5]===97) return 'gif';
  if (has(4,[102,116,121,112]) && has(8,[97,118,105,102])) return 'avif';
  if (has(0,[80,75,3,4]) || has(0,[80,75,5,6])) return 'zip';
  if (has(0,[31,139,8])) return 'gzip';
  if (has(0,[55,122,188,175,39,28]) || has(0,[82,97,114,33,26,7]))
    throw Error('Extract the 7z or RAR file first, then select its plan sheets together or save them as a ZIP.');
  if ((header[0]&15)===8 && header[0]<=120 && ((header[0]*256+header[1])%31===0)) return 'zlib';
  const text = String.fromCharCode(...header).replace(/^\xEF\xBB\xBF/, '').trimStart();
  if (/^(?:999[ \t]*\r?\n[^\n]*\n\s*)*0\s+SECTION\b/i.test(text)) return 'dxf';
  if (/^AC10\d\d/.test(text) && size>=64) {
    if(size>32*1024*1024)throw Error('Choose a DWG up to 32 MB.');
    return 'dwg';
  }
  if (/\.(?:dwg|rvt)$/i.test(name))
    throw Error('The native project header is missing or incomplete. Choose the full, unencrypted DWG or RVT file.');
  if (/^(?:AC10\d\d|AutoCAD Binary DXF)/.test(text) || /\.(?:dgn|ifc|dwf|skp)$/i.test(name))
    throw Error('Export the floor, roof and elevation views as a dimensioned PDF or ASCII DXF.');
  if (has(4,[102,116,121,112])) throw Error('Convert HEIC or unsupported image formats to JPEG or PNG first.');
  if (!text.startsWith('{') && (/^%PDF-\d+\.\d+/.test(text) ||
      ((/\.pdf$/i.test(name) || mime === 'application/pdf') && /%PDF-\d+\.\d+/.test(text)))) return 'pdf';
  if (text.startsWith('{') || /\.json$/i.test(name) || mime === 'application/json') {
    if (size > 5e6) throw Error('The saved project exceeds the 5 MB limit.');
    return 'project';
  }
  throw Error('Choose PDF, DWG, RVT, ASCII DXF, TIFF, PNG, JPEG, WebP, BMP, GIF, AVIF, ZIP, gzip, zlib or a saved roof project (.json).');
}
