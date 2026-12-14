// Pure functions: FilmCraft command registry + sequence inspect state -> A2UI 1.0 envelopes,
// and A2UI actions -> FilmCraft command_run calls. No I/O here, so it is easy to test and port.

export const BASIC_CATALOG = 'https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json';
export const TICKS_PER_SECOND = 254016000000;
export const SURFACES = Object.freeze({timeline: 'filmcraft.timeline', program: 'filmcraft.program', commands: 'filmcraft.commands'});

// Transport and edit controls on the timeline surface. Labels, shortcuts and enablement come from
// the command registry; only the order and the playhead-relative params are chosen here.
export const TRANSPORT = Object.freeze([
  'playhead.start', 'playhead.prevEdit', 'playhead.stepBack', 'playhead.stepForward',
  'playhead.nextEdit', 'playhead.end',
]);
export const EDIT = Object.freeze([
  'sequence.addEdit', 'timeline.selectClipAtPlayhead', 'edit.rippleDelete', 'edit.deselectAll',
  'edit.undo', 'edit.redo',
]);
// The generic palette shows parameterless commands of these menus.
export const PALETTE_MENUS = Object.freeze(['Edit', 'Sequence', 'Markers', 'Clip']);
const PALETTE_LIMIT = 14;

export const commandKey = id => id.replaceAll('.', '_');

/** Index the `command_list` result by id. */
export function indexCommands(list) {
  const byId = new Map();
  for (const command of list ?? []) byId.set(command.id, command);
  return byId;
}

/** True when a command can run with `{}`: its param doc is empty or every key is optional. */
export function runsWithoutParams(command) {
  const doc = (command?.params ?? '').split(' (')[0].trim();
  if (doc === '' || doc === '{}') return true;
  const inner = doc.replace(/^\{|\}$/g, '');
  // Split on top-level commas only.
  let depth = 0; let part = ''; const parts = [];
  for (const char of inner) {
    if ('[{('.includes(char)) depth++;
    if (']})'.includes(char)) depth--;
    if (char === ',' && depth === 0) { parts.push(part); part = ''; } else part += char;
  }
  if (part.trim()) parts.push(part);
  return parts.every(entry => entry.trim().endsWith('?'));
}

export function frameRate(sequence) {
  const rate = sequence?.settings?.frame_rate ?? {num: 30, den: 1};
  return rate.num / rate.den;
}

export function ticksToFrame(ticks, sequence) {
  return Math.floor((ticks * frameRate(sequence)) / TICKS_PER_SECOND + 1e-9);
}

export function timecode(frame, sequence) {
  const nominal = Math.round(frameRate(sequence));
  const pad = value => String(value).padStart(2, '0');
  const ff = frame % nominal;
  const totalSeconds = Math.floor(frame / nominal);
  return [Math.floor(totalSeconds / 3600), Math.floor(totalSeconds / 60) % 60, totalSeconds % 60, ff].map(pad).join(':');
}

function tracksOf(sequence) {
  const selection = new Set(sequence.selection ?? []);
  const lanes = [];
  // Video tracks top-down (V3, V2, V1), then audio (A1, A2, ...), as an editor shows them.
  const video = [...(sequence.video ?? [])].map((track, index) => ({track, short: 'V' + (index + 1), kind: 'video'})).reverse();
  const audio = (sequence.audio ?? []).map((track, index) => ({track, short: 'A' + (index + 1), kind: 'audio'}));
  for (const {track, short, kind} of [...video, ...audio]) {
    lanes.push({
      id: track.id, short, kind, name: track.name ?? short,
      locked: Boolean(track.locked), muted: Boolean(track.muted),
      clips: (track.items ?? []).map(item => ({
        id: item.clip, name: item.name ?? 'Clip', label: item.label ?? null,
        startFrame: item.startFrame, endFrame: item.endFrame, startTimecode: timecode(item.startFrame ?? 0, sequence),
        start: item.start, end: item.end, selected: selection.has(item.clip),
        speed: item.speed, reverse: Boolean(item.reverse),
      })),
    });
  }
  return lanes;
}

/** The commands the palette offers: parameterless ones of PALETTE_MENUS, grouped by menu. */
export function paletteGroups(commands) {
  const groups = [];
  for (const menu of PALETTE_MENUS) {
    const ids = [...commands.values()]
      .filter(command => command.menu?.[0] === menu && runsWithoutParams(command))
      .slice(0, PALETTE_LIMIT).map(command => command.id);
    if (ids.length) groups.push({menu, ids});
  }
  return groups;
}

/** Enablement of the commands the surfaces show, as A2UI ValidationResult values. */
function checks(commands) {
  const result = {};
  const shown = new Set([...TRANSPORT, ...EDIT, ...paletteGroups(commands).flatMap(group => group.ids)]);
  for (const id of shown) {
    const command = commands.get(id);
    if (!command) continue;
    result[commandKey(id)] = command.enabled
      ? {valid: true}
      : {valid: false, message: command.enabled_reason ?? command.why ?? (command.label + ' is not available right now')};
  }
  return result;
}

/** The data model shared by the three surfaces (each surface gets the slice it binds to). */
export function dataModel({sequence, commands, revision, frameUrl, status, journal, playing}) {
  const durationFrames = sequence.durationFrames ?? ticksToFrame(sequence.duration ?? 0, sequence);
  const playheadFrame = ticksToFrame(sequence.playhead ?? 0, sequence);
  const selected = tracksOf(sequence).flatMap(lane => lane.clips.filter(clip => clip.selected).map(clip => lane.short + ' ' + clip.name));
  return {
    revision,
    sequence: {
      id: sequence.id, name: sequence.name, fps: Number(frameRate(sequence).toFixed(3)),
      durationFrames, duration: timecode(durationFrames, sequence),
      title: `**${sequence.name}** · ${frameRate(sequence).toFixed(3)} fps · ${timecode(durationFrames, sequence)}`,
    },
    playhead: {ticks: sequence.playhead ?? 0, frame: playheadFrame, timecode: timecode(playheadFrame, sequence)},
    scrub: {frame: playheadFrame},
    selection: {clips: sequence.selection ?? [], text: selected.length ? 'Selected: ' + selected.join(', ') : 'Nothing selected'},
    tracks: tracksOf(sequence),
    frame: {url: frameUrl, description: `Program monitor, ${sequence.name}, frame at ${timecode(playheadFrame, sequence)}`},
    checks: checks(commands),
    status: status ?? 'Ready',
    playing: Boolean(playing),
    journal: (journal ?? []).slice(-5).reverse().map(entry => ({line: entry.line})),
  };
}

function label(commands, id, fallback) {
  const command = commands.get(id);
  const base = command?.label ?? fallback ?? id;
  return command?.shortcut ? `${base} (${command.shortcut})` : base;
}

function commandButton(commands, id, prefix, overrides = {}) {
  const textId = prefix + '.label';
  const command = commands.get(id);
  return [
    {
      id: prefix, component: 'Button', child: textId, variant: overrides.variant ?? 'default',
      action: {event: {name: 'runCommand', context: {command: id, revision: {'@path': '/revision'}}}},
      '@checks': [{condition: {'@path': '/checks/' + commandKey(id)}, message: (command?.label ?? id) + ' is not available right now'}],
      '@accessibility': {label: label(commands, id), description: overrides.description ?? `Runs the FilmCraft command ${id}`},
    },
    {id: textId, component: 'Text', text: overrides.text ?? label(commands, id)},
  ];
}

function abbreviate(name, frames) {
  const room = Math.max(3, Math.floor(frames / 9));
  const stem = name.replace(/\.[a-z0-9]+$/i, '');
  return stem.length <= room ? stem : stem.slice(0, Math.max(1, room - 1)) + '…';
}

/** Components of the track lanes. Weights are frame counts, so clips keep their proportions. */
function laneComponents(model) {
  const components = [];
  const laneIds = [];
  const total = Math.max(1, model.sequence.durationFrames);
  for (const lane of model.tracks) {
    const laneId = 'lane.' + lane.short;
    const rowId = laneId + '.row';
    laneIds.push(laneId);
    const children = [];
    let cursor = 0;
    let gapIndex = 0;
    for (const clip of lane.clips) {
      if (clip.startFrame > cursor) {
        const gapId = `${laneId}.gap.${gapIndex++}`;
        children.push(gapId);
        components.push({id: gapId, component: 'Text', text: ' ', variant: 'caption', weight: clip.startFrame - cursor});
      }
      const clipId = 'clip.' + clip.id;
      const frames = Math.max(1, clip.endFrame - clip.startFrame);
      children.push(clipId);
      components.push(
        {
          id: clipId, component: 'Button', child: clipId + '.label', weight: frames,
          variant: clip.selected ? 'primary' : 'default',
          action: {event: {name: 'selectClip', context: {clip: clip.id, revision: {'@path': '/revision'}}}},
          '@accessibility': {
            label: `${lane.short} ${clip.name} at ${clip.startTimecode}${clip.selected ? ', selected' : ''}`,
            description: `Clip ${clip.id} on ${lane.name}, frames ${clip.startFrame} to ${clip.endFrame}. Activate to select it.`,
          },
        },
        {id: clipId + '.label', component: 'Text', text: abbreviate(clip.name, frames), variant: 'caption'},
      );
      cursor = clip.endFrame;
    }
    if (cursor < total) {
      const tailId = `${laneId}.tail`;
      children.push(tailId);
      components.push({id: tailId, component: 'Text', text: lane.clips.length ? ' ' : '(empty)', variant: 'caption', weight: total - cursor});
    }
    components.push(
      {id: laneId, component: 'Row', align: 'center', children: [laneId + '.name', rowId]},
      {id: laneId + '.name', component: 'Button', variant: 'borderless', child: laneId + '.name.label',
        action: {event: {name: 'toggleTrackLock', context: {track: lane.short, locked: !lane.locked, revision: {'@path': '/revision'}}}},
        '@accessibility': {label: `${lane.name}, ${lane.locked ? 'locked' : 'unlocked'}`,
          description: `Activate to ${lane.locked ? 'unlock' : 'lock'} ${lane.name} (timeline.setTrack)`}},
      {id: laneId + '.name.label', component: 'Text', text: `${lane.short} ${lane.locked ? '[locked]' : ''}`.trim()},
      {id: rowId, component: 'Row', weight: 1, children,
        '@accessibility': {label: `${lane.name} track`, description: `${lane.clips.length} clips`}},
    );
  }
  // Playhead ruler: spacers weighted by frames before and after the playhead.
  const before = Math.max(0, model.playhead.frame);
  const after = Math.max(0, total - before);
  components.push(
    {id: 'ruler', component: 'Row', align: 'center', children: ['ruler.name', 'ruler.row']},
    {id: 'ruler.name', component: 'Text', text: 'TC', variant: 'caption'},
    {id: 'ruler.row', component: 'Row', weight: 1, children: ['ruler.before', 'ruler.head', 'ruler.after']},
    {id: 'ruler.before', component: 'Text', text: ' ', variant: 'caption', weight: before || 0.0001},
    {id: 'ruler.head', component: 'Text', text: {'@path': '/playhead/timecode'}, variant: 'caption',
      '@accessibility': {label: 'Playhead', description: 'Playhead position in timecode'}},
    {id: 'ruler.after', component: 'Text', text: ' ', variant: 'caption', weight: after || 0.0001},
  );
  return {components, laneIds: ['ruler', ...laneIds]};
}

/** The timeline surface: header, transport, edit tools, ruler, lanes, scrub, status and journal. */
export function timelineComponents(model, commands) {
  const {components: lanes, laneIds} = laneComponents(model);
  const transportIds = TRANSPORT.map(id => 'transport.' + commandKey(id));
  const editIds = EDIT.map(id => 'edit.' + commandKey(id));
  return [
    {id: 'root', component: 'Column', children: ['header', 'transport', 'edit', 'lanes', 'scrub', 'status', 'journal']},
    {id: 'header', component: 'Row', justify: 'spaceBetween', align: 'center', children: ['title', 'selection']},
    {id: 'title', component: 'Text', text: {'@path': '/sequence/title'}},
    {id: 'selection', component: 'Text', text: {'@path': '/selection/text'}, variant: 'caption',
      '@accessibility': {label: 'Selection', live: 'polite'}},
    {id: 'transport', component: 'Row', align: 'center', children: [...transportIds, 'transport.play'],
      '@accessibility': {label: 'Transport'}},
    ...TRANSPORT.flatMap((id, index) => commandButton(commands, id, transportIds[index])),
    {id: 'transport.play', component: 'Button', child: 'transport.play.label',
      action: {event: {name: 'togglePreview', context: {revision: {'@path': '/revision'}}}},
      '@accessibility': {label: 'Preview playback', description: 'The bridge steps the playhead and renders Program frames; the headless engine has no playback command'}},
    {id: 'transport.play.label', component: 'Text', text: model.playing ? 'Stop preview' : 'Preview ▶'},
    {id: 'edit', component: 'Row', align: 'center', children: editIds, '@accessibility': {label: 'Edit'}},
    ...EDIT.flatMap((id, index) => commandButton(commands, id, editIds[index], id === 'sequence.addEdit'
      ? {variant: 'primary', description: 'Razor: cuts the targeted tracks at the playhead (sequence.addEdit)'} : {})),
    {id: 'lanes', component: 'Column', children: laneIds, '@accessibility': {label: 'Timeline tracks'}},
    ...lanes,
    {id: 'scrub', component: 'Row', align: 'center', children: ['scrub.slider', 'scrub.go']},
    {id: 'scrub.slider', component: 'Slider', label: 'Playhead frame', min: 0,
      max: Math.max(1, model.sequence.durationFrames - 1), value: {'@path': '/scrub/frame'}, weight: 1},
    {id: 'scrub.go', component: 'Button', child: 'scrub.go.label',
      action: {event: {name: 'setPlayhead', context: {frame: {'@path': '/scrub/frame'}, revision: {'@path': '/revision'}}}},
      '@accessibility': {label: 'Move the playhead to the slider frame'}},
    {id: 'scrub.go.label', component: 'Text', text: 'Move playhead'},
    {id: 'status', component: 'Text', text: {'@path': '/status'}, variant: 'caption', '@accessibility': {label: 'Status', live: 'polite'}},
    {id: 'journal', component: 'List', children: {componentId: 'journal.item', path: '/journal'}, '@accessibility': {label: 'Recent changes'}},
    {id: 'journal.item', component: 'Text', text: {'@path': 'line'}, variant: 'caption'},
  ];
}

export function programComponents() {
  return [
    {id: 'root', component: 'Card', child: 'program'},
    {id: 'program', component: 'Column', align: 'center', children: ['program.title', 'program.frame', 'program.tc']},
    {id: 'program.title', component: 'Text', text: '**Program**'},
    {id: 'program.frame', component: 'Image', url: {'@path': '/frame/url'}, description: {'@path': '/frame/description'},
      fit: 'contain', variant: 'largeFeature'},
    {id: 'program.tc', component: 'Text', text: {'@path': '/playhead/timecode'}, variant: 'caption'},
  ];
}

/** A generic palette generated only from the registry: parameterless commands, grouped by menu. */
export function paletteComponents(commands) {
  const tabs = [];
  const components = [];
  for (const {menu, ids} of paletteGroups(commands)) {
    const columnId = 'palette.' + menu;
    const buttonIds = ids.map(id => columnId + '.' + commandKey(id));
    tabs.push({title: menu, child: columnId});
    components.push({id: columnId, component: 'Column', children: buttonIds});
    ids.forEach((id, index) => components.push(...commandButton(commands, id, buttonIds[index], {text: label(commands, id)})));
  }
  return [
    {id: 'root', component: 'Column', children: ['palette.title', 'palette.tabs']},
    {id: 'palette.title', component: 'Text', text: '**Commands** (generated from `command_list`)'},
    {id: 'palette.tabs', component: 'Tabs', tabs},
    ...components,
  ];
}

const surfaceModel = {
  [SURFACES.timeline]: model => model,
  [SURFACES.program]: model => ({frame: model.frame, playhead: model.playhead, revision: model.revision}),
  [SURFACES.commands]: model => ({checks: model.checks, revision: model.revision}),
};

// A2UI 1.0 component ids are UAX #31 identifiers: no dots. The builders above use dotted names
// for readability; this pass turns every id and id reference into an identifier.
const identifier = id => String(id).replace(/[^\p{ID_Continue}]/gu, '_');
export function toIdentifiers(components) {
  return components.map(component => {
    const result = {...component, id: identifier(component.id)};
    if (typeof component.child === 'string') result.child = identifier(component.child);
    if (Array.isArray(component.children)) result.children = component.children.map(identifier);
    else if (component.children?.componentId) result.children = {...component.children, componentId: identifier(component.children.componentId)};
    if (Array.isArray(component.tabs)) result.tabs = component.tabs.map(tab => ({...tab, child: identifier(tab.child)}));
    return result;
  });
}

/** The opening snapshot: one createSurface per surface, each carrying its components and data. */
export function snapshot(model, commands) {
  const surfaces = [
    [SURFACES.program, programComponents()],
    [SURFACES.timeline, timelineComponents(model, commands)],
    [SURFACES.commands, paletteComponents(commands)],
  ];
  return surfaces.map(([surfaceId, components]) => ({
    version: '1.0',
    createSurface: {surfaceId, catalogId: BASIC_CATALOG, sendDataModel: false,
      dataModel: surfaceModel[surfaceId](model), components: toIdentifiers(components)},
  }));
}

/** Updates after a change: the timeline's components (weights, selection) and every data model. */
export function updates(model, commands, {structure = true} = {}) {
  const envelopes = [];
  if (structure) {
    envelopes.push({version: '1.0', updateComponents: {surfaceId: SURFACES.timeline, components: toIdentifiers(timelineComponents(model, commands))}});
  }
  for (const surfaceId of Object.values(SURFACES)) {
    envelopes.push({version: '1.0', updateDataModel: {surfaceId, path: '/', value: surfaceModel[surfaceId](model)}});
  }
  return envelopes;
}

/**
 * Map an A2UI action to an engine command. Returns {command, params} for command_run,
 * {bridge: name} for bridge-only actions, or throws with a message for the person.
 */
export function actionToCommand(action, {sequence, commands}) {
  const context = action?.context ?? {};
  switch (action?.name) {
    case 'selectClip':
      if (!Number.isSafeInteger(context.clip)) throw new Error('Choose a clip on the timeline.');
      return {command: 'timeline.select', params: {clips: [context.clip]}};
    case 'setPlayhead': {
      const frame = Math.round(Number(context.frame));
      if (!Number.isFinite(frame) || frame < 0) throw new Error('Choose a frame on the slider.');
      return {command: 'playhead.set', params: {frame}};
    }
    case 'runCommand': {
      const command = commands.get(context.command);
      if (!command) throw new Error(`FilmCraft has no command ${context.command}.`);
      if (!runsWithoutParams(command)) throw new Error(`${command.label} needs parameters this panel does not collect.`);
      // Explicit targets keep the person's intent if the selection changes in between.
      if (command.id === 'edit.rippleDelete' && sequence.selection?.length) {
        return {command: command.id, params: {clips: sequence.selection}};
      }
      return {command: command.id, params: {}};
    }
    case 'toggleTrackLock':
      if (!/^[VA][0-9]+$/.test(context.track ?? '')) throw new Error('Choose a track.');
      return {command: 'timeline.setTrack', params: {track: context.track, locked: Boolean(context.locked)}};
    case 'togglePreview':
      return {bridge: 'togglePreview'};
    default:
      throw new Error(`This panel has no action ${action?.name}.`);
  }
}
