// OSHI ARENA 2 (2.2.1) - the same Arena 2, with a whole new look. Paste this whole file into the btc Worker.
// Part 1 is the brain: letter for letter the code that was already running (2.1). Same 500 strategies, same rules, same scores, same settings, same answers for Oshi and the crew app.
// Part 2 is the look: a new page for this same link. The old page is still there, at /old
// Nothing new to set up: it uses the database (DB), the PIN and the every-minute timer this Worker already has. Paper only. Nothing in here can place an order.

// ======================================== PART 1: THE BRAIN (unchanged) ========================================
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
  // the brain runs exactly as before. Only when its minute is over does the look write down the score and send alerts
  async scheduled(event, env, ctx) {
    const W = []; await ENGINE.scheduled(event, env, { waitUntil: (p) => { W.push(p); ctx.waitUntil(p); } });
    ctx.waitUntil(Promise.allSettled(W).then(() => LOOK.cron(env)).catch((e) => console.log("look: timer", String(e).slice(0, 160))));
  },
};
