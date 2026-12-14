// The original room controller owns the job, credit checks, item crops and search.
;(() => {
  const web = window.FindziaWeb ??= {};
  const node = (tag,css) => {
    const element = document.createElement(tag);
    element.className = css;
    element.dataset.noI18n = '';
    if (tag === 'button') element.type = 'button';
    return element;
  };
  function icon(path) {
    return '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="'+path+'"/></svg>';
  }
  const sketches = [
    'M3 21V4h18v17M3 17h18M6 17v-5h12v5M7 12V8h10v4M5 17l-2 4m16-4 2 4M12 4v2',
    'M3 20V5h18v15M3 17h18M6 17v-4h12v4M8 13V9h8v4M6 9V5M18 9V5M5 20h14',
    'M3 20V4h18v16M3 16h18M7 4v12M17 4v12M10 16v-5h4v5M4 8h3m10 0h3M5 20h14'
  ];
  function board(parent) {
    const wrap = node('section','app-workboard');
    const photo = node('div','app-scan');
    const img = node('img','');
    img.alt = '';
    photo.append(img);
    for(let i=0;i<4;i++) photo.append(node('i',''));
    const status = node('div','app-stage');
    const glyph = node('span','');
    const caption = node('strong','');
    status.append(glyph,caption);
    const slots = node('div','app-slots');
    slots.setAttribute('aria-hidden','true');
    for(const path of sketches) {
      const placeholder = node('div','');
      placeholder.innerHTML = icon(path);
      slots.append(placeholder);
    }
    wrap.append(photo,status,slots);
    parent.prepend(wrap);
    wrap.hidden = true;
    return function show(on,src,stage,text) {
      wrap.hidden = !on;
      parent.toggleAttribute('data-app-working',on);
      if (!on) {img.removeAttribute('src');return;}
      if (img.getAttribute('src') !== src) img.src = src;
      if (caption.textContent !== text) {
        glyph.innerHTML = icon([
          'M12 16V3m-5 5 5-5 5 5M4 14v6h16v-6',
          'M3 8V3h5m8 0h5v5m0 8v5h-5m-8 0H3v-5m4-4h10',
          'M3 21v-12l9-6 9 6v12H3M7 15h10v4H7zm1 0v-4h8v4',
          'M5 12l4 4L19 6'
        ][stage]);
        caption.textContent = text;
      }
    };
  }
  web.room = ({state,selected,label,focus,working,reset,report,recovering}) => {
    const $ = selector=>document.querySelector(selector);
    const setup = $('#setup'), designs = $('#designs'), shopping = $('#shopping');
    const variants = $('#design-variants'), photo = $('#upload-preview'), canvas = $('#design-canvas');
    const generate = $('#generate-button'), change = $('#setup [data-action=add-photo]');
    if (!setup || !designs || !shopping || !variants || !photo || !canvas || !generate || !change || setup.hasAttribute('data-app-room')) return;
    const text = (en,ar)=>document.documentElement.lang === 'ar' ? ar : en;
    for (const el of [setup,designs,shopping]) el.dataset.appRoom = '';
    const preparing = board(setup), rendering = board(designs);
    setup.querySelector('.app-workboard').setAttribute('role','status');
    const rotate = node('button','app-room-tool');
    rotate.innerHTML = icon('M4 4v6h6M4 10a8.5 8.5 0 1 1 .5 6');
    change.before(rotate);
    // Re-use the normalized original for every quarter turn to avoid JPEG drift.
    let original, rotated, turns = 0;
    rotate.addEventListener('click',()=>{
      if (!state.image || working() || !photo.complete || !photo.naturalWidth) return;
      try {
        if (rotated !== state.image) {
          original = {src:state.image,image:document.createElement('canvas')};
          original.image.width = photo.naturalWidth;
          original.image.height = photo.naturalHeight;
          original.image.getContext('2d').drawImage(photo,0,0);
          turns = 0;
        }
        turns = (turns + 1) % 4;
        const out = document.createElement('canvas'), src = original.image;
        out.width = turns % 2 ? src.height : src.width;
        out.height = turns % 2 ? src.width : src.height;
        const context = out.getContext('2d');
        context.translate(out.width/2,out.height/2);
        context.rotate(-Math.PI*turns/2);
        context.drawImage(src,-src.width/2,-src.height/2);
        rotated = turns ? out.toDataURL('image/jpeg',0.94) : original.src;
        if (!rotated.startsWith('data:image/')) throw Error();
        state.image = rotated;
        photo.src = rotated;
      } catch {report(text('Could not rotate this photo.','تعذر تدوير الصورة.'));}
    });
    const source = node('dialog','app-photo-source');
    const camera = node('button',''), file = node('button',''), cancel = node('button','');
    for (const [btn,id] of [[camera,'#camera-input'],[file,'#file-input'],[cancel,null]]) {
      btn.addEventListener('click',()=>{source.close();if (id && !working()) $(id)?.click();});
      source.append(btn);
    }
    document.body.append(source);
    change.addEventListener('click',event=>{
      if (!source.showModal) return;
      event.preventDefault();event.stopPropagation();
      if (!working()) source.showModal();
    });
    const info = node('button','app-cost');
    info.innerHTML = icon('M12 2a10 10 0 1 1 0 20 10 10 0 1 1 0-20M12 11v6m0-10v.5');
    const cost = setup.querySelector('.scene-cost');
    if (cost) {
      cost.id = 'app-design-cost';
      info.setAttribute('aria-controls',cost.id);
      info.setAttribute('aria-expanded','true');
      info.addEventListener('click',()=>{
        cost.hidden = !cost.hidden;
        info.setAttribute('aria-expanded',String(!cost.hidden));
      });
      generate.after(info);
    }
    const prefs = $('#space-options');
    const scope = prefs?.querySelector('fieldset'), wishes = prefs?.querySelector('label[for=design-request]');
    if (scope && wishes) wishes.before(scope);
    const save = node('button','app-room-tool app-save');
    save.innerHTML = icon('M12 3v13m-5-5 5 5 5-5M4 15v5h16v-5');
    save.dataset.action = 'download';
    canvas.append(save);
    const tray = node('div','app-piece-tray');
    tray.setAttribute('role','group');
    variants.after(tray);
    let fingerprint = '',previous;
    const start = shopping.querySelector('[data-action=new-design]');
    start?.addEventListener('click',event=>{
      event.preventDefault();event.stopPropagation();
      if (window.confirm(text('Start a new design?','تبي تبدأ تصميم جديد؟'))) reset();
    });
    // The shared translator reapplies html.lang whenever text or aria-label
    // changes. Only write localized controls on an actual language change.
    let controlsLanguage;
    function localize(language) {
      if (controlsLanguage === language) return;
      controlsLanguage = language;
      rotate.setAttribute('aria-label',text('Rotate photo left','تدوير الصورة لليسار'));
      info.setAttribute('aria-label',text('Design cost','تكلفة التصميم'));
      source.setAttribute('aria-label',text('Change photo','تغيير الصورة'));
      camera.textContent = text('Take a photo','التقط صورة');
      file.textContent = text('Photo library','مكتبة الصور');
      cancel.textContent = text('Cancel','إلغاء');
      save.setAttribute('aria-label',text('Save image','حفظ الصورة'));
      tray.setAttribute('aria-label',text('Pieces','القطع'));
    }
    function sync() {
      const language = document.documentElement.lang;
      localize(language);
      const creating = state.view === 'setup' && working() && !!state.image;
      if (rotated !== state.image || state.view !== 'setup') {original = rotated = null;turns = 0;}
      rotate.disabled = !state.image || working();
      save.hidden = !!state.compare;
      preparing(creating,state.image,0,text('Preparing your photo','جارٍ تجهيز صورتك'));
      const unfinished = (state.job?.designs || []).filter(d=>!d.image && d.status !== 'error');
      const stage = unfinished.some(d=>d.generation_phase === 'checking') ? 3 :
        unfinished.every(d=>d.generation_phase === 'understanding') ? 1 : 2;
      const src = state.image || state.job?.original;
      const busy = state.view === 'designs' && designs.classList.contains('is-creating') &&
        !!src && !!unfinished.length && !recovering?.();
      rendering(busy,src,stage,[null,text('Reading your room','جارٍ فهم غرفتك'),text('Designing your room','جارٍ تصميم غرفتك'),text('Checking the design','جارٍ مراجعة التصميم')][stage]);
      const items = state.view === 'shopping' ? selected()?.items || [] : [];
      const key = JSON.stringify([language,state.design,items.map(item=>[item.id,label(item)])]);
      if (fingerprint !== key) {
        fingerprint = key;
        previous = null;
        tray.replaceChildren();
        for (const item of items) {
          const chip = node('button','');
          chip.dataset.action = 'select-piece';
          chip.dataset.id = item.id;
          chip.textContent = label(item);
          tray.append(chip);
        }
      }
      tray.hidden = !!state.compare || !items.length;
      shopping.toggleAttribute('data-app-before',!!state.compare);
      const current = focus();
      for (const chip of tray.children) {
        const active = chip.dataset.id === String(current);
        chip.setAttribute('aria-pressed',String(active));
        if (active && previous !== current && !tray.hidden) {
          const box = chip.getBoundingClientRect(), bounds = tray.getBoundingClientRect();
          if (box.left < bounds.left || box.right > bounds.right) tray.scrollBy?.({left:(box.left+box.right-bounds.left-bounds.right)/2});
        }
      }
      previous = current;
    }
    const observer = new MutationObserver(sync);
    for (const el of [setup,designs,shopping,generate,photo,$('#selected-image')]) {
      if(el)observer.observe(el,{attributes:true,attributeFilter:['src','disabled','class']});
    }
    for(const el of [variants,$('#piece-feedback'),$('#generation-status'),$('#design-studio')]) {
      if(el)observer.observe(el,{childList:true,subtree:true});
    }
    if ($('#hotspots')) observer.observe($('#hotspots'),{attributes:true,attributeFilter:['class'],childList:true,subtree:true});
    const languageObserver = new MutationObserver(() => {
      if (document.documentElement.lang !== controlsLanguage) sync();
    });
    languageObserver.observe(document.documentElement,{attributes:true,attributeFilter:['lang']});
    sync();
  };
})();
