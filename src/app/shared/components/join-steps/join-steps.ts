import { Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';

/**
 * The three steps to join LOV, in order, with the one this page is for highlighted. The others
 * are links. Same steps as "Quiero ser LOV" in the menu.
 */
@Component({
  selector: 'app-join-steps',
  imports: [RouterLink],
  templateUrl: './join-steps.html',
  styleUrl: './join-steps.scss'
})
export class JoinSteps {
  current = input.required<number>();

  readonly steps: { n: number; label: string; route: string; fragment?: string }[] = [
    { n: 1, label: 'Adquiere tu SIM', route: '/', fragment: 'get-sim' },
    { n: 2, label: 'Actívala', route: '/activar-sim' },
    { n: 3, label: 'Trae tu número', route: '/portabilidad' },
  ];
}
