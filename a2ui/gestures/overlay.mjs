// What the person sees of their hand: a cursor ring on the page, an outline on the control under
// it, a picture-in-picture of the hand (camera frame or synthetic stage) with its landmarks and the
// WiggleControl pinch gauge, and a short log of gestures and the A2UI action each one pressed.
// Nothing here takes pointer events.
import {WIGGLE} from './wiggle-core.mjs';

const LINKS = [[0, 5], [5, 9], [9, 13], [13, 17], [17, 0], [0, 1], [1, 2], [2, 3], [3, 4], [5, 6], [6, 7],
  [7, 8], [9, 10], [10, 11], [11, 12], [13, 14], [14, 15], [15, 16], [17, 18], [18, 19], [19, 20]];

const CSS = `
.wiggle-layer{position:fixed;inset:0;pointer-events:none;z-index:50;font:16px/1.35 system-ui,sans-serif;color:#eef6f3}
.wiggle-cursor{position:absolute;width:34px;height:34px;margin:-17px 0 0 -17px;border-radius:50%;
  border:3px solid #9fe8d4;box-shadow:0 0 0 2px #0f1517a0;transition:background .08s,transform .08s}
.wiggle-cursor[data-phase=press],.wiggle-cursor[data-phase=scrub]{background:#ffd36acc;border-color:#ffd36a;transform:scale(.72)}
.wiggle-cursor[data-phase=ineligible]{border-style:dashed;opacity:.6}
.wiggle-target{position:absolute;border:3px solid #9fe8d4;border-radius:6px;box-shadow:0 0 14px #9fe8d488}
.wiggle-target[data-phase=press],.wiggle-target[data-phase=scrub]{border-color:#ffd36a;box-shadow:0 0 18px #ffd36aaa}
.wiggle-pip{position:absolute;left:28px;top:128px;width:420px;background:#0b1113ee;border:1px solid #3c5a56;
  border-radius:12px;padding:12px 14px;box-shadow:0 8px 30px #0008}
.wiggle-pip h2{margin:0 0 6px;font-size:18px;font-weight:650}
.wiggle-pip canvas{display:block;width:420px;height:236px;border-radius:8px;background:#121b1d}
.wiggle-pip .wiggle-source{font-size:14px;color:#a9c3bd;margin:6px 0 0}
.wiggle-gauge{position:relative;height:16px;margin:10px 0 2px;border-radius:8px;background:#1f2d30}
.wiggle-gauge i{position:absolute;top:0;bottom:0;left:0;border-radius:8px;background:#9fe8d4}
.wiggle-gauge b{position:absolute;top:-4px;bottom:-4px;width:2px;background:#eef6f3}
.wiggle-readout{font-size:16px}
.wiggle-readout small{display:block;font-size:14px;color:#a9c3bd}
.wiggle-readout strong{color:#ffd36a}
.wiggle-log{position:absolute;left:28px;top:540px;width:448px;margin:0;padding:0;list-style:none}
.wiggle-log li{margin:0 0 8px;padding:8px 12px;border-radius:8px;background:#0b1113dd;border-left:4px solid #9fe8d4;font-size:16px}
.wiggle-log li small{display:block;color:#a9c3bd;font-size:14px}
`;

export function createOverlay({sourceLabel}) {
  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.append(style);
  const layer = document.createElement('div');
  layer.className = 'wiggle-layer';
  layer.setAttribute('aria-hidden', 'true');
  layer.innerHTML = `
    <ol class="wiggle-log"></ol>
    <div class="wiggle-target" hidden></div>
    <div class="wiggle-cursor" hidden></div>
    <section class="wiggle-pip">
      <h2>Hand · WiggleControl pinch</h2>
      <canvas width="856" height="482"></canvas>
      <div class="wiggle-gauge"><i></i><b style="left:${(WIGGLE.closeM / 0.12) * 100}%"></b><b style="left:${(WIGGLE.openM / 0.12) * 100}%"></b></div>
      <div class="wiggle-readout">thumb–index <strong class="wiggle-mm">–</strong><small>closes at ≤ 45 mm, opens at ≥ 65 mm (marks)</small></div>
      <p class="wiggle-source"></p>
    </section>`;
  document.body.append(layer);
  const $ = selector => layer.querySelector(selector);
  const cursor = $('.wiggle-cursor');
  const target = $('.wiggle-target');
  const canvas = $('canvas');
  const context = canvas.getContext('2d');
  const gauge = $('.wiggle-gauge i');
  const readout = $('.wiggle-mm');
  const log = $('.wiggle-log');
  $('.wiggle-source').textContent = sourceLabel;

  function drawHand(hand, video, held) {
    const {width, height} = canvas;
    context.save();
    context.clearRect(0, 0, width, height);
    // Mirror like a mirror: the person's right hand appears on the right.
    context.translate(width, 0);
    context.scale(-1, 1);
    if (video?.videoWidth) {
      context.drawImage(video, 0, 0, width, height);
      context.fillStyle = '#0b111355';
      context.fillRect(0, 0, width, height);
    } else {
      const gradient = context.createLinearGradient(0, 0, 0, height);
      gradient.addColorStop(0, '#1a2629');
      gradient.addColorStop(1, '#0e1517');
      context.fillStyle = gradient;
      context.fillRect(0, 0, width, height);
      context.strokeStyle = '#ffffff10';
      for (let x = 0; x < width; x += 40) { context.beginPath(); context.moveTo(x, 0); context.lineTo(x, height); context.stroke(); }
    }
    if (hand) {
      const points = hand.image.map(([x, y]) => [x * width, y * height]);
      context.lineCap = 'round';
      context.lineWidth = 7;
      context.strokeStyle = '#0b1113';
      context.beginPath();
      for (const [a, b] of LINKS) { context.moveTo(...points[a]); context.lineTo(...points[b]); }
      context.stroke();
      context.lineWidth = 3.5;
      context.strokeStyle = held ? '#ffd36a' : '#9fe8d4';
      context.stroke();
      for (const [index, [x, y]] of points.entries()) {
        context.beginPath();
        context.arc(x, y, index === 4 || index === 8 ? 9 : 5, 0, 2 * Math.PI);
        context.fillStyle = index === 4 || index === 8 ? (held ? '#ffd36a' : '#ffffff') : '#d7f4ef';
        context.fill();
      }
      context.setLineDash([6, 6]);
      context.lineWidth = 2;
      context.strokeStyle = held ? '#ffd36a' : '#ffffffaa';
      context.beginPath(); context.moveTo(...points[4]); context.lineTo(...points[8]); context.stroke();
    }
    context.restore();
  }

  return {
    update({hand, state, view, video}) {
      drawHand(hand, video, state.held);
      const mm = state.pinchM === null ? null : state.pinchM * 1000;
      readout.textContent = mm === null ? 'no hand' : `${mm.toFixed(0)} mm · ${state.held ? 'pinched' : 'open'}`;
      gauge.style.width = mm === null ? '0' : `${Math.min(100, (mm / 120) * 100)}%`;
      gauge.style.background = state.held ? '#ffd36a' : '#9fe8d4';
      cursor.hidden = !view.pointer;
      if (view.pointer) {
        cursor.style.left = `${view.pointer.x}px`;
        cursor.style.top = `${view.pointer.y}px`;
        cursor.dataset.phase = view.phase;
      }
      const rect = view.pointer && view.hover?.getBoundingClientRect();
      target.hidden = !rect;
      if (rect) {
        Object.assign(target.style, {left: `${rect.left - 4}px`, top: `${rect.top - 4}px`,
          width: `${rect.width + 8}px`, height: `${rect.height + 8}px`});
        target.dataset.phase = view.phase;
      }
    },
    note(gesture, action) {
      const item = document.createElement('li');
      const names = {tap: 'Pinch tap', scrub: 'Pinch drag', 'scrub-start': 'Pinch on slider',
        'swipe-left': 'Swipe left', 'swipe-right': 'Swipe right', cancel: 'Released'};
      item.innerHTML = `<span></span><small></small>`;
      item.firstChild.textContent = `${names[gesture.kind] ?? gesture.kind} → ${gesture.control || 'nothing'}`;
      item.lastChild.textContent = action;
      log.prepend(item);
      while (log.children.length > 3) log.lastChild.remove();
      return item;
    },
  };
}
