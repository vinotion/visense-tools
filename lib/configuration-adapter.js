'use strict';

const checkUtils             = require('./check-utils'),
      tlsUtils               = require('./tls-options'),
      { normalizeHttpError } = require('./http-errors'),
      got                    = require('got').default;


/**
 * Extract and check response data.
 *
 * @param {object} response Parsed ViSense configuration API JSON response.
 * @param {string} name     The queried entity name.
 *
 * @returns {array} The array of data responses.
 *
 * @throws Error when the response is not a data response, or holds no data.
 */
function extractResponseData(response, name) {
  if (  (typeof response !== 'object')
     || (typeof response.Data === 'undefined')) {
    throw new Error('Not a data response');
  }

  if (Array.isArray(response.Data) && (response.Data.length === 0)) {
    throw new Error('No entity found matching \'' + name + '\'');
  }

  return response.Data;
}


/**
 * Extract parameter value from ViSense configuration API JSON response.
 *
 * NOTE: This function assumes only a single data value is provided. If the response
 *        holds multiple values (e.g. multiple matching entities), the first one is
 *        selected.
 *
 * @param {object} response Parsed ViSense configuration API parameter JSON response.
 * @param {string} name     The queried parameter name.
 *
 * @returns {string} Parameter value.
 */
function extractParameterValue(response, name) {
  function iterate(input) {
    if (typeof input === 'undefined') {
      throw new Error('Unexpected undefined input');
    }

    if (input.constructor === Array) {
      // Arrays are [name, value] pairs (e.g. Data: ["Application", {...}]); take the value.
      return iterate(input[1]);
    } else {
      // Iterate over children.
      for (let key in input) {
        if (input.hasOwnProperty(key)) {
          if (typeof input[key] === 'object') {
            return iterate(input[key]);
          } else {
            // Return 'leaf' element value.
            return input[key];
          }
        }
      }
    }

    throw new Error('Failed to extract parameter value');
  }

  return String(iterate(extractResponseData(response, name)));
}


/**
 * Extract signal state value from ViSense configuration API JSON response.
 *
 * NOTE: This function assumes only a single data value is provided. If the response
 *        holds multiple values (e.g. multiple matching entities), the first one is
 *        selected.
 *
 * @param {object} response Parsed ViSense configuration API signal JSON response.
 * @param {string} name     The queried signal name.
 *
 * @returns {string} Signal state value.
 */
function extractSignalState(response, name) {
  function iterate(input) {
    if (typeof input === 'undefined') {
      throw new Error('Unexpected undefined input');
    }

    if (input.constructor === Array) {
      // Arrays are [name, value] pairs (e.g. Data: ["Application", {...}]); take the value.
      return iterate(input[1]);
    } else {
      // Iterate over children.
      for (let key in input) {
        if (input.hasOwnProperty(key)) {
          if (typeof input[key] === 'object') {
            return iterate(input[key]);
          } else if (  (typeof key === 'string')
                    && (key === 'State')) {
            return input[key];
          }
        }
      }
    }

    throw new Error('Failed to extract signal state value');
  }

  return String(iterate(extractResponseData(response, name)));
}


/**
 * Factory function, create an object instance.
 *
 * ViSense configuration ajax call adapter. This is a wrapper around a regular
 *  XMLHttpRequest, tailored for calls to the ViSense configuration API; using the correct
 *  URL formatting.
 *
 * @param {object}  socketAddress System socket address: { ip: "", port: # }.
 * @param {boolean} useSsl        Flag to indicate whether or not to use SSL.
 * @param {string}  sessionToken  Authentication session token.
 * @param {number}  timeout       Optional request timeout in milliseconds (default: 1000).
 * @param {object}  tlsOptions    Optional TLS options: { ca, insecure } (see tls-options).
 *
 * @returns {object} A ConfigurationAdapter class instance.
 *
 * @throws When invalid function parameters are supplied.
 */
function ConfigurationAdapter(socketAddress, useSsl, sessionToken, timeout, tlsOptions) {

  // Validate function parameters.
  checkUtils.checkSocketAddress(socketAddress);
  checkUtils.checkSessionToken(sessionToken);

  if (typeof useSsl !== 'boolean') {
    throw new Error('Parameter \'useSsl\' invalid');
  }

  checkUtils.checkTimeout(timeout);

  tlsUtils.checkTlsOptions(tlsOptions);

  const _httpsOptions = useSsl ? { https: tlsUtils.toGotHttpsOptions(tlsOptions) } : {};
  const _defaultOptions = {
    url: checkUtils.buildBaseUrl(useSsl ? 'https' : 'http', socketAddress) + '/api/v2/config',
    headers: {
      'X-AUTHENTICATION-TOKEN': sessionToken
    },
    timeout: (typeof timeout !== 'undefined') ? timeout : checkUtils.DEFAULT_TIMEOUT
  }


  /**
   * Query for an entity in the ViSense system.
   *
   * @param {string} name The query entity name.
   * @param {string} type The query entity type.
   *
   * @returns {object} A promise with the query. The resolve/reject callback prototypes
   *                    are: - resolve({object} response body)
   *                         - reject({Error} error; see http-errors)
   */
  function get(name, type) {
    return got.get(_defaultOptions.url, {
      searchParams: { Command: 'Get', Select: name, Filter: type, Format: 'Json-Value-v1' },
      headers: _defaultOptions.headers,
      responseType: 'json',
      followRedirect: false,
      retry: { limit: 0 },
      ..._httpsOptions,
      timeout: { request: _defaultOptions.timeout }
    }).then((response) => response.body)
      .catch(normalizeHttpError);
  }


  /**
   * Set an entity in the ViSense system.
   *
   * @param {string} name The query entity name.
   * @param {string} type The query entity type.
   * @param {string} value The new value of the query entity.
   *
   * @returns {object} A promise with the query result. The resolve/reject callback prototypes
   *                    are: - resolve({object} response body)
   *                         - reject({Error} error; see http-errors)
   */
  function set(name, type, value) {
    return got.get(_defaultOptions.url, {
      searchParams: { Command: 'Set', [name]: value, Filter: type, Format: 'Json-Value-v1' },
      headers: _defaultOptions.headers,
      responseType: 'json',
      followRedirect: false,
      retry: { limit: 0 },
      ..._httpsOptions,
      timeout: { request: _defaultOptions.timeout }
    }).then((response) => response.body)
      .catch(normalizeHttpError);
  }


  // Class prototype.
  let ConfigurationAdapterProto = {
    /**
     * Get a parameter.
     *
     * @param {string} name The parameter name.
     *
     * @returns {object} A promise with the query. The resolve/reject callback prototypes
     *                    are: - resolve({string} parameter value)
     *                         - reject({Error} error; see http-errors)
     */
    getParameter(name) {
      return get(name, 'parameter').then((response) => extractParameterValue(response, name));
    },


    /**
     * Get an event signal.
     *
     * @param {string} name The signal name.
     *
     * @returns {object} A promise with the query. The resolve/reject callback prototypes
     *                    are: - resolve({string} signal state)
     *                         - reject({Error} error; see http-errors)
     */
    getSignal(name) {
      return get(name, 'signal').then((response) => extractSignalState(response, name));
    },


    /**
     * Set a parameter.
     *
     * @param {string} name The parameter name.
     * @param {string} value The new value of the parameter.
     *
     * @returns {object} A promise with the query. The resolve/reject callback prototypes
     *                    are: - resolve({object} response body)
     *                         - reject({Error} error; see http-errors)
     */
    setParameter(name, value) {
      return set(name, 'parameter', value);
    },


    /**
     * Set an event slot.
     *
     * @param {string} name The slot name.
     * @param {string} value The new value of the slot.
     *
     * @returns {object} A promise with the query. The resolve/reject callback prototypes
     *                    are: - resolve({object} response body)
     *                         - reject({Error} error; see http-errors)
     */
    setSlot(name, value) {
      return set(name, 'slot', value);
    }
  };

  return Object.assign(Object.create(ConfigurationAdapterProto));
}


module.exports = ConfigurationAdapter;
