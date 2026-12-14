// Price-only enrichment, shared by the results toolbar and piece results.
// The original storefront still owns the offer list, image audits and billing.
;(() => {
  const web = window.FindziaWeb ??= {};
  const key = value => {
    try {
      const url = new URL(value);
      if (!/^https?:$/.test(url.protocol) || url.username || url.password) return '';
      url.hash = '';
      return url.href;
    } catch { return ''; }
  };
  function confirmed(row) {
    if (!row || row.hidden || row.price_pending || row.price_unavailable ||
        row.in_stock === false || row.stock_status === 'out_of_stock' ||
        ['unavailable','loading','suspect','pending'].includes(row.price_status) ||
        ['suspect','pending','rejected','indexed'].includes(row.price_integrity_status)) return false;
    if (row.price_verified !== true && row.price_integrity_status !== 'verified') return false;
    if (['indexed_offer','google_shopping','social_post'].includes(row.price_source)) return false;
    const url = key(row.url);
    return !!url && (!row.price_source_url || key(row.price_source_url) === url);
  }
  // A price update cannot replace the product, ranking, location or signed media.
  function priceFields(item) {
    const patch = {};
    for (const [name,value] of Object.entries(item)) {
      if (/^price(?:_[a-z_]+)?$/.test(name) || ['currency','original_price','original_currency'].includes(name)) patch[name] = value;
    }
    return patch;
  }
  async function consume(response,receive) {
    if (!response.ok) throw Error('Price service unavailable');
    const line = raw => {
      if (!raw.trim()) return;
      let event;
      try {event = JSON.parse(raw);} catch {return;}
      if (event?.event === 'done') return true;
      receive(event);
    };
    if (!response.body?.getReader) {
      (await response.text()).split('\n').some(line);
      return;
    }
    const reader = response.body.getReader(), decoder = new TextDecoder();
    let buffer = '';
    try {
      for (;;) {
        const {value,done} = await reader.read();
        buffer += decoder.decode(value,{stream:!done});
        const lines = buffer.split('\n');
        buffer = lines.pop();
        if (lines.some(line)) return;
        if (done) {line(buffer);return;}
        if (buffer.length > 1000000) throw Error('Price event too large');
      }
    } finally {reader.releaseLock();}
  }
  function session(redraw) {
    let job, identity, failed = false;
    const tried = new Set();
    function reset() {
      job?.abort();
      job = null;
      tried.clear();
      failed = false;
    }
    function update(options,depth) {
      const {review,generation,market,lang} = options;
      const next = [generation,market,lang].join('|');
      if (identity !== next) {reset();identity = next;}
      if (depth !== 'thorough' || !review || !review.current()) {
        if (job) {job.abort();job = null;}
        failed = false;
        return;
      }
      if (job || failed || review.busy()) return;
      const pending = new Map();
      for (const row of review.rows()) {
        const url = key(row.url);
        if (!url || row.url.length > 4096 || tried.has(url) || pending.has(url)) continue;
        pending.set(url,{url:row.url,title:String(row.title || '').slice(0,500),store:String(row.store || '').slice(0,500)});
        if (pending.size === 50) break;
      }
      if (!pending.size) return;
      const controller = job = new AbortController();
      const timer = setTimeout(()=>controller.abort(),30000);
      const current = ()=>job === controller && review.current();
      function receive(event) {
        if (!current() || controller.signal.aborted || !['price','result','upsert','remove'].includes(event?.event)) return;
        const item = event.item, original = pending.get(key(item?.url || event.url));
        if (!original) return;
        if (event.event === 'remove' || item?.in_stock === false || item?.stock_status === 'out_of_stock') {
          review.apply(original.url,null);
        } else if (confirmed(item)) review.apply(original.url,priceFields(item));
      }
      (async () => {
        try {
          const response = await review.request([...pending.values()],controller.signal);
          if (!current() || controller.signal.aborted) return;
          await consume(response,receive);
          if (current() && !controller.signal.aborted) for (const url of pending.keys()) tried.add(url);
        } catch {if (current()) failed = true;}
        finally {
          clearTimeout(timer);
          if (current()) {
            if (controller.signal.aborted) failed = true;
            job = null;
            redraw();
          }
        }
      })();
    }
    return {update,reset,get checking(){return !!job;},get failed(){return failed;}};
  }
  web.offerChecks = {session,confirmed};
})();
