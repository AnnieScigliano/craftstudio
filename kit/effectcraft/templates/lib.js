// CraftStudio shared helpers for EffectCraft .jsx generators.
// build.py prepends `var P = {...resolved params...};` and this file to every template.
// ES5-style on purpose: it runs in EffectCraft's After Effects-style object model.

function hex(h, a) {
  h = String(h).replace("#", "");
  var c = [parseInt(h.substr(0, 2), 16) / 255, parseInt(h.substr(2, 2), 16) / 255, parseInt(h.substr(4, 2), 16) / 255];
  if (a !== undefined) c.push(a);
  return c;
}

function F(frames) { return frames / P.frame.fps; }   // frames -> seconds

function newComp(name, seconds, bg) {
  var c = app.project.items.addComp(name, P.frame.width, P.frame.height, 1, seconds, P.frame.fps);
  if (bg) c.bgColor = hex(bg);
  return c;
}

// Text layer with our style. o: {text, font, size, fill, stroke, strokeWidth, tracking, justify, caps}
function textLayer(comp, o) {
  var txt = o.caps ? String(o.text).toUpperCase() : String(o.text);
  var t = comp.layers.addText(txt);
  var st = t.property("Source Text");
  var d = st.value;
  // Fonts are "Family/Style" (e.g. "Inter/Bold"): a PostScript name such as "Inter-Bold" renders
  // but is stored as family "Inter-Bold" style "Regular", which breaks Lottie font matching.
  var fs = String(o.font).split("/");
  d.font = fs[0];
  if (fs[1]) d.fontStyle = fs[1];
  d.fontSize = o.size;
  d.fillColor = hex(o.fill);
  if (o.stroke && o.strokeWidth > 0) {
    d.applyStroke = true;
    d.strokeColor = hex(o.stroke);
    d.strokeWidth = o.strokeWidth;
    d.strokeOverFill = false;
  } else {
    d.applyStroke = false;
  }
  if (o.tracking !== undefined) d.tracking = o.tracking;
  if (o.justify) d.justification = o.justify === "left" ? ParagraphJustification.LEFT_JUSTIFY :
      (o.justify === "right" ? ParagraphJustification.RIGHT_JUSTIFY : ParagraphJustification.CENTER_JUSTIFY);
  st.setValue(d);
  if (o.name) t.name = o.name;
  return t;
}

// Bounding box of a text layer at time 0 (layer space).
function rectOf(layer) { return layer.sourceRectAtTime(0, false); }

// Put the anchor point at the visual centre of the layer's box, so scale pops from the middle.
function centreAnchor(layer) {
  var r = rectOf(layer);
  layer.property("ADBE Transform Group").property("Anchor Point").setValue([r.left + r.width / 2, r.top + r.height / 2]);
  return r;
}

// Keys: [[t, value], ...]. ease: "snap" (fast out, soft landing), "hold", "linear", "smooth" or
// [outInfluence, inInfluence] percentages.
function keys(prop, ks, ease) {
  for (var i = 0; i < ks.length; i++) prop.setValueAtTime(ks[i][0], ks[i][1]);
  var n = prop.numKeys;
  for (var k = 1; k <= n; k++) {
    if (ease === "hold") { prop.setInterpolationTypeAtKey(k, KeyframeInterpolationType.HOLD); continue; }
    if (ease === "linear") { prop.setInterpolationTypeAtKey(k, KeyframeInterpolationType.LINEAR); continue; }
    var inf = ease === "smooth" ? [60, 60] : (ease === "snap" ? [12, 85] : (ease || [33, 33]));
    var dims = prop.value instanceof Array ? prop.value.length : 1;
    if (prop.propertyValueType === PropertyValueType.ThreeD_SPATIAL || prop.propertyValueType === PropertyValueType.TwoD_SPATIAL) dims = 1;
    var outE = [], inE = [];
    for (var j = 0; j < dims; j++) { outE.push(new KeyframeEase(0, inf[0])); inE.push(new KeyframeEase(0, inf[1])); }
    prop.setInterpolationTypeAtKey(k, KeyframeInterpolationType.BEZIER);
    prop.setTemporalEaseAtKey(k, inE, outE);
  }
}

// Pop-in on a scale property starting at t0: scales [%] over frames (same length arrays).
function pop(prop, t0, frames, scales) {
  var ks = [];
  for (var i = 0; i < frames.length; i++) ks.push([t0 + F(frames[i]), [scales[i], scales[i]]]);
  keys(prop, ks, "smooth");
}

// Rounded rectangle shape layer, centred on its own anchor. o: {w,h,radius,fill,stroke,strokeWidth}
function pill(comp, o) {
  var s = comp.layers.addShape();
  var root = s.property("ADBE Root Vectors Group");
  var g = root.addProperty("ADBE Vector Group");
  var v = g.property("ADBE Vectors Group");
  var r = v.addProperty("ADBE Vector Shape - Rect");
  r.property("ADBE Vector Rect Size").setValue([o.w, o.h]);
  r.property("ADBE Vector Rect Roundness").setValue(o.radius === undefined ? o.h / 2 : o.radius);
  if (o.stroke) {
    var sk = v.addProperty("ADBE Vector Graphic - Stroke");
    sk.property("ADBE Vector Stroke Color").setValue(hex(o.stroke));
    sk.property("ADBE Vector Stroke Width").setValue(o.strokeWidth || 4);
  }
  if (o.fill) {
    var fl = v.addProperty("ADBE Vector Graphic - Fill");
    fl.property("ADBE Vector Fill Color").setValue(hex(o.fill));
  }
  // origin "left": the layer origin is the pill's left-middle edge (scale wipes from the left)
  if (o.origin === "left") g.property("ADBE Vector Transform Group").property("ADBE Vector Position").setValue([o.w / 2, 0]);
  if (o.name) s.name = o.name;
  return { layer: s, size: r.property("ADBE Vector Rect Size"), group: g };
}

// Open path (polyline) shape layer with a stroke; returns the Trim Paths End property for draw-on.
function line(comp, pts, o) {
  var s = comp.layers.addShape();
  var root = s.property("ADBE Root Vectors Group");
  var g = root.addProperty("ADBE Vector Group");
  var v = g.property("ADBE Vectors Group");
  var p = v.addProperty("ADBE Vector Shape - Group");
  var sh = new Shape();
  sh.vertices = pts;
  sh.closed = false;
  p.property("ADBE Vector Shape").setValue(sh);
  var sk = v.addProperty("ADBE Vector Graphic - Stroke");
  sk.property("ADBE Vector Stroke Color").setValue(hex(o.color));
  sk.property("ADBE Vector Stroke Width").setValue(o.width || 6);
  try { sk.property("ADBE Vector Stroke Line Cap").setValue(2); } catch (e) {}
  var trim = v.addProperty("ADBE Vector Filter - Trim");
  s.property("ADBE Transform Group").property("Position").setValue([0, 0]);   // vertices in comp space
  if (o.name) s.name = o.name;
  return { layer: s, trimEnd: trim.property("ADBE Vector Trim End") };
}

function dropShadow(layer, o) {
  var ds = layer.property("Effects").addProperty("ADBE Drop Shadow");
  ds.property("Shadow Color").setValue(hex(o.color || "#000000"));
  ds.property("Opacity").setValue(o.opacity === undefined ? 128 : o.opacity);
  ds.property("Direction").setValue(o.direction === undefined ? 180 : o.direction);
  ds.property("Distance").setValue(o.distance === undefined ? 6 : o.distance);
  ds.property("Softness").setValue(o.softness === undefined ? 18 : o.softness);
  return ds;
}

function ellipse(comp, o) {
  var s = comp.layers.addShape();
  var v = s.property("ADBE Root Vectors Group").addProperty("ADBE Vector Group").property("ADBE Vectors Group");
  v.addProperty("ADBE Vector Shape - Ellipse").property("ADBE Vector Ellipse Size").setValue([o.d, o.d]);
  if (o.stroke) {
    var sk = v.addProperty("ADBE Vector Graphic - Stroke");
    sk.property("ADBE Vector Stroke Color").setValue(hex(o.stroke));
    sk.property("ADBE Vector Stroke Width").setValue(o.strokeWidth || 4);
  }
  if (o.fill) v.addProperty("ADBE Vector Graphic - Fill").property("ADBE Vector Fill Color").setValue(hex(o.fill));
  if (o.name) s.name = o.name;
  return s;
}

function tf(layer, name) { return layer.property("ADBE Transform Group").property(name); }

function save(name) {
  app.project.save(new File(P.out.dir + "/" + name + ".ecproj"));
  writeLn("saved " + P.out.dir + "/" + name + ".ecproj");
}
