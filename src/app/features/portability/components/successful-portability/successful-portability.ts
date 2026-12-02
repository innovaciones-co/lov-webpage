import { Component } from '@angular/core';
import { SuccessfulProcessComponent } from '../../../../shared/components/successful-process/successful-process';

@Component({
  selector: 'app-successful-portability',
  imports: [SuccessfulProcessComponent],
  templateUrl: './successful-portability.html',
  styleUrl: './successful-portability.scss'
})
export class SuccessfulPortability {
  icon = '/email.png';
  title = '¡Tu portabilidad a LOV está en proceso de aceptación de tu operador actual!';
}
