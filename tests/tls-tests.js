'use strict';

const fs                   = require('fs'),
      os                   = require('os'),
      path                 = require('path'),
      http                 = require('http'),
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
const HAS_IPV6    = Object.values(os.networkInterfaces()).flat().some((iface) => iface.address === '::1');


/**
 * Generate throwaway certificates in a temporary directory:
 *  - ca:         test CA (not in the system trust store),
 *  - trusted:    signed by the test CA, SAN IP:127.0.0.1,
 *  - wrongIp:    signed by the test CA, SAN IP:127.0.0.2,
 *  - ipv6:       signed by the test CA, SAN IP:::1,
 *  - selfSigned: self-signed leaf (CA:FALSE), SAN IP:127.0.0.1.
 */
function generateCertificates(dir) {
  const file = (name) => path.join(dir, name);
  const openssl = (...args) => execFileSync('openssl', args, { cwd: dir, stdio: 'pipe' });
  const keyArgs = ['-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1', '-nodes'];
  const csr = (name, cn) => openssl('req', '-new', ...keyArgs, '-subj', '/CN=' + (cn || name),
                                    '-keyout', file(name + '.key'), '-out', file(name + '.csr'));
  const leafExt = (name, ip) => fs.writeFileSync(file(name + '.ext'), 'subjectAltName=IP:' + ip + '\nbasicConstraints=CA:FALSE\n');

  fs.writeFileSync(file('ca.ext'), 'basicConstraints=critical,CA:TRUE\nkeyUsage=critical,keyCertSign\n');
  csr('ca', 'visense-tools test CA');
  openssl('x509', '-req', '-in', file('ca.csr'), '-signkey', file('ca.key'),
          '-set_serial', '1', '-days', '1', '-extfile', file('ca.ext'), '-out', file('ca.pem'));

  for (const [name, ip, serial] of [['trusted', '127.0.0.1', '1'], ['wrongIp', '127.0.0.2', '2'], ['ipv6', '::1', '3']]) {
    csr(name);
    leafExt(name, ip);
    openssl('x509', '-req', '-in', file(name + '.csr'), '-CA', file('ca.pem'), '-CAkey', file('ca.key'),
            '-set_serial', serial, '-days', '1', '-extfile', file(name + '.ext'), '-out', file(name + '.pem'));
  }

  csr('selfSigned');
  leafExt('selfSigned', '127.0.0.1');
  openssl('x509', '-req', '-in', file('selfSigned.csr'), '-signkey', file('selfSigned.key'),
          '-set_serial', '1', '-days', '1', '-extfile', file('selfSigned.ext'), '-out', file('selfSigned.pem'));

  fs.writeFileSync(file('empty.pem'), '');

  const read = (name) => fs.readFileSync(file(name));
  return {
    caFile:      file('ca.pem'),
    emptyFile:   file('empty.pem'),
    missingFile: file('missing.pem'),
    ca:          read('ca.pem'),
    trusted:     { key: read('trusted.key'),    cert: read('trusted.pem') },
    wrongIp:     { key: read('wrongIp.key'),    cert: read('wrongIp.pem') },
    ipv6:        { key: read('ipv6.key'),       cert: read('ipv6.pem') },
    selfSigned:  { key: read('selfSigned.key'), cert: read('selfSigned.pem') }
  };
}


/**
 * Start a fake ViSense system (HTTP(S) + WebSocket) recording every request it receives.
 */
async function startServer(credentials, host = '127.0.0.1') {
  const requests = [];
  let redirectTarget = null;

  const handler = (req, res) => {
    let body = '';
    req.on('data', (chunk) => body += chunk);
    req.on('end', () => {
      requests.push({ url: req.url, token: req.headers['x-authentication-token'], body });
      if (redirectTarget !== null) {
        res.writeHead(307, { Location: redirectTarget + req.url });
        res.end();
        return;
      }

      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({
        Message: { Success: true },
        Data: req.url.startsWith('/api/v2/authenticate') ? { SessionToken: TOKEN } : { Value: 'dummy-value', State: 'dummy-state' }
      }));
    });
  };

  const server = credentials ? https.createServer(credentials, handler) : http.createServer(handler);

  const wss = new WebSocketServer({ server });
  wss.on('connection', (socket, req) => requests.push({ url: req.url, token: req.headers['x-authentication-token'] }));

  server.listen(0, host);
  await once(server, 'listening');

  return {
    requests,
    address: { ip: host, port: server.address().port },
    setRedirect(target) {
      redirectTarget = target;
    },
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
function operations(address, tlsOptions, useSsl = true) {
  return {
    signIn:         () => Authentication(address, useSsl, TIMEOUT, tlsOptions).signIn(CREDENTIALS),
    verify:         () => Authentication(address, useSsl, TIMEOUT, tlsOptions).verify(),
    signOut:        () => {
      const x = Authentication(address, useSsl, TIMEOUT, tlsOptions);
      x.setSessionToken(TOKEN);
      return x.signOut();
    },
    getParameter:   () => ConfigurationAdapter(address, useSsl, TOKEN, TIMEOUT, tlsOptions).getParameter('Dummy/Parameter'),
    setParameter:   () => ConfigurationAdapter(address, useSsl, TOKEN, TIMEOUT, tlsOptions).setParameter('Dummy/Parameter', 'dummy'),
    getSignal:      () => ConfigurationAdapter(address, useSsl, TOKEN, TIMEOUT, tlsOptions).getSignal('Dummy/Signal'),
    setSlot:        () => ConfigurationAdapter(address, useSsl, TOKEN, TIMEOUT, tlsOptions).setSlot('Dummy/Slot', 'dummy'),
    getProductName: () => ViSenseSystem(address, useSsl, TOKEN, undefined, TIMEOUT, tlsOptions).getProductName(),
    webSocket:      () => {
      const x = WebSocketConnection(address, useSsl, '/api/v2/data/dummy', TOKEN, tlsOptions);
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


async function assertAllAccepted(assert, server, tlsOptions, useSsl = true) {
  server.requests.length = 0;
  const ops = operations(server.address, tlsOptions, useSsl);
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
  assert.deepEqual(tlsUtils.toNodeTlsOptions({ ca: 'PEM' }), { rejectUnauthorized: true, ca: 'PEM' }, 'Node options: custom CA');
  assert.deepEqual(tlsUtils.toNodeTlsOptions({ insecure: true }), { rejectUnauthorized: false }, 'Node options: explicit insecure');
  assert.deepEqual(tlsUtils.toGotHttpsOptions(undefined), { rejectUnauthorized: true }, 'got options: no TLS options');
  assert.deepEqual(tlsUtils.toGotHttpsOptions({}), { rejectUnauthorized: true }, 'got options: empty TLS options');
  assert.deepEqual(tlsUtils.toGotHttpsOptions({ ca: 'PEM' }), { rejectUnauthorized: true, certificateAuthority: 'PEM' }, 'got options: custom CA');
  assert.deepEqual(tlsUtils.toGotHttpsOptions({ insecure: true }), { rejectUnauthorized: false }, 'got options: explicit insecure');

  const caList = ['PEM-1'];
  const nodeOpts = tlsUtils.toNodeTlsOptions({ ca: caList });
  const gotOpts = tlsUtils.toGotHttpsOptions({ ca: caList });
  caList.push('PEM-2');
  assert.deepEqual(nodeOpts.ca, ['PEM-1'], 'Node options: CA array is defensively copied');
  assert.deepEqual(gotOpts.certificateAuthority, ['PEM-1'], 'got options: CA array is defensively copied');
});


test('Factory functions validate TLS options', (assert) => {
  const address = { ip: '127.0.0.1', port: 443 };
  const factories = {
    Authentication:       (o) => Authentication(address, true, undefined, o),
    ConfigurationAdapter: (o) => ConfigurationAdapter(address, true, TOKEN, undefined, o),
    ViSenseSystem:        (o) => ViSenseSystem(address, true, TOKEN, undefined, undefined, o),
    WebSocketConnection:  (o) => WebSocketConnection(address, true, '/dummy', TOKEN, o)
  };
  const invalid = [
    null, [], 'nonsense', Buffer.from('PEM'), Buffer.alloc(0), new Date(), /regex/,
    Object.create({ insecure: true }), { rejectUnauthorized: false }, { insecure: 'yes' },
    { ca: 1 }, { ca: '' }, { ca: Buffer.alloc(0) }, { ca: [] }, { ca: ['PEM', 1] },
    { ca: ['PEM', Buffer.alloc(0)] }, { insecure: true, ca: 'PEM' }
  ];
  const valid = [
    undefined, {}, Object.assign(Object.create(null), { ca: 'PEM' }),
    { insecure: true }, { insecure: false }, { insecure: false, ca: 'PEM' },
    { ca: 'PEM' }, { ca: Buffer.from('PEM') }, { ca: ['PEM', Buffer.from('PEM')] }
  ];

  const describe = (o) => {
    if (Buffer.isBuffer(o)) {
      return 'Buffer(' + o.length + ')';
    }
    if (o instanceof Date || o instanceof RegExp) {
      return o.constructor.name;
    }
    return JSON.stringify(o);
  };

  for (const [name, factory] of Object.entries(factories)) {
    invalid.forEach((o) => assert.throws(() => factory(o), name + ' rejects ' + describe(o)));
    valid.forEach((o) => assert.strictEqual(typeof factory(o), 'object', name + ' accepts ' + describe(o)));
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
      selfSigned: await startServer(certs.selfSigned),
      plain:      await startServer(null)
    };
    if (HAS_IPV6) {
      servers.ipv6      = await startServer(certs.ipv6, '::1');
      servers.plainIpv6 = await startServer(null, '::1');
    }
  });

  hooks.after(async () => {
    if (servers) {
      await Promise.all(Object.values(servers).map((server) => server.close()));
    }
    if (dir) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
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

  test('Array of CA certificates is accepted', async (assert) => {
    await assertAllAccepted(assert, servers.trusted, { ca: [certs.selfSigned.cert, certs.ca] });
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

  test('Plain HTTP and WebSocket connections ignore tlsOptions when SSL is disabled', async (assert) => {
    await assertAllAccepted(assert, servers.plain, { ca: certs.ca }, false);
  });

  QUnit.test.if('IPv6 address: certificate issued by a custom CA is accepted', HAS_IPV6, async (assert) => {
    await assertAllAccepted(assert, servers.ipv6, { ca: certs.ca });
  });

  QUnit.test.if('IPv6 address: untrusted certificate is refused by default', HAS_IPV6, async (assert) => {
    await assertAllRejected(assert, servers.ipv6, undefined, UNTRUSTED);
  });

  QUnit.test.if('IPv6 address: plain HTTP and WebSocket connections', HAS_IPV6, async (assert) => {
    await assertAllAccepted(assert, servers.plainIpv6, undefined, false);
  });

  test('HTTP redirects are not followed', async (assert) => {
    servers.plain.requests.length = 0;
    servers.trusted.setRedirect('http://127.0.0.1:' + servers.plain.address.port);
    try {
      const auth = Authentication(servers.trusted.address, true, TIMEOUT, { ca: certs.ca });
      await auth.signIn(CREDENTIALS);
      assert.strictEqual(auth.getSessionToken(), '', 'Redirected signIn does not acquire a token');

      await assert.rejects(
        ConfigurationAdapter(servers.trusted.address, true, TOKEN, TIMEOUT, { ca: certs.ca }).getParameter('Dummy/Parameter'),
        /Not a data response/,
        'Redirected config query does not follow redirect'
      );
      assert.deepEqual(servers.plain.requests, [], 'No credentials or tokens forwarded to redirect target');
    } finally {
      servers.trusted.setRedirect(null);
    }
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

    const ws = WebSocketConnection(server.address, true, '/api/v2/data/dummy', auth.getSessionToken(), { ca: certs.ca });
    await ws.open();
    await ws.close();
    assert.deepEqual(server.requests[2], { url: '/api/v2/data/dummy', token: TOKEN }, 'WebSocket token sent in handshake header, not in URL');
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

    for (const [label, extra] of [
      ['--ca empty path',             ['--ca', '']],
      ['--ca empty path + --insecure',['--ca', '', '--insecure']],
      ['--ca empty file',             ['--ca', certs.emptyFile]],
      ['--ca missing file',           ['--ca', certs.missingFile]],
      ['--insecure with --ca',        ['--insecure', '--ca', certs.caFile]],
      ['--insecure with --no-ssl',    ['--insecure', '--no-ssl']],
      ['--ca with --no-ssl',          ['--ca', certs.caFile, '--no-ssl']]
    ]) {
      result = await runCli('visense-authentication', [...args, ...extra]);
      assert.strictEqual(result.code, 1, label + ': rejected');
    }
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

    result = await runCli('visense-systeminfo', [...args, '--insecure']);
    assert.strictEqual(result.code, 0, '--insecure: succeeds');
    assert.ok(/Warning/.test(result.stderr), '--insecure: warning printed');

    for (const [label, extra] of [
      ['--ca empty path',             ['--ca', '']],
      ['--ca empty path + --insecure',['--ca', '', '--insecure']],
      ['--ca empty file',             ['--ca', certs.emptyFile]],
      ['--ca missing file',           ['--ca', certs.missingFile]],
      ['--insecure with --ca',        ['--insecure', '--ca', certs.caFile]],
      ['--insecure with --no-ssl',    ['--insecure', '--no-ssl']],
      ['--ca with --no-ssl',          ['--ca', certs.caFile, '--no-ssl']]
    ]) {
      result = await runCli('visense-systeminfo', [...args, ...extra]);
      assert.strictEqual(result.code, 1, label + ': rejected');
    }
  });
});
