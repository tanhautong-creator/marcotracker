#!/usr/bin/env python3
"""Daily data refresh for the Macro Tracker site.

Fetches public data and rewrites the JSON files in data/. Each source is
fetched on its own: if one fails, its old file is kept and the failure is
recorded in data/status.json, which the page shows.

Sources
  Equity indexes  Yahoo Finance chart API (CSI 300 from Eastmoney)
  US yields, OAS  FRED (St. Louis Fed) fredgraph.csv
  Euro yields     ECB Data Portal, AAA govt yield curve
  UK yields       Bank of England database (nominal par yields)
  JGB yields      Japan Ministry of Finance JGB curve CSV
  Headlines       Google News RSS search (links go to each publisher)
"""
import csv, html, io, json, os, re, statistics, sys, time, traceback
import urllib.request, urllib.parse
import xml.etree.ElementTree as ET
from datetime import date, datetime, timedelta, timezone
from email.utils import parsedate_to_datetime

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, 'data')
UA = ('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 '
      '(KHTML, like Gecko) Chrome/131.0 Safari/537.36')
NOW = datetime.now(timezone.utc)
CACHE = {}
STATUS = {'run_at': NOW.strftime('%Y-%m-%dT%H:%M:%SZ'), 'sources': {}}


def get(url, tries=3, accept='*/*', ua=None, headers=None):
    last = None
    for i in range(tries):
        try:
            h = {'User-Agent': ua or UA, 'Accept': accept, 'Accept-Language': 'en-US,en;q=0.9'}
            h.update(headers or {})
            req = urllib.request.Request(url, headers=h)
            with urllib.request.urlopen(req, timeout=30) as r:
                return r.read()
        except Exception as e:  # noqa: BLE001
            last = e
            time.sleep(3 * (i + 1))
    raise RuntimeError(f'{url}: {last}')


def load(name, default=None):
    try:
        with open(os.path.join(DATA, name), encoding='utf-8') as f:
            return json.load(f)
    except Exception:  # noqa: BLE001
        return default


def save(name, obj):
    with open(os.path.join(DATA, name), 'w', encoding='utf-8') as f:
        json.dump(obj, f, ensure_ascii=False, indent=1)
        f.write('\n')


def ok(src, detail=''):
    STATUS['sources'][src] = {'ok': True, 'detail': detail}


def fail(src, err):
    STATUS['sources'][src] = {'ok': False, 'detail': str(err)[:300]}
    print(f'[warn] {src}: {err}', file=sys.stderr)


# ---------- date helpers ----------
def d(s):
    return date.fromisoformat(s)


def minus_months(x, n):
    y, m = x.year, x.month - n
    while m <= 0:
        m += 12
        y -= 1
    import calendar
    return date(y, m, min(x.day, calendar.monthrange(y, m)[1]))


def on_or_before(series, target):
    """series: sorted list of (date, value). Last point with date <= target."""
    best = None
    for dt, v in series:
        if dt <= target:
            best = (dt, v)
        else:
            break
    return best


# ---------- equity indexes ----------
INDEXES = [
    # key, name, market, currency, group, feed label, fetcher, symbol
    ('spx', 'S&P 500', 'US', 'USD', 'Americas', 'Yahoo ^GSPC', 'yahoo', '^GSPC'),
    ('csi', 'CSI 300', 'China', 'CNY', 'Asia', 'Eastmoney 000300', 'eastmoney', '1.000300'),
    ('hsi', 'Hang Seng', 'Hong Kong', 'HKD', 'Asia', 'Yahoo ^HSI', 'yahoo', '^HSI'),
    ('kospi', 'KOSPI', 'Korea', 'KRW', 'Asia', 'Yahoo ^KS11', 'yahoo', '^KS11'),
    ('nifty', 'NIFTY 50', 'India', 'INR', 'Asia', 'Yahoo ^NSEI', 'yahoo', '^NSEI'),
    ('sxxp', 'STOXX Europe 600', 'Europe', 'EUR', 'Europe', 'Yahoo ^STOXX', 'yahoo', '^STOXX'),
    ('sx5e', 'Euro Stoxx 50', 'Eurozone', 'EUR', 'Europe', 'Yahoo ^STOXX50E', 'yahoo', '^STOXX50E'),
    ('dax', 'DAX', 'Germany', 'EUR', 'Europe', 'Yahoo ^GDAXI', 'yahoo', '^GDAXI'),
    ('ftse', 'FTSE 100', 'UK', 'GBP', 'Europe', 'Yahoo ^FTSE', 'yahoo', '^FTSE'),
    ('cac', 'CAC 40', 'France', 'EUR', 'Europe', 'Yahoo ^FCHI', 'yahoo', '^FCHI'),
    ('eem', 'MSCI Emerging Markets (EEM ETF)', 'EM proxy', 'USD', 'Emerging markets', 'Yahoo EEM', 'yahoo', 'EEM'),
]


def yahoo_series(sym):
    q = urllib.parse.quote(sym)
    last = None
    for host in ('query1', 'query2'):
        try:
            raw = get(f'https://{host}.finance.yahoo.com/v8/finance/chart/{q}?range=2y&interval=1d&includePrePost=false')
            j = json.loads(raw)['chart']['result'][0]
            break
        except Exception as e:  # noqa: BLE001
            last = e
    else:
        raise RuntimeError(last)
    meta = j['meta']
    off = meta.get('gmtoffset', 0)
    closes = j['indicators']['quote'][0]['close']
    out = {}
    for ts, c in zip(j['timestamp'], closes):
        if c is None:
            continue
        dt = datetime.fromtimestamp(ts + off, tz=timezone.utc).date()
        out[dt] = round(c, 2)
    # Yahoo's daily bars sometimes lag a session behind its own last quote: add the finished session from meta
    rmt, rmp = meta.get('regularMarketTime'), meta.get('regularMarketPrice')
    if rmt and rmp:
        rd = datetime.fromtimestamp(rmt + off, tz=timezone.utc).date()
        if out and rd > max(out):
            out[rd] = round(rmp, 2)
    s = sorted(out.items())
    # drop a bar for a session that is still trading (only matters on manual runs)
    reg = (meta.get('currentTradingPeriod') or {}).get('regular') or {}
    now = NOW.timestamp()
    if reg and reg.get('start', 0) <= now < reg.get('end', 0) and s:
        today_local = datetime.fromtimestamp(now + off, tz=timezone.utc).date()
        if s[-1][0] == today_local:
            s = s[:-1]
    return s


FEED_OVERRIDE = {}


def eastmoney_series(secid):
    """CSI 300 daily closes: Eastmoney first, Tencent quotes as a fallback."""
    beg = (NOW.date() - timedelta(days=800))
    errs = []
    rows = []
    try:
        url = ('https://push2his.eastmoney.com/api/qt/stock/kline/get?secid=' + secid +
               '&ut=fa5fd1943c7b386f172d6893dbfba10b&fields1=f1&fields2=f51,f53&klt=101&fqt=0&beg=' +
               beg.strftime('%Y%m%d') + '&end=20500101')
        j = json.loads(get(url, tries=4, headers={'Referer': 'https://quote.eastmoney.com/'}))
        rows = [(d(k.split(',')[0]), round(float(k.split(',')[1]), 2)) for k in j['data']['klines']]
    except Exception as e:  # noqa: BLE001
        errs.append(f'Eastmoney: {e}')
        try:
            code = ('sh' if secid.startswith('1.') else 'sz') + secid.split('.')[1]
            url = f'https://web.ifzq.gtimg.cn/appstock/app/fqkline/get?param={code},day,{beg.isoformat()},,640,'
            j = json.loads(get(url, headers={'Referer': 'https://gu.qq.com/'}))
            k = j['data'][code]
            rows = [(d(x[0]), round(float(x[2]), 2)) for x in (k.get('day') or k.get('qfqday') or [])]
            STATUS.setdefault('notes', []).append('CSI 300 from Tencent quotes (Eastmoney unavailable)')
            FEED_OVERRIDE[secid] = 'Tencent sh000300'
        except Exception as e2:  # noqa: BLE001
            errs.append(f'Tencent: {e2}')
            raise RuntimeError('; '.join(errs))
    rows.sort()
    # Shanghai closes 07:00 UTC; drop today's bar if run before then
    cn_now = NOW + timedelta(hours=8)
    if rows and rows[-1][0] == cn_now.date() and cn_now.hour < 15:
        rows = rows[:-1]
    return rows


def index_row(i, spec, s):
    key, name, market, ccy, group, feed, _, _ = spec
    last_dt, close = s[-1]
    r = dict(key=key, order=i, index=name, market=market, currency=ccy, group=group, feed=feed,
             as_of=last_dt.isoformat(), close=close)
    prev = s[-2]
    r['base_1d'], r['base_1d_date'] = prev[1], prev[0].isoformat()
    for p, tgt in (('1w', last_dt - timedelta(days=7)), ('1m', minus_months(last_dt, 1)),
                   ('3m', minus_months(last_dt, 3)), ('6m', minus_months(last_dt, 6))):
        b = on_or_before(s, tgt)
        r['base_' + p], r['base_' + p + '_date'] = (b[1], b[0].isoformat()) if b else (None, None)
    b = on_or_before(s, date(last_dt.year - 1, 12, 31))
    r['base_ytd'], r['base_ytd_date'] = (b[1], b[0].isoformat()) if b else (None, None)
    b = on_or_before(s, minus_months(last_dt, 12))
    r['base_1y'], r['base_1y_date'] = (b[1], b[0].isoformat()) if b else (None, None)
    return r


def fill_gaps(s, old_pts, key):
    """Yahoo sometimes drops a recent daily bar (e.g. one session missing between two others). Put back any
    session from the last 3 weeks that we saved on an earlier run, so 1D/1W always compare with the right close."""
    if not s or not old_pts:
        return s
    have = {dt for dt, _ in s}
    lo = s[-1][0] - timedelta(days=21)
    add = [(d(x), c) for x, c in old_pts if lo <= d(x) < s[-1][0] and d(x) not in have]
    if add:
        STATUS.setdefault('notes', []).append(f"{key}: restored {', '.join(x.isoformat() for x, _ in add)} close(s) missing from the feed")
        s = sorted(s + add)
    return s


def update_indexes():
    old = {r['key']: r for r in (load('indexes.json', {}) or {}).get('rows', [])}
    old_hist = load('index_hist.json', {}) or {}
    hist = {}
    rows = []
    for i, spec in enumerate(INDEXES):
        key, fetcher, sym = spec[0], spec[6], spec[7]
        try:
            s = yahoo_series(sym) if fetcher == 'yahoo' else eastmoney_series(sym)
            s = fill_gaps(s, old_hist.get('series', {}).get(key), key)
            if len(s) < 200:
                raise RuntimeError(f'only {len(s)} daily closes returned')
            r = index_row(i, spec, s)
            r['feed'] = FEED_OVERRIDE.get(sym, r['feed'])
            o = old.get(key)
            if o and o.get('as_of', '') > r['as_of']:
                raise RuntimeError(f"feed returned older data ({r['as_of']}) than stored ({o['as_of']})")
            rows.append(r)
            cut = s[-1][0] - timedelta(days=366)
            hist[key] = [[dt.isoformat(), c] for dt, c in s if dt >= cut]
            ok('index:' + key, f"{r['feed']} close {r['close']} on {r['as_of']}")
        except Exception as e:  # noqa: BLE001
            fail('index:' + key, e)
            if key in old:
                o = dict(old[key]); o['order'] = i; o['stale'] = True
                rows.append(o)
            if key in old_hist.get('series', {}):
                hist[key] = old_hist['series'][key]
    if rows:
        save('indexes.json', {'rows': rows, 'updated': STATUS['run_at']})
    if hist:
        save('index_hist.json', {'series': hist, 'updated': STATUS['run_at'],
                                 'note': 'Daily closes over the last year, same feeds as indexes.json'})


# ---------- thematic trackers ----------
# key, name, region, symbols, currency, what the tracker is (shown on the page), news query
THEMES = [
    # ---- United States
    ('us_semis', 'US Semis (AI Chips)', 'United States', 'AI & Tech', ['^SOX'], 'USD',
     'PHLX Semiconductor Index (^SOX), the 30 largest US-listed chip companies', '"semiconductor stocks" OR "chip stocks" OR Nvidia'),
    ('us_tech', 'US Big Tech', 'United States', 'AI & Tech', ['^NDX'], 'USD',
     'Nasdaq-100 index (^NDX)', '"Nasdaq 100" OR "megacap tech" OR "Magnificent Seven"'),
    ('us_soft', 'US Software & AI', 'United States', 'AI & Tech', ['IGV'], 'USD',
     'iShares Expanded Tech-Software Sector ETF (IGV), price in USD', '"software stocks" OR "software sector" AI'),
    ('us_bank', 'US Banks', 'United States', 'Banks', ['^BKX'], 'USD',
     'KBW Nasdaq Bank Index (^BKX), 24 large US banks', '"bank stocks" OR "US banks" OR JPMorgan OR "Wells Fargo" OR "Bank of America"'),
    ('us_disc', 'US Consumer Discretionary', 'United States', 'Consumer', ['XLY'], 'USD',
     'Consumer Discretionary Select Sector SPDR ETF (XLY), the S&P 500 consumer discretionary sector', '"consumer discretionary" OR "retail stocks" OR "consumer spending" US'),
    ('us_stap', 'US Consumer Staples', 'United States', 'Consumer', ['XLP'], 'USD',
     'Consumer Staples Select Sector SPDR ETF (XLP), the S&P 500 consumer staples sector', '"consumer staples" OR Walmart OR Procter OR "Coca-Cola" stocks'),
    ('us_ind', 'US Industrials', 'United States', 'Industrials', ['XLI'], 'USD',
     'Industrial Select Sector SPDR ETF (XLI), the S&P 500 industrials sector', '"industrial stocks" OR "industrials sector" OR "S&P 500 industrials"'),
    ('us_hc', 'US Hospitals & Care', 'United States', 'Healthcare', ['IHF'], 'USD',
     'iShares US Healthcare Providers ETF (IHF): hospitals, health insurers and care providers', '"hospital stocks" OR "health insurers" OR UnitedHealth OR "HCA Healthcare"'),
    ('us_esg', 'US ESG Leaders', 'United States', 'ESG & Clean Energy', ['ESGU'], 'USD',
     'iShares ESG Aware MSCI USA ETF (ESGU), US large caps tilted to higher MSCI ESG ratings', '"ESG investing" OR "ESG funds" OR "sustainable investing"'),
    # ---- China
    ('cn_tech', 'China Internet & AI', 'China', 'AI & Tech', ['KWEB'], 'USD',
     'KraneShares CSI China Internet ETF (KWEB), price in USD', '"Chinese tech stocks" OR "China tech stocks" OR Alibaba OR Tencent OR "Hang Seng Tech"'),
    ('cn_cons', 'China Consumer', 'China', 'Consumer', ['CHIQ'], 'USD',
     'Global X MSCI China Consumer Discretionary ETF (CHIQ), price in USD', '"China consumer" OR "Chinese consumers" OR "China retail sales" OR "China consumption"'),
    ('cn_bank', 'China Big Banks', 'China', 'Banks', ['1398.HK', '0939.HK', '3988.HK', '1288.HK'], 'HKD',
     'Equal-weight basket of the Big Four state banks\' Hong Kong shares: ICBC, CCB, Bank of China, Agricultural Bank (HKD), rebased to 100',
     '"Chinese banks" OR "China banks" OR ICBC OR "Bank of China" OR "net interest margin" China'),
    # ---- India
    ('in_it', 'India IT', 'India', 'AI & Tech', ['^CNXIT'], 'INR',
     'Nifty IT index (^CNXIT)', '"Nifty IT" OR Infosys OR TCS OR "IT stocks" India'),
    ('in_bank', 'India Banks', 'India', 'Banks', ['^NSEBANK'], 'INR',
     'Nifty Bank index (^NSEBANK)', '"Nifty Bank" OR "bank stocks" India OR HDFC Bank'),
    ('in_cons', 'India Consumer', 'India', 'Consumer', ['^CNXFMCG'], 'INR',
     'Nifty FMCG index (^CNXFMCG), fast-moving consumer goods', '"Nifty FMCG" OR "FMCG stocks" OR "consumer stocks" India'),
    ('in_pharma', 'India Pharma', 'India', 'Healthcare', ['^CNXPHARMA'], 'INR',
     'Nifty Pharma index (^CNXPHARMA)', '"Nifty Pharma" OR "pharma stocks" India OR "hospital stocks" India'),
    # ---- Japan
    ('jp_ai', 'Japan Chips & AI', 'Japan', 'AI & Tech', ['8035.T', '6857.T', '6146.T', '9984.T'], 'JPY',
     'Equal-weight basket of Tokyo Electron, Advantest, Disco and SoftBank Group (JPY), rebased to 100',
     '"Tokyo Electron" OR Advantest OR "SoftBank Group" OR "Japan chip stocks" OR Nikkei tech'),
    ('jp_bank', 'Japan Megabanks', 'Japan', 'Banks', ['8306.T', '8316.T', '8411.T'], 'JPY',
     'Equal-weight basket of MUFG, SMFG and Mizuho (JPY), rebased to 100', 'MUFG OR Mizuho OR "Sumitomo Mitsui" OR "Japanese banks" OR "Japan bank stocks"'),
    # ---- Korea & Taiwan
    ('kr_chips', 'Korea AI Memory', 'Korea & Taiwan', 'AI & Tech', ['005930.KS', '000660.KS'], 'KRW',
     'Equal-weight basket of Samsung Electronics and SK hynix (KRW), rebased to 100; together about a third of the KOSPI',
     'Samsung Electronics OR "SK hynix" OR "memory chips" OR HBM'),
    ('tw_ai', 'Taiwan AI Supply Chain', 'Korea & Taiwan', 'AI & Tech', ['2330.TW', '2317.TW', '2454.TW', '2382.TW'], 'TWD',
     'Equal-weight basket of TSMC, Hon Hai (Foxconn), MediaTek and Quanta (TWD), rebased to 100',
     'TSMC OR Foxconn OR "Hon Hai" OR MediaTek OR "Quanta Computer" OR "Taiwan stocks"'),
    # ---- ASEAN
    ('sg_bank', 'Singapore Banks', 'ASEAN', 'Banks', ['D05.SI', 'O39.SI', 'U11.SI'], 'SGD',
     'Equal-weight basket of DBS, OCBC and UOB (SGD), rebased to 100', 'DBS OR OCBC OR UOB OR "Singapore banks"'),
    ('asean', 'ASEAN Equities', 'ASEAN', 'Broad Market', ['ASEA'], 'USD',
     'Global X FTSE Southeast Asia ETF (ASEA), large caps in Singapore, Indonesia, Malaysia, Thailand and the Philippines, price in USD',
     '"Southeast Asian stocks" OR "ASEAN stocks" OR "Southeast Asia markets"'),
    # ---- Europe
    ('eu_bank', 'Europe Banks', 'Europe', 'Banks', ['EUFN'], 'USD',
     'iShares MSCI Europe Financials ETF (EUFN), price in USD', '"European banks" OR "euro zone banks" stocks'),
    ('eu_lux', 'Europe Luxury', 'Europe', 'Consumer', ['MC.PA', 'RMS.PA', 'CFR.SW', 'KER.PA', 'MONC.MI'], 'Local',
     'Equal-weight basket of LVMH, Hermès, Richemont, Kering and Moncler (local-currency prices), rebased to 100; no free luxury index exists',
     '"luxury stocks" OR LVMH OR Hermes OR Kering OR Richemont'),
    ('eu_def', 'Europe Defence', 'Europe', 'Industrials', ['EUAD'], 'USD',
     'Select STOXX Europe Aerospace & Defense ETF (EUAD), price in USD', '"European defence stocks" OR "European defense stocks" OR Rheinmetall OR "BAE Systems" OR Thales OR Leonardo OR Saab'),
    # ---- Global
    ('gl_clean', 'Global Clean Energy', 'Global', 'ESG & Clean Energy', ['ICLN'], 'USD',
     'iShares Global Clean Energy ETF (ICLN), price in USD', '"clean energy stocks" OR "renewable energy stocks" OR "solar stocks" OR "wind power" stocks'),
]


def basket(series_list):
    """Equal-weight basket of several daily series, each rebased to 100 on the first common date."""
    start = max(s[0][0] for s in series_list)
    maps = [dict(s) for s in series_list]
    dates = sorted(set().union(*[set(d_ for d_ in m if d_ >= start) for m in maps]))
    last = [None] * len(maps)
    base = [on_or_before(s, start)[1] for s in series_list]
    out = []
    for dt in dates:
        for i, m in enumerate(maps):
            if dt in m:
                last[i] = m[dt]
        if all(v is not None for v in last):
            out.append((dt, round(sum(v / b * 100 for v, b in zip(last, base)) / len(last), 2)))
    return out


def update_themes():
    old = {r['key']: r for r in (load('themes.json', {}) or {}).get('rows', [])}
    old_hist = (load('theme_hist.json', {}) or {}).get('series', {})
    rows, hist = [], {}
    for i, (key, name, region, cat, syms, ccy, what, _) in enumerate(THEMES):
        try:
            parts = [yahoo_series(sym) for sym in syms]
            for sym, p in zip(syms, parts):
                if len(p) < 200:
                    raise RuntimeError(f'{sym}: only {len(p)} daily closes')
            members = None
            if len(parts) == 1:
                s = fill_gaps(parts[0], old_hist.get(key), key)
            else:
                cutp = [[x for x in p if x[0] >= p[-1][0] - timedelta(days=760)] for p in parts]
                s = basket(cutp)
                s = fill_gaps(s, old_hist.get(key), key)
                start = max(p[0][0] for p in cutp)
                # per-stock last close and rebasing price, so the page can reprice the basket from live quotes
                members = []
                for sym, p in zip(syms, cutp):
                    lc = on_or_before(p, s[-1][0])
                    members.append({'sym': sym, 'close': lc[1], 'date': lc[0].isoformat(), 'base': on_or_before(p, start)[1]})
            spec = (key, name, region, ccy, region, ' + '.join(syms), None, None)
            r = index_row(i, spec, s)
            if key in old and old[key].get('as_of', '') > r['as_of'] and not old[key].get('stale'):
                raise RuntimeError(f"feed returned older data ({r['as_of']}) than stored ({old[key]['as_of']})")
            r.update(name=name, region=region, cat=cat, what=what, symbols=syms, is_basket=len(syms) > 1)
            if members:
                r['members'] = members
            rows.append(r)
            cut = s[-1][0] - timedelta(days=366)
            hist[key] = [[dt.isoformat(), c] for dt, c in s if dt >= cut]
            ok('theme:' + key, f"{' + '.join(syms)} {r['close']} on {r['as_of']}")
        except Exception as e:  # noqa: BLE001
            fail('theme:' + key, e)
            if key in old:
                o = dict(old[key]); o['order'] = i; o['stale'] = True; rows.append(o)
            if key in old_hist:
                hist[key] = old_hist[key]
    save('themes.json', {'rows': rows, 'updated': STATUS['run_at']})
    save('theme_hist.json', {'series': hist, 'updated': STATUS['run_at']})


# ---------- FRED ----------
def fred(sid, start):
    # FRED's CDN rejects browser-like user agents from cloud hosts; a plain client UA works
    raw = get(f'https://fred.stlouisfed.org/graph/fredgraph.csv?id={sid}&cosd={start}', ua='curl/8.5.0').decode('utf-8')
    rows = []
    for rec in csv.reader(io.StringIO(raw)):
        if not rec or not rec[0][:1].isdigit():
            continue
        try:
            rows.append((d(rec[0]), float(rec[1])))
        except ValueError:
            pass
    if not rows:
        raise RuntimeError(f'FRED {sid}: no data')
    return rows


def change_bases(s):
    last_dt, v = s[-1]
    out = {'yld': v, 'as_of': last_dt.isoformat()}
    for p, tgt in (('1w', last_dt - timedelta(days=7)), ('1m', minus_months(last_dt, 1)),
                   ('3m', minus_months(last_dt, 3)), ('6m', minus_months(last_dt, 6)),
                   ('1y', minus_months(last_dt, 12))):
        b = on_or_before(s, tgt)
        out['base_' + p], out['base_' + p + '_date'] = (b[1], b[0].isoformat()) if b else (None, None)
    return out


# ---------- other yield sources ----------
def ecb(tenor, start):
    key = f'B.U2.EUR.4F.G_N_A.SV_C_YM.SR_{tenor}'
    raw = get(f'https://data-api.ecb.europa.eu/service/data/YC/{key}?startPeriod={start}&format=csvdata').decode('utf-8')
    rows = []
    for rec in csv.DictReader(io.StringIO(raw)):
        try:
            rows.append((d(rec['TIME_PERIOD']), round(float(rec['OBS_VALUE']), 3)))
        except (ValueError, KeyError):
            pass
    rows.sort()
    if not rows:
        raise RuntimeError('ECB: no data')
    return rows


def boe(codes, start):
    url = ('https://www.bankofengland.co.uk/boeapps/database/_iadb-fromshowcolumns.asp?csv.x=yes'
           f"&Datefrom={start.strftime('%d/%b/%Y')}&Dateto=now&SeriesCodes={','.join(codes)}"
           '&CSVF=TN&UsingCodes=Y&VPD=Y&VFD=N')
    raw = get(url).decode('utf-8', 'replace')
    out = {c: [] for c in codes}
    rd = csv.reader(io.StringIO(raw))
    head = None
    for rec in rd:
        if not rec:
            continue
        if head is None:
            if rec[0].strip().upper() == 'DATE':
                head = [h.strip() for h in rec]
            continue
        try:
            dt = datetime.strptime(rec[0].strip(), '%d %b %Y').date()
        except ValueError:
            continue
        for c in codes:
            if c in head:
                try:
                    out[c].append((dt, round(float(rec[head.index(c)]), 4)))
                except ValueError:
                    pass
    for c in codes:
        out[c].sort()
        if not out[c]:
            raise RuntimeError(f'BoE {c}: no data (response began: {raw[:120]!r})')
    return out


def mof():
    base = 'https://www.mof.go.jp/english/policy/jgbs/reference/interest_rate/'
    out = {'2Y': {}, '10Y': {}}
    for path in ('historical/jgbcme_all.csv', 'jgbcme.csv'):
        raw = get(base + path)
        txt = raw.decode('utf-8', 'replace') if raw[:3] != b'\xef\xbb\xbf' else raw[3:].decode('utf-8')
        head = None
        for rec in csv.reader(io.StringIO(txt)):
            if not rec:
                continue
            if head is None:
                if rec[0].strip().lower() == 'date':
                    head = [h.strip() for h in rec]
                continue
            try:
                y, m, dd = (int(x) for x in rec[0].strip().split('/'))
                dt = date(y, m, dd)
            except ValueError:
                continue
            for t in out:
                if t in head:
                    try:
                        out[t][dt] = float(rec[head.index(t)])
                    except ValueError:
                        pass
    res = {t: sorted(v.items()) for t, v in out.items()}
    for t in res:
        if not res[t]:
            raise RuntimeError('MOF: no data for ' + t)
    return res


def update_yields():
    old = {r['key']: r for r in (load('yields.json', {}) or {}).get('rows', [])}
    start = NOW.date() - timedelta(days=430)
    F = 'https://fred.stlouisfed.org/series/'
    ECBU = 'https://data.ecb.europa.eu/data/datasets/YC'
    BOEU = 'https://www.bankofengland.co.uk/boeapps/database/'
    MOFU = 'https://www.mof.go.jp/english/policy/jgbs/reference/interest_rate/index.htm'
    ecb_note = 'ECB fitted curve for AAA euro govts (Bunds dominate); not the Bund benchmark itself'
    specs = [
        ('ust3m', 'US Treasury', '3M', 'fred', 'DGS3MO', 'FRED (US Treasury constant maturity)', F + 'DGS3MO', ''),
        ('ust2', 'US Treasury', '2Y', 'fred', 'DGS2', 'FRED (US Treasury constant maturity)', F + 'DGS2', ''),
        ('ust5', 'US Treasury', '5Y', 'fred', 'DGS5', 'FRED (US Treasury constant maturity)', F + 'DGS5', ''),
        ('ust10', 'US Treasury', '10Y', 'fred', 'DGS10', 'FRED (US Treasury constant maturity)', F + 'DGS10', ''),
        ('ust30', 'US Treasury', '30Y', 'fred', 'DGS30', 'FRED (US Treasury constant maturity)', F + 'DGS30', ''),
        ('tips10', 'US TIPS (real)', '10Y', 'fred', 'DFII10', 'FRED (DFII10)', F + 'DFII10', 'Inflation-adjusted yield'),
        ('eu2', 'Euro area AAA govt', '2Y', 'ecb', '2Y', 'ECB yield curve (AAA-rated, spot)', ECBU, ecb_note),
        ('eu10', 'Euro area AAA govt', '10Y', 'ecb', '10Y', 'ECB yield curve (AAA-rated, spot)', ECBU, ecb_note),
        ('gilt5', 'UK Gilt', '5Y', 'boe', 'IUDSNPY', 'Bank of England (IUDSNPY, nominal par yield)', BOEU, 'BoE does not publish a 2Y par yield in this series'),
        ('gilt10', 'UK Gilt', '10Y', 'boe', 'IUDMNPY', 'Bank of England (IUDMNPY, nominal par yield)', BOEU, ''),
        ('jgb2', 'Japan JGB', '2Y', 'mof', '2Y', 'Japan Ministry of Finance (JGB curve)', MOFU, ''),
        ('jgb10', 'Japan JGB', '10Y', 'mof', '10Y', 'Japan Ministry of Finance (JGB curve)', MOFU, ''),
    ]
    cache = {}

    def series(kind, sid):
        if kind == 'fred':
            return fred(sid, start.isoformat())
        if kind == 'ecb':
            return ecb(sid, start.isoformat())
        if kind == 'boe':
            if 'boe' not in cache:
                cache['boe'] = boe(['IUDSNPY', 'IUDMNPY'], start)
            return cache['boe'][sid]
        if kind == 'mof':
            if 'mof' not in cache:
                cache['mof'] = mof()
            return cache['mof'][sid]

    rows = []
    for i, (key, market, tenor, kind, sid, src, url, note) in enumerate(specs, 1):
        try:
            s = series(kind, sid)
            r = dict(key=key, order=i, market=market, tenor=tenor, **change_bases(s), source=src, url=url, note=note)
            rows.append(r)
            ok('yield:' + key, f"{r['yld']} on {r['as_of']}")
        except Exception as e:  # noqa: BLE001
            fail('yield:' + key, e)
            if key in old:
                o = dict(old[key]); o['stale'] = True; rows.append(o)
    save('yields.json', {'rows': rows, 'updated': STATUS['run_at']})


# ---------- credit spreads + history ----------
def weekly_last(series):
    wk = {}
    for dt, v in series:
        iso = dt.isocalendar()
        wk[(iso[0], iso[1])] = (dt, v)
    return [wk[k] for k in sorted(wk)]


def update_spreads():
    old = {r['key']: r for r in (load('spreads.json', {}) or {}).get('rows', [])}
    F = 'https://fred.stlouisfed.org/series/'
    specs = [
        ('hy', 'US High Yield (all)', 'High yield', 'BAMLH0A0HYM2', ''),
        ('bb', 'US High Yield BB', 'High yield', 'BAMLH0A1HYBB', ''),
        ('ccc', 'US High Yield CCC & lower', 'High yield', 'BAMLH0A3HYC', ''),
        ('ig', 'US Investment Grade (all)', 'Investment grade', 'BAMLC0A0CM', ''),
        ('bbb', 'US Investment Grade BBB', 'Investment grade', 'BAMLC0A4CBBB', ''),
        ('baa', "Moody's Baa yield minus 10Y Treasury", 'Long-run check', 'BAA10Y', 'Not an OAS; a simple yield spread with 40 years of history'),
    ]
    got = {}
    rows = []
    for i, (key, name, grp, sid, note) in enumerate(specs, 1):
        try:
            s = fred(sid, '1986-01-01' if key == 'baa' else '2000-01-01')
            got[key] = s
            vals = [v for _, v in s]
            last_dt, v = s[-1]
            cb = change_bases(s)
            mn = min(s, key=lambda x: x[1]); mx = max(s, key=lambda x: x[1])
            r = dict(key=key, order=i, name=name, group=grp, oas=v, as_of=last_dt.isoformat(),
                     base_1w=cb['base_1w'], base_1w_date=cb['base_1w_date'],
                     base_1m=cb['base_1m'], base_1m_date=cb['base_1m_date'],
                     base_3m=cb['base_3m'], base_3m_date=cb['base_3m_date'],
                     base_6m=cb['base_6m'], base_6m_date=cb['base_6m_date'],
                     base_1y=cb['base_1y'], base_1y_date=cb['base_1y_date'],
                     win_min=mn[1], win_min_date=mn[0].isoformat(), win_max=mx[1], win_max_date=mx[0].isoformat(),
                     win_median=round(statistics.median(vals), 2),
                     win_pctile=round(sum(1 for x in vals if x < v) / len(vals) * 100),
                     window_start=s[0][0].isoformat(), source='FRED ' + sid, url=F + sid, note=note)
            rows.append(r)
            ok('spread:' + key, f'{v} on {last_dt}')
        except Exception as e:  # noqa: BLE001
            fail('spread:' + key, e)
            if key in old:
                o = dict(old[key]); o['stale'] = True; rows.append(o)
    save('spreads.json', {'rows': rows, 'updated': STATUS['run_at']})

    # weekly OAS history
    if all(k in got for k in ('hy', 'ig', 'bbb', 'bb', 'ccc')):
        maps = {k: dict(weekly_last(got[k])) for k in ('hy', 'ig', 'bbb', 'bb', 'ccc')}
        dates = sorted(set().union(*[set(m) for m in maps.values()]))
        hist = [{'date': dt.isoformat(), **{k: maps[k].get(dt) for k in maps}} for dt in dates]
        save('spread_hist.json', {'rows': hist, 'updated': STATUS['run_at']})
    # monthly Baa-10Y average
    if 'baa' in got:
        mon = {}
        for dt, v in got['baa']:
            mon.setdefault(dt.strftime('%Y-%m'), []).append(v)
        save('baa_hist.json', {'rows': [{'month': m, 'spread': round(sum(v) / len(v), 2)} for m, v in sorted(mon.items())],
                               'updated': STATUS['run_at']})


def update_ust_hist():
    try:
        start = (NOW.date() - timedelta(days=3 * 366)).isoformat()
        cols = {'y3m': 'DGS3MO', 'y2': 'DGS2', 'y10': 'DGS10'}
        maps = {k: dict(weekly_last(fred(sid, start))) for k, sid in cols.items()}
        dates = sorted(set().union(*[set(m) for m in maps.values()]))
        save('ust_hist.json', {'rows': [{'date': dt.isoformat(), **{k: maps[k].get(dt) for k in maps}} for dt in dates],
                               'updated': STATUS['run_at']})
        ok('ust_hist', f'{len(dates)} weeks')
    except Exception as e:  # noqa: BLE001
        fail('ust_hist', e)


# ---------- headlines ----------
NEWS_Q = {
    'spx': '"S&P 500" OR "Wall Street" stocks', 'csi': '"CSI 300" OR "China stocks" OR "Shanghai Composite"',
    'hsi': '"Hang Seng" OR "Hong Kong stocks"', 'kospi': 'KOSPI', 'nifty': 'Nifty Sensex',
    'sxxp': '"STOXX 600"', 'sx5e': '"Euro Stoxx 50" OR "euro zone stocks" OR "European shares" OR "European stocks"', 'dax': 'DAX Frankfurt stocks',
    'ftse': '"FTSE 100"', 'cac': '"CAC 40" OR "French stocks" OR "Paris stocks" OR "Paris bourse"', 'eem': '"emerging markets" stocks MSCI',
    'rates': '"Federal Reserve" OR ECB OR "Bank of England" OR "Bank of Japan" rate decision',
    'credit': '"credit spreads" OR "junk bonds" OR "high-yield bonds" OR "corporate bond market"',
    'bonds': '"Treasury yields" OR "bond yields" OR gilts OR bunds OR "JGB yields"',
    'cb_fed': '"Federal Reserve" OR FOMC OR Powell rates',
    'cb_ecb': '"European Central Bank" OR ECB OR Lagarde rates',
    'cb_boe': '"Bank of England" rates',
    'cb_boj': '"Bank of Japan" OR BOJ rates',
    'cb_pboc': '"People\'s Bank of China" OR PBOC OR "loan prime rate"',
    'cb_rbi': '"Reserve Bank of India" OR RBI "repo rate"',
    'cb_bok': '"Bank of Korea" rate',
    'cb_mas': '"Monetary Authority of Singapore" monetary policy OR "Singapore dollar" OR "Singapore core inflation"',
}


# Only established news organisations (wire services, major financial papers and broadcasters,
# leading national business papers). Paywalled outlets are fine; aggregators, blogs, stock-tip
# and AI-written sites are dropped. Matched on Google News' source name, lower-cased.
REPUTABLE = {
    'reuters', 'bloomberg', 'bloomberg.com', 'associated press', 'ap news', 'afp', 'cnbc', 'financial times', 'ft.com',
    'the wall street journal', 'wall street journal', 'wsj', 'marketwatch', "barron's", 'barrons', 'the economist',
    'new york times', 'the new york times', 'washington post', 'the washington post', 'bbc', 'bbc news', 'the guardian',
    'fortune', 'cnn', 'cnn business', 'axios', 'politico', 'morningstar', 'the times', 'the telegraph',
    'nikkei asia', 'nikkei', 'south china morning post', 'caixin global', 'caixin', 'the standard', 'rthk', 'the straits times',
    'business times', 'the business times', 'channel newsasia', 'cna', 'the edge singapore', 'the edge malaysia',
    'yonhap news agency', 'yonhap', 'korea joongang daily', 'the korea herald', 'korea herald', 'the korea times', 'korea times',
    'the korea economic daily', 'kbs', 'the economic times', 'economic times', 'business standard', 'mint', 'livemint',
    'the hindu businessline', 'hindu businessline', 'moneycontrol', 'ndtv profit', 'the hindu', 'hindustan times',
    'business recorder', 'the star', 'japan times', 'the japan times', 'kyodo news', 'dw', 'deutsche welle', 'france 24',
    'euronews', 'les echos', 'le monde', 'handelsblatt', 'frankfurter allgemeine', 'politico europe', 'the irish times',
    'abc news', 'cbs news', 'nbc news', 'npr', 'sky news', 'the australian financial review', 'afr',
}


# Headlines that are product listings, stock tips or clickbait rather than market news
JUNK = ('stock chart', 'to buy', 'got $', 'should you buy', 'price prediction', 'is it a buy', 'think you can',
        'dividend stocks', 'stocks to watch', 'prediction:', 'research & ratings', 'ratings |', 'stock price |', 'once-in-a-generation', 'likely to double', 'should you', 'is this a', 'motley fool', 'millionaire', 'forever stock', 'no-brainer', 'to own for', 'overview (', 'etf tdr', ' overview |', 'etf |', 'ucits etf', 'quote |', 'price today', 'buy now')


def reputable(src):
    s = (src or '').strip().lower()
    return s in REPUTABLE or s.startswith('reuters') or s.startswith('bloomberg')


# A headline must mention at least one of these to count for that topic (keeps loose search hits out)
MUST = {
    'cb_fed': ['fed', 'federal reserve', 'powell', 'fomc'], 'cb_ecb': ['ecb', 'european central bank', 'lagarde'],
    'cb_boe': ['bank of england', 'boe', 'bailey'], 'cb_boj': ['bank of japan', 'boj', 'ueda'],
    'cb_pboc': ['pboc', "people's bank", 'loan prime', 'lpr', 'yuan'], 'cb_rbi': ['rbi', 'reserve bank of india', 'repo'],
    'cb_bok': ['bank of korea', 'bok', 'rhee'], 'cb_mas': ['mas', 'monetary authority', 'singdollar', 'singapore dollar', 's$', 'inflation'],
    'th_eu_def': ['defence', 'defense', 'rheinmetall', 'bae', 'leonardo', 'thales', 'saab', 'military', 'arms'],
    'th_eu_lux': ['luxury', 'lvmh', 'hermes', 'hermès', 'kering', 'richemont', 'moncler', 'arnault', 'gucci'],
    'th_cn_cons': ['consum', 'retail', 'spending', 'shoppers', 'e-commerce', 'alibaba', 'jd.com', 'pdd'],
    'th_us_hc': ['hospital', 'health', 'insurer', 'unitedhealth', 'hca', 'medicare', 'medicaid'],
    'th_us_bank': ['bank', 'jpmorgan', 'wells', 'citi', 'goldman', 'morgan stanley', 'lender'],
    'th_cn_bank': ['bank', 'icbc', 'lender', 'interest margin'],
    'th_jp_bank': ['bank', 'mufg', 'mizuho', 'sumitomo', 'smfg', 'lender'],
    'th_sg_bank': ['dbs', 'ocbc', 'uob', 'bank'],
    'th_us_esg': ['esg', 'sustainab', 'climate', 'green'],
    'th_gl_clean': ['clean energy', 'renewable', 'solar', 'wind', 'green energy', 'battery', 'ev '],
    'th_us_disc': ['retail', 'consum', 'spending', 'shoppers', 'holiday sales', 'amazon', 'tesla'],
    'th_us_stap': ['staples', 'walmart', 'procter', 'coca-cola', 'pepsi', 'costco', 'consum'],
    'th_kr_chips': ['samsung', 'hynix', 'memory', 'hbm', 'chip'],
    'th_tw_ai': ['tsmc', 'foxconn', 'hon hai', 'mediatek', 'quanta', 'taiwan'],
    'th_jp_ai': ['tokyo electron', 'advantest', 'softbank', 'disco', 'chip', 'semiconductor'],
    'th_asean': ['southeast asia', 'asean', 'indonesia', 'malaysia', 'thailand', 'philippines', 'vietnam', 'singapore'],
    'th_us_ind': ['industrial', 'caterpillar', 'boeing', 'ge ', 'honeywell', 'manufactur', 'machinery'],
    'bonds': ['yield', 'bond', 'treasur', 'gilt', 'bund', 'jgb'],
    'credit': ['credit', 'bond', 'spread', 'junk', 'high-yield', 'debt'],
}


def news(q, n=4, key=None):
    items = []
    seen = set()
    for window in ('3d', '7d'):
        url = 'https://news.google.com/rss/search?' + urllib.parse.urlencode(
            {'q': q + ' when:' + window, 'hl': 'en-US', 'gl': 'US', 'ceid': 'US:en'})
        root = ET.fromstring(get(url, tries=2))
        for it in root.iter('item'):
            title = (it.findtext('title') or '').strip()
            src_el = it.find('source')
            src = (src_el.text or '').strip() if src_el is not None else ''
            if not reputable(src) or any(p in title.lower() for p in JUNK):
                continue
            if key in MUST and not any(w in title.lower() for w in MUST[key]):
                continue
            if src and title.endswith(' - ' + src):
                title = title[: -len(' - ' + src)]
            k = title.lower()[:80]
            if not title or k in seen:
                continue
            seen.add(k)
            try:
                pub = parsedate_to_datetime(it.findtext('pubDate')).astimezone(timezone.utc)
            except Exception:  # noqa: BLE001
                continue
            items.append({'title': title, 'source': src, 'url': (it.findtext('link') or '').strip(),
                          'published': pub.strftime('%Y-%m-%dT%H:%M:%SZ')})
        if len(items) >= 2:
            break
    items.sort(key=lambda x: x['published'], reverse=True)
    return items[:n]


def update_headlines():
    prev = load('headlines.json', {}) or {}
    old = prev.get('items', {})
    # prices run every 30 min; news search only every ~2 hours on scheduled runs, so Google News doesn't rate-limit us
    if os.environ.get('GITHUB_EVENT_NAME') == 'schedule' and prev.get('updated'):
        age = (NOW - datetime.fromisoformat(prev['updated'].replace('Z', '+00:00'))).total_seconds() / 60
        if age < 110:
            ok('news', f'kept headlines from {prev["updated"]} (news is searched every 2 hours)')
            return
    out = {}
    queries = dict(NEWS_Q)
    queries.update({'th_' + t[0]: t[7] for t in THEMES})
    misses = 0
    for key, q in queries.items():
        if misses >= 3:  # Google News is rate-limiting us: keep earlier headlines rather than hammer it
            out[key] = old.get(key, [])
            fail('news:' + key, 'skipped: news search unavailable this run, earlier headlines kept')
            continue
        try:
            out[key] = news(q, key=key)
            ok('news:' + key, f'{len(out[key])} headlines')
            misses = 0
        except Exception as e:  # noqa: BLE001
            misses += 1
            fail('news:' + key, e)
            out[key] = old.get(key, [])
        time.sleep(1.5)
    retry = [k for k in queries if not STATUS['sources']['news:' + k]['ok']]
    if retry and len(retry) <= 8:  # one-off rate limit: wait, then try those again once
        time.sleep(45)
        for key in retry:
            try:
                out[key] = news(queries[key], key=key)
                ok('news:' + key, f'{len(out[key])} headlines (second try)')
            except Exception as e:  # noqa: BLE001
                fail('news:' + key, e)
            time.sleep(5)
    save('headlines.json', {'items': out, 'updated': STATUS['run_at'],
                            'source': 'Google News RSS search, reputable outlets only, last 3 days (7 if fewer than 2 found)'})



# ---------- policy rates (official sources, checked every run) ----------
FRAC = {'1/4': .25, '1/2': .5, '3/4': .75}


def fed_num(x):
    x = x.strip()
    m = re.match(r'^(\d+)(?:-(\d/\d))?$', x)
    if m:
        return int(m[1]) + FRAC.get(m[2] or '', 0)
    m = re.match(r'^(\d/\d)$', x)
    return FRAC[m[1]] if m else float(x)


def page_text(url):
    t = re.sub(r'<script.*?</script>|<style.*?</style>', ' ', get(url).decode('utf-8', 'replace'), flags=re.S)
    return re.sub(r'\s+', ' ', html.unescape(re.sub(r'<[^>]+>', ' ', t)))


def bp(a, b):
    v = round((a - b) * 100)
    return ('+' if v > 0 else '−' if v < 0 else '±') + f'{abs(v)}bp'


def last_change(series):
    """(value, date it took effect, previous value) for a step series."""
    v = series[-1][1]
    i = len(series) - 1
    while i > 0 and series[i - 1][1] == v:
        i -= 1
    return v, series[i][0], (series[i - 1][1] if i > 0 else None)


def pol_fed(r):
    root = ET.fromstring(get('https://www.federalreserve.gov/feeds/press_monetary.xml'))
    it = next(i for i in root.iter('item') if 'FOMC statement' in (i.findtext('title') or ''))
    url = it.findtext('link').strip()
    dt = datetime.strptime(' '.join(it.findtext('pubDate').split()[1:4]), '%d %b %Y').date().isoformat()
    t = page_text(url)
    m = re.search(r'decided to (raise|lower|maintain) the target range for the federal funds rate(?: by ([\d/]+) percentage point)? (?:to|at) ([\d/-]+) to ([\d/-]+) percent', t)
    if not m:
        raise RuntimeError('FOMC statement: target range sentence not found')
    lo, hi = fed_num(m[3]), fed_num(m[4])
    vote = re.search(r'by an? (\d+-\d+) vote', t)
    act = {'raise': 'Hike', 'lower': 'Cut', 'maintain': 'Hold'}[m[1]]
    if dt >= (r.get('last_decision_date') or ''):
        is_new = dt > (r.get('last_decision_date') or '')
        old_hi = r.get('rate_num')
        r.update(rate=f'{lo:.2f}–{hi:.2f}%', rate_num=hi, last_decision=act + (f" ({vote[1].replace('-', '–')})" if vote else ''),
                 last_decision_date=dt, url=url, source=f'Federal Reserve FOMC statement, {dt}', verified='Primary (read automatically)')
        if act != 'Hold' and is_new:
            r.update(last_move=bp(hi, old_hi) if isinstance(old_hi, (int, float)) and old_hi != hi else ('+' if act == 'Hike' else '−') + str(round(fed_num(m[2] or '0') * 100)) + 'bp',
                     last_move_date=dt)
        sent = re.search(r'(The Committee decided to .*? percent)[,.]', t)
        r['headline'] = ('Statement: "' + sent[1] + '."') if sent else ''
    return f"{r['rate']} ({r['last_decision']} {dt})"


def pol_step(r, series, label, src, url):
    v, eff, prev = last_change(series)
    r['checked_value'] = f'{v:.2f}% ({label}, {series[-1][0]})'
    if r.get('rate_num') is None or abs(v - r['rate_num']) > 1e-6:
        r.update(rate=f'{v:.2f}%', rate_num=v, last_move=bp(v, prev) if prev is not None else '', last_move_date=eff.isoformat(),
                 last_decision=('Hike' if prev is not None and v > prev else 'Cut' if prev is not None and v < prev else 'Change'),
                 last_decision_date=eff.isoformat(), source=src, url=url, verified='Primary (read automatically)',
                 headline=f'{label} moved to {v:.2f}% from {prev:.2f}%, in effect from {eff.isoformat()}. Detail from the decision release to follow.')
    return f'{v:.2f}% since {eff}'


def set_decision(r, act, rate, dt, url, src, headline, prev=None):
    """Record a decision read from a central bank's own release (only if it is the latest we've seen)."""
    if dt < (r.get('last_decision_date') or ''):
        return
    old = r.get('rate_num') if prev is None else prev
    r.update(rate=f'{rate:.2f}%', rate_num=rate, last_decision=act, last_decision_date=dt, url=url, source=src,
             verified='Primary (read automatically)', headline=headline)
    if isinstance(old, (int, float)) and abs(old - rate) > 1e-6:
        r.update(last_move=bp(rate, old), last_move_date=dt)


def rss_items(url):
    root = ET.fromstring(get(url))
    for it in root.iter('item'):
        dt = parsedate_to_datetime(it.findtext('pubDate').strip()).date().isoformat()
        yield (it.findtext('title') or '').strip(), (it.findtext('link') or '').strip().replace('.eu//', '.eu/'), dt


def pol_ecb(r):
    try:
        title, url, dt = next(x for x in rss_items('https://www.ecb.europa.eu/rss/press.html') if x[0].startswith('Monetary policy decisions'))
        t = page_text(url)
        m = re.search(r'deposit facility, the main refinancing operations and the marginal lending facility will be (increased|decreased|raised|lowered|reduced|cut) to ([\d.]+) ?%, ([\d.]+) ?% and ([\d.]+) ?%', t)
        if m:
            act = 'Hike' if m[1] in ('increased', 'raised') else 'Cut'
            dfr = float(m[2])
            eff = re.search(r'with effect from ([^.]*?\d{4})', t)
            head = f'Deposit rate to {dfr:.2f}%, main refinancing {float(m[3]):.2f}%, marginal lending {float(m[4]):.2f}%' + (f', effective {eff[1]}.' if eff else '.')
        elif re.search(r'decided to keep the three key ECB interest rates unchanged', t):
            act, dfr, head = 'Hold', r['rate_num'], 'Kept the three key ECB interest rates unchanged.'
        else:
            raise RuntimeError('decision sentence not found in ECB release')
        set_decision(r, act, dfr, dt, url, f'ECB press release, Monetary policy decisions, {dt}', head)
        return f'{act} {dfr:.2f}% ({dt}, press release)'
    except Exception as e:  # noqa: BLE001
        # fallback: the rate series, which only changes on the effective date
        raw = get('https://data-api.ecb.europa.eu/service/data/FM/D.U2.EUR.4F.KR.DFR.LEV?startPeriod=2022-01-01&format=csvdata').decode()
        sr = [(d(x['TIME_PERIOD']), float(x['OBS_VALUE'])) for x in csv.DictReader(io.StringIO(raw)) if x.get('OBS_VALUE')]
        v, eff, _ = last_change(sr)
        if eff.isoformat() > (r.get('last_decision_date') or ''):
            pol_step(r, sr, 'Deposit facility rate', 'ECB key interest rates (data portal)',
                     'https://www.ecb.europa.eu/stats/policy_and_exchange_rates/key_ecb_interest_rates/html/index.en.html')
        return f'{v:.2f}% (data portal; press release unreadable: {str(e)[:80]})'


def pol_boe(r):
    try:
        title, url, dt = next(x for x in rss_items('https://www.bankofengland.co.uk/rss/news') if x[0].startswith('Bank Rate '))
        m = re.match(r'Bank Rate (maintained|increased|reduced|raised|cut|lowered) (?:at|to) ([\d.]+)%', title)
        if not m:
            raise RuntimeError('BoE title not understood: ' + title)
        act = {'maintained': 'Hold', 'increased': 'Hike', 'raised': 'Hike'}.get(m[1], 'Cut')
        v = float(m[2]); head = title.split(' - ')[0] + '.'
        try:
            t = page_text(url)
            vote = re.search(r'(?:MPC|Committee) voted (?:by a majority of )?(\d+[–-]\d+)', t)
            if vote:
                act += f" ({vote[1].replace('-', '–')})"
        except Exception:  # noqa: BLE001
            pass
        set_decision(r, act, v, dt, url, f'Bank of England Monetary Policy Summary, {dt}', head)
        return f'{act} {v:.2f}% ({dt}, BoE release)'
    except Exception as e:  # noqa: BLE001
        sr = boe(['IUDBEDR'], NOW.date() - timedelta(days=900))['IUDBEDR']
        v, eff, _ = last_change(sr)
        if eff.isoformat() > (r.get('last_decision_date') or ''):
            pol_step(r, sr, 'Bank Rate', 'Bank of England database, IUDBEDR', 'https://www.bankofengland.co.uk/monetary-policy/the-interest-rate-bank-rate')
        return f'{v:.2f}% (database; release unreadable: {str(e)[:80]})'


def pol_pboc(r):
    j = json.loads(get('https://www.chinamoney.com.cn/r/cms/www/chinamoney/data/currency/bk-lpr.json'))
    dt = j['data']['showDateCN'][:10]
    rt = {x['termCode']: float(x['shibor']) for x in j['records']}
    if dt > (r.get('last_decision_date') or ''):
        y1, y5 = rt['1Y'], rt['5Y']
        changed = r.get('rate_num') is not None and abs(y1 - r['rate_num']) > 1e-6
        r.update(rate=f'{y1:.2f}% / {y5:.2f}%', rate_num=y1, last_decision='Changed' if changed else 'Unchanged', last_decision_date=dt,
                 source=f'CFETS / National Interbank Funding Center LPR fixing, {dt}', verified='Primary (read automatically)',
                 headline=f'LPR fixing on {dt}: 1Y {y1:.2f}%, 5Y {y5:.2f}%.')
        if changed:
            r.update(last_move=bp(y1, r['rate_num']), last_move_date=dt)
    return f"{r['rate']} ({dt})"


def pol_rbi(r):
    try:
        return pol_rbi_home(r)
    except Exception as e:  # noqa: BLE001
        try:
            return pol_rbi_bis(r) + f' (RBI site unavailable: {str(e)[:60]})'
        except Exception as e2:  # noqa: BLE001
            raise RuntimeError(f'RBI site: {str(e)[:80]}; {e2}') from e2


def pol_rbi_home(r):
    t = page_text('https://www.rbi.org.in/home.aspx')
    m = re.search(r'Policy Repo Rate\s*:\s*([\d.]+)\s*%', t)
    if not m:
        raise RuntimeError('RBI home page: Policy Repo Rate not found')
    v = float(m[1])
    r['checked_value'] = f'{v:.2f}% (RBI home page)'
    if r.get('rate_num') is not None and abs(v - r['rate_num']) > 1e-6:
        today = NOW.date().isoformat()
        r.update(rate=f'{v:.2f}%', last_move=bp(v, r['rate_num']), rate_num=v, last_move_date=today, last_decision='Change seen',
                 last_decision_date=today, source='RBI home page, Current Rates', url='https://www.rbi.org.in/', verified='Primary (read automatically)',
                 headline=f'RBI home page now shows the policy repo rate at {v:.2f}% (first seen {today}). Detail from the MPC resolution to follow.')
    return f'{v:.2f}%'


def pol_boj(r):
    """BoJ decisions come only as PDF statements: read the newest one and take the call-rate guideline from it."""
    from pypdf import PdfReader
    found = None
    for yr in (NOW.year, NOW.year - 1):
        try:
            t = get(f'https://www.boj.or.jp/en/mopo/mpmdeci/mpr_{yr}/index.htm').decode('utf-8', 'replace')
        except Exception:  # noqa: BLE001
            continue
        ds = sorted(set(re.findall(rf'k({yr % 100:02d}\d{{4}})a\.pdf', t)))
        if ds:
            found = (yr, ds[-1]); break
    if not found:
        raise RuntimeError('no BoJ statement list found')
    yr, last = found
    dt = f'20{last[:2]}-{last[2:4]}-{last[4:]}'
    url = f'https://www.boj.or.jp/en/mopo/mpmdeci/mpr_{yr}/k{last}a.pdf'
    if dt <= (r.get('last_decision_date') or '') and not r.get('pending'):
        return 'latest statement ' + dt
    pdf = PdfReader(io.BytesIO(get(url)))
    t = re.sub(r'\s+', ' ', ' '.join((pg.extract_text() or '') for pg in pdf.pages[:2]))
    m = re.search(r'overnight call rate to remain at around ([\d.]+) percent', t)
    if not m:
        raise RuntimeError('call-rate guideline not found in ' + url)
    v = float(m[1])
    old = r.get('rate_num')
    act = 'Hold' if not isinstance(old, (int, float)) or abs(v - old) < 1e-6 else ('Hike' if v > old else 'Cut')
    vote = re.search(r'(?:by )?an? (\d+)-(\d+) majority vote', t)
    if vote:
        act += f' ({vote[1]}–{vote[2]})'
    eff = re.search(r'effective from ([A-Z][a-z]+ \d{1,2}, \d{4})', t)
    head = f'Guideline: overnight call rate at around {v:.2f}%' + (f', effective {eff[1]}.' if eff and not act.startswith('Hold') else '.')
    set_decision(r, act, v, dt, url, f'BoJ statement, {dt}', head)
    r['rate'] = f'~{v:.2f}%'
    r.pop('pending', None)
    return f'{act} ~{v:.2f}% ({dt}, BoJ statement)'



def bis_policy(area):
    """Daily central bank policy rates from the BIS (bulk file), as (date, rate) steps."""
    import zipfile
    if '_bis' not in CACHE:
        z = zipfile.ZipFile(io.BytesIO(get('https://data.bis.org/static/bulk/WS_CBPOL_csv_flat.zip', tries=2)))
        CACHE['_bis'] = z.read(z.namelist()[0]).decode('utf-8', 'replace')
    rd = csv.DictReader(io.StringIO(CACHE['_bis']))
    col = lambda row, name: next(((v or '').split(':')[0].strip() for k, v in row.items() if k and k.split(':')[0].strip().upper() == name), None)  # noqa: E731
    out = []
    for row in rd:
        if col(row, 'REF_AREA') != area or col(row, 'FREQ') != 'D':
            continue
        tp, v = col(row, 'TIME_PERIOD'), col(row, 'OBS_VALUE')
        if tp and v not in (None, '', 'NaN'):
            out.append((d(tp[:10]), float(v)))
    if not out:
        hdr = CACHE['_bis'][:300].replace('\n', ' | ')
        raise RuntimeError(f'BIS: no daily policy rate for {area}; file starts: {hdr}')
    return sorted(out)


def pol_rbi_bis(r):
    sr = bis_policy('IN')
    if (NOW.date() - sr[-1][0]).days > 10:
        raise RuntimeError(f'RBI site unreadable and BIS data only runs to {sr[-1][0]}; keeping the last confirmed rate')
    v, eff, prev = last_change(sr)
    if eff.isoformat() >= (r.get('last_decision_date') or '') and (r.get('rate_num') is None or abs(v - r['rate_num']) > 1e-6):
        pol_step(r, sr, 'Policy repo rate', 'BIS central bank policy rates (from RBI)', 'https://data.bis.org/topics/CBPOL')
    r['checked_value'] = f'{v:.2f}% (BIS, data to {sr[-1][0]})'
    return f'{v:.2f}% (BIS, data to {sr[-1][0]})'


def pol_bok(r):
    t = page_text('https://www.bok.or.kr/portal/singl/baseRate/list.do?dataSeCd=01&menuNo=200643')
    m = re.findall(r'(20\d\d) (\d{2})월 (\d{2})일 ([\d.]+)', t)
    if len(m) < 2:
        raise RuntimeError('BoK base rate table not found')
    (y, mo, dd, v), (_, _, _, pv) = m[0], m[1]
    v, pv, dt = float(v), float(pv), f'{y}-{mo}-{dd}'
    if dt >= (r.get('last_move_date') or '') and (r.get('rate_num') is None or abs(v - r['rate_num']) > 1e-6 or dt > (r.get('last_decision_date') or '')):
        set_decision(r, 'Hike' if v > pv else 'Cut', v, dt, 'https://www.bok.or.kr/eng/main/main.do',
                     f'Bank of Korea base rate history, change on {dt}', f'Base Rate changed to {v:.2f}% from {pv:.2f}% on {dt}.', prev=pv)
    return f'{v:.2f}% since {dt}'


def pol_mas(r):
    j = json.loads(get('https://www.mas.gov.sg/api/v1/search?q=monetary%20policy%20statement&rows=20'))
    links = sorted(set(re.findall(r'/news/monetary-policy-statements/(20\d\d)/mas-monetary-policy-statement-(\d{1,2})([a-z]{3})(\d{2})', json.dumps(j))),
                   key=lambda x: (x[0], ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'].index(x[2]), int(x[1])))
    if not links:
        raise RuntimeError('no MAS policy statements found')
    yr, dd, mon, yy = links[-1]
    dt = date(int(yr), ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'].index(mon) + 1, int(dd)).isoformat()
    url = f'https://www.mas.gov.sg/news/monetary-policy-statements/{yr}/mas-monetary-policy-statement-{dd}{mon}{yy}'
    if dt <= (r.get('last_decision_date') or ''):
        return 'latest statement ' + dt
    t = page_text(url)
    low = t.lower()
    if re.search(r'maintain the (?:prevailing )?rate of appreciation', low) and not re.search(r'(re-?cent|re-?centre)', low.split('rate of appreciation')[0][-300:]):
        act, head = 'Hold', 'Kept the slope, width and centre of the S$NEER policy band unchanged.'
    elif re.search(r'(reduce|lower|decrease)[^.]{0,80}rate of appreciation', low):
        act, head = 'Eased', 'Reduced the slope of the S$NEER policy band (easing).'
    elif re.search(r'(increase|raise)[^.]{0,80}rate of appreciation', low):
        act, head = 'Tightened', 'Increased the slope of the S$NEER policy band (tightening).'
    else:
        raise RuntimeError('MAS decision wording not recognised in ' + url)
    r.update(last_decision=act, last_decision_date=dt, url=url, source=f'MAS Monetary Policy Statement, {dt}', verified='Primary (read automatically)', headline=head)
    if act != 'Hold':
        r.update(rate='Band adjusted', last_move=head.split(' (')[0], last_move_date=dt)
    else:
        r['rate'] = 'Band unchanged'
    return f'{act} ({dt})'


POLICY_AUTO = {'fed': pol_fed, 'ecb': pol_ecb, 'boe': pol_boe, 'pboc': pol_pboc, 'rbi': pol_rbi, 'boj': pol_boj, 'bok': pol_bok, 'mas': pol_mas}


def update_policy():
    doc = load('policy.json', {}) or {}
    for r in doc.get('rows', []):
        fn = POLICY_AUTO.get(r['key'])
        if not fn:
            r['auto'] = False
            continue
        try:
            detail = fn(r)
            r['auto'] = True
            r['checked'] = STATUS['run_at']
            ok('policy:' + r['key'], detail)
        except Exception as e:  # noqa: BLE001
            r['auto'] = False  # shown as a hand entry until an automatic check succeeds again
            fail('policy:' + r['key'], e)
    save('policy.json', doc)



# ---------- Fed funds futures: market-implied FOMC odds ----------
MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
ZQ_CODE = 'FGHJKMNQUVXZ'


def fomc_meetings():
    t = page_text('https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm')
    out = []
    for m in re.finditer(r'(20\d\d) FOMC Meetings(.*?)(?=20\d\d FOMC Meetings|Note:|Last Update|$)', t):
        yr = int(m[1])
        for mm in re.finditer(r'(' + '|'.join(MONTHS) + r')(?:/(' + '|'.join(MONTHS) + r'))? (\d{1,2})-(\d{1,2})(\*)?', m[2]):
            mon2 = mm[2] or mm[1]
            end = date(yr, MONTHS.index(mon2) + 1, int(mm[4]))
            if mm[2] is None and int(mm[4]) < int(mm[3]):
                continue
            out.append(end)
    return sorted(set(out))


def zq_series(y, m):
    sym = f'ZQ{ZQ_CODE[m - 1]}{y % 100:02d}.CBT'
    return dict(yahoo_series(sym)), sym


def fed_path(asof, lower, spread, meetings, px):
    """FedWatch-style: expected rate after each meeting from 30-day fed funds futures (px[(y,m)] = price)."""
    rate = lower + spread
    start = rate
    rows = []
    for mt in [x for x in meetings if x >= asof][:8]:
        y, m = mt.year, mt.month
        nxt = (y + (m == 12), m % 12 + 1)
        has_next_meeting = any((x.year, x.month) == nxt for x in meetings)
        if not has_next_meeting and nxt in px:
            post = 100 - px[nxt]
        elif (y, m) in px:
            import calendar
            n = calendar.monthrange(y, m)[1]
            d_ = mt.day  # decision effective the day after the meeting ends
            if n - d_ < 1:
                post = 100 - px[nxt] if nxt in px else rate
            else:
                post = ((100 - px[(y, m)]) - rate * d_ / n) * n / (n - d_)
        else:
            break
        steps = (post - start) / 0.25
        lo_ = int(steps // 1); fr = steps - lo_
        probs = {}
        for k, pr in ((lo_, 1 - fr), (lo_ + 1, fr)):
            if pr > 0.005:
                probs[k] = round(pr * 100, 1)
        rows.append({'date': mt.isoformat(), 'implied': round(post, 3), 'chg_bp': round((post - rate) * 100, 1),
                     'cum_bp': round((post - start) * 100, 1), 'probs': [{'steps': k, 'lower': round(lower + k * .25, 2), 'p': v} for k, v in sorted(probs.items())],
                     'p_hike': round(sum(v for k, v in probs.items() if k > 0), 1), 'p_hold': round(probs.get(0, 0), 1), 'p_cut': round(sum(v for k, v in probs.items() if k < 0), 1)})
        rate = post
    return rows


def update_fed_odds():
    meetings = fomc_meetings()
    if len(meetings) < 4:
        raise RuntimeError(f'FOMC calendar: only {len(meetings)} meetings parsed')
    ef = json.loads(get('https://markets.newyorkfed.org/api/rates/unsecured/effr/last/120.json'))['refRates']
    ef = sorted((d(x['effectiveDate']), float(x['percentRate']), float(x['targetRateFrom'])) for x in ef)
    # current target range from the latest FOMC statement (policy row), so a fresh decision counts at once
    pol = {r['key']: r for r in (load('policy.json', {}) or {}).get('rows', [])}.get('fed', {})
    m = re.match(r'([\d.]+)[–-]([\d.]+)', pol.get('rate', ''))
    lower_now = float(m[1]) if m else ef[-1][2]
    spreads = [r - lo for _, r, lo in ef[-20:]]
    spread = round(statistics.median(spreads), 3)
    today = NOW.date()
    months = sorted({(today.year + (today.month - 1 + k) // 12, (today.month - 1 + k) % 12 + 1) for k in range(-3, 13)})
    ser, syms = {}, []
    for ym in months:
        try:
            ser[ym], sym = zq_series(*ym); syms.append(sym)
        except Exception:  # noqa: BLE001
            pass
    if not ser:
        raise RuntimeError('no fed funds futures prices')
    last_day = max(max(v) for v in ser.values())
    px_now = {ym: v[max(v)] for ym, v in ser.items() if max(v) >= last_day - timedelta(days=5)}
    path = fed_path(today, lower_now, spread, meetings, px_now)
    if not path:
        raise RuntimeError('no meetings could be priced')
    # daily history of the next-meeting odds, rebuilt from futures closes (the range in force each day from the NY Fed)
    lower_on = lambda dt: next((lo for dd, _, lo in reversed(ef) if dd <= dt), ef[0][2])  # noqa: E731
    hist = []
    days = sorted({dd for v in ser.values() for dd in v if dd >= today - timedelta(days=92)})
    target_on = lambda x: lower_on(x) if x <= ef[-1][0] else lower_now  # noqa: E731
    for dd in days:
        px = {ym: v[dd] for ym, v in ser.items() if dd in v}
        asof = dd + timedelta(days=1) if dd in meetings else dd
        pth = fed_path(asof, target_on(asof), spread, meetings, px)
        lo = target_on(asof)
        if pth:
            h = pth[0]
            hist.append([dd.isoformat(), h['date'], h['p_hike'], h['p_hold'], h['p_cut'], round(lo, 2)])
    save('fed_odds.json', {'asof': last_day.isoformat(), 'run_at': STATUS['run_at'], 'lower': lower_now, 'upper': lower_now + .25,
                           'effr': ef[-1][1], 'effr_date': ef[-1][0].isoformat(), 'spread': spread, 'meetings': path, 'hist': hist,
                           'contracts': syms, 'source': 'CME 30-day Fed funds futures settlement prices (via Yahoo Finance), NY Fed EFFR, Federal Reserve FOMC calendar'})
    ok('fed_odds', f"next {path[0]['date']}: hike {path[0]['p_hike']}% hold {path[0]['p_hold']}% cut {path[0]['p_cut']}%")



# ---------- US macro indicators (FRED) ----------
MACRO = [  # key, name, FRED id, transform, unit, note
    ('unrate', 'Unemployment Rate', 'UNRATE', 'level', '%', 'BLS household survey, seasonally adjusted'),
    ('nfp', 'Nonfarm Payrolls', 'PAYEMS', 'diff', 'k', 'Monthly change in jobs, thousands (BLS establishment survey)'),
    ('cpi', 'CPI Inflation', 'CPIAUCSL', 'yoy', '%', 'All items, year over year (BLS)'),
    ('core_cpi', 'Core CPI', 'CPILFESL', 'yoy', '%', 'Excluding food and energy, year over year (BLS)'),
    ('core_pce', 'Core PCE', 'PCEPILFE', 'yoy', '%', "Fed's preferred gauge, year over year (BEA)"),
    ('wages', 'Wage Growth', 'CES0500000003', 'yoy', '%', 'Average hourly earnings, private sector, year over year (BLS)'),
]


def update_macro():
    old = {r['key']: r for r in (load('macro.json', {}) or {}).get('rows', [])}
    rows = []
    F = 'https://fred.stlouisfed.org/series/'
    start = (NOW.date() - timedelta(days=5 * 366)).isoformat()
    for i, (key, name, sid, tf, unit, note) in enumerate(MACRO):
        try:
            s = fred(sid, start)
            if tf == 'level':
                v = [(dt, val) for dt, val in s]
            elif tf == 'diff':
                v = [(s[k][0], round(s[k][1] - s[k - 1][1])) for k in range(1, len(s))]
            else:
                mp = dict(s)
                v = [(dt, round((val / mp[date(dt.year - 1, dt.month, 1)] - 1) * 100, 1)) for dt, val in s if date(dt.year - 1, dt.month, 1) in mp]
            v = v[-37:]
            rows.append(dict(key=key, order=i, name=name, unit=unit, note=note, series=sid, url=F + sid,
                             latest=v[-1][1], period=v[-1][0].isoformat(), prev=v[-2][1], prev_period=v[-2][0].isoformat(),
                             year_ago=v[-13][1] if len(v) >= 13 else None, hist=[[dt.isoformat(), x] for dt, x in v]))
            ok('macro:' + key, f'{v[-1][1]}{unit} for {v[-1][0]:%b %Y}')
        except Exception as e:  # noqa: BLE001
            fail('macro:' + key, e)
            if key in old:
                o = dict(old[key]); o['stale'] = True; rows.append(o)
    # real GDP growth, year on year, for the Bank House Views comparison (kept outside rows so the macro cards don't change)
    gdp = (load('macro.json', {}) or {}).get('gdp')
    try:
        s = fred('GDPC1', start); mp = dict(s)
        v = [(dt, round((val / mp[date(dt.year - 1, dt.month, 1)] - 1) * 100, 1)) for dt, val in s if date(dt.year - 1, dt.month, 1) in mp]
        q = (v[-1][0].month - 1) // 3 + 1
        gdp = dict(latest=v[-1][1], period=v[-1][0].isoformat(), label=f"{q}Q{v[-1][0]:%y}", series='GDPC1', url=F + 'GDPC1', note='Real GDP, % change from a year earlier')
        gdp['hist'] = [[dt.isoformat(), x] for dt, x in v[-16:]]
        ok('macro:gdp', f"{gdp['latest']}% y/y {gdp['label']}")
    except Exception as e:  # noqa: BLE001
        fail('macro:gdp', e)
        if gdp: gdp['stale'] = True
    # Fed funds upper bound, daily, for the House Views sparkline (weekly points, 2 years)
    fedh = (load('macro.json', {}) or {}).get('fed_hist')
    try:
        s = fred('DFEDTARU', (NOW.date() - timedelta(days=2 * 366)).isoformat())
        fedh = [[dt.isoformat(), x] for dt, x in s[::5]] + ([[s[-1][0].isoformat(), s[-1][1]]] if (len(s) - 1) % 5 else [])
        ok('macro:fed_hist', f'{len(fedh)} points')
    except Exception as e:  # noqa: BLE001
        fail('macro:fed_hist', e)
    save('macro.json', {'rows': rows, 'gdp': gdp, 'fed_hist': fedh, 'updated': STATUS['run_at']})


def main():
    for fn in (update_indexes, update_themes, update_yields, update_spreads, update_ust_hist, update_policy, update_fed_odds, update_macro, update_headlines):
        try:
            fn()
        except Exception as e:  # noqa: BLE001
            fail(fn.__name__, traceback.format_exc(limit=2))
    bad = [k for k, v in STATUS['sources'].items() if not v['ok']]
    STATUS['failed'] = bad
    save('status.json', STATUS)
    print(f"done: {len(STATUS['sources']) - len(bad)} ok, {len(bad)} failed {bad}")


if __name__ == '__main__':
    main()
