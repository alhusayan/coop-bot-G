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
  const commissionCopy = {
    ar:'قد تحصل فايندزيا على عمولة إذا اشتريت عبر هذا الرابط.',
    en:'Findzia may earn a commission if you buy through this link.',
    nl:'Findzia kan een commissie ontvangen als je via deze link koopt.',
    fr:'Findzia peut toucher une commission si vous achetez via ce lien.',
    de:'Findzia erhält möglicherweise eine Provision, wenn du über diesen Link kaufst.',
    es:'Findzia puede recibir una comisión si compras a través de este enlace.',
    it:'Findzia potrebbe ricevere una commissione se acquisti tramite questo link.',
    pt:'A Findzia pode receber uma comissão se comprar através deste link.',
    tr:'Bu bağlantıdan alışveriş yaparsanız Findzia komisyon kazanabilir.',
    ru:'Findzia может получить комиссию за покупку по этой ссылке.',
    zh:'通过此链接购买，Findzia 可能会获得佣金。',
    ja:'このリンクから購入すると、Findzia が手数料を受け取る場合があります。',
    ko:'이 링크로 구매하면 Findzia가 수수료를 받을 수 있습니다.',
    hi:'इस लिंक से खरीदने पर Findzia को कमीशन मिल सकता है।',
    ur:'اس لنک سے خریداری پر Findzia کو کمیشن مل سکتا ہے۔',
    id:'Findzia dapat menerima komisi jika Anda membeli melalui tautan ini.',
    ms:'Findzia mungkin menerima komisen jika anda membeli melalui pautan ini.'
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
    #fz-offer-preview .op-bar{direction:ltr;display:grid;grid-template-columns:44px minmax(0,1fr) 44px;align-items:center;gap:6px;padding:12px clamp(20px,calc(7% - 5px),27px);flex:none;touch-action:none}
    #fz-offer-preview .op-x{font:400 30px/1 system-ui;width:44px;height:44px;border:0;border-radius:50%;color:var(--ink);background:var(--soft);cursor:pointer;padding:0}
    #fz-offer-preview .op-save:not([hidden]){display:grid;place-items:center;width:44px;height:44px;padding:0;background:var(--soft);border:0;border-radius:50%;color:var(--ink);cursor:pointer;touch-action:manipulation}
    #fz-offer-preview .op-save svg{width:23px;height:23px;stroke:currentColor;stroke-width:1.8;stroke-linejoin:round;fill:none}
    #fz-offer-preview .op-save:disabled{opacity:.5}
    #fz-offer-preview .op-save[aria-pressed=true]{color:var(--accent)}
    #fz-offer-preview .op-save[aria-pressed=true] svg{fill:currentColor}
    #fz-offer-preview .op-saved-notice{position:absolute;z-index:4;top:64px;left:50%;transform:translateX(-50%);width:max-content;max-width:90%;pointer-events:none}
    #fz-offer-preview .op-saved-notice:not(:empty){border-radius:22px;background:var(--accent);color:var(--on);padding:6px 15px;font-size:14px;font-weight:600}
    #fz-offer-preview .op-domain{font-weight:700;text-align:center;direction:ltr;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
    #fz-offer-preview .op-content{padding:0 20px;overflow:auto;overscroll-behavior:contain;min-height:0;overflow-wrap:anywhere}
    #fz-offer-preview .op-gallery{
      position:relative;margin-bottom:14px;--rail:clamp(44px,14%,58px);--space:0px}
    #fz-offer-preview .op-gallery[data-album]{--space:calc(var(--rail) + 14px)}
    #fz-offer-preview .op-gallery [hidden],#fz-offer-preview .op-gallery[hidden]{display:none!important}
    /* Size the stage once per album, independent of which thumbnail is active. */
    #fz-offer-preview .op-gallery::before{content:"";display:block;width:calc(100% - var(--space));
      aspect-ratio:var(--shape,1);max-height:min(clamp(150px,46dvh,380px),var(--op-room,380px))}
    #fz-offer-preview .op-photo{display:block;position:absolute;top:0;inset-inline-start:0;margin:0;
      width:calc(100% - var(--space));height:100%;object-fit:contain;border-radius:16px;
      touch-action:pan-y pinch-zoom;user-select:none;background:transparent}
    #fz-offer-preview .op-thumbs{position:absolute;top:0;bottom:0;inset-inline-end:0;width:var(--rail);
      display:flex;flex-direction:column;gap:8px;overflow-x:hidden;overflow-y:auto;scroll-snap-type:y mandatory;
      overscroll-behavior-y:contain;scrollbar-width:none;touch-action:pan-y pinch-zoom}
    #fz-offer-preview .op-thumbs::-webkit-scrollbar{display:none}
    #fz-offer-preview .op-thumb{position:relative;flex:0 0 var(--thumb-size,auto);scroll-snap-align:start;width:100%;height:auto;aspect-ratio:1;
      margin:0;padding:0;min-width:0;min-height:44px;border:0;border-radius:10px;background:var(--soft);
      cursor:pointer;overflow:hidden}
    #fz-offer-preview .op-thumb[aria-pressed=true]::after{content:"";position:absolute;inset:0;
      border-radius:inherit;box-shadow:inset 0 0 0 2px var(--accent)}
    #fz-offer-preview .op-thumb:focus-visible{outline-offset:-4px}
    #fz-offer-preview .op-mini{position:absolute;inset:0;display:block;width:100%;height:100%;object-fit:contain}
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
    #fz-offer-preview .op-contacts{display:flex;background:var(--accent);color:var(--on);border-radius:34px;overflow:hidden;padding-inline:4px}
    #fz-offer-preview .op-contact{display:flex;flex:1 1 0;align-items:center;justify-content:center;flex-direction:column;
      position:relative;min-width:0;min-height:64px;gap:3px;padding:6px 1px;text-decoration:none;
      color:inherit;background:transparent;font:650 clamp(10px,2.95vw,12px)/1.32 "DM Sans",Cairo,system-ui,sans-serif;
      overflow-wrap:anywhere;-webkit-tap-highlight-color:transparent}
    #fz-offer-preview .op-contact:only-child{flex-direction:row;gap:9px;font-size:16px;min-height:52px}
    #fz-offer-preview .op-contact+.op-contact::before{content:"";position:absolute;inset-inline-start:0;top:28%;height:44%;width:1px;background:currentColor;opacity:.25}
    #fz-offer-preview .op-contact svg{width:24px;height:24px;display:block;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
    #fz-offer-preview .op-contact:focus-visible{outline:2px solid var(--on);outline-offset:-5px;border-radius:22px}
    #fz-offer-preview .op-contact:is(:hover,:active){background:#80808033}
    #fz-offer-preview .op-listing-body{display:flow-root}
    #fz-offer-preview .op-rating{border-top:1px solid var(--soft);margin-top:2px;font-size:14px}
    #fz-offer-preview .op-rating-head{cursor:pointer;display:flex;align-items:center;gap:7px;min-height:44px;color:var(--accent);list-style:none;font-weight:650}
    #fz-offer-preview .op-rating-head::-webkit-details-marker{display:none}
    #fz-offer-preview .op-rating-head::after{content:"";width:7px;height:7px;transform:rotate(45deg) translateY(-2px);border:solid currentColor;border-width:0 1.7px 1.7px 0;margin-inline-start:auto;margin-inline-end:6px}
    #fz-offer-preview .op-rating[open] summary::after{transform:rotate(225deg)}
    #fz-offer-preview .op-star{color:#c27b38;font-size:19px}
    #fz-offer-preview .op-rating-n{color:var(--sub);font-weight:500}
    #fz-offer-preview .op-breakdown{margin:0 0 8px;padding:14px;background:var(--soft);border-radius:16px}
    #fz-offer-preview .op-metric{display:grid;grid-template-columns:minmax(35%,auto) 1fr auto;align-items:center;gap:10px;margin-bottom:8px}
    #fz-offer-preview .op-meter{overflow:hidden;background:#87998c35;border-radius:5px;height:6px}
    #fz-offer-preview .op-fill{background:var(--accent);display:block;height:100%;border-radius:inherit}
    #fz-offer-preview .op-value{font-variant-numeric:tabular-nums;font-weight:700;white-space:nowrap}
    #fz-offer-preview .op-basis{font-size:12px;color:var(--sub);margin:6px 0 12px}
    #fz-offer-preview .op-basis:last-child{margin-bottom:0}
    #fz-offer-preview .op-caution{font-size:13px;border-inline-start:3px solid #cd8743;padding-inline-start:9px;margin-bottom:8px}
    #fz-offer-preview .op-facts{display:flex;align-items:center;justify-content:space-between;gap:0 10px;flex-wrap:wrap;color:var(--sub);font-size:14px}
    #fz-offer-preview .op-place{display:flex;align-items:baseline;gap:6px;flex-wrap:wrap}
    #fz-offer-preview .op-date{white-space:nowrap}
    #fz-offer-preview .op-more{display:inline-flex;gap:8px;align-items:center;justify-content:center;font:inherit;font-weight:650;
      background:none;border:0;color:var(--accent);min-height:44px;cursor:pointer;padding:0 3px}
    #fz-offer-preview .op-more::after{content:"";width:7px;height:7px;border:solid currentColor;border-width:0 1.7px 1.7px 0;transform:translateY(-2px) rotate(45deg)}
    #fz-offer-preview .op-more[aria-expanded=true]::after{transform:translateY(2px) rotate(225deg)}
    #fz-offer-preview .op-full[hidden]{display:none}
    #fz-offer-preview .op-full{padding:6px 0;border-top:1px solid var(--soft)}
    #fz-offer-preview .op-description{white-space:pre-line;font-size:15px;margin:12px 0 6px}
    #fz-offer-preview .op-report{display:inline-flex;align-items:center;min-height:40px;color:var(--sub);font-size:13px;text-decoration:underline;text-underline-offset:3px}
    #fz-offer-preview .op-status{text-align:center;padding:28px 0;color:var(--sub)}
    #fz-offer-preview .op-status[aria-busy=true]{padding:0;font-size:0}
    #fz-offer-preview .op-status[aria-busy=true]::before,#fz-offer-preview .op-status[aria-busy=true]::after{
      content:"";display:block;border-radius:16px;background:var(--soft);height:clamp(110px,38dvh,320px)}
    #fz-offer-preview .op-status[aria-busy=true]::after{height:16px;margin:20px 0 38px;width:72%;box-shadow:0 28px var(--soft)}
    #fz-offer-preview .op-wait{height:64px;border-radius:34px;background:var(--soft)}
    @media(prefers-reduced-motion:no-preference){
      #fz-offer-preview .op-status[aria-busy=true],#fz-offer-preview .op-wait{animation:fzListingPulse 1.25s ease-in-out infinite alternate}
      @keyframes fzListingPulse{to{opacity:.48}}
    }
    #fz-offer-preview .op-retry{font:inherit;color:var(--accent);background:var(--soft);padding:10px 24px;border:0;border-radius:24px;cursor:pointer}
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
  function gallery(a,content,dialog,heading,listingPhotos,privateAlbum=false) {
    const original=a.querySelector('img');
    const src=original?.currentSrc||original?.src;
    const box=node('div','gallery'), photo=node('img','photo'), strip=node('div','thumbs');
    box.append(photo,strip);
    box.hidden=strip.hidden=true;
    content.append(box);
    photo.alt=heading;photo.referrerPolicy='no-referrer';photo.draggable=false;
    const rtl=dialog.dir==='rtl';
    const keys=new Map();
    const controller=new AbortController();
    dialog.addEventListener('close',()=>controller.abort(),{once:true});
    let selected;
    // Fit whole thumbnails to the full height of the main image, including after a viewport rotation.
    if(window.ResizeObserver){
      const observer=new ResizeObserver(()=>{
        const {height,width}=strip.getBoundingClientRect();
        if(!height||!width||!strip.firstElementChild)return;
        const styles=getComputedStyle(strip), gap=parseFloat(styles.rowGap)||0;
        const minimum=parseFloat(getComputedStyle(strip.firstElementChild).minHeight)||44;
        const rows=Math.max(1,Math.min(Math.floor((height+gap)/(minimum+gap)),Math.round((height+gap)/(width+gap))));
        strip.style.setProperty('--thumb-size',((height+gap)/rows-gap)+'px');
        reveal();
      });
      observer.observe(strip);
      dialog.addEventListener('close',()=>observer.disconnect(),{once:true});
    }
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
      if(scroll)reveal();
    }
    function update(){
      box.hidden=!keys.size;
      strip.hidden=keys.size<2;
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
        if(privateAlbum&&!/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(raw))continue;
        if(!privateAlbum&&url.protocol!=='https:'&&!(raw===src&&/^(http:|blob:|data:image\/)/i.test(raw)))continue;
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
        mini.dataset.full=url.href;mini.src=thumb.href;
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
    if(listingPhotos){add(listingPhotos);return}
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
  // Public listing data is requested only when the shopper opens an ad.
  const listingCopy={
    en:['Message','Call','Email','Report listing','Listing unavailable','Try again','Listing price'],
    ar:['مراسلة','اتصال','بريد','الإبلاغ عن الإعلان','الإعلان غير متاح','حاول مرة ثانية','سعر الإعلان'],
    fr:['Chat','Appeler','E-mail','Signaler l’annonce','Annonce indisponible','Réessayer','Prix affiché'],
    de:['Chat','Anrufen','E-Mail','Anzeige melden','Anzeige nicht verfügbar','Erneut versuchen','Angebotspreis'],
    es:['Chat','Llamar','Correo','Denunciar anuncio','Anuncio no disponible','Reintentar','Precio del anuncio'],
    it:['Chat','Chiama','Email','Segnala annuncio','Annuncio non disponibile','Riprova','Prezzo annunciato'],
    pt:['Chat','Ligar','E-mail','Denunciar anúncio','Anúncio indisponível','Tentar novamente','Preço anunciado'],
    tr:['Sohbet','Ara','E-posta','İlanı bildir','İlan mevcut değil','Tekrar dene','İlan fiyatı'],
    ru:['Чат','Звонок','Почта','Пожаловаться','Объявление недоступно','Повторить','Цена в объявлении'],
    zh:['聊天','致电','邮件','举报广告','信息不可用','重试','标价'],
    ja:['チャット','電話','メール','掲載内容を報告','掲載情報がありません','再試行','掲載価格'],
    ko:['채팅','전화','이메일','광고 신고','등록 정보가 없습니다','다시 시도','판매가'],
    hi:['चैट','कॉल','ईमेल','विज्ञापन की शिकायत करें','विज्ञापन उपलब्ध नहीं है','पुनः प्रयास करें','विज्ञापन मूल्य'],
    ur:['چیٹ','کال','ای میل','اشتہار کی رپورٹ کریں','اشتہار دستیاب نہیں','دوبارہ کوشش کریں','اشتہاری قیمت'],
    id:['Chat','Telepon','Email','Laporkan iklan','Iklan tidak tersedia','Coba lagi','Harga iklan'],
    ms:['Sembang','Telefon','E-mel','Laporkan iklan','Iklan tidak tersedia','Cuba lagi','Harga iklan'],
    nl:['Chat','Bellen','E-mail','Advertentie melden','Advertentie niet beschikbaar','Opnieuw proberen','Vraagprijs']
  };
  const icons={
    chat:'<path d="M5 17a8 8 0 0 1-2-5.5C3 6.8 7 3 12 3s9 3.8 9 8.5S17 20 12 20c-1.3 0-2.5-.2-3.6-.7L3 21z"/><path stroke-width="2.7" d="M8 11.5h.01m4 0h.01m4 0h.01"/>',
    sms:'<path d="M5 3.5h14a2.5 2.5 0 0 1 2.5 2.5v9a2.5 2.5 0 0 1-2.5 2.5H10l-5.5 4v-4a2.5 2.5 0 0 1-2-2.5V6A2.5 2.5 0 0 1 5 3.5Z"/><path d="M7 8.5h10M7 12.5h6"/>',
    call:'<path d="m5.3 3.6 2.5-.4c.5-.1 1 .2 1.2.7l1.3 3.3c.2.5.1 1-.3 1.4l-1.8 1.8a13.5 13.5 0 0 0 5.5 5.5l1.8-1.8c.4-.4.9-.5 1.4-.3l3.2 1.3c.5.2.8.7.8 1.2l-.4 2.5a2.3 2.3 0 0 1-2.5 2C10.4 20 4 13.6 3.3 6.1a2.3 2.3 0 0 1 2-2.5Z"/>',
    wa:'<path d="M20.8 11.8a8.8 8.8 0 0 1-13 7.8L3 21l1.4-4.6a8.8 8.8 0 1 1 16.4-4.6Z"/><path fill="currentColor" stroke="none" d="M9.1 7.4c-.3-.5-.8-.5-1.1-.3-.7.4-1 1.1-.8 2.2.5 3.1 4.1 6.6 7.3 7.1 1 .2 1.8-.3 2.1-1.1.2-.4.2-.8-.2-1l-2-1c-.4-.2-.6 0-.8.3l-.6.7c-1.5-.6-2.9-1.9-3.5-3.2l.7-.9c.2-.3.2-.5.1-.8Z"/>',
    email:'<rect x="2.8" y="5" width="18.4" height="14" rx="3.4"/><path d="m4.2 7 6.5 5.2c.8.6 1.8.6 2.6 0L19.8 7"/>',
  };
  function listingContacts(footer,ad,id,lang){
    const [chat,call,email]=listingCopy[lang]||listingCopy.en;
    const row=node('div','contacts');
    function channel(key,label,href,target){
      const link=node('a','contact',label);
      link.href=href;link.dataset.channel=key;
      if(target){link.target=target;link.rel='noopener noreferrer'}
      const icon=document.createElementNS('http://www.w3.org/2000/svg','svg');
      icon.setAttribute('viewBox','0 0 24 24');icon.setAttribute('aria-hidden','true');
      icon.innerHTML=icons[key];link.prepend(icon);row.append(link);
    }
    if(ad.own && (ad.allow_chat??true)){
      channel('chat',lang==='ar'?'رسائل إعلاني':'Listing messages','/sell?view=messages&listing='+id,window===window.top?'':'_top');
      footer.replaceChildren(row);return;
    }
    if(ad.allow_chat??true)channel('chat',chat,'/sell?view=messages&listing='+id,window===window.top?'':'_top');
    const phone=String(ad.contact_phone||ad.phone||'').trim();
    if(/^\+[1-9]\d{6,14}$/.test(phone)){
      if(ad.whatsapp===true||ad.whatsapp===1)channel('wa',lang==='ar'?'واتساب':'WhatsApp','https://wa.me/'+phone.slice(1),'_blank');
      if(ad.allow_call??true)channel('call',call,'tel:'+phone);
      if(ad.allow_sms??true)channel('sms','SMS','sms:'+phone);
    }
    if(/^[^\s@]+@[^\s@]+$/.test(ad.seller_email||'')){
      channel('email',email,'mailto:'+encodeURIComponent(ad.seller_email).replace('%40','@'));
    }
    if(row.childElementCount===1&&row.firstChild.dataset.channel==='chat'&&['ar','en'].includes(lang)){
      row.firstChild.lastChild.textContent=lang==='ar'?'راسل البائع':'Message seller';
    }
    footer.replaceChildren(row);
  }
  function sellerRating(ad,body,full,lang){
    const r=ad.seller_rating;
    if(!r)return;
    const ar=lang==='ar',rated=!!r.count,measured=Number.isFinite(r.reply_percent);
    if(!rated&&!measured){
      full.append(node('div','meta',ar?'تقييم البائع متاح بعد تقييم ٣ مشترين مختلفين.':'Seller score available after 3 different buyers rate their experience.'));
      return;
    }
    const box=node('details','rating'),head=node('summary','rating-head');
    const num=n=>new Intl.NumberFormat(lang).format(n);
    const score=n=>new Intl.NumberFormat(lang,{minimumFractionDigits:1,maximumFractionDigits:1}).format(n);
    if(rated){
      const star=node('span','star','★');star.setAttribute('aria-hidden','true');
      head.append(star,node('bdi','score',score(r.score)+' / 5'),
        node('span','rating-label',ar?'تقييم البائع':'Seller rating'),
        node('span','rating-n','('+num(r.count)+')'));
    }else{
      head.append(node('span','rating-label',ar?'الرد خلال ٢٤ ساعة':'Replies within 24 hours'),
        node('bdi','score',num(r.reply_percent)+'%'));
    }
    const panel=node('div','breakdown');
    const metric=(label,value,percent)=>{
      const row=node('div','metric'),bar=node('span','meter'),fill=node('i','fill');
      fill.style.width=percent+'%';bar.setAttribute('aria-hidden','true');bar.append(fill);
      row.append(node('span','metric-name',label),bar,node('bdi','value',value));panel.append(row);
    };
    if(rated){
      metric(ar?'سرعة الرد':'Response speed',score(r.speed)+' / 5',r.speed*20);
      metric(ar?'المصداقية':'Reliability',score(r.credibility)+' / 5',r.credibility*20);
      panel.append(node('p','basis',ar?'متوسط تقييمات المراسلة خلال آخر ٣٦٥ يومًا. لا تؤكد فايندزيا إتمام الشراء.':
        'Based on conversations in the last 365 days. Purchases are not verified by Findzia.'));
    }
    if(measured){
      metric(ar?'الرد خلال ٢٤ ساعة':'Replies within 24h',num(r.reply_percent)+'%',r.reply_percent);
      panel.append(node('p','basis',ar?'من أول استفسار لكل مشترٍ خلال آخر ٩٠ يومًا، بعد مرور يوم كامل. عدد المشترين '+num(r.enquiries):
        'First enquiries from '+num(r.enquiries)+' buyers in the last 90 days, excluding the last 24 hours.'));
    }
    box.append(head,panel);
    // Keep the contact bar in place and let the expanded breakdown scroll.
    box.ontoggle=()=>{if(box.open)requestAnimationFrame(()=>box.scrollIntoView({block:'nearest'}))};
    body.append(box);
    if(r.caution)body.append(node('div','caution',ar?'تكررت تقييمات منخفضة للمصداقية. تأكّد من التفاصيل قبل الدفع.':
      'Repeated low reliability ratings. Check the details before paying.'));
  }
  function listingBody(a,id,dialog,content,footer,lang,direct,draft){
    const [,,,report,missing,retry]=listingCopy[lang]||listingCopy.en;
    const endpoint='https://api.findzia.com/api/listings/'+id;
    const body=node('div','listing-body'),full=node('div','full');
    full.hidden=true;full.id='op-listing-details';
    const adjust=()=>{
      const cap=parseFloat(getComputedStyle(dialog).maxHeight);
      const room=cap-dialog.querySelector('.op-bar').offsetHeight-footer.offsetHeight-body.offsetHeight-17;
      if(Number.isFinite(room))content.style.setProperty('--op-room',Math.max(135,Math.floor(room))+'px');
    };
    if(window.ResizeObserver){
      const observer=new ResizeObserver(adjust);
      [dialog,body,footer].forEach(el=>observer.observe(el));
      dialog.addEventListener('close',()=>observer.disconnect(),{once:true});
    }
    window.addEventListener('resize',adjust);
    dialog.addEventListener('close',()=>window.removeEventListener('resize',adjust),{once:true});
    const status=node('div','status','…');status.setAttribute('role','status');
    content.append(status);
    let timer,request,loaded=false,refresh=0;
    const delays=[1500,2500,4000,6500,10000,15000,20000];
    dialog.addEventListener('close',()=>{clearTimeout(timer);request?.abort()},{once:true});
    function render(ad){
      if(!draft)dialog.querySelector('.op-save').updateListing({title:ad.title,store:'Findzia',image:ad.has_photo?endpoint+'/photo?small=true':''},ad);
      if(!loaded){
        content.replaceChildren();
        if(draft){
          if(ad.photos.length)gallery(a,content,dialog,ad.title,ad.photos,true);
          full.hidden=false;
        }else if(ad.has_photo){
          const count=Math.min(250,1+Math.max(0,Number(ad.extra_count)||0));
          const photos=Array.from({length:count},(_,i)=>endpoint+'/photo'+(i?'?position='+i:''));
          gallery(a,content,dialog,ad.title,photos);
        }
        content.append(body,full);
      }
      dialog.setAttribute('aria-label',ad.title);
      if(direct&&document.getElementById('listing-app'))document.title=ad.title+' · Findzia';
      const photo=content.querySelector('.op-photo');
      if(photo)photo.alt=ad.title;
      body.replaceChildren();full.replaceChildren();
      const line=(kind,value,parent=body)=>{
        if(!value)return;
        const el=node(kind==='title'?'h2':'div',kind,value);
        el.dir='auto';el.style.textAlign=dialog.dir==='rtl'?'right':'left';parent.append(el);
      };
      line('title',ad.title);
      if(Number(ad.price)>0&&Number.isFinite(Number(ad.price))&&/^[A-Z]{3}$/.test(ad.currency)){
        marketPrice(a,body,dialog,lang,ad);
      }
      let country=ad.country;
      try{country=new Intl.DisplayNames([lang],{type:'region'}).of(ad.country.toUpperCase())}catch{}
      const row=node('div','facts'),place=node('div','place');
      if(country)place.append(node('bdi','country',country));
      if(ad.published){
        const date=new Intl.DateTimeFormat(lang+'-u-ca-gregory',{day:'numeric',month:'short',year:'numeric'}).format(new Date(ad.published*1000));
        place.append(node('span','date',(country?'· ':'')+date));
      }
      const more=node('button','more',({ar:'التفاصيل',fr:'Détails',es:'Detalles',pt:'Detalhes',it:'Dettagli',
        tr:'Detaylar',ru:'Подробнее',zh:'详情',ja:'詳細',ko:'상세 정보',hi:'विवरण',ur:'تفصیلات',id:'Detail',ms:'Butiran'})[lang]||'Details');
      more.type='button';more.setAttribute('aria-controls',full.id);
      more.setAttribute('aria-expanded',String(!full.hidden));
      more.onclick=()=>{
        full.hidden=!full.hidden;more.setAttribute('aria-expanded',String(!full.hidden));
        content.scrollTop=full.hidden?0:content.scrollTop+row.getBoundingClientRect().top-content.getBoundingClientRect().top;
      };
      row.append(place,more);body.append(row);
      sellerRating(ad,body,full,lang);
      line('description',ad.description,full);
      line('meta',[ad.seller_name,ad.area].filter(Boolean).join(' · '),full);
      if(ad.offer_until&&typeof listingDates==='function')line('meta',listingDates(ad,lang,true),full);
      if(lang!=='en'&&ad.english){
        const translation=[ad.english.title,ad.english.description].filter(Boolean).join('\n');
        if(translation&&translation!==[ad.title,ad.description].filter(Boolean).join('\n'))line('meta',translation,full);
      }
      if(draft){
        footer.replaceChildren(node('div','meta',draft.note));
        adjust();loaded=true;return;
      }
      const flag=node('a','report',report);
      flag.href='mailto:info@findzia.com?subject='+encodeURIComponent(report+' · '+id);
      full.append(flag);
      listingContacts(footer,ad,id,lang);adjust();
      loaded=true;
    }
    async function load(){
      request=new AbortController();
      const timeout=setTimeout(()=>request.abort(),18000);
      if(!loaded){
        status.setAttribute('aria-busy','true');status.textContent='…';
        footer.replaceChildren(node('div','wait'));
      }
      let unavailable=false;
      try{
        if(draft){
          const ad=await draft.read();
          if(!dialog.open)return;
          if(!ad?.title)throw Error('draft');
          render(ad);return;
        }
        const headers={};
        try{
          const session=JSON.parse(sessionStorage.getItem('findzia-account-v1-session'));
          if(session?.access_token && session.expires_at*1000>Date.now())headers.Authorization='Bearer '+session.access_token;
        }catch{}
        const res=await fetch(endpoint+'?lang='+lang,{headers,redirect:'error',cache:'no-store',credentials:'omit',signal:request.signal});
        unavailable=[403,404,410].includes(res.status);
        if(!res.ok)throw Error('listing');
        const ad=await res.json();
        if(!dialog.open)return;
        if(!ad?.title||(ad.id&&ad.id!==id))throw Error('listing');
        render(ad);
        if(ad.translating&&refresh<delays.length)timer=setTimeout(load,delays[refresh++]);
      }catch{
        if(!dialog.open||(loaded&&!unavailable))return;
        if(!draft&&unavailable){
          const country=previewCountry(),items=recent(country);
          const keep=items.filter(item=>savedIdentity(item.url)!=='listing:'+id);
          if(keep.length!==items.length)writeRecent(country,keep);
        }
        status.removeAttribute('aria-busy');status.textContent=missing;content.replaceChildren(status);footer.replaceChildren();
        if(!unavailable){
          const button=node('button','retry',retry);button.type='button';button.onclick=load;footer.append(button);
        }
      }finally{clearTimeout(timeout)}
    }
    load();
  }
  function marketPrice(a,content,dialog,lang,ad){
    const prices=a.querySelector('.discover-price');
    const merchant=a.querySelector('.discover-merchant');
    const block=node('div','pricing');
    content.append(block);
    const render=()=>{
      const source=prices?.querySelector('.discover-original');
      const local=prices?.querySelector('bdi:not(.discover-original)');
      const name=!ad&&merchant?.textContent.replace(/\s*↗︎?\s*$/,'').trim();
      block.replaceChildren();
      const formatter=currency=>new Intl.NumberFormat(lang==='ar'&&currency==='USD'?'en':lang,{style:'currency',currency});
      const money=(value,currency)=>{
        const amount=node('bdi','amount');amount.dir=dialog.dir;
        for(const part of formatter(currency).formatToParts(Number(value))){
          amount.append(part.type==='currency'?node('span','unit',part.value):part.value);
        }
        return amount;
      };
      // Only reuse a card's conversion if the public listing price is still current.
      if(ad&&(!local?.dataset.currency||source?.dataset.currency!==ad.currency||Number(source.dataset.amount)!==Number(ad.price))){
        const row=node('div','local');row.append(money(ad.price,ad.currency));block.append(row);return;
      }
      if(!source?.dataset.currency || !local?.dataset.currency){
        for(const item of [local,source])if(item)block.append(node('div',item===local?'price':'meta',item.textContent));
        if(name)block.append(node('div','meta',name));
        return;
      }
      const [approx,label]=priceCopy[lang]||priceCopy.en;
      const row=node('div','local'),amount=money(local.dataset.amount,local.dataset.currency);
      const hint=node('span','approx',approx);
      if(['zh','ja','ko','hi','ur','tr','ru','id','ms'].includes(lang))row.append(hint,amount);
      else row.append(amount,hint);
      const details=node('div','store-line'),store=node('span','store',ad?(listingCopy[lang]||listingCopy.en)[6]:label);
      const original=node('bdi','source',formatter(source.dataset.currency).format(Number(source.dataset.amount)));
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
  // Use the same device library as Smart Shopping. Never persist listing contact data.
  const savedKeys=['findzia-saved-products-v1','findzia-saved-v1'];
  const saveCopy={
    ar:['حفظ في المحفوظات','إزالة من المحفوظات','تم الحفظ','تمت الإزالة','تعذّر تحديث المحفوظات'],
    en:['Save product','Remove from saved','Saved','Removed','Could not update saved items'],
    nl:['Opslaan','Verwijderen','Opgeslagen','Verwijderd','Bijwerken mislukt'],
    fr:['Enregistrer','Retirer des favoris','Enregistré','Retiré','Échec de la mise à jour'],
    de:['Speichern','Entfernen','Gespeichert','Entfernt','Aktualisierung fehlgeschlagen'],
    es:['Guardar','Quitar de guardados','Guardado','Eliminado','No se pudo actualizar'],
    it:['Salva','Rimuovi','Salvato','Rimosso','Aggiornamento non riuscito'],
    pt:['Guardar','Remover','Guardado','Removido','Falha ao atualizar'],
    tr:['Kaydet','Kaldır','Kaydedildi','Kaldırıldı','Güncellenemedi'],
    ru:['Сохранить','Удалить','Сохранено','Удалено','Не удалось обновить'],
    zh:['收藏','取消收藏','已收藏','已取消收藏','无法更新收藏'],
    ja:['保存','保存を解除','保存しました','解除しました','更新できませんでした'],
    ko:['저장','저장 취소','저장됨','삭제됨','업데이트 실패'],
    hi:['सहेजें','हटाएँ','सहेजा गया','हटाया गया','अपडेट नहीं हुआ'],
    ur:['محفوظ کریں','ہٹائیں','محفوظ ہو گیا','ہٹا دیا گیا','تبدیلی محفوظ نہیں ہوئی'],
    id:['Simpan','Hapus','Disimpan','Dihapus','Gagal memperbarui'],
    ms:['Simpan','Alih keluar','Disimpan','Dialih keluar','Kemas kini gagal']
  };
  function safeLink(raw){
    if(!raw||typeof raw!=='string'||raw.length>3600)return '';
    try{
      const u=new URL(raw);
      if(u.protocol==='https:'&&!u.username&&!u.password)return u.href;
    }catch{}
    return '';
  }
  function listingId(u){
    const id=u.searchParams.get('id');
    return /^(www\.)?findzia\.com$/i.test(u.hostname)&&/^\/listing\/?$/.test(u.pathname)&&/^[a-f0-9]{32}$/.test(id||'')?id:null;
  }
  function savedIdentity(raw){
    const href=safeLink(raw);
    if(!href)return '';
    const u=new URL(href),id=listingId(u);
    if(id)return 'listing:'+id;
    const ebay=/^(www\.)?ebay\.com$/.test(u.hostname)&&u.pathname.match(/^\/itm\/(?:[^/]+\/)?(\d+)\/?$/);
    if(ebay)return 'ebay:'+ebay[1];
    for(const k of [...u.searchParams.keys()])if(/^(utm_|_gsid$|fbclid$|gclid$|srsltid$)/i.test(k))u.searchParams.delete(k);
    u.searchParams.sort();
    return u.href;
  }
  // Product previews belong to this tab, independently of bookmarks and search history.
  const previewKey='findzia-recent-offers-v1:', fallback=new Map();
  function historyEnabled(){
    try{return JSON.parse(localStorage.getItem('findzia-account-v1-preferences'))?.history!==false}catch{return true}
  }
  function previewCountry(){
    const code=window.fzUsageMarket||document.querySelector('[data-profile-market-select]')?.value;
    if(/^[A-Z]{2}$/.test(code))return code;
    try{return localStorage.getItem('findzia_manual_market_v1')||localStorage.getItem('findzia-market-country-v1')||'KW'}catch{return 'KW'}
  }
  function productLink(raw){
    const href=safeLink(raw);
    if(!href)return '';
    const u=new URL(href);
    if([...u.searchParams.keys()].some(k=>/^(?:access_token|token|signature|password|session|authorization|x-amz-signature)$/i.test(k)))return '';
    return href;
  }
  function recentProduct(item){
    const url=productLink(item?.url);
    if(!url||!item.title||typeof item.title!=='string')return null;
    const u=new URL(url);
    if((u.origin===location.origin||/^(www\.)?findzia\.com$/i.test(u.hostname))&&!listingId(u))return null;
    const price=Number(item.price),priced=Number.isFinite(price)&&price>0&&/^[A-Z]{3}$/.test(item.currency);
    return {
      names:Object.fromEntries(['ar','en'].filter(k=>typeof item.names?.[k]==='string').map(k=>[k,item.names[k].slice(0,300)])),
      expires:Number(item.expires)||undefined,url,title:item.title.slice(0,300),store:String(item.store||u.hostname).slice(0,100),
      image:productLink(item.image),images:Array.isArray(item.images)?item.images.slice(0,12).map(productLink).filter(Boolean):[],
      album_key:/^[\w-]{24}$/.test(item.album_key)?item.album_key:undefined,sponsored:item.sponsored===true,
      price:priced?price:undefined,currency:priced?item.currency:undefined,price_text:String(item.price_text||'').slice(0,70)
    };
  }
  function recent(country){
    if(!historyEnabled())return [];
    const key=previewKey+country;
    let rows=fallback.get(key);
    if(!rows)try{rows=JSON.parse(sessionStorage.getItem(key))}catch{}
    if(!Array.isArray(rows))return [];
    return rows.slice(0,6).map(recentProduct).filter(item=>item&&(!item.expires||item.expires*1000>Date.now()));
  }
  function writeRecent(country,rows,notify=true){
    const key=previewKey+country;
    try{
      if(rows.length)sessionStorage.setItem(key,JSON.stringify(rows));
      else sessionStorage.removeItem(key);
      fallback.delete(key);
    }catch{fallback.set(key,rows)}
    if(notify)window.dispatchEvent(new Event('findzia:recent-products'));
  }
  function rememberPreview(item,country){
    if(!historyEnabled()||!/^[A-Z]{2}$/.test(country))return;
    const product=recentProduct(item);
    if(!product)return;
    const id=savedIdentity(product.url);
    const rows=recent(country),prior=rows.find(row=>savedIdentity(row.url)===id);
    if(prior&&(prior.title===product.title||Object.values(prior.names).includes(product.title))){
      product.names=prior.names;
      product.title=prior.title;
    }
    const others=rows.filter(row=>row!==prior);
    writeRecent(country,[product,...others].slice(0,6));
  }
  // Only a short-lived selection of public product fields, never the shopper's query.
  const picksKey='findzia-market-picks-v1:';
  function setPicks(country,lang,items){
    const key=picksKey+country;
    const rows=historyEnabled()?items.map(recentProduct).filter(p=>p?.image&&p.price).slice(0,32):[];
    const data={lang,until:Date.now()+3600000,rows};
    try{
      if(rows.length)sessionStorage.setItem(key,JSON.stringify(data));
      else sessionStorage.removeItem(key);
      fallback.delete(key);
    }catch{fallback.set(key,data)}
  }
  function suggestions(country,lang,viewed){
    if(!historyEnabled())return [];
    const key=picksKey+country;
    let data=fallback.get(key);
    if(!data)try{data=JSON.parse(sessionStorage.getItem(key))}catch{}
    if(data?.lang!==lang||!(data.until>Date.now())||!Array.isArray(data.rows))return [];
    const keys=new Set(viewed.map(p=>savedIdentity(p.url)));
    return data.rows.slice(0,32).map(recentProduct).filter(p=>{
      if(!p?.image||!p.price||p.expires*1000<=Date.now())return false;
      const id=savedIdentity(p.url);
      if(!id||keys.has(id))return false;
      keys.add(id);return true;
    });
  }
  function clearPreviewHistory(){
    fallback.clear();
    try{
      for(const key of Object.keys(sessionStorage))if(key.startsWith(previewKey)||key.startsWith(picksKey))sessionStorage.removeItem(key);
    }catch{}
    window.dispatchEvent(new Event('findzia:recent-products'));
  }
  document.addEventListener('fz:history-cleared',clearPreviewHistory);
  window.addEventListener('storage',event=>{
    if((event.key==='findzia-account-v1-session'&&event.oldValue!==null)||
        (event.key==='findzia-account-v1-preferences'&&!historyEnabled())){
      clearPreviewHistory();return;
    }
    if(!event.key||event.key.startsWith(previewKey)||event.key==='findzia-account-v1-preferences'){
      window.dispatchEvent(new Event('findzia:recent-products'));
    }
  });
  function bookmark(a,url,id,heading,dialog,lang){
    const labels=saveCopy[lang]||saveCopy.en;
    const button=node('button','save'),notice=node('div','saved-notice');
    button.type='button';notice.setAttribute('role','status');dialog.append(notice);
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
    svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');
    const path=document.createElementNS(svg.namespaceURI,'path');
    path.setAttribute('d','M6 4.5Q6 3 7.5 3h9Q18 3 18 4.5V21l-6-4-6 4Z');
    svg.append(path);button.append(svg);
    const href=id?'https://findzia.com/listing?id='+id:safeLink(url.href);
    const key=savedIdentity(href),matches=x=>savedIdentity(x?.url)===key;
    if(!key){button.hidden=true;return button}
    const read=()=>savedKeys.map(k=>{
      const rows=JSON.parse(localStorage.getItem(k)??'[]');
      if(!Array.isArray(rows))throw Error('Invalid saved items');
      return rows;
    });
    function snapshot(){
      const get=selector=>a.querySelector(selector)?.textContent.trim()||'';
      const images=[...dialog.querySelectorAll('.op-mini')].slice(0,12).map(i=>safeLink(i.dataset.full||i.src)).filter(Boolean);
      const item=id?button.listing:{
        title:heading||a.querySelector('img')?.alt||url.hostname,
        store:get('.discover-merchant,.fz-medium-store,.fz-tile-store,.fz-saved-store').replace(/\s*↗︎?\s*$/,'')||url.hostname,
        image:safeLink(a.querySelector('img')?.src)||images[0]||'',images,
        album_key:a.dataset.albumKey, sponsored:a.relList.contains('sponsored'),
        price_text:get('.fz-tile-price,.fz-quick-price,.fz-saved-price,.discover-price bdi'),
        price:Number(a.dataset.storeAmount)||undefined,currency:a.dataset.storeCurrency
      };
      return {...item,url:href,saved_at:Date.now(),preview_v1:true};
    }
    let timer;
    function refresh(){
      let active=false;
      try{active=read().some(rows=>rows.some(matches))}catch{}
      button.disabled=!!id&&!button.listing&&!active;
      button.setAttribute('aria-pressed',String(active));
      button.title=labels[+active];button.setAttribute('aria-label',button.title);
    }
    const country=previewCountry();
    button.remember=()=>rememberPreview(snapshot(),country);
    button.updateListing=(item,ad)=>{
      button.listing=item;
      refresh();
      if(ad.kind==='product')rememberPreview({...item,url:href,price:ad.price,currency:ad.currency,expires:ad.expires_at},String(ad.country||country).toUpperCase());
    };
    button.onclick=()=>{
      try{
        const groups=read(),remove=groups.some(rows=>rows.some(matches));
        if(remove){
          groups.forEach((rows,i)=>{
            if(rows.some(matches))localStorage.setItem(savedKeys[i],JSON.stringify(rows.filter(x=>!matches(x))));
          });
        }else{
          if(id&&!button.listing)return;
          localStorage.setItem(savedKeys[0],JSON.stringify([...groups[0],snapshot()]));
        }
        notice.textContent=labels[remove?3:2];
        // Native storage notifications reach other tabs and frames only.
        window.dispatchEvent(new StorageEvent('storage',{key:savedKeys[0],storageArea:localStorage}));
      }catch{notice.textContent=labels[4]}
      refresh();clearTimeout(timer);timer=setTimeout(()=>notice.textContent='',1550);
    };
    refresh();
    window.addEventListener('storage',refresh);
    dialog.addEventListener('close',()=>{clearTimeout(timer);window.removeEventListener('storage',refresh)},{once:true});
    return button;
  }
  function cacheNames(country,lang,translations){
    const rows=recent(country);
    let changed=false;
    for(const row of rows){
      const name=translations.get(row.title);
      if(name&&row.names[lang]!==name){row.names[lang]=name;changed=true}
    }
    if(changed)writeRecent(country,rows,false);
  }
  window.FindziaBookmarks={recent,cacheNames,setPicks,suggestions,clearRecent:country=>writeRecent(country,[]),open(item,currency,onExit){
    const href=safeLink(item.url);
    if(!href||document.getElementById('fz-offer-preview'))return false;
    const u=new URL(href),id=listingId(u);
    if(!id&&(u.origin===location.origin||/^(www\.)?findzia\.com$/i.test(u.hostname)))return false;
    const images=Array.isArray(item.images)?item.images.slice(0,12).map(safeLink).filter(Boolean):[];
    const image=safeLink(item.image),lang=document.documentElement.lang||'en';
    const store=String(item.store||u.hostname),title=String(item.title||store);
    const card=!id&&window.FindziaDiscover?.offerCard?.({
      url:href,image,images,title,merchant:store,price:item.price,currency:item.currency,
      album_key:item.album_key,partner_id:item.sponsored?'saved':null
    },lang,new Set(),currency,false,true);
    if(card){
      const wrap=document.createElement('div');wrap.className='market-offer';wrap.append(card);
      return preview(card,u,null,onExit);
    }
    const a=document.createElement('a');a.href=href;a.rel='noopener noreferrer';
    if(!id){
      if(item.sponsored)a.relList.add('sponsored');
      if(image){const img=new Image();img.referrerPolicy='no-referrer';img.src=image;a.append(img)}
      a.dataset.offerImages=JSON.stringify(images);
      if(item.album_key)a.dataset.albumKey=item.album_key;
      for(const [key,value] of [['tile-title',title],['saved-price',item.price_text],['saved-store',store]]){
        const span=document.createElement('span');span.className='fz-'+key;span.textContent=value||'';a.append(span);
      }
    }
    return preview(a,u,id,onExit);
  }};
  // Safari can pan the document behind a modal even with overflow hidden.
  // Pin the page at its current offset, leaving native sheet scrolling intact.
  const openSheets=new Set();
  let restorePage;
  function showListingDialog(dialog){
    if(openSheets.has(dialog)&&dialog.open)return;
    if(!openSheets.size){
      const x=window.scrollX,y=window.scrollY,undo=[];
      function pin(element,styles){
        for(const [name,value] of Object.entries(styles)){
          const style=element.style,old=style.getPropertyValue(name),priority=style.getPropertyPriority(name);
          undo.push(()=>style.setProperty(name,old,priority));
          style.setProperty(name,value,'important');
        }
      }
      pin(document.documentElement,{overflow:'hidden','overscroll-behavior':'none'});
      pin(document.body,{position:'fixed',top:-y+'px',left:-x+'px',width:'100%',overflow:'hidden'});
      restorePage=()=>{
        for(const reset of undo)reset();
        window.scrollTo({left:x,top:y,behavior:'instant'});
      };
    }
    openSheets.add(dialog);
    function release(){
      if(dialog.open)return;
      dialog.removeEventListener('close',release,true);
      if(openSheets.delete(dialog)&&!openSheets.size){restorePage();restorePage=null;}
    }
    dialog.addEventListener('close',release,true);
    try{dialog.showModal();}catch(error){release();throw error;}
  }
  function preview(a,url,id,onExit,draft) {
    const doc=document.documentElement;
    const lang=(a.closest('.fz-home')?.dataset.lang||doc.lang||'en').split('-')[0];
    const [close,visit,note]=strings[lang]||strings.en;
    const market=a.parentElement?.classList.contains('market-offer');
    const get=selector=>a.querySelector(selector)?.textContent.trim()||'';
    const heading=get(market?'strong':'.fz-medium-title,.fz-tile-title') ||
      (a.getAttribute('aria-label')||'').split(' · ').slice(1,-1).join(' · ') || '';
    const domain=id?'Findzia':url.hostname.replace(/^www\./,'');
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
    const host=node('div','domain',draft?draft.label:domain);
    bar.append(x,host);
    if(!draft){host.title=url.hostname;bar.append(bookmark(a,url,id,heading,dialog,lang));}
    const content=node('div','content');
    const footer=node('div','footer');
    if(!id){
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
      const go=node('a','go',visit);
      go.href=a.href;go.target='_blank';go.rel=a.rel;go.relList.add('noopener');
      if(a.referrerPolicy)go.referrerPolicy=a.referrerPolicy;
      if(!market)go.dataset.offerOutbound=a.matches('.fz-saved-link')?'saved':a.matches('.fz-quick-card')?'recommendation':'results';
      const arrow=node('span','arrow','↗');arrow.setAttribute('aria-hidden','true');go.append(arrow);
      const message=go.relList.contains('sponsored')?(commissionCopy[lang]||commissionCopy.en):note;
      const hint=node('div','note',message);hint.id='fz-offer-note';go.setAttribute('aria-describedby',hint.id);
      footer.append(go,hint);
    }
    dialog.append(bar,content,footer);
    let start;
    bar.onpointerdown=e=>{if(e.isPrimary && !e.target.closest('button')){start=e.clientY;bar.setPointerCapture(e.pointerId)}};
    bar.onpointercancel=()=>{start=undefined};
    bar.onpointerup=e=>{if(start!=null && e.clientY-start>65)dialog.close();start=undefined};
    dialog.onclick=e=>{
      if(e.target!==dialog)return;
      const r=dialog.getBoundingClientRect();
      if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close();
    };
    dialog.onclose=()=>{
      doc.removeAttribute('data-offer-open');dialog.remove();
      if(onExit)onExit();
      else if(a.isConnected)a.focus({preventScroll:true});
    };
    document.body.append(dialog);
    try {if(document.getElementById('listing-app'))showListingDialog(dialog);else dialog.showModal()} catch {dialog.onclose=null;dialog.dispatchEvent(new Event('close'));dialog.remove();return false}
    doc.setAttribute('data-offer-open','');
    if(id)listingBody(a,id,dialog,content,footer,lang,!!onExit,draft);
    else dialog.querySelector('.op-save')?.remember?.();
    return true;
  }
  if(document.getElementById('listing-app')){
    window.FindziaShowListingDialog=showListingDialog;
    window.FindziaPreviewDraft=(trigger,id,label,note,read)=>preview(trigger,null,id,null,{label,note,read});
    window.FindziaPublicListing=(root,id,onExit)=>preview(root,new URL(location.href),id,onExit);
  }
  document.addEventListener('click',event=>{
    if(event.defaultPrevented||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
    const a=event.target.closest?.('a[href]');
    if(!a || a.hasAttribute('download') || document.getElementById('fz-offer-preview'))return;
    let url;
    try{url=new URL(a.href)}catch{return}
    if(!/^https?:$/.test(url.protocol))return;
    if(url.origin===location.origin||/^(www\.)?findzia\.com$/i.test(url.hostname)){
      const id=url.searchParams.get('id');
      if(/^\/listing\/?$/.test(url.pathname)&&/^[a-f0-9]{32}$/.test(id||'')&&preview(a,url,id))event.preventDefault();
      return;
    }
    if(!a.matches(cards))return;
    if(!url.hostname||url.username||url.password){event.preventDefault();return}
    if(preview(a,url))event.preventDefault();
  });
})();
