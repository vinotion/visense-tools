'use strict';

const checkUtils = require('./check-utils'),
      tlsUtils   = require('./tls-options'),
      WebSocket  = require('ws');


/**
 * Factory function, create an object instance.
 *
 * WebSocket connection to a ViSense system WebSocket API.
 *
 * @param {object}  socketAddress ViSense system socket address.
 * @param {boolean} useSsl        Flag to indicate whether or not to use SSL.
 * @param {string}  apiPath       ViSense API path, starting with '/' (e.g. '/api/v2/data/main/count/preset0').
 * @param {string}  sessionToken  Authentication session token.
 * @param {object}  tlsOptions    Optional TLS options: { ca, insecure } (see tls-options).
 *
 * @returns {object} WebSocketConnection object instance.
 *
 * @throws When invalid function parameters are provided.
 */
function WebSocketConnection(socketAddress, useSsl, apiPath, sessionToken, tlsOptions) {

  // Validate function parameters.
  checkUtils.checkSocketAddress(socketAddress);
  if (typeof useSsl !== 'boolean') {
    throw new Error('Parameter \'useSsl\' invalid');
  }

  checkUtils.checkSessionToken(sessionToken);

  if (  (typeof apiPath !== 'string')
     || !apiPath.startsWith('/')) {
    throw new Error('Parameter \'apiPath: ""\' is invalid; it must start with \'/\'');
  }

  tlsUtils.checkTlsOptions(tlsOptions);

  // Private class members.
  let _webSocket = null;
  const _options = {
    ...(useSsl ? tlsUtils.toNodeTlsOptions(tlsOptions) : {}),
    headers: { 'X-AUTHENTICATION-TOKEN': sessionToken }
  };
  const _url = checkUtils.buildBaseUrl(useSsl ? 'wss' : 'ws', socketAddress) + apiPath;


  // Errors outside of an open/send/close call (e.g. a connection reset while idle) are
  //  followed by a 'close' event; ignore them here so they don't crash the process.
  const _ignoreError = () => {};

  const _isOpen = () => (_webSocket !== null) && (_webSocket.readyState === WebSocket.OPEN);


  // Class prototype.
  let WebSocketConnectionProto = {
    /**
     * Open a WebSocket connection.
     *
     * @returns {object} Promise with the open call. The callback prototypes are:
     *                    - resolve()
     *                    - reject({Error} error)
     *
     * @throws An error when the WebSocket connection is still open (or opening/closing).
     */
    open() {
      if ((_webSocket !== null) && (_webSocket.readyState !== WebSocket.CLOSED)) {
        throw new Error('WebSocket still in use not closed (properly)');
      }

      return new Promise((resolve, reject) => {
        const webSocket = new WebSocket(_url, _options);
        webSocket.on('error', _ignoreError);
        _webSocket = webSocket;

        const removeListeners = () => {
          webSocket.off('open',  onOpen);
          webSocket.off('close', onClose);
          webSocket.off('error', onError);
        };

        const fail = (error) => {
          removeListeners();
          if (_webSocket === webSocket) {
            _webSocket = null;
          }
          webSocket.terminate();
          reject(error);
        };

        const onOpen = () => {
          removeListeners();
          resolve();
        };

        const onClose = () => fail(new Error('WebSocket was closed'));
        const onError = (error) => fail(error);

        webSocket.on('open',  onOpen);
        webSocket.on('close', onClose);
        webSocket.on('error', onError);
      });
    },


    /**
     * Send a query to the WebSocket.
     *
     * @param {string}   query          Query string.
     * @param {function} onDataCallback Optional callback to be executed on data. Prototype:
     *                                   - onDataCallback({Buffer} data) -> {bool}
     *                                  The callback should return 'true' upon stream end,
     *                                   false if the connection must be preserved. If the
     *                                   callback is not provided (undefined or null), the
     *                                   returned promise resolves at the first data, or
     *                                   after 200 ms if no data arrives. If the callback
     *                                   throws, the returned promise is rejected.
     * @param {number}   timeout        Optional timeout in [milliseconds], only used with
     *                                   a callback. The promise will be resolved if this
     *                                   timeout is reached.
     *
     * @returns {object} Promise with the query call. The callback prototypes are:
     *                    - resolve()
     *                    - reject({Error} error)
     *
     * @throws An error when the WebSocket connection is not open.
     * @throws When invalid function parameters are supplied.
     */
    send(query, onDataCallback, timeout) {
      if (!_isOpen()) {
        throw new Error('WebSocket not opened (yet)');
      }

      const hasCallback = (typeof onDataCallback !== 'undefined') && (onDataCallback !== null);
      if (hasCallback && (typeof onDataCallback !== 'function')) {
        throw new Error('Parameter \'onDataCallback\' must be a function');
      }

      checkUtils.checkTimeout(timeout);

      const webSocket = _webSocket;

      return new Promise((resolve, reject) => {
        let timer = null;
        let settled = false;

        const finish = (error) => {
          if (settled) {
            return;
          }
          settled = true;

          clearTimeout(timer);
          webSocket.off('message', onMessage);
          webSocket.off('close',   onClose);
          webSocket.off('error',   onError);

          if (error) {
            reject(error);
          } else {
            resolve();
          }
        };

        const onMessage = (data) => {
          let done;
          try {
            done = !hasCallback || onDataCallback(data);
          } catch (error) {
            finish(error);
            return;
          }

          if (done) {
            finish();
          }
        };

        const onClose = () => finish(new Error('WebSocket was closed'));
        const onError = (error) => finish(error);

        webSocket.on('message', onMessage);
        webSocket.on('close',   onClose);
        webSocket.on('error',   onError);

        webSocket.send(query, { mask: true }, (error) => {
          if (error) {
            finish(error);
          }
        });

        const delay = hasCallback ? timeout : 200;
        if (typeof delay !== 'undefined') {
          timer = setTimeout(() => finish(), delay);
        }
      });
    },


    /**
     * Close the WebSocket connection.
     *
     * @returns {object} Promise with the close call. The callback prototypes are:
     *                    - resolve()
     *                    - reject({Error} error)
     *
     * @throws An error when the WebSocket connection was never opened, or already closed
     *          by a previous close call.
     */
    close() {
      if (_webSocket === null) {
        throw new Error('WebSocket is not opened');
      }

      const webSocket = _webSocket;
      if (webSocket.readyState === WebSocket.CLOSED) {
        _webSocket = null;
        return Promise.resolve();
      }

      return new Promise((resolve, reject) => {
        let closeError = null;

        const onError = (error) => {
          closeError = error;
        };

        webSocket.on('error', onError);
        webSocket.once('close', () => {
          webSocket.off('error', onError);
          if (_webSocket === webSocket) {
            _webSocket = null;
          }

          if (closeError) {
            reject(closeError);
          } else {
            resolve();
          }
        });

        webSocket.close();
      });
    }
  };

  return Object.assign(Object.create(WebSocketConnectionProto));
}


module.exports = WebSocketConnection;
