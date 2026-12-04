import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { AuthResponse } from '../../features/authentication/models/auth.models';
import { AuthService } from '../../features/authentication/services/auth.service';
import { authInterceptor } from './auth.interceptor';

describe('authInterceptor', () => {
    let http: HttpClient;
    let backend: HttpTestingController;
    let auth: jasmine.SpyObj<AuthService>;

    beforeEach(() => {
        auth = jasmine.createSpyObj<AuthService>('AuthService', ['getToken', 'refreshToken', 'logout']);
        auth.getToken.and.returnValue('token');
        auth.refreshToken.and.returnValue(of({} as AuthResponse));
        TestBed.configureTestingModule({
            providers: [
                provideHttpClient(withInterceptors([authInterceptor])),
                provideHttpClientTesting(),
                { provide: AuthService, useValue: auth },
            ],
        });
        http = TestBed.inject(HttpClient);
        backend = TestBed.inject(HttpTestingController);
    });

    afterEach(() => backend.verify());

    it('keeps the session when the SIM check rejects the PUK', () => {
        let status = 0;
        http.get('https://gateway/api/sim/validate?iccid=1&puk=2').subscribe({ error: e => (status = e.status) });

        backend.expectOne(r => r.url.includes('/api/sim/validate')).flush(null, { status: 401, statusText: 'Unauthorized' });

        expect(status).toBe(401);
        expect(auth.refreshToken).not.toHaveBeenCalled();
        expect(auth.logout).not.toHaveBeenCalled();
    });

    it('renews the session on a 401 from any other request', () => {
        http.get('https://api/lines').subscribe();

        backend.expectOne('https://api/lines').flush(null, { status: 401, statusText: 'Unauthorized' });
        backend.expectOne('https://api/lines').flush({});

        expect(auth.refreshToken).toHaveBeenCalledTimes(1);
        expect(auth.logout).not.toHaveBeenCalled();
    });
});
