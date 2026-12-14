// Lower third / identity tag: "Oliva · daimon". Ink panel wipes in from the left, a gold accent bar
// grows, the name (serif) and role (sans) slide in. Comp "LowerThird" (transparent).

var Lt = P.lowerThird;
var W = P.frame.width, H = P.frame.height;
var inS = F(Lt.inFrames), outS = F(Lt.outFrames);
var dur = inS + F(6) + Lt.holdSeconds + outS;
var comp = newComp("LowerThird", dur, P.colors.ink);
var ns = Math.round(Lt.nameSizeFrac * H), rs = Math.round(Lt.roleSizeFrac * H);

var nm = textLayer(comp, { text: Lt.name, font: Lt.nameFont, size: ns, fill: Lt.nameColor, justify: "left", name: "name" });
var rl = textLayer(comp, { text: Lt.separator.replace(/^\s+/, "") + Lt.role, font: Lt.roleFont, size: rs, fill: Lt.roleColor,
                           justify: "left", tracking: 60, name: "role" });
var rn = rectOf(nm), rr = rectOf(rl);
var padX = ns * 0.55, gap = ns * 0.32, barW = Math.max(6, Math.round(ns * 0.09));
var ph = ns * 1.45, pw = barW + padX + rn.width + gap + rr.width + padX;
var x0 = Lt.x, y = Lt.yFrac * H;

var panel = pill(comp, { w: pw, h: ph, radius: ph * 0.22, fill: Lt.fill, origin: "left", name: "panel" });
tf(panel.layer, "Position").setValue([x0, y]);
tf(panel.layer, "Opacity").setValue(Lt.fillOpacity);
var bar = pill(comp, { w: barW, h: ph * 0.56, radius: barW / 2, fill: Lt.accent, name: "accent" });
tf(bar.layer, "Position").setValue([x0 + padX * 0.6 + barW / 2, y]);

// name & role share a baseline; baseline sits so the cap height is centred in the panel
var baseline = y + ns * 0.30;
var nx = x0 + padX * 0.6 + barW + padX * 0.6;
tf(nm, "Position").setValue([nx - rn.left, baseline]);
var rx = nx + rn.width + gap;
tf(rl, "Position").setValue([rx - rr.left, baseline]);
nm.moveToBeginning(); rl.moveToBeginning();

var outAt = dur - outS;
keys(tf(panel.layer, "Scale"), [[0, [0, 100]], [inS, [100, 100]], [outAt, [100, 100]], [dur, [0, 100]]], "snap");
keys(tf(bar.layer, "Scale"), [[F(3), [100, 0]], [F(3) + inS * 0.8, [100, 100]], [outAt, [100, 100]], [dur - F(2), [100, 0]]], "snap");
function slide(L, x, y0, t) {
  keys(tf(L, "Position"), [[t, [x - ns * 0.6, y0]], [t + inS, [x, y0]]], "snap");
  keys(tf(L, "Opacity"), [[t, 0], [t + inS * 0.6, 100], [outAt - F(2), 100], [dur - F(3), 0]], "smooth");
}
slide(nm, nx - rn.left, baseline, F(4));
slide(rl, rx - rr.left, baseline, F(7));
writeLn("lower third " + Math.round(pw) + "x" + Math.round(ph));
save("lowerthird");
