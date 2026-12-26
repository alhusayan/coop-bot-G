// Included in the listings module. No message content goes into a URL or browser storage.
function chatLabels(){return language==='ar'?{
 ownTitle:'رسائل إعلاني',ownHint:'هذا إعلانك. هنا تظهر استفسارات المشترين عنه.',ownEmpty:'لا توجد استفسارات بعد',edit:'تعديل الإعلان',
 welcome:'ابدأ المحادثة',hint:'اختر سؤالًا جاهزًا أو اكتب رسالتك أدناه.',inbox:'رسائلي',all:'الكل',unread:'غير المقروءة',clear:'قرأت كل رسائلك',empty:'لا توجد رسائل بعد',chat:'راسل البائع',seller:'البائع',buyer:'مشتري',older:'رسائل أقدم',more:'عرض المزيد',
 prompt:'اكتب رسالة…',send:'إرسال',hello:'مرحبًا، هل ما زال متوفرًا؟',price:'هل السعر قابل للتفاوض؟',
 service:'مرحبًا، متى أقرب موعد؟',details:'ممكن تفاصيل أكثر؟',closed:'المحادثة غير متاحة للإرسال.',
 missing:'الإعلان غير متاح',none:'ستظهر هنا مراسلاتك مع المشترين والبائعين.',browse:'تصفّح المنتجات',
 note:'تُحفظ الرسائل لمدة ٩٠ يومًا. لا تشارك رموز التحقق أو بيانات بطاقتك.',
 login:'سجّل دخولك للمراسلة ومتابعة الردود.',retry:'تعذّر الاتصال. حاول مرة ثانية.',slow:'انتظر شوي قبل إرسال رسالة ثانية.',
 block:'حظر المستخدم',unblock:'رفع الحظر',report:'الإبلاغ عن المحادثة',tools:'خيارات المحادثة',new:'جديد'
}:{
 ownTitle:'Listing messages',ownHint:'This is your listing. Questions from buyers will appear here.',ownEmpty:'No enquiries about this listing yet',edit:'Edit listing',
 welcome:'Start a conversation',hint:'Choose a question or write your own message below.',inbox:'Messages',all:'All',unread:'Unread',clear:'You’re all caught up',empty:'No messages yet',chat:'Message seller',seller:'Seller',buyer:'Buyer',older:'Earlier messages',more:'Show more',
 prompt:'Write a message…',send:'Send',hello:'Hi, is this still available?',price:'Is the price negotiable?',
 service:'Hi, when are you available?',details:'Could you share more details?',closed:'Messaging is unavailable.',
 missing:'Listing unavailable',none:'Your conversations with buyers and sellers will appear here.',browse:'Browse products',
 note:'Messages are kept for 90 days. Never share verification codes or card details.',
 login:'Sign in to send messages and see replies.',retry:'Could not connect. Please try again.',slow:'Please wait before sending another message.',
 block:'Block user',unblock:'Unblock user',report:'Report conversation',tools:'Conversation options',new:'New'
}}
function chatIcon(){
 const icon=document.createElementNS('http://www.w3.org/2000/svg','svg');
 icon.setAttribute('viewBox','0 0 24 24');icon.setAttribute('class','icon');icon.setAttribute('aria-hidden','true');
 icon.innerHTML='<path d="M5 17a8 8 0 0 1-2-5.5C3 6.8 7 3 12 3s9 3.8 9 8.5S17 20 12 20c-1.3 0-2.5-.2-3.6-.7L3 21zM8 10h8m-8 4h5"/>';
 return icon;
}
function chatLink(listing=''){
 const labels=chatLabels();
 const a=el('a',listing?labels.chat:labels.inbox,listing?'primary chat-cta':'text-btn chat-inbox');
 a.href='/sell?view=messages'+(listing?'&listing='+listing:'');
 a.prepend(chatIcon());return a;
}
async function startChat(){
 const c=chatLabels(),box=$('messages'),listing=params.get('listing')||'';
 let thread=params.get('thread')||'',busy=false,pending=false,stopped=false,unreadThrough=0;
 let oldest=0,latest=0,nonce='',attempt='',more=false,next=0,initial=true;
 const inboxUrl='/sell?view=messages',urlFor=id=>inboxUrl+'&thread='+id;
 let room=!!(thread||listing),ownListing=false;
 let releaseViewport=()=>{},followLatest=true;
 function scrollToLatest(){
  followLatest=true;list.scrollTop=list.scrollHeight;
 }
 function attachViewport(){
  const viewport=window.visualViewport,events=new AbortController(),options={signal:events.signal};
  const shell=document.body;
  // iOS can pan the visual viewport without resizing the layout viewport.
  function fit(){
   if(viewport&&viewport.scale!==1)return;
   const height=viewport?.height||window.innerHeight;
   if(height<=0)return;
   shell.style.setProperty('--chat-screen',Math.floor(height)+'px');
   shell.style.setProperty('--chat-top',Math.max(0,viewport?.offsetTop||0)+'px');
   shell.classList.toggle('chat-compact',height<550||window.innerHeight-height>120);
  }
  viewport?.addEventListener('resize',fit,options);
  viewport?.addEventListener('scroll',fit,options);
  window.addEventListener('resize',fit,options);
  window.addEventListener('pageshow',fit,options);
  list.addEventListener('scroll',()=>{
   followLatest=list.scrollHeight-list.scrollTop-list.clientHeight<32;
  },options);
  // Safari can still drag the page behind a keyboard when a short log has no overflow.
  shell.addEventListener('touchmove',event=>{
   if(event.touches.length!==1||!event.cancelable||viewport?.scale>1||event.target.closest('dialog'))return;
   const scroller=event.target.closest('.chat-list,textarea');
   if(!scroller||scroller.scrollHeight<=scroller.clientHeight)event.preventDefault();
  },{signal:events.signal,passive:false});
  // The list also resizes when the draft wraps or the keyboard changes height.
  const observer=new ResizeObserver(()=>{if(followLatest)scrollToLatest()});
  observer.observe(list);
  fit();
  return ()=>{
   events.abort();observer.disconnect();shell.classList.remove('chat-compact');
   shell.style.removeProperty('--chat-screen');shell.style.removeProperty('--chat-top');
  };
 }
 const note=el('p',t('loading'),'chat-notice');note.setAttribute('role','status');
 const heading=el('div','','chat-heading'),list=el('div','','chat-list'),controls=el('div','','chat-controls');
 const notice=text=>{note.textContent=text;note.hidden=!text};
 const headingLink=$('mine-link');
 if(room){headingLink.hidden=false;headingLink.textContent=c.inbox;headingLink.href=inboxUrl}
 show('messages');document.title=c.inbox+' · Findzia';
 box.replaceChildren(heading,list,note,controls);
 root.fzRefineBridge={api,context:()=>({country:preferredCountry}),accountSaved:()=>[],newSearch:()=>location.assign('/')};
 const sign=()=>{
  stopped=true;clearTimeout(timer);releaseViewport();box.classList.remove('room');
  box.querySelector('.rate-dialog')?.close();box.hidden=true;
  showVerification();void locateCountry();
 };
 const callback=location.hash.includes('findzia-login');
 try{await import(root.dataset.accountSrc);await root.fzAccount.ready}
 catch{notice(c.retry);controls.append(button('refresh',()=>location.reload()));return}
 if(!token()){sign();return}
 if(callback)root.fzAccount.close();
 const access=token();
 const valid=()=>!stopped&&token()===access;
 root.addEventListener('fz:account-session',()=>{if(!valid())sign()});
 window.addEventListener('pagehide',()=>{stopped=true;clearTimeout(timer);releaseViewport();box.replaceChildren()});
 window.addEventListener('pageshow',event=>{if(event.persisted)location.reload()});
 const format=(stamp,day=false)=>new Intl.DateTimeFormat(language,{hour:'2-digit',minute:'2-digit',
  ...(day?{day:'numeric',month:'short'}:{})}).format(stamp*1000);
 const role=r=>r.selling?c.buyer+' · '+r.thread.slice(-5).toUpperCase():r.ad.seller||c.seller;
 function summary(r,full){
  const ad=r.ad,a=el(ad.active||!full?'a':'div','','chat-summary');
  if(!full)a.href=urlFor(r.thread);
  else if(ad.active)a.href='/listing?id='+ad.id;
  if(ad.photo){
   const img=el('img');img.alt='';img.src=api+'/api/listings/'+ad.id+'/photo?small=true';a.append(img);
  }else{const placeholder=el("span","","chat-placeholder");placeholder.append(contactIcon("chat"));a.append(placeholder)}
  const line=el('div','','chat-snippet'),title=el('strong',ad.title||c.missing);
  title.dir='auto';line.append(title);
  const sub=el('span',role(r));
  if(full&&ad.price)sub.append(' · ',el('bdi',new Intl.NumberFormat(language,{currency:ad.currency,style:'currency'}).format(ad.price)));
  line.append(sub);
  if(!full){
   const preview=el('div',r.preview);preview.dir='auto';line.append(preview);
   const stamp=el('small',format(r.created,true));
   if(r.unread){stamp.append(el('b',c.new));a.classList.add('unread')}
   a.append(line,stamp);
  }else a.append(line);
  return a;
 }
 const command=data=>post('/chat/action',{thread,...data});
 const composer=el('form','','chat-compose'),input=el('textarea'),send=el('button',c.send,'primary');
 input.rows=1;input.maxLength=1000;input.placeholder=c.prompt;input.setAttribute('aria-label',c.prompt);
 input.enterKeyHint='send';
 // Keep the keyboard open when tapping Send. Keyboard navigation still works.
 send.onpointerdown=send.onmousedown=e=>{if(document.activeElement===input)e.preventDefault()};
 send.type='submit';send.disabled=true;composer.append(input,send);
 const quick=el('div','','chat-quick'),closed=el('p',c.closed),older=el('button',c.older,'text-btn');
 const actions=el('details','','chat-tools'),tools=el('summary','•••');
 tools.setAttribute('aria-label',c.tools);actions.append(tools);
 const options=el('div'),block=el('button'),report=el('a',c.report);
 options.append(block,report);actions.append(options);
 const back=el('a','','chat-back');back.href=inboxUrl;back.setAttribute('aria-label',c.inbox);
 const intro=el('div','','chat-intro');intro.hidden=true;
 intro.append(chatIcon(),el('strong',c.welcome),el('span',c.hint),quick);
 let previous='',blocked=false,seenInbox='',paged=false,unreadOnly=false,filterVersion=0;
 const filters=el('div','','inbox-filters');
 if(room){
  box.classList.add('room');list.setAttribute('role','log');list.setAttribute('aria-live','polite');
  older.hidden=true;list.append(older,intro);older.onclick=()=>load(true);
  controls.append(composer,closed,el('small',c.note));controls.hidden=true;
  releaseViewport=attachViewport();
 }else setupInbox();
 function setupInbox(ad){
  heading.append(el('h1',ad?c.ownTitle:c.inbox));
  if(ad){
   document.title=c.ownTitle+' · Findzia';
   const details=summary({ad},true);
   const edit=el('a',c.edit,'text-btn');edit.href='/sell?view=edit&id='+encodeURIComponent(listing);
   details.querySelector('.chat-snippet span').textContent=c.ownHint;
   details.classList.add('own-listing');
   heading.append(details,edit);
  }
  heading.append(filters);
  const choices=[c.all,c.unread].map((name,i)=>{
   const tab=el('button',name);
   tab.type='button';tab.setAttribute('aria-pressed',String(i===0));
   tab.onclick=()=>{
    if(unreadOnly===!!i)return;
    unreadOnly=!!i;++filterVersion;paged=false;next=0;seenInbox='';
    choices.forEach(b=>b.setAttribute('aria-pressed',String(b===tab)));
    list.replaceChildren();controls.replaceChildren();notice(t('loading'));void load();
   };
   filters.append(tab);return tab;
  });
 }
 const ar=language==='ar';
 const labels=ar?{
  rate:'قيّم البائع',edit:'تقييمك',title:'كيف كان تعاملك مع البائع؟',close:'إغلاق',
  speed:'سرعة الرد',credibility:'المصداقية',speedHint:'ما مدى سرعة ردّه على رسائلك؟',
  credibilityHint:'هل كانت معلوماته دقيقة والتزم بما اتفقتما عليه؟',
  note:'قيّم تجربتك في المراسلة. لن يظهر اسمك أو تقييمك الفردي.',
  save:'إرسال التقييم',update:'تحديث التقييم',saving:'جارٍ الحفظ…',done:'شكرًا، حُفظ تقييمك',
  invalid:'ينتهي التقييم بعد ٣٠ يومًا من آخر رد للبائع.',limit:'بلغت حد التقييمات اليوم. حاول غدًا.',
  choose:'اختر تقييمًا لكل بند',out:'من ٥',levels:['ضعيف جدًا','ضعيف','مقبول','جيد','ممتاز']
 }:{
  rate:'Rate seller',edit:'Your rating',title:'How was your experience?',close:'Close',
  speed:'Response speed',credibility:'Reliability',speedHint:'How quickly did the seller reply?',
  credibilityHint:'Was the information accurate and did the seller keep their word?',
  note:'Rate your conversation. Your name and individual rating stay private.',
  save:'Submit rating',update:'Update rating',saving:'Saving…',done:'Thanks, your rating was saved',
  invalid:'Ratings close 30 days after the seller’s last reply.',limit:'Daily rating limit reached. Try again tomorrow.',
  choose:'Select a rating for both items',out:'out of 5',levels:['Very poor','Poor','Fair','Good','Excellent']
 };
 const rate=el('button','','rate-seller');
 rate.type='button';
 const confirmation=el('span','','rate-confirmation');
 confirmation.setAttribute('role','status');
 let currentRating=null,confirmationTimer;
 function renderRate(value){
  currentRating=value;
  const saved=value?.speed;
  const star=el('span',saved?'★':'☆');star.setAttribute('aria-hidden','true');
  rate.replaceChildren(star,document.createTextNode(saved?labels.edit:labels.rate));
 }
 rate.onclick=()=>{
  if(!valid()||!thread||!currentRating||box.querySelector('.rate-dialog'))return;
  const editing=!!currentRating.speed,values={...currentRating};
  const modal=el('dialog','','rate-dialog'),form=el('form'),title=el('h2',labels.title);
  title.id='rate-title';modal.setAttribute('aria-labelledby',title.id);
  const cancel=el('button','×','rate-close');cancel.type='button';cancel.setAttribute('aria-label',labels.close);
  cancel.onclick=()=>modal.close();
  const save=el('button',editing?labels.update:labels.save,'primary');
  save.type='submit';
  form.append(cancel,title);
  const feedback=el('small',labels.note,'rate-note');feedback.setAttribute('role','status');
  for(const name of ['speed','credibility']){
   const field=el('fieldset'),stars=el('div','','rate-stars'),legend=el('legend',labels[name]);
   const score=el('span');legend.append(score);
   const hint=el('small',labels[name+'Hint']);hint.id='rate-'+name;
   field.setAttribute('aria-describedby',hint.id);
   field.append(legend,hint,stars);
   const draw=()=>{
    score.textContent=labels.levels[values[name]-1]||'';
    [...stars.children].forEach((item,i)=>item.classList.toggle('filled',i<values[name]));
   };
   for(let n=1;n<=5;n++){
    const label=el('label'),radio=el('input'),icon=el('span','★');
    icon.setAttribute('aria-hidden','true');
    radio.type='radio';radio.name=name;radio.value=String(n);radio.checked=values[name]===n;
    radio.setAttribute('aria-label',[n,labels.out,labels.levels[n-1]].join(' '));
    radio.onchange=()=>{values[name]=n;feedback.textContent=labels.note;draw()};
    label.append(radio,icon);stars.append(label);
   }
   draw();form.append(field);
  }
  form.append(feedback,save);modal.append(form);box.append(modal);
  modal.onclose=()=>{modal.remove();if(valid()&&rate.isConnected)rate.focus({preventScroll:true})};
  modal.oncancel=e=>{if(save.disabled)e.preventDefault()};
  form.onsubmit=async e=>{
   e.preventDefault();
   if(!valid()||save.disabled)return;
   if(!values.speed||!values.credibility){
    feedback.textContent=labels.choose;form.querySelector('input[name='+(values.speed?'credibility':'speed')+']').focus();return;
   }
   save.disabled=cancel.disabled=true;save.textContent=labels.saving;
   form.querySelectorAll('fieldset').forEach(f=>f.disabled=true);
   try{
    const result=await command({action:'rate',speed:values.speed,credibility:values.credibility});
    if(!valid())return;
    renderRate(result.rating);modal.close();
    clearTimeout(confirmationTimer);
    confirmation.textContent=labels.done;
    confirmationTimer=setTimeout(()=>{confirmation.textContent=''},2600);
    void load();
   }catch(err){
    if(err.status===401){modal.close();failure(err);return}
    feedback.textContent=err.status===403?labels.invalid:err.status===429?labels.limit:c.retry;
   }finally{
    save.disabled=cancel.disabled=false;save.textContent=editing?labels.update:labels.save;
    form.querySelectorAll('fieldset').forEach(f=>f.disabled=false);
   }
  };
  modal.showModal();
 };
 function update(r){
  const signature=JSON.stringify([r.thread,r.ad,r.writable,r.blocked,r.rating,!!latest]);
  if(signature===previous)return;
  previous=signature;controls.hidden=false;blocked=r.blocked;
  heading.replaceChildren(back,summary(r,true));
  if(thread){
   block.textContent=blocked?c.unblock:c.block;
   report.href='mailto:info@findzia.com?subject='+encodeURIComponent(c.report+' · '+thread);
   if(!r.selling&&r.rating){
    renderRate(r.rating);heading.append(rate,confirmation);
   }
   heading.append(actions);
  }
  composer.hidden=!r.writable;closed.hidden=r.writable;
  intro.hidden=!r.writable||!!latest;
  quick.hidden=intro.hidden||!!input.value;quick.replaceChildren();
  if(!intro.hidden)for(const text of r.ad.price?[c.hello,c.price]:[c.service,c.details]){
   const b=el('button',text);b.onclick=()=>{input.value=text;input.oninput();input.focus({preventScroll:true})};quick.append(b);
  }
 }
 function failure(e){
  if(e.status===401){root.fzAccount.expire();sign();return}
  notice(e.status===429?c.slow:e.status===404?c.missing:e.status===403?c.closed:c.retry);
  if(e.status===404){stopped=true;list.replaceChildren();controls.hidden=true;heading.replaceChildren(chatLink())}
 }
 async function load(earlier=false){
  if(!valid()||document.hidden||busy||pending)return;
  busy=true;clearTimeout(timer);const version=filterVersion;
  try{
   if(!room){
    const page=await request('/chat/inbox?lang='+language+'&before='+(earlier?next:0)+(unreadOnly?'&unread_only=true':'')+(ownListing?'&listing='+encodeURIComponent(listing):''),{},true);
    if(!valid()||version!==filterVersion)return;
    const signature=JSON.stringify(page);
    if(earlier||seenInbox!==signature){
     if(!earlier)list.replaceChildren();
     seenInbox=signature;paged=earlier;next=page.next;controls.replaceChildren();
     if(!page.items.length&&!earlier){
      const empty=el('div','','inbox-empty');
      empty.append(contactIcon('email'),el('strong',unreadOnly?c.clear:ownListing?c.ownEmpty:c.empty));
      if(!unreadOnly&&!ownListing){
       const shop=el('a',c.browse,'primary');shop.href='/';empty.append(el('p',c.none),shop);
      }
      list.append(empty);
     }
     for(const row of page.items)list.append(summary(row,false));
     if(next){const b=el('button',c.more,'secondary');b.onclick=()=>load(true);controls.append(b)}
    }
    notice('');return;
   }
   const query=new URLSearchParams({lang:language,...(thread?{thread}:{listing}),
     ...(earlier?{before:oldest}:{after:latest})});
   const r=await request('/chat/history?'+query,{},true);
   if(!valid()||version!==filterVersion||pending||document.hidden||thread&&!query.get('thread')&&r.thread!==thread)return;
   if(r.own){
    // A seller can receive enquiries on this listing, but cannot start a thread with themselves.
    room=false;ownListing=true;releaseViewport();box.classList.remove('room');
    list.removeAttribute('role');list.removeAttribute('aria-live');
    list.replaceChildren();controls.replaceChildren();controls.hidden=false;
    setupInbox(r.ad||{id:listing,active:true});++filterVersion;return;
   }
   if(r.thread)thread=r.thread;
   const stick=followLatest;
   const fragment=document.createDocumentFragment(),height=list.scrollHeight;
   for(const item of r.items){
    const bubble=el('div','',item.mine?'bubble mine':'bubble');
    const body=el('span',item.body);body.dir='auto';bubble.append(body,el('time',format(item.created,true)));
    fragment.append(bubble);latest=Math.max(latest,item.id);oldest=Math.min(oldest||item.id,item.id);
    if(!item.mine&&item.id>unreadThrough)unreadThrough=item.id;
   }
   if(initial||earlier)older.hidden=!r.more;
   if(earlier)older.after(fragment);else list.append(fragment);
   update(r);
   if(earlier)list.scrollTop+=list.scrollHeight-height;
   else if(initial||stick)scrollToLatest();
   initial=false;more=!earlier&&r.more&&query.get('after')!=='0';
   if(unreadThrough&&list.scrollHeight-list.scrollTop-list.clientHeight<80){
    const through=unreadThrough;await command({action:'read',through});unreadThrough=0;
   }
   if(!attempt)notice('');
  }catch(e){if(version===filterVersion||e.status===401)failure(e)}
  finally{
   busy=false;
   if(version!==filterVersion&&valid()){void load();return}
   if(valid()&&!paged)timer=setTimeout(()=>load(),more?350:room?4500:12000);
  }
 }
 input.oninput=()=>{
  send.disabled=pending||!input.value.trim();
  quick.hidden=!!latest||composer.hidden||!!input.value;
  input.style.height='46px';input.style.height=Math.min(110,input.scrollHeight+2)+'px';
 };
 input.onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();composer.requestSubmit()}};
 composer.onsubmit=async e=>{
  e.preventDefault();const draft=input.value,body=draft.trim();
  if(!body||pending||!valid())return;
  pending=true;notice('');input.focus({preventScroll:true});
  input.value='';input.oninput();scrollToLatest();
  send.setAttribute('aria-busy','true');
  if(attempt!==body){attempt=body;nonce=crypto.randomUUID().replaceAll('-','')}
  try{
   const saved=await command({action:'send',listing,body,nonce});
   if(!valid())return;
   thread=saved.thread;attempt='';history.replaceState(null,'',urlFor(thread));
  }catch(e){
   failure(e);
   if(valid()&&attempt){
    if(!input.value)input.value=draft;
    else{
     // A second draft may already be in progress. Keep both locally.
     const recover=el('button','','chat-recover');
     recover.type='button';recover.dir='auto';
     const restore=ar?'استرجاع':'Restore';
     let unsent=draft;
     const label=()=>{recover.textContent=restore+' · '+unsent};
     label();
     recover.onclick=()=>{
      const current=input.value;input.value=unsent;
      if(current){unsent=current;label()}else recover.remove();
      input.oninput();input.focus({preventScroll:true});
     };
     list.append(recover);scrollToLatest();
    }
   }
  }finally{
   pending=false;send.removeAttribute('aria-busy');input.oninput();
   if(!attempt&&valid()){
    // Invalidate any history poll that was in flight before this send.
    ++filterVersion;void load();
   }
  }
 };
 block.onclick=async()=>{
  if(!valid()||pending)return;
  actions.open=false;pending=true;
  try{await command({action:blocked?'unblock':'block'})}catch(e){failure(e)}
  finally{pending=false;void load()}
 };
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)void load()});
 await load();
}
