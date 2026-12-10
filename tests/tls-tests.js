'use strict';

const fs                   = require('fs'),
      os                   = require('os'),
      path                 = require('path'),
      https                = require('https'),
      { once }             = require('events'),
      { execFileSync,
        execFile }         = require('child_process'),
      { WebSocketServer }  = require('ws'),
      Authentication       = require('../lib/authentication'),
      ConfigurationAdapter = require('../lib/configuration-adapter'),
      ViSenseSystem        = require('../lib/visense-system'),
      WebSocketConnection  = require('../lib/websocket-connection'),
      tlsUtils             = require('../lib/tls-options');
const { test } = QUnit;

const TIMEOUT     = 2000;
const CREDENTIALS = { username: 'dummy-user', password: 'dummy-password' };
const TOKEN       = 'dummy-token';
const UNTRUSTED   = /unable to verify|self[- ]signed/i;
const MISMATCH    = /altnames/i;


/**
 * Generate throwaway certificates in a temporary directory:
 *  - ca:         test CA (not in the system trust store),
 *  - trusted:    signed by the test CA, SAN IP:127.0.0.1,
 *  - wrongIp:    signed by the test CA, SAN IP:127.0.0.2,
 *  - selfSigned: self-signed leaf (CA:FALSE), SAN IP:127.0.0.1.
 */
function generateCertificates(dir) {
  const file = (name) => path.join(dir, name);
  const openssl = (...args) => execFileSync('openssl', args, { cwd: dir, stdio: 'pipe' });
  const csr = (name) => openssl('req', '-new', '-newkey', 'rsa:2048', '-nodes', '-subj', '/CN=' + name,
                                '-keyout', file(name + '.key'), '-out', file(name + '.csr'));
  const ext = (name, ip) => fs.writeFileSync(file(name + '.ext'), 'subjectAltName=IP:' + ip + '\nbasicConstraints=CA:FALSE\n');

  openssl('req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1', '-subj', '/CN=visense-tools test CA',
          '-keyout', file('ca.key'), '-out', file('ca.pem'));

  for (const [name, ip] of [['trusted', '127.0.0.1'], ['wrongIp', '127.0.0.2']]) {
    csr(name);
    ext(name, ip);
    openssl('x509', '-req', '-in', file(name + '.csr'), '-CA', file('ca.pem'), '-CAkey', file('ca.key'),
            '-set_serial', '1', '-days', '1', '-extfile', file(name + '.ext'), '-out', file(name + '.pem'));
  }

  csr('selfSigned');
  ext('selfSigned', '127.0.0.1');
  openssl('x509', '-req', '-in', file('selfSigned.csr'), '-signkey', file('selfSigned.key'),
          '-days', '1', '-extfile', file('selfSigned.ext'), '-out', file('selfSigned.pem'));

  const read = (name) => fs.readFileSync(file(name));
  return {
    caFile: file('ca.pem'),
    ca: read('ca.pem'),
    trusted:    { key: read('trusted.key'),    cert: read('trusted.pem') },
    wrongIp:    { key: read('wrongIp.key'),    cert: read('wrongIp.pem') },
    selfSigned: { key: read('selfSigned.key'), cert: read('selfSigned.pem') }
  };
}


/**
 * Start a fake ViSense system (HTTPS + WebSocket) recording every request it receives.
 */
async function startServer(credentials) {
  const requests = [];
  const server = https.createServer(credentials, (req, res) => {
    let body = '';
    req.on('data', (chunk) => body += chunk);
    req.on('end', () => {
      requests.push({ url: req.url, token: req.headers['x-authentication-token'], body });
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({
        Message: { Success: true },
        Data: req.url.startsWith('/api/v2/authenticate') ? { SessionToken: TOKEN } : { Value: 'dummy-value', State: 'dummy-state' }
      }));
    });
  });

  const wss = new WebSocketServer({ server });
  wss.on('connection', (socket, req) => requests.push({ url: req.url }));

  server.listen(0, '127.0.0.1');
  await once(server, 'listening');

  return {
    requests,
    address: { ip: '127.0.0.1', port: server.address().port },
    async close() {
      wss.clients.forEach((client) => client.terminate());
      await new Promise((resolve) => wss.close(resolve));
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
    }
  };
}


/**
 * All network operations of the library, each using a fresh instance.
 */
function operations(address, tlsOptions) {
  return {
    signIn:         () => Authentication(address, true, TIMEOUT, tlsOptions).signIn(CREDENTIALS),
    verify:         () => Authentication(address, true, TIMEOUT, tlsOptions).verify(),
    signOut:        () => {
      const x = Authentication(address, true, TIMEOUT, tlsOptions);
      x.setSessionToken(TOKEN);
      return x.signOut();
    },
    getParameter:   () => ConfigurationAdapter(address, true, TOKEN, TIMEOUT, tlsOptions).getParameter('Dummy/Parameter'),
    setParameter:   () => ConfigurationAdapter(address, true, TOKEN, TIMEOUT, tlsOptions).setParameter('Dummy/Parameter', 'dummy'),
    getSignal:      () => ConfigurationAdapter(address, true, TOKEN, TIMEOUT, tlsOptions).getSignal('Dummy/Signal'),
    setSlot:        () => ConfigurationAdapter(address, true, TOKEN, TIMEOUT, tlsOptions).setSlot('Dummy/Slot', 'dummy'),
    getProductName: () => ViSenseSystem(address, true, TOKEN, undefined, TIMEOUT, tlsOptions).getProductName(),
    webSocket:      () => {
      const x = WebSocketConnection(address, true, '/api/v2/data/dummy', TOKEN, tlsOptions);
      return x.open().then(() => x.close());
    }
  };
}


async function assertAllRejected(assert, server, tlsOptions, expected) {
  server.requests.length = 0;
  for (const [name, operation] of Object.entries(operations(server.address, tlsOptions))) {
    await assert.rejects(operation(), expected, name + ' is refused');
  }
  assert.deepEqual(server.requests, [], 'No request reached the server');
}


async function assertAllAccepted(assert, server, tlsOptions) {
  server.requests.length = 0;
  const ops = operations(server.address, tlsOptions);
  for (const [name, operation] of Object.entries(ops)) {
    await operation();
    assert.ok(true, name + ' succeeds');
  }
  assert.strictEqual(server.requests.length, Object.keys(ops).length, 'Every request reached the server');
}


function runCli(script, args) {
  return new Promise((resolve) => {
    execFile(process.execPath, [path.join(__dirname, '..', 'bin', script), ...args], (error, stdout, stderr) => {
      resolve({ code: error ? error.code : 0, stdout: stdout.trim(), stderr });
    });
  });
}


// --------------------------------------------------------------------------------------
QUnit.module('TLS options validation');

test('Defaults verify certificates', (assert) => {
  assert.deepEqual(tlsUtils.toNodeTlsOptions(undefined), { rejectUnauthorized: true }, 'Node options: no TLS options');
  assert.deepEqual(tlsUtils.toNodeTlsOptions({}), { rejectUnauthorized: true }, 'Node options: empty TLS options');
  assert.deepEqual(tlsUtils.toGotHttpsOptions(undefined), { rejectUnauthorized: true }, 'got options: no TLS options');
  assert.deepEqual(tlsUtils.toGotHttpsOptions({ ca: 'PEM' }), { rejectUnauthorized: true, certificateAuthority: 'PEM' }, 'got options: custom CA');
  assert.deepEqual(tlsUtils.toNodeTlsOptions({ insecure: true }), { rejectUnauthorized: false }, 'Node options: explicit insecure');
});


test('Factory functions validate TLS options', (assert) => {
  const address = { ip: '127.0.0.1', port: 443 };
  const factories = {
    Authentication:       (o) => Authentication(address, true, undefined, o),
    ConfigurationAdapter: (o) => ConfigurationAdapter(address, true, TOKEN, undefined, o),
    ViSenseSystem:        (o) => ViSenseSystem(address, true, TOKEN, undefined, undefined, o),
    WebSocketConnection:  (o) => WebSocketConnection(address, true, '/dummy', TOKEN, o)
  };
  const invalid = [null, [], 'nonsense', { rejectUnauthorized: false }, { insecure: 'yes' }, { ca: 1 },
                   { ca: '' }, { ca: [] }, { ca: ['PEM', 1] }, { insecure: true, ca: 'PEM' }];
  const valid = [undefined, {}, { insecure: true }, { insecure: false }, { ca: 'PEM' },
                 { ca: Buffer.from('PEM') }, { ca: ['PEM', Buffer.from('PEM')] }];

  for (const [name, factory] of Object.entries(factories)) {
    invalid.forEach((o) => assert.throws(() => factory(o), name + ' rejects ' + JSON.stringify(o)));
    valid.forEach((o) => assert.strictEqual(typeof factory(o), 'object', name + ' accepts ' + JSON.stringify(o)));
  }
});


// --------------------------------------------------------------------------------------
QUnit.module('TLS certificate verification', (hooks) => {
  let dir, certs, servers;

  hooks.before(async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'visense-tools-tls-'));
    certs = generateCertificates(dir);
    servers = {
      trusted:    await startServer(certs.trusted),
      wrongIp:    await startServer(certs.wrongIp),
      selfSigned: await startServer(certs.selfSigned)
    };
  });

  hooks.after(async () => {
    await Promise.all(Object.values(servers).map((server) => server.close()));
    fs.rmSync(dir, { recursive: true, force: true });
  });

  test('Untrusted certificate is refused by default', async (assert) => {
    await assertAllRejected(assert, servers.trusted, undefined, UNTRUSTED);
  });

  test('Self-signed certificate is refused by default', async (assert) => {
    await assertAllRejected(assert, servers.selfSigned, undefined, UNTRUSTED);
  });

  test('Certificate issued by a custom CA is accepted', async (assert) => {
    await assertAllAccepted(assert, servers.trusted, { ca: certs.ca });
  });

  test('Self-signed certificate supplied as CA is accepted', async (assert) => {
    await assertAllAccepted(assert, servers.selfSigned, { ca: certs.selfSigned.cert });
  });

  test('Certificate not matching the IP-address is refused, even if its CA is trusted', async (assert) => {
    await assertAllRejected(assert, servers.wrongIp, { ca: certs.ca }, MISMATCH);
  });

  test('Custom CA does not trust certificates from other issuers', async (assert) => {
    await assertAllRejected(assert, servers.selfSigned, { ca: certs.ca }, UNTRUSTED);
  });

  test('Verification can be disabled explicitly', async (assert) => {
    await assertAllAccepted(assert, servers.selfSigned, { insecure: true });
  });

  test('Session token and request details are sent once verified', async (assert) => {
    const server = servers.trusted;
    server.requests.length = 0;
    const auth = Authentication(server.address, true, TIMEOUT, { ca: certs.ca });
    await auth.signIn(CREDENTIALS);
    assert.strictEqual(auth.getSessionToken(), TOKEN, 'Session token acquired');
    assert.strictEqual(await ConfigurationAdapter(server.address, true, auth.getSessionToken(), TIMEOUT, { ca: certs.ca }).getParameter('Dummy'),
                       'dummy-value', 'Parameter retrieved');
    assert.strictEqual(server.requests[1].token, TOKEN, 'Token sent in request header');
  });

  test('visense-authentication command-line utility', async (assert) => {
    const server = servers.trusted;
    const args = ['--ip', '127.0.0.1', '--port', String(server.address.port), '--command', 'SignIn',
                  '--username', CREDENTIALS.username, '--password', CREDENTIALS.password, '--timeout', String(TIMEOUT)];

    server.requests.length = 0;
    let result = await runCli('visense-authentication', args);
    assert.strictEqual(result.code, 1, 'Untrusted certificate: fails');
    assert.notStrictEqual(result.stdout, TOKEN, 'Untrusted certificate: no token printed');
    assert.deepEqual(server.requests, [], 'Untrusted certificate: no request reached the server');

    result = await runCli('visense-authentication', [...args, '--ca', certs.caFile]);
    assert.strictEqual(result.code, 0, '--ca: succeeds');
    assert.strictEqual(result.stdout, TOKEN, '--ca: token printed');

    result = await runCli('visense-authentication', [...args, '--insecure']);
    assert.strictEqual(result.code, 0, '--insecure: succeeds');
    assert.ok(/Warning/.test(result.stderr), '--insecure: warning printed');

    result = await runCli('visense-authentication', [...args, '--insecure', '--ca', certs.caFile]);
    assert.strictEqual(result.code, 1, '--insecure with --ca: rejected');

    result = await runCli('visense-authentication', [...args, '--insecure', '--no-ssl']);
    assert.strictEqual(result.code, 1, '--insecure with --no-ssl: rejected');
  });

  test('visense-systeminfo command-line utility', async (assert) => {
    const server = servers.trusted;
    const args = ['--ip', '127.0.0.1', '--port', String(server.address.port), '--username', CREDENTIALS.username,
                  '--password', CREDENTIALS.password, '--timeout', String(TIMEOUT)];

    server.requests.length = 0;
    let result = await runCli('visense-systeminfo', args);
    assert.strictEqual(result.code, 1, 'Untrusted certificate: fails');
    assert.deepEqual(server.requests, [], 'Untrusted certificate: no request reached the server');

    result = await runCli('visense-systeminfo', [...args, '--ca', certs.caFile]);
    assert.strictEqual(result.code, 0, '--ca: succeeds');
    assert.ok(/Product name\s+: dummy-value/.test(result.stdout), '--ca: system information printed');
  });
});
