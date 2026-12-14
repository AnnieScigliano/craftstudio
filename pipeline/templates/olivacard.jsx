// Oliva on-screen text card (Oliva's parts are on-screen text only): ink panel, Oliva's avatar
// stepping out of the panel's left edge, a tracked gold label ("OLIVA · DATO") and the body text
// wrapped to the panel. Quick rise-in (inFrames), hard hold, short fade-out (outFrames).
// Comp "OlivaCard", P.duration seconds. Params: P.o = {label, text, avatar (file in P.out.dir), yFrac, ...}.
var O = P.o;
var W = P.frame.width, H = P.frame.height;
var dur = P.duration;
var comp = newComp("OlivaCard", dur, P.colors.ink);
var bs = Math.round(O.bodySizeFrac * H), ls = Math.round(O.labelSizeFrac * H);
var panelW = W - 2 * O.marginX;
var avW = O.avatar ? O.avatarWidth : 0;
var textX = O.marginX + O.padX + (avW ? avW + O.avatarGap : 0);
var maxW = O.marginX + panelW - O.padX - textX;

// greedy wrap by measuring each word once
var words = String(O.text).split(/\s+/), widths = [], tmp = [];
for (var i = 0; i < words.length; i++) {
  var m = textLayer(comp, { text: words[i], font: O.bodyFont, size: bs, fill: O.bodyColor, justify: "left" });
  widths.push(rectOf(m).width); tmp.push(m);
}
var sp = textLayer(comp, { text: "a a", font: O.bodyFont, size: bs, fill: O.bodyColor, justify: "left" });
var spW = rectOf(sp).width - 2 * widths[0] * 0; tmp.push(sp);
var aW = textLayer(comp, { text: "a", font: O.bodyFont, size: bs, fill: O.bodyColor, justify: "left" }); tmp.push(aW);
var space = spW - 2 * rectOf(aW).width;
for (var k = 0; k < tmp.length; k++) tmp[k].remove();
var lines = [], cur = "", curW = 0;
for (var j = 0; j < words.length; j++) {
  var add = (cur ? space : 0) + widths[j];
  if (cur && curW + add > maxW) { lines.push(cur); cur = words[j]; curW = widths[j]; }
  else { cur = cur ? cur + " " + words[j] : words[j]; curW += add; }
}
if (cur) lines.push(cur);

var lineH = bs * O.lineSpacing;
var capB = bs * 0.73;
var labelH = ls * 0.73;
var panelH = O.padY + labelH + O.labelGap + capB + (lines.length - 1) * lineH + O.padY + bs * 0.22;
if (avW) panelH = Math.max(panelH, O.avatarMinPanelH);
var top = O.yFrac * H;
var panel = pill(comp, { w: panelW, h: panelH, radius: O.radius, fill: O.fill, name: "panel" });
tf(panel.layer, "Position").setValue([W / 2, top + panelH / 2]);
tf(panel.layer, "Opacity").setValue(O.fillOpacity);
dropShadow(panel.layer, { color: P.colors.ink, opacity: 90, distance: 8, softness: 30 });
var bar = pill(comp, { w: 6, h: panelH - 2 * O.radius, radius: 3, fill: O.accent, name: "accent" });
tf(bar.layer, "Position").setValue([O.marginX + 3, top + panelH / 2]);

var lab = textLayer(comp, { text: O.label, caps: true, font: O.labelFont, size: ls, fill: O.labelColor, tracking: O.labelTracking, justify: "left", name: "label" });
var rl = rectOf(lab);
var y = top + O.padY + labelH;
tf(lab, "Position").setValue([textX - rl.left, y]);
var body = [];
y += O.labelGap + capB;
for (var li = 0; li < lines.length; li++) {
  var L = textLayer(comp, { text: lines[li], font: O.bodyFont, size: bs, fill: O.bodyColor, justify: "left", name: "line" + (li + 1) });
  tf(L, "Position").setValue([textX - rectOf(L).left, y + li * lineH]);
  body.push(L);
}
var av = null;
if (avW) {
  var it = app.project.importFile(new ImportOptions(new File(P.out.dir + "/" + O.avatar)));
  av = comp.layers.add(it);
  var sc = 100 * avW / it.width;
  tf(av, "Anchor Point").setValue([it.width / 2, it.height]);   // feet on the panel's bottom edge
  tf(av, "Scale").setValue([sc, sc]);
  tf(av, "Position").setValue([O.marginX + O.padX + avW / 2 - O.avatarNudge, top + panelH + O.avatarDrop]);
  dropShadow(av, { color: P.colors.ink, opacity: 110, distance: 4, softness: 14 });
}
var inS = F(O.inFrames), outS = F(O.outFrames), rise = O.riseFrac * H;
var all = [panel.layer, bar.layer, lab].concat(body);
if (av) all.push(av);
for (var q = 0; q < all.length; q++) {
  var P0 = tf(all[q], "Position").value;
  keys(tf(all[q], "Position"), [[0, [P0[0], P0[1] + rise]], [inS, P0]], "snap");
  var op = tf(all[q], "Opacity").value;
  keys(tf(all[q], "Opacity"), [[0, 0], [F(Math.max(1, Math.round(O.inFrames / 2))), op], [dur - outS, op], [dur, 0]], "linear");
}
for (var b = 0; b < body.length; b++) body[b].moveToBeginning();
lab.moveToBeginning();
if (av) av.moveToBeginning();
writeLn("oliva card lines=" + lines.length + " panel=" + Math.round(panelW) + "x" + Math.round(panelH));
save("olivacard");
