'use strict';

const visenseTools = require('../index');
const { test } = QUnit;

// --------------------------------------------------------------------------------------
QUnit.module('Public API');

test('Exports', (assert) => {
  assert.deepEqual(Object.keys(visenseTools).sort(),
                   ['Authentication', 'ConfigurationAdapter', 'ViSenseSystem', 'WebSocketConnection'],
                   'Only the public classes are exported (internal helpers are not)');
});
