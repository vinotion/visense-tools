'use strict';

const http                = require('http'),
      path                = require('path'),
      { once }            = require('events'),
      { execFile, spawn } = require('child_process'),
      { WebSocketServer } = require('ws');
const { test } = QUnit;


function runCli(script, args) {
  return new Promise((resolve) => {
    execFile(process.execPath, [path.join(__dirname, '..', 'bin', script), ...args], (error, stdout, stderr) => {
      resolve({ code: error ? error.code : 0, stdout: stdout.trim(), stderr });
    });
  });
}


// --------------------------------------------------------------------------------------
QUnit.module('Command-line argument validation');

const AUTH_ARGS = ['--ip', '127.0.0.1', '--command', 'SignOut', '--sessionToken', 'dummy', '--no-ssl'];
const INFO_ARGS = ['--ip', '127.0.0.1', '--username', 'dummy', '--password', 'dummy', '--no-ssl'];
const DIAG_ARGS = ['--ip', '127.0.0.1', '--username', 'dummy', '--password', 'dummy', '--days', '1', '--no-ssl'];

for (const [script, args] of [['visense-authentication', AUTH_ARGS], ['visense-systeminfo', INFO_ARGS], ['visense-ws-diagnostics', DIAG_ARGS]]) {
  test(script + ': invalid port and timeout values are rejected', async (assert) => {
    for (const port of ['0', '65536', '-1', '80.5', '0x50', '1e3', 'abc', '']) {
      const result = await runCli(script, [...args, '--port', port]);
      assert.strictEqual(result.code, 1, '--port ' + JSON.stringify(port) + ': rejected');
      assert.true(/--port/.test(result.stderr), '--port ' + JSON.stringify(port) + ': error names the option');
    }
    for (const timeout of ['0', '-5', 'abc', '0x10', '']) {
      const result = await runCli(script, [...args, '--timeout', timeout]);
      assert.strictEqual(result.code, 1, '--timeout ' + JSON.stringify(timeout) + ': rejected');
      assert.true(/--timeout/.test(result.stderr), '--timeout ' + JSON.stringify(timeout) + ': error names the option');
    }
  });

  test(script + ': missing --ip is rejected', async (assert) => {
    const result = await runCli(script, args.slice(2));
    assert.strictEqual(result.code, 1, 'Exit code 1');
    assert.true(/--ip/.test(result.stderr), 'Error names the option');
  });

  test(script + ': usage errors are printed to stderr only', async (assert) => {
    const result = await runCli(script, [...args, '--insecure']);
    assert.strictEqual(result.code, 1, 'Exit code 1');
    assert.strictEqual(result.stdout, '', 'Nothing printed to stdout');
    assert.true(/Usage:/.test(result.stderr) && /Error:/.test(result.stderr), 'Usage and error printed to stderr');
  });
}

test('visense-authentication: command validation', async (assert) => {
  const base = ['--ip', '127.0.0.1', '--no-ssl'];
  for (const [label, args, pattern] of [
    ['missing --command',               [],                                     /--command/],
    ['invalid --command',               ['--command', 'Nonsense'],              /--command/],
    ['SignIn without credentials',      ['--command', 'SignIn'],                /username/],
    ['SignOut without session token',   ['--command', 'SignOut'],               /sessionToken/]
  ]) {
    const result = await runCli('visense-authentication', [...base, ...args]);
    assert.strictEqual(result.code, 1, label + ': exit code 1');
    assert.true(pattern.test(result.stderr), label + ': error explains the problem');
  }
});

test('visense-systeminfo: missing credentials are rejected', async (assert) => {
  for (const option of ['--username', '--password']) {
    const args = INFO_ARGS.filter((arg, i, all) => (arg !== option) && (all[i - 1] !== option));
    const result = await runCli('visense-systeminfo', args);
    assert.strictEqual(result.code, 1, option + ' missing: exit code 1');
    assert.true(new RegExp(option).test(result.stderr), option + ' missing: error names the option');
  }
});


test('visense-ws-diagnostics: --days validation', async (assert) => {
  const base = DIAG_ARGS.filter((arg, i, all) => (arg !== '--days') && (all[i - 1] !== '--days'));
  let result = await runCli('visense-ws-diagnostics', base);
  assert.strictEqual(result.code, 1, 'Missing --days: exit code 1');
  assert.true(/--days/.test(result.stderr), 'Missing --days: error names the option');

  for (const days of ['0', '-1', '1.5', '0x10', '1e3', 'abc', '']) {
    result = await runCli('visense-ws-diagnostics', [...base, '--days', days]);
    assert.strictEqual(result.code, 1, '--days ' + JSON.stringify(days) + ': rejected');
    assert.true(/--days/.test(result.stderr), '--days ' + JSON.stringify(days) + ': error names the option');
  }
});


// --------------------------------------------------------------------------------------
QUnit.module('Command-line session handling', (hooks) => {
  let server, port, requests, configStatus, signInBody;

  hooks.before(async () => {
    server = http.createServer((req, res) => {
      let body = '';
      req.on('data', (chunk) => body += chunk);
      req.on('end', () => {
        requests.push(req.url.startsWith('/api/v2/authenticate') ? new URLSearchParams(body).get('Command') : 'config');
        const isAuth = req.url.startsWith('/api/v2/authenticate');
        res.writeHead(isAuth ? 200 : configStatus, { 'Content-Type': 'application/json' });
        res.end(isAuth ? signInBody : JSON.stringify({ Data: ['Application', { Value: 'dummy-value', State: 'dummy-state' }] }));
      });
    });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    port = String(server.address().port);
  });

  hooks.beforeEach(() => {
    requests = [];
    configStatus = 200;
    signInBody = JSON.stringify({ Message: { Success: 'OK' }, Data: { SessionToken: 'dummy-token' } });
  });

  hooks.after(async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  });

  const infoArgs = () => ['--ip', '127.0.0.1', '--port', port, '--username', 'dummy', '--password', 'dummy', '--no-ssl'];

  test('visense-systeminfo signs out after success', async (assert) => {
    const result = await runCli('visense-systeminfo', infoArgs());
    assert.strictEqual(result.code, 0, 'Exit code 0');
    assert.true(/Product name\s+: dummy-value/.test(result.stdout), 'System information printed');
    assert.true(/Connection status \(ch0\)\s+: dummy-state/.test(result.stdout), 'Connection status of channel 0 printed');
    assert.strictEqual(requests.filter((command) => command === 'SignOut').length, 1, 'Session token freed');
  });

  test('visense-systeminfo signs out when a query fails', async (assert) => {
    configStatus = 500;
    const result = await runCli('visense-systeminfo', infoArgs());
    assert.strictEqual(result.code, 1, 'Exit code 1');
    assert.true(/Error:/.test(result.stderr), 'Error printed');
    assert.strictEqual(requests.filter((command) => command === 'SignOut').length, 1, 'Session token freed');
  });

  test('visense-authentication fails when sign in returns no session token', async (assert) => {
    signInBody = JSON.stringify({ Message: { Error: 'Invalid credentials' } });
    const result = await runCli('visense-authentication', ['--ip', '127.0.0.1', '--port', port, '--command', 'SignIn',
                                                           '--username', 'dummy', '--password', 'dummy', '--no-ssl']);
    assert.strictEqual(result.code, 1, 'Exit code 1');
    assert.strictEqual(result.stdout, '', 'No (empty) token printed');
    assert.true(/no session token/.test(result.stderr), 'Error explains the problem');
  });
});


// --------------------------------------------------------------------------------------
QUnit.module('visense-ws-diagnostics', (hooks) => {
  const DAY = 24 * 60 * 60 * 1000;
  const packet = (timestamp) => ({
    Id: 'SystemDiagnostics', Type: 'SystemDiagnosticsPacket', Timestamp: timestamp, Meta: 3,
    Payload: { Uptime: 1107125, LoadAverage1: 1.37, LoadAverage5: 1.26, LoadAverage15: 1.21, IpAddress: '127.0.0.1',
               ThermalZones: { NumberOfThermalZones: 1, ThermalZones: [{ Description: 'CPU-therm', Temperature: 51, IsEnabled: true }] },
               IsNtpSynchronized: true }
  });
  const HISTORY = [packet('2026-12-10T12:00:00.023Z'), packet('2026-12-10T18:00:00.012Z')];
  const LIVE    = packet('2026-12-11T00:00:00.040Z');

  let server, wss, port, auth, queries, handshakes, configError;

  // The system sends pretty-printed JSON messages.
  const send = (socket, message) => socket.send(JSON.stringify(message, null, 2));

  hooks.before(async () => {
    server = http.createServer((req, res) => {
      let body = '';
      req.on('data', (chunk) => body += chunk);
      req.on('end', () => {
        auth.push(new URLSearchParams(body).get('Command') || new URL(req.url, 'http://localhost').searchParams.get('Command'));
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ Message: { Success: 'OK' }, Data: { SessionToken: 'dummy-token' } }));
      });
    });

    wss = new WebSocketServer({ server, path: '/api/v2/data/diagnostics' });
    wss.on('connection', (socket, req) => {
      handshakes.push(req.headers['x-authentication-token']);
      let live = false;
      socket.on('message', (data) => {
        const query = JSON.parse(data.toString());
        queries.push(query);
        const select = query.Command.Set.Select;
        if (query.Reference === 'Config') {
          live = (select['Channel/Parameter/BlockingMode'] === 'Blocking');
          send(socket, configError ? { Reference: 'Config', Message: { Error: configError } }
                                   : { Reference: 'Config', Data: [{ Name: 'Channel', FullName: 'Channel', Children: [] }] });
        } else if (select.Stream === true) {
          send(socket, { Reference: 'Stream', Data: [{ Name: 'Stream', FullName: 'Stream', Value: true }] });
          HISTORY.forEach((p) => send(socket, { Reference: 'Stream', Packet: p }));
          if (live) {
            setTimeout(() => send(socket, { Reference: 'Stream', Packet: LIVE }), 100);
          } else {
            send(socket, { Reference: 'Stream', Message: { Info: 'End of stream reached', Code: 'EOS', Id: 'SystemDiagnostics' } });
          }
        }
      });
    });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    port = String(server.address().port);
  });

  hooks.beforeEach(() => {
    auth = [];
    queries = [];
    handshakes = [];
    configError = null;
  });

  hooks.after(async () => {
    wss.clients.forEach((client) => client.terminate());
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  });

  const args = (...extra) => ['--ip', '127.0.0.1', '--port', port, '--username', 'dummy', '--password', 'dummy', '--no-ssl', ...extra];
  const lines = (stdout) => stdout.split('\n').filter((line) => line.length > 0);

  test('History is printed as compact JSON lines until end-of-stream', async (assert) => {
    const before = Date.now();
    const result = await runCli('visense-ws-diagnostics', args('--days', '2'));
    assert.strictEqual(result.code, 0, 'Exit code 0');
    assert.deepEqual(lines(result.stdout), HISTORY.map((p) => JSON.stringify(p)), 'One compact Packet object per line');

    const select = queries[0].Command.Set.Select;
    const timeStop = Date.parse(select['Channel/Parameter/TimeStop']);
    assert.strictEqual(queries[0].Reference, 'Config', 'First query configures the data selection');
    assert.strictEqual(select['Channel/Parameter/Enabled'], true, 'API enabled');
    assert.strictEqual(select['Channel/Parameter/BlockingMode'], 'Non-blocking', 'Non-blocking mode');
    assert.true((timeStop >= before - 1000) && (timeStop <= Date.now()), 'TimeStop is now');
    assert.strictEqual(timeStop - Date.parse(select['Channel/Parameter/TimeStart']), 2 * DAY, 'TimeStart is 2 days before TimeStop');
    assert.deepEqual(queries[1].Command.Set.Select, { Stream: true }, 'Streaming is started in a separate query');
    assert.deepEqual(handshakes, ['dummy-token'], 'Session token sent in the WebSocket handshake');
    assert.deepEqual(auth, ['SignIn', 'SignOut'], 'Signed in and out');
  });

  test('--live keeps listening until interrupted', async (assert) => {
    const child = spawn(process.execPath, [path.join(__dirname, '..', 'bin', 'visense-ws-diagnostics'), ...args('--days', '1', '--live')]);
    let stdout = '';
    child.stdout.on('data', (chunk) => {
      stdout += chunk;
      if (lines(stdout).length === HISTORY.length + 1) {
        child.kill('SIGINT');
      }
    });
    const [code] = await once(child, 'exit');

    assert.strictEqual(code, 0, 'Exit code 0 after SIGINT');
    assert.deepEqual(lines(stdout), [...HISTORY, LIVE].map((p) => JSON.stringify(p)), 'History and live packets printed');
    const select = queries[0].Command.Set.Select;
    assert.strictEqual(select['Channel/Parameter/BlockingMode'], 'Blocking', 'Blocking mode');
    assert.false('Channel/Parameter/TimeStop' in select, 'No TimeStop (keeps the default end time)');
    assert.deepEqual(auth, ['SignIn', 'SignOut'], 'Signed out after SIGINT');
  });

  test('A system error fails the program and signs out', async (assert) => {
    configError = 'Invalid parameter';
    const result = await runCli('visense-ws-diagnostics', args('--days', '1'));
    assert.strictEqual(result.code, 1, 'Exit code 1');
    assert.strictEqual(result.stdout, '', 'Nothing printed to stdout');
    assert.true(/Invalid parameter/.test(result.stderr), 'System error printed');
    assert.deepEqual(auth, ['SignIn', 'SignOut'], 'Signed out');
  });
});
