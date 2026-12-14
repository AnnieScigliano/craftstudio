import {test} from 'node:test';
import assert from 'node:assert/strict';
import {actionToCommand, dataModel, indexCommands, runsWithoutParams, snapshot, updates} from '../bridge/projection.mjs';

const TPS = 254016000000;
const sequence = {
  id: 1, name: 'Test', duration: 48 * TPS / 24, durationFrames: 48, playhead: 12 * TPS / 24, selection: [7],
  settings: {frame_rate: {num: 24, den: 1}},
  video: [{id: 10, name: 'Video 1', items: [
    {clip: 7, name: 'a.mp4', label: 'Iris', startFrame: 0, endFrame: 24},
    {clip: 8, name: 'b.mp4', label: 'Iris', startFrame: 30, endFrame: 48}]}],
  audio: [{id: 11, name: 'Audio 1', locked: true, items: []}],
};
const commands = indexCommands([
  {id: 'sequence.addEdit', label: 'Add Edit', shortcut: 'Cmd+K', enabled: true, menu: ['Sequence'], params: '{"time":ticks?}'},
  {id: 'edit.rippleDelete', label: 'Ripple Delete', enabled: false, menu: ['Edit'], params: '{"clips":[id]?,"clip":id?} (explicit clips work without a selection)'},
  {id: 'edit.undo', label: 'Undo', enabled: false, why: 'nothing to undo', menu: ['Edit'], params: '{}'},
  {id: 'timeline.razor', label: 'Razor', enabled: true, menu: [], params: '{"time":ticks,"track":"V1"|id?,"clip":id?}'},
]);
const model = dataModel({sequence, commands, revision: 3, frameUrl: '/f.png'});

test('every component id and reference is a UAX #31 identifier', () => {
  const ids = /^[\p{ID_Start}_][\p{ID_Continue}]*$/u;
  for (const envelope of [...snapshot(model, commands), ...updates(model, commands)]) {
    const components = envelope.createSurface?.components ?? envelope.updateComponents?.components ?? [];
    for (const component of components) {
      assert.match(component.id, ids);
      for (const ref of [component.child, ...(Array.isArray(component.children) ? component.children : [])].filter(Boolean)) assert.match(ref, ids);
    }
  }
});

test('engine enablement becomes an A2UI ValidationResult with the engine reason', () => {
  assert.deepEqual(model.checks.sequence_addEdit, {valid: true});
  assert.equal(model.checks.edit_undo.valid, false);
  assert.equal(model.checks.edit_undo.message, 'nothing to undo');
});

test('clip weights follow their frame counts and gaps are kept', () => {
  const timeline = snapshot(model, commands).find(e => e.createSurface.surfaceId === 'filmcraft.timeline').createSurface.components;
  const weight = id => timeline.find(component => component.id === id)?.weight;
  assert.ok(weight('clip_7') > weight('clip_8'));
  assert.equal(weight('lane_V1_gap_0'), 6);
});

test('actions map one-to-one onto command_run', () => {
  assert.deepEqual(actionToCommand({name: 'runCommand', context: {command: 'sequence.addEdit'}}, {sequence, commands}),
    {command: 'sequence.addEdit', params: {}});
  assert.deepEqual(actionToCommand({name: 'runCommand', context: {command: 'edit.rippleDelete'}}, {sequence, commands}),
    {command: 'edit.rippleDelete', params: {clips: [7]}});
  assert.deepEqual(actionToCommand({name: 'selectClip', context: {clip: 8}}, {sequence, commands}),
    {command: 'timeline.select', params: {clips: [8]}});
  assert.deepEqual(actionToCommand({name: 'toggleTrackLock', context: {track: 'A1', locked: false}}, {sequence, commands}),
    {command: 'timeline.setTrack', params: {track: 'A1', locked: false}});
  assert.throws(() => actionToCommand({name: 'runCommand', context: {command: 'timeline.razor'}}, {sequence, commands}), /needs parameters/);
  assert.throws(() => actionToCommand({name: 'runCommand', context: {command: 'no.such'}}, {sequence, commands}), /no command/);
});

test('parameterless commands are recognised from the registry param doc', () => {
  assert.equal(runsWithoutParams(commands.get('edit.undo')), true);
  assert.equal(runsWithoutParams(commands.get('sequence.addEdit')), true);
  assert.equal(runsWithoutParams(commands.get('timeline.razor')), false);
});
