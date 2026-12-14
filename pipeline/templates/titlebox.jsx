// Series title box (style-spec title_box): ink box at title_box.fill opacity, a small tracked kicker
// in gold over a Cormorant title line in bone. Static: rendered as one transparent PNG and held as a
// still in FilmCraft. Comp "TitleBox". Params: P.o = {kicker, title, yFrac, ...}.
var O = P.o;
var W = P.frame.width, H = P.frame.height;
var comp = newComp("TitleBox", 1, P.colors.ink);
var ks = Math.round(O.kickerSizeFrac * H), ts = Math.round(O.titleSizeFrac * H);
var kick = textLayer(comp, { text: O.kicker, caps: true, font: O.kickerFont, size: ks, fill: O.kickerColor, tracking: O.kickerTracking, name: "kicker" });
var title = textLayer(comp, { text: O.title, font: O.titleFont, size: ts, fill: O.titleColor, name: "title" });
if (O.titleItalic) { var st = title.property("Source Text"), d = st.value; d.fontStyle = (d.fontStyle && d.fontStyle !== "Regular" ? d.fontStyle + " " : "") + "Italic"; st.setValue(d); }
var rk = rectOf(kick), rt = rectOf(title);
var padX = O.padXFrac * ts, padY = O.padYFrac * ts, gap = O.gapFrac * ts;
var bw = Math.max(rk.width, rt.width) + 2 * padX, bh = rk.height + gap + rt.height + 2 * padY;
var cy = O.yFrac * H;
var box = pill(comp, { w: bw, h: bh, radius: O.radius, fill: O.fill, name: "box" });
tf(box.layer, "Position").setValue([W / 2, cy]);
tf(box.layer, "Opacity").setValue(O.fillOpacity);
var top = cy - bh / 2 + padY;
tf(kick, "Position").setValue([W / 2 - rk.width / 2 - rk.left, top - rk.top]);
tf(title, "Position").setValue([W / 2 - rt.width / 2 - rt.left, top + rk.height + gap - rt.top]);
kick.moveToBeginning(); title.moveToBeginning();
writeLn("titlebox " + Math.round(bw) + "x" + Math.round(bh));
save("titlebox");
