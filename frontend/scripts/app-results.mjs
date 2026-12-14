// Integrate inside the storefront closure so scope, sorting, signed pictures,
// account authorization and stream lifetimes stay owned by the storefront.
export function withAppResults(home) {
  function change(before, after) {
    if (home.split(before).length !== 2) throw Error('Check results integration: '+before);
    home = home.replace(before, () => after);
  }
  change('function fzPinnedGroups(rows){', `function appPresenter(){
    return ['ar','en'].includes(tr()) ? window.FindziaWeb?.shopping : undefined;
  }
  let appRecord;
  function appRemember(generation,groups,scope,depth){
    try{
      const records=window.FindziaHubBridge?.records;
      if(!records?.enabled()||generation!==B||W?.archive||ee||Kt)return;
      if(appRecord?.generation!==B)appRecord={generation:B,id:'shop-'+Date.now()+'-'+B};
      const items=groups.flatMap(group=>group.slots||group.items).filter(row=>row && !fzAlternativePending(row) &&
        !fzEarlyPhotoPreview(row) && !['pending','rejected'].includes(row.photo_match_status) &&
        row.alternative_visual_status!=='rejected' && !!et(row)).map(row=>{
          const image=q.get(br(row));
          return {...row,_fzArrival:j[br(row)],image:image?.winner?.startsWith('https:')?image.winner:row.image,archivedChecked:appPriceConfirmed(row)&&appPictureConfirmed(row)};
        });
      records.save({id:appRecord.id,section:'shop',market:n,title:K||items[0]?.title||(tr()==='ar'?'بحث بالصورة':'Photo search'),
       photo:!!W?.image_base64||W?.kind==='photo',sort:I,layout:E,scope,depth,items});
    }catch{} // Storage errors must never affect the live result stream.
  }
  function appStoredRows(){
    const rows=U.filter(row=>!!et(row));
    if(I===W.archive.order)return rows;
    if(I==='price'||I==='price-desc')rows.sort((a,b)=>{
      const x=_r(a)?.value,y=_r(b)?.value;
      return x==null?(y==null?0:1):y==null?-1:(x-y)*(I==='price'?1:-1);
    });
    else if(I==='newest')rows.sort((a,b)=>(b._fzArrival??b.provider_order??0)-(a._fzArrival??a.provider_order??0));
    else rows.sort((a,b)=>(a.provider_order??a._fzArrival??0)-(b.provider_order??b._fzArrival??0));
    return rows;
  }
  function appReopen(row,active){
    if(ee||Kt||e.dataset.searchLaunching)return 'busy';
    if(!active()||row.section!=='shop'||!Array.isArray(row.items))return false;
    const items=row.items.filter(item=>item&&/^https:/.test(item.url)&&et(item));
    if(!items.length)return false;
    const photos=new Map(),archive={market:row.market||n,scope:row.scope,depth:row.depth,at:row.at,order:row.sort||'relevance'};
    for(const item of items){
      const key=br(item),winner=/^https:/.test(item.image)?item.image:'';
      const node=new Image();
      node.alt='';node.referrerPolicy='no-referrer';node.loading='lazy';
      node.onerror=()=>node.remove();
      if(winner)node.src=winner;
      photos.set(key,{item,key,winner,node,status:winner?'ready':'failed',urls:[],failed:new Set(),cancels:new Set()});
    }
    const query=row.title||items[0].title;
    const sort=['price','price-desc','newest'].includes(row.sort)?row.sort:'relevance';
    const layout=['list','cinema','grid'].includes(row.layout)?row.layout:E;
    fzResetResultSlots();
    e.fzRefineBridge.restore({view:{items,query,input:query,sort,layout,filter:'all',moreExhausted:true,
      lastSearch:{kind:'text',query,country:archive.market,archive}},photos,recommendation:null});
    Ue(false,false);Yt('fz:search-state');window.scrollTo({top:0,behavior:'instant'});
    return true;
  }
  function appPriceConfirmed(row) {
    return !!_r(row) && window.FindziaWeb.offerChecks.confirmed(row);
  }
  function appPictureConfirmed(row) {
    const image=q.get(br(row));
    return !!(image?.winner && image.node?.complete && image.node.naturalWidth>=8 &&
      !image.previewPicture && !image.previewAuditPending && !fzEarlyPhotoPreview(row) &&
      !['pending','rejected'].includes(row.photo_match_status) && row.alternative_visual_status!=='rejected');
  }
  function appReview(generation,market,lang) {
    const current=()=>generation===B && market===n && lang===tr();
    const eligible=row=>!row.hidden && !fzIsSocial(row) && row.source!=='findzia_listing' &&
      !row.social_id && !fzAlternativePending(row) && row.in_stock!==false && row.stock_status!=='out_of_stock' &&
      !['pending','rejected'].includes(row.photo_match_status) &&
      !['pending','suspect','rejected'].includes(row.price_integrity_status) &&
      row.alternative_visual_status!=='rejected' && !!et(row) && !!Ar(row.url) && !appPriceConfirmed(row);
    return {
      current, busy:()=>ee||Kt,
      rows:()=>U.filter(row=>eligible(row) && appPictureConfirmed(row)),
      request:(items,signal)=>fzPaidFetch(r.replace(/\\/$/,'')+'/api/prices/stream',{
        method:'POST',credentials:'omit',headers:{'Content-Type':'application/json','Accept':'application/x-ndjson'},
        body:JSON.stringify({items,country:market,lang}),signal
      }),
      apply(url,patch){
        if(!current())return;
        for(const row of U.filter(item=>item.url===url && eligible(item))){
          if(!patch){At(br(row));continue;}
          const amount=_r(patch);
          if(!amount || !Number.isFinite(amount.value) || amount.value<=0)continue;
          const update={...row};
          for(const name of Object.keys(update))if(/^price(?:_|$)/.test(name))delete update[name];
          Object.assign(update,patch,{price_pending:false,price_unavailable:false});
          update.price=patch.price || amount.currency+' '+amount.value;
          if(update.provider_passthrough){
            update.provider_price_text=update.price;
            delete update.provider_old_price;
          }
          if(appPriceConfirmed(update)){
            if(I==="price"||I==="price-desc")fzResetResultSlots();
            Ct(update);
          }
        }
      }
    };
  }
  function fzPinnedGroups(rows){`);
  change('function tt(){var fzRows=', 'function tt(){if(W?.archive)return appStoredRows();var fzRows=');
  change('const groups=Gr(rows),active=', 'const groups=appPresenter()?.groups(rows,W?.archive?.market||n,tr())??Gr(rows),active=');
  change("head.querySelector('h3').textContent=Ir()[group.id]", "head.querySelector('h3').textContent=group.label||Ir()[group.id]");
  change('  desired.push(card);',`  if(appPresenter()){
    appPresenter().card(card,row,hr(row),group.id,tr(),W?.archive?row.archivedChecked:appPriceConfirmed(row)&&appPictureConfirmed(row));
  }
  desired.push(card);`);
  const end='for(const node of Array.from(b.children))if(!sections.has(node)&&node!==note)node.remove();';
  change(end, end+`
  const presenter=appPresenter();
  if(presenter){
    const generation=B,archive=W?.archive;
    presenter.paint({root:e,body:b,groups,market:archive?.market||n,lang:tr(),query:K,layout:E,generation:B,busy:ee||Kt,archive,
      remember:archive?null:(scope,depth)=>appRemember(generation,groups,scope,depth),review:archive?null:appReview(B,n,tr())});
  }
  else window.FindziaWeb?.shopping?.clear(b);`);
  change('function fzPaintResults(){if(Ft(),!X){var e=tt();',
    'function fzPaintResults(){if(Ft(),!X){if(appPresenter())O="all";var e=tt();if(!e.length)window.FindziaWeb?.shopping?.clear(b);');
  // Preserve the storefront layout preference and menu. The three modes
  // share keyed product cards, so switching never restarts the search.
  change('if("cinema"===E)return function(e){delete b.dataset.stableLayout',
    'if(!appPresenter()&&"cinema"===E)return function(e){delete b.dataset.stableLayout');
  change("const layout=E==='list'?'list':'grid',groups=fzPinnedGroups(rows);",
    "const layout=!appPresenter()&&E==='list'?'list':'grid',groups=fzPinnedGroups(rows);");
  change("function fzFitCinema(){if(E!=='cinema')return;",
    "function fzFitCinema(){if(appPresenter()||E!=='cinema')return;");
  const bridgeReady='e.fzRefineBridge.revealSearchResults=fzCommitSearchView;';
  change(bridgeReady,bridgeReady+`window.FindziaWeb?.shopping?.prepare(e,b);
    if(window.FindziaWeb&&document.documentElement.dataset.hubProject==='shop')window.FindziaWeb.reopen=appReopen;`);
  return home;
}
