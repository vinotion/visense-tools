'use strict';

const WebSocketConnection = require('../lib/websocket-connection');
const { test } = QUnit;

// --------------------------------------------------------------------------------------
QUnit.module('WebSocketConnection static tests');

test('Factory function', (assert) => {

  // Tell QUnit to expect a fixed number of assertions (to prevent missing silent fails).
  assert.expect(16);

  assert.throws(() => {
    WebSocketConnection();
  }, 'No parameters');

  assert.throws(() => {
    WebSocketConnection(1, true, '/dummy', 'dummy');
  }, 'Invalid parameters (1; invalid socketAddress object (1))');

  assert.throws(() => {
    WebSocketConnection({}, true, '/dummy', 'dummy');
  }, 'Invalid parameters (2; invalid socketAddress object (2))');

  assert.throws(() => {
    WebSocketConnection({ ip: '127.0.0.1' }, true, '/dummy', 'dummy');
  }, 'Invalid parameters (3; missing port number in socketAddress)');

  assert.throws(() => {
    WebSocketConnection({ port: 80 }, true, '/dummy', 'dummy');
  }, 'Invalid parameters (4; missing IP-address in socketAddress)');

  assert.throws(() => {
    WebSocketConnection({ ip: '', port: 80 }, true, '/dummy', 'dummy');
  }, 'Invalid parameters (5; invalid IP-address in socketAddress)');

  assert.throws(() => {
    WebSocketConnection({ ip: '127.0.0.1', port: '' }, true, '/dummy', 'dummy');
  }, 'Invalid parameters (6; invalid port number type in socketAddress)');

  assert.throws(() => {
    WebSocketConnection({ ip: '127.0.0.1', port: 3141565 }, true, '/dummy', 'dummy');
  }, 'Invalid parameters (7; invalid port number in socketAddress)');

  assert.throws(() => {
    WebSocketConnection({ ip: '127.0.0.1', port: 80 }, 'nonsense', '/dummy', 'dummy');
  }, 'Invalid parameters (8; invalid useSsl parameter)');

  assert.throws(() => {
    WebSocketConnection({ ip: '127.0.0.1', port: 80 }, true, '', 'dummy');
  }, 'Invalid parameters (9; empty URL parameter)');

  assert.throws(() => {
    WebSocketConnection({ ip: '127.0.0.1', port: 80 }, true, 'dummy', 'dummy');
  }, /apiPath/, 'Invalid parameters (9b; URL parameter without leading \'/\')');

  assert.throws(() => {
    WebSocketConnection({ ip: '127.0.0.1', port: 80 }, true, '/dummy');
  }, 'Invalid parameters (10; missing session token parameter)');

  assert.throws(() => {
    WebSocketConnection({ ip: '127.0.0.1', port: 80 }, true, '/dummy', 1);
  }, 'Invalid parameters (11; invalid session token parameter type)');

  assert.throws(() => {
    WebSocketConnection({ ip: '127.0.0.1', port: 80 }, true, '/dummy', '');
  }, 'Invalid parameters (12; empty session token parameter type)');

  assert.ok((() => {
    let x = WebSocketConnection({ ip: '127.0.0.1', port: 80 }, true, '/dummy', 'dummy');
    return (typeof x === 'object');
  })(), 'Valid function call (SSL enabled)');

  assert.ok((() => {
    let x = WebSocketConnection({ ip: '127.0.0.1', port: 80 }, false, '/dummy', 'dummy');
    return (typeof x === 'object');
  })(), 'Valid function call (SSL disabled)');
});


test('open function', (assert) => {

  // Tell QUnit to expect a fixed number of assertions (to prevent missing silent fails).
  assert.expect(1);

  assert.ok((() => {
    const x = WebSocketConnection({ ip: '127.0.0.1', port: 80 }, true, '/dummy', 'dummy');

    // Check if the returned value is a Promise (the call will fail).
    return (typeof x.open().catch(() => {}) === 'object');
  })(), 'Valid function call');
});


test('send function', (assert) => {

  // Tell QUnit to expect a fixed number of assertions (to prevent missing silent fails).
  assert.expect(1);

  assert.throws(() => {
    const x = WebSocketConnection({ ip: '127.0.0.1', port: 80 }, true, '/dummy', 'dummy');

    // Websocket is not open, method will throw.
    x.send('', null);
  }, /not opened/, 'Send query when the WebSocketConnection is not opened yet');
});


test('close function', (assert) => {

  // Tell QUnit to expect a fixed number of assertions (to prevent missing silent fails).
  assert.expect(1);

  assert.throws(() => {
    const x = WebSocketConnection({ ip: '127.0.0.1', port: 80 }, true, '/dummy', 'dummy');

    // Websocket is not open, method will throw.
    x.close();
  }, /not opened/, 'Close when the WebSocket connection is not opened yet');
});


// --------------------------------------------------------------------------------------
QUnit.module('WebSocketConnection behaviour', (hooks) => {
  const { once } = require('events');
  const { WebSocketServer } = require('ws');

  let server, address, clients;

  // Server commands: 'echo:<text>' replies <text>, 'stream:<n>' replies n messages,
  //  'silent' does not reply, 'close' closes the connection. '/reject' is refused.
  hooks.before(async () => {
    clients = [];
    server = new WebSocketServer({ host: '127.0.0.1', port: 0, verifyClient: (info) => info.req.url !== '/reject' });
    server.on('connection', (socket) => {
      clients.push(socket);
      socket.on('message', (data) => {
        const [command, argument] = data.toString().split(':');
        if (command === 'echo') {
          socket.send(argument);
        } else if (command === 'stream') {
          for (let i = 0; i < Number(argument); i++) {
            socket.send('item' + i);
          }
        } else if (command === 'close') {
          socket.close();
        }
      });
    });
    await once(server, 'listening');
    address = { ip: '127.0.0.1', port: server.address().port };
  });

  hooks.after(async () => {
    server.clients.forEach((client) => client.terminate());
    await new Promise((resolve) => server.close(resolve));
  });

  const connect = async () => {
    const x = WebSocketConnection(address, false, '/api/v2/data/dummy', 'dummy');
    await x.open();
    return x;
  };

  const lastClient = () => clients[clients.length - 1];


  test('Data is passed to the callback until it returns true', async (assert) => {
    const x = await connect();
    const received = [];
    await x.send('stream:3', (data) => {
      received.push(data.toString());
      return received.length === 3;
    }, 1000);
    assert.deepEqual(received, ['item0', 'item1', 'item2'], 'All stream items received');
    await x.close();
  });


  test('Send without callback resolves at first data (undefined and null)', async (assert) => {
    const x = await connect();
    await x.send('echo:hello');
    assert.true(true, 'undefined callback resolves');
    await x.send('echo:hello', null);
    assert.true(true, 'null callback resolves');
    await x.send('silent', null);
    assert.true(true, 'null callback resolves after the default timeout without data');
    await x.close();
  });


  test('Callback with timeout resolves when the timeout is reached', async (assert) => {
    const x = await connect();
    let calls = 0;
    await x.send('stream:2', () => {
      calls++;
      return false;
    }, 100);
    assert.strictEqual(calls, 2, 'Callback received data until the timeout');
    await x.close();
  });


  test('A completed send does not receive data of later sends', async (assert) => {
    const x = await connect();
    let firstCalls = 0;
    await x.send('echo:first', () => {
      firstCalls++;
      return true;
    }, 1000);
    await x.send('stream:3', () => true, 1000);
    lastClient().send('unsolicited');
    await x.send('echo:last', () => true, 1000);
    assert.strictEqual(firstCalls, 1, 'Callback of the first send was called exactly once');
    await x.close();
  });


  test('Repeated sends do not leak event listeners', async (assert) => {
    const warnings = [];
    const onWarning = (warning) => warnings.push(warning.name);
    process.on('warning', onWarning);
    try {
      const x = await connect();
      for (let i = 0; i < 25; i++) {
        await x.send('echo:' + i, () => true, 1000);
      }
      await x.close();
      await new Promise((resolve) => setImmediate(resolve));
      assert.deepEqual(warnings.filter((name) => name === 'MaxListenersExceededWarning'), [], 'No MaxListenersExceededWarning emitted');
    } finally {
      process.off('warning', onWarning);
    }
  });


  test('Invalid send parameters', async (assert) => {
    const x = await connect();
    assert.throws(() => x.send('echo:x', 'nonsense'), /onDataCallback/, 'Non-function callback is rejected');
    assert.throws(() => x.send('echo:x', () => true, 'nonsense'), /timeout/, 'Non-number timeout is rejected');
    await x.close();
  });


  test('A throwing callback rejects the send', async (assert) => {
    const x = await connect();
    await assert.rejects(x.send('echo:x', () => {
      throw new Error('callback failure');
    }, 1000), /callback failure/, 'Send is rejected with the callback error');
    await x.close();
  });


  test('Server closing the connection during a send rejects with an Error', async (assert) => {
    const x = await connect();
    await assert.rejects(x.send('close', () => false, 1000), (error) => (error instanceof Error) && /closed/.test(error.message),
                         'Send is rejected with an Error');
    assert.throws(() => x.send('echo:x'), /not opened/, 'Send after server close throws');
    await x.close();
    assert.true(true, 'Close after server close resolves');
    await x.open();
    await x.send('echo:again', () => true, 1000);
    assert.true(true, 'Connection can be re-opened after a server close');
    await x.close();
  });


  test('A failed open rejects with an Error and the instance remains usable', async (assert) => {
    const rejected = WebSocketConnection(address, false, '/reject', 'dummy');
    await assert.rejects(rejected.open(), (error) => (error instanceof Error) && /401/.test(error.message), 'Open is rejected with an Error');
    assert.throws(() => rejected.close(), /not opened/, 'Close after failed open throws');
    await assert.rejects(rejected.open(), /401/, 'Open can be retried after a failed open');

    const x = await connect();
    assert.throws(() => x.open(), /still in use/, 'Open while open throws');
    await x.close();
    assert.throws(() => x.close(), /not opened/, 'Close after close throws');
    assert.throws(() => x.send('echo:x'), /not opened/, 'Send after close throws');
    await x.open();
    await x.close();
    assert.true(true, 'Connection can be re-opened after close');
  });
});
