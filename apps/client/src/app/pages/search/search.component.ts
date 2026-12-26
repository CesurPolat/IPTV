import { AfterViewInit, Component, DestroyRef, ElementRef, HostListener, OnDestroy, OnInit, QueryList, ViewChild, ViewChildren, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { NgIconComponent, provideIcons } from '@ng-icons/core';
import { matArrowBack, matClose, matMic, matPlayArrow, matSearch } from '@ng-icons/material-icons/baseline';
import { NavigationService } from '../../services/navigation.service';
import { NotificationService } from '../../services/notification.service';
import { Channel, TvChannelsService } from '../../services/tv-channels.service';
import { isTvMode } from '../../services/tv-mode';
import { VoiceSearchService } from '../../services/voice-search.service';

@Component({
  selector: 'app-search',
  standalone: true,
  imports: [FormsModule, RouterLink, NgIconComponent],
  providers: [VoiceSearchService, provideIcons({ matArrowBack, matClose, matMic, matPlayArrow, matSearch })],
  templateUrl: './search.component.html',
  styleUrl: './search.component.scss'
})
export class SearchComponent implements OnInit, AfterViewInit, OnDestroy {
  @ViewChild('searchField', { static: true }) private searchField!: ElementRef<HTMLInputElement>;
  @ViewChild('searchBar', { static: true }) private searchBar!: ElementRef<HTMLElement>;
  @ViewChildren('resultCard') private resultCards!: QueryList<ElementRef<HTMLAnchorElement>>;

  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly channelsService = inject(TvChannelsService);
  private readonly navigation = inject(NavigationService);
  private readonly notifications = inject(NotificationService);
  private readonly destroyRef = inject(DestroyRef);
  readonly voiceSearch = inject(VoiceSearchService);

  query = '';
  searchInput = '';
  results: Channel[] = [];
  isLoading = false;
  private searchTimer?: number;
  private searchVersion = 0;

  ngOnInit(): void {
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(params => {
      this.query = params.get('q')?.trim() ?? '';
      this.searchInput = this.query;
      this.results = [];
      if (this.query) {
        void this.performSearch(this.query);
      } else {
        this.searchVersion++;
        this.isLoading = false;
      }
    });
  }

  ngAfterViewInit(): void {
    if (this.navigation.getSearchSelected() || isTvMode() || window.innerWidth >= 768) {
      this.searchField.nativeElement.focus({ preventScroll: true });
    }
  }

  ngOnDestroy(): void {
    window.clearTimeout(this.searchTimer);
    this.searchVersion++;
    this.navigation.setSearchSelected(false);
  }

  queueSearch(): void {
    window.clearTimeout(this.searchTimer);
    this.searchTimer = window.setTimeout(() => this.submitSearch(), 300);
  }

  submitSearch(): void {
    window.clearTimeout(this.searchTimer);
    const query = this.searchInput.trim();
    if (query === this.query) return;

    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: query ? { q: query } : {},
      replaceUrl: true
    });
  }

  clearSearch(): void {
    this.searchInput = '';
    this.submitSearch();
    this.searchField.nativeElement.focus();
  }

  startVoiceSearch(): void {
    this.voiceSearch.start(transcript => {
      this.searchInput = transcript;
      this.submitSearch();
    });
  }

  @HostListener('window:keydown', ['$event'])
  handleKeyboardEvent(event: KeyboardEvent): void {
    if (event.defaultPrevented || event.isComposing) return;

    const focused = document.activeElement as HTMLElement | null;
    const field = this.searchField.nativeElement;
    if (event.key === 'Escape' && focused === field) {
      event.preventDefault();
      field.blur();
      return;
    }
    if (event.key === 'Backspace' && !focused?.matches('input, textarea, [contenteditable="true"]')) {
      event.preventDefault();
      void this.router.navigate(['/home']);
      return;
    }

    const cards = this.resultCards.map(card => card.nativeElement);
    const index = cards.findIndex(card => card === focused);
    const toolbar = this.searchBar.nativeElement;

    if (focused && toolbar.contains(focused)) {
      if (event.key === 'ArrowDown') this.moveFocus(event, cards[0]);
      if (focused !== field && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
        const controls = Array.from(toolbar.querySelectorAll<HTMLElement>('a, input, button'));
        this.moveFocus(event, controls[controls.indexOf(focused) + (event.key === 'ArrowLeft' ? -1 : 1)]);
      }
      return;
    }
    if (index < 0) {
      if (focused !== document.body) return;
      if (event.key === 'ArrowUp') this.moveFocus(event, field);
      if (event.key === 'ArrowDown') this.moveFocus(event, cards[0] ?? field);
      return;
    }

    const firstTop = cards[0].offsetTop;
    const nextRow = cards.findIndex(card => card.offsetTop !== firstTop);
    const columns = nextRow < 0 ? cards.length : nextRow;

    switch (event.key) {
      case 'ArrowUp':
        this.moveFocus(event, index < columns ? field : cards[index - columns]);
        break;
      case 'ArrowDown':
        this.moveFocus(event, cards[index + columns]);
        break;
      case 'ArrowLeft':
        this.moveFocus(event, cards[index - 1]);
        break;
      case 'ArrowRight':
        this.moveFocus(event, cards[index + 1]);
        break;
    }
  }

  useFallbackPoster(event: Event): void {
    const image = event.target as HTMLImageElement;
    if (image.getAttribute('src') !== 'assets/poster.png') image.src = 'assets/poster.png';
  }

  private moveFocus(event: KeyboardEvent, target?: HTMLElement): void {
    if (!target) return;
    event.preventDefault();
    target.focus({ preventScroll: true });
    target.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
  }

  private async performSearch(query: string): Promise<void> {
    const version = ++this.searchVersion;
    this.isLoading = true;
    try {
      const results = await this.channelsService.searchContent(query);
      if (version === this.searchVersion) this.results = results;
    } catch {
      if (version === this.searchVersion) this.notifications.showError('Arama tamamlanamadı.');
    } finally {
      if (version === this.searchVersion) this.isLoading = false;
    }
  }
}
