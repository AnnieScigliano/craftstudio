// The bridge in native mode: FilmCraft projects itself. The timeline and the command palette come
// from the A2UI resources of a filmcraft-cli built with the `a2ui` feature
// (storytold/filmcraft PR "A2UI projection", our branch AnnieScigliano/filmcraft:a2ui-projection),
// and the page's actions go to its `a2ui_action` tool, which checks the revision and runs the
// command. This file only relays: no projection logic of its own, except the Program monitor
// surface, which FilmCraft does not serve yet (the bridge renders it with render_frame).
//
//   node bridge/native.mjs            (FILMCRAFT_CLI=/path/to/patched/filmcraft-cli)
//
// Same HTTP surface as server.mjs, so web/ and tools/ work unchanged:
//   WS /a2ui, POST /a2ui/action, POST /api/command (a daimon, relayed as an a2ui_action with
//   sourceComponentId "daimon:<name>"), GET /api/state, GET /frame/<rev>-<ticks>.png
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {extname, join, normalize} from 'node:path';
import {fileURLToPath} from 'node:url';
import {WebSocketServer} from 'ws';
import {connectFilmcraft} from './mcp-client.mjs';
import {programComponents, SURFACES} from './projection.mjs';

const TIMELINE_URI = 'a2ui://filmcraft/timeline';
const COMMANDS_URI = 'a2ui://filmcraft/commands';
const BASIC_CATALOG = 'https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json';

const root = fileURLToPath(new URL('../web/dist/', import.meta.url));
const port = Number(process.env.PORT ?? 8790);
const host = process.env.HOST ?? '127.0.0.1';
const humanActor = process.env.HUMAN_ACTOR ?? 'human';
const sessionArgs = process.env.FILMCRAFT_PROJECT ? ['--headless', '--project', process.env.FILMCRAFT_PROJECT] : ['--demo'];

const log = message => console.error(new Date().toISOString().slice(11, 19), message);
const engine = await connectFilmcraft({args: sessionArgs, log, capabilities: {extensions: {'org.a2ui/ui': {}}}});
const listed = (await engine.listResources()).map(resource => resource.uri);
if (!listed.includes(TIMELINE_URI)) {
  log(`this filmcraft-cli (${engine.server.version}) serves no ${TIMELINE_URI}: build it with --features filmcraft-automation/a2ui`);
  process.exit(2);
}
log(`connected to ${engine.server.name} ${engine.server.version}, native A2UI resources: ${listed.filter(u => u.startsWith('a2ui://')).join(', ')}`);

const journal = [];
const frames = new Map();
const sockets = new Set();
let timelineModel = null; // the latest data model FilmCraft sent for the timeline surface

async function read(uri) {
  const content = await engine.readResource(uri);
  if (content?.mimeType !== 'application/a2ui+json') throw new Error(`${uri}: expected application/a2ui+json, got ${content?.mimeType}`);
  return JSON.parse(content.text);
}

/** Remember the timeline's data model from FilmCraft's own messages. */
function observe(messages) {
  for (const message of messages) {
    const update = message.updateDataModel;
    if (update?.surfaceId === SURFACES.timeline && (update.path ?? '/') === '/') timelineModel = update.value;
  }
}

// The Program monitor: the one surface the bridge still makes (FilmCraft serves no frame surface yet).
function programModel() {
  const playhead = timelineModel?.playhead ?? {frame: 0, timecode: ''};
  const revision = timelineModel?.revision ?? 0;
  const key = `${revision}-${playhead.frame}`;
  return {revision, playhead, frame: {url: `/frame/${key}.png`, description: `Program monitor, frame at ${playhead.timecode}`}};
}
const programCreate = () => [
  {version: '1.0', createSurface: {surfaceId: SURFACES.program, catalogId: BASIC_CATALOG}},
  {version: '1.0', updateComponents: {surfaceId: SURFACES.program, components: programComponents().map(c => ({...c, id: c.id.replaceAll('.', '_'),
    ...(c.child ? {child: c.child.replaceAll('.', '_')} : {}), ...(Array.isArray(c.children) ? {children: c.children.map(id => id.replaceAll('.', '_'))} : {})}))}},
  {version: '1.0', updateDataModel: {surfaceId: SURFACES.program, path: '/', value: programModel()}},
];
const programUpdate = () => ({version: '1.0', updateDataModel: {surfaceId: SURFACES.program, path: '/', value: programModel()}});

function broadcast(messages) {
  const frame = JSON.stringify(messages);
  for (const socket of sockets) if (socket.readyState === socket.OPEN) socket.send(frame);
}

/** The opening snapshot, read from FilmCraft's resources. */
async function snapshot() {
  const messages = [...await read(TIMELINE_URI), ...await read(COMMANDS_URI)];
  observe(messages);
  return [...programCreate(), ...messages];
}

/** Relay one A2UI action to FilmCraft's a2ui_action; FilmCraft checks the revision and runs it. */
async function act(action, actor) {
  const args = {name: action.name, surfaceId: action.surfaceId, sourceComponentId: action.sourceComponentId,
    timestamp: action.timestamp ?? new Date().toISOString(), context: action.context ?? {}};
  if (typeof action.userMessage === 'string') args.userMessage = action.userMessage;
  const {result, error} = await engine.call('a2ui_action', args);
  if (error) return {status: 400, body: {message: error.message}};
  const messages = result._meta?.['org.a2ui/ui']?.messages ?? [];
  observe(messages);
  broadcast([...messages, programUpdate()]);
  const reply = JSON.parse(result.content?.find(part => part.type === 'text')?.text ?? '{}');
  const line = `r${reply.revision} · ${reply.status} · ${actor}`;
  journal.push({actor, command: reply.command, revision: reply.revision, ok: reply.ok, line, at: new Date().toISOString()});
  log(line);
  const status = reply.ok ? 200 : reply.result?.stale ? 409 : 422;
  return {status, body: {revision: reply.revision, message: reply.status, result: reply.result}};
}

async function readJson(request) {
  if (request.headers['content-type']?.split(';')[0] !== 'application/json') throw new Error('Send JSON');
  let body = '';
  for await (const chunk of request) {
    body += chunk;
    if (body.length > 65536) throw new Error('Request too large');
  }
  return JSON.parse(body);
}

function reply(response, status, value) {
  response.writeHead(status, {'Content-Type': 'application/json', 'Cache-Control': 'no-store'});
  response.end(JSON.stringify(value));
}

const types = {'.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.ttf': 'font/ttf', '.map': 'application/json'};

const server = createServer(async (request, response) => {
  const url = new URL(request.url ?? '/', 'http://localhost');
  try {
    if (request.method === 'POST' && (url.pathname === '/a2ui/action' || url.pathname === '/api/command')) {
      if (request.headers.origin !== undefined && request.headers.origin !== 'http://' + request.headers.host) {
        reply(response, 403, {message: 'Use the local page.'});
        return;
      }
      const body = await readJson(request);
      if (url.pathname === '/a2ui/action') {
        if (body?.version !== '1.0' || !body.action) { reply(response, 400, {message: 'Expected an A2UI 1.0 action'}); return; }
        const {status, body: answer} = await act(body.action, humanActor);
        reply(response, status, answer);
        return;
      }
      // A daimon's command, relayed through the same tool and the same revision check.
      const actor = body.actor ?? 'daimon';
      const action = {name: 'runCommand', surfaceId: SURFACES.timeline, sourceComponentId: actor.replace(/[^A-Za-z0-9_]/g, '_'),
        context: {...(body.params ?? {}), command: body.id, revision: body.expectedRevision ?? timelineModel?.revision}};
      const {status, body: answer} = await act(action, actor);
      reply(response, status, answer);
      return;
    }
    if (request.method === 'GET' && url.pathname === '/api/state') {
      reply(response, 200, {revision: timelineModel?.revision, model: timelineModel, journal});
      return;
    }
    if (request.method === 'GET' && url.pathname.startsWith('/frame/')) {
      const key = url.pathname.slice('/frame/'.length).replace(/\.png$/, '');
      let png = frames.get(key);
      if (!png) {
        // The key names the revision and the playhead frame the page was shown; render_frame without
        // `seconds` renders the playhead, which is that frame unless it has moved again since.
        const result = await engine.tool('render_frame', {max_side: 640});
        const image = result.content?.find(part => part.type === 'image');
        png = Buffer.from(image.data, 'base64');
        frames.set(key, png);
        if (frames.size > 48) frames.delete(frames.keys().next().value);
      }
      response.writeHead(200, {'Content-Type': 'image/png', 'Cache-Control': 'max-age=3600'});
      response.end(png);
      return;
    }
    if (request.method === 'GET') {
      const path = normalize(join(root, url.pathname === '/' ? 'index.html' : url.pathname));
      if (!path.startsWith(root)) { reply(response, 404, {message: 'Not found'}); return; }
      const content = await readFile(path).catch(() => null);
      if (!content) { reply(response, 404, {message: 'Not found'}); return; }
      response.writeHead(200, {'Content-Type': types[extname(path)] ?? 'application/octet-stream'});
      response.end(content);
      return;
    }
    reply(response, 405, {message: 'Method not allowed'});
  } catch (error) {
    log(error.stack ?? error.message);
    reply(response, 400, {message: error.message});
  }
});

await snapshot(); // so /api/state answers before the first page connects

const wss = new WebSocketServer({server, path: '/a2ui'});
wss.on('connection', async socket => {
  sockets.add(socket);
  socket.on('close', () => sockets.delete(socket));
  try { socket.send(JSON.stringify(await snapshot())); } catch (error) { log('snapshot: ' + error.message); }
});

server.listen(port, host, () => log(`native mode: open http://${host}:${port}/  (A2UI from FilmCraft's own resources)`));

const stop = () => { engine.close(); server.close(); process.exit(0); };
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
