// End card / CTA (pipeline variant of kit/effectcraft/templates/endcard.jsx): full-frame ink with the
// kit's olive glow, an optional mark image at the top, kicker (Cormorant), verb (tracked caps), the
// keyword chip that pops and breathes, a subline, an optional avatar and up to two credit lines.
// Comp "EndCard" (opaque), P.duration seconds. Params: P.o (images are files in P.out.dir).
var E = P.o;
var W = P.frame.width, H = P.frame.height;
var dur = P.duration;
var comp = newComp("EndCard", dur, E.bg);
comp.layers.addSolid(hex(E.bg), "background", W, H, 1);
var cx = W / 2;
var glow = ellipse(comp, { d: W * 0.95, fill: P.colors.olive, name: "glow" });
tf(glow, "Position").setValue([cx, E.chipY * H]);
tf(glow, "Opacity").setValue(28);
var gb = glow.property("Effects").addProperty("ADBE Gaussian Blur 2");
try { gb.property("Blurriness").setValue(260); } catch (e) { writeLn("blur: " + e); }
keys(tf(glow, "Scale"), [[0, [70, 70]], [dur, [100, 100]]], "smooth");

function img(file, heightPx, yFrac, name) {
  var it = app.project.importFile(new ImportOptions(new File(P.out.dir + "/" + file)));
  var L = comp.layers.add(it);
  var sc = 100 * heightPx / it.height;
  tf(L, "Scale").setValue([sc, sc]);
  tf(L, "Position").setValue([cx, yFrac * H]);
  L.name = name;
  return L;
}
function line_(text, font, sizeFrac, color, yFrac, name, extra) {
  var o = { text: text, font: font, size: Math.round(sizeFrac * H), fill: color, name: name };
  for (var k in (extra || {})) o[k] = extra[k];
  var t = textLayer(comp, o);
  centreAnchor(t);
  tf(t, "Position").setValue([cx, yFrac * H]);
  return t;
}
function rise(L, t, y) {
  keys(tf(L, "Position"), [[t, [cx, y + 0.02 * H]], [t + F(9), [cx, y]]], "snap");
  keys(tf(L, "Opacity"), [[t, 0], [t + F(5), 100]], "smooth");
}
var mark = E.mark ? img(E.mark, E.markHeight, E.markY, "mark") : null;
var kicker = line_(E.kicker, E.kickerFont, E.kickerSizeFrac, E.kickerColor, E.kickerY, "kicker");
var verb = line_(E.verb, E.bodyFont, E.verbSizeFrac, E.kickerColor, E.verbY, "verb", { tracking: 120, caps: true });
var kw = line_(E.keyword, E.bodyFont, E.keywordSizeFrac, E.keywordText, E.chipY, "keyword", { tracking: 40 });
var kr = rectOf(kw);
var chip = pill(comp, { w: kr.width + 0.9 * E.keywordSizeFrac * H, h: kr.height + 0.62 * E.keywordSizeFrac * H,
                        radius: 0.3 * E.keywordSizeFrac * H, fill: E.keywordFill, name: "chip" });
tf(chip.layer, "Position").setValue([cx, E.chipY * H]);
dropShadow(chip.layer, { color: P.colors.ink, opacity: 150, distance: 10, softness: 40 });
kw.parent = chip.layer;
tf(kw, "Position").setValue([0, 0]);
kw.moveToBeginning();
var sub = line_(E.sub, E.bodyFont.split("/")[0] + "/Medium", E.subSizeFrac, E.subColor, E.subY, "sub");
var av = E.avatar ? img(E.avatar, E.avatarHeight, E.avatarY, "avatar") : null;
var cr = [];
for (var c = 0; c < (E.credits || []).length; c++) {
  cr.push(line_(E.credits[c], E.bodyFont.split("/")[0] + (c ? "/Medium" : "/SemiBold"), E.creditSizeFrac * (c ? 0.86 : 1),
                c ? E.credit2Color : E.creditColor, E.creditY + c * E.creditGap, "credit" + c));
}
if (mark) rise(mark, 0, E.markY * H);
rise(kicker, F(3), E.kickerY * H);
rise(verb, F(8), E.verbY * H);
keys(tf(chip.layer, "Scale"), [[F(12), [0, 0]], [F(16), [112, 112]], [F(20), [97, 97]], [F(23), [100, 100]],
                              [F(43), [100, 100]], [F(55), [105, 105]], [F(67), [100, 100]], [F(79), [105, 105]], [F(91), [100, 100]]], "smooth");
rise(sub, F(19), E.subY * H);
if (av) { var s0 = tf(av, "Scale").value; keys(tf(av, "Scale"), [[F(22), [0, 0]], [F(27), [s0[0] * 1.08, s0[1] * 1.08]], [F(31), s0]], "smooth"); }
for (var q = 0; q < cr.length; q++) rise(cr[q], F(28 + 3 * q), (E.creditY + q * E.creditGap) * H);
save("endcard");
