import asyncio
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
import unittest
from unittest.mock import AsyncMock, patch

from fastapi import FastAPI
from fastapi.testclient import TestClient

from findzia_discover import install
from findzia_market_language import MarketLanguage, card_title, checked, locale, translated_card


class MarketLanguageTests(unittest.IsolatedAsyncioTestCase):
    async def test_intent_and_fallback(self):
        language = MarketLanguage()
        language.key = 'test'
        language._generate = AsyncMock(return_value={'query':'Sony WH-1000XM5 headphones'})
        self.assertEqual(await language.interpret('كرسي بحر', 'KW', ''), 'beach chair')
        language._generate.assert_not_awaited()
        self.assertEqual(await language.interpret('casque Sony WH-1000XM5', 'FR', ''),
                         'Sony WH-1000XM5 headphones')
        language._generate.side_effect = asyncio.TimeoutError
        self.assertEqual(await language.interpret('赤い靴', 'JP', ''), '赤い靴')
        self.assertEqual(checked('iPhone ١٥', 'iPhone 16', 100), 'iPhone ١٥')
        self.assertEqual(checked('X200', 'Y200', 100), 'X200')
        self.assertEqual(checked('size ٤٠', 'taille 40', 100), 'taille 40')

    async def test_selected_target_and_partial_batch(self):
        language = MarketLanguage()
        language.key = 'test'
        language._generate = AsyncMock(return_value={'0':'Beach chair', '1':'Size 99', '9':'extra'})
        rows = [dict(title='كرسي بحر', price=9, currency='KWD', url='https://example.org/item'),
                dict(title='قياس 42'), dict(title='كرسي بحر')]
        await language.titles(rows, 'en-US')
        self.assertEqual(language._generate.await_args_list[0].args[1],
                         {'target':'en-us','titles':{'0':'كرسي بحر','1':'قياس 42'}})
        self.assertEqual(language._generate.await_args.args[1],
                         {'target':'en-us','titles':{'1':'قياس 42'}})
        self.assertEqual(rows[0], dict(title='كرسي بحر', price=9, currency='KWD',
                                      url='https://example.org/item', display_title='Beach chair'))
        self.assertNotIn('display_title', rows[1])
        self.assertEqual(rows[2]['display_title'], 'Beach chair')
        self.assertEqual(locale('zh-Hant-TW'), 'zh-hant-tw')
        self.assertFalse(locale('ar; ignore this'))

    def test_structured_dimensions_stay_in_context(self):
        title = 'Monofilament Fishing Gill Net 60mm Mesh Size 4ft height 3finger mesh'
        self.assertEqual(translated_card(title, None, 'ar'),
                         'شبكة صيد خيشومية أحادية الخيط، فتحاتها 60 مم (3 أصابع) وارتفاعها 4 أقدام')
        self.assertEqual(translated_card(title + ' Blue', None, 'ar'), title + ' Blue')
        self.assertEqual(translated_card(title, None, 'es'), title)

    def test_localized_counts_and_fishing_terms(self):
        self.assertEqual(translated_card('Fishing Net FN001', 'شبكة من Insta-Net FN001', 'ar'),
                         'Fishing Net FN001')
        self.assertEqual(translated_card('Fishing Net FN001', 'شبكة صيد FN001', 'ar'), 'شبكة صيد FN001')
        self.assertEqual(translated_card('Net', 'شبكة تليسكופية', 'ar'), 'Net')
        self.assertEqual(translated_card('Net — Quantity: 1 Piece', 'شبكة، قطعة واحدة', 'ar'),
                         'شبكة، قطعة واحدة')
        title = 'Landing Net 10ft — Quantity: 1 Piece'
        self.assertEqual(translated_card(title, 'شبكة هبوط بطول 10 أقدم', 'ar'),
                         'شبكة لرفع الأسماك بطول 10 أقدام × 1')
        self.assertEqual(translated_card(title, 'Épuisette de 10 pieds × 1', 'fr'),
                         'Épuisette de 10 pieds × 1')
        self.assertEqual(translated_card(title, 'Épuisette de 11 pieds', 'fr'), title)
        self.assertEqual(translated_card(title, 'Épuisette', 'fr'), title)

    def test_measurements_are_not_model_numbers(self):
        for name, translated in [
            ('3-Layer Net 50m/100m', 'شبكة من 3 طبقات بطول 50 م أو 100 م'),
            ('SANLIKE 9-Stage 4-Fold', 'شبكة SANLIKE من 9 مراحل قابلة للطي 4 مرات'),
            ('Net 60mm 4ft 3finger', 'شبكة 60 مم بارتفاع 4 أقدام وفتحات 3 أصابع'),
            ('Net 3x3mm', 'شبكة بفتحات 3 × 3 مم'),
            ('Net 44-120cm', 'شبكة بطول 44 إلى 120 سم'),
            ('Net 75 ft Long/4"mesh', 'شبكة بطول 75 قدمًا وفتحات 4 بوصات'),
            ('MBLN 58cm 4.2/5.1/6m', 'شبكة MBLN بطول 58 سم، 4.2 أو 5.1 أو 6 م'),
            ('Net 1.8m/30m', 'شبكة 1.8 م × 30 م'),
        ]:
            with self.subTest(name=name):
                self.assertEqual(checked(name, translated, 400), translated)
        self.assertEqual(checked('Sony WH-1000XM5', 'سوني 1000-5', 400), 'Sony WH-1000XM5')
        self.assertEqual(checked('USB ZX-42', 'USB AB-42', 400), 'USB ZX-42')

    async def test_fishing_cards_keep_measurements_and_variants(self):
        repeated = 'Insta-Net — Insta-Net — Blue'
        self.assertEqual(card_title(repeated), 'Insta-Net — Blue')
        self.assertEqual(card_title('Net — Netting'), 'Net — Netting')
        original = 'Gill net 60mm mesh 4ft height'
        arabic = 'شبكة صيد خيشومية بفتحات ٦٠ مم وارتفاع ٤ أقدام'
        self.assertEqual(checked(original, arabic, 400), arabic)
        self.assertEqual(checked(original, arabic.replace('مم','سم'), 400), original)
        self.assertEqual(checked('Net ZX-42', 'شبكة ZX-43', 400), 'Net ZX-42')
        language = MarketLanguage()
        language.key = 'test'
        language._generate = AsyncMock(side_effect=[{'0': 'شبكة Insta-Net زرقاء'}, {'1': arabic}])
        rows = [dict(title=repeated), dict(title=original)]
        await language.titles(rows, 'ar')
        self.assertEqual(rows[1]['display_title'], arabic)
        self.assertEqual(rows[0]['title'], repeated)
        self.assertEqual(rows[0]['display_title'], 'شبكة Insta-Net زرقاء')
        self.assertEqual(language._generate.await_args.args[1]['titles'], {'1':original})

    async def test_retry_untranslated_ebay_cards_only(self):
        language = MarketLanguage()
        language.key = 'test'
        bundle = 'Set of three beauty products brand new'
        serum = 'Beauty of Joseon Calming Barrier Serum 30ml'
        rows = [dict(title=t, merchant='eBay') for t in [bundle, serum, 'Face oil']]
        language._generate = AsyncMock(side_effect=[
            {'0': bundle, '1': serum.replace('30ml', '30 ml'), '2': 'زيت للوجه'},
            {'0': 'مجموعة من ثلاثة منتجات تجميل جديدة', '1': 'سيروم مهدئ Beauty of Joseon'}])
        await language.titles(rows, 'ar-KW')
        self.assertEqual(language._generate.await_args.args[1]['titles'], {'0':bundle, '1':'Beauty of Joseon Calming Barrier Serum'})
        self.assertEqual([r['display_title'] for r in rows],
                         ['مجموعة من ثلاثة منتجات تجميل جديدة', 'سيروم مهدئ Beauty of Joseon، 30 مل', 'زيت للوجه'])

    async def test_arabic_sizes_on_retry(self):
        language = MarketLanguage()
        language.key = 'test'
        rows = [dict(title=t) for t in [
            'Eye Serum (1.01fl oz / 30ml)', '2pc Revive Eye Serum 50ml',
            'Serum 30ml | Green Tea + Panthenol | 1 drop', 'Discovery Kit 10ml x 4ea',
            '2 New Serums, 1.01 fl oz ea', 'Serum ZX-42 20ml',
            'Glow Serum 100ml/3.38 fl oz - EXP 06/28']]
        language._generate = AsyncMock(side_effect=[{}, {
            '0':'سيروم عين', '1':'سيروم عين', '2':'سيروم بالشاي الأخضر والبانثينول',
            '3':'مجموعة تجريبية', '4':'سيروم جديد × 2', '5':'سيروم ZX-43', '6':'سيروم إشراقة'}])
        await language.titles(rows, 'ar')
        self.assertEqual([r.get('display_title') for r in rows], [
            'سيروم عين، 1.01 أونصة سائلة، 30 مل', 'سيروم عين، 2 قطعة، 50 مل',
            'سيروم بالشاي الأخضر والبانثينول، 30 مل، 1 قطرة', 'مجموعة تجريبية، 10 مل، 4 قطع',
            'سيروم جديد × 2، 1.01 أونصة سائلة لكل قطعة', None,
            'سيروم إشراقة، 100 مل، 3.38 أونصة سائلة، تاريخ الانتهاء 06/28'])

    async def test_empty_result_retries_and_busy_batches_wait(self):
        language = MarketLanguage()
        language.key = 'test'
        language.slots = asyncio.Semaphore(1)
        attempts = set()

        async def generate(prompt, data, budget):
            await asyncio.sleep(0)
            if data['titles']['0'] not in attempts:
                attempts.add(data['titles']['0'])
                return {}
            return {k: t.replace('Serum', 'سيروم') for k, t in data['titles'].items()}

        language._generate = generate
        rows = [dict(title=f'Serum {i}') for i in range(24)]
        await language.titles(rows, 'ar')
        self.assertEqual([r['display_title'] for r in rows], [f'سيروم {i}' for i in range(24)])
        self.assertEqual(len(language.calls), 6)

    async def test_failed_batch_does_not_drop_other_titles(self):
        language = MarketLanguage()
        language.key = 'test'
        language._generate = AsyncMock(side_effect=[ValueError(), {str(i): f'كرسي {i+10}' for i in range(7)}, {}])
        rows = [dict(title=f'chair {i}') for i in range(17)]
        await language.titles(rows, 'ar-KW')
        self.assertNotIn('display_title', rows[0])
        self.assertEqual(rows[16]['display_title'], 'كرسي 16')


class MarketFlowTests(unittest.TestCase):
    def test_recent_title_batch(self):
        with TemporaryDirectory() as tmp, patch('findzia_discover.providers', return_value=[]):
            app = FastAPI()
            language = install(app, SimpleNamespace(path=Path(tmp)/'ads.db'), {'kw':'KWD'}, lambda x:x, None)
            language.key = 'test'
            language._generate = AsyncMock(return_value={'0':'حامل هاتف للسيارة','1':'حقيبة CAMP15'})
            with TestClient(app) as client:
                def post(titles):
                    return client.post('/api/listings/discover/titles', json=dict(lang='ar', titles=titles))
                for bad in [[], ['a']*7, ['a'*301], [1], ['https://example.org'], [' ']]:
                    self.assertEqual(post(bad).status_code, 400)
                self.assertEqual(post(['Car Phone Holder','CAMP15 Bag']).json()['titles'],
                                 ['حامل هاتف للسيارة','حقيبة CAMP15'])
                language._generate.assert_awaited_once()

    def test_request_bound_translation(self):
        with TemporaryDirectory() as tmp, patch('findzia_discover.providers', return_value=[]):
            app = FastAPI()
            language = install(app, SimpleNamespace(path=Path(tmp)/'ads.db'), {'kw':'KWD'}, lambda x:x, None)
            language.key = 'test'
            language._generate = AsyncMock(return_value={'0':'كرسي شاطئ'})
            row = dict(title='Beach chair', price=5, currency='KWD', merchant='Shop',
                       image='https://shop.example/image.jpg', url='https://shop.example/item')
            with TestClient(app) as client, patch('findzia_discover.offers', return_value=[row]):
                path = '/api/listings/discover'
                response = client.get(path+'/intent', params={'country':'KW','q':'كرسي البحر'})
                self.assertEqual(response.json(), {'query':'beach chair'})
                self.assertEqual(client.get(path+'/intent', params={'country':'KW','q':'a'*101}).status_code,422)
                params = dict(country='KW',q='beach chair',lang='en')
                result = client.get(path, params=dict(params,target='ar-KW')).json()['items'][0]
                self.assertEqual(result['display_title'], 'كرسي شاطئ')
                self.assertNotIn('display_title', row)
                self.assertNotIn('display_title', client.get(path, params=params).json()['items'][0])

    def test_local_alternate_respects_country_and_all_words(self):
        from findzia_listings import Listings
        from tests.test_marketplace_listings import local, product, yes, TestSender, PhoneChecks
        with TemporaryDirectory() as folder:
            db = Listings(str(Path(folder)/'ads.db'))
            db.initialize()
            sender = TestSender()
            checks = PhoneChecks(db.connect, sender, b'test-only')
            ad = local(product())
            receipt = checks.request('seller', ad['phone'], 'ar')
            checks.confirm('seller', ad['phone'], receipt['challenge'], sender.calls[-1][1])
            key = db.submit('seller', ad)['id']
            db.review_one(yes)
            db.translate_next(lambda ad, langs: {lang:dict(title='كرسي طعام' if lang=='ar' else 'Dining chair',
                description='Test description', area='Area') for lang in langs})
            card = dict(id=key, title='Dining chair')
            missing = []
            db.localized([card], 'ar', cards=True, missing_cards=missing)
            self.assertEqual(card['title'], 'كرسي طعام')
            self.assertEqual(missing, [])
            db.localized([card], 'fr', cards=True, missing_cards=missing)
            self.assertEqual(missing, [card])
            def matches(country, alternate):
                return [row['id'] for row in db.browse(country, 'chaise', alternate=alternate)['items']]
            self.assertEqual(matches('kw', 'dining chair'), [key])
            self.assertEqual(matches('kw', 'beach chair'), [])
            self.assertEqual(matches('us', 'dining chair'), [])
