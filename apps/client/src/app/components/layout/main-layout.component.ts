import { Component, HostListener } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { isTvMode } from '../../services/tv-mode';
import { MobileNavComponent } from '../mobile-nav/mobile-nav.component';

@Component({
  selector: 'app-main-layout',
  standalone: true,
  imports: [RouterOutlet, MobileNavComponent],
  template: `
    <div class="layout-wrapper" [class.tv-mode]="tvMode">
      <main class="content">
        <router-outlet></router-outlet>
      </main>
      @if (!tvMode) {
        <app-mobile-nav></app-mobile-nav>
      }
    </div>
  `,
  styles: [`
    .layout-wrapper {
      --mobile-nav-height: 60px;
      min-height: 100vh;
      padding-bottom: clamp(2.5rem, 5vh, 4rem);
      background: var(--bg-base);
      color: var(--text-primary);
    }

    @media (max-width: 767px) {
      .layout-wrapper:not(.tv-mode) {
        padding-bottom: calc(var(--mobile-nav-height) + 1.5rem + env(safe-area-inset-bottom, 0px));
      }
    }
  `]
})
export class MainLayoutComponent {
  tvMode = isTvMode();

  @HostListener('window:resize')
  updateTvMode(): void {
    this.tvMode = isTvMode();
  }
}
