'use strict';

const ViSenseSystem = require('../lib/visense-system');
const { test } = QUnit;

// --------------------------------------------------------------------------------------
QUnit.module('ViSenseSystem static tests');

test('Factory function', (assert) => {

  // Tell QUnit to expect a fixed number of assertions (to prevent missing silent fails).
  assert.expect(18);

  assert.throws(() => {
    ViSenseSystem();
  }, /socketAddress/, 'No parameters');

  assert.throws(() => {
    ViSenseSystem(1, true, 'dummy');
  }, 'Invalid parameters (1; invalid socketAddress object (1))');

  assert.throws(() => {
    ViSenseSystem({}, true, 'dummy');
  }, 'Invalid parameters (2; invalid socketAddress object (2))');

  assert.throws(() => {
    ViSenseSystem({ ip: '127.0.0.1' }, true, 'dummy');
  }, 'Invalid parameters (3; missing port number in socketAddress)');

  assert.throws(() => {
    ViSenseSystem({ port: 80 }, true, 'dummy');
  }, 'Invalid parameters (4; missing IP-address in socketAddress)');

  assert.throws(() => {
    ViSenseSystem({ ip: '', port: 80 }, true, 'dummy');
  }, 'Invalid parameters (5; invalid IP-address in socketAddress)');

  assert.throws(() => {
    ViSenseSystem({ ip: '127.0.0.1', port: '' }, true, 'dummy');
  }, 'Invalid parameters (6; invalid port number type in socketAddress)');

  assert.throws(() => {
    ViSenseSystem({ ip: '127.0.0.1', port: 3141565 }, true, 'dummy');
  }, 'Invalid parameters (7; invalid port number in socketAddress)');

  assert.throws(() => {
    ViSenseSystem({ ip: '127.0.0.1', port: 80 }, 'nonsense', 'dummy');
  }, 'Invalid parameters (8; invalid useSsl parameter)');

  assert.throws(() => {
    ViSenseSystem({ ip: '127.0.0.1', port: 80 }, true);
  }, 'Invalid parameters (9; missing session token parameter)');

  assert.throws(() => {
    ViSenseSystem({ ip: '127.0.0.1', port: 80 }, true, 1);
  }, 'Invalid parameters (10; invalid session token parameter type)');

  assert.throws(() => {
    ViSenseSystem({ ip: '127.0.0.1', port: 80 }, true, '');
  }, 'Invalid parameters (11; empty session token parameter type)');

  assert.ok((() => {
    let x = ViSenseSystem({ ip: '127.0.0.1', port: 80 }, true, 'dummy');
    return (typeof x === 'object');
  })(), 'Valid function call (1; SSL enabled, missing ID)');

  assert.ok((() => {
    let x = ViSenseSystem({ ip: '127.0.0.1', port: 80 }, false, 'dummy');
    return (typeof x === 'object');
  })(), 'Valid function call (2; SSL disabled, missing ID)');

  assert.ok((() => {
    let x = ViSenseSystem({ ip: '127.0.0.1', port: 80 }, true, 'dummy', '');
    return (typeof x === 'object');
  })(), 'Valid function call (3; SSL enabled, empty ID)');

  assert.ok((() => {
    let x = ViSenseSystem({ ip: '127.0.0.1', port: 80 }, true, 'dummy', 'dummy');
    return (typeof x === 'object');
  })(), 'Valid function call (4; SSL enabled, non-empty ID)');

  assert.throws(() => {
    ViSenseSystem({ ip: '127.0.0.1', port: 80 }, true, 'dummy', undefined, 'nonsense');
  }, 'Invalid parameters (12; invalid timeout parameter type)');

  assert.ok((() => {
    const x = ViSenseSystem({ ip: '127.0.0.1', port: 80 }, true, 'dummy', undefined, 500);
    return (typeof x === 'object');
  })(), 'Valid function call (5; with explicit timeout)');
});


test('getId function', (assert) => {

  // Tell QUnit to expect a fixed number of assertions (to prevent missing silent fails).
  assert.expect(2);

  assert.ok((() => {
    const ip = '127.0.0.1';
    const x = ViSenseSystem({ ip: ip, port: 80 }, true, 'dummy');

    return (x.getId() === ip);
  })(), 'ID is set to IP-address when left out during construction');

  assert.ok((() => {
    const id = 'blah';
    const x = ViSenseSystem({ ip: '127.0.0.1', port: 80 }, true, 'dummy', id);

    return (x.getId() === id);
  })(), 'ID is set to custom ID during construction');
});


test('getProductName function', (assert) => {

  // Tell QUnit to expect a fixed number of assertions (to prevent missing silent fails).
  assert.expect(1);

  assert.ok((() => {
    const x = ViSenseSystem({ ip: '127.0.0.1', port: 80 }, true, 'dummy');

    // Check if the returned value is a Promise (the query will fail)
    return (typeof x.getProductName().catch(() => {}) === 'object');
  })(), 'Valid function call');
});


test('getServiceTag function', (assert) => {

  // Tell QUnit to expect a fixed number of assertions (to prevent missing silent fails).
  assert.expect(1);

  assert.ok((() => {
    const x = ViSenseSystem({ ip: '127.0.0.1', port: 80 }, true, 'dummy');

    // Check if the returned value is a Promise (the query will fail)
    return (typeof x.getServiceTag().catch(() => {}) === 'object');
  })(), 'Valid function call');
});


test('getConnectionStatus function', (assert) => {

  // Tell QUnit to expect a fixed number of assertions (to prevent missing silent fails).
  assert.expect(1);

  assert.ok((() => {
    const x = ViSenseSystem({ ip: '127.0.0.1', port: 80 }, true, 'dummy');

    // Check if the returned value is a Promise (the query will fail)
    return (typeof x.getConnectionStatus().catch(() => {}) === 'object');
  })(), 'Valid function call');
});


// --------------------------------------------------------------------------------------
QUnit.module('ViSenseSystem queries', (hooks) => {
  const http     = require('http'),
        { once } = require('events');

  // Json-Value-v1 responses as returned by a ViSense system; unknown entities yield an
  //  empty data array.
  const RESPONSES = {
    'Application/Services/Device/ProductName':
      { Data: ['Application', { Services: { Device: { ProductName: 'ViSense' } } }] },
    'Application/Services/Device/ServiceTag':
      { Data: ['Application', { Services: { Device: { ServiceTag: 'D34DB33F' } } }] },
    'Application/Channel/0/Video/Capture/Reader/ConnectionStatus':
      { Data: ['Application', { Channel: { 0: { Video: { Capture: { Reader: { ConnectionStatus: {
        State: 'VIDEO_CONNECTED;Video connection established.', Time: '2026-11-27T16:28:40.709Z' } } } } } } }] }
  };

  let server, address, selects;

  hooks.before(async () => {
    server = http.createServer((req, res) => {
      const select = new URL(req.url, 'http://localhost').searchParams.get('Select');
      selects.push(select);
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify(RESPONSES[select] || { Data: [] }));
    });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    address = { ip: '127.0.0.1', port: server.address().port };
  });

  hooks.beforeEach(() => {
    selects = [];
  });

  hooks.after(async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  });

  test('System information is extracted from the responses', async (assert) => {
    const x = ViSenseSystem(address, false, 'dummy');
    assert.strictEqual(await x.getProductName(), 'ViSense', 'Product name');
    assert.strictEqual(await x.getServiceTag(), 'D34DB33F', 'Service tag');
    assert.strictEqual(await x.getConnectionStatus(), 'VIDEO_CONNECTED;Video connection established.', 'Connection status (unmodified)');
    assert.strictEqual(selects[2], 'Application/Channel/0/Video/Capture/Reader/ConnectionStatus', 'Connection status of channel 0 is queried');
  });

  test('An empty data response rejects with a descriptive error', async (assert) => {
    const ConfigurationAdapter = require('../lib/configuration-adapter');
    const x = ConfigurationAdapter(address, false, 'dummy');
    await assert.rejects(x.getParameter('Unknown/Parameter'), /No entity found matching 'Unknown\/Parameter'/, 'Parameter');
    await assert.rejects(x.getSignal('Unknown/Signal'), /No entity found matching 'Unknown\/Signal'/, 'Signal');
  });
});
