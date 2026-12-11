'use strict';

const checkUtils = require('../lib/check-utils');
const { test } = QUnit;

// --------------------------------------------------------------------------------------
QUnit.module('CheckUtils unit tests');

test('isObject function', (assert) => {
  for (const value of [{}, [], Object.create(null), new Date()]) {
    assert.true(checkUtils.isObject(value), 'Accepts ' + Object.prototype.toString.call(value));
  }
  for (const value of [undefined, null, 1, 'string', true, () => {}]) {
    assert.false(checkUtils.isObject(value), 'Rejects ' + String(value));
  }
});


test('isPlainObject function', (assert) => {
  assert.true(checkUtils.isPlainObject({}), 'Accepts object literal');
  assert.true(checkUtils.isPlainObject(Object.create(null)), 'Accepts null-prototype object');
  for (const value of [undefined, null, [], new Date(), Object.create({}), 'string', 1]) {
    assert.false(checkUtils.isPlainObject(value), 'Rejects ' + Object.prototype.toString.call(value));
  }
});


test('checkSocketAddress function', (assert) => {
  const invalid = {
    'undefined':            undefined,
    'null':                 null,
    'number':               1,
    'empty object':         {},
    'missing port':         { ip: '127.0.0.1' },
    'missing IP-address':   { port: 80 },
    'empty IP-address':     { ip: '', port: 80 },
    'host name':            { ip: 'localhost', port: 80 },
    'invalid IPv4 octet':   { ip: '256.0.0.1', port: 80 },
    'IPv6 zone ID':         { ip: 'fe80::1%eth0', port: 80 },
    'string port':          { ip: '127.0.0.1', port: '80' },
    'port 0':               { ip: '127.0.0.1', port: 0 },
    'negative port':        { ip: '127.0.0.1', port: -1 },
    'port above 65535':     { ip: '127.0.0.1', port: 65536 },
    'fractional port':      { ip: '127.0.0.1', port: 80.5 },
    'NaN port':             { ip: '127.0.0.1', port: NaN },
    'infinite port':        { ip: '127.0.0.1', port: Infinity }
  };
  const valid = {
    'IPv4, port 1':         { ip: '127.0.0.1', port: 1 },
    'IPv4, port 65535':     { ip: '127.0.0.1', port: 65535 },
    'IPv6 loopback':        { ip: '::1', port: 443 },
    'IPv4-mapped IPv6':     { ip: '::ffff:127.0.0.1', port: 443 }
  };

  for (const [label, value] of Object.entries(invalid)) {
    assert.throws(() => checkUtils.checkSocketAddress(value), /socketAddress/, 'Rejects ' + label);
  }
  for (const [label, value] of Object.entries(valid)) {
    checkUtils.checkSocketAddress(value);
    assert.true(true, 'Accepts ' + label);
  }
});


test('checkSessionToken function', (assert) => {
  for (const value of [undefined, null, 1, '', {}]) {
    assert.throws(() => checkUtils.checkSessionToken(value), /sessionToken/, 'Rejects ' + JSON.stringify(value));
  }
  checkUtils.checkSessionToken('dummy');
  assert.true(true, 'Accepts non-empty string');
});


test('checkTimeout function', (assert) => {
  for (const value of [null, '500', 0, -1, NaN, Infinity]) {
    assert.throws(() => checkUtils.checkTimeout(value), /timeout/, 'Rejects ' + String(value));
  }
  for (const value of [undefined, 1, 0.5, 500]) {
    checkUtils.checkTimeout(value);
    assert.true(true, 'Accepts ' + String(value));
  }
});


test('buildBaseUrl function', (assert) => {
  assert.strictEqual(checkUtils.buildBaseUrl('https', { ip: '192.168.0.100', port: 443 }), 'https://192.168.0.100:443', 'IPv4');
  assert.strictEqual(checkUtils.buildBaseUrl('ws', { ip: '::1', port: 80 }), 'ws://[::1]:80', 'IPv6 is enclosed in brackets');
  assert.strictEqual(checkUtils.buildBaseUrl('wss', { ip: '::ffff:127.0.0.1', port: 443 }), 'wss://[::ffff:127.0.0.1]:443', 'IPv4-mapped IPv6 is enclosed in brackets');
  assert.strictEqual(new URL(checkUtils.buildBaseUrl('https', { ip: '2001:db8::1', port: 8443 })).port, '8443', 'IPv6 URL parses with the correct port');
});
