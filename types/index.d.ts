/// <reference types="node" />

export interface Credentials {
    username: string;
    password: string;
}

export interface SocketAddress {
    /** IPv4 or IPv6 address (IPv6 zone IDs are not supported). */
    ip: string;
    /** Port number, 1-65535. */
    port: number;
}

export type CertificateAuthority = string | Buffer | ReadonlyArray<string | Buffer>;

export type TlsOptions =
    | {
        /** Trusted CA certificate(s) in PEM format; replaces the system trust store. */
        ca?: CertificateAuthority;
        /** Disable certificate verification. NOT recommended; mutually exclusive with `ca`. */
        insecure?: false;
    }
    | {
        ca?: undefined;
        /** Disable certificate verification. NOT recommended; mutually exclusive with `ca`. */
        insecure?: boolean;
    };

/** HTTP API message; the property present reflects the HTTP status code. */
export interface ApiMessage {
    Error?: string;
    Warning?: string;
    Info?: string;
    Success?: string;
}

/** Parsed JSON response body of the ViSense HTTP API: either data or a message. */
export interface ApiResponse {
    Data?: unknown;
    Message?: ApiMessage;
}

/** Rejection value of HTTP calls that received a non-2xx response. */
export interface HttpError extends Error {
    /** HTTP status code. */
    statusCode: number;
    /** Response body: parsed JSON, raw text, or an empty string. */
    error: unknown;
}

export interface Authentication {
    signIn(credentials: Credentials): Promise<ApiResponse>;
    signOut(): Promise<ApiResponse>;
    verify(): Promise<ApiResponse>;

    getSessionToken(): string;
    setSessionToken(sessionToken: string): void;
}

export interface AuthenticationFactory {
    (socketAddress: SocketAddress, useSsl: boolean, timeout?: number, tlsOptions?: TlsOptions): Authentication;
    new (socketAddress: SocketAddress, useSsl: boolean, timeout?: number, tlsOptions?: TlsOptions): Authentication;
}

export const Authentication: AuthenticationFactory;

export interface ConfigurationAdapter {
    getParameter(name: string): Promise<string>;
    setParameter(name: string, value: string): Promise<ApiResponse>;

    getSignal(name: string): Promise<string>;

    setSlot(name: string, value: string): Promise<ApiResponse>;
}

export interface ConfigurationAdapterFactory {
    (socketAddress: SocketAddress, useSsl: boolean, sessionToken: string, timeout?: number, tlsOptions?: TlsOptions): ConfigurationAdapter;
    new (socketAddress: SocketAddress, useSsl: boolean, sessionToken: string, timeout?: number, tlsOptions?: TlsOptions): ConfigurationAdapter;
}

export const ConfigurationAdapter: ConfigurationAdapterFactory;

export interface ViSenseSystem {
    getId(): string;
    getProductName(): Promise<string>;
    getServiceTag(): Promise<string>;
    getConnectionStatus(): Promise<string>;
}

export interface ViSenseSystemFactory {
    (socketAddress: SocketAddress, useSsl: boolean, sessionToken: string, id?: string, timeout?: number, tlsOptions?: TlsOptions): ViSenseSystem;
    new (socketAddress: SocketAddress, useSsl: boolean, sessionToken: string, id?: string, timeout?: number, tlsOptions?: TlsOptions): ViSenseSystem;
}

export const ViSenseSystem: ViSenseSystemFactory;

/**
 * Called for each received WebSocket message. Return `true` to end the stream (resolves
 * the `send` promise), `false` to keep receiving data.
 */
export type OnDataCallback = (data: Buffer) => boolean;

export interface WebSocketConnection {
    open(): Promise<void>;
    close(): Promise<void>;

    send(query: string, onDataCallback?: OnDataCallback | null, timeout?: number): Promise<void>;
}

export interface WebSocketConnectionFactory {
    /** @param apiPath ViSense API path, starting with '/' (e.g. '/api/v2/data/main/count/preset0'). */
    (socketAddress: SocketAddress, useSsl: boolean, apiPath: string, sessionToken: string, tlsOptions?: TlsOptions): WebSocketConnection;
    new (socketAddress: SocketAddress, useSsl: boolean, apiPath: string, sessionToken: string, tlsOptions?: TlsOptions): WebSocketConnection;
}

export const WebSocketConnection: WebSocketConnectionFactory;
