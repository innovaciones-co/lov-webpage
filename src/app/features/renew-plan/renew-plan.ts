import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { afterNextRender, Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import { PaymentService } from '../payments/services/payment.service';
import { ProductFactoryService } from '../payments/services/product-factory.service';

/** What the page shows, from either kind of link. */
interface PlanRenewal {
  firstName: string | null;
  msisdn: string | null; // 10 digits; null on a line's page (only the last 4 are shown)
  msisdnLast4: string | null;
  planName: string | null;
  amount: number;
  expiresOn: string; // YYYY-MM-DD
  payer: string | null; // the line renews by itself, paid with this ("tarjeta" or "Nequi")
}

/** /api/planRenewals/line/<subscriberId> */
interface LineRenewal {
  pending: boolean;
  msisdnLast4: string | null;
  planName: string | null;
  amount: number | null;
  expiresOn: string | null;
  payer: string | null;
}

/**
 * The plan's renewal, paid as a recharge of the plan's price to that line:
 * - lov.com.co/renovar/<code>: the link in LOV's own text message.
 * - lov.com.co/renovar/linea/<subscriberId>: the link in CYAN's expiry message. It works out what
 *   the line owes right now, and says "no tienes pagos pendientes" when it isn't due or is paid.
 */
@Component({
  selector: 'app-renew-plan',
  imports: [RouterLink],
  templateUrl: './renew-plan.html',
  styleUrl: './renew-plan.scss'
})
export class RenewPlan {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly payments = inject(PaymentService);
  private readonly products = inject(ProductFactoryService);
  private readonly params = inject(ActivatedRoute).snapshot.paramMap;
  private readonly subscriberId = this.params.get('subscriberId');
  private readonly url = this.subscriberId
    ? `${environment.apiUrl}/planRenewals/line/${encodeURIComponent(this.subscriberId)}`
    : `${environment.apiUrl}/planRenewals/${encodeURIComponent(this.params.get('token') ?? '')}`;

  /** The line's page (CYAN's link), rather than LOV's own message. */
  readonly byLine = this.subscriberId !== null;

  readonly state = signal<'loading' | 'ready' | 'none' | 'unavailable'>('loading');
  readonly renewal = signal<PlanRenewal | null>(null);
  readonly sending = signal(false);
  readonly error = signal('');

  // "300 123 4567", or "*** *** 4567" on a line's page.
  readonly lineNumber = computed(() => {
    const renewal = this.renewal();
    const number = renewal?.msisdn ?? '';
    if (number.length === 10) return `${number.slice(0, 3)} ${number.slice(3, 6)} ${number.slice(6)}`;
    return renewal?.msisdnLast4 ? `*** *** ${renewal.msisdnLast4}` : number;
  });

  // "mañana, mar 8 dic", "hoy, lun 7 dic" or "el dom 6 dic" (already expired).
  readonly expiresLabel = computed(() => {
    const renewal = this.renewal();
    if (!renewal) return '';
    const [year, month, day] = renewal.expiresOn.split('-').map(Number);
    const date = new Date(year, month - 1, day);
    const text = date.toLocaleDateString('es-CO', { weekday: 'short', day: 'numeric', month: 'short' })
      .replace(/[.,]/g, '').replace(' de ', ' ');
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const days = Math.round((date.getTime() - today.getTime()) / 86_400_000);
    return days === 1 ? `mañana, ${text}` : days === 0 ? `hoy, ${text}` : `el ${text}`;
  });

  readonly expired = computed(() => {
    const renewal = this.renewal();
    if (!renewal) return false;
    const [year, month, day] = renewal.expiresOn.split('-').map(Number);
    return new Date(year, month - 1, day).getTime() < new Date().setHours(0, 0, 0, 0);
  });

  constructor() {
    // Browser only: the link is the customer's, nothing to render ahead of time.
    afterNextRender(() => this.load());
  }

  private async load(): Promise<void> {
    try {
      if (this.byLine) {
        const line = await firstValueFrom(this.http.get<LineRenewal>(this.url));
        if (!line.pending || line.amount === null || line.expiresOn === null) {
          this.state.set('none');
          return;
        }
        this.renewal.set({
          firstName: null, msisdn: null, msisdnLast4: line.msisdnLast4, planName: line.planName,
          amount: line.amount, expiresOn: line.expiresOn, payer: line.payer
        });
      } else {
        const renewal = await firstValueFrom(this.http.get<PlanRenewal>(this.url));
        this.renewal.set({ ...renewal, msisdnLast4: null, payer: null });
      }
      this.state.set('ready');
    } catch {
      this.state.set('unavailable');
    }
  }

  formatCop(value: number): string {
    return '$' + value.toLocaleString('es-CO');
  }

  async pay(): Promise<void> {
    const renewal = this.renewal();
    if (!renewal || this.sending()) return;
    this.sending.set(true);
    this.error.set('');

    try {
      const confirmed = await firstValueFrom(this.byLine
        ? this.http.post<{ msisdn: string; amount: number }>(`${this.url}/pay`, {})
        : this.http.post<{ msisdn: string; amount: number }>(`${this.url}/confirm`, { msisdn: renewal.msisdn }));
      // Same as a recharge from /recargas: the plan's price to that line.
      const product = this.products.createRechargeProduct(confirmed.msisdn, confirmed.amount, confirmed.amount);
      this.payments.selectProduct(product);
      // The billing data comes from the customer's account: no form to fill in.
      this.payments.quickBilling.set(true);
      await this.router.navigate(['/pagos'], {
        state: { from: '/recargas', msisdn: confirmed.msisdn, rechargeValue: String(confirmed.amount) }
      });
    } catch (error) {
      const status = (error as HttpErrorResponse)?.status;
      if (status === 404 && this.byLine) {
        this.state.set('none');
        return;
      }
      this.error.set(status === 404
          ? 'Este enlace ya no está disponible.'
          : 'No pudimos continuar. Intenta de nuevo en unos minutos.');
    } finally {
      this.sending.set(false);
    }
  }
}
