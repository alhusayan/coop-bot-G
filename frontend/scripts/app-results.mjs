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
  change('const groups=Gr(rows),active=', 'const groups=appPresenter()?.groups(rows,n,tr())??Gr(rows),active=');
  change("head.querySelector('h3').textContent=Ir()[group.id]", "head.querySelector('h3').textContent=group.label||Ir()[group.id]");
  change('  desired.push(card);',`  if(appPresenter()){
    appPresenter().card(card,row,hr(row),group.id,tr(),appPriceConfirmed(row)&&appPictureConfirmed(row));
  }
  desired.push(card);`);
  const end='for(const node of Array.from(b.children))if(!sections.has(node)&&node!==note)node.remove();';
  change(end, end+`
  const presenter=appPresenter();
  if(presenter)presenter.paint({root:e,body:b,groups,market:n,lang:tr(),query:K,layout:E,generation:B,busy:ee||Kt,review:appReview(B,n,tr())});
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
  change(bridgeReady,bridgeReady+'window.FindziaWeb?.shopping?.prepare(e,b);');
  return home;
}
