'use strict';


/**
 * Internal HTTP error helper for visense-tools. Not part of the public API.
 */


/**
 * Normalize a got HTTPError so that callers receive the same error shape that
 * request-promise-native used to produce: err.statusCode and err.error hold the
 * HTTP status code and the parsed response body respectively. The original error is
 * kept as err.cause.
 *
 * @param {Error} err
 * @throws Always re-throws, either normalised or as-is.
 */
function normalizeHttpError(err) {
  if (err.response) {
    const e = new Error(err.message, { cause: err });
    e.statusCode = err.response.statusCode;
    e.error      = err.response.body;
    throw e;
  }

  throw err;
}


module.exports.normalizeHttpError = normalizeHttpError;
