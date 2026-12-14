import { Routes } from '@angular/router';
import { authGuard, guestGuard, paymentsGuard } from './core/guards/auth.guard';
import { AboutUs } from './features/about-us/about-us';
import { ActivateSim } from './features/activate-sim/activate-sim';
import { SuccessfulActivation } from './features/activate-sim/components/successful-activation/successful-activation';
import { ForgotPassword } from './features/authentication/components/forgot-password/forgot-password';
import { Login } from './features/authentication/components/login/login';
import { ResetPassword } from './features/authentication/components/reset-password/reset-password';
import { Dashboard } from './features/dashboard/dashboard';
import { DeviceLock } from './features/device-lock/device-lock';
import { Faq } from './features/faq/components/faq';
import { Legals } from './features/legals/legals';
import { PromoHistory } from './features/legals/promo-history';
import { PaymentResultComponent } from './features/payments/components/payment-result/payment-result';
import { Payments } from './features/payments/components/payments/payments';
import { PurchaseSummary } from './features/payments/components/purchase-summary/purchase-summary';
import { Plans } from './features/plans/components/plans/plans';
import { PqrConfirmation } from './features/pqr/componets/pqr-confirmation/pqr-confirmation';
import { Pqr } from './features/pqr/pqr';
import { RechargesIntro } from './features/recharges/components/recharges-intro/recharges-intro';

export const routes: Routes = [
    // "Construimos juntos" with Iglesia Manantial: its own look, no LOV menu or footer (see
    // STANDALONE_PATHS in app.ts), not linked from the rest of the site.
    {
        path: 'construimos-juntos',
        loadComponent: () => import('./features/construimos-juntos/causa').then(m => m.CjCausa)
    },
    {
        path: 'construimos-juntos/conectividad',
        loadComponent: () => import('./features/construimos-juntos/conectividad').then(m => m.CjConectividad)
    },
    {
        path: 'comprar-sim',
        title: 'Compra tu SIM | LOV Mobile',
        loadComponent: () => import('./features/buy-sim/buy-sim').then(m => m.BuySim)
    },
    {
        // The eSIM buyer's page: payment, activation, QR and port-in. A random token per purchase.
        path: 'comprar-sim/esim/:token',
        title: 'Tu eSIM | LOV Mobile',
        loadComponent: () => import('./features/buy-sim/esim-status/esim-status').then(m => m.EsimStatus)
    },
    {
        // The link in CYAN's own expiry message: what the line owes right now.
        path: 'renovar/linea/:line',
        title: 'Renueva tu plan | LOV Mobile',
        loadComponent: () => import('./features/renew-plan/renew-plan').then(m => m.RenewPlan)
    },
    {
        // The link in the "your plan expires tomorrow" text message.
        path: 'renovar/:token',
        title: 'Renueva tu plan | LOV Mobile',
        loadComponent: () => import('./features/renew-plan/renew-plan').then(m => m.RenewPlan)
    },
    {
        path: 'telemedicina',
        title: 'Salud al alcance de tu mano | Telemedicina LOV',
        loadComponent: () => import('./features/telemedicine/telemedicine').then(m => m.Telemedicine)
    },
    {
        path: 'telemedicina/terminos-y-condiciones',
        title: 'Términos de telemedicina LOV–AXA | LOV Mobile',
        loadComponent: () => import('./features/telemedicine/telemedicine-terms').then(m => m.TelemedicineTerms)
    },
    {
        path: '',
        // Loaded on demand: keeps the home banners out of every page's initial bundle.
        loadComponent: () => import('./features/home/components/home').then(m => m.Home)
    },
    {
        path: 'activar-sim',
        component: ActivateSim
    },
    {
        path: 'activar-sim/exitoso',
        component: SuccessfulActivation
    },
    {
        path: 'legales',
        component: Legals
    },
    {
        path: 'historico-promociones',
        component: PromoHistory
    },
    {
        path: 'preguntas-frecuentes',
        component: Faq
    },
    {
        path: 'portabilidad',
        // Loaded on demand: keeps the multi-step form out of the initial bundle.
        loadComponent: () => import('./features/portability/portability').then(m => m.Portability)
    },
    {
        path: 'portabilidad/exitoso',
        loadComponent: () => import('./features/portability/components/successful-portability/successful-portability').then(m => m.SuccessfulPortability)
    },
    {
        path: 'ingreso',
        component: Login,
        canActivate: [guestGuard]
    },
    {
        path: 'recuperar-contraseña',
        component: ForgotPassword,
        canActivate: [guestGuard]
    },
    {
        path: 'reset-password',
        redirectTo: 'restablecer-contraseña',
        pathMatch: 'full'
    },
    {
        path: 'restablecer-contraseña',
        component: ResetPassword,
        canActivate: [guestGuard]
    },
    {
        path: 'dashboard',
        component: Dashboard,
        canActivate: [authGuard]
    },
    {
        path: 'planes',
        component: Plans
    },
    {
        path: 'recargas',
        component: RechargesIntro
    },
    {
        path: 'pagos',
        component: Payments,
        canActivate: [paymentsGuard]
    },
    {
        path: 'bloqueo-equipo',
        component: DeviceLock
    },
    {
        path: 'pagos/resultado',
        component: PaymentResultComponent
    },
    {
        path: 'pqr',
        component: Pqr,
        canActivate: [authGuard]
    },
    {
        path: 'pqr/confirmacion',
        component: PqrConfirmation
    },
    {
        path: 'pagos/resumen',
        component: PurchaseSummary,
        canActivate: [authGuard]
    },
    {
        path: 'quienes-somos',
        component: AboutUs,
    },
    {
        path: '**',
        redirectTo: ''
    }
];
