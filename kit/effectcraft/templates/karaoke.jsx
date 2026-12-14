// Karaoke word captions, data-driven from word timings.
// Input (from build.py): P.karaoke (style), P.groups = [{start, end, words: [{text, start, end}]}].
// Output comp "Karaoke": transparent background, one null per caption group (pop-in on its scale),
// one text layer per word (parented to the group null) whose Fill Color animator and scale
// switch on while the word is spoken.

var K = P.karaoke;
var W = P.frame.width, H = P.frame.height;
var dur = P.duration;
var comp = newComp("Karaoke", dur, P.colors.ink);

var size = Math.round(K.fontSizeFrac * H);
var strokeW = Math.max(0, Math.round(K.strokeWidthFrac * size));
var lineH = size * K.lineSpacing;
var maxW = K.maxWidthFrac * W;
var spaceW = K.wordSpacingFrac * size;
var cy = K.yFrac * H;

function fitLines(widths) {
  var lines = [], cur = [], curW = 0;
  for (var i = 0; i < widths.length; i++) {
    var add = (cur.length ? spaceW : 0) + widths[i];
    if (cur.length && curW + add > maxW) { lines.push({ idx: cur, w: curW }); cur = []; curW = 0; add = widths[i]; }
    cur.push(i); curW += add;
  }
  if (cur.length) lines.push({ idx: cur, w: curW });
  return lines;
}

for (var g = 0; g < P.groups.length; g++) {
  var grp = P.groups[g];
  var gIn = Math.max(0, grp.start - F(K.leadFrames));
  var gOut = grp.end;

  var nul = comp.layers.addNull();
  nul.name = "group " + (g + 1);
  nul.property("ADBE Transform Group").property("Anchor Point").setValue([0, 0]);
  nul.property("ADBE Transform Group").property("Position").setValue([W / 2, cy]);
  nul.inPoint = gIn; nul.outPoint = gOut;
  if (K.pop) pop(tf(nul, "Scale"), gIn, K.popFrames, K.popScales);   // measured default: hard swap, no pop
  if (K.fadeInFrames > 0) keys(nul.property("ADBE Transform Group").property("Opacity"), [[gIn, 0], [gIn + F(K.fadeInFrames), 100]], "linear");

  var layers = [], widths = [], rects = [];
  for (var w = 0; w < grp.words.length; w++) {
    var t = textLayer(comp, {
      text: grp.words[w].text, font: K.font, size: size, fill: K.fill,
      stroke: K.stroke, strokeWidth: strokeW, tracking: K.tracking,
      name: "g" + (g + 1) + "w" + (w + 1) + " " + grp.words[w].text
    });
    var r = centreAnchor(t);
    layers.push(t); rects.push(r); widths.push(r.width * Math.max(1, K.activeScale / 100));
  }

  var lines = fitLines(widths);
  var blockH = lines.length * lineH;
  for (var li = 0; li < lines.length; li++) {
    var ln = lines[li];
    var x = -ln.w / 2;
    // Words sit on a shared baseline: the box centre is offset by the cap-height box of each word.
    var baseY = -blockH / 2 + li * lineH + lineH / 2;
    for (var k = 0; k < ln.idx.length; k++) {
      var i = ln.idx[k];
      var L = layers[i];
      L.parent = nul;
      var r2 = rects[i];
      // anchor sits at the rect centre; baseline (y=0 in layer space) aligns to baseY + capH/2
      var capOffset = -(r2.top + r2.height / 2);
      L.property("ADBE Transform Group").property("Position").setValue([x + r2.width * Math.max(1, K.activeScale / 100) / 2, baseY + size * 0.36 - capOffset]);
      x += r2.width * Math.max(1, K.activeScale / 100) + spaceW;
      L.inPoint = gIn; L.outPoint = gOut;

      if (K.shadow && K.shadow.enabled) dropShadow(L, { color: K.shadow.color, opacity: K.shadow.opacity, distance: K.shadow.distanceFrac * size, softness: K.shadow.softnessFrac * size });

      var wd = grp.words[i];
      if (K.mode === "typewriter") {
        // Typewriter (Ani's default, 2026-12-14): each word types on at its spoken start, K.typeCharsPerFrame
        // characters per frame, never slower than the word itself; no colour highlight.
        var tStart = Math.max(gIn, wd.start);
        var nCh = String(wd.text).length;
        var tEnd = Math.min(tStart + F(Math.ceil(nCh / K.typeCharsPerFrame)), Math.max(tStart + F(1), wd.end));
        var ta = L.property("ADBE Text Properties").property("ADBE Text Animators").addProperty("ADBE Text Animator");
        ta.name = "typewriter";
        var tsel = ta.property("ADBE Text Selectors").addProperty("ADBE Text Selector");
        ta.property("ADBE Text Animator Properties").addProperty("ADBE Text Opacity").setValue(0);
        try { tsel.property("Advanced").property("Smoothness").setValue(0); } catch (e) { writeLn("smoothness: " + e); }
        keys(tsel.property("ADBE Text Percent Start"), (tStart > gIn + 0.001 ? [[gIn, 0]] : []).concat([[tStart, 0], [tEnd, 100]]), "linear");
        continue;
      }
      // Active-word highlight: Fill Color animator with hold keys.
      var wEnd = (i + 1 < grp.words.length) ? grp.words[i + 1].start : wd.end;
      if (K.highlightStays) wEnd = gOut;
      var anim = L.property("ADBE Text Properties").property("ADBE Text Animators").addProperty("ADBE Text Animator");
      anim.name = "highlight";
      anim.property("ADBE Text Selectors").addProperty("ADBE Text Selector");
      var fc = anim.property("ADBE Text Animator Properties").addProperty("ADBE Text Fill Color");
      var on = hex(K.highlight, 1), off = hex(K.fill, 1);
      var first = wd.start > gIn + 0.001;
      var ks = first ? [[gIn, off], [wd.start, on]] : [[gIn, on]];
      if (wEnd < gOut - 0.001) ks.push([wEnd, off]);
      keys(fc, ks, "hold");
      // Spoken-word lift: scale snap 100 -> active -> 100.
      if (K.activeScale && K.activeScale !== 100) {
        var sk = (first ? [[gIn, [100, 100]]] : []).concat([[Math.max(gIn, wd.start), [100, 100]], [Math.max(gIn, wd.start) + F(K.activeFrames), [K.activeScale, K.activeScale]]]);
        if (wEnd < gOut - 0.001) { sk.push([wEnd, [K.activeScale, K.activeScale]]); sk.push([wEnd + F(K.activeFrames), [100, 100]]); }
        keys(L.property("ADBE Transform Group").property("Scale"), sk, "snap");
      }
    }
  }
}
writeLn("groups=" + P.groups.length + " layers=" + comp.numLayers + " size=" + size + " stroke=" + strokeW);
save("karaoke");
