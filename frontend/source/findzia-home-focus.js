/* Presentation adapter only. Native search, billing, uploads and design state
   remain the single source of truth in each section. */
(()=>{
 'use strict';
 const words={
  ar:["مساحتك، بتصميم جديد.", "أضف صورتك", "اختر الخدمة"],
  en:["Your room. Reimagined.", "Add your photo", "Choose a service"],
  fr:["Votre pièce, réinventée.", "Ajouter une photo", "Choisir un service"],
  de:["Ihr Raum. Neu gedacht.", "Foto hinzufügen", "Service wählen"],
  es:["Tu espacio, renovado.", "Añade tu foto", "Elige un servicio"],
  it:["Il tuo spazio, reinventato.", "Aggiungi una foto", "Scegli un servizio"],
  pt:["Seu espaço, renovado.", "Adicione sua foto", "Escolha um serviço"],
  ru:["Ваш интерьер по-новому.", "Добавить фото", "Выбрать услугу"],
  zh:["让你的空间焕然一新。", "添加照片", "选择服务"],
  ja:["あなたの空間を、新しく。", "写真を追加", "サービスを選ぶ"],
  ko:["내 공간, 새로운 모습.", "사진 추가", "서비스 선택"],
  hi:["आपका कमरा, नए रूप में।", "अपनी तस्वीर जोड़ें", "सेवा चुनें"],
  ur:["آپ کی جگہ، ایک نئے انداز میں۔", "اپنی تصویر شامل کریں", "خدمت منتخب کریں"],
  id:["Ruang Anda, wajah baru.", "Tambahkan foto", "Pilih layanan"],
  ms:["Ruang anda, wajah baharu.", "Tambah foto", "Pilih perkhidmatan"],
  nl:["Jouw ruimte, opnieuw bedacht.", "Voeg je foto toe", "Kies een dienst"],
  tr:["Alanınız, yeniden tasarlandı.", "Fotoğrafınızı ekleyin", "Hizmet seçin"]
 };
 function mount(){
  const doc=document.documentElement,root=document.querySelector('.fz-home'),project=doc.dataset.hubProject;
  if(!doc.dataset.findziaEmbedded||!root||!['shop','one','space','services'].includes(project))return;
  if(project==='space'&&doc.hasAttribute('data-space-scene'))return;
  const $=selector=>document.querySelector(selector);
  const entry=document.createElement('section');entry.className='experience-entry';entry.setAttribute('data-no-i18n','');
  const content=document.createElement('div');content.className='experience-copy';
  const title=document.createElement('h1');title.tabIndex=-1;
  const actions=document.createElement('div');actions.className='experience-actions';
  const primary=document.createElement('button');primary.type='button';primary.className='experience-primary';
  actions.append(primary);content.append(title,actions);entry.append(content);
  const setText=(el,value)=>{if(el.textContent!==value)el.textContent=value;};
  const composer=mode=>window.FindziaHubBridge?.composer(mode);
  let state=()=>{},observe=[];
  if(project==='space'){
   const home=$('#home');if(!home)return;home.prepend(entry);doc.dataset.experience='space';
   // Keep access errors and their retry action available in the new scene.
   for(const selector of ['#auth-notice','#retry-access']){const el=$(selector);if(el)content.append(el);}
   primary.onclick=()=>composer('photo');
   state=()=>{const source=$('[data-action="upload"]');primary.disabled=!!source?.disabled;};
   observe=[$('[data-action="upload"]')];
  }else if(project==='services'){
   const main=$('#services-main');if(!main)return;main.prepend(entry);doc.dataset.experience='services';
   primary.onclick=()=>$('#svc-browse')?.click();
   const form=$('#svc-form'),photo=$('#svc-photo-panel'),page=$('.svc-page'),directory=$('#svc-directory');
   entry.append(directory);
   state=()=>{
    const value=$('#svc-query').value.trim(),hasPhoto=!photo.hidden,results=page.dataset.hasResults==='true';
    const browsing=!directory.hidden;
    const stage=browsing?'directory':results?'results':value||hasPhoto?'request':'start';
    if(doc.dataset.experienceStage!==stage)doc.dataset.experienceStage=stage;
    entry.hidden=!['start','directory'].includes(stage);
    content.inert=browsing;content.setAttribute('aria-hidden',String(browsing));
   };
   document.addEventListener('findzia:header-state',state);$('#svc-query').addEventListener('input',state);
   observe=[page,photo,form,$('#svc-submit')];
  }else{
   const home=root.querySelector('[data-dark-home]');if(!home)return;home.append(entry);doc.dataset.experience='shop';
   const notice=document.createElement('div');notice.dataset.hubSearchNotice='';content.insertBefore(notice,actions);
   primary.remove();actions.classList.add('experience-composer-space');actions.setAttribute('aria-hidden','true');
  }
  function render(){
   const language=root.dataset.lang||doc.lang,copy=words[language]||words.en;
   const homeCopy=window.FindziaHomeCopy;
   setText(title,project==='space'?copy[0]:homeCopy.get(language,project==='services'?'serviceHeading':'productHeading'));
   if(project==='space'||project==='services')setText(primary,copy[project==='space'?1:2]);
   state();
  }
  // Observe only state-bearing attributes, never this adapter's own text.
  const observer=new MutationObserver(render);observer.observe(root,{attributes:true,attributeFilter:['data-lang','data-home-state']});
  for(const el of observe)if(el)observer.observe(el,{attributes:true,attributeFilter:['disabled','hidden','data-has-results']});
  doc.dataset.experienceReady='true';render();
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount,{once:true});else mount();
})();
