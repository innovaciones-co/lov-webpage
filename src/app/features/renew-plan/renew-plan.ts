import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { afterNextRender, Component, computed, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import { InputTextComponent } from '../../shared/components/form-fields/input-text/input-text';
import { PaymentService } from '../payments/services/payment.service';
import { ProductFactoryService } from '../payments/services/product-factory.service';

/** What the "your plan expires tomorrow" text message's link shows. */
interface PlanRenewal {
  firstName: string | null;
  msisdn: string; // 10 digits
  planName: string | null;
  amount: number;
  expiresOn: string; // YYYY-MM-DD
}

/**
 * lov.com.co/renovar/<code>, the link in the text message sent the day before a plan expires:
 * the customer, their line, the plan and the amount to pay. The customer confirms the number
 * and pays it as a recharge of the plan's price.
 */
@Component({
  selector: 'app-renew-plan',
  imports: [ReactiveFormsModule, InputTextComponent, RouterLink],
  templateUrl: './renew-plan.html',
  styleUrl: './renew-plan.scss'
})
export class RenewPlan {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly payments = inject(PaymentService);
  private readonly products = inject(ProductFactoryService);
  private readonly token = inject(ActivatedRoute).snapshot.paramMap.get('token') ?? '';
  private readonly url = `${environment.apiUrl}/planRenewals/${encodeURIComponent(this.token)}`;

  readonly state = signal<'loading' | 'ready' | 'unavailable'>('loading');
  readonly renewal = signal<PlanRenewal | null>(null);
  readonly sending = signal(false);
  readonly error = signal('');

  readonly msisdn = new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.pattern(/^3\d{9}$/)] });
  readonly form = new FormGroup({ msisdn: this.msisdn });

  readonly lastDigits = computed(() => this.renewal()?.msisdn.slice(-4) ?? '');

  // "300 123 4567"
  readonly lineNumber = computed(() => {
    const number = this.renewal()?.msisdn ?? '';
    return number.length === 10 ? `${number.slice(0, 3)} ${number.slice(3, 6)} ${number.slice(6)}` : number;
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
    // Browser only: the code is the customer's, nothing to render ahead of time.
    afterNextRender(() => this.load());
  }

  private async load(): Promise<void> {
    try {
      this.renewal.set(await firstValueFrom(this.http.get<PlanRenewal>(this.url)));
      this.state.set('ready');
    } catch {
      this.state.set('unavailable');
    }
  }

  formatCop(value: number): string {
    return '$' + value.toLocaleString('es-CO');
  }

  msisdnError(): string {
    if (this.msisdn.hasError('required')) return 'Escribe tu número LOV';
    if (this.msisdn.hasError('pattern')) return 'Escribe un celular de 10 dígitos';
    return '';
  }

  async pay(): Promise<void> {
    this.msisdn.markAsTouched();
    if (this.msisdn.invalid || this.sending()) return;
    this.sending.set(true);
    this.error.set('');

    try {
      const confirmed = await firstValueFrom(
        this.http.post<{ msisdn: string; amount: number }>(`${this.url}/confirm`, { msisdn: this.msisdn.value })
      );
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
      this.error.set(status === 400
        ? `Ese no es el número de la línea que termina en ${this.lastDigits()}.`
        : status === 404
          ? 'Este enlace ya no está disponible.'
          : 'No pudimos continuar. Intenta de nuevo en unos minutos.');
    } finally {
      this.sending.set(false);
    }
  }
}
