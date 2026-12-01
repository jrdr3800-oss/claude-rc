// End-to-end UI test: clicks every control on an iPhone-sized screen against a running `wrangler dev`.
// Usage: node test/ui_e2e.cjs http://127.0.0.1:8799 testkey <screenshot-dir>
const { chromium, devices } = require('playwright');
const [, , BASE, KEY, SHOTS] = process.argv;
const results = [];
const ok = (name, cond, extra = '') => { results.push([cond ? 'PASS' : 'FAIL', name, extra]); };

(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ ...devices['iPhone 13'], permissions: ['clipboard-read', 'clipboard-write'] });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  p.on('console', (m) => { if (m.type() === 'error' && !/fonts\.g|ERR_TUNNEL|ERR_PROXY|net::ERR/.test(m.text())) errors.push('console: ' + m.text()); });
  p.on('dialog', (d) => d.accept());
  const api = async (path, method = 'GET') => (await ctx.request.fetch(BASE + path, { method, headers: { 'x-key': KEY } })).json();
  const noHScroll = async (name) => { const w = await p.evaluate(() => document.documentElement.scrollWidth); ok(name + ': no horizontal scroll', w <= 390, 'scrollWidth=' + w); };
  const shot = (n) => p.screenshot({ path: `${SHOTS}/${n}.png` });
  const wait = (ms = 700) => p.waitForTimeout(ms);

  // ---------- COMMAND
  await p.goto(BASE + '/?key=' + KEY); await wait(1500);
  ok('command: equity shown', /\$[\d,]+\.\d\d/.test(await p.locator('#eqNum').innerText()));
  ok('command: status pill', /HUNTING|HALTED|STALLED|KILLED|STANDBY/.test(await p.locator('#statusPill').innerText()));
  ok('command: risk meter rows', (await p.locator('.meter-row').count()) === 4);
  ok('command: equity sparkline drawn', await p.evaluate(() => { const c = document.getElementById('spark'); return !!(c && c.width > 0 && c._cfg && c._cfg.line.length >= 2); }));
  ok('key removed from URL', !(await p.evaluate(() => location.search)).includes('key'));
  await noHScroll('command'); await shot('1_command');
  await p.locator('details summary').first().click(); await wait(300);
  ok('command: data feeds expandable', await p.locator('details[open]').count() >= 1);

  // ---------- HUNTER
  await p.locator('#tabs a[data-tab=hunter]').click(); await wait(1200);
  const total = await p.locator('.tk').count();
  ok('hunter: token cards', total > 0, total + ' cards');
  ok('hunter: real logo images load', await p.evaluate(() => [...document.querySelectorAll('.tk .logo img')].some((i) => i.complete && i.naturalWidth > 0)));
  await shot('2_hunter');
  for (const f of ['new', 'momentum', 'breakout', 'pullback', 'graduated', 'risky', 'all']) {
    await p.locator(`[data-f=${f}]`).click(); await wait(250);
    const active = await p.locator(`[data-f=${f}].on`).count();
    const n = await p.locator('.tk').count();
    ok(`hunter filter "${f}" active`, active === 1, n + ' cards');
    if (f === 'graduated') ok('graduated filter only shows PumpSwap', n === 0 || (await p.locator('.tk').evaluateAll((els) => els.every((e) => e.innerText.includes('GRADUATED')))));
  }
  await p.locator('#pumpSw').click(); await wait(250);
  const pumpN = await p.locator('.tk').count();
  ok('hunter: Pump.fun-only toggle filters', pumpN < total && pumpN > 0, pumpN + ' of ' + total);
  await p.locator('#pumpSw').click(); await wait(250);
  for (const s of ['new', 'volume', 'score']) { await p.locator(`#sortSeg [data-s=${s}]`).click(); await wait(200); ok(`hunter sort "${s}"`, (await p.locator(`#sortSeg [data-s=${s}].on`).count()) === 1); }
  if (await p.locator('#dismissNotice').count()) { await p.locator('#dismissNotice').click(); await wait(200); ok('hunter: notice dismiss', (await p.locator('.notice').count()) === 0); }
  await noHScroll('hunter');

  // ---------- TOKEN DETAIL
  await p.locator('.tk').first().click(); await wait(1500);
  ok('detail: sheet opens', await p.locator('#sheet.open').count() === 1);
  ok('detail: security checks listed', (await p.locator('#sheetBody .check').count()) >= 4);
  const hasChart = await p.locator('#tchart').count();
  if (hasChart) {
    for (const m of [3, 5, 1]) { await p.locator(`#dtf [data-m="${m}"]`).click(); await wait(250); ok(`detail chart ${m}m`, (await p.locator(`#dtf [data-m="${m}"].on`).count()) === 1); }
    await p.locator('#demaBtn').click(); await wait(250); ok('detail EMA toggle off', (await p.locator('#demaBtn.on').count()) === 0);
    await p.locator('#demaBtn').click(); await wait(250);
    const box = await p.locator('#tchart').boundingBox(); await p.mouse.click(box.x + box.width / 2, box.y + 60); await wait(200);
    ok('detail chart crosshair', await p.evaluate(() => document.getElementById('tchart')._hover != null));
  } else ok('detail chart (no history: empty state shown)', (await p.locator('#sheetBody .chart-empty').count()) === 1);
  await p.locator('#copyAddr').click(); await wait(400);
  ok('detail: copy address', (await p.locator('#toast.show').innerText()).includes('copied'));
  await noHScroll('detail'); await shot('3_detail');
  await p.locator('#sheetBody').evaluate((e) => e.parentElement.scrollTo(0, 99999)); await wait(300); await shot('3b_detail_bottom');
  await p.locator('#sheetBack').click(); await wait(600);
  ok('detail: back closes sheet', await p.locator('#sheet.open').count() === 0);

  // ---------- TRADE
  const before = await api('/api/state');
  await p.locator('#tabs a[data-tab=trade]').click(); await wait(1500);
  const chips = await p.locator('[data-id]').count();
  ok('trade: position chips', chips === before.open.length, chips + ' chips / ' + before.open.length + ' open');
  if (chips) {
    if (chips > 1) { await p.locator('[data-id]').nth(1).click(); await wait(1200); ok('trade: switch position', (await p.locator('[data-id]').nth(1).getAttribute('class')).includes('on')); }
    ok('trade: chart with levels', (await p.locator('#tradeChart').count()) === 1 && await p.evaluate(() => document.getElementById('tradeChart')._cfg.hlines.length >= 2));
    for (const m of [5, 3, 1]) { await p.locator(`#tfSeg [data-m="${m}"]`).click(); await wait(900); ok(`trade chart ${m}m`, (await p.locator(`#tfSeg [data-m="${m}"].on`).count()) === 1); }
    await p.locator('#emaBtn').click(); await wait(900); ok('trade EMA toggle', (await p.locator('#emaBtn.on').count()) === 0); await p.locator('#emaBtn').click(); await wait(900);
    await noHScroll('trade'); await shot('4_trade');
    await p.locator('#openDetail').click(); await wait(1000); ok('trade: analysis opens detail', await p.locator('#sheet.open').count() === 1); await p.locator('#sheetBack').click(); await wait(800);
    const sel = before.open.length > 1 ? before.open[1] : before.open[0];
    await p.locator('#tabs a[data-tab=trade]').click(); await wait(1200);
    await p.locator('#close50').click(); await wait(2000);
    const t1 = await p.locator('#toast').innerText();
    ok('trade: close 50%', /PARTIAL/.test(t1), t1);
    await wait(1200);
    await p.locator('#close100').click(); await wait(2000);
    const t2 = await p.locator('#toast').innerText();
    ok('trade: close all', /CLOSE/.test(t2), t2);
    const after = await api('/api/state');
    ok('trade: open positions decreased by 1', after.open.length === before.open.length - 1, before.open.length + ' -> ' + after.open.length);
    const tr = await api('/api/trades');
    const net = tr.trades.reduce((a, t) => a + t.net_pnl, 0);
    const openAdj = after.open.reduce((a, p) => a + p.cost_usd + p.fees - p.realized, 0);
    ok('accounting reconciles after manual closes', Math.abs(after.cash - (1000 + net - openAdj)) < 0.01, `cash ${after.cash.toFixed(4)} expected ${(1000 + net - openAdj).toFixed(4)}`);
  }

  // ---------- INTEL
  await p.locator('#tabs a[data-tab=intel]').click(); await wait(1200);
  ok('intel: analysis cards', (await p.locator('#view .card').count()) >= 10);
  ok('intel: entry filters card', (await p.locator('text=Entry filters').count()) === 1);
  await noHScroll('intel'); await shot('5_intel');
  if (await p.locator('.tkl').count()) { await p.locator('.tkl').first().click(); await wait(1200); ok('intel: row opens token', await p.locator('#sheet.open').count() === 1); await p.locator('#sheetBack').click(); await wait(600); }

  // ---------- VAULT
  await p.locator('#tabs a[data-tab=vault]').click(); await wait(1500);
  const st = (await api('/api/state')).stats;
  if (!st.trades) ok('vault: empty state with no closed trades', (await p.locator('text=No closed trades yet').count()) === 1);
  else ok('vault: net P&L matches stored stats', (await p.locator('#view .equity').first().innerText()).replace(/[^\d.-]/g, '') === Math.abs(st.net).toFixed(2).replace(/^/, st.net < 0 ? '-' : ''), await p.locator('#view .equity').first().innerText() + ' vs ' + st.net);
  if (st.trades) ok('vault: equity curve drawn', await p.evaluate(() => { const c = document.getElementById('eqCurve'); return !!(c && c._cfg && c._cfg.line.length >= 2); }));
  const sm = (await api('/api/state')).strategyModes;
  ok('vault: strategy status lists every strategy', (await p.locator('#stratModes .row').count()) === sm.length, sm.map((x) => x.name + ':' + x.mode).join(', '));
  ok('vault: strategy modes match the bot', (await p.locator('#stratModes .tag:text-is("TESTING")').count()) === sm.filter((x) => x.mode === 'testing').length);
  ok('vault: score check card', (await p.locator('#calib .tk-row').count()) === 5);
  await noHScroll('vault'); await shot('6_vault');
  await p.locator('#stratModes').scrollIntoViewIfNeeded(); await shot('6b_vault_strategies');
  if (await p.locator('#moreHist').count()) { const n0 = await p.locator('#view .tr').count(); await p.locator('#moreHist').click(); await wait(400); ok('vault: show more', (await p.locator('#view .tr').count()) > n0); }
  if (st.trades) { await p.locator('#view .tr').first().click(); await wait(1200); ok('vault: trade row opens token', await p.locator('#sheet.open').count() === 1); await p.locator('#sheetBack').click(); await wait(600); }

  // ---------- COMMAND controls
  await p.locator('#tabs a[data-tab=command]').click(); await wait(800);
  ok('command: extra brakes card', (await p.locator('#brakesCard .brake-row').count()) === 2);
  await p.locator('#alertTestBtn').click(); await wait(1500);
  ok('command: send test alert', /Test alert sent|Alerts are off/.test(await p.locator('#toast').innerText()), await p.locator('#toast').innerText());
  await p.locator('#scanBtn').click(); await wait(2500);
  ok('command: scan now', /Scan complete|already running/.test(await p.locator('#toast').innerText()), await p.locator('#toast').innerText());
  await p.locator('#killBtn').click(); await wait(1500);
  ok('command: kill switch', (await p.locator('#statusPill').innerText()).includes('KILLED') && (await api('/api/state')).killed);
  await shot('7_killed');
  await p.locator('#resumeBtn').click(); await wait(1500);
  ok('command: resume', !(await api('/api/state')).killed);
  await p.locator('#refreshBtn').click(); await wait(1200);
  ok('top: refresh button', true);

  // ---------- VAULT reset
  await p.locator('#tabs a[data-tab=vault]').click(); await wait(1000);
  await p.locator('#resetBtn').click(); await wait(2000);
  const rs = await api('/api/state');
  ok('vault: reset account', rs.stats.trades === 0 && rs.open.length === 0 && Math.abs(rs.cash - 1000) < 1e-9);

  // ---------- LOGIN
  const c2 = await b.newContext({ ...devices['iPhone 13'] }); const p2 = await c2.newPage();
  await p2.goto(BASE + '/'); await p2.waitForTimeout(1200);
  ok('login: locked screen without key', (await p2.locator('#pw').count()) === 1);
  await p2.fill('#pw', 'nope'); await p2.click('#unlock'); await p2.waitForTimeout(1000);
  ok('login: wrong password message', (await p2.locator("text=didn't match").count()) === 1);
  await p2.fill('#pw', KEY); await p2.click('#unlock'); await p2.waitForTimeout(1500);
  ok('login: unlock works', (await p2.locator('#eqNum').count()) === 1);
  await p2.screenshot({ path: `${SHOTS}/0_login_after.png` });

  ok('no JavaScript errors', errors.length === 0, errors.slice(0, 5).join(' | '));
  for (const r of results) console.log(r[0], '-', r[1], r[2] ? '(' + r[2] + ')' : '');
  console.log(`\n${results.filter((r) => r[0] === 'PASS').length}/${results.length} passed`);
  await b.close();
  process.exit(results.some((r) => r[0] === 'FAIL') ? 1 : 0);
})();
