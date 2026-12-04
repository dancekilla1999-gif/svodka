// ВРЕМЕННО (04.12.2026): разовая проверка удалений за 03.12 по разрешению владельца. Только чтение OLAP iiko. Удалить после проверки.
const crypto = require('node:crypto');
const { rpc } = require('../srv/lib/sb');
const { open } = require('../srv/lib/box');
const { Iiko } = require('../srv/lib/iiko');
const { send } = require('../srv/lib/common');
const HASH = '882ac8db83fb3524ae433b5bab3cb014a282088cd50f760852c2ce7bddd6ce2d';
const OWNER = '7dac46f7-9010-43d0-aeaf-70c2ed1b535e';
function ok(h) { const a = crypto.createHash('sha256').update(String(h || '').replace(/^Bearer /, '')).digest(); return crypto.timingSafeEqual(a, Buffer.from(HASH, 'hex')); }
async function readBody(req) { if (req.body && typeof req.body === 'object') return req.body; let s = ''; for await (const c of req) s += c; try { return JSON.parse(s || '{}'); } catch (e) { return {}; } }
module.exports = async function handler(req, res) {
  if (!ok(req.headers.authorization)) return send(res, 404, { error: 'not found' });
  const b = await readBody(req);
  const jobs = await rpc('sv_cron_jobs', { p_secret: process.env.CRON_SECRET || '' });
  const j = (jobs || []).find((x) => x.owner_id === OWNER && x.mode === 'iiko');
  if (!j) return send(res, 200, { error: 'no conn' });
  const c = new Iiko(j.base_url, j.login, open(j.pass_enc));
  const out = { depts: j.selected || j.departments };
  try {
    await c.auth();
    if (b.columns) {
      const cols = await c.columns(); const re = new RegExp(b.columns, 'i');
      out.columns = Object.keys(cols).filter((k) => re.test(k) || re.test((cols[k] && cols[k].name) || '')).map((k) => ({ k, n: cols[k].name, t: cols[k].type, g: cols[k].groupingAllowed, f: cols[k].filteringAllowed, a: cols[k].aggregationAllowed }));
    }
    out.olap = [];
    for (const q of (b.olap || []).slice(0, 6)) {
      try { out.olap.push(await c.olap(q)); } catch (e) { out.olap.push({ error: String(e.message).slice(0, 300) }); }
    }
  } catch (e) { out.error = String(e.message).slice(0, 200); }
  finally { await c.logout(); out.logout = true; }
  return send(res, 200, out);
};
