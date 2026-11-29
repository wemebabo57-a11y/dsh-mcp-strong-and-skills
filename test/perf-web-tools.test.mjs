import test from 'node:test';
import assert from 'node:assert/strict';
import {
  WEB_CACHE_TTL_MS,
  WEB_OPEN_CACHE_BYTES,
  WEB_OPEN_CACHE_LIMIT,
  clearWebCache,
  runWebTool,
  setFetchTransport,
  setLookupTransport,
} from '../src/web-tools.mjs';

const DDG = [
  '<html><body>',
  '<a class="result__a" href="https://example.com/alpha">Alpha <b>Guide</b></a>',
  '<a class="result__snippet" href="https://example.com/alpha">Alpha snippet</a>',
  '</body></html>',
].join('');

const ALLOW = { config: { webAllowPrivate: true } };
// On an idle machine: STRONG_WEB_BENCHMARK=1 node --test test/perf-web-tools.test.mjs
const BENCHMARK = process.env.STRONG_WEB_BENCHMARK === '1';

function htmlResponse(html, { url = '', type = 'text/html; charset=utf-8' } = {}) {
  const response = new Response(html, { status: 200, headers: { 'content-type': type } });
  if (url) Object.defineProperty(response, 'url', { value: url, configurable: true });
  return response;
}

const STUB_LOOKUP = async () => [{ address: '93.184.216.34', family: 4 }];

async function withFetch(stub, run) {
  setFetchTransport(stub);
  setLookupTransport(STUB_LOOKUP);
  clearWebCache();
  try {
    return await run();
  } finally {
    setFetchTransport(null);
    setLookupTransport(null);
    clearWebCache();
  }
}

// The 3,000-paragraph benchmark uses roughly 300 KB of HTML to exercise extraction.
function bigPage(label, paragraphs = 3000) {
  const body = [];
  for (let index = 0; index < paragraphs; index++) {
    body.push('<p>' + label + ' paragraph ' + index + ' with enough words to exercise the extractor and the tag stripper.</p>');
    if (index % 20 === 0) body.push('<a href="/' + label + '/' + index + '">link ' + index + '</a>');
  }
  return '<html><head><title>' + label + ' page</title><meta name="description" content="' + label + ' desc"></head>'
    + '<body><script>var secret = 1;</script><style>.a{color:red}</style>' + body.join('') + '</body></html>';
}

function average(values) {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function openPage(target, maxChars = 4000) {
  return runWebTool({ action: 'open', target, maxChars }, ALLOW);
}

async function elapsedMs(run) {
  const started = performance.now();
  await run();
  return performance.now() - started;
}

test('cache policy stays bounded and documented', () => {
  assert.equal(WEB_CACHE_TTL_MS, 10 * 60 * 1000);
  assert.ok(WEB_OPEN_CACHE_LIMIT >= 1 && WEB_OPEN_CACHE_LIMIT <= 64, 'entry cap ' + WEB_OPEN_CACHE_LIMIT);
  assert.ok(WEB_OPEN_CACHE_BYTES >= 4 * 1024 * 1024, 'byte cap ' + WEB_OPEN_CACHE_BYTES);
  // A single page is capped at 2 MB by readText, so one entry can never exceed the budget.
  assert.ok(WEB_OPEN_CACHE_BYTES > 2 * 1024 * 1024);
});

test('a cached open returns the same page without refetching', async (t) => {
  const target = 'http://127.0.0.1/big-0';
  const page = bigPage('alpha', BENCHMARK ? 3000 : 20);
  let calls = 0;
  await withFetch(async url => {
    calls++;
    return htmlResponse(page, { url: String(url) });
  }, async () => {
    const first = await openPage(target);
    assert.equal(first.title, 'alpha page');
    assert.deepEqual(await openPage(target), first, 'hit output equals miss output');
    assert.equal(calls, 1, 'a cache hit must not touch the network');

    // Wall-clock thresholds belong in the isolated benchmark, not parallel CI.
    if (!BENCHMARK) return;
    const misses = [];
    for (let index = 1; index <= 5; index++) misses.push(await elapsedMs(() => openPage('http://127.0.0.1/big-' + index)));
    const hits = [];
    for (let index = 0; index < 100; index++) hits.push(await elapsedMs(() => openPage(target)));
    assert.equal(calls, 6, 'benchmark hits must not refetch');

    const missAvg = average(misses);
    const hitAvg = average(hits);
    t.diagnostic('open 300KB: miss ' + missAvg.toFixed(2) + 'ms, hit ' + hitAvg.toFixed(3) + 'ms (' + (missAvg / hitAvg).toFixed(0) + 'x)');
    assert.ok(hitAvg * 10 < missAvg, 'hit ' + hitAvg.toFixed(3) + 'ms vs miss ' + missAvg.toFixed(2) + 'ms');
    assert.ok(hitAvg < 1, 'hit must stay sub-millisecond, took ' + hitAvg.toFixed(3) + 'ms');
  });
});

test('one cached page serves every maxChars window without refetching', async () => {
  let calls = 0;
  const html = '<html><head><title>Window</title></head><body><p>' + 'word '.repeat(3000) + '</p></body></html>';
  await withFetch(async url => {
    calls++;
    return htmlResponse(html, { url: String(url) });
  }, async () => {
    const small = await openPage('http://127.0.0.1/window');
    const large = await openPage('http://127.0.0.1/window', 20000);
    assert.equal(calls, 1);
    assert.ok(small.text.length <= 4000);
    assert.equal(small.truncated, true);
    assert.ok(large.text.length > small.text.length);
    assert.equal(large.truncated, false);
    assert.ok(large.text.startsWith(small.text), 'a wider window extends the narrower one');
  });
});

test('open cache keys ignore tracking params, fragments and parameter order', async () => {
  let calls = 0;
  await withFetch(async url => {
    calls++;
    return htmlResponse('<html><head><title>Canon</title></head><body>canon body</body></html>', { url: String(url) });
  }, async () => {
    await openPage('http://127.0.0.1/canon?b=2&a=1&utm_source=feed#top');
    await openPage('http://127.0.0.1/canon?a=1&b=2');
    await openPage('http://127.0.0.1/canon?a=1&b=2&fbclid=abc');
    assert.equal(calls, 1);
  });
});

test('private-mode pages never satisfy a public-mode open', async () => {
  let calls = 0;
  await withFetch(async url => {
    calls++;
    return htmlResponse('<html><head><title>Local</title></head><body>local</body></html>', { url: String(url) });
  }, async () => {
    const allowed = await runWebTool({ action: 'open', target: 'http://127.0.0.1/local' }, ALLOW);
    assert.equal(allowed.title, 'Local');
    await assert.rejects(() => runWebTool({ action: 'open', target: 'http://127.0.0.1/local' }), error => error.code === 'WEB_BLOCKED_URL');
    assert.equal(calls, 1, 'the blocked public open never reached fetch');
  });
});

test('failed opens are never cached', async () => {
  let calls = 0;
  await withFetch(async () => {
    calls++;
    return htmlResponse('%%PDF-1.7', { type: 'application/pdf' });
  }, async () => {
    for (let index = 0; index < 2; index++) {
      await assert.rejects(() => runWebTool({ action: 'open', target: 'http://127.0.0.1/file.pdf' }, ALLOW), /不是网页文本/);
    }
    assert.equal(calls, 2);
  });
});

test('search cache keys ignore case, whitespace, full-width input and plain term order', async (t) => {
  let engineCalls = 0;
  await withFetch(async url => {
    if (String(url).includes('duckduckgo')) {
      engineCalls++;
      return htmlResponse(DDG);
    }
    return htmlResponse('<html><body></body></html>');
  }, async () => {
    const first = await runWebTool({ action: 'search', query: 'Alpha   Guide', limit: 1 }, ALLOW);
    assert.equal(engineCalls, 1);
    for (const query of ['alpha guide', '  ALPHA GUIDE  ', 'guide alpha', 'ＧＵＩＤＥ　ａｌｐｈａ']) {
      const again = await runWebTool({ action: 'search', query, limit: 1 }, ALLOW);
      assert.equal(again.query, query, 'the response still echoes the caller query');
      assert.deepEqual(again.results, first.results);
    }
    assert.equal(engineCalls, 1, 'normalized variants share one cache row');

    // Quoted phrases keep their exact order, so these two are distinct queries.
    await runWebTool({ action: 'search', query: '"alpha guide"' }, ALLOW);
    await runWebTool({ action: 'search', query: '"guide alpha"' }, ALLOW);
    assert.equal(engineCalls, 3, 'quoted phrases must not share an entry');
    t.diagnostic('5 normalized variants + 2 quoted phrases: ' + engineCalls + ' engine calls');
  });
});

test('a normalized search cache hit skips the engines', async (t) => {
  let calls = 0;
  const search = query => runWebTool({ action: 'search', query }, ALLOW);
  await withFetch(async url => {
    calls++;
    if (String(url).includes('duckduckgo')) {
      if (BENCHMARK) await new Promise(resolve => setTimeout(resolve, 20));
      return htmlResponse(DDG);
    }
    return htmlResponse('<html><body></body></html>');
  }, async () => {
    const first = await search('Slow  Probe');
    assert.equal(first.results[0]?.title, 'Alpha Guide');
    const callsAfterMiss = calls;
    assert.deepEqual((await search('slow probe')).results, first.results);
    assert.equal(calls, callsAfterMiss, 'a search cache hit must not call any engine');

    if (!BENCHMARK) return;
    const missMs = await elapsedMs(() => search('Other  Probe'));
    const callsAfterBenchmarkMiss = calls;
    const hits = [];
    for (let index = 0; index < 50; index++) hits.push(await elapsedMs(() => search('other probe')));
    assert.equal(calls, callsAfterBenchmarkMiss, 'benchmark hits must not call any engine');
    const hitAvg = average(hits);
    t.diagnostic('search 20ms engine: miss ' + missMs.toFixed(2) + 'ms, hit ' + hitAvg.toFixed(3) + 'ms (' + (missMs / hitAvg).toFixed(0) + 'x)');
    assert.ok(hitAvg * 5 < missMs, 'hit ' + hitAvg.toFixed(3) + 'ms vs miss ' + missMs.toFixed(2) + 'ms');
  });
});

test('open and search entries expire after the TTL and hits do not extend it', async (t) => {
  let now = 1_700_000_000_000;
  t.mock.method(Date, 'now', () => now);
  let version = 'v1';
  let openCalls = 0;
  let searchCalls = 0;
  await withFetch(async url => {
    if (String(url).includes('duckduckgo')) {
      searchCalls++;
      return htmlResponse(DDG);
    }
    openCalls++;
    return htmlResponse('<html><head><title>' + version + '</title></head><body>' + version + ' body</body></html>', { url: String(url) });
  }, async () => {
    assert.equal((await openPage('http://127.0.0.1/ttl')).title, 'v1');
    now += WEB_CACHE_TTL_MS - 1;
    assert.equal((await openPage('http://127.0.0.1/ttl')).title, 'v1');
    assert.equal(openCalls, 1, 'still inside the TTL');
    // A hit at TTL-1 must not have refreshed the timestamp: at TTL+1 the page is stale.
    now += 2;
    version = 'v2';
    assert.equal((await openPage('http://127.0.0.1/ttl')).title, 'v2');
    assert.equal(openCalls, 2, 'expired entries are refetched');

    await runWebTool({ action: 'search', query: 'ttl search' }, ALLOW);
    assert.equal(searchCalls, 1);
    now += WEB_CACHE_TTL_MS - 1;
    await runWebTool({ action: 'search', query: 'TTL  search' }, ALLOW);
    assert.equal(searchCalls, 1, 'normalized hit inside the TTL');
    now += 2;
    await runWebTool({ action: 'search', query: 'ttl search' }, ALLOW);
    assert.equal(searchCalls, 2, 'search entries expire without refreshing on hit');
  });
});

test('open cache evicts the least recently used entry at its entry cap', async () => {
  const fetched = [];
  await withFetch(async url => {
    fetched.push(new URL(String(url)).pathname);
    return htmlResponse('<html><head><title>' + String(url) + '</title></head><body>lru</body></html>', { url: String(url) });
  }, async () => {
    const total = WEB_OPEN_CACHE_LIMIT + 2;
    for (let index = 0; index < total; index++) await openPage('http://127.0.0.1/lru-' + index);
    assert.equal(fetched.length, total);

    await openPage('http://127.0.0.1/lru-' + (total - 1));
    assert.equal(fetched.length, total, 'the newest entry is still cached');
    await openPage('http://127.0.0.1/lru-0');
    assert.equal(fetched.length, total + 1, 'the oldest entry was evicted');
    assert.equal(fetched.filter(path => path === '/lru-0').length, 2);
  });
});
