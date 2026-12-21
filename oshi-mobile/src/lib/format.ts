export const usd = (x: number, sign = false) => (sign && x > 0 ? "+" : x < 0 ? "−" : "") + "$" + Math.abs(x).toFixed(2);
export const price = (coin: string, x: number) => "$" + x.toLocaleString("en-US", { minimumFractionDigits: coin === "XRP" ? 4 : 2, maximumFractionDigits: coin === "XRP" ? 4 : 2 });
export const cents = (x: number | null | undefined) => (x == null ? "—" : Math.round(x) + "¢");
export const mmss = (s: number) => { const v = Math.max(0, Math.floor(s)); return Math.floor(v / 60) + ":" + String(v % 60).padStart(2, "0"); };
export const ago = (s: number) => (s < 60 ? Math.round(s) + "s ago" : s < 3600 ? Math.round(s / 60) + "m ago" : Math.round(s / 3600) + "h ago");
export const pct = (n: number, d: number) => (d ? Math.round((n / d) * 100) + "%" : "—");
export const when = (sec: number) => { const d = new Date(sec * 1000); return d.toLocaleDateString("en-US", { month: "short", day: "numeric" }) + " " + d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }); };
