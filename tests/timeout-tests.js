'use strict';

const http                 = require('http'),
      { once }             = require('events'),
      Authentication       = require('../lib/authentication'),
      ConfigurationAdapter = require('../lib/configuration-adapter');
const { test } = QUnit;

const DELAY = 700;


// --------------------------------------------------------------------------------------
QUnit.module('HTTP request timeout', (hooks) => {
  let server, address;

  hooks.before(async () => {
    server = http.createServer((req, res) => {
      req.resume();
      setTimeout(() => {
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ Data: ['Application', { Value: 'dummy-value' }] }));
      }, DELAY);
    });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    address = { ip: '127.0.0.1', port: server.address().port };
  });

  hooks.after(async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  });

  test('Default timeout (1000 ms) allows a response after ' + DELAY + ' ms', async (assert) => {
    await Authentication(address, false).verify();
    assert.true(true, 'Authentication succeeds');
    assert.strictEqual(await ConfigurationAdapter(address, false, 'dummy').getParameter('Dummy'), 'dummy-value', 'ConfigurationAdapter succeeds');
  });

  test('Explicit timeout overrides the default', async (assert) => {
    await assert.rejects(Authentication(address, false, 500).verify(), /Timeout/, 'Authentication times out');
    await assert.rejects(ConfigurationAdapter(address, false, 'dummy', 500).getParameter('Dummy'), /Timeout/, 'ConfigurationAdapter times out');
  });
});
