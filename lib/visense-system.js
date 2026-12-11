'use strict';

const ConfigurationAdapter = require('./configuration-adapter');


/**
 * Factory function, create an object instance.
 *
 * The ViSenseSystem class is a convenience class to get basic information about a
 *  ViSense system.
 *
 * @param {object}  socketAddress System socket address: { ip: "", port: # }.
 * @param {boolean} useSsl        Flag to indicate whether or not to use SSL.
 * @param {string}  sessionToken  Authentication session token.
 * @param {string}  id            User-specified system identifier.
 * @param {number}  timeout       Optional request timeout in milliseconds (default: 1000).
 * @param {object}  tlsOptions    Optional TLS options: { ca, insecure } (see tls-options).
 *
 * @returns {object} A ViSenseSystem class instantiation.
 *
 * @throws When invalid function parameters are supplied.
 */
function ViSenseSystem(socketAddress, useSsl, sessionToken, id, timeout, tlsOptions) {
  if ((typeof id !== 'undefined') && (typeof id !== 'string')) {
    throw new Error('Parameter \'id: ""\' has invalid type');
  }

  // Other function parameters are checked downstream.
  const _configAdapter = ConfigurationAdapter(socketAddress, useSsl, sessionToken, timeout, tlsOptions);

  // Assign user-specified ID.
  const _id = (typeof id === 'undefined') ? socketAddress.ip : id;


  // Class prototype.
  let ViSenseSystemProto = {
    /**
     * Get a string with the user-defined system identifier.
     *
     * @returns {string} The system identification string.
     */
    getId() {
      return _id;
    },


    /**
     * Get the product name.
     *
     * @returns {object} A promise with the query. The resolve/reject callback
     *                    prototypes are: - resolve({string} product name)
     *                                    - reject({Error} error; see http-errors)
     */
    getProductName() {
      return _configAdapter.getParameter('Application/Services/Device/ProductName');
    },


    /**
     * Get the system service tag.
     *
     * @returns {object} A promise with the query. The resolve/reject callback
     *                    prototypes are: - resolve({string} service tag)
     *                                    - reject({Error} error; see http-errors)
     */
    getServiceTag() {
      return _configAdapter.getParameter('Application/Services/Device/ServiceTag');
    },


    /**
     * Get the camera connection status of video channel 0.
     *
     * @returns {object} A promise with the query. The resolve/reject callback
     *                    prototypes are: - resolve({string} connection status)
     *                                    - reject({Error} error; see http-errors)
     */
    getConnectionStatus() {
      return _configAdapter.getSignal('Application/Channel/0/Video/Capture/Reader/ConnectionStatus');
    }
  };

  return Object.assign(Object.create(ViSenseSystemProto));
}


module.exports = ViSenseSystem;
