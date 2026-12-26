import { Component, ElementRef, EventEmitter, HostListener, Input, OnChanges, Output, QueryList, SimpleChanges, ViewChildren } from '@angular/core';
import { CommonModule } from '@angular/common';
import { SeriesProgress } from '../../services/series-progress.service';

@Component({
  selector: 'app-continue-actions',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="action-backdrop" *ngIf="item" (click)="onBackdropClick()">
      <section class="action-sheet" role="dialog" aria-modal="true"
        [attr.aria-label]="item.name + ' seçenekleri'" (click)="$event.stopPropagation()">
        <header class="sheet-head">
          <img [src]="item.image || 'assets/poster.png'" [alt]="item.name" (error)="useFallback($event)">
          <div>
            <h3>{{ item.name }}</h3>
            <p>{{ item.season }}. Sezon · {{ item.episode }}. Bölüm</p>
          </div>
        </header>

        <div class="sheet-actions">
          <button #actionBtn type="button" class="sheet-btn primary" (click)="trigger('openDetail')">
            📺 Dizi Sayfasına Git
          </button>
          <button #actionBtn *ngIf="showResume" type="button" class="sheet-btn" (click)="trigger('resume')">
            ▶ Kaldığın Yerden Oynat
          </button>
          <button #actionBtn type="button" class="sheet-btn danger" (click)="trigger('remove')">
            🗑️ Listeden Kaldır
          </button>
          <button #actionBtn type="button" class="sheet-btn muted" (click)="trigger('close')">
            Vazgeç
          </button>
        </div>
      </section>
    </div>
  `,
  styles: [`
    .action-backdrop {
      position: fixed;
      inset: 0;
      z-index: 25000;
      display: grid;
      place-items: center;
      padding: 1rem;
      background: rgba(0, 0, 0, 0.74);
      backdrop-filter: blur(8px);
    }

    .action-sheet {
      width: min(380px, 100%);
      padding: 1.1rem;
      border-radius: 18px;
      background: var(--bg-surface, #15171e);
      border: 1px solid var(--border-subtle, rgba(255, 255, 255, 0.14));
      color: var(--text-primary, #f4f4f5);
      box-shadow: 0 18px 48px rgba(0, 0, 0, 0.65);
    }

    .sheet-head {
      display: flex;
      align-items: center;
      gap: 0.85rem;
      margin-bottom: 1rem;

      img {
        width: 48px;
        height: 68px;
        border-radius: 9px;
        object-fit: cover;
        flex-shrink: 0;
        background: #232632;
      }

      h3 {
        margin: 0 0 0.2rem;
        font-size: 1.02rem;
        font-weight: 800;
      }

      p {
        margin: 0;
        font-size: 0.84rem;
        color: var(--text-muted, #a1a1aa);
      }
    }

    .sheet-actions {
      display: flex;
      flex-direction: column;
      gap: 0.5rem;
    }

    .sheet-btn {
      width: 100%;
      min-height: 44px;
      padding: 0.7rem 0.95rem;
      border-radius: 11px;
      border: 1.5px solid var(--border-subtle, rgba(255, 255, 255, 0.12));
      background: rgba(255, 255, 255, 0.05);
      color: var(--text-primary, #f4f4f5);
      font: inherit;
      font-size: 0.92rem;
      font-weight: 700;
      text-align: left;
      cursor: pointer;
      transition: background 0.15s ease, border-color 0.15s ease;

      &:hover,
      &:focus {
        background: var(--bg-surface-hover, #1e212b);
        border-color: var(--focus-ring, #fff);
        outline: 2.5px solid var(--focus-ring, #fff);
        outline-offset: 2px;
        box-shadow: 0 0 18px rgba(229, 9, 20, 0.35);
      }

      &.primary {
        background: var(--primary-color, #e50914);
        border-color: var(--primary-color, #e50914);
        color: #fff;
      }

      &.danger {
        color: #fca5a5;
        border-color: rgba(239, 68, 68, 0.35);
        background: rgba(239, 68, 68, 0.12);
      }

      &.muted {
        color: var(--text-muted, #a1a1aa);
        text-align: center;
      }
    }

    @media (max-width: 640px) {
      .action-backdrop {
        align-items: end;
        padding: 0;
      }

      .action-sheet {
        width: 100%;
        border-radius: 20px 20px 0 0;
        padding-bottom: max(1.1rem, env(safe-area-inset-bottom));
      }
    }
  `]
})
export class ContinueActionsComponent implements OnChanges {
  @Input() item: SeriesProgress | null = null;
  @Input() showResume = true;
  @Output() resume = new EventEmitter<SeriesProgress>();
  @Output() openDetail = new EventEmitter<SeriesProgress>();
  @Output() remove = new EventEmitter<SeriesProgress>();
  @Output() close = new EventEmitter<void>();

  @ViewChildren('actionBtn') actionButtons!: QueryList<ElementRef<HTMLButtonElement>>;

  private waitKeyRelease = false;
  private ignorePointerUntil = 0;
  private releaseFallbackTimer?: number;

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['item']) {
      window.clearTimeout(this.releaseFallbackTimer);
      if (this.item) {
        this.waitKeyRelease = true;
        this.ignorePointerUntil = Date.now() + 250;
        this.releaseFallbackTimer = window.setTimeout(() => { this.waitKeyRelease = false; }, 600);
        setTimeout(() => this.actionButtons?.first?.nativeElement.focus());
      } else {
        this.waitKeyRelease = false;
        this.ignorePointerUntil = 0;
      }
    }
  }

  onBackdropClick(): void {
    if (Date.now() < this.ignorePointerUntil) return;
    this.close.emit();
  }

  trigger(action: 'resume' | 'openDetail' | 'remove' | 'close'): void {
    if (!this.item) return;
    if (action === 'close') {
      this.close.emit();
      return;
    }
    this[action].emit(this.item);
  }

  useFallback(event: Event): void {
    const img = event.target as HTMLImageElement;
    if (img.getAttribute('src') !== 'assets/poster.png') {
      img.src = 'assets/poster.png';
    }
  }

  @HostListener('window:keyup', ['$event'])
  handleKeyUp(event: KeyboardEvent): void {
    if (!this.item) return;
    if (event.key === 'Enter' || event.key === ' ') {
      if (this.waitKeyRelease) {
        event.preventDefault();
        event.stopPropagation();
        this.waitKeyRelease = false;
      }
    }
  }

  @HostListener('window:keydown', ['$event'])
  handleKey(event: KeyboardEvent): void {
    if (!this.item) return;

    if (event.key === 'Enter' || event.key === ' ') {
      if (event.repeat || this.waitKeyRelease) {
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      return;
    }

    if (event.key === 'Escape' || event.key === 'Backspace') {
      event.preventDefault();
      event.stopPropagation();
      this.close.emit();
      return;
    }

    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      event.stopPropagation();
      this.waitKeyRelease = false;
      const buttons = this.actionButtons?.toArray().map(ref => ref.nativeElement) || [];
      if (!buttons.length) return;
      const currentIndex = Math.max(0, buttons.indexOf(document.activeElement as HTMLButtonElement));
      const nextIndex = (currentIndex + (event.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length;
      buttons[nextIndex]?.focus();
    }
  }
}
