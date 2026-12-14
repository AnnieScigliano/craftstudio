// Transition overlay (flash + whoosh streaks), P.transition.frames long, transparent. Place it on V2
// centred on the cut; pair it with the FilmCraft zoom punch (kit/filmcraft/presets/whoosh-zoom.json)
// on the outgoing/incoming clips. Comp "Transition".

var X = P.transition;
var W = P.frame.width, H = P.frame.height;
var n = X.frames, dur = F(n);
var comp = newComp("Transition", dur, P.colors.ink);
var mid = dur / 2;

// diagonal streaks sweeping bottom-left -> top-right through the cut
var cols = [X.streak, P.colors.bone, X.streak, P.colors.leaf];
for (var i = 0; i < 4; i++) {
  var w = W * (0.10 + 0.07 * i), h = H * 1.9;
  var s = pill(comp, { w: w, h: h, radius: w / 2, fill: cols[i], name: "streak " + (i + 1) });
  var L = s.layer;
  tf(L, "Rotation").setValue(28);
  var off = (i - 1.5) * W * 0.22;
  var lag = F(i * 0.5);
  keys(tf(L, "Position"), [[0 + lag, [-W * 0.9 + off, H * 0.5]], [dur - F(1) + lag * 0.3, [W * 1.9 + off, H * 0.5]]], [20, 20]);
  keys(tf(L, "Opacity"), [[0, 0], [mid - F(1), 85 - i * 12], [dur, 0]], "smooth");
  if (X.zoomBlur) {
    // soft edges: Gaussian blur across the streak (layer space, before rotation). Directional
    // "ADBE Motion Blur" looks closer to a whoosh but costs ~45 s/frame at 1080x1920 in 0.26.0.
    var gb = L.property("Effects").addProperty("ADBE Gaussian Blur 2");
    try { gb.property("Blurriness").setValue(w * 0.35); gb.property("Blur Dimensions").setValue(2); } catch (e) { writeLn("blur: " + e); }
  }
}
// white flash peaking on the cut
var fl = comp.layers.addSolid(hex(X.flashColor), "flash", W, H, 1);
keys(tf(fl, "Opacity"), [[mid - F(2), 0], [mid, X.flashPeak], [mid + F(3), 0]], "smooth");
save("transition");
