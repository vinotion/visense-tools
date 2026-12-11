# ViSense API tools

## Introduction

This set of tools can be used to facilitate the integration configuration/data API of a
 [ViSense system](http://www.visense.eu). It comprises of the following parts:

* Authentication module,
* WebSocket connection manager class,
* Configuration API ajax call adapter,
* Convenience class for retrieving basic system information.

### License

This software is licensed under the MIT license.

## Version information

This library runs a major version number identical to the version number of the API it is compatible with.
I.e. visense-tools v1.x and v2.x are to be used for ViSense v1.x and v2.x devices, respectively.

Node.js 22 or newer is required.

## Changes in 2.5.0

Breaking changes compared to 2.4.0:

* By default TLS certificates are verified (see [TLS certificate verification](#tls-certificate-verification)).
* HTTP redirects are not followed, and the session token is sent in the `X-AUTHENTICATION-TOKEN` header instead of the URL.
* Requests are no longer retried automatically: every call sends exactly one request, and the timeout applies to that request.

## TLS certificate verification

When SSL is enabled, the system's TLS certificate is verified for every HTTPS and WebSocket connection, and the connection is refused if verification fails. The certificate must chain to a trusted CA and its subject alternative names must include the IP-address used to connect.

All classes accept an optional trailing `tlsOptions` argument (ignored when `useSsl` is `false`):

* `Authentication(socketAddress, useSsl, timeout, tlsOptions)`
* `ConfigurationAdapter(socketAddress, useSsl, sessionToken, timeout, tlsOptions)`
* `ViSenseSystem(socketAddress, useSsl, sessionToken, id, timeout, tlsOptions)`
* `WebSocketConnection(socketAddress, useSsl, apiPath, sessionToken, tlsOptions)`

Supported `tlsOptions` properties:

* `ca`: trusted CA certificate(s) in PEM format (non-empty string, Buffer or array). Use this for systems with a certificate issued by a private CA, or pass the system's own self-signed certificate to trust exactly that certificate. Replaces the system trust store.
* `insecure`: set to `true` to disable certificate verification. This is NOT recommended: anyone able to impersonate the system on the network receives the credentials and session token. Cannot be combined with `ca: ...`.

```js
const fs = require('fs');
const { Authentication } = require('visense-tools');

const auth = Authentication({ ip: '192.168.0.100', port: 443 }, true, 500, { ca: fs.readFileSync('visense-ca.pem') });
```

The command-line utilities offer the same choices via `--ca <file>` and `--insecure`.

**Note:** versions up to and including 2.4.0 did not verify certificates. Connections to systems whose certificate is not trusted now fail; supply `ca` (preferred), pass `insecure: true`, or pin `~2.4.0` until certificates are configured.

## Command-line utilities

A set of command-line tools in the `bin/` directory makes use of ViSense tools easy.

### visense-authentication

Use `visense-authentication` to acquire/free a session token.

```text
Usage: visense-authentication [options]

Options:
  -V, --version                  output the version number
  --ip <ip>                      IP-address
  --port <port>                  Port number (default: 443)
  --command <command>            Authentication command to be executed (choices:
                                 "SignIn", "SignOut")
  --username <username>          Username (mandatory for command SignIn)
  --password <password>          Password (mandatory for command SignIn)
  --sessionToken <sessionToken>  Session token (mandatory for command SignOut)
  --timeout <ms>                 HTTP request timeout in milliseconds (default:
                                 1000)
  --no-ssl                       Disable usage of SSL; i.e. assume plain HTTP
  --ca <file>                    Trusted CA certificate (PEM) used to verify the
                                 system certificate
  --insecure                     Disable TLS certificate verification (NOT
                                 recommended)
  -h, --help                     display help for command
```

For example:

```sh
$ visense-authentication --ip '192.168.0.100' --command 'SignIn' --username 'admin' --password 'MyPassword'
5e23e335-3689-47e8-9b58-f547bc8e84b0
```

```sh
$ visense-authentication --ip '192.168.0.100' --command 'SignOut' --sessionToken '5e23e335-3689-47e8-9b58-f547bc8e84b0'
```

### visense-systeminfo

Use `visense-systeminfo` to list some basic information of a ViSense system. The connection status is reported for video channel 0 only.

```text
Usage: visense-systeminfo [options]

Options:
  -V, --version          output the version number
  --ip <ip>              IP-address
  --port <port>          Port number (default: 443)
  --username <username>  Username
  --password <password>  Password
  --timeout <ms>         HTTP request timeout in milliseconds (default: 1000)
  --no-ssl               Disable usage of SSL; i.e. assume plain HTTP
  --ca <file>            Trusted CA certificate (PEM) used to verify the system
                         certificate
  --insecure             Disable TLS certificate verification (NOT recommended)
  -h, --help             display help for command
```

For example:

```sh
$ visense-systeminfo --ip '192.168.0.100' --username 'admin' --password 'MyPassword'
ViSense system information:
---------------------------
ID                      : 192.168.0.100
Product name            : ViSense CrowdDynamics
Service tag             : D34DB33F
Connection status (ch0) : VIDEO_CONNECTED;Video connection established.
```
