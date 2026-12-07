import { Component, signal, output, inject, input, effect, computed, afterNextRender, DestroyRef } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormGroup, FormControl, Validators, ReactiveFormsModule, AbstractControl, ValidatorFn } from '@angular/forms';
import { Router } from '@angular/router';
import { PortabilityService } from '../../services/portability.service';
import { CheckboxComponent } from '../../../../shared/components/form-fields/checkbox/checkbox';
import { DatePickerComponent } from '../../../../shared/components/form-fields/date-picker/date-picker';
import { ErrorCard } from "../../../../shared/components/error-card/error-card";

export interface CustomerInformationData {
  nip: string;
  portinDate: string;
  fullName: string;
  documentType: string;
  documentID: string;
  documentIssueDate: string;
  address: string;
}

type DigitsField = 'nip' | 'documentID';

/** The platform's document issue date (yyyy-mm-dd, yyyy/mm/dd, dd/mm/yyyy or a full timestamp) as YYYY-MM-DD, or ''. */
export function isoDate(value: string | null | undefined): string {
  const text = String(value ?? '').trim();
  let match = text.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (match) return [match[1], match[2].padStart(2, '0'), match[3].padStart(2, '0')].join('-');
  match = text.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/);
  if (match) return [match[3], match[2].padStart(2, '0'), match[1].padStart(2, '0')].join('-');
  return '';
}

/** Tomorrow, as the form's YYYY-MM-DD value and a short label ("mañana, vie 6 nov"). */
function soonestPortinDate(): { iso: string; label: string } {
  const date = new Date();
  date.setDate(date.getDate() + 1);
  const iso = [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
  const day = date.toLocaleDateString('es-CO', { weekday: 'short', day: 'numeric', month: 'short' })
    .replace(/[.,]/g, '').replace(' de ', ' ');
  return { iso, label: `mañana, ${day}` };
}

@Component({
  selector: 'app-customer-information-form',
  imports: [
    ReactiveFormsModule,
    DatePickerComponent,
    CheckboxComponent,
    ErrorCard
  ],
  templateUrl: './customer-information-form.html',
  styleUrl: './customer-information-form.scss'
})
export class CustomerInformationFormComponent {
  private router = inject(Router);
  private portabilityService = inject(PortabilityService);

  donorData = input.required<any>();
  portabilityData = input.required<any>();
  // What the customer already typed or corrected (saved draft): wins over CYAN's data.
  initial = input<Partial<CustomerInformationData> | null>(null);
  // Every change, so the page keeps it if the customer goes back or reloads.
  draftChange = output<Partial<CustomerInformationData>>();

  isLoading = signal(false);
  submitError = signal<string>('');

  // Resending the NIP: seconds left before it can be asked again, and how the last try went.
  private static readonly RESEND_WAIT_SECONDS = 60;
  resendIn = signal(CustomerInformationFormComponent.RESEND_WAIT_SECONDS);
  isResending = signal(false);
  resendMessage = signal<{ ok: boolean; text: string } | null>(null);
  private resendTimer?: ReturnType<typeof setInterval>;

  readonly donorNumber = computed(() => {
    const number: string = this.donorData()?.donorNumber ?? '';
    return number.length === 10 ? `${number.slice(0, 3)} ${number.slice(3, 6)} ${number.slice(6)}` : number;
  });

  // Error messages map (only specific validations, required is automatic)
  errorMessages: Record<string, Record<string, string>> = {
    nip: {
      pattern: 'El NIP debe tener el formato correcto'
    },
    portinDate: {
      futureDate: 'Elige un día a partir de mañana'
    },
    documentIssueDate: {
      pastDate: 'La fecha debe ser anterior a hoy'
    },
    documentID: {
      pattern: 'El documento debe tener el formato correcto'
    },
    terms: {
      required: 'Debes aceptar para continuar'
    }
  };

  // Future date validator
  private futureDateValidator(): ValidatorFn {
    return (control: AbstractControl) => {
      if (!control.value) return null;

      // The date-picker component now handles the date format correctly
      const dateValue = control.value;
      const [year, month, day] = dateValue.split('-').map(Number);

      // Create dates in local timezone
      const selectedDate = new Date(year, month - 1, day);
      const today = new Date();
      today.setHours(0, 0, 0, 0);

      return selectedDate > today ? null : { futureDate: true };
    };
  }

  // Past date validator
  private pastDateValidator(): ValidatorFn {
    return (control: AbstractControl) => {
      if (!control.value) return null;

      // The date-picker component now handles the date format correctly
      const dateValue = control.value;
      const [year, month, day] = dateValue.split('-').map(Number);

      // Create dates in local timezone
      const selectedDate = new Date(year, month - 1, day);
      const today = new Date();
      today.setHours(0, 0, 0, 0);

      return selectedDate < today ? null : { pastDate: true };
    };
  }

  form = signal(
    new FormGroup({
      nip: new FormControl('', [Validators.required, Validators.pattern('^[0-9]{5}$')]),
      portinDate: new FormControl('', [Validators.required, this.futureDateValidator()]),
      fullName: new FormControl('', Validators.required),
      documentType: new FormControl('', Validators.required),
      documentID: new FormControl('', [Validators.required, Validators.pattern('^[0-9]{7,15}$')]),
      documentIssueDate: new FormControl('', [Validators.required, this.pastDateValidator()]),
      address: new FormControl('', Validators.required),
      terms: new FormControl(false, Validators.requiredTrue),
    })
  );

  private readonly values = toSignal(this.form().valueChanges, { initialValue: this.form().value });

  documentType = signal([
    { label: 'Cédula', value: 'ID' },
    { label: 'Cédula de extranjería', value: 'foreignID' },
  ]);

  formSubmit = output<CustomerInformationData>();

  private prefilled = false;

  // The earliest porting date the form accepts: tomorrow.
  readonly soonest = soonestPortinDate();
  portinChoice = signal<'soonest' | 'other'>('soonest');

  constructor() {
    // Fill once: with what the customer already typed, else with their data in CYAN. Always editable.
    effect(() => {
      const draft = this.initial();
      const customer = this.portabilityData()?.payload;
      if (this.prefilled) return;
      this.prefilled = true;

      if (draft) {
        this.form().patchValue(draft);
      } else if (customer) {
        const { document, address, givenName, familyName } = customer;
        // The issue date typed when the SIM was activated, if the platform gives it back.
        this.form().patchValue({
          documentIssueDate: isoDate(document?.issueDate),
          documentID: document?.id ?? '',
          documentType: document?.type ?? '',
          address: address?.line1 ?? '',
          fullName: [givenName, familyName].filter(Boolean).join(' '),
        });
      }

      // A date the customer picked earlier stays; none, or one already past, becomes the soonest.
      const date = this.form().controls.portinDate;
      if (date.value && date.valid && date.value !== this.soonest.iso) {
        this.portinChoice.set('other');
      } else {
        this.chooseSoonest();
      }
    });

    this.form().valueChanges.subscribe(() => {
      const { terms, ...data } = this.form().getRawValue();
      this.draftChange.emit(data as Partial<CustomerInformationData>);
    });

    // The first NIP was sent just before this step: give it a minute before offering another.
    // Browser only, so the server render doesn't wait on the timer.
    afterNextRender(() => this.startResendWait());
    inject(DestroyRef).onDestroy(() => clearInterval(this.resendTimer));
  }

  private startResendWait(): void {
    clearInterval(this.resendTimer);
    this.resendIn.set(CustomerInformationFormComponent.RESEND_WAIT_SECONDS);
    this.resendTimer = setInterval(() => {
      this.resendIn.update(seconds => Math.max(seconds - 1, 0));
      if (this.resendIn() === 0) clearInterval(this.resendTimer);
    }, 1000);
  }

  /**
   * Asks for a new NIP. Same call as step 2: when a NIP was already sent, the gateway uses
   * CYAN's "resend".
   */
  async resendNip(): Promise<void> {
    if (this.resendIn() > 0 || this.isResending()) return;
    this.isResending.set(true);
    this.resendMessage.set(null);

    try {
      await this.portabilityService.nipRequest(this.donorData(), this.portabilityData().lovNumber);
      // The old code may no longer work: clear it so they type the new one.
      this.form().controls.nip.setValue('');
      this.resendMessage.set({ ok: true, text: `Te enviamos un nuevo NIP al ${this.donorNumber()}.` });
    } catch (error: any) {
      const text = error?.status === 429
        ? 'Ya enviamos varios códigos a este número. Contacta al equipo de soporte para ayudarte.'
        : 'No pudimos reenviar el NIP. Intenta de nuevo en unos minutos.';
      this.resendMessage.set({ ok: false, text });
    } finally {
      this.isResending.set(false);
      this.startResendWait();
    }
  }

  chooseSoonest(): void {
    this.portinChoice.set('soonest');
    this.form().controls.portinDate.setValue(this.soonest.iso);
  }

  count(field: DigitsField): number {
    return (this.values()[field] ?? '').length;
  }

  // Digits only, cut to the field's length, as the customer types or pastes.
  onDigits(field: DigitsField, input: HTMLInputElement, max: number): void {
    const digits = input.value.replace(/[^0-9]/g, '').slice(0, max);
    input.value = digits;
    this.form().controls[field].setValue(digits);
  }

  showError(field: keyof CustomerInformationData): boolean {
    const control = this.form().controls[field];
    return control.invalid && control.touched;
  }

  // Get error message for a specific field
  getFieldErrorMessage(fieldName: string): string {
    const control = this.form().get(fieldName);
    if (!control?.errors || !control.touched) return '';

    const firstError = Object.keys(control.errors)[0];

    // Use field-specific message when there is one
    const specific = this.errorMessages[fieldName]?.[firstError];
    if (specific) return specific;
    if (firstError === 'required') return 'Este campo es obligatorio';
    return 'Error de validación';
  }

  async onSubmit(): Promise<void> {
    this.form().markAllAsTouched();
    if (!this.form().valid) return;

    this.isLoading.set(true);
    this.submitError.set('');
    const data = this.form().value as CustomerInformationData;

    try {
      await this.portabilityService.submitPortability(data, this.donorData(), this.portabilityData());
      // So they can check it later with the number they're bringing and their document.
      this.portabilityService.recordPortability(data, this.donorData(), this.portabilityData());

      this.formSubmit.emit(data);
      await this.router.navigate(['/portabilidad/exitoso']);
    } catch (error: any) {
      const errorMessage = error?.error?.message ||
        'Error al procesar la solicitud de portabilidad. Por favor, inténtelo de nuevo más tarde o contacte con soporte para más información.';
      this.submitError.set(errorMessage);
      console.error('Error submitting portability request:', error);
    } finally {
      this.isLoading.set(false);
    }
  }

}
