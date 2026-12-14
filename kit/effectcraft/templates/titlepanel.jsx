// Variant (not the measured default): hook title card with two lines (serif display + tracked sans caps), optional ink backdrop panel and a
// gold rule that draws on between them. Kinetic entrance: rise + scale snap with a stagger; quick
// rise-out exit. Comp "Title" (transparent; set P.title.background to render over ink).

var T = P.titlePanel;
var W = P.frame.width, H = P.frame.height;
var inS = F(T.inFrames), outS = F(T.outFrames);
var dur = inS + F(T.staggerFrames * 2) + T.holdSeconds + outS;
var comp = newComp("TitlePanel", dur, P.colors.ink);
if (T.background) { var bgl = comp.layers.addSolid(hex(T.backdropColor), "background", W, H, 1); }

var maxW = T.maxWidthFrac * W;
function fitted(o) {
  var t = textLayer(comp, o);
  var r = rectOf(t);
  if (r.width > maxW) {           // shrink to fit, then re-measure
    var st = t.property("Source Text"), d = st.value;
    d.fontSize = Math.floor(o.size * maxW / r.width);
    st.setValue(d);
  }
  return t;
}
var s1 = Math.round(T.line1SizeFrac * H), s2 = Math.round(T.line2SizeFrac * H);
var l1 = fitted({ text: T.line1, font: T.line1Font + (T.line1Italic ? "" : ""), size: s1, fill: T.line1Color, name: "line1", tracking: -10 });
if (T.line1Italic) { var st1 = l1.property("Source Text"), d1 = st1.value; d1.fontStyle = "Italic"; st1.setValue(d1); }
var l2 = fitted({ text: T.line2, font: T.line2Font, size: s2, fill: T.line2Color, name: "line2", tracking: T.line2Tracking, caps: T.line2Caps });
var r1 = centreAnchor(l1), r2 = centreAnchor(l2);

var gap = T.gapFrac * H;
var ruleH = T.rule ? Math.max(4, Math.round(H * 0.0025)) : 0;
var blockH = r1.height + gap + ruleH + gap + r2.height;
var top = T.yFrac * H - blockH / 2;
var y1 = top + r1.height / 2, yr = top + r1.height + gap + ruleH / 2, y2 = yr + ruleH / 2 + gap + r2.height / 2;
var cx = W / 2, rise = T.riseFrac * H;

var t0 = 0, t1 = F(T.staggerFrames), t2 = F(T.staggerFrames * 2);
var outAt = dur - outS;

function enter(L, y, ts) {
  keys(L.property("ADBE Transform Group").property("Position"), [[ts, [cx, y + rise]], [ts + inS, [cx, y]], [outAt, [cx, y]], [dur, [cx, y - rise * 0.6]]], "snap");
  keys(L.property("ADBE Transform Group").property("Opacity"), [[ts, 0], [ts + inS * 0.5, 100], [outAt, 100], [dur, 0]], "smooth");
  keys(L.property("ADBE Transform Group").property("Scale"), [[ts, [94, 94]], [ts + inS, [100, 100]]], "snap");
}

if (T.backdrop) {
  var padX = 0.06 * W, padY = 0.035 * H;
  var pw = Math.min(W - 0.06 * W, Math.max(r1.width, r2.width) + 2 * padX);
  var pn = pill(comp, { w: pw, h: blockH + 2 * padY, radius: 0.022 * H, fill: T.backdropColor, name: "backdrop" });
  pn.layer.property("ADBE Transform Group").property("Position").setValue([cx, T.yFrac * H]);
  pn.layer.moveToEnd();
  if (T.background) bgl.moveToEnd();
  keys(pn.layer.property("ADBE Transform Group").property("Opacity"), [[t0, 0], [t0 + inS * 0.6, T.backdropOpacity], [outAt, T.backdropOpacity], [dur, 0]], "smooth");
  keys(pn.layer.property("ADBE Transform Group").property("Scale"), [[t0, [96, 88]], [t0 + inS, [100, 100]]], "snap");
}
enter(l1, y1, t0);
enter(l2, y2, t2);
if (T.rule) {
  var rw = Math.min(r1.width, r2.width) * 0.42;
  var ru = pill(comp, { w: rw, h: ruleH, radius: ruleH / 2, fill: T.ruleColor, name: "rule" });
  ru.layer.property("ADBE Transform Group").property("Position").setValue([cx, yr]);
  keys(ru.layer.property("ADBE Transform Group").property("Scale"), [[t1, [0, 100]], [t1 + inS, [100, 100]], [outAt, [100, 100]], [dur, [0, 100]]], "snap");
}
writeLn("r1 " + JSON.stringify(r1) + " r2 " + JSON.stringify(r2)); writeLn("title sizes " + s1 + "/" + s2 + " block " + Math.round(blockH));
save("titlepanel");
