// node --test gestures/  (no browser, no FilmCraft)
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PinchTrack, WiggleHand, WIGGLE} from './wiggle-core.mjs';
import {fromPage, toPage} from './interpreter.mjs';
import {syntheticHand} from './synth-hand.mjs';

test('pinch closes at 45 mm after 40 ms and opens only at 65 mm', () => {
  const pinch = new PinchTrack();
  assert.equal(pinch.observe(0, 0.09), false, 'open arms the track');
  assert.equal(pinch.observe(10, 0.044), false, 'candidate, not yet confirmed');
  assert.equal(pinch.observe(49, 0.044), false);
  assert.equal(pinch.observe(50, 0.044), true, 'held after confirmMs');
  assert.equal(pinch.observe(60, 0.06), true, 'between thresholds stays held');
  assert.equal(pinch.observe(70, 0.065), false, 'released at the open threshold');
  assert.equal(pinch.observe(80, 0.05), false, 'between thresholds does not close');
});

test('a pinch is not accepted until the hand has been open once (armed)', () => {
  const pinch = new PinchTrack();
  pinch.observe(0, 0.02);
  assert.equal(pinch.observe(100, 0.02), false);
});

test('a hand that starts closed in between cancels the candidate', () => {
  const pinch = new PinchTrack();
  pinch.observe(0, 0.1);
  pinch.observe(10, 0.03);
  pinch.observe(30, 0.05);
  assert.equal(pinch.observe(45, 0.03), false, 'candidate restarted at 45');
  assert.equal(pinch.observe(85, 0.03), true);
});

test('synthetic hand: cursor lands where it was aimed and pinch crosses the thresholds', () => {
  const hand = new WiggleHand();
  const aim = fromPage({u: 0.4, v: 0.6});
  let state;
  for (let t = 0; t <= 300; t += 33) state = hand.update(t, syntheticHand({cursor: aim, pinch: 0, random: () => 0.5}));
  assert.ok(state.eligible);
  const page = toPage(state.cursor);
  assert.ok(Math.abs(page.u - 0.4) < 0.01 && Math.abs(page.v - 0.6) < 0.01, JSON.stringify(page));
  assert.ok(state.pinchM > WIGGLE.openM);
  for (let t = 330; t <= 500; t += 33) state = hand.update(t, syntheticHand({cursor: aim, pinch: 1, random: () => 0.5}));
  assert.ok(state.held && state.pinchM < WIGGLE.closeM, String(state.pinchM));
});
