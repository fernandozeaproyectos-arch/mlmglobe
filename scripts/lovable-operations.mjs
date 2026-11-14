#!/usr/bin/env node
import { pathToFileURL } from 'node:url';

const paths = { news: '/api/public/monitor/tick', covers: '/api/public/news-media/tick' };

/** Uses existing authenticated server operations; never sends arbitrary SQL or a service-role key. */
export async function operate(action, env = process.env, fetchImpl = fetch) {
  if (!Object.hasOwn(paths, action)) throw new Error('Operation must be news or covers.');
  const rawOrigin = env.MLM_OPERATIONS_ORIGIN;
  const token = env.MLM_OPERATIONS_TOKEN;
  if (!rawOrigin || !token) throw new Error('Configure MLM_OPERATIONS_ORIGIN and the secret MLM_OPERATIONS_TOKEN in the Codex environment.');
  const origin = new URL(rawOrigin);
  if (origin.protocol !== 'https:' || origin.username || origin.password || origin.search || origin.hash || origin.pathname !== '/' || origin.port)
    throw new Error('MLM_OPERATIONS_ORIGIN must be a plain HTTPS origin without credentials, path, query or port.');
  if (!/^[\x21-\x7e]{32,}$/.test(token) || /[,\s]/.test(token)) throw new Error('The operations token is not valid.');
  const clean = value => String(value).split(token).join('[REDACTED]');
  let response;
  try {
    response = await fetchImpl(new URL(paths[action], origin), {
      method: 'POST', redirect: 'manual', signal: AbortSignal.timeout(240_000),
      headers: { authorization: `Bearer ${token}`, accept: 'application/json' },
    });
  } catch { throw new Error('Cannot reach the Lovable backend. Check the environment domain grant and connection; the operation may have reached the server, so inspect its result before retrying.'); }
  if (response.status >= 300 && response.status < 400) throw new Error('Backend redirected the request. Configure the authenticated backend origin; the token was not forwarded.');
  const body = clean(await response.text());
  if (!response.ok) throw new Error(`Lovable HTTP ${response.status}: ${body.slice(0, 1500)}`);
  let result;
  try { result = JSON.parse(body); } catch { throw new Error('The backend did not return JSON; check MLM_OPERATIONS_ORIGIN.'); }
  if (action === 'news' && !result.newsroom_version) throw new Error('Response is not from the RSS backend.');
  if (action === 'covers' && !result.media_version) throw new Error('Response is not from the cover-recovery backend.');
  return result;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const action = process.argv[2];
  if (action === '--help') {
    process.stdout.write('Usage: node scripts/lovable-operations.mjs news|covers\nRequired environment: MLM_OPERATIONS_ORIGIN, MLM_OPERATIONS_TOKEN (secret).\n');
  } else {
    try { process.stdout.write(`${JSON.stringify(await operate(action), null, 2)}\n`); }
    catch (error) { process.stderr.write(`${error.message}\n`); process.exitCode = 1; }
  }
}
