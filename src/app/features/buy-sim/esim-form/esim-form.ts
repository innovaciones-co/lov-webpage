import { DOCUMENT } from '@angular/common';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { afterNextRender, Component, computed, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { catchError, map, switchMap, throwError } from 'rxjs';
import { environment } from '../../../../environments/environment';
import { DatePickerComponent } from '../../../shared/components/form-fields/date-picker/date-picker';
import { InputTextComponent } from '../../../shared/components/form-fields/input-text/input-text';
import { SelectComponent } from '../../../shared/components/form-fields/select/select';
import PaymentMethod from '../../payments/models/payment-method.model';
import { PaymentService } from '../../payments/services/payment.service';
import { esimTokenKey } from '../esim-token';

interface EsimPlan { id: number; name: string; price: number; validity: number | null; }

// The server's answer when TransUnion has no address for the document (see EsimPurchaseService).
const ADDRESS_NEEDED = 'Escribe tu ciudad y dirección: no las encontramos con tu documento.';

const required = (...validators: typeof Validators.required[]) =>
  new FormControl('', { nonNullable: true, validators: [Validators.required, ...validators] });

/**
 * The eSIM: bring your number or get a new one, the document (checked with TransUnion before
 * paying) and the email where the QR arrives. Paid like the SIM; only the plan is billed.
 */
@Component({
  selector: 'app-esim-form',
  imports: [ReactiveFormsModule, InputTextComponent, SelectComponent, DatePickerComponent],
  templateUrl: './esim-form.html',
  styleUrl: './esim-form.scss'
})
export class EsimForm {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly document = inject(DOCUMENT);
  private readonly payments = inject(PaymentService);

  readonly PaymentMethod = PaymentMethod;
  readonly nequiAvailable = this.payments.nequiAvailable;
  readonly method = signal(PaymentMethod.WEB_CHECKOUT);
  readonly sending = signal(false);
  readonly error = signal('');
  readonly plans = signal<EsimPlan[] | null>(null);
  readonly plansFailed = signal(false);
  readonly askAddress = signal(false);

  readonly documentTypes = [
    { label: 'Cédula de ciudadanía', value: 'ID' },
    { label: 'Cédula de extranjería', value: 'foreignID' },
  ];

  readonly form = new FormGroup({
    // 'port' = bring my number, 'new' = a new number.
    kind: new FormControl<'port' | 'new' | ''>('', { nonNullable: true, validators: Validators.required }),
    portNumber: new FormControl('', { nonNullable: true }),
    planId: new FormControl<number | null>(null, Validators.required),
    documentType: required(),
    documentNumber: required(Validators.pattern(/^\d{5,15}$/)),
    documentIssueDate: new FormControl<string | null>(null, Validators.required),
    email: required(Validators.pattern(/^\s*[^@\s]+@[^@\s]+\.[^@\s]+\s*$/), Validators.maxLength(120)),
    city: new FormControl('', { nonNullable: true }),
    address: new FormControl('', { nonNullable: true }),
    compatible: new FormControl(false, { nonNullable: true, validators: Validators.requiredTrue }),
  });
  readonly nequiPhone = required(Validators.pattern(/^3\d{9}$/));

  private readonly selectedPlanId = signal<number | null>(null);
  readonly selectedPlan = computed(() => this.plans()?.find(plan => plan.id === this.selectedPlanId()) ?? null);
  readonly kind = signal<'port' | 'new' | ''>('');

  constructor() {
    this.form.controls.planId.valueChanges.subscribe(id => this.selectedPlanId.set(id));
    this.form.controls.kind.valueChanges.subscribe(kind => {
      this.kind.set(kind);
      const port = this.form.controls.portNumber;
      port.setValidators(kind === 'port' ? [Validators.required, Validators.pattern(/^3\d{9}$/)] : []);
      port.updateValueAndValidity();
    });
    afterNextRender(() => {
      this.payments.checkNequiAvailability();
      this.http.get<EsimPlan[]>(`${environment.apiUrl}/esims/plans`).subscribe({
        next: plans => {
          this.plans.set(plans);
          // One plan: it's the one.
          if (plans.length === 1) this.form.controls.planId.setValue(plans[0].id);
        },
        error: () => this.plansFailed.set(true)
      });
    });
  }

  choose(kind: 'port' | 'new') {
    this.form.controls.kind.setValue(kind);
  }

  selectNequi() {
    this.method.set(PaymentMethod.NEQUI);
    if (!this.nequiPhone.value && this.kind() === 'port') this.nequiPhone.setValue(this.form.controls.portNumber.value);
  }

  errorOf(control: FormControl, invalid: string): string {
    return control.hasError('required') ? 'Este campo es obligatorio' : invalid;
  }

  pay() {
    const nequi = this.method() === PaymentMethod.NEQUI;
    this.form.markAllAsTouched();
    if (nequi) this.nequiPhone.markAsTouched();
    if (this.sending() || this.form.invalid || (nequi && this.nequiPhone.invalid)) {
      this.error.set(this.form.controls.compatible.invalid && this.form.valid === false && this.otherFieldsValid()
        ? 'Confirma que tu celular es compatible con eSIM.' : '');
      return;
    }

    const value = this.form.getRawValue();
    const body = {
      planId: value.planId,
      documentType: value.documentType,
      documentNumber: value.documentNumber,
      documentIssueDate: value.documentIssueDate,
      email: value.email.trim(),
      portNumber: value.kind === 'port' ? value.portNumber : null,
      city: this.askAddress() ? value.city : null,
      address: this.askAddress() ? value.address : null,
    };

    this.sending.set(true);
    this.error.set('');
    this.http.post<{ orderId: string; referenceCode: string; token: string }>(`${environment.apiUrl}/esims/purchases`, body).pipe(
      catchError((error: HttpErrorResponse) =>
        throwError(() => new Error(error.status === 400 || error.status === 503 ? error.error?.message : ''))),
      switchMap(({ orderId, referenceCode, token }) => {
        // The page that follows the eSIM, opened again after the payment (see PaymentResultComponent).
        try { sessionStorage.setItem(esimTokenKey(referenceCode), token); } catch { /* private mode */ }
        return this.payments.initiatePayment(orderId, {
          paymentMethodType: this.method(),
          ...(nequi ? { nequiPhone: this.nequiPhone.value } : {}),
        }).pipe(map(payment => ({ payment, token })));
      })
    ).subscribe({
      next: ({ payment, token }) => {
        if (payment.success && nequi) {
          void this.router.navigate(['/comprar-sim/esim', token], { queryParams: { nequi: 1 } });
        } else if (payment.success && payment.paymentLink) {
          this.document.defaultView?.location.assign(payment.paymentLink);
        } else {
          this.fail(nequi ? payment.message : '');
        }
      },
      error: (error: Error) => {
        if (error.message === ADDRESS_NEEDED) {
          this.askAddress.set(true);
          for (const control of [this.form.controls.city, this.form.controls.address]) {
            control.setValidators([Validators.required, Validators.minLength(3)]);
            control.updateValueAndValidity();
          }
        }
        this.fail(error.message);
      }
    });
  }

  private otherFieldsValid(): boolean {
    return Object.entries(this.form.controls).every(([name, control]) => name === 'compatible' || control.valid);
  }

  private fail(message: string) {
    this.error.set(message || 'No pudimos iniciar el pago. Intenta de nuevo en unos minutos.');
    this.sending.set(false);
  }
}
