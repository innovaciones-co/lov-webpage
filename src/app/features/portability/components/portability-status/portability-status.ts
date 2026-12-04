import { CommonModule, DOCUMENT } from '@angular/common';
import { Component, computed, inject, output, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ApiResponse } from '../../../../core/models/api-response.model';
import { NavigationTabsComponent } from '../../../../shared/components/navigation-tabs/navigation-tabs';
import { ErrorCard } from '../../../../shared/components/error-card/error-card';
import { getPortabilityErrorMessage } from '../../../../core/constants/portability-error-codes';
import { getPortabilityStateMessage } from '../../../../core/constants/portability-status-codes';
import { PortabilityStatusPayload } from '../../models/portability.models';
import { PortabilityService } from '../../services/portability.service';

export interface PortabilityStatusComponentData {
  number: string;
  documentId: string;
}

export interface StatusDisplay {
  status: string;
  message: string;
  /** Why it was rejected, one line per reason. */
  reasons: string[];
  tone: 'progress' | 'done' | 'failed' | 'none';
  icon: string;
  date?: string;
}

type Field = 'number' | 'documentId';

const DONE_STATES = ['PortSuccessful'];
const FAILED_STATES = ['PortFailed', 'PortInAbdRejected'];

@Component({
  selector: 'app-portability-status',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, ErrorCard],
  templateUrl: './portability-status.html',
  styleUrl: './portability-status.scss'
})
export class PortabilityStatusComponent {
  portabilityService = inject(PortabilityService);
  private readonly tabs = inject(NavigationTabsComponent, { optional: true });
  private readonly document = inject(DOCUMENT);

  formSubmit = output<PortabilityStatusComponentData>();
  isLoading = signal(false);
  validationError = signal<string>('');
  portabilityStatus = signal<PortabilityStatusPayload | null>(null);
  hasSearched = signal(false);

  form = signal(
    new FormGroup({
      number: new FormControl('', [Validators.required, Validators.pattern('^3[0-9]{9}$')]),
      documentId: new FormControl('', [Validators.required, Validators.pattern('^[0-9]{5,15}$')]),
    })
  );

  private readonly values = toSignal(this.form().valueChanges, { initialValue: this.form().value });

  count(field: Field): number {
    return (this.values()[field] ?? '').length;
  }

  // Digits only, cut to the field's length, as the customer types or pastes (a pasted 57 is dropped).
  onDigits(field: Field, input: HTMLInputElement, max: number): void {
    let digits = input.value.replace(/[^0-9]/g, '');
    if (field === 'number' && digits.length > max && digits.startsWith('57')) digits = digits.slice(2);
    digits = digits.slice(0, max);
    input.value = digits;
    this.form().controls[field].setValue(digits);
  }

  showError(field: Field): boolean {
    const control = this.form().controls[field];
    return control.invalid && control.touched;
  }

  statusDisplay = computed<StatusDisplay | null>(() => {
    const status = this.portabilityStatus();

    if (!status) return null;

    if (!status.state) {
      return {
        status: 'Sin portabilidad en proceso',
        message: 'No hay ninguna portabilidad en proceso para ese número.',
        reasons: [],
        tone: 'none',
        icon: 'info'
      };
    }

    const done = DONE_STATES.includes(status.state);
    const failed = FAILED_STATES.includes(status.state);
    return {
      status: getPortabilityStateMessage(status.state) || 'Estado desconocido',
      message: '',
      reasons: done ? [] : this.reasonsOf(status.errorMessage, failed),
      tone: done ? 'done' : failed ? 'failed' : 'progress',
      icon: done ? 'check_circle' : failed ? 'error' : 'sync',
      date: status.portingDate
    };
  });

  /**
   * CYAN sends the rejection codes in different shapes (a code, a JSON list, inside a text):
   * whatever known code is in there is explained.
   */
  private reasonsOf(errorMessage: string | undefined, failed: boolean): string[] {
    const codes = errorMessage?.match(/(?:REC\d{2}(?:ABD|PRT)|ERROR|ERRSOAP)\d+/g) ?? [];
    const reasons = [...new Set(codes)].map(code => getPortabilityErrorMessage(code) ?? `Código ${code}`);
    return reasons.length || !failed ? reasons : ['El operador no informó el motivo. Escríbenos por WhatsApp y lo revisamos contigo.'];
  }

  /** Back to the request form, in the other tab. */
  requestAgain(): void {
    this.tabs?.selectTab('new-portability');
    this.document.querySelector('app-navigation-tabs')?.scrollIntoView({ behavior: 'smooth' });
  }

  onSubmit(): void {
    this.form().markAllAsTouched();
    if (this.form().invalid) return;

    const { number, documentId } = this.form().value as PortabilityStatusComponentData;
    this.isLoading.set(true);
    this.validationError.set('');
    this.portabilityStatus.set(null);
    this.hasSearched.set(false);

    this.portabilityService.checkPortabilityStatus(number, documentId).subscribe({
      next: (response: ApiResponse<PortabilityStatusPayload>) => {
        this.isLoading.set(false);
        this.hasSearched.set(true);
        this.portabilityStatus.set(response?.payload ?? {});
        this.formSubmit.emit({ number, documentId });
      },
      error: (error: { status?: number; error?: { message?: string } }) => {
        console.error('Error checking portability status:', error);
        this.isLoading.set(false);
        this.hasSearched.set(true);
        this.validationError.set(error?.status === 404
          ? 'No encontramos una portabilidad con ese número y cédula. Revisa los datos e intenta de nuevo.'
          : error?.error?.message || 'No pudimos consultar el estado en este momento. Intenta de nuevo en unos minutos.');
      }
    });
  }

}
