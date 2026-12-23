// Product cards open locally. Only an explicit store action navigates off-site.
// Load before the deferred analytics listeners so a preview is not a conversion.
;(() => {
  'use strict';
  if (typeof HTMLDialogElement === 'undefined' || !HTMLDialogElement.prototype.showModal) return;
  const cards = '.market-offer > a[target="_blank"],a.fz-tile[href],a.fz-quick-card[href],a.fz-saved-link[href]';
  const strings = {
    nl:['Sluiten','Naar de winkel','Opent in een nieuw tabblad'],
    en:['Close','Visit store','Opens in a new tab'],
    ar:['إغلاق','زيارة المتجر','يفتح في علامة تبويب جديدة'],
    fr:['Fermer','Voir la boutique','Ouvre un nouvel onglet'],
    de:['Schließen','Zum Shop','Öffnet einen neuen Tab'],
    es:['Cerrar','Ver tienda','Abre una pestaña nueva'],
    it:['Chiudi','Visita il negozio','Apre una nuova scheda'],
    pt:['Fechar','Visitar loja','Abre uma nova aba'],
    tr:['Kapat','Mağazaya git','Yeni sekmede açılır'],
    ru:['Закрыть','В магазин','Откроется в новой вкладке'],
    zh:['关闭','访问商店','在新标签页中打开'],
    ja:['閉じる','ショップを見る','新しいタブで開きます'],
    ko:['닫기','스토어 방문','새 탭에서 열립니다'],
    hi:['बंद करें','स्टोर पर जाएँ','नए टैब में खुलेगा'],
    ur:['بند کریں','اسٹور دیکھیں','نئے ٹیب میں کھلے گا'],
    id:['Tutup','Kunjungi toko','Buka di tab baru'],
    ms:['Tutup','Lawati kedai','Dibuka dalam tab baharu']
  };
  const priceCopy = {
    en:['approx.','Store price'],ar:['تقريبًا','سعر المتجر'],nl:['ca.','Winkelprijs'],
    fr:['env.','Prix boutique'],de:['ca.','Shoppreis'],es:['aprox.','Precio en tienda'],
    it:['circa','Prezzo in negozio'],pt:['aprox.','Preço na loja'],tr:['yaklaşık','Mağaza fiyatı'],
    ru:['примерно','Цена в магазине'],zh:['约','商家售价'],ja:['約','店舗価格'],
    ko:['약','판매가'],hi:['लगभग','स्टोर की कीमत'],ur:['تقریباً','دکان کی قیمت'],
    id:['sekitar','Harga toko'],ms:['anggaran','Harga kedai']
  };
  const css = `
    html[data-offer-open],html[data-offer-open] body{overflow:hidden!important;overscroll-behavior:none}
    #fz-offer-preview{--paper:#fff;--ink:#162820;--sub:#52645d;--accent:#12523b;--on:#fff;--soft:#f0f4f2;
      background:var(--paper);color:var(--ink);border:0;border-radius:26px;padding:0;margin:auto;
      width:min(450px,94vw);max-width:none;max-height:min(90dvh,800px);box-sizing:border-box;
      font:500 16px/1.5 "DM Sans",Cairo,system-ui,sans-serif;text-align:start;overflow:hidden;
      box-shadow:0 14px 65px #081e1740;position:fixed;inset:0}
    #fz-offer-preview[open]{display:flex;flex-direction:column}
    #fz-offer-preview[data-dark]{--paper:#17221e;--ink:#f5faf7;--sub:#bfcec6;--accent:#a7e7c8;--on:#10291d;--soft:#293830;color-scheme:dark}
    #fz-offer-preview::backdrop{background:#06151085;backdrop-filter:blur(4px)}
    #fz-offer-preview *{box-sizing:border-box;letter-spacing:normal}
    #fz-offer-preview .op-bar{direction:ltr;display:grid;grid-template-columns:44px minmax(0,1fr) 44px;align-items:center;gap:6px;padding:12px 14px;flex:none;touch-action:none}
    #fz-offer-preview .op-x{font:400 30px/1 system-ui;width:44px;height:44px;border:0;border-radius:50%;color:var(--ink);background:var(--soft);cursor:pointer;padding:0}
    #fz-offer-preview .op-domain{font-weight:700;text-align:center;direction:ltr;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
    #fz-offer-preview .op-content{padding:0 20px;overflow:auto;overscroll-behavior:contain;min-height:0;overflow-wrap:anywhere}
    #fz-offer-preview .op-gallery{
      position:relative;direction:ltr;margin-bottom:14px;--rail:clamp(48px,16%,70px);--space:0px}
    #fz-offer-preview .op-gallery[data-album]{--space:calc(var(--rail) + 8px)}
    #fz-offer-preview .op-gallery [hidden],#fz-offer-preview .op-gallery[hidden]{display:none!important}
    /* Size the stage once per album, independent of which thumbnail is active. */
    #fz-offer-preview .op-gallery::before{content:"";display:block;width:calc(100% - var(--space));
      aspect-ratio:var(--shape,1);max-height:clamp(150px,46dvh,380px)}
    #fz-offer-preview .op-photo{display:block;position:absolute;top:0;left:0;margin:0;
      width:calc(100% - var(--space));height:100%;object-fit:contain;border-radius:16px;
      touch-action:pan-y pinch-zoom;user-select:none;background:transparent}
    #fz-offer-preview .op-count{position:absolute;right:0;top:0;width:var(--rail);height:24px;
      border-radius:14px;background:var(--soft);color:var(--ink);text-align:center;
      font:650 12px/24px system-ui;font-variant-numeric:tabular-nums}
    #fz-offer-preview .op-thumbs{position:absolute;top:29px;bottom:0;right:0;width:var(--rail);
      display:flex;flex-direction:column;gap:5px;overflow-x:hidden;overflow-y:auto;
      overscroll-behavior-y:contain;scrollbar-width:none;touch-action:pan-y pinch-zoom}
    #fz-offer-preview .op-thumbs::-webkit-scrollbar{display:none}
    #fz-offer-preview .op-thumb{position:relative;flex:0 1 auto;width:100%;height:auto;aspect-ratio:1;
      margin:0;padding:0;min-width:0;min-height:44px;border:0;border-radius:10px;background:var(--soft);
      cursor:pointer;overflow:hidden}
    #fz-offer-preview .op-thumb[aria-pressed=true]::after{content:"";position:absolute;inset:0;
      border-radius:inherit;box-shadow:inset 0 0 0 2px var(--accent),inset 0 0 0 3px #124c39}
    #fz-offer-preview .op-thumb:focus-visible{outline-offset:-4px}
    #fz-offer-preview .op-mini{position:absolute;inset:0;display:block;width:100%;height:100%;object-fit:cover}
    #fz-offer-preview .op-title{font:inherit;font-size:18px;font-weight:650;margin:4px 0 8px}
    #fz-offer-preview .op-price{font-size:22px;font-weight:750;display:flex;flex-wrap:wrap;gap:10px}
    #fz-offer-preview .op-local,#fz-offer-preview .op-store-line{
      display:flex;align-items:baseline;flex-wrap:wrap;gap:2px 8px;color:var(--sub);
      font-size:14px;line-height:1.5;font-variant-numeric:tabular-nums}
    #fz-offer-preview .op-amount{color:var(--accent);font-size:27px;line-height:1.25;font-weight:750}
    #fz-offer-preview .op-unit{font-size:.65em;font-weight:650}
    #fz-offer-preview .op-approx{font-size:13px;font-weight:500}
    #fz-offer-preview .op-store-line{margin-top:4px}
    #fz-offer-preview .op-source{font-weight:650;color:var(--ink)}
    #fz-offer-preview .op-seller{min-width:0;padding-inline-start:9px;border-inline-start:1px solid var(--sub);line-height:1.1}
    #fz-offer-preview .op-meta{font-size:14px;color:var(--sub);margin:5px 0}
    #fz-offer-preview .op-footer{padding:15px 20px max(18px,env(safe-area-inset-bottom));text-align:center;flex:none}
    #fz-offer-preview .op-go{display:flex;align-items:center;justify-content:center;gap:10px;border-radius:30px;background:var(--accent);color:var(--on);min-height:52px;text-decoration:none;font-weight:700}
    #fz-offer-preview .op-note{font-size:12px;color:var(--sub);margin-top:6px}
    #fz-offer-preview :focus-visible{outline:3px solid var(--accent);outline-offset:3px}
    #fz-offer-preview .op-bar:focus{outline:none}
    @media(max-width:540px){#fz-offer-preview{margin:auto 0 0;width:100%;border-radius:26px 26px 0 0;max-height:93dvh}}
    @media(prefers-reduced-motion:no-preference){#fz-offer-preview[open]{animation:fzOfferIn .19s ease-out}
      @keyframes fzOfferIn{from{opacity:0;transform:translateY(22px)}}}
  `;
  function node(tag,name,text) {
    const el=document.createElement(tag);
    el.className='op-'+name;
    if(text)el.textContent=text;
    return el;
  }
  function gallery(a,content,dialog,heading) {
    const original=a.querySelector('img');
    const src=original?.currentSrc||original?.src;
    const box=node('div','gallery'), photo=node('img','photo'), strip=node('div','thumbs');
    const count=node('span','count');
    box.append(photo,count,strip);
    box.hidden=count.hidden=strip.hidden=true;
    content.append(box);
    photo.alt=heading;photo.referrerPolicy='no-referrer';photo.draggable=false;
    const rtl=dialog.dir==='rtl';
    const keys=new Map();
    const controller=new AbortController();
    dialog.addEventListener('close',()=>controller.abort(),{once:true});
    let selected;
    photo.onload=()=>{
      if(!box.style.getPropertyValue('--shape')&&photo.naturalHeight){
        const ratio=photo.naturalWidth/photo.naturalHeight;
        box.style.setProperty('--shape',String(Math.min(1.8,Math.max(.78,ratio))));
      }
      reveal();
    };
    function reveal(){
      const entry=keys.get(selected);
      if(!entry||strip.hidden)return;
      const r=entry.button.getBoundingClientRect(), rail=strip.getBoundingClientRect();
      if(r.top<rail.top)strip.scrollTop+=r.top-rail.top;
      else if(r.bottom>rail.bottom)strip.scrollTop+=r.bottom-rail.bottom;
    }
    function identity(url){
      // Shopify often supplies the same file via both the store and its CDN.
      const path=url.pathname.match(/\/(?:cdn\/shop|s\/files\/[\d/]+)\/(files|products)\/([^/]+)$/i);
      if(path)return path[1]+'/'+path[2].replace(/_\d+x\d*(?=\.)/i,'');
      return url.href;
    }
    function choose(key,scroll=true){
      const entry=keys.get(key);
      if(!entry)return;
      keys.get(selected)?.button.setAttribute('aria-pressed','false');
      selected=key;
      entry.button.setAttribute('aria-pressed','true');
      if(photo.src!==entry.src)photo.src=entry.src;
      count.textContent=([...keys.keys()].indexOf(key)+1)+' / '+keys.size;
      if(scroll)reveal();
    }
    function update(){
      box.hidden=!keys.size;
      count.hidden=strip.hidden=keys.size<2;
      box.toggleAttribute('data-album',keys.size>1);
      let i=0;
      for(const entry of keys.values())entry.button.setAttribute('aria-label',(++i)+' / '+keys.size);
      if(keys.size)choose(keys.has(selected)?selected:keys.keys().next().value,false);
    }
    function drop(key){
      const entry=keys.get(key);
      if(!entry)return;
      entry.button.remove();keys.delete(key);update();
    }
    function add(list){
      if(!Array.isArray(list))return;
      for(const raw of list.slice(0,250)){
        if(typeof raw!=='string'||!raw)continue;
        let url;
        try{url=new URL(raw)}catch{continue}
        if(url.username||url.password)continue;
        if(url.protocol!=='https:'&&!(raw===src&&/^(http:|blob:|data:image\/)/i.test(raw)))continue;
        const key=identity(url);
        if(keys.has(key))continue;
        const button=node('button','thumb'), mini=node('img','mini');
        button.type='button';button.setAttribute('aria-pressed','false');
        button.onclick=()=>choose(key);
        mini.alt='';mini.referrerPolicy='no-referrer';mini.loading='lazy';mini.draggable=false;
        mini.onerror=()=>{
          if(mini.src!==url.href)mini.src=url.href;
          else drop(key);
        };
        const thumb=new URL(url);
        if((url.hostname==='cdn.shopify.com'||url.pathname.startsWith('/cdn/shop/'))&&
            [...url.searchParams.keys()].every(k=>['v','width','height'].includes(k))){
          thumb.searchParams.delete('height');thumb.searchParams.set('width','128');
        }
        mini.src=thumb.href;
        button.append(mini);strip.append(button);
        keys.set(key,{button,src:url.href});
      }
      update();
    }
    photo.onerror=()=>drop(selected);
    function move(delta){
      const order=[...keys.keys()];
      if(order.length<2)return;
      choose(order[(order.indexOf(selected)+delta+order.length)%order.length]);
    }
    let touch;
    photo.ontouchstart=e=>{touch=e.touches.length===1?e.touches[0]:null};
    photo.ontouchcancel=()=>{touch=null};
    photo.ontouchend=e=>{
      if(!touch)return;
      const dx=e.changedTouches[0].clientX-touch.clientX,dy=e.changedTouches[0].clientY-touch.clientY;
      touch=null;
      if(Math.abs(dx)>35&&Math.abs(dx)>1.4*Math.abs(dy))move((dx<0?1:-1)*(rtl?-1:1));
    };
    dialog.addEventListener('keydown',e=>{
      if(keys.size<2||e.altKey||e.metaKey||e.ctrlKey)return;
      const delta={ArrowLeft:rtl?1:-1,ArrowRight:rtl?-1:1,ArrowUp:-1,ArrowDown:1}[e.key];
      if(!delta||(!strip.contains(e.target)&&['ArrowUp','ArrowDown'].includes(e.key)))return;
      e.preventDefault();move(delta);
      if(strip.contains(e.target))keys.get(selected).button.focus({preventScroll:true});
    });
    add([src]);
    if(a.dataset.offerImages){
      try{add(JSON.parse(a.dataset.offerImages))}catch{}
    }
    const key=a.dataset.albumKey;
    if(key&&/^[\w-]{24}$/.test(key)){
      fetch('https://api.findzia.com/api/listings/discover/album?key='+key,{
        signal:controller.signal,credentials:'omit',referrerPolicy:'no-referrer',cache:'no-store'
      }).then(r=>r.ok?r.json():null).then(data=>{
        if(dialog.open)add(data?.images);
      }).catch(()=>{}); // The catalog photos remain usable while offline.
    }
  }
  function marketPrice(a,content,dialog,lang){
    const prices=a.querySelector('.discover-price');
    const merchant=a.querySelector('.discover-merchant');
    const block=node('div','pricing');
    content.append(block);
    const render=()=>{
      const source=prices?.querySelector('.discover-original');
      const local=prices?.querySelector('bdi:not(.discover-original)');
      const name=merchant?.textContent.replace(/\s*↗︎?\s*$/,'').trim();
      block.replaceChildren();
      if(!source?.dataset.currency || !local?.dataset.currency){
        for(const item of [local,source])if(item)block.append(node('div',item===local?'price':'meta',item.textContent));
        if(name)block.append(node('div','meta',name));
        return;
      }
      const [approx,label]=priceCopy[lang]||priceCopy.en;
      const row=node('div','local'),amount=node('bdi','amount');
      amount.dir=dialog.dir;
      const formatter=el=>new Intl.NumberFormat(lang==='ar'&&el.dataset.currency==='USD'?'en':lang,
        {style:'currency',currency:el.dataset.currency});
      for(const part of formatter(local).formatToParts(Number(local.dataset.amount))){
        amount.append(part.type==='currency'?node('span','unit',part.value):part.value);
      }
      const hint=node('span','approx',approx);
      if(['zh','ja','ko','hi','ur','tr','ru','id','ms'].includes(lang))row.append(hint,amount);
      else row.append(amount,hint);
      const details=node('div','store-line'),store=node('span','store',label);
      const original=node('bdi','source',formatter(source).format(Number(source.dataset.amount)));
      original.dir=dialog.dir;
      store.append(' ',original);
      details.append(store);
      if(name){
        const seller=node('span','seller');
        seller.append(node('bdi','merchant',name));
        details.append(seller);
      }
      block.append(row,details);
    };
    render();
    // A fast tap can open the sheet before the card's exchange rate arrives.
    if(prices?.querySelector('bdi[data-amount]')&&!prices.querySelector('.discover-original')){
      prices.addEventListener('offerconversion',render,{once:true});
      dialog.addEventListener('close',()=>prices.removeEventListener('offerconversion',render),{once:true});
    }
  }
  function preview(a,url) {
    const doc=document.documentElement;
    const lang=(a.closest('.fz-home')?.dataset.lang||doc.lang||'en').split('-')[0];
    const [close,visit,note]=strings[lang]||strings.en;
    const market=a.parentElement?.classList.contains('market-offer');
    const get=selector=>a.querySelector(selector)?.textContent.trim()||'';
    const heading=get(market?'strong':'.fz-medium-title,.fz-tile-title') ||
      (a.getAttribute('aria-label')||'').split(' · ').slice(1,-1).join(' · ') || '';
    const domain=url.hostname.replace(/^www\./,'');
    const dialog=node('dialog','preview');
    dialog.id='fz-offer-preview';
    dialog.dataset.offerPreview='';
    dialog.dir=['ar','ur'].includes(lang)?'rtl':'ltr';
    dialog.toggleAttribute('data-dark',doc.dataset.theme==='dark' || !!a.closest('[data-theme="dark"],.is-dark'));
    dialog.setAttribute('aria-label',heading||domain);
    if (!document.getElementById('fz-offer-style')) {
      const style=document.createElement('style');style.id='fz-offer-style';style.textContent=css;document.head.append(style);
    }
    const bar=node('div','bar'), x=node('button','x','×');
    // Start on the header so the close button only shows focus when tabbed to.
    bar.tabIndex=-1;bar.autofocus=true;
    x.type='button';x.setAttribute('aria-label',close);x.onclick=()=>dialog.close();
    const host=node('div','domain',domain);host.title=url.hostname;bar.append(x,host);
    const content=node('div','content');
    gallery(a,content,dialog,heading);
    const line=(name,value)=>{
      if(!value)return;
      const el=node(name==='title'?'h2':'div',name,value);el.dir='auto';el.style.textAlign=dialog.dir==='rtl'?'right':'left';content.append(el);
    };
    line('title',heading);
    if(market){
      marketPrice(a,content,dialog,lang);
      for(const el of a.querySelectorAll('small:not(.discover-merchant),.price-alert'))line('meta',el.textContent.replace(/\s*↗︎?\s*$/,''));
    } else {
      line('price',get('.fz-tile-price,.fz-quick-price,.fz-saved-price'));
      line('meta',get('.fz-medium-store,.fz-tile-store,.fz-saved-store'));
      line('meta',get('.fz-medium-description'));
    }
    const footer=node('div','footer'),go=node('a','go',visit);
    go.href=a.href;go.target='_blank';go.rel=a.rel;go.relList.add('noopener');
    if(a.referrerPolicy)go.referrerPolicy=a.referrerPolicy;
    if(!market)go.dataset.offerOutbound=a.matches('.fz-saved-link')?'saved':a.matches('.fz-quick-card')?'recommendation':'results';
    const arrow=node('span','arrow','↗');arrow.setAttribute('aria-hidden','true');go.append(arrow);
    const hint=node('div','note',note);hint.id='fz-offer-note';go.setAttribute('aria-describedby',hint.id);
    footer.append(go,hint);dialog.append(bar,content,footer);
    let start;
    bar.onpointerdown=e=>{if(e.isPrimary && e.target!==x){start=e.clientY;bar.setPointerCapture(e.pointerId)}};
    bar.onpointercancel=()=>{start=undefined};
    bar.onpointerup=e=>{if(start!=null && e.clientY-start>65)dialog.close();start=undefined};
    dialog.onclick=e=>{
      if(e.target!==dialog)return;
      const r=dialog.getBoundingClientRect();
      if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close();
    };
    dialog.onclose=()=>{
      doc.removeAttribute('data-offer-open');dialog.remove();
      if(a.isConnected)a.focus({preventScroll:true});
    };
    document.body.append(dialog);
    try {dialog.showModal()} catch {dialog.remove();return false}
    doc.setAttribute('data-offer-open','');
    return true;
  }
  document.addEventListener('click',event=>{
    if(event.defaultPrevented||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
    const a=event.target.closest?.(cards);
    if(!a || a.hasAttribute('download') || document.getElementById('fz-offer-preview'))return;
    let url;
    try{url=new URL(a.href)}catch{return}
    if(!/^https?:$/.test(url.protocol)||url.origin===location.origin||/^(www\.)?findzia\.com$/i.test(url.hostname))return;
    if(!url.hostname||url.username||url.password){event.preventDefault();return}
    if(preview(a,url))event.preventDefault();
  });
})();
