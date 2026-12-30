(()=>{
 'use strict';
 const root=document.documentElement,$=s=>document.querySelector(s);
 const page=$('#app-landing'),form=$('#app-search'),input=$('#app-text'),alert=$('#app-alert');
 const labels={
  ar:{importIg:'من إنستغرام إلى السوق',importIgHint:'حوّل منشوراتك إلى إعلانات',importIgZipHint:'استورد منشوراتك من ملف ZIP',igStart:'ابدأ',bulk:'إضافة عدة منتجات',bulkHint:'صور أو ملفات Excel وCSV',inbox:'الرسائل',homeDesign:'التصميم المنزلي',beta:'تحت التجربة',market:'السوق',listings:'إعلانات السوق',pros:'خدمات',post:'أضف إعلانك',soon:'قريبًا',roomTitle:'صمّم مساحتك',productHeading:'ما الذي تبحث عنه؟',serviceHeading:'أيّ خدمة تحتاج؟',servicesQuery:'اسم الحرفة أو الخدمة',mechanic:'ميكانيكي سيارات',tailor:'خيّاط',electrician:'كهربائي',photos:'اختر من الألبوم',camera:'الكاميرا',search:'بحث',close:'إغلاق',postTitle:'شنو تبي تعلن عنه؟',sell:'بيع منتج',condition:'صوّره ونكتب لك الإعلان',offer:'عرض خدمة',skills:'مهنتك أو نشاطك',mine:'إعلاناتي',wait:'لحظة، نجهّز القسم…',error:'تعذّر فتح القسم. حاول مرة ثانية.',more:'اكتب حرفين على الأقل',loading:'جارٍ الفتح…'},
  en:{importIg:'Sell from Instagram',importIgHint:'Turn your posts into listings',importIgZipHint:'Import posts from a ZIP file',igStart:'Start',bulk:'Add multiple products',bulkHint:'Photos, Excel or CSV',inbox:'Messages',homeDesign:'Home design',beta:'Beta',market:'Marketplace',listings:'Local listings',pros:'Services',post:'Add listing',soon:'Soon',roomTitle:'Design your space',mechanic:'Auto mechanic',tailor:'Tailor',electrician:'Electrician',photos:'Choose from photos',camera:'Camera',search:'Search',close:'Close',postTitle:'What would you like to list?',sell:'Sell a product',condition:'Snap a photo. We’ll write the ad.',offer:'Offer a service',skills:'Your skills or business',mine:'My listings',wait:'Getting this section ready…',error:'This section could not open. Please try again.',more:'Enter at least two characters.',loading:'Opening…'}
 };
 const copy=key=>{
  const local=window.FindziaHomeCopy.get;
  if(!labels[root.lang]){
   const names={homeDesign:'space',pros:'prosAction',roomTitle:'space'};
   if(names[key])return local(root.lang,names[key]);
  }
  return labels[root.lang]?.[key]||local(root.lang,key)||labels.en[key]||key;
 };
 let project,language,previousHome=false,alertTimer;
 const drafts=new Map();
 const frame=()=>$('#project-content iframe:not([hidden])');
 const action=(name,data={})=>{
  const target=frame();
  if(!target||target.name!=='findzia-project-'+project)return false;
  try{return target.contentWindow.FindziaHubBridge?.action(name,data)||false}catch{return false}
 };
 function message(text='',retry=false){
  clearTimeout(alertTimer);
  alert.hidden=!text;alert.textContent=text;$('#app-retry').hidden=!retry;
  if(text&&!retry)alertTimer=setTimeout(()=>message(),4800);
 }
 function sizeText(){
  input.style.height='auto';
  input.style.height=root.hasAttribute('data-writing')?Math.min(128,input.scrollHeight+2)+'px':'25px';
  $('#app-send').disabled=root.hasAttribute('data-writing')&&!input.value.trim();
 }
 function edit(writing){
  root.toggleAttribute('data-writing',writing);
  if(!writing)input.blur();
  sizeText();
 }
 // The same paths turn from cart to worker. Interpolate SVG coordinates directly
 // so WebKit doesn't need CSS path() animation or a third-party player.
 function createFinder(emblem){
  const select=name=>emblem.querySelector('.lens-'+name);
  const rim=select('rim'),ring=select('ring'),dot=select('dot'),subject=select('subject'),helmet=select('helmet');
  const stem=select('stem'),glint=select('glint'),chassis=select('cart');
  const motion=window.matchMedia('(prefers-reduced-motion: reduce)');
  const shapes=[...emblem.querySelectorAll('path[data-pro]')].map(path=>{
   const number=/-?\d+(?:\.\d+)?/g,cart=path.getAttribute('d'),pro=path.dataset.pro;
   const start=cart.match(number).map(Number),end=pro.match(number).map(Number);
   return amount=>{
    let i=0;
    path.setAttribute('d',!amount?cart:amount===1?pro:cart.replace(number,()=>{
     const j=i++;
     return (start[j]+(end[j]-start[j])*amount).toFixed(2);
    }));
   };
  });
  const mix=(a,b,t)=>a+(b-a)*t;
  const ease=t=>{t=Math.min(1,Math.max(t,0));return t*t*(3-2*t)};
  let id=0,current=0,target=null,oldY;
  function draw(value){
   current=value;
   for(const shape of shapes)shape(value);
   const wheels=1-ease(value/.48);
   chassis.setAttribute('opacity',wheels);
   chassis.setAttribute('transform','translate(23 22) scale('+(.65+.35*wheels)+') translate(-23 -22)');
   const h=ease((value-.25)/.65);
   helmet.setAttribute('opacity',h);
   helmet.setAttribute('transform','translate(23 19) scale('+(.65+.35*h)+' '+(.2+.8*h)+') translate(-23 -19)');
  }
  function finish(){
   cancelAnimationFrame(id);
   id=0;
   if(target!==null)draw(target);
   emblem.style.transform='';
   glint.setAttribute('opacity','0');
   for(const el of [stem,rim,subject])el.removeAttribute('transform');
   ring.removeAttribute('stroke-dasharray');
   dot.setAttribute('r','2.85');
  }
  function change(key,replay=false){
   const next=key==='services'?1:key==='shop'||key==='one'?0:null;
   if(next===target&&!replay)return;
   const entering=target===null||replay,from=current;
   cancelAnimationFrame(id);
   target=next;
   if(next===null||motion.matches){finish();return}
   emblem.style.transform='';
   const y=emblem.getBoundingClientRect().top;
   const offset=entering?0:Math.max(-70,Math.min(70,(oldY??y)-y));
   oldY=y;
   const direction=next?1:-1;
   // Follow the ring round to the signature dot, then settle into focus.
   const started=performance.now(),duration=entering?880:730;
   function tick(now){
    const t=Math.max(0,(now-started)/duration);
    if(t>=1){finish();return}
    const pulse=Math.sin(Math.PI*ease(t));
    const tilt=direction*(entering?-23*(1-ease(t/.72)):14*pulse)-direction*4*Math.sin(2*Math.PI*t)*pulse;
    rim.setAttribute('transform','rotate('+tilt+' 23 23)');
    const shine=Math.sin(Math.PI*ease((t-.44)/.46));
    dot.setAttribute('r',2.85-1.6*shine);
    glint.setAttribute('opacity',shine);
    glint.setAttribute('transform','translate(32.7 8.07) scale('+shine+') translate(-32.7 -8.07)');
    if(entering){
     ring.setAttribute('stroke-dasharray',(.5+101*ease(t/.59))+' 120');
     const extend=ease((t-.175)/.26);
     stem.setAttribute('transform','translate(36 36) scale('+extend+') translate(-36 -36)');
    }else{
     ring.removeAttribute('stroke-dasharray');
     stem.removeAttribute('transform');
    }
    if(offset)emblem.style.transform='translateY('+offset*(1-ease(t/.64))+'px)';
    const pop=entering?ease((t-.12)/.50)+.08*Math.sin(Math.PI*ease((t-.47)/.48)):1-.2*pulse;
    const twist=direction*(entering?-18*(1-ease(t/.62)):-8*pulse);
    subject.setAttribute('transform','translate(23 23) rotate('+twist+') scale('+pop+') translate(-23 -23)');
    draw(entering?next:mix(from,next,ease((t-.09)/.72)));
    id=requestAnimationFrame(tick);
   }
   tick(started);
  }
  motion.addEventListener?.('change',finish);
  window.addEventListener('pagehide',finish);
  return change;
 }
 const changeFinder=createFinder($('.app-emblem'));
 // Translated labels, larger text and credit notices can change the pill height.
 if(window.ResizeObserver){
  const tabs=$('#experience-nav'),layer=$('#project-layer');
  new ResizeObserver(()=>{
   if(tabs.offsetHeight)layer.style.setProperty('--tabs-height',tabs.offsetHeight+'px');
  }).observe(tabs);
 }
 // A second tap on the selected tab replays the reveal without reloading its frame.
 $('#experience-nav').addEventListener('click',event=>{
  const tab=event.target.closest('button[data-experience]');
  if(tab&&project===tab.dataset.experience&&previousHome)changeFinder(project,true);
 });
 function sync(){
  const key=root.dataset.activeProject,lang=root.lang;
  const home=['shop','one','services','space'].includes(key)&&!root.hasAttribute('data-section-workspace')&&!root.hasAttribute('data-project-overlay');
  root.toggleAttribute('data-app-home',home);
  if(key!==project||home!==previousHome){
   if(project)drafts.set(project,input.value);
   project=key;previousHome=home;
   edit(false);message();
   if(home){
    input.maxLength=key==='services'?200:600;
    input.value=drafts.get(key)||'';
    if(!input.value)page.scrollTop=0;
    const center=$('.app-center');
    center.classList.remove('arrive');void center.offsetWidth;center.classList.add('arrive');
   }
  }
  if(language!==lang){
   language=lang;
   for(const link of document.querySelectorAll('.pick-instagram,.market-instagram')){
    const target=new URL(link.href);
    if(lang==='ar')target.searchParams.set('lang','ar');
    else target.searchParams.delete('lang');
    link.href=target.pathname+target.search;
   }
   for(const el of document.querySelectorAll('[data-label]'))el.textContent=copy(el.dataset.label);
   for(const el of document.querySelectorAll('[data-name]'))el.setAttribute('aria-label',copy(el.dataset.name));
  }
  const heading=copy(key==='space'?'roomTitle':key==='services'?'serviceHeading':'productHeading');
  if($('#app-question').textContent!==heading)$('#app-question').textContent=heading;
  input.placeholder=copy(key==='services'?'servicesQuery':'shopQuery');
  input.setAttribute('aria-label',input.placeholder);
  changeFinder(home?key:null);
  if(home&&!$('#retry-project').hidden)message(copy('error'),true);
 }
 new MutationObserver(sync).observe(root,{attributes:true,attributeFilter:['lang','data-active-project','data-section-workspace','data-project-overlay']});
 new MutationObserver(sync).observe($('#retry-project'),{attributes:true,attributeFilter:['hidden']});
 $('#app-retry').onclick=()=>{message();$('#retry-project').click()};
 window.addEventListener('DOMContentLoaded',sync);
 window.addEventListener('pageshow',sync);
 input.onfocus=()=>edit(true);
 input.oninput=()=>{if(!root.hasAttribute('data-writing'))edit(true);else sizeText()};
 input.onkeydown=e=>{
  if(e.key==='Escape')edit(false);
  if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();form.requestSubmit()}
 };
 // Keep the keyboard and hit target in place through the native submit click.
 for(const button of form.querySelectorAll('button[type=submit]')){
  button.addEventListener('pointerdown',e=>{if(e.button===0)e.preventDefault()});
 }
 $('#app-clear').onclick=()=>{input.value='';edit(false)};
 page.addEventListener('pointerdown',e=>{if(!form.contains(e.target))edit(false)});
 for(const item of document.querySelectorAll('.app-trades button')){
  item.onclick=()=>{input.value=item.textContent;input.focus();sizeText()};
 }
 form.onsubmit=e=>{
  e.preventDefault();
  const query=input.value.trim();
  if(!query){input.focus();return}
  if(project==='services'&&query.length<2){message(copy('more'));input.focus();return}
  const state=action('state');
  if(!state||state.busy){message(copy('wait'));return}
  const result=action('search',{query});
  if(result===true){edit(false);message()}
  else message(copy(result==='needs-query'?'more':'error'));
 };
 function photo(camera){
  edit(false);message();
  const state=action('state');
  if(!state||state.busy||!state.cameraReady){message(copy('wait'));return}
  if(project==='shop'||project==='one'){
   action('query',{query:input.value.trim()});
   if(!camera){
    const picker=frame().contentDocument.querySelector('input[type=file][id^="fz-photo-"]');
    if(picker&&!picker.disabled){picker.value='';picker.click();return}
   }
  }
  if(!action(camera?'camera':'photos'))message(copy('error'));
 }
 $('#room-photo').onclick=$('#app-album').onclick=()=>photo(false);
 $('#room-camera').onclick=$('#app-camera').onclick=()=>photo(true);
 // Keep the native file chooser on the visible page so Safari can open it
 // on the first tap, even while the same-origin Space frame is starting up.
 const picker=$('#room-plan-file'),planButton=$('#room-plan');
 let pendingPlan=0;
 function cancelPlan(){
  clearTimeout(pendingPlan);pendingPlan=0;picker.value='';
  planButton.disabled=false;planButton.removeAttribute('aria-busy');
 }
 planButton.onclick=()=>{
  if(project!=='space'||pendingPlan)return;
  message();picker.value='';picker.click();
 };
 picker.onchange=()=>{
  if(!picker.files?.length)return;
  const started=Date.now();
  planButton.disabled=true;planButton.setAttribute('aria-busy','true');
  function handOff(){
   pendingPlan=0;
   if(project!=='space'||!previousHome||!picker.files?.length){cancelPlan();return}
   try{
    const view=frame(),doc=view?.contentDocument;
    const target=doc?.getElementById('plan-input');
    if(view?.name==='findzia-project-space'&&target&&typeof target.onchange==='function'){
     // Reuse the same file, preview, crop and design workflow without a second upload.
     const selected=new view.contentWindow.CustomEvent('findzia:floor-plan',{detail:picker.files[0],cancelable:true});
     if(target.dispatchEvent(selected)){
      // The previous Space bundle handles only the native change event.
      target.files=picker.files;
      target.dispatchEvent(new view.contentWindow.Event('change',{bubbles:true}));
     }
     cancelPlan();message();return;
    }
   }catch{cancelPlan();message(copy('error'),true);return}
   if(Date.now()-started>=45000){cancelPlan();message(copy('error'),true);return}
   if(!alert.textContent)message(copy('wait'));
   pendingPlan=setTimeout(handOff,180);
  }
  handOff();
 };
 window.addEventListener('pagehide',cancelPlan);
 $('#room-example').onclick=()=>{
  const demo=frame()?.contentDocument?.querySelector('[data-action="demo"]');
  if(!demo||demo.disabled){message(copy('wait'));return}
  message(copy('loading'));demo.click();
 };
 // Keep native frame notices accessible when the app home covers the original landing.
 $('#project-content').addEventListener('load',event=>{
  const child=event.target;
  if(child.tagName!=='IFRAME'||!child.contentDocument)return;
  const doc=child.contentDocument;
  doc.addEventListener('findzia:new-search',()=>{
   if(child!==frame()||!['shop','services'].includes(project))return;
   drafts.delete(project);
   const url=new URL(location.href);
   if(url.searchParams.has('q')){
    url.searchParams.delete('q');
    history.replaceState(history.state,'',url.href);
   }
   input.value='';edit(false);message();
  });
  const report=()=>{
   if(child!==frame()||!previousHome)return;
   const notice=doc.querySelector('#auth-notice:not(.hidden),#toast,[data-hub-search-notice]');
   if(notice?.textContent.trim()&&!notice.hidden)message(notice.textContent.trim().slice(0,300),notice.id==='auth-notice');
  };
  for(const item of doc.querySelectorAll('#auth-notice,#toast,[data-hub-search-notice]')){
   new MutationObserver(report).observe(item,{childList:true,subtree:true,attributes:true,attributeFilter:['class','hidden']});
  }
  report();
 },true);
 if(!$('#app-post').disabled)$('#app-post').onclick=()=>{edit(false);$('#post-options').showModal()};
 $('#post-options')?.addEventListener('click',e=>{
  if(e.target!==e.currentTarget)return;
  const rect=e.currentTarget.getBoundingClientRect();
  if(e.clientX<rect.left||e.clientX>rect.right||e.clientY<rect.top||e.clientY>rect.bottom)e.currentTarget.close();
 });
})();
