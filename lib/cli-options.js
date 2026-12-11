'use strict';

const { InvalidArgumentError } = require('commander');


/**
 * Internal command-line option helpers for the visense-tools utilities. Not part of the
 * public API.
 */


/**
 * Commander argument parser for a port number.
 *
 * @param {string} value Command-line argument value.
 *
 * @returns {number} The port number.
 *
 * @throws {InvalidArgumentError} If the value is not an integer from 1 to 65535.
 */
function parsePort(value) {
  const port = /^\d+$/.test(value) ? Number(value) : NaN;
  if (!Number.isInteger(port) || (port < 1) || (port > 65535)) {
    throw new InvalidArgumentError('Must be an integer from 1 to 65535.');
  }

  return port;
}


/**
 * Commander argument parser for a timeout in milliseconds.
 *
 * @param {string} value Command-line argument value.
 *
 * @returns {number} The timeout in milliseconds.
 *
 * @throws {InvalidArgumentError} If the value is not a positive number.
 */
function parseTimeout(value) {
  const timeout = /^\d+(\.\d+)?$/.test(value) ? Number(value) : NaN;
  if (!Number.isFinite(timeout) || (timeout <= 0)) {
    throw new InvalidArgumentError('Must be a positive number of milliseconds.');
  }

  return timeout;
}


/**
 * Commander argument parser for a number of days.
 *
 * @param {string} value Command-line argument value.
 *
 * @returns {number} The number of days.
 *
 * @throws {InvalidArgumentError} If the value is not a positive integer.
 */
function parseDays(value) {
  const days = /^\d+$/.test(value) ? Number(value) : NaN;
  if (!Number.isSafeInteger(days) || (days < 1)) {
    throw new InvalidArgumentError('Must be a positive integer.');
  }

  return days;
}


/**
 * Print an error message and exit with a non-zero exit code.
 *
 * @param {Error} error
 */
function handleError(error) {
  console.error('\nError: ' + error.message);
  process.exit(1);
}


module.exports.parsePort    = parsePort;
module.exports.parseTimeout = parseTimeout;
module.exports.parseDays    = parseDays;
module.exports.handleError  = handleError;
