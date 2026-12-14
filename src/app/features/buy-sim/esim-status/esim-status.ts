import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { afterNextRender, Component, DestroyRef, inject, signal } from '@angular/core';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../../environments/environment';

type PurchaseStatus = 'PENDING_PAYMENT' | 'ACTIVATING' | 'PLAN_FAILED' | 'ACTIVE' | 'FAILED';
type PortStatus = 'NONE' | 'NIP_REQUESTED' | 'REQUESTED' | 'FAILED';

interface EsimView {
  status: PurchaseStatus;
  paymentStatus: string | null;
  planName: string | null;
  msisdn: string | null;
  email: string | null;
  qrPng: string | null;
  portNumber: string | null;
  portStatus: PortStatus;
  portOperator: string | null;
  portError: string | null;
}

const PAYMENT_FAILED = ['DECLINED', 'ERROR', 'EXPIRED', 'CANCELLED'];

/**
 * The buyer's eSIM page (lov.com.co/comprar-sim/esim/<token>, a random token): follows the payment
 * and the activation, shows the QR and, when bringing a number, the NIP and the port-in.
 */
@Component({
  selector: 'app-esim-status',
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './esim-status.html',
  styleUrl: './esim-status.scss'
})
export class EsimStatus {
  private readonly http = inject(HttpClient);
  private readonly token = inject(ActivatedRoute).snapshot.paramMap.get('token') ?? '';
  private readonly url = `${environment.apiUrl}/esims/purchases/view/${encodeURIComponent(this.token)}`;
  readonly nequi = inject(ActivatedRoute).snapshot.queryParamMap.get('nequi') === '1';

  readonly view = signal<EsimView | null>(null);
  readonly notFound = signal(false);
  readonly busy = signal(false);
  readonly portMessage = signal('');

  readonly donorPlan = new FormControl<'PREPAID' | 'POSTPAID' | ''>('', { nonNullable: true, validators: Validators.required });
  readonly nip = new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.pattern(/^\d{4,8}$/)] });

  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.timer));
    afterNextRender(() => void this.load());
  }

  paymentFailed(v: EsimView): boolean {
    return v.status === 'PENDING_PAYMENT' && PAYMENT_FAILED.includes(v.paymentStatus ?? '');
  }

  working(v: EsimView): boolean {
    return (v.status === 'PENDING_PAYMENT' && !this.paymentFailed(v)) || v.status === 'ACTIVATING';
  }

  lineReady(v: EsimView): boolean {
    return v.status === 'ACTIVE' || v.status === 'PLAN_FAILED';
  }

  async requestNip() {
    this.donorPlan.markAsTouched();
    if (this.donorPlan.invalid || this.busy()) return;
    await this.send(`${this.url}/nip`, { donorPlan: this.donorPlan.value },
      'Te enviamos el NIP por mensaje de texto al número que traes. Escríbelo aquí abajo.');
  }

  async requestPortIn() {
    this.nip.markAsTouched();
    if (this.nip.invalid || this.busy()) return;
    await this.send(`${this.url}/portability`, { nip: this.nip.value }, '');
  }

  private async send(url: string, body: object, okMessage: string) {
    this.busy.set(true);
    this.portMessage.set('');
    try {
      this.view.set(await firstValueFrom(this.http.post<EsimView>(url, body)));
      this.portMessage.set(okMessage);
    } catch (error) {
      const message = error instanceof HttpErrorResponse && error.status === 400 ? error.error?.message : '';
      this.portMessage.set(message || 'No pudimos completar la solicitud. Intenta de nuevo en unos minutos.');
    } finally {
      this.busy.set(false);
    }
  }

  private async load() {
    try {
      const view = await firstValueFrom(this.http.get<EsimView>(this.url));
      this.view.set(view);
      // Waiting for the payment or the activation: check again soon.
      if (this.working(view)) this.timer = setTimeout(() => void this.load(), 4000);
    } catch (error) {
      if (error instanceof HttpErrorResponse && error.status === 404) {
        this.notFound.set(true);
      } else {
        this.timer = setTimeout(() => void this.load(), 8000);
      }
    }
  }
}
