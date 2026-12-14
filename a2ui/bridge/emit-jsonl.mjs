// Print the A2UI 1.0 projection of a FilmCraft session as JSON Lines, one envelope per line.
//
//   node bridge/emit-jsonl.mjs                       # the opening snapshot of the demo project
//   node bridge/emit-jsonl.mjs --demo-actions        # plus: select a clip, razor at the playhead,
//                                                    # lock A2, ripple delete, undo, with the updates
//   FILMCRAFT_PROJECT=/abs/p.fcproj node bridge/emit-jsonl.mjs
//
// Actions are given as the A2UI renderer would send them, then mapped to command_run.
// Lines starting with {"action": ...} are the renderer-to-agent messages, for reading the trace.
import {connectFilmcraft} from './mcp-client.mjs';
import {actionToCommand, dataModel, indexCommands, snapshot, SURFACES, updates} from './projection.mjs';

const args = process.env.FILMCRAFT_PROJECT ? ['--project', process.env.FILMCRAFT_PROJECT] : ['--demo'];
const engine = await connectFilmcraft({args, log: line => process.stderr.write(line + '\n')});
const out = value => process.stdout.write(JSON.stringify(value) + '\n');

let revision = 1;
let sequence = await engine.sequence();
let commands = indexCommands(await engine.commandList());
let status = 'Ready';
const model = () => dataModel({sequence, commands, revision, frameUrl: `/frame/${revision}-${sequence.playhead}.png`, status, journal: []});

for (const envelope of snapshot(model(), commands)) out(envelope);

if (process.argv.includes('--demo-actions')) {
  const lastClip = sequence.video?.[0]?.items?.at(-1)?.clip; // nothing sync-locked sits after it
  const steps = [
    {name: 'setPlayhead', sourceComponentId: 'scrub_go', context: {frame: 150}},
    {name: 'runCommand', sourceComponentId: 'edit_sequence_addEdit', context: {command: 'sequence.addEdit'}},
    {name: 'toggleTrackLock', sourceComponentId: 'lane_A2_name', context: {track: 'A2', locked: true}},
    {name: 'selectClip', sourceComponentId: 'clip_' + lastClip, context: {clip: lastClip}},
    {name: 'runCommand', sourceComponentId: 'edit_edit_rippleDelete', context: {command: 'edit.rippleDelete'}},
    {name: 'runCommand', sourceComponentId: 'edit_edit_undo', context: {command: 'edit.undo'}},
  ];
  for (const step of steps) {
    const action = {version: '1.0', action: {...step, surfaceId: SURFACES.timeline, timestamp: new Date().toISOString(),
      context: {...step.context, revision}}};
    out(action);
    const mapped = actionToCommand(action.action, {sequence, commands});
    try {
      const result = await engine.run(mapped.command, mapped.params);
      revision += 1;
      status = `${commands.get(mapped.command)?.label}: done ${JSON.stringify(result)}`;
    } catch (error) {
      status = `${commands.get(mapped.command)?.label} did not run: ${error.message}`;
    }
    process.stderr.write(`${step.name} -> command_run ${mapped.command} ${JSON.stringify(mapped.params)}: ${status}\n`);
    sequence = await engine.sequence();
    commands = indexCommands(await engine.commandList());
    for (const envelope of updates(model(), commands)) out(envelope);
  }
}
engine.close();
