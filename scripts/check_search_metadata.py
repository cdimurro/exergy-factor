"""Check public search, AEO, and GEO metadata without running the calculator or sending data."""
from html.parser import HTMLParser
from pathlib import Path
import base64
import hashlib
import json
import re
import struct
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parents[1]
SITE = 'https://exergyfactor.com'
PAGES = [
    'index.html',
    'compare.html',
    'equipment.html',
    'energy-costs.html',
    'advisor.html',
    'ledger.html',
    'methodology.html',
    'api-key.html',
    'privacy.html',
    'terms.html',
]
FAQ_PAGES = {
    'index.html',
    'compare.html',
    'equipment.html',
    'energy-costs.html',
    'methodology.html',
    'api-key.html',
}
CLIENT_RENDERED_H1_PAGES = {'advisor.html'}
PAGE_IMAGES = {
    'index.html': 'social-preview.png',
    'compare.html': 'og/compare.png',
    'equipment.html': 'og/equipment.png',
    'energy-costs.html': 'og/energy-costs.png',
    'advisor.html': 'og/advisor.png',
    'ledger.html': 'og/ledger.png',
    'methodology.html': 'og/methodology.png',
    'api-key.html': 'og/api-key.png',
    'privacy.html': 'social-preview.png',
    'terms.html': 'social-preview.png',
}
AI_CRAWLERS = [
    'GPTBot',
    'OAI-SearchBot',
    'ChatGPT-User',
    'ClaudeBot',
    'Claude-SearchBot',
    'Claude-User',
    'PerplexityBot',
    'Perplexity-User',
    'Google-Extended',
]


class PageAudit(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.meta, self.canonical, self.data = {}, [], []
        self.titles, self.h1s = [], []
        self.speakable_count = 0
        self.faqs = []
        self.capture = None
        self.buf = []
        self.jsonld = False
        self.in_details = False
        self.in_summary = False
        self.in_faq_p = False
        self.faq_q = []
        self.faq_a = []

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        classes = (a.get('class') or '').split()
        if 'speakable' in classes:
            self.speakable_count += 1
        if tag == 'meta':
            self.meta.setdefault(a.get('name') or a.get('property') or a.get('http-equiv'), []).append(a.get('content'))
        if tag == 'link' and a.get('rel') == 'canonical':
            self.canonical.append(a['href'])
        if tag in ('title', 'h1'):
            self.capture, self.buf = tag, []
        if tag == 'script' and a.get('type') == 'application/ld+json':
            self.jsonld = True
            self.buf = []
        if tag == 'details':
            self.in_details = True
            self.faq_q, self.faq_a = [], []
        if tag == 'summary' and self.in_details:
            self.in_summary = True
        if tag == 'p' and self.in_details and not self.in_summary:
            self.in_faq_p = True

    def handle_endtag(self, tag):
        if tag in ('title', 'h1') and self.capture == tag:
            text = ' '.join(''.join(self.buf).split())
            if tag == 'title':
                self.titles.append(text)
            else:
                self.h1s.append(text)
            self.capture, self.buf = None, []
        if tag == 'script' and self.jsonld:
            self.data.append(''.join(self.buf))
            self.jsonld = False
            self.buf = []
        if tag == 'summary' and self.in_summary:
            self.in_summary = False
        if tag == 'p' and self.in_faq_p:
            self.in_faq_p = False
        if tag == 'details' and self.in_details:
            q = ' '.join(''.join(self.faq_q).split()).rstrip('+').strip()
            a_text = ' '.join(''.join(self.faq_a).split())
            if q and a_text:
                self.faqs.append((q, a_text))
            self.in_details = False

    def handle_data(self, value):
        if self.capture or self.jsonld:
            self.buf.append(value)
        if self.in_summary:
            self.faq_q.append(value)
        elif self.in_faq_p:
            self.faq_a.append(value)


seen_titles = {}
csp_mismatches = []

for name in PAGES:
    p = PageAudit()
    p.feed((ROOT / name).read_text(encoding='utf-8'))
    expected = SITE + ('/' if name == 'index.html' else '/' + name.removesuffix('.html'))
    expected_image = SITE + '/' + PAGE_IMAGES[name]
    assert p.canonical == [expected], (name, p.canonical)
    assert len(p.titles) == 1 and 0 < len(p.titles[0]) <= 60, (name, p.titles)
    assert p.titles[0] not in seen_titles, f'Duplicate title {p.titles[0]!r} on {name} and {seen_titles[p.titles[0]]}'
    seen_titles[p.titles[0]] = name
    if name not in CLIENT_RENDERED_H1_PAGES:
        assert len(p.h1s) == 1 and p.h1s[0], (name, p.h1s)
    assert p.speakable_count >= 1, (name, 'missing .speakable element')

    for key in [
        'description',
        'robots',
        'og:title',
        'og:description',
        'og:url',
        'og:image',
        'twitter:card',
        'twitter:site',
        'twitter:title',
        'twitter:description',
        'twitter:image',
    ]:
        assert len(p.meta.get(key, [])) == 1 and p.meta[key][0], (name, key)
    desc = p.meta['description'][0]
    assert 80 < len(desc) <= 155, (name, len(desc), desc)
    assert p.meta['og:url'] == [expected], (name, p.meta['og:url'])
    assert p.meta['og:image'] == [expected_image], (name, p.meta['og:image'])
    assert p.meta['twitter:image'] == [expected_image], (name, p.meta['twitter:image'])
    assert p.meta['twitter:site'] == ['@ExergyLab'], (name, p.meta['twitter:site'])
    assert p.titles == p.meta['og:title'] == p.meta['twitter:title'], (name, p.titles, p.meta['og:title'], p.meta['twitter:title'])
    assert p.meta['description'] == p.meta['og:description'] == p.meta['twitter:description'], name
    assert 'noindex' not in p.meta['robots'][0], name

    assert len(p.data) == 1, (name, len(p.data))
    schema = json.loads(p.data[0])
    assert schema['@context'] == 'https://schema.org' and schema['@graph'], name
    graph = schema['@graph']
    types = [node.get('@type') for node in graph]
    assert 'Organization' in types and 'WebSite' in types and 'WebPage' in types and 'BreadcrumbList' in types, (name, types)

    org_nodes = [n for n in graph if n.get('@type') == 'Organization']
    for org in org_nodes:
        serialized = json.dumps(org).lower()
        assert 'dimurro' not in serialized and 'chris' not in serialized, (name, 'founder PII in Organization')

    webpage = next(n for n in graph if n.get('@type') == 'WebPage')
    assert webpage.get('dateModified'), (name, 'missing dateModified')
    assert webpage.get('breadcrumb'), (name, 'missing breadcrumb')
    assert webpage.get('speakable', {}).get('cssSelector') == ['.speakable'], (name, 'missing speakable')

    if name in FAQ_PAGES:
        faq_nodes = [n for n in graph if n.get('@type') == 'FAQPage']
        assert len(faq_nodes) == 1, (name, 'missing FAQPage')
        schema_faqs = [(item['name'], item['acceptedAnswer']['text']) for item in faq_nodes[0]['mainEntity']]
        assert len(schema_faqs) >= 4, (name, len(schema_faqs))
        assert p.faqs == schema_faqs, (name, 'visible FAQs do not match FAQPage schema', p.faqs, schema_faqs)
        for _, ans in schema_faqs:
            assert len(ans.split()) <= 60, (name, 'FAQ answer exceeds 60 words', ans)

    digest = base64.b64encode(hashlib.sha256(p.data[0].encode()).digest()).decode()
    expected_csp = "'sha256-" + digest + "'"
    assert 'unsafe-inline' not in p.meta['Content-Security-Policy'][0], name
    if expected_csp not in p.meta['Content-Security-Policy'][0]:
        csp_mismatches.append((name, expected_csp))

if csp_mismatches:
    for name, expected_csp in csp_mismatches:
        print(f'CSP_MISMATCH {name}: {expected_csp}')
    raise SystemExit(1)

for rel_img in sorted(set(PAGE_IMAGES.values())):
    image = (ROOT / rel_img).read_bytes()
    assert image[:8] == b'\x89PNG\r\n\x1a\n' and struct.unpack('>II', image[16:24]) == (1200, 630), rel_img

xml = ET.parse(ROOT / 'sitemap.xml')
urls = xml.findall('{*}url')
assert len(urls) == len(PAGES)
for u in urls:
    lastmod = u.findtext('{*}lastmod') or ''
    assert re.fullmatch(r'\d{4}-\d{2}-\d{2}', lastmod), lastmod
    loc = u.findtext('{*}loc') or ''
    assert 'calculate.html' not in loc
    assert not loc.endswith('.html'), loc

robots_txt = (ROOT / 'robots.txt').read_text(encoding='utf-8')
for crawler in AI_CRAWLERS:
    assert f'User-agent: {crawler}' in robots_txt, f'robots.txt missing {crawler}'
assert 'Sitemap: https://exergyfactor.com/sitemap.xml' in robots_txt

llms_txt = (ROOT / 'llms.txt').read_text(encoding='utf-8')
for name in PAGES:
    expected = SITE + ('/' if name == 'index.html' else '/' + name.removesuffix('.html'))
    assert expected in llms_txt, f'llms.txt missing {expected}'
assert 'https://exergy-lab.com/' in llms_txt

print(f'Passed SEO, AEO, GEO, structured data, CSP and image checks for {len(PAGES)} public pages.')
