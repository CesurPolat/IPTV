import { Component } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { NgIconComponent, provideIcons } from '@ng-icons/core';
import { matHome, matMovie, matSearch, matSettings, matTv } from '@ng-icons/material-icons/baseline';

@Component({
  selector: 'app-mobile-nav',
  standalone: true,
  imports: [RouterLink, RouterLinkActive, NgIconComponent],
  providers: [provideIcons({ matHome, matTv, matMovie, matSearch, matSettings })],
  template: `
    <nav aria-label="Ana gezinme">
      @for (item of items; track item.label) {
        <a [routerLink]="item.path" routerLinkActive="active" ariaCurrentWhenActive="page">
          <ng-icon [name]="item.icon" size="1.35rem" aria-hidden="true"></ng-icon>
          {{ item.label }}
        </a>
      }
    </nav>
  `,
  styles: [`
    :host { display: none; }

    @media (max-width: 767px) {
      :host { display: block; }

      nav {
        position: fixed;
        inset: auto 0 0;
        z-index: 100;
        display: grid;
        grid-template-columns: repeat(5, minmax(0, 1fr));
        min-height: calc(var(--mobile-nav-height) + env(safe-area-inset-bottom, 0px));
        padding: 4px env(safe-area-inset-right, 0px) calc(4px + env(safe-area-inset-bottom, 0px)) env(safe-area-inset-left, 0px);
        background: var(--bg-surface);
        border-top: 1px solid var(--border-subtle);
      }

      a {
        display: grid;
        place-content: center;
        justify-items: center;
        gap: 3px;
        min-height: 44px;
        border-radius: 8px;
        color: var(--text-muted);
        font-size: .72rem;
        text-decoration: none;
      }

      a.active { color: var(--text-primary); background: var(--bg-surface-hover); }
      a.active ng-icon { color: #ff5d63; }
      a:focus-visible { outline: 2px solid var(--focus-ring); outline-offset: -2px; }
    }
  `]
})
export class MobileNavComponent {
  readonly items = [
    { label: 'Ana', path: '/home', icon: 'matHome' },
    { label: 'TV', path: '/tv/0', icon: 'matTv' },
    { label: 'Diziler', path: '/series', icon: 'matMovie' },
    { label: 'Ara', path: '/search', icon: 'matSearch' },
    { label: 'Ayarlar', path: '/settings', icon: 'matSettings' }
  ];
}
