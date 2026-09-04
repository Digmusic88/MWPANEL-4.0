import { of } from 'rxjs';
import { IntegrationNoStoreInterceptor } from './integration-no-store.interceptor';

describe('IntegrationNoStoreInterceptor', () => {
  it('prevents API-key metadata, reads and one-time secrets from being cached', done => {
    const setHeader = jest.fn();
    const context = {
      switchToHttp: () => ({ getResponse: () => ({ setHeader }) }),
    };
    const next = { handle: () => of('ok') };

    new IntegrationNoStoreInterceptor()
      .intercept(context as any, next as any)
      .subscribe(() => {
        expect(setHeader).toHaveBeenCalledWith(
          'Cache-Control',
          'no-store, private'
        );
        expect(setHeader).toHaveBeenCalledWith('Pragma', 'no-cache');
        done();
      });
  });
});
