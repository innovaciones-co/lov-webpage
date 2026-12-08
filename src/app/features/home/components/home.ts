import { Component, DestroyRef, afterNextRender, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Promo } from '../../../shared/components/promo/promo';
import { IntroPortability } from '../../intro-portability/intro-portability';
import { Intro } from '../../intro/intro';
import { PlansIntro } from '../../plans/components/plans-intro/plans-intro';
import { GetSim } from "../../get-sim/get-sim";

/** How long each banner stays before the carousel moves on. */
const SLIDE_MS = 7000;

@Component({
  selector: 'app-home',
  imports: [RouterLink, Promo, Intro, IntroPortability, PlansIntro, GetSim],
  templateUrl: './home.html',
  styleUrl: './home.scss',
})
export class Home {
  /** One entry per banner, in the same order as the slides in the template. */
  readonly captions = [
    { name: 'Telemedicina', text: 'Un beneficio de tu plan mensual LOV', cta: 'Conocer más', link: '/telemedicina' },
    { name: 'Pásate a LOV Mobile', text: 'Cámbiate a LOV en 4 pasos y conserva tu número', cta: 'Empezar', link: '/portabilidad' },
  ];
  readonly current = signal(0);

  private timer?: ReturnType<typeof setInterval>;
  private held = false;
  private autoplay = false;
  private touchX: number | null = null;

  constructor() {
    afterNextRender(() => {
      this.autoplay = !matchMedia('(prefers-reduced-motion: reduce)').matches;
      this.restart();
    });
    inject(DestroyRef).onDestroy(() => clearInterval(this.timer));
  }

  go(index: number): void {
    const count = this.captions.length;
    this.current.set((index + count) % count);
    this.restart();
  }

  next(): void { this.go(this.current() + 1); }
  prev(): void { this.go(this.current() - 1); }

  /** Pauses while the pointer or keyboard focus is on the banner. */
  hold(on: boolean): void { this.held = on; }

  touchStart(event: TouchEvent): void {
    this.touchX = event.touches[0]?.clientX ?? null;
  }

  touchEnd(event: TouchEvent): void {
    const endX = event.changedTouches[0]?.clientX;
    if (this.touchX === null || endX === undefined) return;
    const moved = endX - this.touchX;
    this.touchX = null;
    if (Math.abs(moved) > 40) moved < 0 ? this.next() : this.prev();
  }

  private restart(): void {
    clearInterval(this.timer);
    if (!this.autoplay) return;
    this.timer = setInterval(() => {
      if (!this.held && !document.hidden) {
        this.current.set((this.current() + 1) % this.captions.length);
      }
    }, SLIDE_MS);
  }
}
