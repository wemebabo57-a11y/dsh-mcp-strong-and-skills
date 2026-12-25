import test from 'node:test';
import assert from 'node:assert/strict';
import { assertPublicUrl, setLookupTransport } from '../src/net-policy.mjs';

test('SSRF policy blocks loopback, private, link-local, metadata and reserved addresses', async () => {
  for (const target of [
    'http://localhost/secret', 'http://127.0.0.1/secret', 'http://10.0.0.8/private',
    'http://172.16.0.1/private', 'http://192.168.1.1/private', 'http://169.254.169.254/latest/meta-data',
    'http://100.64.0.1/private', 'http://198.18.0.1/private', 'http://224.0.0.1/private',
    'http://[::1]/secret', 'http://[fc00::1]/private', 'http://[fe80::1]/private',
    'http://[::ffff:127.0.0.1]/secret', 'http://[64:ff9b::7f00:1]/secret',
    'http://metadata.google.internal/computeMetadata/v1/',
  ]) {
    await assert.rejects(() => assertPublicUrl(target), error => error.code === 'WEB_BLOCKED_URL', target);
  }
});

test('SSRF policy returns the pinned public address and honors allowPrivate', async () => {
  assert.deepEqual(await assertPublicUrl('https://93.184.216.34/'), { address: '93.184.216.34', family: 4 });
  assert.deepEqual(await assertPublicUrl('https://[2606:2800:220:1:248:1893:25c8:1946]/'), { address: '2606:2800:220:1:248:1893:25c8:1946', family: 6 });
  assert.equal(await assertPublicUrl('http://127.0.0.1/private', true), null);
});

test('DNS resolution fails closed for private, mixed, empty and failed answers', async t => {
  t.after(() => setLookupTransport(null));
  setLookupTransport(async () => [{ address: '93.184.216.34', family: 4 }]);
  assert.deepEqual(await assertPublicUrl('https://example.test/'), { address: '93.184.216.34', family: 4 });
  setLookupTransport(async () => [{ address: '10.0.0.8', family: 4 }]);
  await assert.rejects(() => assertPublicUrl('https://example.test/'), error => error.code === 'WEB_BLOCKED_URL');
  setLookupTransport(async () => [{ address: '93.184.216.34', family: 4 }, { address: '127.0.0.1', family: 4 }]);
  await assert.rejects(() => assertPublicUrl('https://example.test/'), error => error.code === 'WEB_BLOCKED_URL');
  setLookupTransport(async () => []);
  await assert.rejects(() => assertPublicUrl('https://example.test/'), error => error.code === 'WEB_HTTP_FAILED');
  setLookupTransport(async () => { throw Object.assign(new Error('dns down'), { code: 'EAI_AGAIN' }); });
  await assert.rejects(() => assertPublicUrl('https://example.test/'), error => error.code === 'WEB_HTTP_FAILED');
});
