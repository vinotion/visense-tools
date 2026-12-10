/// <reference types="node" />

declare module "visense-tools" {
    interface Credentials {
        username: string;
        password: string;
    }

    interface SocketAddress {
        ip: string;
        port: number;
    }

    type CertificateAuthority = string | Buffer | ReadonlyArray<string | Buffer>;

    type TlsOptions =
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

    interface Authentication {
        signIn(credentials: Credentials): Promise<void>;
        signOut(): Promise<void>;
        verify(): Promise<boolean>;

        getSessionToken(): string;
        setSessionToken(sessionToken: string): void;
    }

    interface AuthenticationFactory {
        (socketAddress: SocketAddress, useSsl: boolean, timeout?: number, tlsOptions?: TlsOptions): Authentication;
        new (socketAddress: SocketAddress, useSsl: boolean, timeout?: number, tlsOptions?: TlsOptions): Authentication;
    }

    const Authentication: AuthenticationFactory;

    interface ConfigurationAdapter {
        getParameter(name: string): Promise<string>;
        setParameter(name: string, value: string): Promise<string>;

        getSignal(name: string): Promise<string>;

        setSlot(name: string, value: string): Promise<string>;
    }

    interface ConfigurationAdapterFactory {
        (socketAddress: SocketAddress, useSsl: boolean, sessionToken: string, timeout?: number, tlsOptions?: TlsOptions): ConfigurationAdapter;
        new (socketAddress: SocketAddress, useSsl: boolean, sessionToken: string, timeout?: number, tlsOptions?: TlsOptions): ConfigurationAdapter;
    }

    const ConfigurationAdapter: ConfigurationAdapterFactory;

    interface ViSenseSystem {
        getId(): string;
        getProductName(): Promise<string>;
        getServiceTag(): Promise<string>;
        getConnectionStatus(): Promise<string>;
    }

    interface ViSenseSystemFactory {
        (socketAddress: SocketAddress, useSsl: boolean, sessionToken: string, id?: string, timeout?: number, tlsOptions?: TlsOptions): ViSenseSystem;
        new (socketAddress: SocketAddress, useSsl: boolean, sessionToken: string, id?: string, timeout?: number, tlsOptions?: TlsOptions): ViSenseSystem;
    }

    const ViSenseSystem: ViSenseSystemFactory;

    interface WebSocketConnection {
        open(): Promise<void>;
        close(): Promise<void>;

        send(query: string, onDataCallback: (data: any|null) => boolean, timeout: number): Promise<void>;
        send(query: string, onDataCallback?: (data: any|null) => boolean): Promise<void>;
    }

    interface WebSocketConnectionFactory {
        (socketAddress: SocketAddress, useSsl: boolean, apiPath: string, sessionToken: string, tlsOptions?: TlsOptions): WebSocketConnection;
        new (socketAddress: SocketAddress, useSsl: boolean, apiPath: string, sessionToken: string, tlsOptions?: TlsOptions): WebSocketConnection;
    }

    const WebSocketConnection: WebSocketConnectionFactory;
}
