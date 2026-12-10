'use strict';

const checkUtils           = require('./check-utils'),
      ConfigurationAdapter = require('./configuration-adapter');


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
 * @param {number}  timeout       Optional request timeout in milliseconds (default: 500).
 * @param {object}  tlsOptions    Optional TLS options: { ca, insecure } (see tls-options).
 *
 * @returns {object} A ViSenseSystem class instantiation.
 *
 * @throws When invalid function parameters are supplied.
 */
function ViSenseSystem(socketAddress, useSsl, sessionToken, id, timeout, tlsOptions) {
  // Assign user-specified ID.
  if (checkUtils.isDefinedNonString(id)) {
    throw new Error('Parameter \'id: ""\' has invalid type');
  }
  const _id = (typeof id === 'undefined') ? socketAddress.ip : id;

  // Other function parameters are checked downstream.
  const _configAdapter = ConfigurationAdapter(socketAddress, useSsl, sessionToken, timeout, tlsOptions);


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
     *                                    - reject({string} error message)
     */
    getProductName() {
      return _configAdapter.getParameter('Application/Services/Device/ProductName');
    },


    /**
     * Get the system service tag.
     *
     * @returns {object} A promise with the query. The resolve/reject callback
     *                    prototypes are: - resolve({string} service tag)
     *                                    - reject({string} error message)
     */
    getServiceTag() {
      return _configAdapter.getParameter('Application/Services/Device/ServiceTag');
    },


    /**
     * Get the system camera connection status.
     *
     * @returns {object} A promise with the query. The resolve/reject callback
     *                    prototypes are: - resolve({string} connection status)
     *                                    - reject({string} error message)
     */
    getConnectionStatus() {
      return _configAdapter.getSignal('Application/Channel/Video/Capture/Reader/ConnectionStatus');
    }
  };

  return Object.assign(Object.create(ViSenseSystemProto));
}


module.exports = ViSenseSystem;
