// Both the account screen and the inline out-of-credits sheet use the web catalog.
;(() => {
  const web = window.FindziaWeb ??= {};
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
    const ui = node('section', 'fz-pack-ui');
    ui.dataset.noI18n = '';
    const logo = node('div','app-pack-logo','Findz');
    logo.dir = 'ltr';
    logo.setAttribute('aria-hidden','true');
    logo.append(node('span','','ı'),'a');
    const title = node('h2','',tr('Credit packs','باقات الرصيد'));
    if (!inline) ui.append(logo, title);
    const rows = node('div','app-pack-list');
    rows.setAttribute('role','group');
    rows.setAttribute('aria-label',title.textContent);
    const footer = node('div','app-pack-footer');
    const confirm = node('button','app-pack-confirm');
    confirm.type = 'button';
    const buttons = new Map();
    let selected;
    function update() {
      for (const [plan, row] of buttons) {
        row.disabled = !!(working() || blocked(plan.id));
        row.setAttribute('aria-pressed',String(plan === selected));
      }
      confirm.disabled = !selected || buttons.get(selected).disabled;
      confirm.textContent = !selected ? tr('Choose a pack','اختر باقة') :
        !account.member() ? tr('Sign in to continue','سجّل الدخول للمتابعة') :
        tr('Buy for ','شراء بـ ') + '\u2068' + money.format(selected.amount_cents/100) + '\u2069';
      if (selected) confirm.dataset.planBuy = selected.id;
    }
    for (const plan of offers) {
      const row = node('button','app-pack-row');
      row.type = 'button';
      const label = node('span','app-pack-text');
      const name = node('strong','',plan.name);
      name.dir = 'auto';
      const count = Number(plan.credits).toLocaleString(root.dataset.lang === 'ar' ? 'ar' : 'en');
      const amount = node('span','',tr(count+' credits',count+' من الرصيد') + ' · ');
      amount.append(node('bdi','',blocked(plan.id) ? tr('Unavailable','غير متاحة') : money.format(plan.amount_cents/100)));
      label.append(name,amount);
      const tick = node('span','app-pack-check','✓');
      tick.setAttribute('aria-hidden','true');
      row.append(label,tick);
      row.addEventListener('click',() => {
        if (working() || blocked(plan.id)) return;
        selected = plan;
        update();
      });
      buttons.set(plan,row);
      rows.append(row);
    }
    confirm.addEventListener('click',() => {
      if (!selected || working() || blocked(selected.id) || confirm.disabled) return;
      if (inline) inline.onChoose?.();
      if (!account.member()) return account.open('signin');
      if (inline) account.open('plans');
      submit(selected.id);
    });
    ui.append(rows);
    if (!offers.length || offers.every(plan=>blocked(plan.id))) {
      const reload = node('button','app-pack-retry',tr('Reload prices','تحديث الأسعار'));
      reload.type = 'button';
      reload.addEventListener('click',retry);
      ui.append(reload);
    }
    const help = node('details','app-pack-help');
    help.append(node('summary','',tr('Purchase help','مساعدة بخصوص الشراء')),
      node('p','',tr('1 design = 1 credit. 1 product search = 2 credits.','التصميم برصيد واحد. البحث عن منتج برصيدين.')),
      node('p','',tr('Paid credits never expire. Prices in USD. Tax calculated at checkout.','الرصيد المدفوع لا ينتهي. الأسعار بالدولار الأمريكي. تُحسب الضريبة عند الدفع.')));
    if (sandbox) footer.append(node('p','',tr('Test mode. No real payment is collected.','وضع التجربة، بدون تحصيل مبلغ حقيقي.')));
    footer.append(confirm,node('p','',tr('One-time purchase · No automatic renewal','دفعة واحدة · بدون تجديد تلقائي')));
    ui.append(help,footer);
    update();
    body.append(ui);
    return true;
  };
})();
