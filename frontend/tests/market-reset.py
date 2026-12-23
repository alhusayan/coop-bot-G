"""Mobile marketplace regression. Run with Python Playwright and Chromium, no live APIs."""
import os
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

from playwright.sync_api import sync_playwright

src = Path(__file__).resolve().parents[1] / 'source'
branch = 'sports.padel.padel-racket-accessories.padel-racket-weights'


def code(name):
    return (src / name).read_text(encoding='utf-8')


def fixture():
    html = code('app-preview.html')
    html = html[html.index('<section id="market"'):html.index('<nav id="experience-nav"')]
    discover = code('app-discover.js')
    for key in ('topics', 'options'):
        discover = discover.replace('/* FINDZIA_DISCOVER_' + key.upper() + ' */ {}', code('discover-' + key + '.json'))
    return ('<!DOCTYPE html><meta charset=utf-8><meta name=viewport content="width=device-width">'
            '<style>[hidden]{display:none!important}</style>' + html + '<script>' +
            code('app-market.js') + '\n' + discover + '</script>')


def check(browser, lang, submit):
    page = browser.new_page(viewport={'width': 390, 'height': 780}, is_mobile=True, has_touch=True)
    page.set_default_timeout(3500)
    errors = []
    page.on('pageerror', lambda e: errors.append(e))
    page.route('**/*', lambda route: route.fulfill(content_type='text/html', body=fixture())
               if route.request.is_navigation_request() else route.abort())
    page.goto('https://findzia.test/marketplace?country=KW&branch=' + branch + '&filters=sport:wilson')
    page.evaluate("""lang=>{
      document.querySelector('#market').hidden=false;
      window.calls=[];window.saved=[];window.pending=[];
      window.FindziaDrawer={records:{market:(c,title,state)=>saved.push({title,...state})}};
      window.fetch=async(url,options)=>{
        const u=new URL(url), p=Object.fromEntries(u.searchParams);
        const kind=u.pathname.split('/').pop();
        calls.push({kind,...p});
        if((p.q==='Slow'&&kind==='intent')||(p.q==='Older'&&kind!=='intent'))await new Promise(resolve=>pending.push({resolve,signal:options.signal}));
        const title=p.q||p.topic||p.branch;
        const item={title,price:1,currency:'KWD',merchant:'Test',image:'https://test.invalid/image',
          url:'https://test.invalid/item',id:'1',has_photo:true,kind:'product'};
        return {ok:true,json:async()=>({query:p.q,items:title?[item]:[],groups:[]})};
      };
      window.marketView=FindziaMarket.mount({countries:['KW'],initialCountry:'KW',
        onCountry:country=>FindziaDiscover.show(lang,country,'KWD')});
      marketView.show(lang,'KW');
    }""", lang)
    page.wait_for_function('saved.length===1')
    assert page.evaluate('saved[0].filters') == 'sport:wilson'
    field = page.locator('#market-query')
    field.fill('Mac')
    assert not page.is_visible('.discover-panel')
    assert not page.is_visible('.discover-results')
    if submit == 'keyboard':
        field.press('Enter')
    elif submit == 'icon':
        page.tap('#market-submit')
    else:
        page.locator('#market-suggestions button').first.tap()
    page.wait_for_function("calls.some(x=>x.kind==='discover' && x.q==='Mac')")
    for req in page.evaluate("calls.filter(x=>x.q && x.q.startsWith('Mac'))"):
        assert not any(req.get(k) for k in ('branch','filters','topic','cursor')), req
    assert parse_qs(urlsplit(page.url).query) == {'country':['KW'],'q':['Mac']}, page.url
    assert page.evaluate('saved.at(-1)') == dict(title='Mac',q='Mac',filters='',branch='')
    assert not page.is_visible('.discover-panel')
    assert page.locator('.discover-results strong').all_text_contents() == ['Mac','Mac']
    field.fill('Older')
    field.press('Enter')
    page.wait_for_function('pending.length===2')
    field.fill('Slow')
    field.press('Enter')
    page.wait_for_function('pending.length===3')
    field.fill('سماعات')
    field.press('Enter')
    page.wait_for_function("saved.at(-1).q==='سماعات'")
    assert page.evaluate('pending.every(p=>p.signal.aborted)')
    page.evaluate('pending.forEach(p=>p.resolve())')
    page.wait_for_function("document.querySelector('.discover-results strong')?.textContent==='سماعات'")
    assert page.locator('.discover-results strong').all_text_contents() == ['سماعات','سماعات']
    field.fill('padel racket weights')
    page.locator('#market-suggestions button').nth(1).tap()
    page.wait_for_function("saved.at(-1).branch!==''")
    assert page.evaluate("saved.at(-1).branch") == branch
    assert field.input_value() == ''
    # A deliberate return to a saved category keeps the branch until new text is submitted.
    page.reload()
    page.evaluate('''lang=>{
      document.querySelector('#market').hidden=false;
      window.fetch=async()=>({ok:true,json:async()=>({items:[],groups:[]})});
      FindziaMarket.mount({countries:['KW'],initialCountry:'KW',
         onCountry:country=>FindziaDiscover.show(lang,country,'KWD')}).show(lang,'KW');
    }''',lang)
    assert page.is_visible('.discover-panel')
    field.fill('Mac')
    field.press('Enter')
    assert not page.is_visible('.discover-panel')
    assert parse_qs(urlsplit(page.url).query) == {'country':['KW'],'q':['Mac']}
    assert not errors, errors
    page.close()
    print(lang, submit, 'OK')


if __name__ == '__main__':
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_BIN'))
        for language in ('ar','en'):
            for method in ('keyboard','icon','suggestion'):
                check(browser, language, method)
        browser.close()
