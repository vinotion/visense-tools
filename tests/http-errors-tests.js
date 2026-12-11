'use strict';

const http                   = require('http'),
      { once }               = require('events'),
      { normalizeHttpError } = require('../lib/http-errors'),
      Authentication         = require('../lib/authentication'),
      ConfigurationAdapter   = require('../lib/configuration-adapter');
const { test } = QUnit;

const TIMEOUT = 2000;
const TOKEN   = 'dummy-token';


// --------------------------------------------------------------------------------------
QUnit.module('HTTP error normalization');

test('normalizeHttpError function', (assert) => {
  const httpError = Object.assign(new Error('Request failed'), { response: { statusCode: 401, body: '' } });
  const normalized = assert.throws(() => normalizeHttpError(httpError), /Request failed/, 'HTTP error is re-thrown');
  assert.strictEqual(normalized.statusCode, 401, 'statusCode is set');
  assert.strictEqual(normalized.error, '', 'error holds the (empty) response body');
  assert.strictEqual(normalized.cause, httpError, 'Original error is kept as cause');

  const networkError = new Error('connect ECONNREFUSED');
  const rethrown = assert.throws(() => normalizeHttpError(networkError), /ECONNREFUSED/, 'Non-HTTP error is re-thrown');
  assert.strictEqual(rethrown, networkError, 'Non-HTTP error is re-thrown as-is');
});


QUnit.module('HTTP error responses', (hooks) => {
  let server, address, response;

  hooks.before(async () => {
    server = http.createServer((req, res) => {
      req.resume();
      req.on('end', () => {
        res.writeHead(response.statusCode, { 'Content-Type': response.contentType });
        res.end(response.body);
      });
    });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    address = { ip: '127.0.0.1', port: server.address().port };
  });

  hooks.after(async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  });

  const operations = () => ({
    signIn:       () => Authentication(address, false, TIMEOUT).signIn({ username: 'dummy', password: 'dummy' }),
    signOut:      () => {
      const x = Authentication(address, false, TIMEOUT);
      x.setSessionToken(TOKEN);
      return x.signOut();
    },
    verify:       () => Authentication(address, false, TIMEOUT).verify(),
    getParameter: () => ConfigurationAdapter(address, false, TOKEN, TIMEOUT).getParameter('Dummy/Parameter'),
    setParameter: () => ConfigurationAdapter(address, false, TOKEN, TIMEOUT).setParameter('Dummy/Parameter', 'dummy'),
    getSignal:    () => ConfigurationAdapter(address, false, TOKEN, TIMEOUT).getSignal('Dummy/Signal'),
    setSlot:      () => ConfigurationAdapter(address, false, TOKEN, TIMEOUT).setSlot('Dummy/Slot', 'dummy')
  });

  const cases = {
    'JSON body':  { statusCode: 403, contentType: 'application/json', body: '{"Message":{"Error":"Forbidden"}}', expected: { Message: { Error: 'Forbidden' } } },
    'HTML body':  { statusCode: 400, contentType: 'text/html',        body: '<h1>Bad request</h1>',              expected: '<h1>Bad request</h1>' },
    'empty body': { statusCode: 401, contentType: 'application/json', body: '',                                  expected: '' }
  };

  for (const [label, { expected, ...serverResponse }] of Object.entries(cases)) {
    test('Non-2xx response with ' + label + ' is normalized', async (assert) => {
      response = serverResponse;
      for (const [name, operation] of Object.entries(operations())) {
        const error = await operation().then(() => null, (e) => e);
        assert.true(error instanceof Error, name + ': rejected with an Error');
        assert.strictEqual(error && error.statusCode, serverResponse.statusCode, name + ': statusCode is set');
        assert.deepEqual(error && error.error, expected, name + ': error holds the response body');
      }
    });
  }

  test('Failed requests are not retried', async (assert) => {
    let requests = 0;
    const counting = http.createServer((req, res) => {
      requests++;
      res.writeHead(503);
      res.end();
    });
    counting.listen(0, '127.0.0.1');
    await once(counting, 'listening');
    const countingAddress = { ip: '127.0.0.1', port: counting.address().port };

    try {
      for (const [name, operation] of Object.entries({
        verify:       () => Authentication(countingAddress, false, TIMEOUT).verify(),
        getParameter: () => ConfigurationAdapter(countingAddress, false, TOKEN, TIMEOUT).getParameter('Dummy/Parameter'),
        setSlot:      () => ConfigurationAdapter(countingAddress, false, TOKEN, TIMEOUT).setSlot('Dummy/Slot', 'dummy')
      })) {
        requests = 0;
        const error = await operation().then(() => null, (e) => e);
        assert.strictEqual(error && error.statusCode, 503, name + ': rejected with the 503 response');
        assert.strictEqual(requests, 1, name + ': exactly one request sent');
      }
    } finally {
      counting.closeAllConnections();
      await new Promise((resolve) => counting.close(resolve));
    }
  });

  test('Network errors are passed through unchanged', async (assert) => {
    const closed = http.createServer();
    closed.listen(0, '127.0.0.1');
    await once(closed, 'listening');
    const port = closed.address().port;
    await new Promise((resolve) => closed.close(resolve));

    const error = await Authentication({ ip: '127.0.0.1', port }, false, TIMEOUT).verify().then(() => null, (e) => e);
    assert.strictEqual(error && error.code, 'ECONNREFUSED', 'Connection error is not wrapped');
    assert.strictEqual(error && error.statusCode, undefined, 'No statusCode for network errors');
  });
});
