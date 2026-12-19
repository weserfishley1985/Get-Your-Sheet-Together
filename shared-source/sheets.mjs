// The shared document stays in this tab. Only the rendering copy goes to PDF.js.
export function setupSheets({getBytes, getReader, fileName, title}) {
  const dialog = document.createElement('dialog');
  dialog.id = 'sheetDialog';
  dialog.setAttribute('aria-labelledby', 'sheetTitle');
  dialog.innerHTML = `
    <div class="sheetRow">
      <h2 id="sheetTitle"></h2>
      <a id="sheetDownload" hidden>Download PDF</a>
      <button id="sheetClose" type="button" autofocus>Close</button>
    </div>
    <div class="sheetRow" id="sheetTools" hidden>
      <div>
        <button id="sheetPrev" type="button" aria-label="Previous sheet">‹</button>
        <select id="sheetPage" aria-label="Choose a sheet"></select>
        <button id="sheetNext" type="button" aria-label="Next sheet">›</button>
      </div>
      <div>
        <button id="sheetMinus" type="button" aria-label="Zoom out">−</button>
        <span id="sheetScale" aria-live="polite"></span>
        <button id="sheetPlus" type="button" aria-label="Zoom in">+</button>
        <button id="sheetFit" type="button">Fit</button>
      </div>
    </div>
    <div id="sheetView" tabindex="0" role="region" aria-label="Blueprint. Zoom with plus or minus, then drag or use arrow keys to pan."></div>
    <div id="sheetMessage" role="status"></div>`;
  document.body.append(dialog);
  const find = id => dialog.querySelector('#sheet' + id);
  const view = find('View'), page = find('Page'), download = find('Download');
  const pointers = new Map();
  let generation = 0, load, pdf, render, canvas, zoom = 1, url;
  find('Title').textContent = title || 'Blueprints';
  download.download = fileName;
  find('Close').onclick = () => dialog.close();
  const trigger = document.getElementById('shareSheets');
  trigger.setAttribute('aria-haspopup', 'dialog');
  trigger.setAttribute('aria-controls', dialog.id);

  function layout(factor, anchor, dx = 0, dy = 0) {
    if (!canvas) return;
    const w = view.clientWidth, h = view.clientHeight;
    const old = canvas.getBoundingClientRect(), box = view.getBoundingClientRect();
    const x = anchor ? anchor.x - box.left : w/2, y = anchor ? anchor.y - box.top : h/2;
    const u = old.width ? (box.left + x - old.left) / old.width : .5;
    const v = old.height ? (box.top + y - old.top) / old.height : .5;
    zoom = Math.min(12, Math.max(1, factor));
    const scale = zoom * Math.min((w-12)/canvas.width, (h-12)/canvas.height);
    canvas.style.width = canvas.width * scale + 'px';
    canvas.style.height = canvas.height * scale + 'px';
    view.scrollLeft = u * canvas.offsetWidth - x - dx;
    view.scrollTop = v * canvas.offsetHeight - y - dy;
    find('Scale').textContent = Math.round(zoom * 100) + '%';
    find('Minus').disabled = zoom === 1;
    find('Plus').disabled = zoom === 12;
    view.classList.toggle('zoomed', zoom > 1);
  }
  new ResizeObserver(() => { if (dialog.open) layout(zoom); }).observe(view);
  find('Plus').onclick = () => layout(zoom * 1.5);
  find('Minus').onclick = () => layout(zoom / 1.5);
  find('Fit').onclick = () => layout(1);
  view.onpointerdown = e => {
    if (!canvas || e.button !== 0 || e.target !== canvas || pointers.size >= 2) return;
    view.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, e);
  };
  view.onlostpointercapture = e => pointers.delete(e.pointerId);
  view.onpointermove = e => {
    const old = pointers.get(e.pointerId);
    if (!old) return;
    const dx = e.clientX - old.clientX, dy = e.clientY - old.clientY;
    const other = [...pointers.values()].find(p => p.pointerId !== e.pointerId);
    if (other) {
      const distance = p => Math.max(1, Math.hypot(p.clientX-other.clientX, p.clientY-other.clientY));
      const center = {x:(old.clientX+other.clientX)/2, y:(old.clientY+other.clientY)/2};
      layout(zoom * distance(e)/distance(old), center, dx/2, dy/2);
    } else {
      view.scrollLeft -= dx;
      view.scrollTop -= dy;
    }
    pointers.set(e.pointerId, e);
  };
  dialog.onkeydown = e => {
    e.stopPropagation(); // Avoid triggering planner shortcuts under the dialog.
    if (e.ctrlKey || e.metaKey || e.altKey || e.target === page) return;
    const control = ({'+':'Plus', '=':'Plus', '-':'Minus', '0':'Fit', PageDown:'Next', PageUp:'Prev'})[e.key];
    if (control) { e.preventDefault(); find(control).click(); }
  };

  async function show(number) {
    if (!pdf || number < 1 || number > pdf.numPages) return;
    const ticket = ++generation;
    render?.cancel();
    canvas = null;
    view.replaceChildren();
    page.value = String(number);
    find('Prev').disabled = number === 1;
    find('Next').disabled = number === pdf.numPages;
    find('Message').textContent = 'Loading sheet ' + number + '…';
    try {
      const sheet = await pdf.getPage(number);
      if (ticket !== generation) return;
      const full = sheet.getViewport({scale:1});
      // Bound the backing canvas on phones. Zoom and pan reuse this raster.
      const scale = Math.min(3840/Math.max(full.width,full.height), Math.sqrt(9600000/(full.width*full.height)));
      const viewport = sheet.getViewport({scale});
      const next = document.createElement('canvas');
      next.width = Math.ceil(viewport.width);
      next.height = Math.ceil(viewport.height);
      next.setAttribute('role', 'img');
      next.setAttribute('aria-label', page.selectedOptions[0].text);
      render = sheet.render({canvas:next, viewport, background:'#fff'});
      await render.promise;
      if (ticket !== generation) return;
      sheet.cleanup();
      canvas = next;
      view.append(canvas);
      layout(1);
      find('Message').textContent = 'Zoom in to read details. Drag the sheet to pan.';
    } catch {
      if (ticket === generation) find('Message').textContent = 'This sheet could not display. Download the PDF to view it.';
    }
  }
  page.onchange = () => show(Number(page.value));
  find('Prev').onclick = () => show(Number(page.value)-1);
  find('Next').onclick = () => show(Number(page.value)+1);
  trigger.onclick = async () => {
    const ticket = ++generation;
    dialog.showModal();
    find('Message').textContent = 'Opening blueprints…';
    try {
      const bytes = await getBytes();
      if (ticket !== generation) return;
      url = URL.createObjectURL(new Blob([bytes], {type:'application/pdf'}));
      download.href = url;
      download.hidden = false;
      const reader = await getReader();
      if (ticket !== generation) return;
      load = reader.getDocument({data:new Uint8Array(bytes), isEvalSupported:false, enableXfa:false, useSystemFonts:true, wasmUrl:new URL('./',location.href).href, useWorkerFetch:false});
      const documentPDF = await load.promise;
      if (ticket !== generation) return;
      pdf = documentPDF;
      page.replaceChildren();
      for (let n=1; n<=pdf.numPages; n++) page.add(new Option('Sheet ' + n + ' of ' + pdf.numPages, n));
      find('Tools').hidden = false;
      show(1);
    } catch {
      if (ticket === generation) find('Message').textContent = url
        ? 'Preview unavailable. Download the PDF to view the original sheets.'
        : 'The blueprints could not open. Close this window and try again.';
    }
  };
  dialog.onclose = () => {
    ++generation;
    pointers.clear();
    render?.cancel();
    load?.destroy().catch(() => {});
    if (url) URL.revokeObjectURL(url);
    url = render = pdf = load = canvas = null;
    download.removeAttribute('href');
    download.hidden = find('Tools').hidden = true;
    view.replaceChildren();
  };
}
