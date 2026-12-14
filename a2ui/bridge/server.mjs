// The bridge: one FilmCraft engine session (filmcraft-cli mcp over stdio), projected as A2UI 1.0.
//
//   GET  /                    the Three.js page (web/dist)
//   WS   /a2ui                A2UI envelope arrays: a createSurface snapshot, then live updates
//   POST /a2ui/action         an A2UI 1.0 action from the projection (actor: the person at the page)
//   POST /api/command         a direct command from a daimon: {id, params, expectedRevision, actor}
//   GET  /api/state           the current data model, revision and journal (for agents and tests)
//   GET  /frame/<rev>-<frame>.png   the Program frame at the playhead, from render_frame
//
// Both write paths go through the same command_run contract and the same revision check, and the
// journal keeps who did what. Loopback only; no authentication, as befits a local prototype.
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {extname, join, normalize} from 'node:path';
import {fileURLToPath} from 'node:url';
import {WebSocketServer} from 'ws';
import {connectFilmcraft} from './mcp-client.mjs';
import {actionToCommand, dataModel, indexCommands, snapshot, updates} from './projection.mjs';

const root = fileURLToPath(new URL('../web/dist/', import.meta.url));
const port = Number(process.env.PORT ?? 8790);
const host = process.env.HOST ?? '127.0.0.1';
const humanActor = process.env.HUMAN_ACTOR ?? 'human';
const sessionArgs = process.env.FILMCRAFT_PROJECT ? ['--project', process.env.FILMCRAFT_PROJECT] : ['--demo'];

const log = message => console.error(new Date().toISOString().slice(11, 19), message);
const engine = await connectFilmcraft({args: sessionArgs, log});
log(`connected to ${engine.server.name} ${engine.server.version} (${sessionArgs.join(' ')})`);

let revision = 1;
let sequence = await engine.sequence();
let commands = indexCommands(await engine.commandList());
let status = `Connected to FilmCraft ${engine.server.version}`;
let playing = null;
const journal = [];
const frames = new Map(); // key -> PNG, a small cache
const sockets = new Set();

const frameKey = () => `${revision}-${sequence.playhead ?? 0}`;
const model = () => dataModel({sequence, commands, revision, frameUrl: `/frame/${frameKey()}.png`, status, journal, playing: Boolean(playing)});

function broadcast(envelopes) {
  const frame = JSON.stringify(envelopes);
  for (const socket of sockets) if (socket.readyState === socket.OPEN) socket.send(frame);
}

async function refresh({structure = true} = {}) {
  sequence = await engine.sequence();
  commands = indexCommands(await engine.commandList());
  broadcast(updates(model(), commands, {structure}));
}

/** Run one command for an actor, after checking the revision the actor saw. */
async function execute({command, params, expectedRevision, actor}) {
  if (expectedRevision !== undefined && expectedRevision !== revision) {
    const error = new Error(`The timeline changed (revision ${revision}, you saw ${expectedRevision}). Showing the latest.`);
    error.status = 409;
    throw error;
  }
  const spec = commands.get(command);
  try {
    const result = await engine.run(command, params);
    revision += 1;
    const line = `r${revision} · ${spec?.label ?? command} · ${actor}`;
    journal.push({revision, actor, command, params, result, line, at: new Date().toISOString()});
    status = `${spec?.label ?? command}: done (${actor})${summary(result)}`;
    log(`${actor} ${command} ${JSON.stringify(params)} -> ${JSON.stringify(result)}`);
    return result;
  } catch (error) {
    status = `${spec?.label ?? command} did not run: ${error.message}`;
    log(`${actor} ${command} failed: ${error.message}`);
    error.status = 422;
    throw error;
  } finally {
    await refresh();
  }
}

function summary(result) {
  if (!result || typeof result !== 'object') return '';
  const parts = Object.entries(result).filter(([, value]) => typeof value !== 'object').slice(0, 3);
  return parts.length ? ' · ' + parts.map(([key, value]) => `${key} ${value}`).join(', ') : '';
}

// Preview playback: the headless engine has no playback command, so the bridge steps the
// playhead with playhead.set and the Program surface follows the rendered frames.
function togglePreview(actor) {
  if (playing) {
    clearInterval(playing);
    playing = null;
    status = `Preview stopped (${actor})`;
    return refresh();
  }
  const fps = sequence.settings?.frame_rate ? sequence.settings.frame_rate.num / sequence.settings.frame_rate.den : 24;
  const step = Math.max(1, Math.round(fps / 6)); // six Program frames per second of footage
  status = `Preview playing (${actor}); the bridge steps ${step} frames every 1/6 s`;
  playing = setInterval(async () => {
    const frame = Math.floor((sequence.playhead * fps) / 254016000000) + step;
    if (frame >= (sequence.durationFrames ?? 0)) { togglePreview('end of sequence'); return; }
    try {
      await engine.run('playhead.set', {frame});
      await refresh({structure: false});
    } catch (error) { log('preview: ' + error.message); }
  }, 1000 / 6);
  return refresh();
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
        const action = body.action;
        const mapped = actionToCommand(action, {sequence, commands});
        if (mapped.bridge === 'togglePreview') { await togglePreview(humanActor); reply(response, 200, {revision}); return; }
        if (playing) await togglePreview(humanActor);
        const result = await execute({...mapped, expectedRevision: action.context?.revision, actor: humanActor});
        reply(response, 200, {revision, result});
        return;
      }
      const result = await execute({command: body.id, params: body.params ?? {}, expectedRevision: body.expectedRevision, actor: body.actor ?? 'daimon'});
      reply(response, 200, {revision, result});
      return;
    }
    if (request.method === 'GET' && url.pathname === '/api/state') {
      reply(response, 200, {revision, model: model(), journal});
      return;
    }
    if (request.method === 'GET' && url.pathname.startsWith('/frame/')) {
      const key = url.pathname.slice('/frame/'.length).replace(/\.png$/, '');
      let png = frames.get(key);
      if (!png) {
        const ticks = Number(key.split('-')[1] ?? sequence.playhead ?? 0);
        png = await engine.renderFrame(ticks / 254016000000, 640);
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
    if (error.status !== 409 && error.status !== 422) log(error.stack ?? error.message);
    if (error.status === 409) { status = error.message; broadcast(updates(model(), commands, {structure: false})); }
    if (!error.status) {
      // A mapping error (unknown action, missing params): say so in the status line too.
      status = error.message;
      broadcast(updates(model(), commands, {structure: false}));
    }
    reply(response, error.status ?? 400, {message: error.message, revision});
  }
});

const wss = new WebSocketServer({server, path: '/a2ui'});
wss.on('connection', socket => {
  sockets.add(socket);
  socket.on('close', () => sockets.delete(socket));
  socket.send(JSON.stringify(snapshot(model(), commands)));
});

server.listen(port, host, () => log(`open http://${host}:${port}/  (A2UI stream ws://${host}:${port}/a2ui)`));

const stop = () => { engine.close(); server.close(); process.exit(0); };
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
