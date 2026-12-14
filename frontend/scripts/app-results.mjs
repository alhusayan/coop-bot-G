// Supply each live row to the native-style presenter inside the storefront's
// existing closure. Keep ranking, validation, media slots and outbound links.
export function withAppResults(home) {
  function change(before, after) {
    if (home.split(before).length !== 2) throw Error('Check results integration: '+before);
    home = home.replace(before, () => after);
  }
  change('function fzPinnedGroups(rows){', `function appPresenter(){
    return ['ar','en'].includes(tr()) ? window.FindziaWeb?.shopping : undefined;
  }
  function fzPinnedGroups(rows){`);
  change('const groups=Gr(rows),active=', 'const groups=appPresenter()?.groups(rows,n,tr())??Gr(rows),active=');
  change("head.querySelector('h3').textContent=Ir()[group.id]", "head.querySelector('h3').textContent=group.label||Ir()[group.id]");
  change('  desired.push(card);',`  if(appPresenter()){
    appPresenter().card(card,row,hr(row),group.id,tr(),!!_r(row)&&ht(row));
  }
  desired.push(card);`);
  const end='for(const node of Array.from(b.children))if(!sections.has(node)&&node!==note)node.remove();';
  change(end, end+`
  const presenter=appPresenter();
  if(presenter)presenter.paint({root:e,body:b,groups,market:n,lang:tr(),query:K,generation:B,busy:ee||Kt});
  else window.FindziaWeb?.shopping?.clear(b);`);
  change('function fzPaintResults(){if(Ft(),!X){var e=tt();',
    'function fzPaintResults(){if(Ft(),!X){if(appPresenter()){E="grid";O="all";}var e=tt();if(!e.length)window.FindziaWeb?.shopping?.clear(b);');
  return home;
}
