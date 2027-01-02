(()=>{
'use strict';
const $=s=>document.querySelector(s),all=s=>[...document.querySelectorAll(s)],html=document.documentElement;
const languages={ar:'العربية',en:'English',fr:'Français',de:'Deutsch',es:'Español',it:'Italiano',pt:'Português',tr:'Türkçe',ru:'Русский',zh:'中文',ja:'日本語',ko:'한국어',hi:'हिन्दी',ur:'اردو',id:'Indonesia',ms:'Melayu',nl:'Nederlands'};
const labels={
 ar:['وين نبدأ؟','تسوّق وقارن','منتجك الواحد','صمّم مساحتك','اطلب خدمة','حسابي','إغلاق','جاري الفتح…','حاول مرة ثانية','تعذّر فتح المشروع','اللغة','المظهر'],
 en:['Where shall we begin?','Shop & compare','Your one product','Design your space','Find a service','My account','Close','Opening…','Try again','Could not open project','Language','Appearance'],
 fr:['Par où commencer ?','Comparez les prix','Votre produit','Créez votre espace','Trouvez un service'],de:['Wo beginnen wir?','Preise vergleichen','Ihr Produkt','Raum gestalten','Service finden'],es:['¿Por dónde empezamos?','Compra y compara','Tu producto','Diseña tu espacio','Busca un servicio'],it:['Da dove iniziamo?','Acquista e confronta','Il tuo prodotto','Progetta il tuo spazio','Trova un servizio'],pt:['Por onde começamos?','Compre e compare','Seu produto','Crie seu espaço','Encontre um serviço'],tr:['Nereden başlayalım?','Alışveriş ve karşılaştırma','Tek ürünün','Alanını tasarla','Hizmet bul'],ru:['С чего начнём?','Сравните цены','Ваш товар','Создайте интерьер','Найдите услугу'],zh:['从哪里开始？','购物比价','你的单品','设计你的空间','寻找服务'],ja:['何から始めますか？','商品・価格を比較','あなたの一品','空間をデザイン','サービスを探す'],ko:['어디서 시작할까요?','쇼핑과 가격 비교','나만의 상품','공간 디자인','서비스 찾기'],hi:['कहाँ से शुरू करें?','खरीदें और तुलना करें','आपका एक उत्पाद','अपनी जगह सजाएँ','सेवा खोजें'],ur:['کہاں سے شروع کریں؟','خریدیں اور موازنہ کریں','آپ کی ایک چیز','اپنی جگہ سجائیں','خدمت تلاش کریں'],id:['Mulai dari mana?','Belanja & bandingkan','Satu produk Anda','Desain ruang Anda','Temukan layanan'],ms:['Mula dari mana?','Beli & bandingkan','Satu produk anda','Reka ruang anda','Cari perkhidmatan'],nl:['Waar beginnen we?','Winkel en vergelijk','Jouw ene product','Ontwerp je ruimte','Vind een dienst']
};
const keys=['choose','shop','one','space','services','account','close','loading','retry','error','language','appearance'];
const projects={market:{path:'/marketplace',title:'Findzia Market'},shop:{path:'/search',title:'Findzia'},one:{path:'/trial/one-55321448a0352f1ff18b',title:'Findzia One'},space:{path:'/space',title:'Findzia Space'},services:{path:'/trial/services',title:'Findzia Services'},account:{path:'/search',title:'Findzia'}};
const read=key=>{try{return localStorage.getItem(key)}catch{return null}},save=(key,value)=>{try{localStorage.setItem(key,value)}catch{}};
const validLang=value=>Object.hasOwn(languages,value)?value:'en';
const homeProject=html.dataset.homeProject==='space'?'space':'market';
const sessions=new Map();
let isReady=false,spaceScene=false,sectionLanding=false,noticeTimer=null,pendingQuery=null;
let queryFocused=false,childTyping=false,overlayOpen=false,sectionResults=false;
let searchMotion=null,searchOpening=false,searchViewport=null,sceneViewport=null;
// Let Arabic homepage links override the display language for this visit only.
const landingParams=new URL(location.href).searchParams;
const arabicLanding=location.pathname==='/' && landingParams.get('lang')==='ar' &&
 !landingParams.has('project') && !landingParams.has('q');
let lang=arabicLanding?'ar':validLang(read('findzia-lang')||html.lang),active=null,frame=null,loadTimer=null;
const header=$('#main-header'),search=$('#header-search'),query=$('#header-query');
const layer=$('#project-layer'),content=$('#project-content'),status=$('#layer-status'),retry=$('#retry-project');
window.FindziaHub=true;
// The payment SDK lives in the top document on Apple devices. Keep the
// initiating section in charge of prices, identity and server confirmation.
if (window.parent===window && (window.ApplePaySession || /iPhone|iPad|iPod|Macintosh/.test(window.navigator?.userAgent||''))) {
 let owner=null;
 window.FindziaHubWallet={
  available(child){
   return child===frame?.contentDocument && !frame.hidden && !owner;
  },
  mount(child,dialog,styles){
   if(!this.available(child))throw Error('checkout_pending');
   if(!document.getElementById('findzia-wallet-style')){
    const sheet=document.createElement('style');
    sheet.id='findzia-wallet-style';
    sheet.textContent=Array.from(styles.sheet.cssRules)
     .filter(rule=>/fzb-(wallet|checkout-total|card-)|paddle-loader|paddle-wallet/.test(rule.cssText))
     .map(rule=>rule.cssText).join('\n');
    document.head.append(sheet);
   }
   document.body.append(dialog);
   owner={child,dialog};
  },
  emit(event){
   const target=owner?.child;
   if(target?.defaultView?.frameElement?.isConnected)
    target.dispatchEvent(new CustomEvent('findzia:paddle',{detail:event}));
  },
  release(dialog){if(owner?.dialog===dialog)owner=null;}
 };
}
const t=key=>window.FindziaHomeCopy?.get(lang,key)||(labels[lang][keys.indexOf(key)]||labels.en[keys.indexOf(key)]||key);
function send(data){frame?.contentWindow?.postMessage({findziaHub:true,...data},location.origin)}
const ui={ar:{night:'الوضع الليلي',myListings:'إعلاناتي',addListing:'أضف إعلانك',typeQuery:'اكتب اسم الخدمة أولاً',menu:'القائمة',home:'الرئيسية',preferences:'الدولة واللغة والمظهر',country:'الدولة',auto:'تلقائي',light:'فاتح',dark:'داكن',photo:'أضف صورة',takePhoto:'التقط صورة',photos:'اختر من الصور',sectionOptions:'خيارات القسم',search:'بحث',addRoom:'أضف صورة مساحتك من العدسة',loading:'لحظة، جاري تجهيز القسم…',unavailable:'تعذّر تنفيذ الطلب. حاول مرة ثانية.',shop:'ابحث عن منتج…',one:'شنو المنتج اللي تبيه؟',space:'صف مساحتك أو الستايل اللي تبيه…',services:'شنو الخدمة اللي تحتاجها؟'},en:{night:'Dark mode',myListings:'My listings',addListing:'Add a listing',typeQuery:'Enter a service first',menu:'Menu',home:'Home',preferences:'Country, language & appearance',country:'Country',auto:'Automatic',light:'Light',dark:'Dark',photo:'Add a photo',takePhoto:'Take a photo',photos:'Choose from photos',sectionOptions:'Section options',search:'Search',addRoom:'Add your room with the camera above',loading:'Getting this section ready…',unavailable:'Could not complete this action. Please try again.',shop:'Search for a product…',one:'Which product are you looking for?',space:'Describe your space or style…',services:'What service do you need?'}};
const copy=key=>(ui[lang]||ui.en)[key]||ui.en[key]||key;
const marketCurrencies=/* FINDZIA_MARKETS */ {};
const defaultCountries=Object.keys(marketCurrencies);
let currentCountry=read('findzia-market-country-v1')||'KW',marketOptions=defaultCountries;
const flag=code=>/^[A-Z]{2}$/.test(code)?String.fromCodePoint(...[...code].map(c=>c.charCodeAt(0)+127397)):'🌐';
function notice(key,message){const node=$('#header-notice');node.textContent=message||copy(key);node.hidden=false;clearTimeout(noticeTimer);noticeTimer=setTimeout(()=>node.hidden=true,message?9000:4200)}
// Same-origin synchronous calls preserve the tap's user activation for iOS file pickers.
function action(name,data={}){if(!ensureProjectFrame())return false;if(['search','camera','photos'].includes(name))$('#header-notice').hidden=true;try{return frame?.contentWindow?.FindziaHubBridge?.action?.(name,data)||false}catch{return false}}
function searchFocus(value){
 value=!!value;if(value===queryFocused){html.toggleAttribute('data-text-entry',queryFocused||childTyping);return}
 const product=!!active&&active!=='account',from=!value&&product?search.getBoundingClientRect():null;
 cancelSearchMotion();
 if(value&&product){
  const v=window.visualViewport;
  searchViewport??={height:Math.min(window.innerHeight,v?.height||window.innerHeight),top:v?.offsetTop||0};
 }
 queryFocused=value;html.toggleAttribute('data-query-focus',queryFocused);viewport();
 html.toggleAttribute('data-text-entry',queryFocused||childTyping);
 $('#search-dismiss').hidden=false;
 // Inert content cannot steal a tap while the keyboard is open.
 content.inert=queryFocused;
 if(!value){
  searchOpening=false;query.inputMode='search';
  html.toggleAttribute('data-search-opening',false);
  if(from&&!search.hidden)animateSearch(from,releaseSearchViewport);
  else releaseSearchViewport();
 }
}
function endSearchFocus(){query.blur();childTyping=false;searchFocus(false)}
function cancelSearchMotion(){if(searchMotion){searchMotion.onfinish=null;searchMotion.cancel();searchMotion=null}}
function animateSearch(from,finished){
 const to=search.getBoundingClientRect();
 if(!search.animate||!from.width||!to.width||window.matchMedia?.('(prefers-reduced-motion: reduce)').matches){finished();return}
 const anchor=(queryFocused||sectionLanding)?'translate(-50%,-50%)':'translate(-50%,-100%)';
 const x=from.left+from.width/2-to.left-to.width/2,y=from.top+from.height/2-to.top-to.height/2;
 const motion=search.animate([
  {transform:`${anchor} translate(${x}px,${y}px) scale(${from.width/to.width},${from.height/to.height})`},
  {transform:anchor}
 ],{duration:360,easing:'cubic-bezier(.22,.8,.25,1)'});
 searchMotion=motion;
 motion.onfinish=()=>{if(searchMotion!==motion)return;searchMotion=null;finished()};
}
function releaseSearchViewport(){
 if(queryFocused)return;
 const height=Math.min(window.innerHeight,window.visualViewport?.height||window.innerHeight);
 // Safari can blur the input before the keyboard finishes its closing animation.
 if(searchViewport&&height<searchViewport.height-80)return;
 searchViewport=null;viewport();
}
function openProductSearch(){
 if(query.disabled||search.hidden||queryFocused)return;
 const from=search.getBoundingClientRect();
 // Keep focus in the trusted tap. WebKit can then show its keyboard when
 // inputmode changes, without an asynchronous focus call losing activation.
 query.inputMode='none';searchFocus(true);searchOpening=true;
 html.toggleAttribute('data-search-opening',true);
 animateSearch(from,()=>{
  if(!queryFocused)return;
  searchOpening=false;html.toggleAttribute('data-search-opening',false);
  query.inputMode='search';
 });
 query.focus({preventScroll:true});
}
function revealFrame(){
 if(!frame||frame.dataset.surface==='ready')return;
 frame.dataset.surface='ready';status.hidden=true;
 if(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)return;
 frame.animate?.([{opacity:0,transform:'translateY(8px)'},{opacity:1,transform:'translateY(0)'}],{duration:240,easing:'cubic-bezier(.2,.75,.25,1)'});
}
function measureHeader(){
 const height=Math.ceil(header.getBoundingClientRect().height);
 if(height)html.style.setProperty('--header-height',height+'px');
 if(!layer.open)return;
 const area=content.getBoundingClientRect();
 if(area.height){
  html.style.setProperty('--landing-center-y',(area.top+area.height*.57)+'px');
  html.style.setProperty('--frame-bottom',area.bottom+'px');
 }
}
// iPadOS can request the desktop site and identify as a Mac.
const agent=window.navigator?.userAgent||'';
const appleMobile=!/Android/i.test(agent)&&(/iPhone|iPad|iPod/i.test(agent)||
 (/Macintosh/i.test(agent)&&window.navigator.maxTouchPoints>1));
function syncAppMarket(){html.toggleAttribute('data-iphone-unavailable',!appleMobile||currentCountry==='CN')}
function renderMarkets(){const select=$('#hub-country');select.replaceChildren();let names;try{names=new Intl.DisplayNames([lang],{type:'region'})}catch{}for(const code of marketOptions){if(active==='market'&&code==='CN')continue;const option=document.createElement('option');option.value=code;option.textContent=flag(code)+' '+(names?.of(code)||code);select.append(option)}select.value=currentCountry}
// Return to the category grid without reloading the site or repeating a paid search.
const idle=window.FindziaIdle(()=>{
 if(!active||active==='account'||overlayOpen||queryFocused||childTyping)return;
 if(active==='market'){
  if(marketView.canReset())marketView.home();
  return;
 }
 if(!isReady)return;
 const state=action('state');
 if(!state||state.overlay||state.busy||(!state.landing&&!state.results))return;
 if(state.landing&&($('#app-text').value.trim()||state.query?.trim()))return;
 // Keep the iframe session intact so shoppers can reopen their previous results.
 goHome();
},()=>frame);
document.addEventListener('visibilitychange',checkDaylight);
function headerState(data){
 if(!data)return;

 let changed=false;
 if(typeof data.overlay==='boolean'&&overlayOpen!==data.overlay){
  overlayOpen=data.overlay;changed=true;
  if(overlayOpen)endSearchFocus();
 }
 if(active&&active!=='account'&&typeof data.landing==='boolean'&&sectionLanding!==data.landing){sectionLanding=data.landing;changed=true;}
 // The search form and the results list are separate screens in Services.
 // An overlay may temporarily cover the list without changing its state.
 if(typeof data.results==='boolean'||sectionLanding){
  const results=!sectionLanding&&data.results===true&&['shop','services'].includes(active);
  if(sectionResults!==results){
   sectionResults=results;changed=true;
   if(results&&queryFocused)endSearchFocus();
  }
 }
 if(active==='space'&&typeof data.scene==='boolean'&&spaceScene!==data.scene){spaceScene=data.scene;changed=true;}
 if(changed)render();
 if(typeof data.query==='string'&&document.activeElement!==query)query.value=data.query;
 if(/^[A-Z]{2}$/.test(data.country||'')){currentCountry=data.country;syncAppMarket();$('#market-flag').textContent=flag(currentCountry)}
 if(Array.isArray(data.countries)){const codes=data.countries.filter(c=>typeof c==='string'&&/^[A-Z]{2}$/.test(c));if(codes.length)marketOptions=codes;}
 $('#header-camera').disabled=!isReady||data.busy===true||data.cameraReady===false;
 $('#submit-search').disabled=!isReady||data.busy===true;query.disabled=!isReady;
}
let marketView=null, marketCountry='';
const isDesignPath=()=>location.pathname.replace(/\/$/,'')==='/design';
const isMarketPath=()=>location.pathname.replace(/\/$/,'')==='/marketplace';
function marketplace(){
 marketView??=window.FindziaMarket.mount({
  countries:defaultCountries,
  initialCountry:currentCountry,
  onCountry:code=>{
   marketCountry=code;$('#market-flag').textContent=flag(code);
   return window.FindziaDiscover.show(lang,code,marketCurrencies[code],term=>{
    // Open a draft only. The shopper decides whether to submit a full search.
    openProject('shop',{reset:true});
    queueMicrotask(()=>{
     const input=$('#app-text');
     input.value=term;input.focus();input.dispatchEvent(new Event('input'));
    });
   });
  }
 });
 return marketView;
}
function showMarket(){
 marketplace().show(lang,read('findzia_manual_market_v1')||read('findzia-market-country-v1'));
}
function preferences(){renderMarkets();if(active==='market'&&marketCountry)$('#hub-country').value=marketCountry;$('#hub-theme').value=read('findzia-appearance-v1')||'auto';$('#hub-preferences').showModal()}
function render(){syncAppMarket();paintAccess();html.lang=lang;window.FindziaDiscover?.paintInbox?.();html.dir=['ar','ur'].includes(lang)?'rtl':'ltr';all('[data-t]').forEach(el=>el.textContent=t(el.dataset.t));all('[data-language]').forEach(el=>{el.value=lang;el.setAttribute('aria-label',t('language'))});all('[data-language-name]').forEach(el=>el.textContent=languages[lang]);all('[data-account]').forEach(el=>el.setAttribute('aria-label',t('account')));renderThemeControls();if(active)$('#layer-title').textContent=active==='account'?t('account'):projects[active].title;
 const workspace=!!active&&active!=='account'&&!sectionLanding;
 const hideActions=!active||active==='account'||overlayOpen;
 $('#experience-nav').hidden=hideActions||active==='space'||(workspace&&!sectionResults);
 $('#market').hidden=active!=='market';
 search.hidden=active==='market'||hideActions||sectionResults||(active==='space'&&spaceScene);
 html.toggleAttribute('data-section-results',sectionResults&&!overlayOpen);
 html.toggleAttribute('data-section-workspace',workspace);
 html.toggleAttribute('data-search-landing',!!active&&active!=='space'&&active!=='market'&&sectionLanding);
 html.toggleAttribute('data-space-open',active==='space');all('[data-experience]').forEach(el=>el.setAttribute('aria-current',String(el.dataset.experience===(active==='one'?'shop':active))));
 html.toggleAttribute('data-project-overlay',overlayOpen);html.toggleAttribute('data-product-search',['shop','one'].includes(active));$('#section-options').hidden=!active||active==='market';$('#projects').inert=!!active;$('#projects').hidden=false;html.toggleAttribute('data-project-open',!!active);html.dataset.activeProject=active||'shop';all('[data-ui]').forEach(el=>el.textContent=copy(el.dataset.ui));all('[data-dismiss],#iphone-strip-close').forEach(el=>el.setAttribute('aria-label',t('close')));$('#open-menu').setAttribute('aria-label',copy('menu'));$('#open-preferences').setAttribute('aria-label',copy('preferences'));$('#market-flag').textContent=flag(active==='market'&&marketCountry||currentCountry);query.placeholder=window.FindziaHomeCopy?.get(lang,active==='space'?'spaceQuery':active==='services'?'servicesQuery':'shopQuery')||copy(active||'shop');html.toggleAttribute('data-product-landing',['shop','one'].includes(active)&&sectionLanding);$('#search-label').textContent=query.placeholder;$('#header-camera').setAttribute('aria-label',copy('photo'));$('#submit-search').setAttribute('aria-label',copy('search'));measureHeader();}

function setLanguage(value,notify=true){lang=validLang(value);save('findzia-lang',lang);render();if(active==='market')showMarket();if(notify)send({type:'preferences',language:lang,theme:read('findzia-appearance-v1')||'auto'})}
function renderThemeControls(){
 const dark=html.dataset.theme==='dark';
 for(const button of all('[data-theme-toggle]')){
  button.setAttribute('aria-label',copy('night'));
  button.setAttribute('aria-pressed',String(dark));
  button.title=copy(dark?'light':'dark');
 }
}
let lastMode,lastTheme;
function syncTheme(){
 const mode=read('findzia-appearance-v1')||'auto';
 const appearance=window.FindziaAppearance;
 const state=appearance?.resolve?.(mode)||{theme:mode==='dark'?'dark':'light',source:'manual'};
 if(mode===lastMode&&state.theme===lastTheme&&html.dataset.theme===state.theme)return;
 lastMode=mode;lastTheme=state.theme;
 appearance?.apply(null,state);
 html.dataset.theme=state.theme;
 $('#hub-theme').value=mode;
 renderThemeControls();
 // Saved sections keep their document when the user switches tabs.
 for(const session of sessions.values()){
  session.frame.contentWindow?.postMessage({findziaHub:true,type:'appearance',theme:mode,resolvedTheme:state.theme},location.origin);
 }
}
function chooseTheme(mode){
 save('findzia-appearance-v1',mode);
 syncTheme();
}
// Auto uses the same local sunset and sunrise calculation as the account.
function checkDaylight(){
 if(!document.hidden&&lastMode==='auto')syncTheme();
}
window.setInterval?.(checkDaylight,30000);
window.matchMedia?.('(prefers-color-scheme: dark)')?.addEventListener?.('change',checkDaylight);
window.addEventListener('focus',checkDaylight);
// Only a confirmed shortage gates the two paid tabs. The API still authorizes
// each search. The marketplace itself never activates a trial.
const creditLabels={ar:'تحتاج رصيد',en:'Add credits',fr:'Crédits requis',de:'Guthaben nötig',es:'Faltan créditos',it:'Servono crediti',pt:'Sem créditos',tr:'Kredi gerekli',ru:'Нужны кредиты',zh:'需要点数',ja:'残高不足',ko:'크레딧 필요',hi:'क्रेडिट चाहिए',ur:'کریڈٹ درکار',id:'Perlu kredit',ms:'Perlu kredit',nl:'Credits nodig'};
const billingOrigin='https://api.findzia.com',guestKey='findzia-guest-v1:'+billingOrigin;
const paidTab=key=>key==='shop'||key==='services';
const badges=new Map();
let needsCredit=false,accessRevision=0;
function paintAccess(){
 for(const button of [...all('[data-experience]'),...all('[data-go]')]){
  if(!paidTab(button.dataset.experience||button.dataset.go))continue;
  button.toggleAttribute('data-credit-needed',needsCredit);
  let note=badges.get(button);
  if(!needsCredit){note?.remove();badges.delete(button);continue}
  if(!note){
   note=document.createElement('small');note.className='credit-needed';
   button.append(note);badges.set(button,note);
  }
  const label=creditLabels[lang]||creditLabels.en;
  if(note.textContent!==label)note.textContent=label;
 }
}
function setAccess(locked){
 accessRevision++;
 if(needsCredit===locked)return;
 needsCredit=locked;paintAccess();
}
function accountToken(){
 try{const saved=JSON.parse(sessionStorage.getItem('findzia-account-v1-session'));return saved?.expires_at*1000>Date.now()?saved.access_token:''}catch{return ''}
}
async function checkAccess(){
 const revision=++accessRevision,token=accountToken()||read(guestKey);
 if(!token){setAccess(false);return}
 try{
  const response=await fetch(billingOrigin+'/api/billing/search-access',{method:'POST',
   credentials:'omit',cache:'no-store',headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(7000)});
  if(!response.ok)return;
  const data=await response.json();
  if(revision!==accessRevision||token!==(accountToken()||read(guestKey)))return;
  if(data.ok&&Number.isInteger(data.searches_remaining))setAccess(data.searches_remaining===0&&!data.reserved);
 }catch{} // An unavailable balance is not evidence of exhaustion.
}
function showCredits(key){
 if(!needsCredit||!paidTab(key))return false;
 openProject('account',{credits:true,reset:!sessions.get('account')?.ready});
 return true;
}
function syncAccount(){insights();window.FindziaDiscover?.badge();const signedIn=!!accountToken();all('.account-dot').forEach(el=>el.hidden=!signedIn)}
function viewport(){
 const v=window.visualViewport;if(v&&Math.abs(v.scale-1)>.05)return;
 const height=Math.min(window.innerHeight,v?.height||window.innerHeight),top=v?.offsetTop||0;
 // The room is a persistent surface. Keyboard, toolbar and dialog changes
 // only affect foreground controls; a new width is a real layout change.
 const width=window.innerWidth||html.clientWidth||0;
 if(sceneViewport&&Math.abs(width-sceneViewport.width)>1){
  sceneViewport=null;
  searchViewport=queryFocused?{height:window.innerHeight,top:0}:null;
 }
 sceneViewport??={width,height};
 const sectionBottom=searchViewport?searchViewport.top+searchViewport.height:top+height;
 html.style.setProperty('--section-bottom',Math.round(sectionBottom)+'px');
 html.toggleAttribute('data-search-keyboard',!!searchViewport&&height<searchViewport.height-80);
 html.style.setProperty('--hub-height',Math.round(sceneViewport.height)+'px');
 html.style.setProperty('--hub-viewport-height',Math.round(height)+'px');
 html.style.setProperty('--hub-viewport-top',Math.round(top)+'px');
 if(queryFocused&&searchViewport){
  // Center once before keyboard presentation; only move if the keys would cover it.
  const center=searchViewport.top+searchViewport.height/2;
  html.style.setProperty('--search-center-y',Math.round(Math.max(top+48,Math.min(center,top+height-58)))+'px');
 }
 if(!queryFocused&&!searchMotion&&searchViewport&&height>=searchViewport.height-80)releaseSearchViewport();
 measureHeader();
}
// Check the loaded document, not just iframe.src: browser history can restore
// another section into an existing browsing context.
function frameMatchesProject(candidate,key){
 try{
  const current=candidate?.contentWindow?.location;
  if(!current||current.href==='about:blank')return true;
  const url=new URL(current.href);
  return url.origin===location.origin&&url.pathname.replace(/\/$/,'')===projects[key].path&&url.searchParams.get('hubProject')===key;
 }catch{return false}
}
function ensureProjectFrame(){
 if(!frame||!active)return false;
 if(frameMatchesProject(frame,active))return true;
 mountFrame();return false;
}
function ready(){if(!ensureProjectFrame())return;idle.watch(frame.contentDocument);revealFrame();clearTimeout(loadTimer);isReady=true;if(sessions.has(active))sessions.get(active).ready=true;status.hidden=true;retry.hidden=true;send({type:'preferences',language:lang,theme:read('findzia-appearance-v1')||'auto',resolvedTheme:html.dataset.theme,country:read('findzia-market-country-v1')});headerState(action('state')||{});if(pendingQuery!==null){query.value=pendingQuery;action('prepare',{query:pendingQuery});pendingQuery=null}syncAccount()}
function showError(){status.hidden=false;status.querySelector('[data-t]').textContent=t('error');retry.hidden=false}
function mountFrame(hash='',credits=false,accountPage=null){
 idle.reset();
 const old=sessions.get(active);if(old){old.frame.remove();sessions.delete(active)}isReady=false;query.value='';query.disabled=true;$('#submit-search').disabled=true;$('#header-camera').disabled=true;status.hidden=false;retry.hidden=true;status.querySelector('[data-t]').textContent=t('loading');
 const url=new URL(projects[active].path,location.origin);if(active!=='account'){const outer=new URL(location.href);for(const key of ['q','country'])if(outer.searchParams.has(key))url.searchParams.set(key,outer.searchParams.get(key))}url.searchParams.set('hub','1');url.searchParams.set('hubProject',active);if(active==='account')url.searchParams.set('account',credits?'credits':'1');if(active==='account'&&accountPage)url.searchParams.set('menuPage',accountPage);if(hash)url.hash=hash;
 frame=document.createElement('iframe');frame.dataset.surface='pending';frame.name='findzia-project-'+active;frame.title=active==='account'?t('account'):projects[active].title;frame.allow='camera; microphone; geolocation; payment; clipboard-write';frame.referrerPolicy='same-origin';frame.src=url.href;const mountedFrame=frame;frame.addEventListener('error',()=>{if(frame===mountedFrame)showError()});frame.addEventListener('load',()=>{if(frame===mountedFrame&&ensureProjectFrame())revealFrame()});content.append(frame);sessions.set(active,{frame,ready:false});
 clearTimeout(loadTimer);loadTimer=setTimeout(showError,30000);
}
function openProject(key,{push=true,hash='',prefill=null,carryQuery=false,reset=false,credits=false,accountPage=null}={}){
 if(!Object.hasOwn(projects,key))return;
 if(active===key&&layer.open&&!reset){
  if(key==='market')showMarket();else ensureProjectFrame();
  return;
 }
 if(active==='market')marketView.leave();
 if(key==='space')document.title='Findzia Space · Beta';
 else if(active==='space')document.title='Findzia';
 idle.reset();
 const saved=sessions.get(key);
 const freshRoom=key==='space'&&push&&!hash&&(!saved||saved.needsNewRoom);
 if(freshRoom){
  // Explicitly starting Design supersedes the transient return from an account page.
  try{sessionStorage.removeItem('spaces-account-room')}catch{}
 }
 endSearchFocus();
 for(const session of sessions.values())session.frame.hidden=true;frame=null;clearTimeout(loadTimer);isReady=false;query.value='';pendingQuery=prefill;active=key;overlayOpen=false;sectionResults=false;spaceScene=key==='space';sectionLanding=key!=='account';render();headerState({});if(!layer.open)layer.show();
 // Market is a native tab. Its filters stay on its own history entry.
 if(key==='market'){
  if(push)history.pushState({findziaHub:true},'',marketView?.path()||'/marketplace');
  showMarket();
  return;
 }
 if(push){
  const url=(isMarketPath()||isDesignPath())?new URL('/',location.origin):new URL(location.href);
  if(carryQuery&&isDesignPath())url.search=location.search;
  if(!carryQuery)url.searchParams.delete('q');
  url.searchParams.set('project',key);url.hash='';
  history.pushState({findziaHub:true},'',url.pathname+url.search);
 }
 if(saved&&!reset&&!freshRoom&&!hash&&frameMatchesProject(saved.frame,key)){saved.needsNewRoom=false;frame=saved.frame;frame.hidden=false;status.hidden=saved.ready||frame.dataset.surface==='ready';retry.hidden=true;if(saved.ready){ready();if(key==='account')send({type:'account',credits,page:accountPage})}else if(frame.dataset.surface!=='ready')loadTimer=setTimeout(showError,30000)}else mountFrame(hash,credits,accountPage);

}
function goHome(){
 const url=(isMarketPath()||isDesignPath())?new URL('/',location.origin):new URL(location.href);
 url.searchParams.delete('project');url.searchParams.delete('q');url.searchParams.delete('country');url.hash='';
 history.replaceState(null,'',url.pathname+url.search);
 const room=sessions.get('space');if(room)room.needsNewRoom=true;
 endSearchFocus();$('#header-notice').hidden=true;
 if(active==='market')marketView.home();
 else {
  openProject(homeProject,{push:false,reset:true});
  if(active==='market'&&marketView.canReset())marketView.home();
 }
 $('#layer-title').focus({preventScroll:true});
}
all('[data-language]').forEach(select=>{for(const [value,label]of Object.entries(languages)){const option=document.createElement('option');option.value=value;option.textContent=label;select.append(option)}select.addEventListener('change',()=>setLanguage(select.value))});
all('[data-experience]').forEach(button=>{
 // Keep the keyboard from moving the tapped button before its click fires.
 button.addEventListener('pointerdown',event=>{if(queryFocused)event.preventDefault()});
 button.addEventListener('click',event=>{
  if(showCredits(button.dataset.experience))return;
  if(button.dataset.experience==='shop'&&active==='shop'&&sectionResults){
   if(action('expire-results'))headerState(action('state'));
   return;
  }
  if(button.dataset.experience==='market'&&active==='market'){
   marketView.home();
   return;
  }
  openProject(button.dataset.experience);
  // Safari can leave focus on the previous tab after a tap.
  if(event.detail>0)$('#layer-title').focus({preventScroll:true});
 });
});
all('[data-account]').forEach(button=>button.addEventListener('click',()=>{if(isReady)send({type:'account'});else openProject('account')}));
all('[data-theme-toggle]').forEach(button=>button.addEventListener('click',()=>chooseTheme(html.dataset.theme==='dark'?'light':'dark')));
layer.addEventListener('cancel',event=>{event.preventDefault();goHome()});retry.addEventListener('click',()=>mountFrame());
window.addEventListener('message',event=>{
 if(event.origin!==location.origin||event.data?.findziaHub!==true)return;
 const known=[...sessions.values()].find(session=>session.frame.contentWindow===event.source);if(!known)return;
 const data=event.data;
 if(data.type==='search-access'){
  // A hidden search may finish after the user switches back to Marketplace.
  if(data.guest===!accountToken()&&Number.isInteger(data.searches))setAccess(data.searches===0&&!data.reserved);
  return;
 }
 if(event.source!==frame?.contentWindow){if(data.type==='ready')known.ready=true;return}if(data.type==='menu-return'||data.type==='activity-tools'){
  if(active==='account')goHome();
  if(data.type==='activity-tools')activityTools(data.shelf);else classicMenu();
  return;
 }
 if(data.type==='close'){goHome();return}if(!ensureProjectFrame())return;if(data.type==='ready')known.ready=true;
 if(data.type==='ready')ready();
 if(data.type==='surface-ready'&&active==='space'){clearTimeout(loadTimer);revealFrame();}
 if(data.type==='composer'){if(data.mode==='photo')$('#header-camera').click();else openProductSearch();}
 if(data.type==='header-state')headerState(data);
 if(data.type==='search-blocked'){endSearchFocus();if(data.code==='credits_exhausted')$('#header-notice').hidden=true;else notice('unavailable',typeof data.message==='string'?data.message.slice(0,500):'')}
 if(data.type==='text-entry'){childTyping=data.active===true;html.toggleAttribute('data-text-entry',queryFocused||childTyping);}
 if(data.type==='market'&&/^[A-Z]{2}$/.test(data.country||'')){currentCountry=data.country;save('findzia-market-country-v1',currentCountry);save('findzia-services-country-v1',currentCountry);save('findzia-market-country-ts-v1',String(Date.now()));render()}
 if(data.type==='navigate'&&Object.hasOwn(projects,data.project)){const url=new URL(location.href);for(const key of ['q','country']){url.searchParams.delete(key);if(typeof data[key]==='string'&&data[key].length<=1000)url.searchParams.set(key,data[key])}history.replaceState(history.state,'',url.pathname+url.search);if(active===data.project){pendingQuery=data.q??null;if(isReady)ready()}else openProject(data.project,{carryQuery:true,prefill:typeof data.q==='string'?data.q:null});}
 if(data.type==='language'&&Object.hasOwn(languages,data.language))setLanguage(data.language,false);
 if(data.type==='appearance')syncTheme();
 if(data.type==='account-state'){syncAccount();setAccess(false);checkAccess()}
});
// A store visit is sufficient to retire this promotion. It is not proof of an install.
const appStrip=$('#iphone-strip');
if(appStrip){
 const market=$('#market'),hideKey='findzia-app-strip-hidden-v1';
 const suppressed=()=>read(hideKey)==='1'||Number(read('findzia-app-strip-until-v1'))>Date.now();
 appStrip.hidden=!appleMobile||suppressed();
 if(appleMobile){
  let lastOffset=0;
  const trackStrip=()=>{
   const offset=Math.min(60,Math.max(0,market.scrollTop));
   if(offset===lastOffset)return;
   lastOffset=offset;
   header.style.setProperty('--app-bar-scroll',offset+'px');
   appStrip.inert=offset===60;
  };
  const hide=()=>{
   appStrip.hidden=true;
   market.removeEventListener('scroll',trackStrip);
   window.removeEventListener('pageshow',restore);
   window.removeEventListener('storage',syncSuppression);
  };
  const remember=()=>{
   save(hideKey,'1');
   hide();
  };
  const restore=()=>suppressed()?hide():trackStrip();
  const syncSuppression=event=>{if(event.key===hideKey && event.newValue==='1')hide()};
  // Persist synchronously before iOS hands the click to the App Store.
  for(const selector of ['#iphone-app-link','.menu-iphone-link','.iphone-store-link']){
   $(selector)?.addEventListener('click',remember);
  }
  if(!appStrip.hidden){
   market.addEventListener('scroll',trackStrip,{passive:true});
   window.addEventListener('pageshow',restore);
   window.addEventListener('storage',syncSuppression);
   $('#iphone-strip-close').addEventListener('click',event=>{
    remember();
    // Retain a keyboard target without focusing the wordmark after taps.
    if(event.detail===0&&!event.pointerType)$('#home-link').focus({preventScroll:true});
   });
  }
 }
}
const drawer=window.FindziaDrawer?.mount({
 currency:()=>marketCurrencies[active==='market'&&marketCountry||currentCountry],
 current:()=>active,
 section:key=>sessions.get(key)?.frame,
 enter:key=>{pendingQuery=null;openProject(key);return frame;},
 sync:()=>headerState(action('state')||{}),
 account:()=>{if(isReady)send({type:'account'});else openProject('account')}
});
const menu=$('#hub-menu');
const menuCopy={
 ar:'حسابي|نشاطي|باقات الرصيد|الإعدادات|المساعدة والدعم|عن Findzia|إعلاناتي|المحفوظات|سجل البحث',
 en:'My account|My activity|Credit packs|Settings|Help & support|About Findzia|My listings|Saved|Search history',
 fr:'Mon compte|Mon activité|Packs de crédits|Paramètres|Aide|À propos de Findzia|Mes annonces|Favoris|Historique',
 de:'Mein Konto|Meine Aktivitäten|Guthaben kaufen|Einstellungen|Hilfe|Über Findzia|Meine Anzeigen|Gespeichert|Suchverlauf',
 es:'Mi cuenta|Mi actividad|Paquetes de créditos|Ajustes|Ayuda|Acerca de Findzia|Mis anuncios|Guardados|Historial',
 it:'Il mio account|Le mie attività|Pacchetti di crediti|Impostazioni|Aiuto|Info su Findzia|I miei annunci|Preferiti|Cronologia',
 pt:'Minha conta|Minha atividade|Pacotes de créditos|Configurações|Ajuda|Sobre a Findzia|Meus anúncios|Salvos|Histórico',
 tr:'Hesabım|Etkinliğim|Kredi paketleri|Ayarlar|Yardım|Findzia hakkında|İlanlarım|Kaydedilenler|Arama geçmişi',
 ru:'Мой аккаунт|Моя активность|Пакеты кредитов|Настройки|Помощь|О Findzia|Мои объявления|Сохранённое|История поиска',
 zh:'我的账户|我的活动|点数套餐|设置|帮助|关于 Findzia|我的广告|收藏|搜索记录',
 ja:'マイアカウント|アクティビティ|クレジットパック|設定|ヘルプ|Findzia について|自分の掲載情報|保存済み|検索履歴',
 ko:'내 계정|내 활동|크레딧 팩|설정|도움말|Findzia 소개|내 광고|저장됨|검색 기록',
 hi:'मेरा खाता|मेरी गतिविधि|क्रेडिट पैक|सेटिंग्स|सहायता|Findzia के बारे में|मेरे विज्ञापन|सहेजे गए|खोज इतिहास',
 ur:'میرا اکاؤنٹ|میری سرگرمی|کریڈٹ پیکیج|ترتیبات|مدد|Findzia کے بارے میں|میرے اشتہارات|محفوظ کردہ|تلاش کی سرگزشت',
 id:'Akun saya|Aktivitas saya|Paket kredit|Pengaturan|Bantuan|Tentang Findzia|Iklan saya|Disimpan|Riwayat pencarian',
 ms:'Akaun saya|Aktiviti saya|Pakej kredit|Tetapan|Bantuan|Tentang Findzia|Iklan saya|Disimpan|Sejarah carian',
 nl:'Mijn account|Mijn activiteit|Tegoedpakketten|Instellingen|Hulp|Over Findzia|Mijn advertenties|Opgeslagen|Zoekgeschiedenis'
};
function animateMenu(){
 if(!menu.animate||window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;
 menu.animate([{opacity:0,transform:'translateY(-8px) scale(.97)'},{opacity:1,transform:'none'}],
  {duration:205,easing:'cubic-bezier(.2,.75,.2,1)'});
}
function stopMenuMotion(){
 menu.getAnimations?.({subtree:true}).forEach(a=>a.cancel());
}
menu.addEventListener('close',()=>{
 if(menu.open)return;
 stopMenuMotion();
 $('#open-menu').setAttribute('aria-expanded','false');
});
function classicMenu(){
 const labels=(menuCopy[lang]||menuCopy.en).split('|');
 ['account','activity','plans','settings','help','about','mine','saved','history'].forEach((key,i)=>{
  const link=$('#classic-'+key);
  (link.firstElementChild?link.querySelector('span'):link).textContent=labels[i];
 });
 menu.setAttribute('aria-label',copy('menu'));
 $('#classic-home').setAttribute('aria-current',active==='market'?'page':'false');
 for(const button of all('.nav-projects [data-go]'))button.setAttribute('aria-current',active===button.dataset.go?'page':'false');
 $('#classic-post').hidden=!!$('#app-post').disabled;
 window.FindziaDiscover?.badge();
 stopMenuMotion();
 menu.toggleAttribute('data-activity',false);
 menu.scrollTop=0;
 if(menu.open)$('#classic-activity').focus();else menu.showModal();
 $('#open-menu').setAttribute('aria-expanded','true');
 animateMenu();
}
$('#open-menu').addEventListener('click',classicMenu);
$('#classic-inbox').addEventListener('click',()=>{
 menu.close();
 location.assign($('#header-inbox').href);
});
$('#classic-home').addEventListener('click',()=>{menu.close();if(homeProject==='market')goHome();else openProject('market')});
$('#classic-post').addEventListener('click',()=>{menu.close();$('#app-post').click()});
$('#classic-history').addEventListener('click',()=>activityTools('recent'));
$('#classic-saved').addEventListener('click',()=>activityTools('saved'));
function activityTools(shelf){
 if(!drawer)return classicMenu();
 stopMenuMotion();
 menu.toggleAttribute('data-activity',true);
 menu.setAttribute('aria-label',$('#classic-activity').textContent);
 drawer.open(shelf);
 $('#drawer-search').focus();
}
function menuAccount(page){
 menu.close();
 if(isReady)send({type:'account',page});
 else openProject('account',{accountPage:page,reset:!sessions.get('account')?.ready});
}
for(const [id,page] of Object.entries({account:'home',activity:'activity',plans:'plans',settings:'settings',help:'ask',about:'about'})){
 $('#classic-'+id).addEventListener('click',()=>menuAccount(page));
}
all('[data-dismiss]').forEach(button=>button.addEventListener('click',()=>$('#'+button.dataset.dismiss).close()));
all('[data-go]').forEach(button=>button.addEventListener('click',()=>{$('#hub-menu').close();if(showCredits(button.dataset.go))return;if(active==='market'&&button.dataset.go==='market')marketView.home();else openProject(button.dataset.go)}));
$('#menu-home').addEventListener('click',()=>{$('#hub-menu').close();goHome()});
$('#home-link').addEventListener('click',event=>{if(active){event.preventDefault();goHome()}});
$('#section-options').addEventListener('click',()=>{$('#hub-menu').close();if(!action('menu'))notice('loading')});
$('#open-preferences').addEventListener('click',preferences);
$('#menu-preferences').addEventListener('click',()=>{$('#hub-menu').close();preferences()});
$('#hub-theme').addEventListener('change',event=>chooseTheme(event.target.value));
$('#hub-country').addEventListener('change',event=>{const value=event.target.value;if(!marketOptions.includes(value))return;currentCountry=value;save('findzia-market-country-v1',value);save('findzia-services-country-v1',value);save('findzia-market-country-ts-v1',String(Date.now()));save('findzia_manual_market_v1',value);if(active==='market')marketView.setCountry(value);else action('country',{country:value});render()});
// Move and enlarge the existing field, then allow the software keyboard.
query.addEventListener('pointerdown',event=>{
 if(!active||active==='account'||query.disabled)return;
 if(searchOpening){event.preventDefault();return}
 if(queryFocused)return;
 event.preventDefault();openProductSearch();
});
query.addEventListener('focus',()=>searchFocus(true));
// WebKit can blur the field before click, moving the whole form out from
// under the finger. Keep the click as the single activation for each button.
for(const button of [$('#submit-search'),$('#header-camera')]){
 button.addEventListener('pointerdown',event=>{
  if(queryFocused&&event.button===0)event.preventDefault();
 });
}
search.addEventListener('focusout',event=>{if(!search.contains?.(event.relatedTarget))searchFocus(false)});
$('#search-dismiss').addEventListener('pointerdown',event=>{event.preventDefault();endSearchFocus()});
query.addEventListener('keydown',event=>{if(event.key==='Escape')endSearchFocus()});
query.addEventListener('input',()=>action('query',{query:query.value}));
search.addEventListener('submit',event=>{
 event.preventDefault();
 if(!isReady)return notice('loading');
 if($('#submit-search').disabled)return;
 const text=query.value;
 if(['shop','services'].includes(active)&&!text.trim()){query.focus();return}
 // The embedded form and any credit checks must be interactive on submit.
 endSearchFocus();
 const value=action('search',{query:text});
 if(value==='needs-query'){notice('typeQuery');query.focus();return}
 if(value==='needs-photo'){action('photos');return}
 if(!value)notice('unavailable');
});
$('#header-camera').addEventListener('click',()=>{if(!isReady)return notice('loading');endSearchFocus();if(active==='space'){if(!action('photos'))notice('unavailable')}else if(active==='services')$('#camera-source').showModal();else if(!action('camera'))notice('unavailable')});
all('[data-camera-source]').forEach(button=>button.addEventListener('click',()=>{$('#camera-source').close();if(!action(button.dataset.cameraSource))notice('unavailable')}));
if(window.ResizeObserver){
 const observer=new ResizeObserver(measureHeader);
 observer.observe(header);observer.observe(content);
}
window.addEventListener('storage',event=>{if(event.key==='findzia-lang')setLanguage(read('findzia-lang')||lang,false);if(event.key==='findzia-appearance-v1'||event.key==='findzia-solar-location-v1'||event.key===null)syncTheme();if(event.key==='findzia-account-v1-session'||event.key===guestKey||event.key===null){syncAccount();setAccess(false);checkAccess()}});
function restoreProject(){
 if(isMarketPath()){openProject('market',{push:false});return}
 const params=new URL(location.href).searchParams,key=params.get('project');
 const fallback=isDesignPath()?'space':params.has('q')?'shop':homeProject;
 openProject(Object.hasOwn(projects,key)?key:fallback,{push:false});
}
window.addEventListener('popstate',restoreProject);
window.addEventListener('resize',viewport,{passive:true});window.visualViewport?.addEventListener('resize',viewport,{passive:true});window.visualViewport?.addEventListener('scroll',viewport,{passive:true});window.addEventListener('pageshow',event=>{if(event?.persisted)checkAccess();restoreProject();viewport();syncAccount();if(!arabicLanding)setLanguage(read('findzia-lang')||lang,false);syncTheme()});
window.addEventListener('focus',()=>{if(active==='market'||needsCredit)checkAccess()});

// Private workspace. The API independently checks the session on every read.
const insights=(()=>{
 const dialog=document.createElement('dialog');
 dialog.id='fz-insights';dialog.setAttribute('aria-labelledby','fz-report-heading');
 document.body.append(dialog);
 const ar=()=>lang==='ar', t=(a,b)=>ar()?a:b;
 const el=(tag,text,cls)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!=null)n.textContent=text;return n};
 const btn=(text,action)=>{const b=el('button',text);b.type='button';b.onclick=action;return b};
 const menuButtons=[];
 let authToken=null,version=0,requestId=0,days=7,exclude=true,allowed=false,refreshTimer,expiryTimer;
 let pending=new URL(location.href).searchParams.get('insights')==='1';
 try{pending=pending||Number(sessionStorage.getItem('fz-report-after-login'))>Date.now()}catch{}
 const api=async(path,token,body)=>{
  const r=await fetch(billingOrigin+'/api/insights/'+path,{method:'POST',credentials:'omit',cache:'no-store',
   headers:{Authorization:'Bearer '+token,...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(path==='business'&&body?.action?265000:16000)});
  if(!r.ok)throw Error(String(r.status));return r.json();
 };
 function removeMenu(){menuButtons.splice(0).forEach(n=>n.remove())}
 function addMenu(){
  removeMenu();
  for(const key of ['#classic-about','#menu-home']){
   const target=$(key);if(!target)continue;
   const b=btn(t('إحصائيات الموقع','Site insights'),()=>{$('#hub-menu')?.close();open()});
   b.className='fz-owner-link';target.after(b);menuButtons.push(b);
  }
 }
 function dismiss(){
  pending=false;
  try{sessionStorage.removeItem('fz-report-after-login')}catch{}
  const url=new URL(location.href);
  if(url.searchParams.has('insights')){url.searchParams.delete('insights');history.replaceState(history.state,'',url)}
 }
 function shell(){
  dialog.dir=ar()?'rtl':'ltr';dialog.lang=ar()?'ar':'en';dialog.replaceChildren();
  const head=el('header'),title=el('h2',t('إحصائيات فايندزيا','Findzia insights'));
  title.id='fz-report-heading';
  const close=btn('×',()=>{dismiss();dialog.close()});close.setAttribute('aria-label',t('إغلاق','Close'));
  head.append(title,close);dialog.append(head);
  if(!dialog.open)dialog.showModal();
 }
 function message(text,button,action){
  shell();const box=el('div',null,'fi-message');box.append(el('p',text));
  if(button)box.append(btn(button,action));dialog.append(box);
 }
 function login(){
  try{sessionStorage.setItem('fz-report-after-login',String(Date.now()+600000))}catch{}
  dialog.close();openProject('account',{reset:true});
 }
 function sync(force=false){
  const token=accountToken();
  if(token===authToken&&!force){
   menuButtons.forEach(b=>b.textContent=t('إحصائيات الموقع','Site insights'));return;
  }
  const current=++version;authToken=token;allowed=false;removeMenu();++requestId;
  clearTimeout(expiryTimer);
  if(dialog.open){dialog.replaceChildren();if(!pending)dialog.close()}
  window.dispatchEvent(new Event('fz-usage-account'));
  if(!token){
   if(pending&&!/(findzia-login|findzia-auth-error)/.test(location.hash))
    message(t('سجّل الدخول بحساب المالك عن طريق Google لعرض الإحصائيات.','Sign in with the owner’s Google account to see insights.'),t('فتح الحساب','Open account'),login);
   return;
  }
  try{
   const ms=JSON.parse(sessionStorage.getItem('findzia-account-v1-session')).expires_at*1000-Date.now();
   expiryTimer=setTimeout(()=>sync(),Math.min(ms+100,2147483647));
  }catch{}
  api('access',token).then(data=>{
   if(current!==version||accountToken()!==token)return;
   if(data.owner===true){allowed=true;addMenu();if(pending){if(new URL(location.href).searchParams.get('business')==='1')business();else open()}}
   else if(pending)message(t('هذا الحساب ما عنده صلاحية عرض الإحصائيات.','This account has no access to insights.'),t('تغيير الحساب','Switch account'),login);
  }).catch(()=>{
   if(current===version){authToken=null;if(pending)message(t('تعذّر التأكد من صلاحية الحساب.','Could not verify access.'),t('إعادة المحاولة','Try again'),()=>sync(true))}
  });
 }
 async function inbox(closed=false,offset=0){
  if(!allowed||!authToken||accountToken()!==authToken){sync(true);return}
  clearTimeout(refreshTimer);
  const seq=++requestId,token=authToken,live=()=>dialog.open&&allowed&&seq===requestId&&token===accountToken();
  shell();dialog.scrollTop=0;
  dialog.querySelector('#fz-report-heading').textContent=t('طلبات الدعم','Support inbox');
  const controls=el('div',null,'fi-controls'),refresh=()=>inbox(closed,offset);
  controls.append(btn(t('الإحصائيات','Insights'),open));
  const active=btn(t('مفتوحة','Open'),()=>inbox()),resolved=btn(t('مغلقة','Closed'),()=>inbox(true));
  active.setAttribute('aria-pressed',String(!closed));resolved.setAttribute('aria-pressed',String(closed));
  controls.append(active,resolved,btn(t('تحديث','Refresh'),refresh));
  const note=el('p',t('جارٍ التحميل…','Loading…'));note.setAttribute('role','status');
  dialog.append(controls,note);
  function failure(err){
   if(!live())return;
   if(['401','403','409'].includes(err.message)){sync(true);return}
   note.textContent=t('تعذّر تحديث الطلبات. حاول مجددًا.','Could not update tickets. Please retry.');dialog.scrollTop=0;
  }
  try{
   const data=await api('tickets?closed='+closed+'&offset='+offset,token);
   if(!live())return;
   if(!data.items.length&&offset){inbox(closed,Math.max(0,offset-20));return}
   active.textContent+=' ('+data.open+')';
   note.textContent=data.items.length?t('تُحفظ الطلبات ٣٠ يومًا. عناوين البريد غير موثّقة. اختر بريد فايندزيا عند الرد، ولا تشارك بيانات الحساب.','Requests are kept for 30 days. Addresses are unverified. Reply from Findzia email and keep account data private.'):t('لا توجد طلبات هنا.','No requests here.');
   const labels={account:t('الحساب','Account'),payments:t('الدفع والرصيد','Payments'),listings:t('الإعلانات','Listings'),technical:t('مشكلة تقنية','Technical'),search:t('البحث','Search'),other:t('أخرى','Other')};
   for(const item of data.items){
    const card=el('article',null,'fi-ticket'),actions=el('div',null,'fi-controls');
    const when=new Date(item.created*1000).toLocaleString(ar()?'ar-KW':'en-GB',{timeZone:'Asia/Kuwait',dateStyle:'medium',timeStyle:'short'});
    const title=el('strong',labels[item.topic]+' · '+item.ref),email=el('div',item.email),body=el('div',item.message,'fi-text');
    email.dir='ltr';body.dir='auto';
    const reply=el('a',t('الرد بالبريد','Reply by email'));
    reply.href='mailto:'+encodeURIComponent(item.email).replace('%40','@')+'?subject='+encodeURIComponent('Findzia · '+item.ref);
    const change=btn(closed?t('إعادة فتح','Reopen'):t('إغلاق الطلب','Close ticket'),async()=>{
     if(!live())return;change.disabled=true;
     try{await api('tickets/'+encodeURIComponent(item.ref)+'/status?closed='+!closed,token);if(live())refresh()}
     catch(err){change.disabled=false;failure(err)}
    });
    actions.append(reply,change);card.append(title,el('small',when),email,body,actions);dialog.append(card);
   }
   const pages=el('div',null,'fi-controls');
   if(offset)pages.append(btn(t('الأحدث','Newer'),()=>inbox(closed,offset-20)));
   if(data.more)pages.append(btn(t('الأقدم','Older'),()=>inbox(closed,offset+20)));
   dialog.append(pages);
  }catch(err){failure(err)}
 }
 async function business(){
  if(!allowed||!authToken||accountToken()!==authToken){sync(true);return}
  dismiss();clearTimeout(refreshTimer);
  const seq=++requestId,token=authToken,live=()=>dialog.open&&seq===requestId&&allowed&&token===accountToken();
  shell();dialog.dir='rtl';dialog.lang='ar';dialog.scrollTop=0;
  dialog.querySelector('h2').textContent='Findzai Business';
  const nav=el('div',null,'fi-controls'),status=el('p','جارٍ تحميل الفرص…'),root=el('section',null,'fb-board');
  status.setAttribute('role','status');
  nav.append(btn('الإحصائيات',open),btn('تحديث اللوحة',business));
  dialog.append(nav,status,root);
  const cost=v=>Number.isFinite(v)?(v/1000).toFixed(3)+' د.ك':'—';
  const markets={kw:'الكويت',ae:'الإمارات',sa:'السعودية',qa:'قطر',bh:'البحرين',om:'عُمان'};
  const stamp=n=>new Date(n*1000).toLocaleString('ar-KW',{timeZone:'Asia/Kuwait',dateStyle:'short',timeStyle:'short'});
  const anchor=(label,url)=>{
   const a=el('a',label);a.dir='auto';a.target='_blank';a.rel='noopener noreferrer';
   if(/^https:\/\//.test(url))a.href=url;
   return a;
  };
  let items=[],sort='recent',limit=18,focusId='',busy=false;
  const search=el('input'),filters=el('div',null,'fi-controls'),list=el('section'),stats=el('div',null,'fb-stats');
  const form=el('form',null,'fb-search'),scan=btn('فحص جديد',null),notice=el('div',null,'fb-notice'),choices=el('section',null,'fb-choices');
  search.type='search';search.dir='auto';search.maxLength=220;search.enterKeyHint='search';search.required=true;
  search.placeholder='اسم المنتج أو الموديل';search.setAttribute('aria-label',search.placeholder);
  scan.type='submit';form.append(search,scan);notice.setAttribute('role','status');
  const hint='اكتب لتصفية السجل، أو اضغط «فحص جديد» للبحث في المتاجر وعن مورّدين.';
  const normalize=value=>value.toLowerCase().replace(/[٠-٩]/g,c=>String(c.charCodeAt(0)-1632))
    .replace(/(?:i[ -]?phone|[اأإآ]ي\s*فون)/gi,'iphone ').replace(/برو/g,'pro').replace(/ماكس/g,'max')
    .replace(/(?:max[ -]*pro|pro[ -]*max)/gi,'pro max').replace(/جيجا(?:بايت)?/g,'gb').replace(/\s+/g,' ').trim();
  const key=value=>normalize(value).replace(/[^\p{L}\p{N}]/gu,'');
  function reset(){
   focusId='';limit=18;choices.replaceChildren();notice.textContent='';status.textContent=hint;paint();
  }
  search.oninput=reset;
  form.onsubmit=e=>{
   e.preventDefault();
   let query=search.value.trim();
   if(query.length<2){notice.textContent='اكتب اسم المنتج ورقم الموديل.';return}
   if(normalize(query).includes('iphone'))query=normalize(query).replace(/\s+(64|128|256|512|1024|2048)$/,' $1 GB');
   run({action:'search',query});
  };
  async function run(body){
   if(busy||!live())return;
   busy=true;focusId='';search.blur();search.disabled=scan.disabled=true;scan.textContent='جارٍ الفحص…';
   choices.replaceChildren();list.replaceChildren();stats.hidden=filters.hidden=true;
   notice.textContent='نقارن أسعار المتاجر ونبحث عن مورّدين محتملين…';
   try{
    const data=await api('business',token,body);
    if(!live())return;
    if(!data.focus){
     const options=data.choices||[];
     notice.textContent=options.length?'اختر الموديل والسعة لعرض النتيجة':'ما لقينا سعر مطابق قابل للحفظ. جرّب رقم الموديل والسعة.';
     for(const o of options)choices.append(btn([o.label,o.storage].filter(Boolean).join(' · '),()=>run({action:'choose',ticket:o.ticket})));
     choices.append(btn('عرض السجل',()=>{search.value='';reset()}));return;
    }
    items=data.items;focusId=data.focus;sort='recent';limit=18;
    notice.textContent=data.pending?'تم الفحص. البحث عن مورّدين مستمر، حدّث اللوحة بعد قليل.':'نتيجة الفحص';
    choices.append(btn('عرض السجل',()=>{search.value='';reset()}));
    paint();dialog.scrollTop=0;
   }catch(e){
    if(!live())return;
    if(['401','403'].includes(e.message)){sync(true);return}
    notice.textContent=e.message==='429'?'في فحوص قيد التنفيذ. جرّب بعد قليل.':e.message==='409'?'انتهى الاختيار، أعد الفحص.':'تعذّر إكمال الفحص. حاول مرة ثانية.';
    choices.append(btn('عرض السجل',()=>{search.value='';reset()}));
   }finally{
    busy=false;search.disabled=scan.disabled=false;scan.textContent='فحص جديد';
   }
  }
  const gap=r=>{
   const gcc=Object.entries(r.offers).filter(([k])=>k!=='kw').map(([,o])=>o.fils);
   return gcc.length&&r.offers.kw?r.offers.kw.fils-Math.min(...gcc):null;
  };
  // Monetary values are integer fils. Price observations never approve a supplier.
  function estimate(r,edits=r.edits||{}){
   const cfg=r.planning,q=r.quote;
   if(!cfg)return null;
   const sell=edits.sell??r.calc.sell;
   function scenario(zone){
    const manual=zone==='quote',o=manual?null:r.offers[zone],foreign=!manual&&zone!=='kw';
    if(manual?!q:!o)return null;
    const qty=edits.qty??(manual?q.qty:1);
    const unit=edits.unit??(manual?q.unit:o.fils);
    const freight=edits.freight??(manual?q.freight:o.shipping*qty);
    const ship=Math.ceil(freight/qty);
    const rate=foreign&&edits.importFee==null?cfg.import_pct:0;
    const importFee=edits.importFee??Math.ceil((unit+ship)*rate/100);
    const payment=edits.payment??(manual?q.fees:Math.ceil((sell||0)*cfg.payment_pct/100));
    const delivery=edits.delivery??(manual?0:cfg.delivery);
    const reserve=edits.reserve??(manual?q.reserve:Math.ceil((sell||0)*cfg.warranty_pct/100));
    const all=unit+ship+importFee+payment+delivery+reserve;
    const plan={zone,o,manual,foreign,qty,unit,freight,ship,importFee,payment,delivery,reserve,sell,all};
    if(sell){
     plan.profit=sell-all;
     plan.total=(sell-unit-importFee-payment-delivery-reserve)*qty-freight;
     plan.limit=Math.floor((sell-payment-delivery-reserve-(edits.importFee||0))*100/(100+rate))-ship;
    }
    return plan;
   }
   if(edits.source)return scenario(edits.source);
   if(q)return scenario('quote');
   return Object.keys(r.offers).map(scenario).sort((a,b)=>a.all-b.all||Number(a.o.catalog)-Number(b.o.catalog))[0];
  }
  const amountLabel=(value,batch=false)=>value==null?'ينقصنا سعر البيع':
   (value<0?'خسارة ':value>0?'ربح ':'تعادل ')+(batch?'الدفعة':'الحبة')+' · '+cost(Math.abs(value));
  const basisText=(plan,edits)=>!plan?'راجع مصدر الشراء':edits?.unit?'شراء معدّل':plan.manual?'عرض المورّد المحفوظ':plan.o?.catalog?'حسب الكتالوج · التوفر غير مؤكد':'حسب سعر التجزئة';
  function putHeadline(mark,plan){
   mark.textContent=plan?'تقديريًا · '+amountLabel(plan.profit):'مصدر الشراء المحفوظ غير متاح';
   mark.className='fb-amount'+(plan?.profit<0?' fb-loss':plan?.profit>0?' fb-gain':'');
  }
  function calculator(r,box,mark){
   const card=el('div',null,'fb-profit'),panel=el('details',null,'fb-adjust'),form=el('form'),grid=el('div',null,'fb-inputs');
   const caption=el('summary','تعديل الحسبة'),source=el('select'),fields={},note=el('p'),message=el('p');
   let edits={...r.edits},dirty=false;
   const liveAmount=el('strong');liveAmount.setAttribute('role','status');
   const asText=(n,k)=>n==null?'':k==='qty'?String(n):(n/1000).toFixed(3);
   function line(label,value){
    const row=el('div',null,'fi-line');row.append(el('span',label),el('bdi',value));card.append(row);
   }
   function draw(){
    const plan=estimate(r,edits);
    putHeadline(mark,plan);putHeadline(liveAmount,plan);card.replaceChildren();
    mark.nextElementSibling.textContent=basisText(plan,edits);
    if(!plan){
     card.append(el('p','غيّر مصدر الشراء أو ارجع للحسبة التلقائية.'));return;
    }
    const p=plan,o=p.o;
    const from=p.manual?r.quote.supplier:(o.store||markets[p.zone])+' · '+markets[p.zone];
    const basis=edits.unit!=null?'سعر شراء معدّل':p.manual?'عرض محفوظ':o.catalog?'سعر كتالوج غير مؤكّد':'سعر تجزئة مرصود';
    const label=edits.unit!=null?basis+' · '+(markets[p.zone]||'حسبة المورّد'):basis+' · '+from+(o?.knet?' · كي نت':'');
    card.append(o&&edits.unit==null?anchor(label,o.url):el('strong',label));
    line('الشراء للحبة',cost(p.unit));
    line('المصاريف للحبة',cost(p.all-p.unit));
    line('التكلفة للحبة',cost(p.all));
    line(edits.sell?'بيع معدّل':'بيع فايندزاي',cost(p.sell));
    if(p.qty>1&&p.sell)card.append(el('strong',amountLabel(p.total,true)+' · '+p.qty+' حبة'));
    if(p.sell&&p.limit>0)line('أقصى شراء للتعادل',cost(p.limit));
    if(!p.sell)card.append(el('p','ما توفر سعر كويتي. نحتاج سعر بيع لحساب الربح.'));
    else if(p.limit<=0)card.append(el('p','المصاريف وحدها تستهلك سعر البيع.'));
    if(p.manual&&p.qty<r.quote.moq)card.append(el('p','الكمية أقل من الحد الأدنى للمورّد.'));
    if(p.manual&&Date.now()/1000-r.quote.saved>86400)card.append(el('p','مرّ يوم على عرض المورّد. راجع صلاحيته.'));
    if(!p.manual&&edits.unit==null)card.append(el('p',o.catalog?'الحسبة مشروطة بتوفّر سعر الكتالوج. ما عندنا عرض جملة مؤكد.':'الحسبة على شراء بالتجزئة. ما عندنا عرض جملة مؤكد.'));
    if(p.foreign&&o.shipping_kind==='budget'&&edits.freight==null)card.append(el('p','الشحن ميزانية تقريبية لعدم توفر تسعيرة.'));
    if(Object.keys(edits).length)card.append(el('small',dirty?'معاينة قبل الحفظ':'يشمل تعديلاتك المحفوظة'));
    for(const [k,f] of Object.entries(fields)){
     if(document.activeElement!==f)f.value=asText(p[k],k);
    }
    const cfg=r.planning;
    note.textContent=p.manual?'عرضك المحفوظ يجمع الدفع والتوصيل في بند واحد والشحن والتخليص في بند واحد. أي تعديل هنا يخص الحسبة فقط.':
     'الافتراضات قبل تعديلك للحبة الواحدة تشمل '+cfg.payment_pct+'٪ للدفع و'+cfg.warranty_pct+'٪ احتياطي ضمان من البيع، و'+cost(cfg.delivery)+' للتوصيل. '+
     (p.foreign?'شحن مستقل لكل حبة واحتياطي استيراد '+cfg.import_pct+'٪ من الشراء والشحن، قابل للتعديل حسب التكلفة الفعلية.':'نفترض استلامك من المتجر المحلي بدون رسوم.');
   }
   const options=[['','تلقائي · '+(r.quote?'عرضك المحفوظ':'أقل تكلفة')]];
   if(r.quote)options.push(['quote','عرضك المحفوظ']);
   for(const [k,o] of Object.entries(r.offers))options.push([k,markets[k]+' · '+o.store]);
   if(edits.source&&!options.some(([k])=>k===edits.source))options.push([edits.source,'المصدر السابق غير متاح']);
   for(const [k,label] of options){
    const option=el('option',label);option.value=k;option.selected=k===(edits.source||'');source.append(option);
   }
   const sourceLabel=el('label','مصدر الشراء · المبالغ بالدينار');sourceLabel.append(source);
   source.onchange=()=>{
    const next=source.value;
    edits=next?{source:next}:{};
    dirty=true;message.textContent='تغيّر المصدر. راجع الحسبة قبل الحفظ.';draw();
   };
   for(const [k,label] of [['unit','شراء الحبة'],['sell','بيع الحبة'],['qty','الكمية'],['freight','شحن الدفعة'],['importFee','استيراد للحبة'],['payment','دفع للحبة'],['delivery','توصيل للحبة'],['reserve','ضمان ومصاريف للحبة']]){
    const field=el('label',label),f=fields[k]=el('input');
    f.type='number';f.required=k!=='sell'||!!r.calc.sell;f.min=k==='qty'?'1':['unit','sell'].includes(k)?'0.001':'0';
    f.max=k==='qty'?'99999':'999999.999';f.step=k==='qty'?'1':'0.001';f.inputMode=k==='qty'?'numeric':'decimal';
    f.oninput=()=>{
     dirty=true;message.textContent='';
     if(!f.value||!f.validity.valid){
      if(!f.required&&!f.value){delete edits[k];draw();return}
      liveAmount.textContent=mark.textContent='راجع القيمة المدخلة';card.replaceChildren();return;
     }
     if(!edits.source&&['unit','freight','importFee'].includes(k)){
      edits.source=estimate(r,edits)?.zone;
      if(edits.source)source.value=edits.source;
     }
     edits[k]=Math.round(Number(f.value)*(k==='qty'?1:1000));
     draw();
    };
    field.append(f);grid.append(field);
   }
   const save=btn('حفظ التعديل',null),resetCosts=btn('الرجوع للتلقائي',()=>persist({})),actions=el('div',null,'fi-controls');
   save.type='submit';actions.append(save,resetCosts);message.setAttribute('role','status');
   async function persist(values){
    if(!live()||save.disabled)return;
    save.disabled=resetCosts.disabled=true;
    try{
     const data=await api('business',token,{action:'estimate',edits:values,id:r.id,revision:r.revision,seen:r.seen});
     if(!live())return;
     items=data.items;focusId=r.id;choices.replaceChildren(btn('عرض السجل',()=>{search.value='';reset()}));
     notice.textContent=Object.keys(values).length?'تم حفظ التعديل لهذا المنتج.':'رجعنا للحسبة التلقائية.';paint();dialog.scrollTop=0;
    }catch(e){
     if(['401','403'].includes(e.message)){sync(true);return}
     message.textContent=e.message==='409'?'تغيّرت البيانات، حدّث اللوحة.':'تعذّر الحفظ. راجع القيم.';
    }finally{save.disabled=resetCosts.disabled=false}
   }
   form.onsubmit=e=>{e.preventDefault();if(estimate(r,edits))persist(edits)};
   form.append(sourceLabel,grid,liveAmount,note,actions,message);panel.append(caption,form);
   box.append(card,panel);draw();
  }
  const viable=r=>r.calc.viable&&!Object.keys(r.edits||{}).length;
  const score=(r,k)=>k==='recent'?r.seen:k==='demand'?r.demand:k==='gap'?gap(r)??-Infinity:k==='profit'?r.projection?.profit??-Infinity:
   (viable(r)?3e12:0)+Math.max(0,r.projection?.profit??0)*Math.max(1,r.demand);
  for(const [k,title] of [['recent','الأحدث'],['best','الأولوية'],['demand','الطلب'],['profit','ربح الحبة'],['gap','فرق الخليج']]){
   const b=btn(title,()=>{sort=k;limit=18;paint()});b.dataset.sort=k;filters.append(b);
  }
  function paint(){
   if(!live())return;
   for(const b of filters.children)b.setAttribute('aria-pressed',String(b.dataset.sort===sort));
   stats.hidden=filters.hidden=!!focusId;
   const term=key(search.value);
   for(const r of items)r.projection=estimate(r);
   const rows=items.filter(r=>focusId?r.id===focusId:key(r.name).includes(term)||key(r.offers.kw?.store||'').includes(term))
       .sort((a,b)=>score(b,sort)-score(a,sort)||b.demand-a.demand||b.seen-a.seen);
   stats.replaceChildren();
   for(const [label,n] of [['منتج',rows.length],['سعر خليجي أقل',rows.filter(r=>gap(r)>0).length],['ربح تقديري',rows.filter(r=>r.projection?.profit>0).length]]){
    const box=el('div');box.append(el('strong',String(n)),el('span',label));stats.append(box);
   }
   list.replaceChildren();
   if(!rows.length)list.append(el('p',items.length?'ما في نتيجة بالسجل. اضغط «فحص جديد» للبحث في المتاجر.':'ابدأ بكتابة الموديل واضغط «فحص جديد».'));
   rows.slice(0,limit).forEach((r,i)=>{
    const box=el('details'),head=el('summary'),title=el('bdi',r.name),meta=el('small',(!i&&sort==='recent'?'آخر فحص · ':'')+stamp(r.seen)+' · '+r.demand+' فحوص من صفحة الأسعار'+(r.age>14400?' · يحتاج إعادة فحص':''));
    const mark=el('span');putHeadline(mark,r.projection);
    const basis=el('small',basisText(r.projection,r.edits));
    head.append(title,mark,basis,meta);box.append(head);
    if(focusId||(!i&&sort==='recent')||rows.length===1){box.open=true;detail(r,box,mark)}
    box.ontoggle=()=>{if(box.open&&box.children.length===1)detail(r,box,mark)};
    list.append(box);
   });
   if(rows.length>limit)list.append(btn('عرض المزيد',()=>{limit+=18;paint()}));
  }
  function detail(r,card,mark){
   calculator(r,card,mark);
   const box=el('details',null,'fb-sources'),count=r.suppliers.filter(x=>!x.market).length;
   box.append(el('summary','الأسعار والمورّدون المحتملون ('+count+')'));card.append(box);
   for(const [zone,label] of Object.entries(markets)){
    const o=r.offers[zone];if(!o)continue;
    const line=el('div',null,'fi-line');
    line.append(anchor(label+' · '+o.store+(o.knet?' · كي نت':'')+(o.catalog?' · كتالوج':''),o.url),el('bdi',cost(o.fils)));
    box.append(line);
   }
   box.append(el('h3','المورّدون المحتملون'));
   const leads=r.suppliers.filter(x=>!x.market);
   if(!leads.length)box.append(el('p','ما عندنا رابط مورّد لهذا الموديل حاليًا.'));
   for(const lead of leads)box.append(anchor(lead.host+' · '+lead.title+(lead.minimum?' · حد أدنى معلن '+lead.minimum:''),lead.url));
   if(/ecovacs|deebot|إيكوفاكس/i.test(r.name))box.append(anchor('التواصل التجاري الرسمي مع ECOVACS','https://www.ecovacs.com/ae/business_contact'));
   box.append(anchor('بحث عن سعر جملة','https://www.google.com/search?q='+encodeURIComponent(r.name+' wholesale distributor UAE Saudi Kuwait')));
   box.append(el('p','الروابط للاستفسار. سعر الجملة والكمية والضمان تحتاج عرضًا مكتوبًا من المورّد.'));
   box.append(el('p','أسعار المنتج قبل الشحن. راجع التوفر والضمان وبلد النسخة. فرق الخليج لا يشمل مصاريفك.'));
   const compare=el('div',null,'fi-controls');
   for(const [country,code] of [['الكويت','kw'],['الإمارات','ae'],['السعودية','sa']]){
    compare.append(anchor('بحث '+country,'https://www.google.com/search?gl='+code+'&q='+encodeURIComponent(r.name+' '+country)));
   }
   box.append(compare);
   for(const lead of r.suppliers.filter(x=>x.market))box.append(anchor('سعر مرصود غير مؤكد · '+lead.market+' · '+lead.amount+' · '+lead.host,lead.url));
   const plan=r.projection;
   const q=r.quote||(plan?{supplier:r.edits?.unit?'غير محدد':plan.o.store||markets[plan.zone],warranty:'غير مؤكد',unit:plan.unit,qty:plan.qty,moq:1,
    freight:plan.freight+plan.importFee*plan.qty,fees:plan.payment+plan.delivery,reserve:plan.reserve}:{});
   const form=el('form'),grid=el('div',null,'fb-inputs'),fields={};
   const quoteBox=el('details',null,'fb-sources');quoteBox.append(el('summary',q.saved?'عرض المورّد المحفوظ':'إضافة عرض مورّد'));card.append(quoteBox);
   form.autocomplete='off';
   form.append(el('h3','عرض المورّد'+(q.saved?' · '+stamp(q.saved):'')),el('p','للعرض الفعلي فقط. القيم الأولية تقديرية، وحفظ العرض يستبدل تعديلات الحسبة.'),grid);
   for(const [k,label,type] of [['supplier','اسم المورّد','text'],['warranty','الضمان ومكان الصيانة','text'],['unit','شراء الحبة من المورّد'],['moq','أقل كمية للطلب','int'],['qty','الكمية المطلوبة','int'],['freight','شحن وتخليص للدفعة'],['fees','دفع وتوصيل للحبة'],['reserve','ضمان ومصاريف للحبة']]){
    const line=el('label',label),f=fields[k]=el('input');f.required=true;f.maxLength=100;
    if(type==='text'){f.dir='auto';f.value=q[k]||''}
    else{f.type='number';f.step=type==='int'?'1':'0.001';f.min=type==='int'?'1':k==='unit'?'0.001':'0';f.max=type==='int'?'99999':'9999999';f.inputMode=type==='int'?'numeric':'decimal';f.value=q[k]==null?'':type==='int'?q[k]:(q[k]/1000).toFixed(3)}
    line.append(f);grid.append(line);
   }
   for(const [k,title] of [['written','عندي عرض مكتوب مطابق للموديل'],['trusted','تحققت من المورّد والضمان'],['stock','تأكدت من توفر الكمية']]){
    const line=el('label'),f=fields[k]=el('input');f.type='checkbox';f.checked=!!q[k];line.append(f,el('span',title));form.append(line);
   }
   const summary=el('div',null,'fb-result'),message=el('p'),actions=el('div',null,'fi-controls');
   message.setAttribute('role','status');
   function preview(){
    const sell=r.calc.sell;
    summary.replaceChildren(el('strong',sell?'سعر فايندزاي المقترح '+cost(sell):'نحتاج سعر كويتي مؤكد لحساب الربح'));
    const n=k=>Number(fields[k].value),f=k=>Math.round(n(k)*1000);
    if(!['unit','moq','qty','freight','fees','reserve'].every(k=>fields[k].validity.valid))return;
    const qty=n('qty'),landed=f('unit')+Math.ceil(f('freight')/qty),all=landed+f('fees')+f('reserve');
    const profit=sell-all;
    const metrics=[['التكلفة الواصلة للحبة',landed],['التكلفة الكاملة للحبة',all]];
    if(sell)metrics.push(['ربح الحبة التقديري',profit],['ربح الدفعة التقديري',(sell-f('unit')-f('fees')-f('reserve'))*qty-f('freight')]);
    for(const [name,value] of metrics){const line=el('div',null,'fi-line');line.append(el('span',name),el('bdi',cost(value)));summary.append(line)}
    summary.append(el('p',qty<n('moq')?'الكمية أقل من الحد الأدنى':r.age>14400?'أعد فحص سعر السوق قبل القرار':sell&&profit<=0?'التكلفة ما تترك لك ربح':'الحساب تقديري. الحفظ خاص ولا ينشر أي عرض.'));
   }
   form.oninput=preview;form.append(summary,actions,message);preview();
   const save=btn('حفظ العرض',null);save.type='submit';actions.append(save);
   if(q.saved)actions.append(btn('حذف العرض',()=>{if(confirm('حذف عرض المورّد المحفوظ؟'))write({clear:true})}));
   async function write(data){
    if(!live())return;
    for(const b of actions.children)b.disabled=true;
    message.textContent='جارٍ الحفظ…';
    try{
     const response=await api('business',token,{...data,id:r.id,revision:r.revision});
     if(!live())return;
     items=response.items;paint();status.textContent=data.clear?'تم حذف عرض المورّد.':'تم الحفظ في حساب المالك فقط.';
     dialog.scrollTop=0;
    }catch(e){
     if(!live())return;
     if(['401','403'].includes(e.message)){sync(true);return}
     message.textContent=e.message==='409'?'تغيّر العرض. حدّث اللوحة قبل التعديل.':'تعذّر الحفظ. راجع القيم وحاول مجددًا.';
    }finally{for(const b of actions.children)b.disabled=false}
   }
   form.onsubmit=e=>{e.preventDefault();write(Object.fromEntries(Object.entries(fields).map(([k,f])=>[k,f.type==='checkbox'?f.checked:f.value.trim()])))};
   quoteBox.append(form);
  }
  try{
   const data=await api('business',token);if(!live())return;
   items=data.items;
   status.textContent=hint;
   root.append(form,notice,choices,stats,filters,list,el('p','الفحوص بتوقيت الكويت. الطلب لآخر ٣٠ يومًا. خصم فايندزاي ١٠٪ حتى دينارين. أعد الفحص بعد ٤ ساعات وراجع عرض المورّد يوميًا.'));
   paint();
  }catch(e){if(live()){if(['401','403'].includes(e.message))sync(true);else status.textContent='تعذّر تحميل الفرص. اضغط تحديث اللوحة.'}}
 }
 function open(){
  if(!allowed||!authToken||accountToken()!==authToken){pending=true;sync(true);return}
  dismiss();shell();dialog.scrollTop=0;
  const businessButton=btn('Findzai Business',business);
  businessButton.className='fi-inbox';dialog.append(businessButton);
  const ticketButton=btn(t('طلبات الدعم','Support inbox'),()=>inbox());
  ticketButton.className='fi-inbox';dialog.append(ticketButton);
  const token=authToken;
  api('tickets?count_only=true',token).then(data=>{
   if(ticketButton.isConnected&&accountToken()===token)ticketButton.textContent+=' ('+data.open+')';
  }).catch(()=>{});
  const controls=el('div',null,'fi-controls');
  for(const [n,a,b] of [[1,'اليوم','Today'],[7,'٧ أيام','7 days'],[30,'٣٠ يوم','30 days']]){
   const period=btn(t(a,b),()=>{days=n;open()});period.setAttribute('aria-pressed',String(days===n));controls.append(period);
  }
  controls.append(btn(t('تحديث','Refresh'),()=>load(true)));
  const filter=el('label'),input=el('input');input.type='checkbox';input.checked=exclude;
  input.onchange=()=>{exclude=input.checked;load(true)};
  filter.append(input,document.createTextNode(t('استبعاد حساب المالك وحسابات المراجعة','Exclude owner and review accounts')));
  const stamp=el('p',null,'fi-stamp');stamp.setAttribute('role','status');
  dialog.append(controls,filter,stamp,el('section',null,'fi-data'));
  window.dispatchEvent(new Event('fz-usage-account'));
  load(true);
 }
 function renderData(d){
  const box=dialog.querySelector('.fi-data'),frame=document.createDocumentFragment();
  const number=x=>x==null?'—':x.toLocaleString('en-US');
  const ratio=(a,b)=>b?(100*a/b).toFixed(1)+'%':'—';
  const duration=s=>s==null?'—':Math.floor(s/60)+':'+String(s%60).padStart(2,'0');
  const date=x=>new Date(x*1000+10800000).toISOString().slice(0,16).replace('T',' ');
  const section=(title,note)=>{
   const group=el('article');group.append(el('h3',title));
   if(note)group.append(el('p',note));frame.append(group);return group;
  };
  const line=(g,name,value)=>{const row=el('div',null,'fi-line');row.append(el('span',name),el('bdi',number(value)));g.append(row)};
  const cards=el('div',null,'fi-grid');
  function card(title,value,caption){
   const tile=el('div');tile.append(el('span',title),el('strong',number(value)),el('small',caption));cards.append(tile);
  }
  const avg=d.sessions?Math.round(d.seconds/d.sessions):null;
  const total=d.searches!=null&&d.market!=null?d.searches+d.market:null;
  card(t('زوّار الموقع','Web visitors'),d.visitors,t('متصفحات مختلفة','Distinct browsers'));
  card(t('متوسط الوقت النشط','Avg. active time'),duration(avg),t('دقيقة:ثانية لكل زيارة','min:sec per session'));
  card(t('عمليات البحث','Searches'),total,t('السوق + الذكي + الخدمات','Marketplace + smart + services'));
  card(t('المعلنون','Advertisers'),d.advertisers,t('حسابات قدّمت إعلانات','Accounts that submitted ads'));
  card(t('الإعلانات المقدّمة','Ads submitted'),d.ads,t('نُشر منها ','Published ')+number(d.published));
  card(t('عمليات الشراء','Purchases'),d.purchases,t('المشترون ','Buyers ')+number(d.buyers));
  frame.append(cards);
  const webStart=d.started?date(d.started).slice(0,10):null;
  const webNote=d.started?t('قياس زيارات الموقع وبحث السوق من ','Web visits and marketplace tracking since ')+date(d.started)+t(' بتوقيت الكويت. تُحسب الزيارة في تبويب واحد وتنتهي بعد ٣٠ دقيقة من الخمول أو عند منتصف الليل. يتوقف احتساب الوقت عند مغادرة الصفحة أو بعد دقيقة دون تفاعل.',' Kuwait time. Sessions reset per tab after 30 minutes idle or at midnight. Time pauses when away or after one idle minute.'):t('قياس الزيارات غير متاح حالياً.','Visit tracking is unavailable.');
  const visits=section(t('نشاط الموقع','Website activity'),webNote);
  line(visits,t('الزيارات','Sessions'),d.sessions);
  line(visits,t('الوقت النشط لكل متصفح خلال الفترة','Active time per browser over period'),duration(d.visitors?Math.round(d.seconds/d.visitors):null));
  const graph=el('div',null,'fi-bars');graph.dir='ltr';
  const peak=Math.max(1,...d.days.map(v=>v.sessions));
  for(const v of d.days){
   const slot=el('div'),bar=el('i');bar.style.height=Math.round(100*v.sessions/peak)+'%';
   slot.title=v.date+' · '+(webStart&&v.date>=webStart?v.sessions:'—');
   if(v.sessions)slot.append(bar);graph.append(slot);
  }
  if(d.days.length>1&&d.sessions){visits.append(graph);line(visits,d.days[0].date,d.days.at(-1).date)}
  const searches=section(t('تفصيل البحث','Search breakdown'),t('بحث السوق يحسب إرسال نص بالموقع. البحث الذكي والخدمات من سجلات العمليات المكتملة في الموقع والتطبيق، دون تحميل المزيد أو المحاولات المستردّة.','Marketplace counts submitted web queries. Smart and service searches are completed web and app requests, excluding pagination and refunds.'));
  line(searches,t('بحث السوق بالموقع','Marketplace · web'),d.market);
  for(const [key,a,b] of [['text','بحث ذكي بالنص','Smart · text'],['image','بحث ذكي بالصورة','Smart · photo'],['services','خدمات','Services']])
   line(searches,t(a,b),d.search?d.search[key]||0:null);
  const ads=section(t('إعلانات فايندزيا','Findzia ads'),t('من الإعلانات المقدّمة خلال الفترة، بما فيها إعلانات المنتجات والخدمات على الموقع والتطبيق.','Submissions in the period across web and app, including products and services.'));
  line(ads,t('معلنون نُشر لهم إعلان','Advertisers with published ads'),d.publishers);
  line(ads,t('نسبة الإعلانات التي نُشرت','Share of submissions published'),ratio(d.published,d.ads));
  for(const [key,a,b] of [['queued','قيد المراجعة','Pending'],['changes','تحتاج تعديل','Changes requested'],['rejected','مرفوضة','Rejected'],['withdrawn','مسحوبة','Withdrawn'],['expired','منتهية','Expired']])
   if(d.status?.[key])line(ads,t(a,b),d.status[key]);
  line(ads,t('النشطة الآن من كل الفترات','Active now · all dates'),d.active);
  const paid=section(t('الشراء والتحويل','Purchases & conversion'),t('مشتريات رصيد مؤكدة في الموقع والتطبيق، دون بيئة الاختبار أو الأرصدة الملغاة. النسبة تخص الحسابات المسجّلة التي بحثت في التسوق الذكي أو الخدمات واشترت خلال نفس الفترة، بأي ترتيب.','Verified web and app purchases, excluding sandbox and revoked credits. The rate covers signed-in smart or service searchers who also bought in the same period, in either order.'));
  line(paid,t('بحثوا واشتروا / بحثوا','Bought and searched / searched'),number(d.converted)+' / '+number(d.searchers));
  line(paid,t('نسبة التحويل','Conversion rate'),ratio(d.converted,d.searchers));
  for(const [key,title] of [['apple','App Store'],['mf','MyFatoorah'],['paddle','Paddle']])if(d.paid?.[key])line(paid,title,d.paid[key]);
  const regions=section(t('الدول','Countries'),t('سوق الزيارة وبلد الإعلان، وقد يختلفان عن موقع العميل الفعلي.','Selected market and listing country, not physical location.'));
  let names;try{names=new Intl.DisplayNames([ar()?'ar':'en'],{type:'region'})}catch{}
  const keys=[...new Set([...Object.keys(d.countries||{}),...Object.keys(d.markets||{})])];
  if(!keys.length)regions.append(el('p',t('لا توجد دول مسجّلة للفترة.','No countries recorded for this period.')));
  else line(regions,t('الدولة','Country'),t('زيارات / إعلانات','Visits / ads'));
  for(const code of keys){let name=code;try{name=names?.of(code)||code}catch{}
   line(regions,name,number(d.countries?d.countries[code]||0:null)+' / '+number(d.markets?d.markets[code]||0:null))}
  const details=el('details');details.append(el('summary',t('التفاصيل اليومية','Daily totals')));
  const table=el('table');
  function row(items,tag){const tr=el('tr');for(const x of items)tr.append(el(tag,number(x)));table.append(tr)}
  row([t('اليوم','Date'),t('زيارات','Visits'),t('السوق','Market'),t('ذكي وخدمات','Smart & services'),t('إعلانات','Ads'),t('شراء','Paid')],'th');
  for(const v of d.days.slice().reverse()){
   const measured=webStart&&v.date>=webStart;
   row([v.date.slice(5),measured?v.sessions:null,measured?v.market:null,d.search?v.searches:null,d.status?v.ads:null,d.paid?v.purchases:null],'td')
  }
  details.append(table);frame.append(details);
  frame.append(el('p',t('الشرطة تعني أن القياس غير متاح. قد تشمل الزيارات تجارب بدون تسجيل دخول، وبعض المتصفحات تمنع القياس.','A dash means unavailable. Signed-out tests may be included. Some browsers block measurement.')));
  box.replaceChildren(frame);
 }
 async function load(clear=false){
  if(!dialog.open||!allowed||!dialog.querySelector('.fi-data'))return;
  if(!authToken||authToken!==accountToken()){sync();return}
  clearTimeout(refreshTimer);
  const seq=++requestId,token=authToken,stamp=dialog.querySelector('.fi-stamp');
  if(clear){dialog.querySelector('.fi-data').replaceChildren();stamp.textContent=t('جاري التحديث…','Refreshing…')}
  try{
   const data=await api('summary?days='+days+'&exclude='+exclude,token);
   if(!dialog.open||seq!==requestId||token!==accountToken())return;
   const expanded=dialog.querySelector('details')?.open;
   renderData(data);if(expanded)dialog.querySelector('details').open=true;
   stamp.textContent=t('آخر تحديث بتوقيت الكويت ','Updated · Kuwait time ')+new Date(data.updated*1000+10800000).toISOString().slice(11,16)+t(' · تحديث كل دقيقة',' · refreshes every minute');
  }catch(err){
   if(seq!==requestId)return;
   if(['401','403','409'].includes(err.message)){allowed=false;removeMenu();message(t('تأكد من تسجيل الدخول بحساب المالك.','Sign in with the owner account.'),t('فتح الحساب','Open account'),login);return}
   stamp.textContent=t('تعذّر تحديث الأرقام. حاول مرة ثانية.','Refresh failed. Please try again.');
  }finally{if(seq===requestId&&allowed&&dialog.open&&!document.hidden)refreshTimer=setTimeout(()=>load(),60000)}
 }
 dialog.addEventListener('cancel',dismiss);
 dialog.addEventListener('close',()=>{if(!dialog.open){++requestId;clearTimeout(refreshTimer);dialog.replaceChildren();window.dispatchEvent(new Event('fz-usage-account'))}});
 document.addEventListener('visibilitychange',()=>{if(document.hidden)clearTimeout(refreshTimer);else{sync();load()}});
 window.addEventListener('pageshow',()=>{sync();if(dialog.open)load()});
 window.addEventListener('pagehide',()=>{if(dialog.open){dialog.close();dialog.replaceChildren()}});
 $('#open-menu')?.addEventListener('click',()=>sync(),true);
 return sync;
})();

viewport();render();syncTheme();syncAccount();checkAccess();
const initial=new URL(location.href),auth=/(?:^#|&)(?:findzia-login|findzia-auth-error)=/.test(initial.hash),key=initial.searchParams.get('project');
if(auth){const hash=initial.hash;initial.hash='';const project=Object.hasOwn(projects,key)?key:'account';initial.searchParams.set('project',project);history.replaceState({findziaHub:true},'',initial.pathname+initial.search);openProject(project,{push:false,hash})}else restoreProject();
})();
