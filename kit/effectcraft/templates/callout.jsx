// Label / sticker callout: rounded pill with a label, a leader line drawn from the pill to a target
// point and a dot on the target. Entrance: dot pops, line draws on, pill pops with overshoot.
// Comp "Callout" (transparent). P.callout.x/y = pill centre, target = [x, y] being labelled.

// Default (measured, style-spec "labels"): typewriter part label, uppercase Inter SemiBold, bone with a
// thin ink outline, typed at typeCharsPerFrame, held typeHoldSeconds, hard out. No pill, no arrow.
// Variant style "pill": rounded sticker with a leader line and target dot (opt-in; the references
// use no stickers or arrows).
function typewriterLabel(C) {
  var W = P.frame.width, H = P.frame.height;
  var n = String(C.text).length;
  var typeS = F(Math.ceil(n / C.typeCharsPerFrame));
  var dur = typeS + C.typeHoldSeconds;
  var comp = newComp("Callout", dur, P.colors.ink);
  var size = Math.round(C.typeCapHeightFrac * H / C.typeCapRatio);
  var t = textLayer(comp, { text: C.text, caps: C.typeCaps, font: C.typeFont, size: size, fill: C.typeColor,
                            stroke: C.typeOutlinePx > 0 ? C.typeOutline : null, strokeWidth: 2 * C.typeOutlinePx,
                            tracking: 40, justify: C.typeJustify, name: "label" });
  var r = rectOf(t);
  var x = C.typeJustify === "left" ? C.typeX : C.typeX;
  tf(t, "Position").setValue([x, C.typeYFrac * H - r.top]);   // y = top of the caps
  dropShadow(t, { color: P.colors.ink, opacity: 40, distance: 2, softness: 6 });
  // typewriter: an Opacity 0 animator whose range Start runs 0 -> 100 % (characters), linear, no smoothness
  var an = t.property("ADBE Text Properties").property("ADBE Text Animators").addProperty("ADBE Text Animator");
  an.name = "typewriter";
  var sel = an.property("ADBE Text Selectors").addProperty("ADBE Text Selector");
  an.property("ADBE Text Animator Properties").addProperty("ADBE Text Opacity").setValue(0);
  try { sel.property("Advanced").property("Smoothness").setValue(0); } catch (e) { writeLn("smoothness: " + e); }
  keys(sel.property("ADBE Text Percent Start"), [[0, 0], [typeS, 100]], "linear");
  writeLn("typewriter label " + n + " chars, " + Math.round(typeS * P.frame.fps) + " frames, size " + size);
  save("callout");
}

var C = P.callout;
if (C.style === "typewriter") typewriterLabel(C); else pillCallout(C);

function pillCallout(C) {
var W = P.frame.width, H = P.frame.height;
var inS = F(C.inFrames), outS = F(C.outFrames);
var dur = inS * 2 + C.holdSeconds + outS;
var comp = newComp("Callout", dur, P.colors.ink);
var size = Math.round(C.sizeFrac * H);

var label = textLayer(comp, { text: C.text, font: C.font, size: size, fill: C.textColor, name: "label", tracking: 0 });
var r = centreAnchor(label);
var pw = r.width + 2 * C.padXFrac * size, ph = r.height + 2 * C.padYFrac * size * 1.6;
var pl = pill(comp, { w: pw, h: ph, fill: C.fill, stroke: C.outlineWidth > 0 ? C.outline : null, strokeWidth: C.outlineWidth, name: "callout" });
tf(pl.layer, "Position").setValue([C.x, C.y]);
dropShadow(pl.layer, { color: P.colors.ink, opacity: 90, distance: 6, softness: 24 });
label.parent = pl.layer;
tf(label, "Position").setValue([0, 0]);
label.moveToBeginning();

// leader line: from the target to the nearest point on the pill's edge
var tx = C.target[0], ty = C.target[1];
var ex = Math.max(C.x - pw / 2 + ph / 2, Math.min(C.x + pw / 2 - ph / 2, tx));
var ey = ty > C.y ? C.y + ph / 2 : C.y - ph / 2;
if (Math.abs(ty - C.y) < ph / 2) { ex = tx > C.x ? C.x + pw / 2 : C.x - pw / 2; ey = C.y; }
var dotD = Math.round(size * 0.62);
// stop the line at the dot's rim
var dx = ex - tx, dy = ey - ty, dl = Math.sqrt(dx * dx + dy * dy) || 1;
var sx = tx + dx / dl * dotD * 0.5, sy = ty + dy / dl * dotD * 0.5;
var ln = line(comp, [[sx, sy], [ex, ey]], { color: C.lineColor, width: C.lineWidth, name: "leader" });
var dot = ellipse(comp, { d: dotD, fill: C.dotColor, stroke: C.lineColor, strokeWidth: C.lineWidth, name: "target" });
tf(dot, "Position").setValue([tx, ty]);
dropShadow(ln.layer, { color: P.colors.ink, opacity: 110, distance: 2, softness: 8 });
dropShadow(dot, { color: P.colors.ink, opacity: 110, distance: 2, softness: 10 });

var outAt = dur - outS;
keys(tf(dot, "Scale"), [[0, [0, 0]], [F(3), [125, 125]], [F(6), [100, 100]], [outAt, [100, 100]], [dur, [0, 0]]], "smooth");
keys(ln.trimEnd, [[F(2), 0], [F(2) + inS, 100]], "snap");
keys(tf(ln.layer, "Opacity"), [[outAt, 100], [dur, 0]], "linear");
var pIn = F(2) + inS * 0.6;
keys(tf(pl.layer, "Scale"), [[pIn, [0, 0]], [pIn + F(3), [108, 108]], [pIn + F(6), [100, 100]], [outAt, [100, 100]], [dur, [0, 0]]], "smooth");
writeLn("callout pill " + Math.round(pw) + "x" + Math.round(ph));
save("callout");
}
