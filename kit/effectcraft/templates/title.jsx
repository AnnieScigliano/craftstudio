// Hook title (measured grammar, style-spec "title"): large two-tone block in the top third, built
// word by word (each word appears instantly every wordInterval s, no pop), held until the first cut
// (holdSeconds), then gone. Plain words: Inter, bone. *Accent* words: Cormorant Garamond italic, gold.
// Comp "Title" (transparent).

var T = P.title;
var W = P.frame.width, H = P.frame.height;
var comp = newComp("Title", T.holdSeconds, P.colors.ink);

// tokens: [{text, accent, br}]
var raw = String(T.text).split(/\s+/), toks = [];
for (var i = 0; i < raw.length; i++) {
  var w = raw[i];
  if (!w) continue;
  if (w === "/") { if (toks.length) toks[toks.length - 1].br = true; continue; }
  var acc = /^\*.*\*[.,!?…:;]*$/.test(w);
  toks.push({ text: w.replace(/\*/g, ""), accent: acc, br: false });
}
var capPx = T.capHeightFrac * H;
var plainSize = Math.round(capPx / T.plainCapRatio);
var accentSize = Math.round(capPx / T.accentCapRatio * T.accentBoost);
var strokeW = Math.round(T.strokeWidthFrac * plainSize);

var layers = [], rects = [];
for (var k = 0; k < toks.length; k++) {
  var tk = toks[k];
  var L = textLayer(comp, {
    text: tk.text, caps: T.caps && !tk.accent,
    font: tk.accent ? T.accentFont : T.plainFont, size: tk.accent ? accentSize : plainSize,
    fill: tk.accent ? T.accentColor : T.plainColor, stroke: strokeW > 0 ? T.stroke : null, strokeWidth: strokeW,
    justify: "left", name: "w" + (k + 1) + " " + tk.text
  });
  if (tk.accent && T.accentItalic) { var st = L.property("Source Text"), d = st.value; d.fontStyle = (d.fontStyle && d.fontStyle !== "Regular" ? d.fontStyle + " " : "") + "Italic"; st.setValue(d); }
  layers.push(L); rects.push(rectOf(L));
}

// greedy lines (explicit breaks honoured), centred, shared baseline per line
var maxW = T.maxWidthFrac * W, space = plainSize * T.wordSpacingFrac;
var lines = [], cur = [], curW = 0;
for (var j = 0; j < toks.length; j++) {
  var add = (cur.length ? space : 0) + rects[j].width;
  if (cur.length && curW + add > maxW) { lines.push({ idx: cur, w: curW }); cur = []; curW = 0; add = rects[j].width; }
  cur.push(j); curW += add;
  if (toks[j].br) { lines.push({ idx: cur, w: curW }); cur = []; curW = 0; }
}
if (cur.length) lines.push({ idx: cur, w: curW });
var lineH = plainSize * T.lineSpacing;
var blockH = (lines.length - 1) * lineH + capPx;
var firstBaseline = T.yFrac * H - blockH / 2 + capPx;

for (var li = 0; li < lines.length; li++) {
  var ln = lines[li], x = W / 2 - ln.w / 2, base = firstBaseline + li * lineH;
  for (var m = 0; m < ln.idx.length; m++) {
    var n = ln.idx[m], Ly = layers[n], r = rects[n];
    tf(Ly, "Position").setValue([x - r.left, base]);
    x += r.width + space;
    if (T.shadow && T.shadow.enabled) {
      var sz = toks[n].accent ? accentSize : plainSize;
      dropShadow(Ly, { color: T.shadow.color, opacity: T.shadow.opacity, distance: T.shadow.distanceFrac * sz, softness: T.shadow.softnessFrac * sz });
    }
    var t0 = T.reveal === "word" ? n * T.wordInterval : 0;
    if (t0 > 0) Ly.inPoint = t0;   // instant appearance, as measured (no fade/pop)
  }
}
writeLn("title words=" + toks.length + " lines=" + lines.length + " plain=" + plainSize + " accent=" + accentSize);
save("title");
