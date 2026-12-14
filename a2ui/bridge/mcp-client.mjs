// A minimal MCP stdio client for `filmcraft-cli mcp`: newline-delimited JSON-RPC 2.0.
// One engine session per bridge; calls are serialized so the session has one writer.
import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';

export const DEFAULT_CLI = process.env.FILMCRAFT_CLI
  ?? `${process.env.HOME}/.local/opt/craft/filmcraft-0.21.1-linux-x86_64/bin/filmcraft-cli`;

/**
 * Start `filmcraft-cli mcp` with the given session arguments
 * (`--demo`, or `--project /abs/p.fcproj`). With the 0.21.1 release, plain `mcp` is already
 * headless and `--headless` is refused; builds from `main` need `--headless` (or `--demo`).
 */
export async function connectFilmcraft({cli = DEFAULT_CLI, args = ['--demo'], capabilities = {}, log = () => {}} = {}) {
  const child = spawn(cli, ['mcp', ...args], {stdio: ['pipe', 'pipe', 'pipe']});
  const pending = new Map();
  let nextId = 1;
  let queue = Promise.resolve();
  let closed = false;

  createInterface({input: child.stdout}).on('line', line => {
    let message;
    try { message = JSON.parse(line); } catch { log('non-JSON line from filmcraft-cli: ' + line); return; }
    const waiter = pending.get(message.id);
    if (!waiter) return; // notifications are not used by this bridge
    pending.delete(message.id);
    if (message.error) waiter.reject(new Error(message.error.message ?? 'MCP error'));
    else waiter.resolve(message.result);
  });
  createInterface({input: child.stderr}).on('line', line => log('[filmcraft-cli] ' + line));
  child.on('exit', code => {
    closed = true;
    for (const waiter of pending.values()) waiter.reject(new Error('filmcraft-cli exited with ' + code));
    pending.clear();
  });

  function request(method, params) {
    if (closed) return Promise.reject(new Error('filmcraft-cli is not running'));
    const id = nextId++;
    const done = new Promise((resolve, reject) => pending.set(id, {resolve, reject}));
    child.stdin.write(JSON.stringify({jsonrpc: '2.0', id, method, params}) + '\n');
    return done;
  }

  // Serialize every tool call: one ordered writer for the engine session.
  function serial(task) {
    const run = queue.then(task, task);
    queue = run.catch(() => {});
    return run;
  }

  const init = await request('initialize', {
    protocolVersion: '2025-06-18', capabilities,
    clientInfo: {name: 'craftstudio-a2ui-bridge', version: '0.1.0'},
  });
  child.stdin.write(JSON.stringify({jsonrpc: '2.0', method: 'notifications/initialized'}) + '\n');

  async function tool(name, args = {}) {
    const result = await serial(() => request('tools/call', {name, arguments: args}));
    const text = result.content?.find(part => part.type === 'text')?.text ?? '';
    if (result.isError) {
      const error = new Error(text || 'the tool reported an error');
      error.tool = name;
      throw error;
    }
    return result;
  }

  async function json(name, args) {
    const result = await tool(name, args);
    const text = result.content?.find(part => part.type === 'text')?.text;
    return text ? JSON.parse(text) : null;
  }

  // For --native: the whole tools/call result (isError, _meta) or the JSON-RPC error, unthrown.
  function call(name, args = {}) {
    return serial(() => request('tools/call', {name, arguments: args}))
      .then(result => ({result}), error => ({error}));
  }

  return {
    server: init.serverInfo,
    call,
    readResource: async uri => (await serial(() => request('resources/read', {uri}))).contents?.[0],
    listResources: async () => (await serial(() => request('resources/list', {}))).resources ?? [],
    instructions: init.instructions,
    tool,
    commandList: () => json('command_list', {}),
    sequence: () => json('sequence_inspect'),
    run: (id, params = {}) => json('command_run', {id, params}),
    async renderFrame(seconds, maxSide = 640) {
      const result = await tool('render_frame', {seconds, max_side: maxSide});
      const image = result.content?.find(part => part.type === 'image');
      if (!image) throw new Error('render_frame returned no image');
      return Buffer.from(image.data, 'base64');
    },
    close() {
      closed = true;
      child.stdin.end();
      child.kill();
    },
  };
}
