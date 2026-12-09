import { Component, computed, effect, inject, input, output, signal } from '@angular/core';
import { Observable, catchError, map, throwError } from 'rxjs';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ErrorCard } from '../../../../shared/components/error-card/error-card';
import { ActivateSimService } from '../../services/activate-sim.service';

export interface IccidValidationFormData {
  iccid: string;
  puk: string;
}

// A LOV SIM serial (ICCID) starts with 13 fixed digits; the customer only types the last 6.
// eSIMs have 30 where physical SIMs have 77 (LOV changed it so iPhones work, a network thing),
// so both starts are tried; the PUK makes sure only the customer's own SIM matches.
export const ICCID_PREFIXES = ['8957777200231', '8957730200231'];
// How the fixed part is shown: the two digits that differ are left out.
export const ICCID_PREFIX_SHOWN = '89577··200231';
const SUFFIX_LENGTH = 6;
const PUK_LENGTH = 8;

@Component({
  selector: 'app-iccid-validation-form',
  standalone: true,
  imports: [ReactiveFormsModule, ErrorCard],
  templateUrl: './iccid-validation-form.html',
  styleUrl: './iccid-validation-form.scss'
})
export class IccidValidationForm {

  private activateSimService = inject(ActivateSimService);

  readonly prefix = ICCID_PREFIX_SHOWN;
  readonly prefixLength = ICCID_PREFIXES[0].length;
  readonly suffixLength = SUFFIX_LENGTH;
  readonly pukLength = PUK_LENGTH;

  hideButton = input(false);
  isLoading = signal(false);
  formSubmit = output<IccidValidationFormData>();

  validationError = signal<string>('');

  // The fixed prefix isn't part of the form, so it can't be deleted or edited.
  form = signal(
    new FormGroup({
      suffix: new FormControl('', [Validators.required, Validators.pattern(`^[0-9]{${SUFFIX_LENGTH}}$`)]),
      puk: new FormControl('', [Validators.required, Validators.pattern(`^[0-9]{${PUK_LENGTH}}$`)]),
    })
  );

  private readonly values = toSignal(this.form().valueChanges, { initialValue: this.form().value });
  readonly suffixCount = computed(() => (this.values().suffix ?? '').length);
  readonly pukCount = computed(() => (this.values().puk ?? '').length);

  constructor() {
    effect(() => {
      if (this.hideButton()) {
        this.form().disable();
      } else {
        this.form().enable();
      }
    });
  }

  // Digits only, cut to the field's length, as the customer types or pastes.
  onDigits(control: 'suffix' | 'puk', input: HTMLInputElement, max: number): void {
    let digits = input.value.replace(/[^0-9]/g, '');
    // Pasting the whole serial (SIM or eSIM): keep what comes after the fixed part.
    const start = ICCID_PREFIXES.find(prefix => digits.startsWith(prefix));
    if (control === 'suffix' && start && digits.length > max) {
      digits = digits.slice(start.length);
    }
    digits = digits.slice(0, max);
    // Written back to the field too: a typed letter wouldn't change the model, so it would stay visible.
    input.value = digits;
    this.form().controls[control].setValue(digits);
  }

  showError(control: 'suffix' | 'puk'): boolean {
    const field = this.form().controls[control];
    return field.invalid && field.touched;
  }

  // The SIM's serial with each fixed start in turn (SIM, then eSIM). If none matches, the
  // error from the first one, the usual SIM.
  private validateAnyPrefix(suffix: string, puk: string, index = 0): Observable<{ iccid: string; response: any }> {
    const iccid = ICCID_PREFIXES[index] + suffix;
    return this.activateSimService.validateIccid(iccid, puk).pipe(
      map(response => ({ iccid, response })),
      catchError(error => index + 1 < ICCID_PREFIXES.length
        ? this.validateAnyPrefix(suffix, puk, index + 1).pipe(catchError(() => throwError(() => error)))
        : throwError(() => error))
    );
  }

  onSubmit(): void {
    this.form().markAllAsTouched();
    if (this.form().invalid) return;

    const suffix = this.form().value.suffix ?? '';
    const puk = this.form().value.puk ?? '';
    this.isLoading.set(true);
    this.validationError.set('');

    this.validateAnyPrefix(suffix, puk).subscribe({
      next: ({ iccid, response }) => {
        this.isLoading.set(false);
        if (response?.payload?.subscriptions?.[0]?.state === 'INSTALLED') {
          this.activateSimService.setIccidValidationData(response);
          this.formSubmit.emit({ iccid, puk });
        } else {
          this.validationError.set('Parece que esta SIM ya ha sido activada. Por favor verifica el serial y el código PUK de tu SIM. Si tienes dudas, contáctanos.');
        }
      },
      error: (error) => {
        this.isLoading.set(false);
        this.validationError.set(error?.error?.message ||
          'Los datos ingresados no son válidos. Por favor verifica el serial y el código PUK de tu SIM.');
      }
    });
  }
}
