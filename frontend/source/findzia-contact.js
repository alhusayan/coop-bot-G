/* Team messages are never sent to the AI assistant. No draft storage. */
(() => {
 'use strict';
 const style=document.createElement('style');
 style.textContent=`
 .fzc,.fzc-tabs{--ink:var(--a-ink,#20352c);--muted:var(--a-muted,#526259);--paper:var(--a-surface,#fff);--line:var(--a-line,#d6ddd3);--soft:var(--a-soft,#eaece5);--green:var(--a-accent,#24503c);--bg:var(--a-bg,#f5f3ed);color:var(--ink);text-align:start}
 .fzc[hidden],.fzc [hidden],.fzs[hidden],.fzc-tabs~.panel[hidden]{display:none!important}
 .fzc *,.fzc-tabs *{box-sizing:border-box}
 .fzc svg,.fzc-tabs svg{display:block;flex:none;width:20px;height:20px;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round;fill:none}
 .fzc-tabs{display:flex;padding:4px;gap:4px;background:var(--soft);border-radius:32px;margin:0 0 20px}
 .fzc-tabs button,.fzc button{display:flex;align-items:center;justify-content:center;gap:8px;border:0;color:inherit;cursor:pointer;background:none;letter-spacing:normal;font:inherit;margin:0;box-shadow:none;text-transform:none;border-radius:32px}
 .fzc-tabs button{flex:1 1 0;min-height:44px;padding:6px 4px;font-size:14px;font-weight:650;line-height:1.35}
 .fzc-tabs button[aria-pressed=true]{background:var(--paper);color:var(--green);box-shadow:0 1px 5px #18291b19}
 .fz-account[data-theme=dark] .fzc-tabs button[aria-pressed=true]{box-shadow:inset 0 0 0 1px var(--green)}
 .fzc h3{font:inherit;font-size:22px;color:var(--ink);font-weight:750;letter-spacing:normal;line-height:1.4;margin:0 0 3px}
 .fzc p{color:var(--muted);font:inherit;font-size:14px;line-height:1.5;margin:0}
 .fzc form{display:grid;gap:13px;margin:18px 0 0}
 .fzc label{display:grid;gap:5px;font-size:14px;font-weight:650;line-height:1.5;margin:0;text-align:start}
 .fzc :is(input,select,textarea){display:block;width:100%;min-width:0;max-width:100%;background:var(--paper);border:1px solid var(--line);border-radius:14px;padding:10px 13px;min-height:46px;margin:0;color:var(--ink);font:inherit;font-weight:400;font-size:16px;line-height:1.45;box-shadow:none;letter-spacing:normal}
 .fzc select{appearance:auto}.fzc textarea:placeholder-shown{direction:inherit;text-align:start}.fzc textarea{height:clamp(88px,13dvh,138px);resize:vertical}
 .fzc :is(input,textarea)::placeholder{color:var(--muted);opacity:.9}
 .fzc :is(input,select,textarea):focus{outline:2px solid var(--green);outline-offset:1px}
 .fzc p.fzc-tip{font-size:12px;margin-top:-7px}.fzc p.fzc-error{color:var(--ink);font-weight:650}
 .fzc button.fzc-send{background:var(--green);color:var(--bg);width:100%;min-height:50px;padding:10px 16px;font-weight:700;font-size:16px}
 .fzc button:disabled{cursor:wait;opacity:.7}
 .fzc .fzc-email{display:flex;align-items:center;justify-content:center;gap:7px;margin:11px 0 0;flex-wrap:wrap;font-size:13px}
 .fzc-email a{color:var(--green);font-weight:650;text-decoration:underline;text-underline-offset:3px}
 .fzc-email button{padding:0;min-width:40px;height:40px;color:var(--green)}
 .fzc-email button svg{width:17px;height:17px}
 .fzc-done{text-align:center;padding:24px 0}.fzc-done>svg{width:54px;height:54px;color:var(--green);margin:0 auto 14px}
 .fzc-done b{display:block;font-size:22px;margin:16px 0 22px;letter-spacing:.06em}.fzc-done p{overflow-wrap:anywhere}
 .fzc-done button{margin:auto;text-decoration:underline;min-height:44px;font-weight:600}
 main.fzc-page{max-width:680px;padding-top:18px}.fzc-page header{margin-bottom:26px}.fzc-page .intro{margin-bottom:20px}
 .fzc-page .fzc{margin-bottom:20px}.fzc-page .fz-account[data-theme=dark] .fzc-tabs button[aria-pressed=true]{box-shadow:inset 0 0 0 1px var(--green)}
 .fzc h3{font-size:20px}.fzc-page .fzc textarea{height:118px}
 .fzc-page[dir=rtl] h1{letter-spacing:normal}
 @media(max-width:380px){.fzc-tabs button{font-size:13px;gap:4px}.fzc-tabs svg{width:17px}.fzc-page .fzc{padding:16px}.fzc .fzc-email{gap:4px}}
 `;
 document.head.append(style);
 const icons={
  mail:'M3 5h18v14H3z M3 6l9 7 9-7',
  sparkle:'M10 4l2.4 6.6L19 13l-6.6 2.4L10 22l-2.4-6.6L1 13l6.6-2.4z M19 2v6m-3-3h6',
  copy:'M8 8h13v13H8z M15 4V3H3v12h1',
  check:'M5 12l5 5L20 7',
  sent:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0 M7 12l3.5 3.5L17 9',
  send:'M21 3L3 10l7 3 3 8z M10 13L21 3'
 };
 const icon=k=>'<svg aria-hidden="true" viewBox="0 0 24 24"><path d="'+icons[k]+'"/></svg>';
 function mount(chat,{ar,api,page=false,previous,onChat}){
  const t=(a,b)=>ar?a:b;
  const state=previous||{ai:false};
  const tabs=document.createElement('div'),panel=document.createElement('section');
  tabs.className='fzc-tabs';panel.className=page?'fzc panel':'fzc';
  tabs.setAttribute('role','group');tabs.setAttribute('aria-label',t('طريقة التواصل','Support channel'));
  tabs.innerHTML='<button type="button">'+icon('mail')+t('تواصل معنا','Contact us')+'</button><button type="button">'+icon('sparkle')+t('المساعد الذكي','AI assistant')+'</button>';
  const [team,ai]=tabs.children;
  const fields=[['','اختر الموضوع','Choose a topic'],['listings','الإعلانات والرسائل','Listings & messages'],['account','الحساب ورمز التحقق','Account & verification'],['payments','الدفع والرصيد','Payments & credits'],['search','البحث والخدمات','Search & services'],['technical','مشكلة تقنية','Technical issue'],['other','موضوع آخر','Something else']];
  panel.innerHTML=`
   <div class="fzc-write">
    <h3>${t('راسل فريق فايندزيا','Message the Findzia team')}</h3>
    <p>${t('سنردّ على بريدك الإلكتروني.','We’ll reply by email.')}</p>
    <form method="post">
     <label>${t('الموضوع','Topic')}<select required name="topic">${fields.map(([v,a,b])=>'<option value="'+v+'">'+t(a,b)+'</option>').join('')}</select></label>
     <label>${t('بريدك الإلكتروني','Your email')}<input name="email" type="email" dir="ltr" autocomplete="email" placeholder="name@example.com" required maxlength="254"></label>
     <label>${t('رسالتك','Message')}<textarea name="message" dir="auto" placeholder="${t('كيف نقدر نساعدك؟','How can we help?')}" required maxlength="1200"></textarea></label>
     <p class="fzc-tip">${t('لا ترسل كلمات المرور أو رموز التحقق أو بيانات البطاقة.','Leave out passwords, verification codes and card details.')}</p>
     <p class="fzc-error" role="alert" hidden></p>
     <button class="fzc-send" type="submit">${icon('send')}<span></span></button>
    </form>
   </div>
   <div class="fzc-done" tabindex="-1" hidden role="status">${icon('sent')}<h3>${t('وصلتنا رسالتك','Message received')}</h3><p></p><b dir="ltr"></b><button type="button">${t('إرسال طلب آخر','Send another request')}</button></div>
   <p class="fzc-email">${t('أو راسلنا على','Or email')} <a dir="ltr" href="mailto:info@findzia.com">info@findzia.com</a><button type="button" aria-label="${t('نسخ البريد','Copy email')}">${icon('copy')}</button></p>
   <p role="status" class="fzc-feedback" style="text-align:center"></p>`;
  const $=s=>panel.querySelector(s),form=$('form'),done=$('.fzc-done'),error=$('.fzc-error');
  const {message,email,topic}=form.elements;
  const copy=$('.fzc-email button');
  copy.onclick=async()=>{
   try{await navigator.clipboard.writeText('info@findzia.com');copy.innerHTML=icon('check');$('.fzc-feedback').textContent=t('تم النسخ','Copied')}
   catch{const r=document.createRange();r.selectNodeContents($('.fzc-email a'));const s=getSelection();s.removeAllRanges();s.addRange(r);$('.fzc-feedback').textContent=t('انسخ البريد المحدد','Copy the selected email address')}
  };
  chat.before(tabs,panel);
  function choose(useAI,move=true){
   state.ai=useAI;
   team.setAttribute('aria-pressed',String(!useAI));ai.setAttribute('aria-pressed',String(useAI));
   panel.hidden=useAI;chat.hidden=!useAI;
   if(move){if(page)tabs.scrollIntoView({block:'nearest'});else chat.parentElement.scrollTop=0}
   if(useAI)onChat?.();
  }
  state.team=()=>{choose(false);team.focus({preventScroll:true})};
  team.onclick=state.team;ai.onclick=()=>choose(true);
  function update(){
   done.hidden=!state.ref;$('.fzc-write').hidden=!!state.ref;
   for(const n of form.elements)n.disabled=!!state.busy;
   $('.fzc-send span').textContent=state.busy?t('جارٍ الإرسال…','Sending…'):t('إرسال الرسالة','Send message');
   error.hidden=!state.error;
   error.textContent=state.error===429?t('محاولات كثيرة. حاول لاحقًا أو راسلنا بالبريد.','Too many requests. Try later or email us.'):
    state.error===400?t('تأكد من البريد والموضوع ونص الرسالة.','Check your email, topic and message.'):
    t('تعذّر تأكيد الإرسال. حاول مجددًا أو راسلنا بالبريد.','Couldn’t confirm delivery. Try again or email us.');
   if(state.ref){
    done.querySelector('b').textContent=state.ref;
    done.querySelector('p').textContent=t('سنردّ على ','We’ll reply to ')+state.recipient+t('. احتفظ برقم طلبك.','. Keep your reference number.');
    form.reset();
   }
  }
  state.paint=update;
  if(state.draft){email.value=state.draft.email;topic.value=state.draft.topic;message.value=state.draft.message}
  form.oninput=()=>{state.draft={email:email.value,topic:topic.value,message:message.value};state.error=null;error.hidden=true};
  done.querySelector('button').onclick=()=>{state.ref=null;state.recipient='';update();topic.focus()};
  form.onsubmit=async e=>{
   e.preventDefault();if(state.busy||state.ref)return;
   const payload={email:email.value.trim(),topic:topic.value,message:message.value.trim()};
   if(!payload.message){message.value='';message.reportValidity();return}
   const key=JSON.stringify(payload);
   if(state.key!==key){
    state.nonce=Array.from(crypto.getRandomValues(new Uint8Array(16)),v=>v.toString(16).padStart(2,'0')).join('');
    state.key=key;
   }
   state.busy=true;state.error=null;state.paint();
   const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),16000);
   try{
    const r=await fetch(api+'/api/support/tickets',{method:'POST',cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',
     signal:ctrl.signal,headers:{'Content-Type':'application/json'},body:JSON.stringify({...payload,request_id:state.nonce})});
    if(!r.ok){state.error=r.status;return}
    const data=await r.json();if(!/^FZ-[A-F0-9]{10}$/.test(data.ref))throw Error();
    if(state.key!==key)return;
    state.ref=data.ref;state.recipient=payload.email;state.key=null;state.draft=null;
   }catch{state.error=503}
   finally{clearTimeout(timer);state.busy=false;state.paint();if(state.ref&&!panel.hidden&&done.isConnected)done.focus()}
  };
  state.reset=()=>{form.reset();copy.innerHTML=icon('copy');$('.fzc-feedback').textContent='';state.draft=state.ref=state.recipient=state.key=state.error=null;update()};
  update();choose(state.ai,false);
  return state;
 }
 window.FindziaContact={mount};
})();
