'use strict';

const fs         = require('fs'),
      checkUtils = require('./check-utils');


function isCertificate(arg) {
  return (checkUtils.isDefinedString(arg) || Buffer.isBuffer(arg)) && (arg.length > 0);
}


function isPlainObject(arg) {
  if ((arg === null) || (typeof arg !== 'object')) {
    return false;
  }

  const proto = Object.getPrototypeOf(arg);
  return (proto === Object.prototype) || (proto === null);
}


/**
 * Helper function to validate a TLS options object.
 *
 * Certificates are verified against the system trust store by default. Supply 'ca' to
 *  trust a private CA or a device's self-signed certificate instead. The certificate must
 *  match the IP-address used to connect (subject alternative name).
 *
 * @param {object} tlsOptions Optional TLS options: { ca: string|Buffer|Array, insecure: bool }.
 *                             - ca:       Trusted CA certificate(s) in PEM format; replaces
 *                                          the system trust store.
 *                             - insecure: Disable certificate verification (NOT recommended;
 *                                          exposes credentials and session tokens to any
 *                                          party able to impersonate the system).
 *
 * @throws If the supplied TLS options object is invalid.
 */
function checkTlsOptions(tlsOptions) {
  if (typeof tlsOptions === 'undefined') {
    return;
  }

  if (!isPlainObject(tlsOptions)) {
    throw new Error('Parameter \'tlsOptions: { ca, insecure }\' invalid');
  }

  for (const key of Object.keys(tlsOptions)) {
    if (!['ca', 'insecure'].includes(key)) {
      throw new Error('Parameter \'tlsOptions.' + key + '\' is not supported');
    }
  }

  if (checkUtils.isDefinedNonBoolean(tlsOptions.insecure)) {
    throw new Error('Parameter \'tlsOptions.insecure\' must be a boolean');
  }

  const ca = tlsOptions.ca;
  if (  (typeof ca !== 'undefined')
     && !isCertificate(ca)
     && !(Array.isArray(ca) && (ca.length > 0) && ca.every(isCertificate))) {
    throw new Error('Parameter \'tlsOptions.ca\' must be a non-empty PEM string, Buffer or array thereof');
  }

  if ((tlsOptions.insecure === true) && (typeof ca !== 'undefined')) {
    throw new Error('Parameters \'tlsOptions.insecure\' and \'tlsOptions.ca\' are mutually exclusive');
  }
}


/**
 * Convert (validated) TLS options to Node.js TLS socket options, as accepted by ws.
 *
 * @param {object} tlsOptions Optional TLS options (see checkTlsOptions).
 *
 * @returns {object} Node.js TLS options: { rejectUnauthorized, [ca] }.
 */
function toNodeTlsOptions(tlsOptions) {
  const hasInsecure = Boolean(tlsOptions) && Object.hasOwn(tlsOptions, 'insecure') && (tlsOptions.insecure === true);
  const options = { rejectUnauthorized: !hasInsecure };
  if (Boolean(tlsOptions) && Object.hasOwn(tlsOptions, 'ca') && (typeof tlsOptions.ca !== 'undefined')) {
    options.ca = Array.isArray(tlsOptions.ca) ? [...tlsOptions.ca] : tlsOptions.ca;
  }

  return options;
}


/**
 * Convert (validated) TLS options to got 'https' options.
 *
 * @param {object} tlsOptions Optional TLS options (see checkTlsOptions).
 *
 * @returns {object} got https options: { rejectUnauthorized, [certificateAuthority] }.
 */
function toGotHttpsOptions(tlsOptions) {
  const { rejectUnauthorized, ca } = toNodeTlsOptions(tlsOptions);
  return (typeof ca !== 'undefined') ? { rejectUnauthorized, certificateAuthority: ca } : { rejectUnauthorized };
}


/**
 * Validate TLS-related command-line options parsed by commander.
 *
 * @param {object} options Parsed commander options ({ ssl, ca, insecure }).
 *
 * @throws If the supplied command-line options are invalid or conflicting.
 */
function checkCliTlsOptions(options) {
  const hasCa = (typeof options.ca !== 'undefined');
  if (hasCa && (!checkUtils.isDefinedString(options.ca) || (options.ca.length === 0))) {
    throw new Error('Command-line argument \'ca\' must be a non-empty file path.');
  }

  if (hasCa && options.insecure) {
    throw new Error('Command-line arguments \'ca\' and \'insecure\' are mutually exclusive.');
  }

  if (!options.ssl && (hasCa || options.insecure)) {
    throw new Error('Command-line arguments \'ca\' and \'insecure\' cannot be combined with \'no-ssl\'.');
  }
}


/**
 * Build a tlsOptions object from validated commander CLI options.
 *
 * @param {object} options Parsed commander options ({ ca, insecure }).
 *
 * @returns {object|undefined} TLS options object for library factories, or undefined.
 */
function fromCliOptions(options) {
  if (options.insecure) {
    console.error('Warning: TLS certificate verification is disabled; credentials and session tokens can be intercepted.');
    return { insecure: true };
  }

  return (typeof options.ca !== 'undefined') ? { ca: fs.readFileSync(options.ca) } : undefined;
}


module.exports.checkTlsOptions    = checkTlsOptions;
module.exports.toNodeTlsOptions   = toNodeTlsOptions;
module.exports.toGotHttpsOptions  = toGotHttpsOptions;
module.exports.checkCliTlsOptions = checkCliTlsOptions;
module.exports.fromCliOptions     = fromCliOptions;
