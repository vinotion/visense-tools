'use strict';

const net = require('net');


/** Default HTTP request timeout in milliseconds. */
const DEFAULT_TIMEOUT = 1000;


/**
 * Internal parameter validation helpers for visense-tools. Not part of the public API.
 */


function isObject(arg) {
  return (arg !== null) && (typeof arg === 'object');
}


function isPlainObject(arg) {
  if (!isObject(arg)) {
    return false;
  }

  const proto = Object.getPrototypeOf(arg);
  return (proto === Object.prototype) || (proto === null);
}


/**
 * Helper function to validate a socket address object.
 *
 * TODO: Add support for RFC1123 host names.
 *
 * @param {object} socketAddress System socket address (see Authentication).
 *
 * @throws If the supplied socket address object is undefined or invalid.
 */
function checkSocketAddress(socketAddress) {
  if (  !isObject(socketAddress)
     || (typeof socketAddress.ip !== 'string')
     || (typeof socketAddress.port !== 'number')) {
    throw new Error('Parameter \'socketAddress: { ip: "", port: # }\' invalid');
  }

  if (net.isIP(socketAddress.ip) === 0) {
    throw new Error('Parameter \'socketAddress.ip: ' + socketAddress.ip + '\' is an invalid IP-address');
  }

  if (socketAddress.ip.includes('%')) {
    throw new Error('Parameter \'socketAddress.ip: ' + socketAddress.ip + '\' contains an IPv6 zone ID, which is not supported');
  }

  if (  !Number.isInteger(socketAddress.port)
     || (socketAddress.port < 1)
     || (socketAddress.port > 65535)) {
    throw new Error('Parameter \'socketAddress.port: ' + socketAddress.port + '\' is an invalid port number');
  }
}


/**
 * Helper function to validate a session token.
 *
 * @param {string} sessionToken Authentication session token.
 *
 * @throws If the supplied session token is undefined or invalid.
 */
function checkSessionToken(sessionToken) {
  if (  (typeof sessionToken !== 'string')
     || (sessionToken.length === 0)) {
    throw new Error('Parameter \'sessionToken: ""\' invalid or empty');
  }
}


/**
 * Helper function to validate an optional timeout.
 *
 * @param {number} timeout Optional timeout in milliseconds.
 *
 * @throws If the supplied timeout is defined but not a finite, positive number.
 */
function checkTimeout(timeout) {
  if (  (typeof timeout !== 'undefined')
     && (  (typeof timeout !== 'number')
        || !Number.isFinite(timeout)
        || (timeout <= 0))) {
    throw new Error('Parameter \'timeout\' invalid');
  }
}


/**
 * Build the base URL (scheme, host and port) for a validated socket address. IPv6
 * addresses are enclosed in brackets.
 *
 * @param {string} scheme        URL scheme, e.g. 'https' or 'wss'.
 * @param {object} socketAddress Validated system socket address: { ip: "", port: # }.
 *
 * @returns {string} The base URL, without trailing slash.
 */
function buildBaseUrl(scheme, socketAddress) {
  const host = net.isIPv6(socketAddress.ip) ? '[' + socketAddress.ip + ']' : socketAddress.ip;
  return scheme + '://' + host + ':' + socketAddress.port;
}


module.exports.DEFAULT_TIMEOUT    = DEFAULT_TIMEOUT;
module.exports.isObject           = isObject;
module.exports.isPlainObject      = isPlainObject;
module.exports.checkSocketAddress = checkSocketAddress;
module.exports.checkSessionToken  = checkSessionToken;
module.exports.checkTimeout       = checkTimeout;
module.exports.buildBaseUrl       = buildBaseUrl;
