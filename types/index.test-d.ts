import { expectType, expectError, expectAssignable, expectNotAssignable } from 'tsd';
import * as visenseTools from '.';
import {
    Authentication, ConfigurationAdapter, ViSenseSystem, WebSocketConnection,
    ApiResponse, HttpError, TlsOptions
} from '.';

const address = { ip: '192.168.0.100', port: 443 };
const token = 'dummy-token';

// TLS options.
expectAssignable<TlsOptions>({});
expectAssignable<TlsOptions>({ ca: 'PEM' });
expectAssignable<TlsOptions>({ ca: Buffer.from('PEM') });
expectAssignable<TlsOptions>({ ca: ['PEM', Buffer.from('PEM')] });
expectAssignable<TlsOptions>({ insecure: true });
expectAssignable<TlsOptions>({ ca: 'PEM', insecure: false });
expectNotAssignable<TlsOptions>({ ca: 'PEM', insecure: true });
expectNotAssignable<TlsOptions>({ insecure: 'yes' });
expectNotAssignable<TlsOptions>({ rejectUnauthorized: false });

// Authentication (factory and constructor).
const auth = Authentication(address, true);
expectType<Authentication>(auth);
expectType<Authentication>(new Authentication(address, true, 500, { ca: 'PEM' }));
expectType<Promise<ApiResponse>>(auth.signIn({ username: 'admin', password: 'secret' }));
expectType<Promise<ApiResponse>>(auth.signOut());
expectType<Promise<ApiResponse>>(auth.verify());
auth.verify().then((response) => {
    expectType<string | undefined>(response.Message?.Success);
    expectType<unknown>(response.Data);
});
expectType<string>(auth.getSessionToken());
expectType<void>(auth.setSessionToken(token));
expectError(Authentication(address));
expectError(Authentication(address, true, '500'));
expectError(auth.signIn({ username: 'admin' }));

// ConfigurationAdapter.
const adapter = ConfigurationAdapter(address, true, token, 500, { insecure: true });
expectType<ConfigurationAdapter>(adapter);
expectType<Promise<string>>(adapter.getParameter('Application/Services/Device/ProductName'));
expectType<Promise<ApiResponse>>(adapter.setParameter('Dummy/Parameter', 'value'));
expectType<Promise<string>>(adapter.getSignal('Dummy/Signal'));
expectType<Promise<ApiResponse>>(adapter.setSlot('Dummy/Slot', 'value'));
expectError(ConfigurationAdapter(address, true));

// ViSenseSystem.
const system = ViSenseSystem(address, true, token, undefined, 500);
expectType<ViSenseSystem>(system);
expectType<string>(system.getId());
expectType<Promise<string>>(system.getProductName());
expectType<Promise<string>>(system.getServiceTag());
expectType<Promise<string>>(system.getConnectionStatus());
expectError(ViSenseSystem(address, true, token, 1));

// WebSocketConnection.
const connection = WebSocketConnection(address, true, '/api/v2/data/main/count/preset0', token);
expectType<WebSocketConnection>(connection);
expectType<Promise<void>>(connection.open());
expectType<Promise<void>>(connection.close());
expectType<Promise<void>>(connection.send('query'));
expectType<Promise<void>>(connection.send('query', null));
expectType<Promise<void>>(connection.send('query', (data) => {
    expectType<Buffer>(data);
    return true;
}));
expectType<Promise<void>>(connection.send('query', () => false, 1000));
expectError(connection.send('query', () => 'done'));
expectError(connection.send('query', () => true, '1000'));

// HTTP errors.
declare const httpError: HttpError;
expectAssignable<Error>(httpError);
expectType<number>(httpError.statusCode);
expectType<unknown>(httpError.error);

// Internal helpers are not part of the public API.
expectError(visenseTools.CheckUtils);
