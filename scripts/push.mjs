/* 휴대폰에 "알림을 띄워라"는 신호만 보낸다. 내용은 앱(sw.js)에 있고, 금액 같은 정보는 보내지 않는다. */
import { createPrivateKey, sign } from 'node:crypto';

const raw = (process.env.PUSH_KEY || '').trim();
if (!raw) { console.log('PUSH_KEY가 아직 없어서 보내지 않았어요.'); process.exit(0); }
let key;
try { key = JSON.parse(Buffer.from(raw, 'base64url').toString()); new URL(key.endpoint); }
catch { console.error('PUSH_KEY가 올바르지 않아요. 앱에서 알림 키를 다시 복사해 넣어주세요.'); process.exit(1); }

const b64 = x => Buffer.from(x).toString('base64url');
const head = b64(JSON.stringify({ typ: 'JWT', alg: 'ES256' }));
const body = b64(JSON.stringify({ aud: new URL(key.endpoint).origin, exp: Math.floor(Date.now() / 1000) + 3600, sub: `https://github.com/${process.env.GITHUB_REPOSITORY || 'github'}` }));
const sig = sign('sha256', Buffer.from(`${head}.${body}`), { key: createPrivateKey({ key: key.jwk, format: 'jwk' }), dsaEncoding: 'ieee-p1363' });
const pub = b64(Buffer.concat([Buffer.from([4]), Buffer.from(key.jwk.x, 'base64url'), Buffer.from(key.jwk.y, 'base64url')]));

const r = await fetch(key.endpoint, { method: 'POST', headers: { TTL: '10800', Urgency: 'high', Authorization: `vapid t=${head}.${body}.${sig.toString('base64url')}, k=${pub}` } });
if (r.ok) console.log('알림을 보냈어요.');
else { console.error(`보내지 못했어요 (${r.status}). ${r.status === 404 || r.status === 410 ? '앱에서 알림을 다시 켜고 새 키를 넣어주세요.' : (await r.text()).slice(0, 200)}`); process.exit(1); }
