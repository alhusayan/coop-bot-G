/* FINDZIA_BILLING_RELEASE=156.7.89 */
/* FINDZIA_LAST_CREDIT_COMPLETION=156.7.89 */
/* FINDZIA_PACKS_DESIGN=1.1.0 */
/* Final-credit completion; existing wallet warmup and payment recovery. */
(() => {
  'use strict';
  const searches = new Set(['/api/search','/api/search/stream','/api/search/image','/api/search/image/stream',
    '/api/search/more','/api/search/more/stream','/api/search/markets/stream','/api/refine/search/stream']);
  const uid = () => crypto.randomUUID().replace(/-/g,'');
  function abortable(work, signal) {
    if (!signal) return Promise.resolve(work);
    return new Promise((resolve,reject)=>{
      const abort=()=>reject(new DOMException('Aborted','AbortError'));
      if(signal.aborted){Promise.resolve(work).catch(()=>{});abort();return;}
      signal.addEventListener('abort',abort,{once:true});
      Promise.resolve(work).then(resolve,reject).finally(()=>signal.removeEventListener('abort',abort));
    });
  }
  const el = (tag, cls, text) => {const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;};
  async function waitFor(root) {
    for(let i=0;i<80;i++){if(root.fzBilling)return root.fzBilling;await new Promise(r=>setTimeout(r,50));}
    throw Error('credits_unavailable');
  }
  window.FindziaBillingFetch = async (root, url, options) => (await abortable(waitFor(root),options?.signal)).fetch(url,options);
  window.FindziaBeforeSearch = async (root, payload) => {
    // Paint the destination independently of account/bootstrap latency. Only
    // beforeSearch authorizes retrieval; this launch ticket cannot spend credit.
    const launch=root.fzRefineBridge?.startSearchLaunch?.(payload);
    if(launch===false)return false;
    const ctl=launch?.controller||new AbortController(),timer=setTimeout(()=>ctl.abort(),20000);
    let allowed=false;
    try{
      allowed=await abortable((async()=>(await waitFor(root)).beforeSearch(payload,{signal:ctl.signal,previous:launch?.previous}))(),ctl.signal);
      return !!allowed&&!ctl.signal.aborted&&!launch?.cancelled;
    }catch(_){
      if(!launch?.cancelled)root.fzRefineBridge?.accountNotice(root.dataset.lang==='ar'?'تعذّر التحقق من الرصيد. حاول مجددًا.':'Could not check your credits. Please try again.');
      return false;
    }finally{
      clearTimeout(timer);
      if(!allowed&&!launch?.cancelled)try{root.dispatchEvent(new CustomEvent('fz:usage',{bubbles:true,detail:{type:'blocked',method:payload.kind,code:root.fzBilling?.status?.()?.remaining===0?'credits_exhausted':'credits_unavailable'}}));}catch(_){}
      if(launch)root.fzRefineBridge?.finishSearchLaunch?.(launch,!!allowed&&!ctl.signal.aborted);
    }
  };
  function pendingStore(action, value) {
    return new Promise((resolve,reject)=>{
      const req=indexedDB.open('findzia-pending-search',1);
      req.onupgradeneeded=()=>req.result.createObjectStore('pending');
      req.onerror=()=>reject(req.error);
      req.onsuccess=()=>{const db=req.result,tx=db.transaction('pending','readwrite'),store=tx.objectStore('pending');
        const op=action==='set'?store.put(value,'search'):action==='get'?store.get('search'):store.delete('search');
        let result;op.onsuccess=()=>result=op.result;tx.oncomplete=()=>{db.close();resolve(result);};tx.onerror=()=>{db.close();reject(tx.error);};};
    });
  }
  function mount(root) {
    if(root.fzBilling||!root.fzAccount||!root.fzRefineBridge)return;
    const account=root.fzAccount, bridge=root.fzRefineBridge, api=bridge.api.replace(/\/$/,''), ar=()=>root.dataset.lang==='ar';
    const tr=(en,arabic)=>window.FindziaI18n?.t(en,arabic,root)||(ar()?arabic:en);
    const tf=(en,values,arabic)=>window.FindziaI18n?.format(en,values,root,arabic)||(ar()&&arabic?arabic:en).replace(/\{(\w+)\}/g,(all,key)=>String(values[key]??all));
    const rtl=()=>['ar','ur'].includes(root.dataset.lang);
    let configReady=null;
    let status=null, config=null, error='', flight=null, stamp=0, active=0, revision=0, guestFlight=null, linkTimer=null;
    let noticeCode='', noticeKey='', allowedView=null, blockedSearch=null;
    let paddleConfig=null, paymentBusy=false, paymentMessage='', paymentState='pending', paymentTxn='', paymentRevision=0, walletDialog=null;
    let checkoutView=null, mfConfig=null, paymentConfigFlight=null, paymentConfigAt=0;
    let mfView=null, mfScriptPromise=null, paymentFlow=0;
    let feedbackEpoch=0;
    let startingPayment=false, queuedPlan='', recoveryTimer=null, recoveryDeadline=0, pendingCheckoutIntent='';
    const mfReturnKey="findzia-mf-return-v1";
    const guestKey='findzia-guest-v1:'+new URL(api).origin, planKey='findzia-plan-intent-v1';
    let guestToken='';try{guestToken=localStorage.getItem(guestKey)||'';}catch(_){}
    const credential=()=>account.session()?.access_token||guestToken;
    function selectedPlan(){try{const v=JSON.parse(sessionStorage.getItem(planKey))||memoryPlan;return v&&Date.now()-v.at<1800000?v.plan:'';}catch(_){return memoryPlan&&Date.now()-memoryPlan.at<1800000?memoryPlan.plan:'';}}
    const operations=new Map();
    let device;
    try{device=localStorage.getItem('findzia-device-v1');if(!/^[a-zA-Z0-9_-]{20,100}$/.test(device||'')){device=uid();localStorage.setItem('findzia-device-v1',device);}}
    catch(_){device=uid();}
    const notice=code=>{noticeCode=code;paint();
      // Spaces has a photo stage instead of the original search composer.
      if(!hint.isConnected){bridge.accountNotice?.(message(code));if(code==='credits_exhausted')account.open('plans');}
      if(code==='credits_exhausted')requestAnimationFrame(()=>{
        if(hint.hidden||!hint.isConnected)return;
        const header=root.dataset.homeState==='empty'?null:root.querySelector('[data-fixed-header]');
        const inset=header?Math.max(0,header.getBoundingClientRect().bottom):0;
        hint.style.scrollMarginTop=(inset+12)+'px';
        const rect=hint.getBoundingClientRect();
        if(rect.top<inset||rect.bottom>(window.visualViewport?.height||window.innerHeight||800))hint.scrollIntoView?.({block:'start',behavior:'auto'});
      });
    };
    function reportSearchBlock(code){root.dispatchEvent(new CustomEvent('fz:search-blocked',{bubbles:true,detail:{code,message:message(code)}}));}
    function blockSearch(code){
      root.querySelectorAll('dialog[data-refine-dialog][open],dialog.fz-guide[open]').forEach(dialog=>dialog.close());
      notice(code);reportSearchBlock(code);return false;
    }
    function button(text, fn, cls='fza-primary'){const b=el('button',cls,text);b.type='button';b.addEventListener('click',fn);return b;}
    function message(code){return ({
      credits_exhausted:tr('Your searches are used. Choose a plan to keep discovering.','استهلكت رصيدك. اختر باقة لتكمل البحث.'),
      trial_budget_reached:tr('New free trials are paused for now. Please try later.','التجارب المجانية الجديدة متوقفة مؤقتًا. حاول لاحقًا.'),
      trial_daily_limit:tr('Free searches have reached today’s limit. Please try tomorrow.','وصلت التجارب المجانية لحد اليوم. جرّب باچر.'),
      retry_limit:tr('Several searches could not finish today. Please try again tomorrow. Your refunded credits are safe.','تعذّر إكمال عدة بحوث اليوم. حاول باچر؛ رصيدك المسترجع محفوظ.'),
      search_in_progress:tr('A search is already running. Wait for it to finish.','في بحث شغال. انتظر لين يخلص.'),
      search_already_processed:tr('This search was already processed. You were not charged again.','سبق معالجة هذا البحث، ما خصمنا منك مرة ثانية.'),
      helper_limit:tr('You’ve reached the assistance limit for this search. Your search credits are unchanged.','وصلت لحد المساعدة لهذا البحث. ما خصمنا رصيد بحث.'),
      sign_in_required:tr('Could not start your free trial. Please try again.','تعذّر بدء تجربتك المجانية. حاول مجددًا.'),
      trial_transfer_pending:tr('Your previous search is finishing. Please try again shortly.','بحثك السابق قاعد يخلص. جرّب بعد شوي.'),
      guest_session_expired:tr('Could not restore this browser’s trial. Please try again.','تعذّر استعادة تجربة هذا المتصفح. حاول مجددًا.'),
      session_expired:tr('Please sign in again. Your credits are saved.','سجّل الدخول مجددًا؛ رصيدك محفوظ.'),
      payments_not_connected:tr('Purchases are not available yet. No payment was taken.','الشراء مو متاح حاليًا، وما تم خصم أي مبلغ.')
    })[code]||tr('Could not check your credits. Please try again.','تعذّر التحقق من الرصيد. حاول مجددًا.');}
    async function json(path, body, authenticated=true, timeout=8000){
      const headers={'Accept':'application/json','Content-Type':'application/json'};
      if(authenticated&&credential())headers.Authorization='Bearer '+credential();
      const ctl=new AbortController(),timer=setTimeout(()=>ctl.abort(),timeout);
      try{const response=await fetch(api+'/api/billing'+path,{method:body===undefined?'GET':'POST',headers,body:body===undefined?undefined:JSON.stringify(body),signal:ctl.signal,credentials:'omit'});
        const data=await response.json();if(!response.ok||!data.ok)throw Object.assign(Error(data.error||data.detail||'credits_unavailable'),{code:response.status});return data;
      }finally{clearTimeout(timer);}
    }
    // A limit card sits above the home composer or above the results in normal flow.
    // Existing results stay in place; only a confirmed zero balance shows the purchase card.
    const hint=el('div','fzb-search-notice');hint.id=root.id+'-credit-notice';hint.hidden=true;
    hint.dataset.billingNotice='';hint.setAttribute('role','status');hint.setAttribute('aria-live','polite');hint.setAttribute('aria-atomic','true');
    const inputs=[root.querySelector('[id^="fz-query-"]'),root.querySelector('[data-dark-input]')].filter(Boolean);
    function paintNotice(){
      const context=bridge.context();
      // The final credit authorizes the entire search. A zero balance is only
      // a limit on the NEXT search; wait for this stream and its photos/cards.
      const busy=active>0||context.busy||context.media_pending||status?.reserved>0;
      const requested=noticeCode||(status?.remaining===0?'credits_exhausted':'');
      const code=busy&&requested==='credits_exhausted'?'':requested;
      const home=root.dataset.homeState==='empty',limited=code==='credits_exhausted';
      const anchor=home?root.querySelector('[data-dark-form]'):limited?root.querySelector('[data-results-body]'):root.querySelector('[data-search-card]');
      const before=home||limited;
      if(anchor&&(before?anchor.previousElementSibling:anchor.nextElementSibling)!==hint){if(before)anchor.before(hint);else anchor.after(hint);}
      const key=JSON.stringify([code,root.dataset.lang,config?.plans||status?.plans||[]]);hint.dir=rtl()?'rtl':'ltr';
      hint.className='fzb-search-notice'+(limited?' fzb-credit-card':'');
      hint.hidden=!code;
      if(key!==noticeKey){noticeKey=key;hint.replaceChildren();
        if(code==='credits_exhausted'){
          const title=el('h2','fzb-credit-title',tr('You’re out of search credits','انتهى الرصيد'));
          title.id=hint.id+'-title';
          const packs=el('div','fzb-credit-pack-list');
          hint.append(title,packs);
          if(!renderCreditPacks(packs))packs.append(button(tr('Add credits','إضافة رصيد'),()=>account.open('plans'),'fzb-credit-action'));
        }else if(code){hint.append(document.createTextNode(message(code)));}
      }
      for(const input of inputs){const ids=new Set((input.getAttribute('aria-describedby')||'').split(/\s+/).filter(Boolean));
        ids.delete(hint.id);if(code)ids.add(hint.id);if(ids.size)input.setAttribute('aria-describedby',[...ids].join(' '));else input.removeAttribute('aria-describedby');}
    }
    function paint(){
      paintNotice();
      if(account.refreshBilling)account.refreshBilling();else account.render();
    }
    const limitCodes=new Set(['credits_exhausted','trial_budget_reached','trial_daily_limit','retry_limit','search_in_progress','search_already_processed','sign_in_required','trial_transfer_pending','guest_session_expired','session_expired','credits_unavailable']);
    function errorCode(value){let code=value?.message||value?.error||String(value||'');try{const data=JSON.parse(code);code=data.error||data.detail||code;}catch(_){}return typeof code==='string'?code:'';}
    function handleSearchError(value){
      const code=errorCode(value);if(!limitCodes.has(code))return false;
      // A cross-tab debit can reach the API after the preflight succeeded.
      // Restore the previous cards once; callers skip generic errors and retries.
      if(blockedSearch?.generation===bridge.context().generation){
        const previous=blockedSearch.previous;blockedSearch=null;
        if(previous?.snapshot.view?.items?.length)bridge.restore(previous.snapshot);
        else if(previous?.homeState==='empty')bridge.restoreHomeView();
      }
      notice(code);reportSearchBlock(code);return true;
    }
    async function ensureGuest(){
      if(guestToken)return;
      if(guestFlight)return guestFlight;
      guestFlight=(async()=>{const data=await json('/guest',{device_id:device},false);
        guestToken=data.guest_token;try{localStorage.setItem(guestKey,guestToken);}catch(_){}
        if(!account.member()){status=data;stamp=Date.now();error='';}
      })();try{await guestFlight;}finally{guestFlight=null;}
    }
    async function refresh(force=false,activate=false){
      await account.ready;
      if(flight){await flight;if(!force)return status;}
      // Merely opening Findzia does not allocate a trial or run a paid provider.
      if(!account.session()?.access_token&&!guestToken&&!activate){paint();return null;}
      if(!force&&status&&Date.now()-stamp<4000)return status;
      let generation=revision;
      flight=(async()=>{try{
        let data;
        if(!account.session()?.access_token){
          await ensureGuest();
          try{data=await json('/status',{});}catch(e){
            if(e.code!==401)throw e;
            guestToken='';try{localStorage.removeItem(guestKey);}catch(_){}
            await ensureGuest();data=await json('/status',{});
          }
        }else{
          try{data=await json('/status',{device_id:device,guest_token:guestToken||undefined});}
          catch(e){
            if(e.message==='guest_session_expired'&&guestToken){guestToken='';try{localStorage.removeItem(guestKey);}catch(_){}
              data=await json('/status',{device_id:device});
            }else if(e.code===401){account.expire();revision++;generation=revision;await ensureGuest();data=await json('/status',{});}
            else throw e;
          }
        }
        if(generation===revision){status=data;stamp=Date.now();error='';if(noticeCode==='credits_exhausted'&&data.remaining>0)noticeCode='';}
        clearTimeout(linkTimer);if(data.trial_link_pending)linkTimer=setTimeout(()=>refresh(true),3000);
        return data;
      }catch(e){if(generation===revision)error=e.message;return null;}
      finally{flight=null;paint();}})();return flight;
    }
    async function beforeSearch(payload,launch={}){
      // The search endpoint atomically checks/reserves credit. A failed
      // informational status call must not block a valid authenticated search.
      // No client-side balance is invented, and 401/402 responses still block.
      const data=await refresh(false,true);
      if(launch.signal?.aborted)return false;
      if(!data){
        const transient=!['session_expired','guest_session_expired','sign_in_required','trial_transfer_pending',
          'credits_exhausted','trial_daily_limit','trial_budget_reached','retry_limit'].includes(error);
        if(!transient||!credential())return blockSearch(error||'credits_unavailable');
      }
      if(data?.trial_link_pending)return blockSearch('trial_transfer_pending');
      if(data){const design=payload?.kind==='design',needed=design?(payload.units||1):(data.search_cost||1),available=data.credit_unit==='flexible'?(data.flexible_remaining||0)+(design?(data.free_designs||0):(data.free_searches||0)*2):data.remaining;if(available<needed)return blockSearch('credits_exhausted');}
      noticeCode='';blockedSearch=null;paintNotice();
      allowedView=launch.previous||{snapshot:bridge.snapshot(),homeState:root.dataset.homeState};
      return true;
    }
    async function beforeSignIn(){
      // Restore already-received cards after OAuth without rerunning/charging search.
      try{const saved=bridge.snapshot();await pendingStore('set',{at:Date.now(),api,view:saved.view,recommendation:saved.recommendation,country:bridge.context().country});}catch(_){}
    }
    let memoryPlan=null;
    function storePlan(value){memoryPlan=value;try{if(value)sessionStorage.setItem(planKey,JSON.stringify(value));else sessionStorage.removeItem(planKey);}catch(_){}}
    function resumePlan(){try{return JSON.parse(sessionStorage.getItem(planKey)||'null')?.resume===true;}catch(_){return memoryPlan?.resume===true;}}
    function markStartingPayment(id){
      const buy=[...document.querySelectorAll('.fz-account[open] [data-plan-buy]')].find(b=>b.dataset.planBuy===id);
      if(!buy)return;
      const card=buy.closest('.fzb-plan');
      if(card){
        card.dataset.checkoutSelected='true';
        if(!window.matchMedia('(prefers-reduced-motion: reduce)').matches){
          card.animate([{scale:'1'},{scale:'.985',offset:.3},{scale:'1'}],{duration:220,easing:'cubic-bezier(.2,.75,.3,1)'});
        }
      }
      buy.disabled=true;buy.setAttribute('aria-busy','true');
      buy.textContent=tr('Preparing payment…','نجهّز الدفع…');buy.setAttribute('aria-label',buy.textContent);
    }
    function choosePlan(id){
      if(paymentBusy||startingPayment||mfView||checkoutView)return;
      if(!(config?.plans||status?.plans||[]).some(p=>p.id===id&&p.interval==='once'))return;
      clearTimeout(recoveryTimer);recoveryTimer=null;recoveryDeadline=0;
      pendingCheckoutIntent='';
      storePlan({plan:id,at:Date.now(),resume:!account.member()});paymentMessage='';paymentState='pending';
      if(!account.member()){account.open('signin');return;}
      startPayment();
    }
    function paymentCopy(state,text){paymentState=state;return text;}
    function paymentFailure(error){
      const code=errorCode(error);
      const uncertain=['checkout_pending','payment_creation_pending','paddle_recovery_unavailable','other_payment_pending'].includes(code);
      return paymentCopy(uncertain?'pending':'error',paymentError(error));
    }
    function resumePendingPayment(data,flow,id){
      if(data.checkout_intent)pendingCheckoutIntent=data.checkout_intent;
      if(data.transaction_id){paymentTxn=data.transaction_id;paymentRevision=revision;}
      paymentMessage=paymentCopy('pending',tr('Checking your payment… This updates automatically.','نتحقق من حالة الدفع… تتحدث تلقائيًا.'));
      if(Date.now()>=recoveryDeadline){
        paymentMessage=paymentCopy('pending',tr('Payment status is taking longer to confirm. You can keep browsing and check your payment here.','تأكيد حالة الدفع تأخر. تقدر تكمل التصفح وتتحقق من دفعتك هنا.'));
        return;
      }
      recoveryTimer=setTimeout(()=>{
        recoveryTimer=null;
        if(flow===paymentFlow&&id===selectedPlan()&&account.member())startPayment(true);
      },Math.max(2,Math.min(8,Number(data.retry_after)||3))*1000);
    }
    function clearCompletedFeedback(){
      feedbackEpoch++;
      if(paymentState==='success'||paymentState==='restored'){paymentMessage='';paymentState='pending';}
    }
    async function startPayment(automatic=false){
      if(window.FindziaNative?.openStore){window.FindziaNative.openStore();return;}
      if(paymentBusy||mfView||checkoutView||!selectedPlan())return;
      if(!account.member()){account.open('signin');return;}
      clearTimeout(recoveryTimer);recoveryTimer=null;
      if(automatic!==true)recoveryDeadline=Date.now()+150000;
      const rev=revision,flow=++paymentFlow,id=selectedPlan();paymentBusy=true;startingPayment=true;paymentMessage='';paymentState='pending';
      storePlan({plan:id,at:Date.now(),resume:false});markStartingPayment(id);
      try{
        await paymentConfig(); // Domain registration may finish after page load.
        if(flow!==paymentFlow||rev!==revision||!account.member()||id!==selectedPlan())return;
        if(plan()?.interval!=='once')throw Error('invalid_plan');
        const useMF=paymentProvider()==='myfatoorah';
        if(useMF){
          if(!mfConfig.checkout_available)throw Error('live_checkout_not_available');
          if(!mfConfig.embedded_available)throw Error('embedded_not_available');
          await openMF();return;
        }
        if(!paddleConfig?.checkout_available)throw Error('live_checkout_not_available');
        if(Array.isArray(paddleConfig.checkout_plan_ids)&&!paddleConfig.checkout_plan_ids.includes(id))throw Error('paddle_configuration_invalid');
        // SDK loading and transaction preparation are independent after config validation.
        // The transaction is created only after an explicit purchase click.
        const [paddle,data]=await Promise.all([loadPaddle(),json('/paddle/checkout',{plan_id:id,...(pendingCheckoutIntent?{resume_intent:pendingCheckoutIntent}:{})},true,45000)]);
        if(flow!==paymentFlow||rev!==revision||id!==selectedPlan())return;
        if(data.confirmed){
          await refresh(true);if(flow!==paymentFlow||rev!==revision)return;
          storePlan(null);paymentTxn='';pendingCheckoutIntent='';
          paymentMessage=paymentCopy('success',tr('Payment confirmed. Your search credits are ready.','تأكد الدفع. الرصيد جاهز.'));account.open('checkout');return;
        }
        if(data.payment_pending){resumePendingPayment(data,flow,id);return;}
        pendingCheckoutIntent='';paymentTxn=data.transaction_id;paymentRevision=revision;
        // Keep the account surface until the next surface exists. Closing it
        // first canceled our own flow and swallowed immediate provider errors.
        
        openWallet(paddle,paymentTxn);
      }catch(e){if(flow===paymentFlow&&rev===revision&&id===selectedPlan()){
        if(errorCode(e)==='checkout_pending')resumePendingPayment({},flow,id);
        else paymentMessage=paymentFailure(e);
        account.render();
      }}
      finally{if(rev===revision&&flow===paymentFlow){
        paymentBusy=false;startingPayment=!!(checkoutView?.mode==='inline'&&!checkoutView.revealed);account.render();
        const next=queuedPlan;queuedPlan='';
        if(next&&next===selectedPlan()&&flow===paymentFlow&&!checkoutView&&!mfView)startPayment();
      }}
    }
    function paymentProvider(){
      return config?.prepaid_enabled?config.payment_provider:(mfConfig?.enabled?'myfatoorah':'paddle');
    }
    function plan(){return (config?.plans||status?.plans||[]).find(p=>p.id===selectedPlan()&&p.interval==='once');}
    function planSummary(body){
      const p=plan();if(!p)return;
      const summary=el('div','fzb-selected-plan');summary.dataset.selectedPlan=p.id;
      const amount=el('span','',`$${(p.amount_cents/100).toFixed(2)} USD`+tr(' once',' دفعة واحدة'));amount.dir='ltr';amount.style.display='inline-block';
      summary.append(el('strong','',tf('{count} credits',{count:p.credits},'{count} عملية بحث')),amount,el('p','',tf('Searches: {count}',{count:p.credits},'الرصيد: {count}')));body.append(summary);
    }
    async function paymentConfig(){
      if(window.FindziaNative?.openStore)return;
      if(paymentConfigFlight)return paymentConfigFlight;
      if(paymentConfigAt&&Date.now()-paymentConfigAt<30000)return;
      const rev=revision;
      const pending=(async()=>{
        if(configReady)await configReady;
        const paddleOnly=config?.prepaid_enabled&&config.payment_provider==='paddle';
        const results=await Promise.allSettled([
          paddleOnly?Promise.resolve(null):json('/myfatoorah/config',account.member()?{}:undefined,!!account.member()),
          account.member()?json('/paddle/config',{}):Promise.resolve(null)
        ]);
        if(rev!==revision)return;
        mfConfig=results[0].status==='fulfilled'?results[0].value:null;
        paddleConfig=results[1].status==='fulfilled'?results[1].value:null;
        paymentConfigAt=results.every(r=>r.status==='fulfilled')?Date.now():0;
      })();paymentConfigFlight=pending;
      try{await pending;}finally{if(paymentConfigFlight===pending)paymentConfigFlight=null;}
    }
    async function confirmMyFatoorah(){
      // A stored return from the former provider must not interrupt Paddle.
      if(!mfConfig?.enabled)return false;
      let record;try{record=JSON.parse(sessionStorage.getItem(mfReturnKey));}catch(_){}
      if(!record||Date.now()-record.at>86400000)return false;
      if(!account.member()){account.open('signin');return true;}
      if(record.owner&&account.member()?.id&&record.owner!==account.member().id)return false;
      const rev=revision;paymentBusy=true;
      paymentMessage=paymentCopy('pending',tr('Confirming your payment…','نتحقق من دفعتك…'));account.open('usage');
      try{
        const hasPayment=typeof record.payment==='string'&&/^[A-Za-z0-9_-]{1,100}$/.test(record.payment);
        const data=hasPayment
          ?await json('/myfatoorah/confirm',{intent:record.intent,payment_id:record.payment})
          :await json('/myfatoorah/resume',{intent:record.intent});
        if(rev!==revision)return true;
        if(data.confirmed){
          sessionStorage.removeItem(mfReturnKey);sessionStorage.removeItem(planKey);memoryPlan=null;
          await refresh(true);if(rev!==revision)return true;
          paymentMessage=paymentCopy('success',tr('Payment confirmed. Your search credits are ready.','تم تأكيد الدفع. الرصيد جاهز للاستخدام.'));
        }else paymentMessage=paymentCopy('pending',tr('Payment is not confirmed yet. You can check again shortly.','لم يتأكد الدفع بعد. تقدر تتحقق مرة ثانية بعد شوي.'));
      }catch(e){if(rev===revision)paymentMessage=paymentCopy('pending',tr('We could not confirm this payment yet. Your receipt will be checked securely; please try again.','ما قدرنا نؤكد الدفعة حاليًا. جرّب التحقق مرة ثانية.'));}
      finally{if(rev===revision){paymentBusy=false;account.render();}}
      return true;
    }
    function captureMyFatoorahReturn(){
      const u=new URL(location.href),intent=u.searchParams.get('fz_mf_intent'),payment=u.searchParams.get('paymentId');
      if(!intent)return;
      if(/^[A-Za-z0-9_-]{1,100}$/.test(intent)){
        const validPayment=typeof payment==='string'&&/^[A-Za-z0-9_-]{1,100}$/.test(payment);
        try{sessionStorage.setItem(mfReturnKey,JSON.stringify({intent,payment:validPayment?payment:null,at:Date.now()}));}catch(_){}
      }
      u.searchParams.delete('fz_mf_intent');u.searchParams.delete('paymentId');
      history.replaceState(history.state,'',u.pathname+u.search+u.hash);
    }
    function mfNavigate(url){
      const u=new URL(url),hosts=mfConfig?.environment==='sandbox'?['demo.myfatoorah.com']:['portal.myfatoorah.com','pay.myfatoorah.com','www.myfatoorah.com','myfatoorah.com'];
      if(u.protocol!=='https:'||!hosts.includes(u.hostname)||u.username||u.password||u.port)throw Error('invalid_checkout_url');
      location.assign(u.href);
    }
    function closeMF(){
      const view=mfView;mfView=null;
      if(view){clearTimeout(view.timer);clearTimeout(view.checkTimer);if(view.onMessage)window.removeEventListener('message',view.onMessage);window.FindziaModalScroll?.unlock(view.dialog);view.dialog.close();view.dialog.remove();}
    }
    function mfInlineApplePay(){
      // The API subdomain and legacy boolean are not proof for this page.
      // Let the provider render its native wallet button in this same form.
      const config=mfConfig?.apple_pay_inline;
      if(config?.available!==true||!Array.isArray(config.origins))return false;
      try{
        const page=new URL(location.href);
        return ['https://findzia.com','https://www.findzia.com'].includes(page.origin)
          &&config.origins.includes(page.origin);
      }catch(_){return false;}
    }
    function loadMF(){
      if(mfScriptPromise)return mfScriptPromise;
      mfScriptPromise=new Promise((resolve,reject)=>{
        const script=document.createElement('script');
        script.src=(mfConfig?.environment==='sandbox'?'https://demo.myfatoorah.com':'https://portal.myfatoorah.com')+'/sessions/v1/session.js';
        let settled=false;
        const finish=ok=>{if(settled)return;settled=true;clearTimeout(timer);script.onload=null;script.onerror=null;
          if(ok&&window.myfatoorah?.init)resolve(window.myfatoorah);
          else{script.remove();reject(Error('embedded_unavailable'));}};
        const timer=setTimeout(()=>finish(false),12000);
        script.onload=()=>finish(true);script.onerror=()=>finish(false);document.head.append(script);
      }).catch(e=>{mfScriptPromise=null;throw e;});
      return mfScriptPromise;
    }
    async function openMF(restart={}){
      const selected=plan();if(!selected||selected.interval!=='once')throw Error('invalid_plan');
      closeMF();const rev=revision;
      const dialog=el('dialog','fzb-wallet-dialog fzb-mf-dialog');
      dialog.dir=rtl()?'rtl':'ltr';dialog.dataset.theme=root.dataset.theme;
      const view={dialog,rev,submitted:false,leaving:false,checking:false,polls:0};mfView=view;
      const current=()=>mfView===view&&rev===revision&&!!account.member();
      const title=el('h2','',tr('Payment','الدفع'));title.id='fz-mf-title';dialog.setAttribute('aria-labelledby',title.id);
      const header=el('div','fzb-wallet-header');
      const leave=()=>{closeMF();paymentMessage='';paymentState='pending';account.open('plans');};
      const close=button('×',leave,'fzb-wallet-close');close.setAttribute('aria-label',tr('Close','إغلاق'));
      header.append(title,close);
      const summary=el('p','fzb-wallet-status',tf('{count} searches · {price}',{count:selected.credits,price:'$'+(selected.amount_cents/100).toFixed(2)+' USD'},'{count} عملية بحث · {price}'));
      const message=el('p','fzb-wallet-status',tr('Loading secure payment…','جارٍ تحميل الدفع الآمن…'));message.setAttribute('role','status');
      const surface=el('div','fzb-mf-surface');surface.id='fz-mf-'+uid();
      // The hosted iframe owns its document background. Give it an intentional
      // light card in either theme rather than unreadable dark text overrides.
      // Freeze this payment view's appearance; never re-init an active wallet
      // when the site's automatic day/night theme changes.
      surface.setAttribute('data-no-i18n','');
      const retry=button(tr('Try again','إعادة المحاولة'),()=>{if(current()&&!view.submitted&&!view.paying)openMF(restart);},'fza-text');retry.hidden=true;
      const check=button(tr('Check payment','تحقق من الدفع'),()=>checkPayment(),'fza-text');check.hidden=true;
      const separate=button(tr('Start a new purchase','ابدأ شراءً جديدًا'),()=>{
        if(!current()||view.checking||!view.canStartNew||!view.intent)return;
        view.reviewing=true;clearTimeout(view.checkTimer);surface.hidden=true;
        separate.hidden=true;check.hidden=true;approve.hidden=false;back.hidden=false;
        message.textContent=tr('The earlier payment is unconfirmed. A separate purchase could result in two charges if both payments succeed.','الدفعة السابقة غير مؤكدة. بدء شراء منفصل قد يؤدي إلى خصم المبلغ مرتين إذا نجحت الدفعتان.');
        back.focus();
      },'fza-text');separate.hidden=true;
      const approve=button(tr('Continue with a new purchase','متابعة شراء جديد'),()=>{
        if(!current()||!view.reviewing||!view.intent||view.restarting)return;
        view.restarting=true;approve.disabled=true;back.disabled=true;
        openMF({previous_intent:view.intent,acknowledge_unconfirmed:true});
      });approve.hidden=true;
      const back=button(tr('Back','رجوع'),()=>{
        if(!current()||view.restarting)return;
        view.reviewing=false;approve.hidden=true;back.hidden=true;
        pending({intent:view.intent,payment_id:view.payment,can_start_new_purchase:view.canStartNew,
          authentication_url:view.authenticationUrl});
      },'fza-text');back.hidden=true;
      const actions=el('div','fzb-mf-actions');actions.append(retry,check,separate,approve,back);
      async function success(){
        if(!current())return;
        try{sessionStorage.removeItem(mfReturnKey);sessionStorage.removeItem(planKey);memoryPlan=null;}catch(_){}
        await refresh(true);if(!current())return;
        closeMF();paymentMessage=paymentCopy('success',tr('Payment confirmed. Your search credits are ready.','تم تأكيد الدفع. الرصيد جاهز للاستخدام.'));account.open('checkout');
      }
      async function checkPayment(){
        if(!current()||view.checking||view.reviewing)return;
        view.checking=true;check.disabled=true;separate.disabled=true;
        try{
          const result=await json('/myfatoorah/resume',{intent:view.intent||undefined},true,35000);
          if(!current())return;
          if(result.confirmed){await success();return;}
          if(result.ready_for_payment){
            await openMF();return;
          }
          pending(result);
        }catch(_){if(current())message.textContent=tr('The earlier payment could not be verified yet.','لم نتمكن من تأكيد الدفعة السابقة بعد.');}
        finally{view.checking=false;if(current()){check.disabled=false;separate.disabled=false;}}
      }
      function scheduleCheck(){
        clearTimeout(view.checkTimer);
        if(!current()||view.reviewing)return;
        if(view.polls>=12){
          if(!view.authenticationUrl)message.textContent=tr('Your previous payment is still unconfirmed.','الدفعة السابقة ما زالت غير مؤكدة.');
          return;
        }
        view.checkTimer=setTimeout(async()=>{if(!current())return;view.polls++;await checkPayment();if(current())scheduleCheck();},5000);
      }
      function pending(data){
        if(!current())return;
        // A resumed bank check may belong to an earlier, different pack.
        summary.hidden=!(Number.isInteger(data.credits)&&Number.isInteger(data.amount_cents));
        if(!summary.hidden)summary.textContent=tf('{count} searches · {price}',{count:data.credits,price:'$'+(data.amount_cents/100).toFixed(2)+' USD'},'{count} عملية بحث · {price}');
        clearTimeout(view.timer);view.submitted=true;retry.hidden=true;check.hidden=false;
        view.canStartNew=data.can_start_new_purchase===true;separate.hidden=!view.canStartNew;
        rememberPayment(data.intent||view.intent,data.payment_id||view.payment);
        if(data.authentication_url){
          if(view.authenticationUrl!==data.authentication_url)authentication(data.authentication_url);
          else{surface.hidden=false;message.textContent=tr('Complete your bank’s verification below.','أكمل تحقق البنك بالأسفل.');}
        }
        else if(!view.authenticationUrl){surface.hidden=true;message.textContent=tr('Your previous payment is still unconfirmed.','الدفعة السابقة ما زالت غير مؤكدة.');}
        scheduleCheck();
      }
      function rememberPayment(intent,payment){
        view.intent=intent;view.payment=payment;
        if(payment)try{sessionStorage.setItem(mfReturnKey,JSON.stringify({intent,payment,at:Date.now()}));}catch(_){}
      }
      function authentication(url){
        if(!current())return;
        const u=new URL(url),hosts=mfConfig?.environment==='sandbox'?['demo.myfatoorah.com']:['portal.myfatoorah.com','pay.myfatoorah.com','www.myfatoorah.com','myfatoorah.com'];
        if(u.protocol!=='https:'||!hosts.includes(u.hostname)||u.username||u.password||u.port)throw Error('invalid_checkout_url');
        view.submitted=true;view.authenticationUrl=u.href;clearTimeout(view.timer);surface.replaceChildren();surface.hidden=false;retry.hidden=true;check.hidden=false;
        if(view.onMessage)window.removeEventListener('message',view.onMessage);
        message.textContent=tr('Complete your bank’s verification below.','أكمل تحقق البنك بالأسفل.');
        const frame=el('iframe','fzb-mf-auth');frame.title=tr('Secure bank verification','التحقق الآمن من البنك');
        frame.setAttribute('sandbox','allow-forms allow-scripts allow-same-origin');
        frame.style.cssText='display:block;width:100%;height:min(58dvh,560px);min-height:280px;border:0;background:#fff;border-radius:16px';
        // Only the provider's authenticated URL is framed. Never navigate using a posted URL.
        view.onMessage=event=>{
          if(!current()||event.source!==frame.contentWindow||event.origin!==u.origin)return;
          try{
            const data=typeof event.data==='string'?JSON.parse(event.data):event.data;
            if(data?.sender!=='MF-3DSecure')return;
            checkPayment();
          }catch(_){}
        };
        window.addEventListener('message',view.onMessage);frame.src=u.href;surface.append(frame);
        // A bank may not post a message. Verify the SAME payment, never submit it again.
        scheduleCheck();
      }
      const failed=(error)=>{
        if(!current()||view.submitted||view.paying)return;
        view.unavailable=true;clearTimeout(view.timer);surface.hidden=true;
        message.textContent=['payment_creation_pending','payment_verification_unavailable'].includes(errorCode(error))?paymentError(error):tr('Payment could not load. Try again here.','تعذّر تحميل الدفع. جرّب مرة ثانية هنا.');
        retry.hidden=false;
      };
      dialog.append(header,summary,message,surface,actions);document.body.append(dialog);account.close();dialog.showModal();window.FindziaModalScroll?.lock(dialog);dialog.addEventListener('close',()=>window.FindziaModalScroll?.unlock(dialog),{once:true});close.focus();
      dialog.addEventListener('cancel',e=>{e.preventDefault();leave();});
      view.timer=setTimeout(()=>failed(Error('embedded_unavailable')),45000);
      try{
        const data=await json('/myfatoorah/session',{plan_id:selected.id,...restart},true,35000);if(!current()||view.unavailable)return;
        if(data.confirmed){await success();return;}
        if(data.payment_pending||data.pending_checkout||data.url){pending(data);return;}
        if(data.authentication_url&&data.intent&&data.payment_id){rememberPayment(data.intent,data.payment_id);authentication(data.authentication_url);return;}
        if(!data.session_id||!data.intent)throw Error('embedded_unavailable');
        rememberPayment(data.intent,null);
        const sdk=await loadMF();if(!current()||view.unavailable)return;
        // Only a server-owned intent is sent back. Card details stay with MyFatoorah.
        sdk.init({sessionId:data.session_id,containerId:surface.id,shouldHandlePaymentUrl:false,
          subscribedEvents:['VIEW_READY','PAYMENT_STARTED','SESSION_STARTED','SESSION_CANCELED'],
          eventListener:event=>{
            if(!current()||view.submitted||view.unavailable)return;
            if(event?.name==='VIEW_READY'){clearTimeout(view.timer);message.textContent='';retry.hidden=true;}
            if(event?.name==='PAYMENT_STARTED'||event?.name==='SESSION_STARTED'){clearTimeout(view.timer);view.paying=true;retry.hidden=true;}
            if(event?.name==='SESSION_CANCELED'){view.paying=false;message.textContent=tr('Choose a payment method to continue.','اختر طريقة دفع للمتابعة.');}
          },
          settings:{applePay:{isEnabled:mfInlineApplePay(),language:ar()?'ar':'en',
            style:{frameWidth:'100%',frameHeight:'48px',button:{height:'48px',type:'pay',borderRadius:'10px'}}},
            googlePay:{isEnabled:true,language:ar()?'ar':'en',
              style:{frameWidth:'100%',frameHeight:'48px',button:{height:'48px',type:'pay',borderRadius:'10px',color:'black'}}},
            card:{isEnabled:true,language:ar()?'ar':'en',
            style:{input:{fontSize:'16px',fontFamily:'Arial, sans-serif',color:'#24332d',backgroundColor:'#ffffff',
                borderColor:'#ccd3cd',borderWidth:'1px',outerRadius:'10px',placeHolder:{color:'#606d64'}},
              button:{textContent:tf('Pay {price}',{price:'$'+(selected.amount_cents/100).toFixed(2)},'ادفع {price}'),fontFamily:'Arial, sans-serif',fontSize:'16px',
                backgroundColor:'#394e40',color:'#ffffff',borderRadius:'10px',height:'48px',width:'100%'},
              separator:{textContent:tr('Or pay by card','أو ادفع بالبطاقة'),fontFamily:'Arial, sans-serif',
                fontSize:'14px',color:'#606d64',lineStyle:'solid',lineColor:'#dfe4df',lineThickness:'1px'}}}},
          callback:async response=>{
            if(!current()||view.submitted||view.unavailable)return;
            if(response?.isSuccess!==true){view.paying=false;message.textContent=tr('Payment was not completed. Please try again.','لم تكتمل العملية. حاول مرة ثانية.');return;}
            view.submitted=true;clearTimeout(view.timer);retry.hidden=true;surface.hidden=true;
            message.textContent=tr('Confirming your payment…','نتحقق من دفعتك…');
            try{
              const result=await json('/myfatoorah/session/complete',{intent:data.intent},true,35000);
              if(!current())return;
              rememberPayment(result.intent||data.intent,result.payment_id);
              if(result.confirmed){await success();}
              else if(result.payment_pending){pending(result);}
              else if(result.url){authentication(result.url);}
              else{pending(result);}
            }catch(e){if(current()){check.hidden=false;message.textContent=tr('Checking your payment. This window will update automatically.','نتحقق من دفعتك. تتحدث النافذة تلقائيًا.');scheduleCheck();}}
          }});
      }catch(e){failed(e);}
    }
    async function loadPaddle(){
      const environment=paddleConfig?.paddle_environment;
      const token=paddleConfig?.paddle_client_token;
      if(!['sandbox','live'].includes(environment)||typeof token!=='string'||!token.startsWith(environment==='live'?'live_':'test_'))throw Error('paddle_configuration_invalid');
      const identity=environment+':'+token;
      if(window.FindziaPaddleInitialized&&window.FindziaPaddleIdentity!==identity)throw Error('paddle_reload_required');
      if(!window.FindziaPaddleLoading){
        window.FindziaPaddleLoading=new Promise((resolve,reject)=>{
          if(window.Paddle?.Checkout?.open){resolve(window.Paddle);return;}
          const script=document.createElement('script');script.src='https://cdn.paddle.com/paddle/v2/paddle.js';
          let settled=false;
          const finish=ok=>{if(settled)return;settled=true;clearTimeout(timer);script.onload=null;script.onerror=null;
            if(ok&&window.Paddle?.Checkout?.open)resolve(window.Paddle);
            else{script.remove();reject(Error('paddle_load_failed'));}};
          const timer=setTimeout(()=>finish(false),12000);
          script.onload=()=>finish(true);script.onerror=()=>finish(false);document.head.append(script);
        });
      }
      const pending=window.FindziaPaddleLoading;
      let paddle;
      try{paddle=await pending;}catch(e){if(window.FindziaPaddleLoading===pending)window.FindziaPaddleLoading=null;throw e;}
      if(!window.FindziaPaddleInitialized){
        paddle.Environment.set(environment==='live'?'production':'sandbox');
        paddle.Initialize({token,pwCustomer:account.member()?.email?{email:account.member().email}:{},eventCallback:event=>{
          document.dispatchEvent(new CustomEvent('findzia:paddle',{detail:event}));
        }});window.FindziaPaddleInitialized=true;window.FindziaPaddleIdentity=identity;
      }
      return paddle;
    }
    function closeWallet(closeProvider=true){
      const dialog=walletDialog,view=checkoutView;walletDialog=null;checkoutView=null;
      if(view){
        clearTimeout(view.timer);clearTimeout(view.revealTimer);clearTimeout(view.dismissTimer);
        view.resizeObserver?.disconnect();view.frameObserver?.disconnect();view.loaderObserver?.disconnect();view.animation?.cancel();
        view.frame?.removeEventListener('load',view.settle,true);
      }
      startingPayment=false;
      // Clear our state first: Paddle may emit checkout.closed synchronously.
      if(closeProvider&&(view||dialog))try{window.Paddle?.Checkout?.close();}catch(_){}
      if(dialog){window.FindziaModalScroll?.unlock(dialog);if(dialog.open)dialog.close();dialog.remove();}
    }
    function checkoutOptions(transactionId){
      // The selected search market is not the buyer's billing country.
      const email=account.member()?.email;
      return {transactionId,...(email?{customer:{email}}:{})};
    }
    function retryWallet(paddle,transactionId){
      if(paymentRevision!==revision||paymentTxn!==transactionId||!account.member()||checkoutView?.paying||checkoutView?.closing)return;
      // Retry the same transaction inside the same checkout flow, never an overlay.
      // Plans provide feedback while the replacement frame prepares out of sight.
      account.open('plans');
      try{openWallet(paddle,transactionId);account.render();}
      catch(e){closeWallet();paymentMessage=paymentFailure(e);account.open('plans');}
    }
    function containPaddleLoader(view){
      if(checkoutView!==view||view.closing)return;
      // Paddle's SDK may append a page-wide loader to body. Keep that exact node
      // inside our payment area; Paddle.Spinner.hide() can still remove it normally.
      for(const loader of document.querySelectorAll('body > .paddle-loader'))view.frame.append(loader);
    }
    function checkoutHelp(text,checkPayment=false){
      const view=checkoutView;
      if(!view||view.mode!=='inline'||view.closing||(view.paying&&!checkPayment))return;
      clearTimeout(view.timer);
      if(!view.revealed){
        // An incomplete provider frame is never presented as a payment form.
        closeWallet();paymentBusy=false;
        paymentMessage=paymentCopy('error',tr('Checkout could not load. Please try again.','تعذّر فتح الدفع. حاول مجددًا.'));
        account.open('plans');return;
      }
      // A stalled request is not proof of a declined payment. Keep the provider
      // alive, and offer server verification rather than a second payment attempt.
      view.recovery=checkPayment?'confirm':'reload';
      view.fallbackLabel.textContent=checkPayment?tr('Check payment status','التحقق من حالة الدفع'):tr('Reload checkout','إعادة تحميل الدفع');
      view.status.hidden=false;view.status.style.removeProperty('visibility');view.status.textContent=text;
      view.fallback.hidden=false;view.fallback.disabled=false;view.dialog.dataset.checkoutState='delayed';
    }
    function watchWalletPayment(view,delay){
      clearTimeout(view.timer);
      view.timer=setTimeout(()=>{
        if(checkoutView!==view||view.closing)return;
        checkoutHelp(tr('Payment is taking longer than expected. Check its status before trying again.','الدفع أخذ وقت أطول من المتوقع. تحقق من حالته قبل المحاولة مرة ثانية.'),true);
      },delay);
    }
    function revealWallet(view){
      if(checkoutView!==view||view.revealed||!view.loaded||!view.totalsReady||view.closing)return;
      const iframe=view.frame.querySelector('iframe');
      if(!iframe||iframe.getBoundingClientRect().height<40)return;
      clearTimeout(view.timer);clearTimeout(view.revealTimer);
      view.revealed=true;startingPayment=false;
      view.frameObserver?.disconnect();view.resizeObserver?.disconnect();
      view.frame.removeEventListener('load',view.settle,true);
      view.status.hidden=true;
      view.dialog.inert=false;view.dialog.removeAttribute('aria-hidden');
      view.dialog.dataset.checkoutState='opening';
      // Keep this exact iframe and transaction: moving/reopening it can reset a wallet.
      view.dialog.showModal();window.FindziaModalScroll?.lock(view.dialog);account.close();
      const enable=()=>{
        if(checkoutView!==view||view.closing)return;
        view.frame.inert=false;view.frame.setAttribute('aria-busy','false');
        if(view.dialog.dataset.checkoutState==='opening')view.dialog.dataset.checkoutState='ready';
        view.fallback.disabled=false;
      };
      if(!window.matchMedia('(prefers-reduced-motion: reduce)').matches){
        view.animation=view.dialog.animate([
          {opacity:0,transform:'translateY(36px) scale(.955)'},
          {opacity:1,transform:'translateY(-2px) scale(1.003)',offset:.76},
          {opacity:1,transform:'translateY(0) scale(1)'}
        ],{duration:480,easing:'cubic-bezier(.2,.8,.25,1)'});
        view.animation.finished.then(enable,()=>{});
      }else enable();
      view.title.focus({preventScroll:true});
    }
    function settleWallet(view){
      if(checkoutView!==view||view.revealed||view.closing)return;
      const iframe=view.frame.querySelector('iframe');
      if(iframe&&iframe!==view.observedFrame){view.observedFrame=iframe;view.resizeObserver?.observe(iframe);}
      clearTimeout(view.revealTimer);
      // checkout.loaded does not mean Apple Pay's asynchronous capability check
      // has finished. A short grace period mitigates Paddle's early POPUP path;
      // it is not a provider readiness signal or a guarantee against its fallback.
      if(view.loaded&&view.totalsReady&&iframe){
        const delay=Math.max(180,(view.interactiveAfter||0)-performance.now());
        view.revealTimer=setTimeout(()=>revealWallet(view),delay);
      }
    }
    function dismissWallet(view){
      if(checkoutView!==view||view.closing)return;
      view.closing=true;view.frame.inert=true;view.fallback.disabled=true;
      const finish=()=>{if(checkoutView!==view)return;closeWallet();account.open('plans');};
      if(!view.revealed||window.matchMedia('(prefers-reduced-motion: reduce)').matches){finish();return;}
      view.animation?.cancel();view.dialog.dataset.checkoutState='closing';
      view.animation=view.dialog.animate([{opacity:1,transform:'translateY(0) scale(1)'},{opacity:0,transform:'translateY(20px) scale(.98)'}],{duration:180,easing:'cubic-bezier(.4,0,1,1)',fill:'forwards'});
      view.dismissTimer=setTimeout(finish,180);
    }
    function updateWalletTotals(data){
      const view=checkoutView;if(!view?.totals)return;
      const currency=data.currency_code,totals=data.totals;
      if(!/^[A-Z]{3}$/.test(currency||'')||!totals||!['subtotal','tax','total'].every(k=>typeof totals[k]==='number'&&Number.isFinite(totals[k])&&totals[k]>=0))return;
      // Paddle.js event amounts are major units, unlike the REST API's minor units.
      const money=n=>new Intl.NumberFormat(ar()?'ar-KW':'en-US',{style:'currency',currency}).format(n);
      view.totals.replaceChildren();
      for(const [label,value] of [[tr('Subtotal','المجموع الفرعي'),totals.subtotal],[tr('Tax','الضريبة'),totals.tax],[tr('Total','الإجمالي'),totals.total]]){
        const row=el('div','fzb-checkout-total');row.append(el('span','',label),el('bdi','',money(value)));view.totals.append(row);
      }
      view.totals.hidden=false;view.totalsReady=true;
      if(view.currency)view.currency.textContent=currency;
      settleWallet(view);
    }
    function openWallet(paddle,transactionId){
      closeWallet();startingPayment=true;
      const walletFrame='fzb-wallet-frame-'+uid(),theme=root.dataset.theme==='dark'?'dark':'light';
      const dialog=el('dialog','fzb-wallet-dialog');walletDialog=dialog;
      dialog.dir=rtl()?'rtl':'ltr';dialog.dataset.theme=theme;dialog.dataset.checkoutState='loading';dialog.dataset.paddleWallet='';
      dialog.inert=true;dialog.setAttribute('aria-hidden','true');
      const header=el('div','fzb-wallet-header'),title=el('h2','',tr('Secure checkout','الدفع الآمن'));
      title.id=walletFrame+'-title';title.tabIndex=-1;dialog.setAttribute('aria-labelledby',title.id);
      const close=button('×',()=>dismissWallet(view),'fzb-wallet-close');
      close.setAttribute('aria-label',tr('Close checkout','إغلاق الدفع'));header.append(title,close);
      const frame=el('div',walletFrame);frame.classList.add('fzb-wallet-frame');
      const summary=el('div','fzb-wallet-summary'),p=plan(),currency=el('bdi','fzb-wallet-currency','USD');
      if(p){summary.append(el('strong','',tf('{count} credits',{count:p.credits},'{count} عملية بحث')),el('span','',tr('One-time payment','دفعة واحدة')),currency);}
      const totals=el('div','fzb-checkout-totals');
      const status=el('p','fzb-wallet-status');status.hidden=true;status.setAttribute('role','status');status.setAttribute('aria-live','polite');
      const fallback=button('',()=>{
        if(checkoutView!==view||view.closing)return;
        if(view.recovery==='confirm'){closeWallet();confirmPayment();}
        else retryWallet(paddle,transactionId);
      },'fzb-wallet-alternative fzb-card-method');
      const fallbackLabel=el('span','',tr('Reload checkout','إعادة تحميل الدفع'));fallback.append(fallbackLabel);
      const cardIcon=el('span','fzb-card-icon');cardIcon.setAttribute('aria-hidden','true');fallback.prepend(cardIcon);
      fallback.hidden=true;fallback.disabled=true;frame.inert=true;frame.setAttribute('aria-busy','true');
      // Normal method buttons and legal footer all belong to Paddle. Only a
      // recovery action sits outside that frame, above it and hidden until needed.
      dialog.append(header,summary,totals,status,fallback,frame);document.body.append(dialog);
      const view={mode:'inline',id:'',dialog,title,status,totals,currency,fallback,fallbackLabel,frame,loaded:false,revealed:false,totalsReady:false,paying:false,recovery:'reload',timer:null};checkoutView=view;
      view.settle=()=>settleWallet(view);
      view.loaderObserver=new MutationObserver(()=>containPaddleLoader(view));view.loaderObserver.observe(document.body,{childList:true});
      view.frameObserver=new MutationObserver(view.settle);view.frameObserver.observe(frame,{childList:true,subtree:true,attributes:true,attributeFilter:['style','height','width']});
      if(window.ResizeObserver)view.resizeObserver=new ResizeObserver(view.settle);
      frame.addEventListener('load',view.settle,true);
      view.timer=setTimeout(()=>{if(checkoutView===view&&!view.revealed&&!view.paying)checkoutHelp('');},15000);
      dialog.addEventListener('cancel',e=>{e.preventDefault();dismissWallet(view);});
      dialog.addEventListener('close',()=>{if(checkoutView===view&&view.revealed&&!dialog.open){closeWallet();account.open('plans');}});
      // Restore the original express surface and frozen site theme. Paddle's own
      // alternate-method control keeps the footer after all payment choices.
      // The complete provider frame, including its footer, always remains visible.
      try{paddle.Checkout.open({...checkoutOptions(transactionId),
        settings:{displayMode:'inline',variant:'express',frameTarget:walletFrame,
          frameInitialHeight:'180',frameStyle:'width:100%;min-width:312px;background-color:'+(theme==='dark'?'#202923':'#ffffff')+';color-scheme:normal;border:none;display:block;',
          showNonExpressPaymentMethods:true,theme,locale:['ar','en','fr','de','es','it','pt','tr','ru','ja','ko'].includes(root.dataset.lang)?root.dataset.lang:root.dataset.lang==='zh'?'zh-Hans':'en'}
      });containPaddleLoader(view);}catch(e){closeWallet();throw e;}
    }

    function paymentError(e){
      const code=errorCode(e);
      return ({
        other_payment_pending:tr('A payment is being checked. Please do not pay again. Check Restore purchases before retrying.','في عملية دفع قيد التحقق. لا تدفع مرة ثانية؛ تحقق من استعادة المشتريات أولًا.'),
        payment_provider_changed:tr('Please refresh the page to use the updated payment settings.','حدّث الصفحة لاستخدام إعدادات الدفع الجديدة.'),
        payment_verification_unavailable:tr('Could not verify the previous payment. Please try again.','تعذّر التحقق من الدفعة السابقة. جرّب مرة ثانية.'),
        embedded_not_available:tr('In-site payment is not available yet. Please contact support.','الدفع داخل الموقع غير متاح حاليًا. تواصل مع الدعم.'),
        paddle_load_failed:tr('The payment service could not load. Please try again in a regular Safari or Chrome tab.','تعذّر تحميل خدمة الدفع. جرّب مرة ثانية بتبويب عادي في Safari أو Chrome.'),
        paddle_configuration_invalid:tr('Payment configuration is not ready yet.','إعدادات الدفع غير مكتملة حاليًا.'),
        paddle_reload_required:tr('Please refresh the page to use the updated payment settings.','حدّث الصفحة لاستخدام إعدادات الدفع الجديدة.'),
        live_checkout_not_available:tr('Purchases are not available for this account yet.','الشراء غير متاح لهذا الحساب حاليًا.'),
        sandbox_test_account_required:tr('Test checkout is available only to approved test accounts.','الدفع التجريبي متاح لحسابات الاختبار فقط.'),
        subscription_exists:tr('This purchase is unavailable. Please choose a search pack.','هذه العملية غير متاحة. اختر باقة بحث.'),
        payment_creation_pending:tr('A payment is being checked. Please do not pay again. Check Restore purchases before retrying.','في عملية دفع قيد التحقق. لا تدفع مرة ثانية؛ تحقق من استعادة المشتريات أولًا.'),
        paddle_authentication_failed:tr('Payments are temporarily unavailable. Please contact support. (P01)','الدفع غير متاح مؤقتًا. تواصل مع الدعم. (P01)'),
        paddle_access_denied:tr('Payments are temporarily unavailable. Please contact support. (P02)','الدفع غير متاح مؤقتًا. تواصل مع الدعم. (P02)'),
        paddle_checkout_rejected:tr('Checkout could not be started. Please contact support. (P03)','تعذّر بدء الدفع. تواصل مع الدعم. (P03)'),
        paddle_recovery_unavailable:tr('We could not verify the previous checkout. Please contact support before paying again. (P04)','تعذّر التحقق من محاولة الدفع السابقة. تواصل مع الدعم قبل الدفع مجددًا. (P04)'),
        checkout_pending:tr('Checking your payment… This updates automatically.','نتحقق من حالة الدفع… تتحدث تلقائيًا.'),
        checkout_limit:tr('Please wait before starting another checkout.','انتظر شوي قبل بدء عملية دفع ثانية.')
      })[code]||tr('Could not complete this step. Check your purchases before retrying.','تعذّر إكمال الخطوة. تحقق من مشترياتك قبل المحاولة مجددًا.');
    }
    async function confirmPayment(){
      if(paymentBusy||!paymentTxn||!account.member()||paymentRevision!==revision)return;
      clearTimeout(recoveryTimer);recoveryTimer=null;
      paymentBusy=true;const rev=revision,tid=paymentTxn;
      paymentMessage=paymentCopy('pending',tr('Confirming payment…','نتحقق من الدفع…'));account.open('usage');
      const confirmationEpoch=feedbackEpoch;
      try{
        let confirmed=false;
        for(let i=0;i<8;i++){
          if(rev!==revision)return;
          const data=await json('/paddle/confirm',{transaction_id:tid});
          if(data.confirmed){confirmed=true;break;}
          await new Promise(resolve=>setTimeout(resolve,2000));
        }
        if(rev!==revision)return;
        await refresh(true);
        if(confirmed){
          paymentMessage=confirmationEpoch===feedbackEpoch?paymentCopy('success',tr('Payment confirmed. Your search credits are ready.','تأكد الدفع. الرصيد جاهز.')):'';
          if(confirmationEpoch!==feedbackEpoch)paymentState='pending';
          try{sessionStorage.removeItem(planKey);memoryPlan=null;}catch(_){}
          paymentTxn='';
        }else paymentMessage=paymentCopy('pending',tr('Payment is still being checked. Your credits will update after confirmation.','التحقق من الدفع مستمر. الرصيد يتحدث بعد التأكيد.'));
      }catch(e){if(rev===revision)paymentMessage=paymentCopy('pending',paymentError(e));}
      finally{if(rev===revision){paymentBusy=false;account.render();}}
    }
    document.addEventListener('findzia:paddle',event=>{
      const e=event.detail;if(!paymentTxn||paymentRevision!==revision)return;
      if(e?.name==='checkout.completed'&&e.data?.transaction_id===paymentTxn){closeWallet();confirmPayment();return;}
      const view=checkoutView;if(!view||!e)return;
      const data=e.data||{},mode=data.settings?.display_mode;
      if(data.transaction_id&&data.transaction_id!==paymentTxn)return;
      if(mode&&(mode==='inline')!==(view.mode==='inline'))return;
      // A resumed transaction may use the same checkout ID. The ID is not a
      // permanent blacklist entry: bind it to the currently opened surface.
      if(e.name!=='checkout.loaded'&&view.id&&data.id&&view.id!==data.id)return;
      // Paddle error events carry code/detail at the top level and may have no
      // data or transaction_id. Handle them before the transaction-data guard.
      if(e.name==='checkout.error'||e.name==='checkout.payment.error'){
        if(view.paying){
          checkoutHelp(tr('The payment service reported a problem. Check your payment status before trying again.','صار خطأ بخدمة الدفع. تحقق من حالة دفعتك قبل المحاولة مرة ثانية.'),true);
        }else checkoutHelp(tr('The payment form could not load. Try reloading checkout.','تعذّر تحميل نموذج الدفع. جرّب إعادة تحميله.'));
        return;
      }
      if(data.transaction_id!==paymentTxn)return;
      if(e.name==='checkout.closed'){
        // Inline close controls already clean up synchronously. Ignore delayed
        // programmatic inline-close events after a new inline surface opens.
        // An overlay can be dismissed before checkout.loaded supplies its ID.
        if(view.mode==='overlay'){closeWallet(false);account.open('plans');}
        return;
      }
      if(e.name==='checkout.loaded'){
        if(!view.loaded)view.interactiveAfter=performance.now()+(window.ApplePaySession?2500:180);
        view.id=e.data.id||'';view.loaded=true;
        updateWalletTotals(e.data);
        if(view.mode==='inline')settleWallet(view);else clearTimeout(view.timer);
      }
      if(e.name==='checkout.updated')updateWalletTotals(e.data);
      if(e.name==='checkout.payment.selected'){
        const method=data.payment?.method_details?.type;
        if(method==='apple-pay'||method==='apple_pay'){
          // Selecting Apple Pay can start a popup path without ever delivering
          // payment.initiated. Bound that wait too, without declaring failure.
          view.paying=true;view.fallback.hidden=true;view.fallback.disabled=true;
          view.status.hidden=true;watchWalletPayment(view,45000);
        }else if(method==='card'&&!view.submitted){
          clearTimeout(view.timer);view.paying=false;
        }
      }
      if(e.name==='checkout.payment.initiated'){
        view.paying=true;view.submitted=true;view.fallback.hidden=true;view.fallback.disabled=true;
        view.status.hidden=true;watchWalletPayment(view,90000);
      }
      if(e.name==='checkout.payment.failed'){
        view.paying=false;view.submitted=false;view.fallback.disabled=false;
        checkoutHelp(tr('Payment was not completed. Try another card or reload checkout.','ما اكتمل الدفع. جرّب بطاقة ثانية أو أعد تحميل الدفع.'));
      }
    });
    function viewPurchases(){
      if(window.FindziaNative?.openStore){window.FindziaNative.openStore();return;}
      const manager=window.FindziaPurchaseManager?.mount(root,{
        rpc:json
      });
      if(manager)return manager.open();
      paymentMessage=paymentCopy('error',tr('Please refresh the page to load your purchases.','حدّث الصفحة لعرض مشترياتك.'));account.open('checkout');
    }
    async function restorePurchases(){
      if(window.FindziaNative?.openStore){window.FindziaNative.openStore();return;}
      if(!account.member()){account.open('signin');return;}
      if(paymentBusy)return;
      const rev=revision;paymentBusy=true;paymentMessage=paymentCopy('pending',tr('Checking your purchases…','نتحقق من مشترياتك…'));account.open('usage');
      try{
        await paymentConfig();if(rev!==revision)return;
        // Explicit restore checks the retired provider too; checkout warmup does not wait for it.
        if(config?.prepaid_enabled&&config.payment_provider==='paddle')mfConfig=await json('/myfatoorah/config',{}).catch(()=>null);
        const paths=[];
        if(mfConfig?.restore_available??(mfConfig?.enabled&&mfConfig?.checkout_available))paths.push('/myfatoorah/restore');
        if(paddleConfig?.restore_available)paths.push('/paddle/restore');
        if(!paths.length)throw Error('credits_unavailable');
        const results=await Promise.allSettled(paths.map(path=>json(path,{})));
        if(rev!==revision)return;
        const failures=results.filter(result=>result.status==='rejected');
        const unresolved=results.some(result=>result.status==='fulfilled'&&result.value?.payment_pending);
        const blocking=results.some(result=>result.status==='fulfilled'&&result.value?.payment_pending&&result.value?.blocks_checkout!==false);
        const current=await refresh(true);if(rev!==revision)return;
        if(!current)throw Error('credits_unavailable');
        if(failures.length===results.length)throw failures[0].reason;
        paymentState=failures.length||unresolved?'pending':'restored';
        paymentMessage=blocking
          ?paymentError(Error('other_payment_pending'))
          :failures.length
          ?tr('Some purchases were checked. One payment provider is unavailable; please retry to check the rest.','تحققنا من بعض المشتريات. إحدى بوابات الدفع غير متاحة؛ أعد المحاولة للتحقق من الباقي.')
          :unresolved
          ?tr('Payment is still being checked. Your credits will update after confirmation.','التحقق من الدفع مستمر. الرصيد يتحدث بعد التأكيد.')
          :tr('Your purchase records and search balance are up to date.','تم تحديث سجل مشترياتك والرصيد.');
      }
      catch(e){if(rev===revision)paymentMessage=paymentFailure(e);}
      finally{if(rev===revision){paymentBusy=false;account.render();}}
    }
    function renderCheckout(body){
      // Pending verification is automatic; keep the customer on their credits.
      if(paymentState==='pending'){renderUsage(body);return;}
      const state=paymentState,success=state==='success'||state==='restored';
      const card=el('section','fzb-payment-result');card.dataset.paymentState=state;
      const badge=el('div','fzb-payment-icon');badge.setAttribute('aria-hidden','true');
      const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
      svg.setAttribute('viewBox','0 0 32 32');svg.setAttribute('fill','none');svg.setAttribute('stroke','currentColor');svg.setAttribute('stroke-width','1.8');svg.setAttribute('stroke-linecap','round');svg.setAttribute('stroke-linejoin','round');
      svg.innerHTML=success?'<path d="m8 16 5 5 11-11"/>':state==='error'?'<path d="m11 11 10 10m0-10L11 21"/>':'<circle cx="16" cy="16" r="10"/><path d="M16 10v6l4 3"/>';
      badge.append(svg);
      const heading=el('h2','fzb-payment-title',paymentHeading(state));heading.id=root.id+'-payment-result';heading.dataset.noI18n='';card.setAttribute('aria-labelledby',heading.id);
      const msg=el('p','fza-payment-message',paymentMessage||tr('Confirming payment…','نتحقق من الدفع…'));msg.setAttribute('role','status');msg.setAttribute('aria-live','polite');
      const actions=el('div','fzb-payment-actions');
      const primary=(label,fn)=>{const b=button(label,fn);b.classList.add('fzb-payment-primary');actions.append(b);return b;};
      if(success){
        primary(tr('Back to search','العودة للبحث'),()=>account.close());
        actions.append(button(tr('Credits','الرصيد'),()=>account.open('usage'),'fza-text fzb-payment-secondary'));
      }else{
        let check=paymentTxn?confirmPayment:null;
        try{if(!check&&mfConfig?.enabled&&sessionStorage.getItem(mfReturnKey))check=confirmMyFatoorah;}catch(_){}
        if(check||state==='pending'){
          primary(tr('Credits','الرصيد'),()=>account.open('usage'));
        }else if(selectedPlan()){
          const b=primary(tr('Try again','حاول مجددًا'),()=>startPayment());b.dataset.checkout='';b.disabled=paymentBusy;
        }else primary(tr('Credits','الرصيد'),()=>account.open('usage'));
        actions.append(button(tr('Back to search','العودة للبحث'),()=>account.close(),'fza-text fzb-payment-secondary'));
        if(check||state==='pending'||selectedPlan())actions.append(button(tr('Credits','الرصيد'),()=>account.open('usage'),'fza-text fzb-payment-tertiary'));
      }
      card.append(badge,heading,msg,actions);body.append(card);
    }
    function paymentHeading(state){
      const headings={
        en:['Payment confirmed','Payment could not be completed','Checking your payment','Purchases updated'],
        ar:['تم تأكيد الدفع','تعذّر إكمال الدفع','نتحقق من دفعتك','تم تحديث مشترياتك'],
        fr:['Paiement confirmé','Le paiement n’a pas pu aboutir','Vérification du paiement','Achats mis à jour'],
        de:['Zahlung bestätigt','Zahlung nicht abgeschlossen','Zahlung wird geprüft','Käufe aktualisiert'],
        es:['Pago confirmado','No se pudo completar el pago','Verificando tu pago','Compras actualizadas'],
        it:['Pagamento confermato','Impossibile completare il pagamento','Verifica del pagamento','Acquisti aggiornati'],
        pt:['Pagamento confirmado','Não foi possível concluir o pagamento','Verificando seu pagamento','Compras atualizadas'],
        tr:['Ödeme onaylandı','Ödeme tamamlanamadı','Ödemeniz kontrol ediliyor','Satın alımlar güncellendi'],
        ru:['Оплата подтверждена','Не удалось завершить оплату','Проверяем оплату','Покупки обновлены'],
        zh:['付款已确认','无法完成付款','正在核实付款','购买记录已更新'],
        ja:['お支払いが確認されました','お支払いを完了できませんでした','お支払いを確認中','購入履歴を更新しました'],
        ko:['결제가 확인되었습니다','결제를 완료할 수 없습니다','결제 확인 중','구매 내역이 업데이트되었습니다'],
        hi:['भुगतान की पुष्टि हो गई','भुगतान पूरा नहीं हो सका','भुगतान की जाँच हो रही है','खरीदारी अपडेट हो गई'],
        ur:['ادائیگی کی تصدیق ہو گئی','ادائیگی مکمل نہیں ہو سکی','ادائیگی کی جانچ ہو رہی ہے','خریداری اپ ڈیٹ ہو گئی'],
        id:['Pembayaran dikonfirmasi','Pembayaran tidak dapat diselesaikan','Memeriksa pembayaran','Pembelian diperbarui'],
        ms:['Pembayaran disahkan','Pembayaran tidak dapat diselesaikan','Menyemak pembayaran','Pembelian dikemas kini']
      };
      return (headings[root.dataset.lang]||headings.en)[state==='success'?0:state==='error'?1:state==='restored'?3:2];
    }
    async function paidFetch(url,options={}){
      const target=new URL(url,location.href), allowed=new URL(api);
      if(target.origin!==allowed.origin||!target.pathname.startsWith('/api/'))throw Error('invalid_api_target');
      await abortable(account.ready,options.signal);
      if(options.signal?.aborted)throw new DOMException('Aborted','AbortError');
      const headers=new Headers(options.headers||{}), charge=searches.has(target.pathname),generation=bridge.context().generation,previous=allowedView;
      if(!credential())await abortable(ensureGuest(),options.signal);
      if(options.signal?.aborted)throw new DOMException('Aborted','AbortError');
      headers.set('Authorization','Bearer '+credential());
      if(charge){
        // A stream-to-JSON fallback or reconnect belongs to the same search.
        // A deliberate new search changes the renderer's generation.
        const input=target.pathname.replace(/\/stream$/,'')+'|'+bridge.context().generation+'|'+(options.body||'');
        const bytes=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(input)));
        const key=Array.from(bytes,x=>x.toString(16).padStart(2,'0')).join('');
        if(!operations.has(key))operations.set(key,uid());
        if(operations.size>60)operations.delete(operations.keys().next().value);
        headers.set('X-Findzia-Request-Id',operations.get(key));active++;
      }
      try{
        const response=await fetch(url,{...options,headers,credentials:'omit'});
        if(!response.ok){let data;try{data=await response.clone().json();}catch(_){}const code=data?.error||data?.detail;
          if(response.status===401){if(account.member())account.expire();await refresh(true,true);}
          if(charge)active=Math.max(0,active-1);
          if(response.status===402)await refresh(true);
          if(charge&&limitCodes.has(code)&&generation===bridge.context().generation){blockedSearch={generation,previous};notice(code);}
          return response;
        }
        if(!charge)return response;
        if(!response.body){active=Math.max(0,active-1);return response;}
        // One reader; pass through chunks immediately. No tee buffering or second search.
        const reader=response.body.getReader();let finished=false;
        const finish=()=>{if(finished)return;finished=true;options.signal?.removeEventListener('abort',finish);active=Math.max(0,active-1);setTimeout(()=>refresh(true),100);};
        options.signal?.addEventListener('abort',finish,{once:true});
        if(options.signal?.aborted)finish();
        const stream=new ReadableStream({async pull(controller){try{const chunk=await reader.read();if(chunk.done){controller.close();finish();}else controller.enqueue(chunk.value);}catch(e){controller.error(e);finish();}},cancel(reason){finish();return reader.cancel(reason);}});
        return new Response(stream,{status:response.status,statusText:response.statusText,headers:response.headers});
      }catch(e){if(charge){active=Math.max(0,active-1);setTimeout(()=>refresh(true),300);}throw e;}
      finally{if(charge)setTimeout(()=>refresh(true),300);}
    }
    function renderUsage(body){
      
      if(!status&&!account.member()&&!error){body.append(el('p','fza-caption',tr('3 free designs + 5 free product searches','3 تصاميم مجانية + 5 عمليات بحث مجانية عن المنتجات')),button(tr('Start searching','ابدأ البحث'),()=>account.close()));return;}
      if(!status){body.append(el('p','fza-caption',error?message(error):tr('Loading…','جاري التحميل…')),button(tr('Try again','حاول مجددًا'),()=>refresh(true)));return;}
      const summary=el('div','fza-usage-summary');summary.append(el('span','',tr('Credits remaining','الرصيد المتبقي')),el('strong','',String(status.remaining)));body.append(summary);
      const group=el('div','fza-group');for(const [key,en,arabic] of [['subscription','Credits','الرصيد'],['trial','Free trial','التجربة المجانية'],['pack','Top-up credits','رصيد الشحن']]){if(!Number(status.balances?.[key]))continue;const row=el('div','fza-metric');row.append(el('span','',tr(en,arabic)),el('strong','',String(status.balances[key])));group.append(row);}body.append(group);
      if(status.credit_unit==='flexible'){body.append(el('p','fza-caption',tf('Free designs remaining: {count}',{count:status.free_designs||0},'التصاميم المجانية المتبقية: {count}')),el('p','fza-caption',tf('Free product searches remaining: {count}',{count:status.free_searches||0},'الرصيد المجانية المتبقية: {count}')));}
      if(status.reserved)body.append(el('p','fza-caption',tf('Reserved for an active search: {count}',{count:status.reserved},'رصيد محجوز لبحث جارٍ: {count}')));
      const details=el('details','fza-faq');details.append(el('summary','',tr('How credits work','كيف يُستخدم الرصيد')),
        el('p','',tr('1 design = 1 credit. 1 product search = 2 credits.','التصميم برصيد واحد. البحث عن منتج برصيدين.')));
      details.append(el('p','',tr('Paid credits never expire. No subscriptions or auto-renewal.','الرصيد المشتراة تبقى متاحة إلى أن تستخدمها.')));
      const actions=el('div','fzb-credit-actions');actions.append(button(tr('Credit packs','باقات الرصيد'),()=>account.open('plans')));
      if(account.member()&&(paddleConfig?.management_available||paddleConfig?.checkout_available))actions.append(button(tr('Purchase history','سجل المشتريات'),viewPurchases,'fza-text'));
      body.append(details,actions);
    }
    function planFeatures(plan){
      const capacityCopy={"en": "{designs} designs or {searches} product searches", "ar": "{designs} تصميم أو {searches} بحث عن منتج", "fr": "{designs} designs ou {searches} recherches de produits", "de": "{designs} Designs oder {searches} Produktsuchen", "es": "{designs} diseños o {searches} búsquedas de productos", "it": "{designs} progetti o {searches} ricerche di prodotti", "pt": "{designs} designs ou {searches} pesquisas de produtos", "tr": "{designs} tasarım veya {searches} ürün araması", "ru": "{designs} дизайнов или {searches} поисков товаров", "zh": "{designs} 次设计或 {searches} 次商品搜索", "ja": "デザイン{designs}回、または商品検索{searches}回", "ko": "디자인 {designs}회 또는 상품 검색 {searches}회", "hi": "{designs} डिज़ाइन या {searches} उत्पाद खोज", "ur": "{designs} ڈیزائن یا {searches} مصنوعات کی تلاش", "id": "{designs} desain atau {searches} pencarian produk", "ms": "{designs} reka bentuk atau {searches} carian produk", "nl": "{designs} ontwerpen of {searches} productzoekopdrachten"};
      const capacity=(capacityCopy[root.dataset.lang]||capacityCopy.en).replace('{designs}',String(plan.credits)).replace('{searches}',String(Math.floor(plan.credits/2)));
      const list=el('ul','fzb-plan-features');
      const first=el('li','',capacity);first.dataset.noI18n='';list.append(first);
      for(const text of [tr('One-time payment','دفعة واحدة'),tr('No expiry','بدون انتهاء'),tr('Saved results, comparisons and store visits are free.','النتائج المحفوظة والمقارنة وزيارة المتاجر مجانية.')])list.append(el('li','',text));
      return list;
    }
    // Use the live catalog and the existing checkout flow; displaying packs never creates an order.
    function renderCreditPacks(body,{onChoose}={}){
      const plans=(config?.plans||status?.plans||[]).filter(p=>p.interval==='once'&&Number.isFinite(p.amount_cents)&&p.amount_cents>0);
      body.replaceChildren();if(!plans.length)return false;
      const list=el('div','fzb-credit-packs');
      for(const plan of plans){
        const row=button('',()=>{onChoose?.();account.open('plans');choosePlan(plan.id);},'fzb-credit-pack');row.dataset.planBuy=plan.id;
        const info=el('span','fzb-credit-pack-info'),name=el('strong','',plan.name),count=el('span','',tf('{count} credits',{count:plan.credits},'{count} رصيد'));
        info.append(name,count);
        const amount=new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(plan.amount_cents/100),price=el('bdi','fzb-credit-pack-price',amount);price.dir='ltr';
        row.setAttribute('aria-label',plan.name+' · '+count.textContent+' · '+amount+' USD');row.append(info,price);list.append(row);
      }
      body.append(list,el('p','fzb-credit-pack-note',tr('One-time payment','دفعة واحدة')+' · '+tr('No expiry','بدون انتهاء')));return true;
    }
    function renderPlans(body){
      if(window.FindziaNative?.openStore){
        body.append(el('h2','',tr('Credit packs','باقات الرصيد')),el('p','fza-caption',tr('One-time payment. Paid credits never expire.','دفعة واحدة. الرصيد المدفوع لا تنتهي صلاحيته.')),button(tr('View credit packs','عرض باقات الرصيد'),()=>window.FindziaNative.openStore()));return;
      }
      // Warm the SDK when the customer opens plans. Never create an order here.
      if(account.member())paymentConfig().then(()=>{if(paddleConfig?.checkout_available)loadPaddle().catch(()=>{});});
      const plans=config?.plans||status?.plans||[];
      if(!plans.length){body.append(el('p','fza-caption',error?message(error):tr('Loading…','جاري التحميل…')));if(error)body.append(button(tr('Try again','حاول مجددًا'),()=>refresh(true)));return;}
      if(paymentMessage&&paymentState==='error'){const msg=el('p','fza-payment-message',paymentMessage);msg.setAttribute('role','status');body.append(msg);}
      const intro=el('section','fzb-plans-intro');
      intro.append(el('h2','',tr('Choose your pack','اختر باقتك')));
      const promises=el('p','fzb-plan-promises');promises.append(el('span','',tr('One-time payment','دفعة واحدة')),el('span','',tr('No expiry','بدون انتهاء')));intro.append(promises);intro.append(el('p','fza-caption',tr('1 design = 1 credit. 1 product search = 2 credits.','التصميم برصيد واحد. البحث عن منتج برصيدين.')),el('p','fza-caption',tr('3 free designs + 5 free product searches','3 تصاميم مجانية + 5 عمليات بحث مجانية عن المنتجات')));body.append(intro);
      const visible=plans.filter(p=>p.interval==='once');
      const list=el('div','fzb-plans');
      for(const plan of visible){
        const featured=!!plan.recommended;
        const card=el('article','fzb-plan'+(featured?' fzb-plan-featured':''));card.dataset.plan=plan.id;
        if(featured)card.append(el('span','fzb-plan-badge',tr('Recommended','نرشّحها لك')));
        const main=el('div','fzb-plan-main'),name=el('div','fzb-plan-name');
        const description=ar()?plan.credits+' رصيد':tf('{count} credits',{count:plan.credits},'{count} رصيد');
        name.append(el('span','fzb-pack-name',plan.name));const heading=el('h3','');heading.dataset.noI18n='';heading.setAttribute('aria-label',description);
        heading.append(el('span','fzb-plan-count',String(plan.credits)),el('span','fzb-plan-label',tr('Credits','الرصيد')));
        name.append(heading);main.append(name);card.append(main);
        const footer=el('div','fzb-plan-footer');
        const loading=startingPayment&&selectedPlan()===plan.id;
        const amount=new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(plan.amount_cents/100);
        const buy=button(loading?tr('Preparing payment…','نجهّز الدفع…'):'',()=>choosePlan(plan.id),'fza-primary fzb-plan-buy');
        if(!loading){
          const price=el('bdi','fzb-plan-button-price',amount);price.dir='ltr';
          const arrow=document.createElementNS('http://www.w3.org/2000/svg','svg');arrow.setAttribute('viewBox','0 0 24 24');arrow.setAttribute('fill','none');arrow.setAttribute('stroke','currentColor');arrow.setAttribute('stroke-width','1.6');arrow.setAttribute('stroke-linecap','round');arrow.setAttribute('stroke-linejoin','round');arrow.setAttribute('aria-hidden','true');
          const path=document.createElementNS('http://www.w3.org/2000/svg','path');path.setAttribute('d','M5 12h14m-5-5 5 5-5 5');arrow.append(path);buy.append(price,arrow);
        }
        buy.dataset.planBuy=plan.id;
        buy.setAttribute('aria-label',loading?buy.textContent:tf('{count} credits',{count:plan.credits},'احصل على {count} رصيد')+' · '+amount+' USD');
        // Keep the selected button busy until the fully prepared checkout is revealed.
        buy.disabled=loading||(paymentProvider()==='paddle'&&Array.isArray(paddleConfig?.checkout_plan_ids)&&!paddleConfig.checkout_plan_ids.includes(plan.id));
        buy.setAttribute('aria-busy',String(loading));
        card.addEventListener('click',event=>{if(!event.target.closest('button')&&!buy.disabled)choosePlan(plan.id);});
        footer.append(buy);card.append(footer,planFeatures(plan));list.append(card);
      }
      body.append(list);
      const details=el('section','fzb-plans-details');
      details.append(el('p','',tr('Prices in USD. Tax calculated at checkout.','الأسعار بالدولار الأمريكي. تُحسب الضريبة عند الدفع.')));
      details.append(el('p','',tr('Technical failures and empty searches are refunded. Style preferences are not technical failures.','نرجع الرصيد عند الفشل التقني أو عدم وجود نتائج. اختلاف الذوق ليس فشلًا تقنيًا.')));
      body.append(details);
      if(mfConfig?.environment==='sandbox'||paddleConfig?.paddle_environment==='sandbox')body.append(el('p','fza-footnote',tr('Test mode. No real payment is collected.','وضع التجربة، بدون تحصيل مبلغ حقيقي.')));
    }
    function renderStamp(view){
      // Exclude balances from plan/checkout stamps: a polling response must not
      // replace the same cards halfway through their entrance animation.
      if(view==='plans'||(view==='subscription'&&!account.member()))return JSON.stringify([config?.plans||status?.plans||[],config?.payment_provider,paddleConfig?.checkout_plan_ids,error,mfConfig?.enabled,mfConfig?.environment,paddleConfig?.paddle_environment,paymentMessage,paymentState,paymentBusy,startingPayment,selectedPlan(),paymentTxn,!!mfView,!!checkoutView]);
      if(view==='checkout')return JSON.stringify([paymentMessage,paymentState,paymentBusy,selectedPlan(),paymentTxn,mfConfig?.enabled]);
      return JSON.stringify([status,error,paddleConfig?.management_available,paddleConfig?.checkout_available]);
    }
    root.fzBilling={authorizeDesign:async(count=3)=>{if(!await beforeSearch({kind:'design',units:count}))return null;return {Authorization:'Bearer '+credential()};},authorizePiece:async()=>{if(!await beforeSearch({kind:'image'}))return null;return {Authorization:'Bearer '+credential()};},renderStamp,viewPurchases,restorePurchases,fetch:paidFetch,beforeSearch,refresh,renderUsage,renderPlans,renderCreditPacks,renderCheckout,planSummary,selectedPlan,beforeSignIn,handleSearchError,notice,status:()=>status,label:()=>status?tf('Credits remaining: {count}',{count:status.remaining},'الرصيد المتبقي: {count}'):tr('3 free designs + 5 free product searches','3 تصاميم مجانية + 5 عمليات بحث مجانية عن المنتجات')};
    root.addEventListener('fz:account-session',()=>{clearTimeout(recoveryTimer);recoveryTimer=null;queuedPlan='';pendingCheckoutIntent='';startingPayment=false;feedbackEpoch++;closeMF();closeWallet();revision++;status=null;stamp=0;error='';noticeCode='';paddleConfig=null;mfConfig=null;paymentConfigAt=0;paymentConfigFlight=null;paymentBusy=false;paymentMessage='';paymentState='pending';paymentTxn='';memoryPlan=null;paymentConfig().then(async()=>{account.render();if(await confirmMyFatoorah())return;if(account.member()&&selectedPlan()&&resumePlan())startPayment();});refresh(true);});
    root.addEventListener('fz:account-view',e=>{
      if(e.detail.to==='plans'&&window.FindziaNative?.openStore)window.FindziaNative.openStore();
      if(e.detail.to!=='checkout')clearCompletedFeedback();
      if(e.detail.to!=='plans'&&startingPayment&&!checkoutView?.revealed&&!mfView){
        paymentFlow++;paymentBusy=false;startingPayment=false;closeWallet();
      }
    });
    root.addEventListener('fz:account-closed',()=>{clearCompletedFeedback();
      if(checkoutView?.mode==='inline'&&!checkoutView.revealed)closeWallet();
      if(!mfView&&!checkoutView){
      
      clearTimeout(recoveryTimer);recoveryTimer=null;queuedPlan='';paymentFlow++;
      if(startingPayment){startingPayment=false;paymentBusy=false;}
    }});
    const obs=new MutationObserver(paint);obs.observe(root,{attributes:true,attributeFilter:['data-lang','data-theme','data-home-state']});
    root.addEventListener('fz:search-state',paintNotice);
    // A stream can finish before product photos. Reconcile the notice during
    // the card render and after media updates, once the pending work is clear.
    root.addEventListener('fz:result-count',paintNotice);
    root.addEventListener('fz:media-state',()=>requestAnimationFrame(paintNotice));
    window.addEventListener('pagehide',()=>{
      clearCompletedFeedback();clearTimeout(recoveryTimer);recoveryTimer=null;queuedPlan='';paymentFlow++;
      if(startingPayment){startingPayment=false;paymentBusy=false;}
      closeMF();closeWallet();
    });
    window.addEventListener('pageshow',event=>{if(event.persisted){account.render();refresh(true);}});
    window.addEventListener('focus',()=>refresh(true));
    window.addEventListener('storage',ev=>{if(ev.key===guestKey){guestToken=ev.newValue||'';revision++;stamp=0;refresh(true);}});
    configReady=json('/config',undefined,false).then(c=>{config=c;paint();}).catch(()=>{error='credits_unavailable';paint();});
    captureMyFatoorahReturn();
    (async()=>{await account.ready;await paymentConfig();await refresh(true);paint();
      try{const saved=await pendingStore('get');await pendingStore('delete');if(saved?.view?.items?.length&&saved.api===api&&saved.country===bridge.context().country&&Date.now()-saved.at<600000){root.dataset.homeState='results';bridge.restore(saved);}}catch(_){}
      if(await confirmMyFatoorah())return;
      if(account.member()&&selectedPlan()&&resumePlan())await startPayment();
    })();
  }
  const style=el('style');style.textContent=`
    .fzb-mf-dialog .fzb-mf-surface{min-height:80px;width:100%}.fzb-mf-dialog iframe{max-width:100%}.fzb-mf-dialog .fzb-wallet-header h2{font-size:22px;margin:0}.fzb-mf-dialog .fza-text{padding:12px;cursor:pointer}.fzb-mf-dialog .fzb-wallet-status:empty{display:none}
    .fzb-mf-actions{display:flex;align-items:center;justify-content:flex-end;gap:8px;flex-wrap:wrap}.fzb-mf-actions .fza-primary{appearance:none;flex:1;min-width:180px;min-height:46px;padding:12px 16px;border:0;border-radius:14px;background:#394e40;color:#fff;font:600 13px/1.5 system-ui,sans-serif;cursor:pointer}.fzb-mf-actions button:disabled{opacity:.55;cursor:wait}.fzb-mf-actions .fza-text{font-size:13px}.fzb-wallet-dialog.fzb-mf-dialog{width:min(560px,calc(100vw - 24px));padding:20px}.fzb-mf-dialog .fzb-wallet-header{padding:0 0 12px}
    .fzb-wallet-dialog{box-sizing:border-box;width:min(560px,calc(100vw - 24px));max-width:none;max-height:90vh;max-height:90dvh;margin:auto;padding:16px;border:1px solid #e1e3dc;border-radius:22px;background:#fff;color:#28352e;overflow:auto;overscroll-behavior:contain;font-family:system-ui,sans-serif}
    .fzb-wallet-dialog[data-paddle-wallet][open]{display:flex;flex-direction:column;height:min(520px,calc(100svh - 32px));max-height:calc(100svh - 32px);overflow:hidden}
    .fzb-wallet-dialog[data-paddle-wallet]>.fzb-wallet-header,.fzb-wallet-dialog[data-paddle-wallet]>.fzb-wallet-summary,.fzb-wallet-dialog[data-paddle-wallet]>.fzb-checkout-totals,.fzb-wallet-dialog[data-paddle-wallet]>.fzb-wallet-status,.fzb-wallet-dialog[data-paddle-wallet]>.fzb-wallet-alternative{flex-shrink:0}
    .fzb-wallet-dialog[data-paddle-wallet]>.fzb-checkout-totals:empty{min-height:75px;visibility:hidden}
    .fzb-wallet-dialog[data-paddle-wallet]>.fzb-wallet-frame{flex:1 1 auto;min-height:0;overflow:auto;overscroll-behavior:contain}
    .fzb-wallet-dialog[data-paddle-wallet]>.fzb-wallet-status{min-height:20px;margin:0 4px 8px}
    .fzb-wallet-dialog[data-paddle-wallet]>.fzb-wallet-alternative{margin:8px 4px 0}
    .fzb-wallet-dialog::backdrop{background:rgba(25,34,28,.42);backdrop-filter:blur(5px)}
    .fzb-wallet-header{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:0 4px 14px}
    .fzb-wallet-header h2{font:600 18px/1.4 system-ui,sans-serif;margin:0}.fzb-wallet-header h2:focus{outline:none}
    .fzb-wallet-close{display:grid;place-items:center;flex:none;width:44px;height:44px;padding:0;border:1px solid #e1e3dc;border-radius:50%;background:#fff;color:#28352e;font:28px/1 system-ui;cursor:pointer}
    .fzb-wallet-close:focus-visible{outline:2px solid #3a5143;outline-offset:2px}
    .fzb-wallet-frame{min-width:312px}.fzb-wallet-frame iframe{display:block;max-width:100%}
    .fzb-wallet-summary{display:grid;gap:4px;margin:0 4px 14px}.fzb-wallet-summary strong{font-size:15px;font-weight:600}.fzb-wallet-summary span,.fzb-wallet-note{font-size:12px;line-height:1.6;color:#68736c}
    .fzb-wallet-status{margin:8px 4px 12px;font-size:13px;line-height:1.6;color:#68736c}.fzb-wallet-dialog [hidden]{display:none!important}
    .fzb-wallet-alternative{display:block;appearance:none;margin:10px auto 0;min-height:44px;padding:8px 12px;border:0;border-radius:8px;background:none;color:#3a5143;font:500 13px/1.5 system-ui,sans-serif;text-decoration:underline;text-underline-offset:3px;cursor:pointer}
    .fzb-wallet-alternative:focus-visible{outline:2px solid #3a5143;outline-offset:2px}.fzb-wallet-alternative:disabled{opacity:.45;cursor:default}
    .fzb-wallet-dialog[data-checkout-state="delayed"] .fzb-wallet-alternative{margin:0 4px 12px;background:#edf0e9;text-decoration:none;padding-inline:18px}
    .fzb-checkout-totals{display:grid;gap:5px;margin:0 4px 14px;padding-bottom:12px;border-bottom:1px solid #e1e3dc}.fzb-checkout-total{display:flex;justify-content:space-between;gap:12px;font-size:12px;line-height:1.5}.fzb-checkout-total:last-of-type{font-weight:600;font-size:14px}.fzb-wallet-note{margin:5px 0 0}
    @media(max-width:400px){.fzb-wallet-dialog{width:100vw;padding:4px;border:0;border-radius:16px}.fzb-wallet-header{padding:8px 10px 14px}}

    .fzb-selected-plan{padding:18px;margin:0 0 20px;border:1px solid var(--a-line);border-radius:18px;background:var(--a-surface)}.fzb-selected-plan strong{display:block;margin-bottom:6px}.fzb-selected-plan p{font-size:13px;color:var(--a-muted);margin:8px 0 0}
    .fz-home .fzb-search-notice{box-sizing:border-box;display:block;margin:9px 8px 2px;padding:0;border:0;background:none;color:var(--fz-muted,#737a73);font:inherit;font-size:12px;line-height:1.8;letter-spacing:normal;text-align:start;overflow-wrap:break-word}
    .fz-home .fzb-search-notice[hidden]{display:none!important}
    .fz-home .fz-dark-bottom>.fzb-search-notice{margin:0 8px 12px}
    .fz-home .fzb-search-notice.fzb-credit-card{width:100%;max-width:640px;margin:12px auto 18px;padding:20px;border:1px solid var(--fz-line,#e1e5df);border-radius:22px;background:var(--fz-surface,#fff);color:var(--fz-ink,#29372f);box-shadow:0 6px 24px #1c302108;text-align:start;line-height:1.5}
    .fz-home .fzb-credit-title{margin:0 0 6px;padding:0;color:inherit;font:inherit;font-size:17px;line-height:1.45;font-weight:650;letter-spacing:normal}
    .fz-home .fzb-credit-copy{margin:0;padding:0;color:var(--fz-muted,#68736c);font:inherit;font-size:14px;line-height:1.6;letter-spacing:normal}
    .fz-home .fzb-credit-action{box-sizing:border-box;appearance:none;display:block;width:100%;min-height:46px;margin:18px 0 0;padding:11px 18px;border:1px solid transparent;border-radius:999px;background:#edf3ed;color:#365542;font:inherit;font-size:15px;line-height:1.5;font-weight:650;letter-spacing:normal;cursor:pointer;text-align:center}
    .fz-home .fzb-credit-action:hover{background:#e3ede3}.fz-home .fzb-credit-action:focus-visible{outline:2px solid currentColor;outline-offset:3px}
    .fz-home[data-theme=dark] .fzb-credit-card{box-shadow:0 6px 24px #0002}
    .fz-home[data-theme=dark] .fzb-credit-copy{color:#bac6bd}
    .fz-home[data-theme=dark] .fzb-credit-action{background:#2e4337;color:#e2f0e6}
    .fz-home[data-theme=dark] .fzb-credit-action:hover{background:#3b5143}

    .fzb-credit-packs{display:grid;gap:8px;margin:16px 0 0;width:100%;text-align:start}
    .fzb-credit-packs .fzb-credit-pack{box-sizing:border-box;display:flex;align-items:center;justify-content:space-between;gap:16px;width:100%;min-height:68px;margin:0;padding:13px 15px;border:1px solid #244f3f28;border-radius:16px;background:var(--fz-surface,#f9faf7);color:var(--fz-ink,#24382d);font:inherit;text-align:start;cursor:pointer;box-shadow:none;transition:transform .2s,background .2s}
    .fzb-credit-pack:active{transform:scale(.98)}.fzb-credit-pack-info{display:grid;gap:3px}.fzb-credit-pack-info strong{font-size:14px;font-weight:600}.fzb-credit-pack-info>span{font-size:12px;opacity:.7}
    .fzb-credit-pack-price{flex:none;font-size:17px;font-weight:600;padding:8px 12px;border-radius:12px;background:#244f3f;color:#fff}
    .fzb-credit-pack-note{font:inherit!important;font-size:12px!important;line-height:1.5!important;opacity:.7;margin:12px 0 0!important}
    [data-findzia-theme=dark] .fzb-credit-pack,[data-theme=dark] .fzb-credit-pack{background:#172b22;color:#fffdf5;border-color:#ffffff24}
    .fzb-plans{display:grid;gap:13px}.fzb-plans:has(>.fzb-plan:only-child){grid-template-columns:1fr;max-width:440px;margin-inline:auto}.fzb-plan{border:1px solid var(--a-line);border-radius:20px;background:var(--a-surface);padding:20px}
    .fzb-plan h3{font-size:16px;margin:0 0 12px;font-weight:600}.fzb-price{display:flex;align-items:baseline;gap:7px;margin:0 0 14px;justify-content:flex-start}
    .fzb-price strong{font-size:35px;letter-spacing:-1px;font-weight:550}.fzb-price span{font-size:12px;color:var(--a-muted)}
    .fzb-allowance{font-size:18px;font-weight:550;margin:0 0 7px}.fzb-plan .fza-caption{font-size:12px;line-height:1.7;margin:5px 0}
    .fzb-plan .fza-primary{width:100%;margin-top:14px;min-height:44px}
    @media(min-width:1000px){.fz-account:has(.fzb-plans){width:850px}.fzb-plans{grid-template-columns:repeat(3,minmax(0,1fr))}.fzb-plan{display:flex;flex-direction:column;padding:18px}.fzb-plan .fza-primary{margin-top:auto}.fzb-plan .fza-caption:last-of-type{margin-bottom:20px}}
  
.fzb-plan{padding:22px!important;border-radius:14px!important;margin:0!important;background:var(--a-surface)!important}.fzb-plan h3{font-size:19px!important;margin:0 0 14px!important}.fzb-price{margin:0 0 18px!important;gap:8px!important}.fzb-price strong{font-size:38px!important;line-height:1.15!important;letter-spacing:-1px!important}.fzb-plan .fza-primary{margin-top:12px!important;width:100%}.fzb-plan .fza-caption{margin:0!important;font-size:13px!important}.fza-payment-message{font-size:16px;line-height:1.7;margin:0 0 20px}.fza-payment-message~.fza-text{display:block}.fzb-wallet-header h2{font-size:19px!important}.fzb-wallet-dialog{border-radius:16px}.fzb-wallet-dialog[data-theme=dark]{background:#202622;color:#f5f6f0}

.fzb-plans{grid-template-columns:repeat(auto-fit,minmax(min(240px,100%),1fr))!important}.fz-account:has(.fzb-plans){width:min(620px,calc(100vw - 40px))}@media(max-width:600px){.fz-account:has(.fzb-plans){width:100%}}

/* 156.7.2: readable night shell and a deliberate secure hosted-fields card. */
.fzb-wallet-dialog.fzb-mf-dialog{--pay-bg:#fff;--pay-ink:#24332d;--pay-muted:#606d64;--pay-line:#dfe4df;--pay-close:#f2f4f0;
 background:var(--pay-bg);color:var(--pay-ink);border:1px solid var(--pay-line);padding:20px;border-radius:18px;
 width:min(480px,calc(100vw - 24px));max-width:calc(100vw - 24px);min-width:0;text-align:start;}
.fzb-wallet-dialog.fzb-mf-dialog[data-theme=dark]{--pay-bg:#202923;--pay-ink:#f3f5ef;--pay-muted:#c1cbbf;--pay-line:#455249;--pay-close:#2c3830;color-scheme:dark}
.fzb-mf-dialog .fzb-wallet-header{padding:0 0 12px;gap:16px}
.fzb-mf-dialog .fzb-wallet-header h2{color:var(--pay-ink);font-size:20px!important;line-height:1.4}
.fzb-mf-dialog .fzb-wallet-close{background:var(--pay-close);border-color:var(--pay-line);color:var(--pay-ink);width:40px;height:40px;font-size:28px}
.fzb-mf-dialog .fzb-wallet-close:focus-visible{outline-color:var(--pay-ink)}
.fzb-mf-dialog .fzb-wallet-status{margin:0 0 16px;color:var(--pay-muted);font-size:14px;line-height:1.6;overflow-wrap:anywhere}
.fzb-mf-dialog .fzb-mf-surface{box-sizing:border-box;background:#fff;color:#24332d;color-scheme:light;
 padding:16px;border:1px solid #dfe4df;border-radius:14px;width:100%;min-width:0;overflow:hidden}
.fzb-mf-dialog .fzb-mf-surface iframe{display:block;width:100%;max-width:100%;border:0;color-scheme:light}
.fzb-mf-dialog .fzb-mf-actions .fza-text{color:var(--pay-ink)}
@media(max-width:380px){.fzb-wallet-dialog.fzb-mf-dialog{padding:16px}.fzb-mf-dialog .fzb-mf-surface{padding:12px}}

/* Deliberate result card, with one clear next action and no ambiguous success states. */
.fz-account .fza-body:has(>.fzb-payment-result){display:flex;align-items:flex-start;justify-content:center;padding:32px 20px!important}
.fz-account .fzb-payment-result{box-sizing:border-box;width:100%;max-width:440px;margin:auto 0;padding:32px 24px 24px;border:1px solid var(--a-line);border-radius:28px;background:var(--a-surface);text-align:center;box-shadow:0 16px 50px -32px #14271d40}
.fz-account .fzb-payment-icon{display:grid;place-items:center;width:76px;height:76px;margin:0 auto 24px;border-radius:50%;border:1px solid var(--a-line);background:var(--a-soft);color:var(--a-ink)}
.fz-account .fzb-payment-icon svg{width:40px;height:40px}
.fz-account .fzb-payment-result[data-payment-state=success] .fzb-payment-icon,.fz-account .fzb-payment-result[data-payment-state=restored] .fzb-payment-icon{background:#e8f2e8;color:#345e45;border-color:#cbdccb}
.fz-account .fzb-payment-result[data-payment-state=error] .fzb-payment-icon{background:#fff1e5;color:#9b552b;border-color:#efdbc9}
.fz-account[data-theme=dark] .fzb-payment-result[data-payment-state=success] .fzb-payment-icon,.fz-account[data-theme=dark] .fzb-payment-result[data-payment-state=restored] .fzb-payment-icon{background:#294135;color:#d1ecd6;border-color:#486451}
.fz-account[data-theme=dark] .fzb-payment-result[data-payment-state=error] .fzb-payment-icon{background:#44352a;color:#ffcda5;border-color:#6b4e39}
.fz-account .fzb-payment-title{margin:0 0 12px!important;padding:0!important;font-size:27px!important;line-height:1.25!important;font-weight:650!important;letter-spacing:-.5px;color:var(--a-ink);overflow-wrap:anywhere}
.fz-account .fzb-payment-result .fza-payment-message{margin:0!important;font-size:15px!important;line-height:1.7!important;color:var(--a-muted);overflow-wrap:anywhere}
.fz-account .fzb-payment-actions{display:grid;gap:10px;margin-top:28px}
.fz-account .fzb-payment-actions button{box-sizing:border-box;display:block;width:100%;min-height:50px!important;margin:0!important;padding:12px 16px!important;border-radius:15px!important;font-size:15px!important;line-height:1.5!important;text-align:center!important;text-decoration:none!important;font-weight:600!important}
.fz-account .fzb-payment-actions .fzb-payment-primary{background:var(--a-accent)!important;color:var(--a-bg)!important;border:1px solid transparent!important}
.fz-account .fzb-payment-actions .fzb-payment-secondary{border:1px solid var(--a-line)!important;background:transparent!important;color:var(--a-ink)!important}
.fz-account .fzb-payment-actions .fzb-payment-tertiary{color:var(--a-muted)!important;background:none!important;border:0!important;font-weight:400!important}
.fz-account .fzb-payment-actions button:focus-visible{outline:2px solid var(--a-accent);outline-offset:3px}
.fz-account .fzb-payment-actions button:disabled{opacity:.55;cursor:default}
@media(max-width:360px){.fz-account .fzb-payment-result{padding:28px 18px 18px}.fz-account .fzb-payment-title{font-size:24px!important}}

/* FINDZIA_PACKS_DESIGN=1.1.0: one clear choice per card. */
.fz-account:has(.fzb-plans){width:min(960px,calc(100vw - 40px))}
.fz-account .fzb-credit-actions{display:grid;gap:8px}.fzb-credit-actions .fza-text{justify-self:center}
.fz-account .fzb-plans-intro{margin:0 0 26px;text-align:start}
.fz-account .fzb-plans-intro h2{margin:0;font-size:28px;font-weight:650;line-height:1.25;text-wrap:balance;letter-spacing:-.6px;color:var(--a-ink)}
.fz-account .fzb-plans-intro .fzb-plan-promises{display:flex;gap:8px 18px;flex-wrap:wrap;margin:10px 0 0;font-size:14px;line-height:1.5;color:var(--a-muted)}
.fzb-plan-promises span::before{content:'✓';display:inline-block;margin-inline-end:6px;color:var(--a-accent);font-weight:650}
.fz-account .fzb-plans{display:grid!important;grid-template-columns:1fr!important;gap:20px}
.fz-account .fzb-plan{position:relative;display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:18px;padding:22px!important;border:1px solid var(--a-line);border-radius:20px!important;background:var(--a-surface)!important;box-shadow:none}
.fz-account .fzb-plan-featured{border-color:var(--a-accent);background:var(--a-soft)!important;box-shadow:inset 0 0 0 1px var(--a-accent)}
.fzb-plan-badge{position:absolute;inset-inline-start:20px;top:-11px;max-width:calc(100% - 40px);padding:2px 10px;border-radius:99px;background:var(--a-accent);color:var(--a-bg);font-size:12px;font-weight:600;line-height:1.5}
.fzb-plan-main,.fzb-plan-name{min-width:0}.fz-account .fzb-plan h3{display:flex;flex-direction:column;gap:3px;margin:0!important;line-height:1.25;letter-spacing:normal}
.fzb-plan-count{font-size:42px;font-weight:650;line-height:1.05;letter-spacing:-1.5px;font-variant-numeric:tabular-nums}
.fzb-plan-label{font-size:15px;font-weight:500;line-height:1.4;color:var(--a-muted)}
.fzb-plan-footer{min-width:0}
.fz-account .fzb-plan-features{grid-column:1/-1;list-style:none;margin:0;padding:14px 0 0;border-top:1px solid var(--a-line);display:grid;gap:7px;text-align:start}
.fz-account .fzb-plan-features li{position:relative;margin:0;padding-inline-start:17px;font-size:12px;font-weight:400;line-height:1.55;color:var(--a-muted);overflow-wrap:anywhere}
.fz-account .fzb-plan-features li::before{content:"✓";position:absolute;inset-inline-start:0;color:var(--a-accent);font-size:11px;font-weight:600}
.fz-account .fzb-plan .fzb-plan-buy{display:flex;align-items:center;justify-content:center;gap:12px;width:132px;min-height:56px;margin:0!important;padding:13px 14px;border:1px solid var(--a-line);background:var(--a-soft);color:var(--a-ink);border-radius:14px;font-size:15px;font-weight:600;line-height:1.4;white-space:normal}
.fzb-plan-button-price{font-size:23px;font-weight:650;line-height:1.2;letter-spacing:-.5px;font-variant-numeric:tabular-nums}
.fz-account .fzb-plan-buy svg{width:18px;height:18px;flex:none}.fz-account[dir=rtl] .fzb-plan-buy svg{transform:rotate(180deg)}
.fz-account .fzb-plan-featured .fzb-plan-buy{background:var(--a-accent);color:var(--a-bg);border-color:transparent}
.fz-account .fzb-plan .fzb-plan-buy[aria-busy=true]{opacity:1;cursor:progress;background:var(--a-accent);color:var(--a-bg);font-size:13px;gap:5px}
.fzb-plans-details{text-align:center;margin-top:18px;color:var(--a-muted)}.fzb-plans-details p{font-size:13px;line-height:1.6;margin:0;text-wrap:balance}
.fzb-wallet-dialog{--pay-bg:#fff;--pay-ink:#24332d;--pay-muted:#647267;--pay-line:#dfe4df;--pay-accent:#354e3f;background:var(--pay-bg);color:var(--pay-ink)}
.fzb-wallet-dialog[data-theme=dark]{--pay-bg:#202923;--pay-ink:#f3f5ef;--pay-muted:#bdc8bf;--pay-line:#455249;--pay-accent:#b8cbaa;background:var(--pay-bg);color:var(--pay-ink);color-scheme:dark}
.fzb-wallet-dialog .fzb-wallet-close{background:var(--pay-bg);color:var(--pay-ink);border-color:var(--pay-line)}
.fzb-wallet-dialog .fzb-wallet-summary span,.fzb-wallet-dialog .fzb-wallet-status{color:var(--pay-muted)}.fzb-wallet-dialog .fzb-checkout-totals{border-color:var(--pay-line)}
.fzb-wallet-dialog[data-paddle-wallet][open]{height:fit-content;max-height:calc(100svh - 32px);overflow:auto;padding:20px}
.fzb-wallet-dialog[data-paddle-wallet]>.fzb-wallet-frame{flex:0 0 auto;min-height:240px;overflow:visible}
.fzb-wallet-dialog[data-paddle-wallet]>.fzb-wallet-status[hidden]{display:none!important}
.fzb-wallet-dialog .fzb-card-method{display:flex;align-items:center;justify-content:center;gap:9px;width:100%;box-sizing:border-box;min-height:46px;margin:10px 0 0!important;padding:10px 16px;border:1px solid var(--pay-accent);border-radius:10px;background:transparent;color:var(--pay-ink);text-decoration:none;font-size:15px;font-weight:550}
.fzb-card-icon{position:relative;display:inline-block;width:19px;height:13px;border:1.6px solid currentColor;border-radius:2px}.fzb-card-icon::before{content:'';position:absolute;top:3px;left:0;right:0;border-top:2px solid currentColor}
@keyframes fzb-pay-spin{to{transform:rotate(360deg)}}

@media(min-width:601px){.fz-account:has(.fzb-plans){height:fit-content;max-height:calc(100dvh - 48px)}}
@media(min-width:800px){.fz-account .fzb-plans{grid-template-columns:repeat(3,minmax(0,1fr))!important;gap:18px}.fz-account .fzb-plan{grid-template-columns:1fr;gap:28px;padding:32px 24px 24px!important;text-align:center}.fz-account .fzb-plan h3{gap:8px}.fzb-plan-count{font-size:56px}.fzb-plan-label{font-size:16px}.fz-account .fzb-plan .fzb-plan-buy{width:100%;min-height:58px}.fzb-plan-button-price{font-size:25px}.fz-account .fzb-plans-intro{text-align:center;margin:8px 0 36px}.fz-account .fzb-plan-promises{justify-content:center}.fz-account .fzb-plans-intro h2{font-size:34px}}
@media(max-width:600px){.fz-account:has(.fzb-plans){width:100%}.fz-account .fza-body:has(.fzb-plans){padding:24px 18px!important}.fz-account .fzb-plan{padding:22px 20px!important}}
@media(max-width:360px){.fz-account .fzb-plans-intro h2{font-size:26px}.fz-account .fzb-plan{padding:22px 16px!important;gap:12px}.fz-account .fzb-plan .fzb-plan-buy{width:122px;gap:8px;padding-inline:12px}.fzb-wallet-dialog[data-paddle-wallet][open]{padding:4px}}

/* 156.7.59 — immediate, subtle press feedback; no artificial payment delay. */
.fz-account .fzb-plan{cursor:pointer;touch-action:manipulation;transition:border-color 120ms ease,box-shadow 140ms ease}
.fz-account .fzb-plan[data-checkout-selected=true]{border-color:var(--a-accent);box-shadow:0 0 0 2px color-mix(in srgb,var(--a-accent) 18%,transparent)}
.fz-account .fzb-plan .fzb-plan-buy{transition:scale 100ms ease,background-color 120ms ease}
.fz-account .fzb-plan .fzb-plan-buy:focus-visible{outline-color:var(--a-accent)}
@media(prefers-reduced-motion:no-preference){
 .fz-account .fzb-plan:has(.fzb-plan-buy:not(:disabled)){transition:scale 100ms ease,border-color 120ms ease,box-shadow 140ms ease}
 .fz-account .fzb-plan:has(.fzb-plan-buy:not(:disabled)):active{scale:.985;border-color:var(--a-accent)}
 .fz-account .fzb-plan .fzb-plan-buy:not(:disabled):active{scale:.97}
}
@media(prefers-reduced-motion:reduce){.fz-account .fzb-plan,.fz-account .fzb-plan .fzb-plan-buy{transition:none}}

/* 156.7.63: a single compact surface. The provider owns its complete frame height. */
.fzb-wallet-dialog[data-paddle-wallet]{width:min(440px,calc(100vw - 24px));max-width:calc(100vw - 24px);min-width:0;box-sizing:border-box;padding:22px;border:1px solid var(--pay-line);border-radius:26px;box-shadow:0 24px 90px -28px #0008;text-align:start;transform-origin:50% 70%;color-scheme:light}
.fzb-wallet-dialog[data-paddle-wallet][data-theme=dark]{color-scheme:dark;box-shadow:0 28px 100px -24px #000c}
.fzb-wallet-dialog[data-paddle-wallet][open]{display:flex;flex-direction:column;height:fit-content;min-height:0;max-height:calc(100dvh - 32px);overflow:auto;padding:22px;gap:0}
.fzb-wallet-dialog[data-paddle-wallet][data-checkout-state=loading]{display:flex;flex-direction:column;position:fixed;inset:0;margin:auto;height:fit-content;opacity:0;pointer-events:none;z-index:-1}
.fzb-wallet-dialog[data-paddle-wallet]::backdrop{background:#0b191b59;backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);animation:fzb-backdrop-in 260ms ease both}
.fzb-wallet-dialog[data-paddle-wallet][data-checkout-state=closing]::backdrop{animation:fzb-backdrop-out 180ms ease both}
.fzb-wallet-dialog[data-paddle-wallet]>.fzb-wallet-header{padding:0;margin:0 0 22px;gap:12px}
.fzb-wallet-dialog[data-paddle-wallet] .fzb-wallet-header h2{font-size:18px!important;line-height:1.4;letter-spacing:-.3px;font-weight:600}
.fzb-wallet-dialog[data-paddle-wallet] .fzb-wallet-close{width:36px;height:36px;min-width:36px;min-height:36px;border:0;background:color-mix(in srgb,var(--pay-ink) 6%,var(--pay-bg));font-size:25px}
.fzb-wallet-dialog[data-paddle-wallet]>.fzb-wallet-summary{display:grid;grid-template-columns:1fr auto;gap:3px 12px;margin:0 0 18px;padding:0}
.fzb-wallet-dialog[data-paddle-wallet] .fzb-wallet-summary strong{font-size:22px;line-height:1.3;font-weight:650;letter-spacing:-.5px}
.fzb-wallet-dialog[data-paddle-wallet] .fzb-wallet-summary span{font-size:12px;grid-row:2}
.fzb-wallet-dialog[data-paddle-wallet] .fzb-wallet-currency{grid-column:2;grid-row:1 / 3;align-self:center;color:var(--pay-muted);font-size:10px;letter-spacing:.7px;padding:4px 7px;border:1px solid var(--pay-line);border-radius:6px}
.fzb-wallet-dialog[data-paddle-wallet]>.fzb-checkout-totals{gap:4px;margin:0 0 16px;padding:0 0 16px}
.fzb-wallet-dialog[data-paddle-wallet] .fzb-checkout-total{font-size:12px;line-height:1.6;color:var(--pay-muted)}
.fzb-wallet-dialog[data-paddle-wallet] .fzb-checkout-total:last-of-type{font-size:17px;font-weight:650;color:var(--pay-ink);margin-top:5px}
.fzb-wallet-dialog[data-paddle-wallet]>.fzb-wallet-frame{position:relative;isolation:isolate;flex:0 0 auto;min-height:0;min-width:0;width:100%;overflow:visible;background:var(--pay-bg);color-scheme:inherit}
.fzb-wallet-dialog[data-paddle-wallet]>.fzb-wallet-frame iframe{display:block;max-width:100%;border:0;background:var(--pay-bg);color-scheme:normal}
body:has(.fzb-wallet-dialog[data-paddle-wallet])>.paddle-loader{visibility:hidden!important;pointer-events:none!important}
.fzb-wallet-dialog[data-paddle-wallet]>.fzb-wallet-frame>.paddle-loader{position:absolute!important;inset:0!important;width:100%!important;height:100%!important;margin:0!important;padding:0!important;box-sizing:border-box;max-width:100%;max-height:100%;overflow:hidden;border-radius:10px;background:color-mix(in srgb,var(--pay-bg) 92%,transparent)!important;z-index:2!important}
.fzb-wallet-dialog[data-paddle-wallet]>.fzb-card-method{flex:0 0 auto;min-height:44px;margin:10px 0 0!important;padding:10px 14px;border-color:var(--pay-line);border-radius:12px;font-size:13px;background:color-mix(in srgb,var(--pay-ink) 3%,var(--pay-bg))}
.fzb-wallet-dialog[data-paddle-wallet]>.fzb-wallet-status:not([hidden]){margin:0 0 12px;font-size:12px}
.fzb-plan-buy[aria-busy=true]::after{content:'';display:inline-block;box-sizing:border-box;width:12px;height:12px;margin-inline-start:8px;border:1.5px solid currentColor;border-inline-end-color:transparent;border-radius:50%;vertical-align:-1px;animation:fzb-pay-spin .8s linear infinite}
@keyframes fzb-backdrop-in{from{background:#0b191b00;backdrop-filter:blur(0);-webkit-backdrop-filter:blur(0)}to{background:#0b191b59;backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px)}}
@keyframes fzb-backdrop-out{from{background:#0b191b59;backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px)}to{background:#0b191b00;backdrop-filter:blur(0);-webkit-backdrop-filter:blur(0)}}
@media(max-width:380px){.fzb-wallet-dialog[data-paddle-wallet],.fzb-wallet-dialog[data-paddle-wallet][open]{width:calc(100vw - 16px);max-width:calc(100vw - 16px);padding:14px;border-radius:22px}}
@media(max-width:343px){.fzb-wallet-dialog[data-paddle-wallet],.fzb-wallet-dialog[data-paddle-wallet][open]{width:100vw;max-width:100vw;padding:3px;border-radius:18px}.fzb-wallet-dialog[data-paddle-wallet]>.fzb-wallet-header,.fzb-wallet-dialog[data-paddle-wallet]>.fzb-wallet-summary,.fzb-wallet-dialog[data-paddle-wallet]>.fzb-checkout-totals{margin-inline:10px}}
@media(prefers-reduced-motion:reduce){.fzb-wallet-dialog[data-paddle-wallet]::backdrop,.fzb-plan-buy[aria-busy=true]::after{animation:none}}
`;document.head.append(style);
  const scan=()=>document.querySelectorAll('.fz-home').forEach(mount);scan();
  const timer=setInterval(scan,100);setTimeout(()=>clearInterval(timer),15000);
  document.addEventListener('shopify:section:load',scan);
})();

