// OSHI ARENA 2 (3.0) - live order-book prices and a new look. Paste this whole file into the btc Worker.
// Part 1 is the brain. Same 500 strategies and rules, but every buy and sale now happens at a price that was really there, for the whole bet, a second after the decision.
// Every score starts again at $0, because the old ones came from prices that ran behind. The old scores are kept in the database, in their own row ("arena15old").
// Part 2 is the look: the page for this link. The plain old page is still there, at /old
// Nothing new to set up: it uses the database (DB), the PIN and the every-minute timer this Worker already has. Paper only. Nothing in here can place an order.

// ======================================== PART 1: THE BRAIN ========================================
__ENGINE__

// ======================================== PART 2: THE LOOK ========================================
const LOOK = (() => {
__LIFTED__
__LOOK__
return { has, fetch: fetchLook, cron };
})();

export default {
  async fetch(req, env, ctx) {
    const u = new URL(req.url);
    if (u.pathname === "/old") return ENGINE.fetch(new Request(new URL("/", u), { headers: req.headers }), env, ctx);
    if (LOOK.has(u.pathname)) try { return await LOOK.fetch(req, env); } catch (e) { console.log("look error", String(e).slice(0, 160)); if (u.pathname !== "/") return new Response('{"error":"Something went wrong."}', { status: 500, headers: { "content-type": "application/json" } }); } // if the new page can't be served, the old one is
    return ENGINE.fetch(req, env, ctx);
  },
  // the look never holds up the brain: alerts go out after a buy or sale is saved, the daily score once the brain's minute is over
  async scheduled(event, env, ctx) {
    const W = [], bad = (e) => console.log("look: timer", String(e).slice(0, 160)); let Q = Promise.resolve(), waiting = 0;
    const tell = () => { if (waiting) return; waiting = 1; Q = Q.then(() => { waiting = 0; return LOOK.cron(env, 1); }).catch(bad); ctx.waitUntil(Q); };
    await ENGINE.scheduled(event, env, { waitUntil: (p) => { W.push(p); ctx.waitUntil(p); } }, tell);
    ctx.waitUntil(Promise.allSettled(W).then(() => Q).then(() => LOOK.cron(env)).catch(bad));
  },
};
