// Small source/disclosure tag (e.g. "recreación"): bone text on an ink pill. Static PNG.
// Comp "Tag". Params: P.o = {text, yFrac, ...}.
var O = P.o;
var W = P.frame.width, H = P.frame.height;
var comp = newComp("Tag", 1, P.colors.ink);
var s = Math.round(O.sizeFrac * H);
var t = textLayer(comp, { text: O.text, font: O.font, size: s, fill: O.textColor, tracking: O.tracking, name: "text" });
var r = rectOf(t);
var dotW = O.dot ? s * 0.62 : 0;
var bw = r.width + dotW + 2 * O.padXFrac * s, bh = r.height + 2 * O.padYFrac * s;
var cy = O.yFrac * H;
var box = pill(comp, { w: bw, h: bh, fill: O.fill, name: "box" });
tf(box.layer, "Position").setValue([W / 2, cy]);
tf(box.layer, "Opacity").setValue(O.fillOpacity);
if (O.dot) {
  var dot = ellipse(comp, { d: Math.round(s * 0.42), fill: O.dot, name: "dot" });
  tf(dot, "Position").setValue([W / 2 - bw / 2 + O.padXFrac * s + s * 0.2, cy]);
}
tf(t, "Position").setValue([W / 2 - bw / 2 + O.padXFrac * s + dotW - r.left, cy - r.height / 2 - r.top]);
t.moveToBeginning();
save("tag");
