// Match ProductOrigin and ProductSections, after the site's own offer checks.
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
  function origin(row, market) {
    const declared = String(row.market_scope || row.market || '').toLowerCase();
    const country = region(row.merchant_country) || region(row.store_country) || region(row.market_country) ||
      (String(row.market).toLowerCase() === 'china' ? 'CN' : region(row.market));
    const local = !!country && country === region(market);
    let scope = 'unspecified';
    if (declared === 'local') scope = !country || local ? 'local' : 'unspecified';
    else if (declared === 'international' || declared === 'global') scope = local ? 'unspecified' : 'international';
    else if (!['unknown','unverified','unspecified'].includes(declared) && country) scope = local ? 'local' : 'international';
    return {country,scope};
  }
  const words = (lang) => lang === 'ar' ?
    {local:'محلي',international:'عالمي',unspecified:'غير محدد',scope:'بلد المتجر',depth:'نوع البحث',quick:'سريع',thorough:'دقيق',photo:'نتائج الصورة',guide:'مساعد التسوق',more:'عرض ',busy:'نبحث في المتاجر…',empty:['ما لقينا منتجات محلية في ','ما لقينا منتجات من متاجر عالمية.','ما فيه متاجر بلدها غير محدد.']} :
    {local:'Local',international:'International',unspecified:'Unspecified',scope:'Store location',depth:'Search depth',quick:'Quick',thorough:'Thorough',photo:'Photo results',guide:'Shopping assistant',more:'View ',busy:'Searching stores…',empty:['No local matches in ','No international matches.','No stores with an unspecified location.']};
  const ids = ['local','international','unspecified'];
  function groups(rows,market,lang) {
    const copy = words(lang);
    const buckets = ids.map(id => ({id,label:copy[id],items:[]}));
    for (const row of rows) buckets[ids.indexOf(origin(row,market).scope)].items.push(row);
    return buckets.filter(group=>group.items.length);
  }
  function node(tag,css,text) {
    const element = document.createElement(tag);
    element.className = css;
    if (text) element.textContent = text;
    if (tag === 'button') element.type = 'button';
    return element;
  }
  function setText(el,text) { if (el.textContent !== text) el.textContent = text; }
  function card(el,row,name,scope,lang,verified) {
    const body = el.querySelector('.fz-tile-body');
    if (!body) return;
    el.dataset.appComplete = String(verified);
    let title = body.querySelector('.fz-app-title');
    if (!title) {
      title = node('div','fz-app-title');
      title.dir = 'auto';
      title.dataset.noI18n = '';
      body.prepend(title);
    }
    setText(title,String(row.card_brief?.title || row.card_evidence_title || row.raw_title || name || row.title || row.store || ''));
    const code = scope === 'international' && origin(row).country;
    let caption = body.querySelector('.fz-app-origin');
    if (code) {
      if (!caption) {caption = node('span','fz-app-origin');body.append(caption);}
      setText(caption,String.fromCodePoint(...[...code].map(c=>127397+c.charCodeAt(0)))+' '+countryLabel(code,lang));
    } else caption?.remove();
  }
  function preferred() {
    try { return localStorage.getItem('findzia.productDepth') === 'thorough' ? 'thorough' : 'quick'; }
    catch { return 'quick'; }
  }
  function mount(body,root) {
    const view = {scope:'local', depth:preferred()};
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
    const checks = web.offerChecks.session(()=>view.sync());
    const refresh = () => {
      if (view.options && view.options.review?.current() && !view.options.review.busy()) view.sync();
    };
    const cancel = () => checks.reset();
    root.addEventListener('fz:search-state',refresh);
    root.addEventListener('fz:search-reset',cancel);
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
          view[kind] = key;
          if (kind === 'depth') {
            try { localStorage.setItem('findzia.productDepth',key); } catch {}
          }
          view.sync();
        });
        group.append(btn);
      }
      return group;
    }
    const depth = picker('depth',['quick','thorough']),scope = picker('scope',ids);
    const empty = node('div','fz-app-empty'),message = node('span',''),more = node('button','');
    more.addEventListener('click',()=>{view.scope = more.dataset.to;view.sync();scope.querySelector('[aria-pressed=true]')?.focus({preventScroll:true});});
    empty.append(message,more);
    tools.append(depth,guide);
    const quick = node('button','fz-app-quick');
    quick.addEventListener('click',()=>depth.querySelector('[data-option=quick]').click());
    empty.append(quick);
    panel.append(heading,tools,scope,empty);
    view.sync = () => {
      if (!panel.isConnected || !view.options) return;
      const {lang,market,query,busy} = view.options;
      const copy = words(lang), code = region(market);
      const home = countryLabel(code,lang) || String(market || '');
      const flag = code ? String.fromCodePoint(...[...code].map(c=>127397+c.charCodeAt(0))) : '';
      const counts = {};
      const ar = lang === 'ar', thorough = view.depth === 'thorough';
      checks.update(view.options,view.depth);
      const checking = thorough && (checks.checking || (view.options.review?.busy() ?? busy));
      const amount = n => n.toLocaleString(ar?'ar-KW-u-nu-arab':'en');
      const checked = ar ? 'تم التحقق' : 'verified';
      const waiting = ar ? 'نتحقق من الصور والأسعار…' : 'Checking photos and prices…';
      const text = query || copy.photo;
      setText(term,text);
      if (title.title !== text) title.title = text;
      if (heading.dir !== (ar?'rtl':'ltr')) heading.dir = ar?'rtl':'ltr';
      heading.toggleAttribute('data-checking',checking);
      const scopeTotals = {};
      setText(guide,copy.guide);
      guide.hidden = !root.querySelector('[data-guide-open]');
      body.dataset.appDepth = view.depth;
      for (const section of body.querySelectorAll('[data-stable-group]')) {
        const id = section.dataset.stableGroup;
        let count = 0, available = 0;
        for (const card of section.querySelectorAll('.fz-card-shell')) {
          if (card.dataset.spacesVisual === 'held') continue;
          available++;
          if (!thorough || card.dataset.appComplete === 'true') count++;
        }
        counts[id] = count;
        scopeTotals[id] = available;
        section.toggleAttribute('data-app-away',id !== view.scope || !count);
        setText(section.querySelector('.fz-market-head h3'),id === 'local' ? flag+' '+home : copy[id]);
        const note = thorough
          ? (checking ? waiting : ar ? checked+' من '+amount(count) : amount(count)+' '+checked)
          : amount(count);
        setText(section.querySelector('.fz-market-count'),note);
      }
      const sum = values => Object.values(values).reduce((n,v)=>n+v,0);
      const found = sum(counts), all = sum(scopeTotals);
      const suffix = ar ? (found>=3 && found<=10?'نتائج':'نتيجة') : (found===1?'result':'results');
      const stats = thorough ? amount(found)+(ar?' من ':' of ')+amount(all) : amount(found)+' '+suffix;
      setText(total,stats);
      const hint = checking ? waiting : thorough
        ? (ar?'نتائج بسعر مؤكد من المتجر وصورة مفحوصة':'Offers with a confirmed store price and checked photo')
        : (ar?'كل النتائج المتاحة':'All available results');
      if (total.title !== hint) total.title = hint;
      for (const [kind,group] of [['depth',depth],['scope',scope]]) {
        group.setAttribute('aria-label',copy[kind]);
        for (const button of group.children) {
          const key = button.dataset.option;
          setText(button,copy[key]);
          button.hidden = key === 'unspecified' && !counts[key] && view.scope !== key;
          button.setAttribute('aria-pressed',String(view[kind] === key));
        }
      }
      empty.hidden = !!counts[view.scope];
      if (!empty.hidden) {
        const next = ids.find(id=>counts[id]);
        const partial = body.querySelector('[data-stable-group="'+view.scope+'"] .fz-card-shell:not([data-spaces-visual=held])');
        const standard = copy.empty[ids.indexOf(view.scope)] + (view.scope === 'local' ? home+'.' : '');
        const unavailable = ar ? 'تعذّر تحديث الأسعار. تقدر تشوف النتائج السريعة.' : 'Price checks are unavailable. Try Quick results.';
        const missing = ar ? 'ما تأكدنا من السعر والصورة لأي عرض في هالقسم.' : 'No offers here have both a confirmed store price and a checked photo.';
        setText(message,checking ? waiting : (view.options.review?.busy() ?? busy) ? copy.busy :
          partial && thorough ? (checks.failed ? unavailable : missing) : standard);
        quick.hidden = !thorough || !partial || checking;
        setText(quick,(ar?'عرض النتائج السريعة':'View Quick results')+' ('+amount(scopeTotals[view.scope]||0)+')');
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
      observer.disconnect();resets.disconnect();checks.reset();
      root.removeEventListener('fz:search-state',refresh);
      root.removeEventListener('fz:search-reset',cancel);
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
      view.scope = 'local';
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
    body.removeAttribute('data-app-depth');
    for (const el of body.querySelectorAll('[data-app-away]')) el.removeAttribute('data-app-away');
    for (const el of body.querySelectorAll('.fz-app-title,.fz-app-origin')) el.remove();
    views.delete(body);
  }
  web.shopping = {origin,groups,card,paint,clear};
})();
