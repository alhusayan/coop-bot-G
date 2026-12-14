// Present the native storefront groups without reassigning their products.
;(() => {
  const web = window.FindziaWeb ??= {};
  const displays = new Map();
  const views = new WeakMap();
  function countryLabel(code, lang) {
    if (!code) return '';
    try {
      if (!displays.has(lang)) displays.set(lang, new Intl.DisplayNames([lang], {type:'region', fallback:'none'}));
      return displays.get(lang).of(code) || '';
    } catch { return code; }
  }
  function region(raw) {
    const value = String(raw || '').trim().toUpperCase();
    if (value === 'UK') return 'GB';
    return /^[A-Z]{2}$/.test(value) && value !== 'ZZ' && countryLabel(value,'en') ? value : '';
  }
  // Keep the existing tab name for saved searches. Country codes below
  // are only for captions and never decide where an offer belongs.
  const tabFor=id=>id==='global'?'international':id;
  const ids=['local','international','alternative','social'];
  const words = (lang) => lang === 'ar' ?
    {local:'محلي',international:'عالمي',alternative:'مشابه',social:'السوشيال',scope:'نوع النتائج',photo:'نتائج الصورة',guide:'مساعد التسوق',more:'عرض ',busy:'نبحث في المتاجر…',empty:['ما لقينا منتجات محلية في ','ما لقينا منتجات من متاجر عالمية.','ما لقينا منتجات مشابهة.','ما لقينا عروض بالسوشيال.']} :
    {local:'Local',international:'International',alternative:'Similar',social:'Social',scope:'Results',photo:'Photo results',guide:'Shopping assistant',more:'View ',busy:'Searching stores…',empty:['No local matches in ','No international matches.','No similar products.','No social offers.']};
  function node(tag,css,text) {
    const element = document.createElement(tag);
    element.className = css;
    if (text) element.textContent = text;
    if (tag === 'button') element.type = 'button';
    return element;
  }
  function setText(el,text) { if (el.textContent !== text) el.textContent = text; }
  // Use the evidence already attached to a shopping result. Room searches
  // supply their own translated disclosure as the merchant page is read.
  function cardDetails(el,row,title,lang) {
    if (document.documentElement.hasAttribute('data-findzia-spaces-results')) return;
    let panel=el.querySelector('.fz-shop-specs');
    const brief=row.card_brief||{},clean=value=>typeof value==='string'?value.trim().replace(/\s+/g,' '):'';
    const desc=clean(brief.description || row.card_description);
    const lines=[],seen=new Set([clean(title).toLowerCase()]);
    function add(value) {
      const line=clean(value),key=line.toLowerCase();
      if (!line || seen.has(key)) return;
      seen.add(key);
      lines.push(line);
    }
    add(desc);
    for (const specs of [brief.specs,row.key_specs]) {
      if (!Array.isArray(specs)) continue;
      for (const fact of specs.slice(0,12)) {
        if (lines.length>=6) break;
        if (fact?.evidence || ['structured','listing','candidate_title'].includes(fact?.source)) add(fact.value);
      }
    }
    // Some merchants provide attributes instead of a brief.
    if (!lines.length) {
      const attributes=row.card_attributes||row.specifications||row.attributes;
      const values=Array.isArray(attributes)?attributes:Object.entries(attributes&&typeof attributes==='object'?attributes:{}).map(([name,value])=>({name,value}));
      for (const field of values.slice(0,12)) {
        const value=clean(field?.value);
        if (!value || /^(unknown|n\/a|not specified|غير محدد|غير معروف)$/i.test(value)) continue;
        add([clean(field.name),value].filter(Boolean).join(' · '));
        if (lines.length>=6) break;
      }
    }
    if (!lines.length) {panel?.remove();return;}
    const label=lang==='ar'?'التفاصيل':'Details';
    const signature=JSON.stringify([label,title,lines]);
    if (panel && panel.dataset.offer!==row.url) {panel.remove();panel=null;}
    if (panel?.dataset.facts===signature) return;
    if (!panel) {
      panel=node('details','fz-card-specs fz-shop-specs');
      panel.dataset.offer=row.url;
      panel.dataset.noI18n='';
      panel.setAttribute('translate','no');
      panel.append(node('summary',''),node('div','fz-spec-lines'));
      el.append(panel);
    }
    panel.dataset.facts=signature;
    const toggle=panel.querySelector('summary');
    setText(toggle,label);
    toggle.setAttribute('aria-label',[label,title].filter(Boolean).join(' · '));
    panel.querySelector('.fz-spec-lines').replaceChildren(...lines.map(line=>{
      const item=node('p','',line);
      item.dir='auto';
      return item;
    }));
  }
  function card(el,row,name,group,lang,market) {
    const body = el.querySelector('.fz-tile-body');
    if (!body) return;
    let title = body.querySelector('.fz-app-title');
    if (!title) {
      title = node('div','fz-app-title');
      title.dir = 'auto';
      title.dataset.noI18n = '';
      body.prepend(title);
    }
    setText(title,String(row.card_brief?.title || row.card_evidence_title || row.raw_title || name || row.title || row.store || ''));
    cardDetails(el,row,title.textContent,lang);
    const code = group==='global' && (region(row.country)||region(row.merchant_country)||
      region(row.store_country)||region(row.market_country)||(row.market==='china'?'CN':region(row.market)));
    let caption = body.querySelector('.fz-app-origin');
    if (code && code!==region(market)) {
      if (!caption) {caption = node('span','fz-app-origin');body.append(caption);}
      setText(caption,String.fromCodePoint(...[...code].map(c=>127397+c.charCodeAt(0)))+' '+countryLabel(code,lang));
    } else caption?.remove();
  }
  const addIcon='<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round"><circle cx="10.25" cy="10.25" r="7.25"/><path d="m15.5 15.5 5.5 5.5M7.25 10.25h6m-3-3v6"/></svg>';
  const stopIcon='<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg>';
  const photoIcons={
    camera:'<path d="M8 5.5 9.5 3.5h5L16 5.5h3A2.5 2.5 0 0 1 21.5 8v10a2.5 2.5 0 0 1-2.5 2.5H5A2.5 2.5 0 0 1 2.5 18V8A2.5 2.5 0 0 1 5 5.5Z"/><circle cx="12" cy="12.5" r="4"/>',
    album:'<rect x="5.5" y="3" width="16" height="14.5" rx="3"/><path d="m6 14 4-4 3.5 3.5 2.5-2.5 5 5M2 7.5V18a3 3 0 0 0 3 3h12"/><circle cx="16.5" cy="7.5" r="1"/>'
  };
  // A draft stays in this dialog until the user explicitly submits it.
  // Opening and cancelling never change the underlying query or generation.
  function promptSearch({lang,service=false,initial='',confirmPiece=false,photoRoot,submit}){
    if(document.querySelector('.fz-search-prompt[open]'))return;
    const ar=lang==='ar', local=(en,arabic)=>ar?arabic:en;
    const popup=node('dialog','fz-search-prompt');
    popup.dir=ar?'rtl':'ltr';
    popup.dataset.noI18n='';
    popup.setAttribute('aria-labelledby','fz-search-prompt-title');
    const form=node('form',''),title=node('h2','',confirmPiece?local('Find new offers?','تبي تبحث عن عروض جديدة؟'):local('New search','بحث جديد'));
    title.id='fz-search-prompt-title';
    const field=node('input',''),actions=node('div','fz-prompt-actions');
    const close=node('button','fz-prompt-close',local('Cancel','إلغاء'));
    const go=node('button','fz-prompt-go',confirmPiece?local('Search · 2 credits','بحث · رصيدان'):local('Search','بحث'));
    go.type='submit';
    form.append(title);
    if(confirmPiece){
      form.append(node('p','',local('This replaces the current offers for this piece and uses 2 credits.','البحث يستبدل عروض هالقطعة ويخصم رصيدين.')));
      close.autofocus=true;
    }else{
      field.type='search';field.autocomplete='off';field.dir='auto';field.enterKeyHint='search';
      field.placeholder=service?local('Trade or service','شنو الخدمة اللي تحتاجها؟'):local('Product name','اسم المنتج');
      field.setAttribute('aria-label',field.placeholder);
      field.required=true;field.maxLength=service?200:600;
      field.value=initial;field.autofocus=true;
      field.oninput=()=>{go.disabled=field.value.trim().length<(service?2:1)};
      field.oninput();form.append(field);
      if(photoRoot){
        const media=node('div','fz-prompt-media');
        for(const [kind,label] of [['album',local('Choose from photos','اختر من الألبوم')],['camera',local('Take a photo','التقط صورة')]]){
          const button=node('button','fz-prompt-'+kind);
          button.title=label;button.setAttribute('aria-label',label);
          button.innerHTML='<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round">'+photoIcons[kind]+'</svg>';
          button.onclick=()=>{
            const camera=kind==='camera';
            const target=photoRoot.querySelector(service?(camera?'#svc-camera-input':'#svc-gallery-input'):
              (camera?'[data-photo-btn]':'input[type=file][id^="fz-photo-"]'));
            if(!popup.open||!target||target.disabled)return;
            // Release modal inertness and reuse the original picker on this
            // same tap. Only an actual selection hands a file to search.
            popup.close();
            if(target.type==='file')target.value='';
            target.click();
          };
          media.append(button);
        }
        actions.append(media);
      }
    }
    close.onclick=()=>popup.close();
    actions.append(close,go);form.append(actions);popup.append(form);
    popup.onclick=event=>{
      if(event.target!==popup)return;
      const r=popup.getBoundingClientRect();
      if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)popup.close();
    };
    popup.addEventListener('close',()=>popup.remove(),{once:true});
    form.onsubmit=event=>{
      event.preventDefault();
      if(!popup.open||go.disabled)return;
      go.disabled=true;
      popup.close();
      submit(field.value.trim());
    };
    document.body.append(popup);popup.showModal();
    if(!confirmPiece){field.focus({preventScroll:true});field.select()}
    return popup;
  }
  function newSearch(root,existing){
    const button=existing||node('button','fz-app-new');
    button.addEventListener('click',()=>{
      // Keep the current section and let its own controller clear the photo,
      // query and results. The shell clears only this section's draft.
      if(root.hasAttribute('data-services'))root.fzRefineBridge.newSearch();
      else root.fzRefineBridge.resetSearchSession();
      document.dispatchEvent(new CustomEvent('findzia:new-search'));
    });
    return button;
  }
  function labelNew(button,lang,pending=false) {
    const label = pending ? (lang==='ar'?'إلغاء البحث':'Cancel search') : (lang==='ar'?'بحث جديد':'New search');
    if(button.title===label)return;
    button.dataset.cancel=String(pending);
    button.title=label;button.setAttribute('aria-label',label);
    button.innerHTML=pending?stopIcon:addIcon;
    button.append(node('span','',label));
  }
  function confirmPiece(lang){
    return new Promise(resolve=>{
      const popup=promptSearch({lang,confirmPiece:true,submit:()=>resolve(true)});
      if(!popup)return resolve(false);
      popup.addEventListener('close',()=>resolve(false),{once:true});
    });
  }
  web.searchUI={newSearch,labelNew,promptSearch,confirmPiece};

  // Prepare the same results surface before credit preflight, even when
  // there are no cards yet. Never replace a recovery message with a loader.
  function prepare(root,body) {
    if (document.documentElement.dataset.hubProject !== 'shop') return;
    const shell = body.parentElement;
    const panel = node('section','fz-app-progress');
    panel.dataset.noI18n = '';
    const line = node('div','fz-app-result-line'), title = node('h2','fz-app-query');
    const term = node('bdi',''), reset = newSearch(root);
    title.append(term);
    line.append(title,reset);
    const status = node('div','fz-app-search-status');
    status.setAttribute('role','status');
    const placeholders = node('div','fz-app-placeholders');
    placeholders.setAttribute('aria-hidden','true');
    for (let i=0;i<4;i++) placeholders.append(node('div',''));
    panel.append(line,status,placeholders);
    function update() {
      const {homeState,pageTarget,searchLaunching,lang,view} = root.dataset;
      const inShop = lang === 'ar' || lang === 'en';
      root.toggleAttribute('data-app-shop',inShop);
      const show = inShop && (pageTarget || homeState) === 'results' &&
        !shell.hasAttribute('data-app-results') && !shell.classList.contains('is-comparing');
      const context = show && root.fzRefineBridge.context();
      const pending = show && !!(searchLaunching === 'true' || context.busy || context.media_pending);
      const empty = show && !pending && !!body.querySelector(':scope > .fz-empty');
      shell.toggleAttribute('data-app-waiting',pending);
      shell.toggleAttribute('data-app-no-matches',empty);
      if (!pending && !empty) {panel.remove();return;}
      status.hidden = placeholders.hidden = !pending;
      if (!panel.isConnected) body.before(panel);
      panel.dir = lang === 'ar' ? 'rtl' : 'ltr';
      panel.dataset.layout = view || 'grid';
      labelNew(reset,lang,pending);
      const copy = words(lang);
      setText(term,context.query || copy.photo);
      setText(status,copy.busy);
    }
    const observer = new MutationObserver(update);
    observer.observe(root,{attributes:true,attributeFilter:['data-home-state','data-page-target','data-search-launching','data-lang','data-view']});
    observer.observe(shell,{attributes:true,attributeFilter:['data-app-results','class']});
    // Empty and retry messages are direct children. Never observe product text
    // or the loading panel itself, which this callback can change.
    observer.observe(body,{childList:true});
    for (const event of ['fz:search-state','fz:result-count','fz:search-blocked','fz:media-state']) root.addEventListener(event,update);
    update();
  }
  function mount(body,root) {
    const view = {scope:'local'};
    const panel = view.panel = node('section','fz-app-toolbar');
    panel.dataset.noI18n = '';
    const heading = node('div','fz-app-result-line');
    const title = node('h2','fz-app-query');
    const term = node('bdi','');
    title.append(term);
    heading.append(title);
    // Move the real menu once. Its listeners, selected order and keyboard
    // handling belong to the storefront even after it portals the popover.
    const sort = root.querySelector('[data-sort-control]');
    const trigger = sort?.querySelector('[data-sort-trigger]');
    const total = node('span','fz-app-total');
    const countID = (trigger?.getAttribute('aria-controls') || 'fz-sort')+'-count';
    const description = trigger?.getAttribute('aria-describedby');
    let anchor;
    if (trigger) {
      anchor = document.createComment('storefront sort');
      sort.before(anchor);
      heading.append(sort);
      total.id = countID;
      trigger.prepend(total);
      trigger.setAttribute('aria-describedby',[description,countID].filter(Boolean).join(' '));
    } else heading.append(total);
    const layout = root.querySelector('[data-view-control]');
    const layoutAnchor = document.createComment('storefront layout');
    if (layout) {
      layout.before(layoutAnchor);
      heading.append(layout);
    }
    const reset = newSearch(root);
    const refresh=()=>{if(view.options)view.sync()};
    root.addEventListener('fz:search-state',refresh);
    const tools = node('div','fz-app-tools');
    const guide = node('button','fz-app-guide');
    guide.addEventListener('click',()=>root.querySelector('[data-guide-open]')?.click());
    function picker(kind,options) {
      const group = node('div','fz-app-segments');
      group.setAttribute('role','group');
      for (const key of options) {
        const btn = node('button','');
        btn.dataset.option = key;
        btn.addEventListener('click',()=>{
          view.chosen = true;
          view[kind] = key;
          view.sync();
        });
        group.append(btn);
      }
      return group;
    }
    const scope = picker('scope',ids);
    const empty = node('div','fz-app-empty'),message = node('span',''),more = node('button','');
    more.addEventListener('click',()=>{view.chosen=true;view.scope = more.dataset.to;view.sync();scope.querySelector('[aria-pressed=true]')?.focus({preventScroll:true});});
    empty.append(message,more);
    tools.append(reset,guide);
    panel.append(heading,tools,scope,empty);
    view.sync = () => {
      if (!panel.isConnected || !view.options) return;
      const {lang,market,query,busy} = view.options;
      const copy = words(lang), code = region(market);
      const home = countryLabel(code,lang) || String(market || '');
      const flag = code ? String.fromCodePoint(...[...code].map(c=>127397+c.charCodeAt(0))) : '';
      const counts = {};
      const ar = lang === 'ar';
      const searching=view.options.isBusy?.()??busy;
      const amount = n => n.toLocaleString(ar?'ar-KW-u-nu-arab':'en');
      reset.disabled=!!searching;
      labelNew(reset,lang);
      body.dataset.appLayout = view.options.layout || 'grid';
      const text = query || copy.photo;
      setText(term,text);
      const at=view.options.archive?.at;
      if(at){
        const date=new Date(at).toLocaleDateString(ar?'ar-KW':'en',{day:'numeric',month:'short'});
        title.dataset.snapshot=(ar?'محفوظ · ':'Saved · ')+date;
      }else delete title.dataset.snapshot;
      if (title.title !== text) title.title = text;
      if (heading.dir !== (ar?'rtl':'ltr')) heading.dir = ar?'rtl':'ltr';
      setText(guide,copy.guide);
      guide.hidden = !root.querySelector('[data-guide-open]');
      const sections=body.querySelectorAll('[data-stable-group]');
      for(const section of sections){
        counts[tabFor(section.dataset.stableGroup)]=section.querySelectorAll('.fz-card-shell:not([data-spaces-visual=held])').length;
      }
      if(!counts[view.scope]&&(!view.chosen||!ids.slice(0,2).includes(view.scope))){
        view.scope=ids.find(id=>counts[id])||'local';
      }
      for(const section of sections){
        const id=tabFor(section.dataset.stableGroup),count=counts[id];
        section.toggleAttribute('data-app-away',id !== view.scope || !count);
        setText(section.querySelector('.fz-market-head h3'),id === 'local' ? flag+' '+home : copy[id]);
        setText(section.querySelector('.fz-market-count'),amount(count));
      }
      const found=Object.values(counts).reduce((n,v)=>n+v,0);
      if(found&&!searching)view.options.remember?.(view.scope);
      const suffix = ar ? (found>=3 && found<=10?'نتائج':'نتيجة') : (found===1?'result':'results');
      setText(total,amount(found)+' '+suffix);
      scope.setAttribute('aria-label',copy.scope);
      for (const button of scope.children) {
        const key = button.dataset.option;
        setText(button,copy[key]);
        button.hidden = (key==='alternative'||key==='social')&&!counts[key];
        button.setAttribute('aria-pressed',String(view.scope === key));
      }
      empty.hidden = !!counts[view.scope];
      if (!empty.hidden) {
        const next = ids.find(id=>counts[id]);
        const standard = copy.empty[ids.indexOf(view.scope)] + (view.scope === 'local' ? home+'.' : '');
        setText(message,searching ? copy.busy : standard);
        more.hidden = !next;
        if (next) {more.dataset.to = next;setText(more,copy.more+copy[next]+' ('+counts[next]+')');}
      }
    };
    const observer = new MutationObserver(() => {
      if (!body.querySelector('[data-stable-group]')) clear(body);
      else view.sync();
    });
    observer.observe(body,{attributes:true,attributeFilter:['data-spaces-visual'],subtree:true});
    const resets = new MutationObserver(()=>{if (!body.querySelector('[data-stable-group]')) clear(body);});
    resets.observe(body,{childList:true});
    view.stop = ()=>{
      observer.disconnect();resets.disconnect();
      root.removeEventListener('fz:search-state',refresh);
      if (layout) {
        layout.querySelector('[data-view-trigger][aria-expanded=true]')?.click();
        layoutAnchor.replaceWith(layout);
      }
      if (trigger) {
        if (trigger.getAttribute('aria-expanded') === 'true') trigger.click();
        total.remove();
        if (description) trigger.setAttribute('aria-describedby',description);
        else trigger.removeAttribute('aria-describedby');
        anchor.replaceWith(sort);
      }
    };
    views.set(body,view);
    return view;
  }
  function paint(opts) {
    const {body,root,generation,market} = opts;
    const view = views.get(body) || mount(body,root);
    if (view.options?.generation !== generation || view.options?.market !== market) {
      const archive=opts.archive;
      view.chosen=!!archive&&opts.groups.some(g=>tabFor(g.id)===archive.scope);
      view.scope=view.chosen?archive.scope:'local';
    }
    view.options = opts;
    body.parentElement.dataset.appResults = '';
    if (body.previousElementSibling !== view.panel) body.before(view.panel);
    view.sync();
  }
  function clear(body) {
    const view = views.get(body);
    if (!view) return;
    view.stop();
    view.panel.remove();
    body.parentElement?.removeAttribute('data-app-results');
    body.removeAttribute('data-app-layout');
    for (const el of body.querySelectorAll('[data-app-away]')) el.removeAttribute('data-app-away');
    for (const el of body.querySelectorAll('.fz-app-title,.fz-app-origin,.fz-shop-specs')) el.remove();
    views.delete(body);
  }
  web.shopping = {card,paint,clear,prepare};
})();
