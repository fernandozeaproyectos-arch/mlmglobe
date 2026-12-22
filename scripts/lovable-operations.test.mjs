import { test } from 'node:test';
import assert from 'node:assert/strict';
import { operate } from './lovable-operations.mjs';
const env = { MLM_OPERATIONS_ORIGIN: 'https://project.example.com', MLM_OPERATIONS_TOKEN: 'a'.repeat(48) };
test('calls only the existing authenticated news operation', async () => {
  const result = await operate('news', env, async (url, options) => {
    assert.equal(url.href, 'https://project.example.com/api/public/monitor/tick');
    assert.equal(options.redirect, 'manual');
    assert.equal(options.headers.authorization, `Bearer ${env.MLM_OPERATIONS_TOKEN}`);
    return Response.json({ newsroom_version: 'rss-portal-recovery-v2', publishing: { published: 2 } });
  });
  assert.equal(result.publishing.published, 2);
});
test('does not forward a token through a redirect', async () => {
  let calls = 0;
  await assert.rejects(operate('news', env, async () => { calls++; return new Response(null, { status: 302, headers: { location: 'https://other.example.com' } }); }), /not forwarded/);
  assert.equal(calls, 1);
});
test('redacts a reflected token in errors', async () => {
  await assert.rejects(operate('news', env, async () => new Response(env.MLM_OPERATIONS_TOKEN, { status: 401 })), error => !error.message.includes(env.MLM_OPERATIONS_TOKEN) && error.message.includes('[REDACTED]'));
});
test('refuses missing credentials, arbitrary SQL operations and unsafe origins before fetching', async () => {
  const never = () => { throw new Error('must not fetch'); };
  await assert.rejects(operate('news', {}, never), /Configure/);
  await assert.rejects(operate('sql', env, never), /Operation/);
  await assert.rejects(operate('news', { ...env, MLM_OPERATIONS_ORIGIN: 'http://project.example.com' }, never), /HTTPS/);
});
test('does not mistake a website HTML response for successful publication', async () => {
  await assert.rejects(operate('news', env, async () => new Response('<html>Login</html>')), /did not return JSON/);
});

test('runs only the scheduled Instagram operation and checks its version', async () => {
  const result = await operate('instagram', env, async (url, options) => {
    assert.equal(url.pathname, '/api/public/social/tick');
    assert.equal(options.method, 'POST');
    return Response.json({ social_version: 'recovery-v2', skipped: 'disabled' });
  });
  assert.equal(result.skipped, 'disabled');
  await assert.rejects(operate('instagram', env, async () => Response.json({ media_version: 'archive' })), /instagram backend/);
});
