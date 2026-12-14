// End card / CTA: "¿Lo querés probar? — comentá [BEACON] — y te mando el link — @handle".
// Full-frame ink background (opaque), staggered rise-ins, the keyword chip pops and then breathes.
// Comp "EndCard".

var E = P.endCard;
var W = P.frame.width, H = P.frame.height;
var dur = E.seconds;
var comp = newComp("EndCard", dur, E.bg);
comp.layers.addSolid(hex(E.bg), "background", W, H, 1);
var cx = W / 2;

// soft olive glow behind the keyword
var glow = ellipse(comp, { d: W * 0.95, fill: P.colors.olive, name: "glow" });
tf(glow, "Position").setValue([cx, 0.55 * H]);
tf(glow, "Opacity").setValue(28);
var gb = glow.property("Effects").addProperty("ADBE Gaussian Blur 2");
try { gb.property("Blurriness").setValue(260); } catch (e) { writeLn("blur: " + e); }
keys(tf(glow, "Scale"), [[0, [70, 70]], [dur, [100, 100]]], "smooth");

function line_(text, font, sizeFrac, color, yFrac, name, extra) {
  var o = { text: text, font: font, size: Math.round(sizeFrac * H), fill: color, name: name };
  for (var k in (extra || {})) o[k] = extra[k];
  var t = textLayer(comp, o);
  centreAnchor(t);
  tf(t, "Position").setValue([cx, yFrac * H]);
  return t;
}
var kicker = line_(E.kicker, E.kickerFont, E.kickerSizeFrac, E.kickerColor, 0.36, "kicker");
var verb = line_(E.verb, E.bodyFont, E.verbSizeFrac, E.kickerColor, 0.455, "verb", { tracking: 120, caps: true });
var kw = line_(E.keyword, E.bodyFont, E.keywordSizeFrac, E.keywordText, 0.55, "keyword", { tracking: 40 });
var kr = rectOf(kw);
var chip = pill(comp, { w: kr.width + 0.9 * E.keywordSizeFrac * H, h: kr.height + 0.62 * E.keywordSizeFrac * H,
                        radius: 0.3 * E.keywordSizeFrac * H, fill: E.keywordFill, name: "chip" });
tf(chip.layer, "Position").setValue([cx, 0.55 * H]);
dropShadow(chip.layer, { color: P.colors.ink, opacity: 150, distance: 10, softness: 40 });
kw.parent = chip.layer;
tf(kw, "Position").setValue([0, 0]);
kw.moveToBeginning();
var sub = line_(E.sub, E.bodyFont.split("/")[0] + "/Medium", E.subSizeFrac, E.subColor, 0.635, "sub");
var handle = line_(E.handle, E.bodyFont.split("/")[0] + "/SemiBold", E.subSizeFrac * 0.9, E.handleColor, 0.86, "handle", { tracking: 40 });

function rise(L, t, y) {
  keys(tf(L, "Position"), [[t, [cx, y + 0.02 * H]], [t + F(9), [cx, y]]], "snap");
  keys(tf(L, "Opacity"), [[t, 0], [t + F(5), 100]], "smooth");
}
rise(kicker, 0, 0.36 * H);
rise(verb, F(5), 0.455 * H);
keys(tf(chip.layer, "Scale"), [[F(9), [0, 0]], [F(13), [112, 112]], [F(17), [97, 97]], [F(20), [100, 100]],
                              [F(40), [100, 100]], [F(52), [105, 105]], [F(64), [100, 100]], [F(76), [105, 105]], [F(88), [100, 100]]], "smooth");
rise(sub, F(16), 0.635 * H);
rise(handle, F(22), 0.86 * H);
save("endcard");
