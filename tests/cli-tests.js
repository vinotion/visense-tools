'use strict';

const http         = require('http'),
      path         = require('path'),
      { once }     = require('events'),
      { execFile } = require('child_process');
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

for (const [script, args] of [['visense-authentication', AUTH_ARGS], ['visense-systeminfo', INFO_ARGS]]) {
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
