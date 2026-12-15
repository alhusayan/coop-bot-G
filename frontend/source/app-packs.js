// The catalog comes from the server. Remember the visual choice separately
// from the checkout intent, which only an explicit confirmation may create.
;(() => {
  const web = window.FindziaWeb ??= {};
  const choices = new WeakMap();
  // A sign-in redirect replaces the document. This short-lived preference
  // never starts or resumes a payment and contains no account information.
  const preference = 'findzia-pack-before-login';
  function takePreference() {
    try {
      const choice = JSON.parse(sessionStorage.getItem(preference));
      sessionStorage.removeItem(preference);
      if (choice && choice.until > Date.now()) return choice.id;
    } catch {}
  }
  const money = new Intl.NumberFormat('en-US', {style:'currency', currency:'USD'});
  const node = (tag, css, text) => {
    const el = document.createElement(tag);
    el.className = css;
    if (text != null) el.textContent = text;
    return el;
  };
  web.packs = (body, {root, account, tr, plans, blocked, working, sandbox, submit, retry}, inline) => {
    const offers = plans.filter(p => p.interval === 'once' && Number.isFinite(p.amount_cents) && p.amount_cents > 0);
    if (inline) {
      body.replaceChildren();
      if (!offers.length) return false;
    }
    const ui = node('section','fz-pack-ui');
    ui.dataset.noI18n = '';
    const title = tr('Credit packs','باقات الرصيد');
    if (!inline) {
      const heading = body.closest?.('.fz-account')?.querySelector('.fza-header h2');
      if (heading) heading.textContent = title;
      else ui.append(node('h2','',title));
    }
    const rows = node('div','app-pack-list');
    rows.setAttribute('role','group');
    rows.setAttribute('aria-label',title);
    const footer = node('div','app-pack-footer');
    const confirm = node('button','app-pack-confirm');
    confirm.type = 'button';
    confirm.setAttribute('aria-live','polite');
    const buttons = new Map();
    const available = offers.filter(p => !blocked(p.id));
    const lowest = available.reduce((a,b) => !a || b.amount_cents < a.amount_cents ? b : a, null);
    const rate = p => p.amount_cents / p.credits;
    const best = available.find(p => available.length > 1 && p.credits > 0 &&
      available.every(q => p === q || (q.credits > 0 && rate(p) < rate(q))));
    const intent = root.fzBilling?.selectedPlan?.();
    const saved = choices.get(root);
    const returned = account.member() && available.length ? takePreference() : null;
    const preferred = working() && intent ? intent : returned || saved?.id || intent;
    let selected = available.find(p => p.id === preferred) || lowest;
    if (selected) choices.set(root,{id:selected.id, help:saved?.help});
    const price = plan => money.format(plan.amount_cents / 100);
    function update() {
      const busy = !!working();
      ui.dataset.busy = String(busy);
      for (const [plan, row] of buttons) {
        // Block a second submission without muting the chosen card.
        row.disabled = !!blocked(plan.id);
        row.setAttribute('aria-disabled',String(busy || row.disabled));
        row.setAttribute('aria-pressed',String(plan === selected));
      }
      confirm.disabled = busy || !selected;
      confirm.setAttribute('aria-busy',String(busy));
      const label = busy ? tr('Preparing payment…','نجهّز الدفع…') :
        !selected ? tr('Unavailable','غير متاحة') :
        account.member() ? tr('Continue to payment','المتابعة للدفع') : tr('Sign in to pay','سجّل الدخول للدفع');
      confirm.textContent = label + (selected ? ' · \u2068' + price(selected) + '\u2069' : '');
      confirm.setAttribute('aria-label',confirm.textContent);
      if (selected) confirm.dataset.planBuy = selected.id;
    }
    confirm.refreshPackState = update;
    for (const plan of offers) {
      const row = node('button','app-pack-row');
      row.type = 'button';
      const tick = node('span','app-pack-check','✓');
      tick.setAttribute('aria-hidden','true');
      const label = node('span','app-pack-text');
      const name = node('strong','',plan.name);
      name.dir = 'auto';
      const count = Number(plan.credits).toLocaleString(root.dataset.lang || 'en');
      const credits = tr('{count} credits','{count} رصيد').replace('{count}',count);
      label.append(name,node('span','',credits));
      const value = node('span','app-pack-price');
      value.append(node('bdi','',blocked(plan.id) ? tr('Unavailable','غير متاحة') : price(plan)));
      if (plan === best) value.append(node('small','app-pack-value',tr('Best Value','أفضل قيمة')));
      row.append(tick,label,value);
      row.addEventListener('click',() => {
        if (working() || blocked(plan.id)) return;
        selected = plan;
        choices.set(root,{id:plan.id,help:help.open});
        update();
      });
      buttons.set(plan,row);
      rows.append(row);
    }
    confirm.addEventListener('click',() => {
      if (!selected || working() || blocked(selected.id) || confirm.disabled) return;
      if (inline) inline.onChoose?.();
      if (!account.member()) {
        try {sessionStorage.setItem(preference,JSON.stringify({id:selected.id,until:Date.now()+600000}));} catch {}
        return account.open('signin');
      }
      if (inline) account.open('plans');
      submit(selected.id);
    });
    ui.append(rows);
    if (!available.length) {
      const reload = node('button','app-pack-retry',tr('Reload prices','تحديث الأسعار'));
      reload.type = 'button';
      reload.addEventListener('click',retry);
      ui.append(reload);
    }
    const help = node('details','app-pack-help');
    help.open = !!saved?.help;
    help.addEventListener('toggle',() => {
      if (help.isConnected && selected) choices.set(root,{id:selected.id,help:help.open});
    });
    help.append(node('summary','',tr('Purchase help','مساعدة بخصوص الشراء')),
      node('p','',tr('1 design = 1 credit. 1 product search = 2 credits.','التصميم برصيد واحد. البحث عن منتج برصيدين.')),
      node('p','',tr('Prices in USD. Tax calculated at checkout.','الأسعار بالدولار الأمريكي. تُحسب الضريبة عند الدفع.')));
    if (sandbox) footer.append(node('p','',tr('Test mode. No real payment is collected.','وضع التجربة، بدون تحصيل مبلغ حقيقي.')));
    footer.append(confirm,node('p','',tr('Paid credits never expire. No subscriptions or auto-renewal.','الرصيد المدفوع لا ينتهي. بدون اشتراك أو تجديد تلقائي.')));
    ui.append(footer,help);
    update();
    body.append(ui);
    return true;
  };
})();
