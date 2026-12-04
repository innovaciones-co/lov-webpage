import { DOCUMENT } from '@angular/common';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { afterNextRender, Component, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { catchError, map, switchMap, throwError } from 'rxjs';
import { environment } from '../../../environments/environment';
import { InputTextComponent } from '../../shared/components/form-fields/input-text/input-text';
import { JoinSteps } from '../../shared/components/join-steps/join-steps';
import PaymentMethod from '../payments/models/payment-method.model';
import { PaymentService } from '../payments/services/payment.service';

const text = (...validators: typeof Validators.required[]) =>
  new FormControl('', { nonNullable: true, validators: [Validators.required, ...validators] });

/** What the SIM brings, where to ship it and how to pay the delivery. */
@Component({
  selector: 'app-buy-sim',
  imports: [ReactiveFormsModule, InputTextComponent, JoinSteps],
  templateUrl: './buy-sim.html',
  styleUrl: './buy-sim.scss'
})
export class BuySim {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly document = inject(DOCUMENT);
  private readonly payments = inject(PaymentService);

  readonly PaymentMethod = PaymentMethod;
  readonly nequiAvailable = this.payments.nequiAvailable;
  readonly method = signal(PaymentMethod.WEB_CHECKOUT);
  readonly sending = signal(false);
  readonly error = signal('');

  readonly form = new FormGroup({
    fullName: text(Validators.minLength(3), Validators.maxLength(120)),
    phone: text(Validators.pattern(/^3\d{9}$/)),
    email: text(Validators.pattern(/^\s*[^@\s]+@[^@\s]+\.[^@\s]+\s*$/), Validators.maxLength(120)),
    address: text(Validators.minLength(5), Validators.maxLength(200)),
    city: text(Validators.minLength(3), Validators.maxLength(120)),
  });
  readonly nequiPhone = text(Validators.pattern(/^3\d{9}$/));

  constructor() {
    afterNextRender(() => this.payments.checkNequiAvailability());
  }

  selectNequi() {
    this.method.set(PaymentMethod.NEQUI);
    if (!this.nequiPhone.value) this.nequiPhone.setValue(this.form.controls.phone.value);
  }

  errorOf(control: FormControl, invalid: string): string {
    return control.hasError('required') ? 'Este campo es obligatorio' : invalid;
  }

  pay() {
    const nequi = this.method() === PaymentMethod.NEQUI;
    this.form.markAllAsTouched();
    if (nequi) this.nequiPhone.markAsTouched();
    if (this.sending() || this.form.invalid || (nequi && this.nequiPhone.invalid)) return;

    this.sending.set(true);
    this.error.set('');
    this.http.post<{ orderId: string; referenceCode: string }>(`${environment.apiUrl}/simPurchases`, this.form.getRawValue()).pipe(
      catchError((error: HttpErrorResponse) =>
        throwError(() => new Error(error.status === 400 ? error.error?.message : ''))),
      switchMap(({ orderId, referenceCode }) => this.payments.initiatePayment(orderId, {
        paymentMethodType: this.method(),
        ...(nequi ? { nequiPhone: this.nequiPhone.value } : {}),
      }).pipe(map(payment => ({ payment, referenceCode }))))
    ).subscribe({
      next: ({ payment, referenceCode }) => {
        if (payment.success && nequi) {
          void this.router.navigate(['/pagos/resultado'], { queryParams: { referenceCode, nequi: 1 } });
        } else if (payment.success && payment.paymentLink) {
          this.document.defaultView?.location.assign(payment.paymentLink);
        } else {
          this.fail(nequi ? payment.message : '');
        }
      },
      error: (error: Error) => this.fail(error.message)
    });
  }

  private fail(message: string) {
    this.error.set(message || 'No pudimos iniciar el pago. Intenta de nuevo en unos minutos.');
    this.sending.set(false);
  }
}
