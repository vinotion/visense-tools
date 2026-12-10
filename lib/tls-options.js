'use strict';

const checkUtils = require('./check-utils');


function isCertificate(arg) {
  return (checkUtils.isDefinedString(arg) && (arg.length > 0)) || Buffer.isBuffer(arg);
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

  if (  (tlsOptions === null)
     || (typeof tlsOptions !== 'object')
     || Array.isArray(tlsOptions)) {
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
  const options = { rejectUnauthorized: !(tlsOptions && tlsOptions.insecure === true) };
  if (tlsOptions && (typeof tlsOptions.ca !== 'undefined')) {
    options.ca = tlsOptions.ca;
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


module.exports.checkTlsOptions   = checkTlsOptions;
module.exports.toNodeTlsOptions  = toNodeTlsOptions;
module.exports.toGotHttpsOptions = toGotHttpsOptions;
