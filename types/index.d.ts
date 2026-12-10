declare module "visense-tools" {
    interface Credentials {
        username: string;
        password: string;
    }

    interface SocketAddress {
        ip: string;
        port: number;
    }

    interface TlsOptions {
        /** Trusted CA certificate(s) in PEM format; replaces the system trust store. */
        ca?: string | Buffer | Array<string | Buffer>;
        /** Disable certificate verification. NOT recommended; mutually exclusive with `ca`. */
        insecure?: boolean;
    }

    class Authentication {
        constructor(socketAddress: SocketAddress, useSsl: boolean, timeout?: number, tlsOptions?: TlsOptions);

        signIn(credentials: Credentials): Promise<void>;
        signOut(): Promise<void>;
        verify(): Promise<boolean>;

        getSessionToken(): string;
        setSessionToken(sessionToken: string): void;
    }

    class ConfigurationAdapter {
        constructor(socketAddress: SocketAddress, useSsl: boolean, sessionToken: string, timeout?: number, tlsOptions?: TlsOptions);

        getParameter(name: string): Promise<string>;
        setParameter(name: string, value: string): Promise<string>;

        getSignal(name: string): Promise<string>;

        setSlot(name: string, value: string): Promise<string>;
    }

    class ViSenseSystem {
        constructor(socketAddress: SocketAddress, useSsl: boolean, sessionToken: string, id?: string, timeout?: number, tlsOptions?: TlsOptions);

        getId(): string;
        getProductName(): Promise<string>;
        getServiceTag(): Promise<string>;
        getConnectionStatus(): Promise<string>;
    }


    class WebSocketConnection {
        constructor(socketAddress: SocketAddress, useSsl: boolean, apiPath: string, sessionToken: string, tlsOptions?: TlsOptions);

        open(): Promise<void>;
        close(): Promise<void>;

        send(query: string, onDataCallback: (data: any|null) => boolean, timeout: number): Promise<void>;
        send(query: string, onDataCallback: (data: any|null) => boolean): Promise<void>;
    }
}
