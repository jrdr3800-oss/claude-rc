// ===== 6.1.2 MOBILE LOOK: the same Oshi page, every colour moved to the Oshi Mobile palette (matte black, lime, emerald) =====
// Done on the served text, once per isolate: page code, features and layout are untouched. /?look=classic serves the old colours.
function lkHsl(r, g, b) { r /= 255; g /= 255; b /= 255; const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
  if (!d) return [0, 0, l]; const s = d / (1 - Math.abs(2 * l - 1)); let h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h *= 60; if (h < 0) h += 360; return [h, s, l]; }
function lkRgb(h, s, l) { const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = l - c / 2;
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return [r, g, b].map((v) => Math.max(0, Math.min(255, Math.round((v + m) * 255)))); }
function lkMap(r, g, b) {
  const [h, s, l] = lkHsl(r, g, b);
  if (s < 0.5 || l < 0.2 || l > 0.9) return lkRgb(140, Math.min(s, 0.08), l);   // backgrounds, lines, greys, text: neutral with a faint green cast (matte black)
  if (h >= 345 || h < 20) return [r, g, b];                                          // red / DOWN stays red
  if (h < 70) return [r, g, b];                                                      // gold / amber stays
  if (h < 165) return lkRgb(83, 0.86, Math.max(0.45, Math.min(0.66, l)));            // greens → lime (UP)
  if (h < 185) return lkRgb(158, 0.7, Math.max(0.35, Math.min(0.6, l)));             // teal → emerald
  if (h < 250) return lkRgb(83, 0.86, Math.max(0.45, Math.min(0.66, l)));            // cyan / sky / blue → lime
  return lkRgb(158, 0.7, Math.max(0.35, Math.min(0.6, l)));                          // purple / violet / pink-violet → emerald
}
const lkHex = (a) => "#" + a.map((v) => v.toString(16).padStart(2, "0")).join("");
function mobLook(t) {
  return t
    .replace(/#([0-9a-fA-F]{6})([0-9a-fA-F]{2})?(?![0-9a-zA-Z_-])/g, (m, x, al) => lkHex(lkMap(parseInt(x.slice(0, 2), 16), parseInt(x.slice(2, 4), 16), parseInt(x.slice(4, 6), 16))) + (al || ""))
    .replace(/rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*([,)])/g, (m, r, g, b, e) => { const [R, G, B] = lkMap(+r, +g, +b); return (m.startsWith("rgba") ? "rgba(" : "rgb(") + R + "," + G + "," + B + e; });
}
let PAGE_MOB = null;
