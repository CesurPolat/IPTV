import { AfterViewInit, ChangeDetectorRef, Component, DestroyRef, ElementRef, HostListener, OnDestroy, OnInit, QueryList, ViewChild, ViewChildren, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { DecimalPipe } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { NgIconComponent, provideIcons } from '@ng-icons/core';
import { matArrowBack, matClose, matMic, matPlayArrow, matSearch } from '@ng-icons/material-icons/baseline';
import { NavigationService } from '../../services/navigation.service';
import { MetadataDetail, MetadataSearchItem, MetadataService } from '../../services/metadata.service';
import { NotificationService } from '../../services/notification.service';
import { ShortizleTitle, TvChannelsService } from '../../services/tv-channels.service';
import { isTvMode } from '../../services/tv-mode';
import { VoiceSearchService } from '../../services/voice-search.service';

@Component({
  selector: 'app-search',
  standalone: true,
  imports: [FormsModule, RouterLink, NgIconComponent, DecimalPipe],
  providers: [VoiceSearchService, provideIcons({ matArrowBack, matClose, matMic, matPlayArrow, matSearch })],
  templateUrl: './search.component.html',
  styleUrl: './search.component.scss'
})
export class SearchComponent implements OnInit, AfterViewInit, OnDestroy {
  @ViewChild('searchField', { static: true }) private searchField!: ElementRef<HTMLInputElement>;
  @ViewChild('searchBar', { static: true }) private searchBar!: ElementRef<HTMLElement>;
  @ViewChild('detailDialog', { static: true }) private detailDialog!: ElementRef<HTMLDialogElement>;
  @ViewChild('detailClose', { static: true }) private detailClose!: ElementRef<HTMLButtonElement>;
  @ViewChildren('shortCard') private shortCards!: QueryList<ElementRef<HTMLElement>>;
  @ViewChildren('tmdbCard') private tmdbCards!: QueryList<ElementRef<HTMLElement>>;

  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly channelsService = inject(TvChannelsService);
  private readonly metadata = inject(MetadataService);
  private readonly changeDetector = inject(ChangeDetectorRef);
  private readonly navigation = inject(NavigationService);
  private readonly notifications = inject(NotificationService);
  private readonly destroyRef = inject(DestroyRef);
  readonly voiceSearch = inject(VoiceSearchService);

  query = '';
  searchInput = '';
  tmdbLayout: 'grid' | 'list' = 'grid';
  shortResults: ShortizleTitle[] = [];
  tmdbResults: MetadataSearchItem[] = [];
  shortsLoading = false;
  tmdbLoading = false;
  tmdbConfigured?: boolean;
  tmdbSearchFailed = false;
  selectedItem?: MetadataSearchItem;
  detail?: MetadataDetail;
  detailLoading = false;
  detailError = false;
  private detailTrigger?: HTMLElement;
  private readonly detailCache = new Map<string, MetadataDetail>();
  private searchTimer?: number;
  private searchVersion = 0;
  private detailVersion = 0;

  ngOnInit(): void {
    this.tmdbLayout = this.readTmdbLayout();
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(params => {
      const query = params.get('q')?.trim() ?? '';
      if (query === this.query) return;

      this.closeDetail();
      this.query = query;
      this.searchInput = this.query;
      this.shortResults = [];
      this.tmdbResults = [];
      this.tmdbConfigured = undefined;
      this.tmdbSearchFailed = false;
      this.searchVersion++;
      this.shortsLoading = false;
      this.tmdbLoading = false;
      if (this.query) {
        this.performSearch(this.query);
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
    this.detailVersion++;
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

  async openDetail(item: MetadataSearchItem, trigger: HTMLElement): Promise<void> {
    const version = ++this.detailVersion;
    const cacheKey = `${item.mediaType}:${item.id}`;
    const cached = this.detailCache.get(cacheKey);
    this.detailTrigger = trigger;
    this.selectedItem = item;
    this.detail = cached;
    this.detailError = false;
    this.detailLoading = !cached;
    this.changeDetector.detectChanges();
    const dialog = this.detailDialog.nativeElement;
    if (!dialog.open) dialog.showModal();
    this.detailClose.nativeElement.focus();
    if (cached) return;

    try {
      const detail = await this.metadata.getDetail(item.mediaType, item.id);
      if (version !== this.detailVersion) return;
      this.detail = detail;
      this.detailCache.set(cacheKey, detail);
    } catch {
      if (version === this.detailVersion) this.detailError = true;
    } finally {
      if (version === this.detailVersion) this.detailLoading = false;
    }
  }

  dismissDetail(event: Event): void {
    event.preventDefault();
    this.closeDetail();
  }

  closeDetail(): void {
    if (!this.selectedItem) return;
    this.detailVersion++;
    this.detailDialog.nativeElement.close();
    this.selectedItem = undefined;
    this.detailTrigger?.focus({ preventScroll: true });
    this.detailTrigger = undefined;
  }

  scrollShelf(shelf: HTMLElement, direction: -1 | 1): void {
    const amount = Math.max(shelf.clientWidth * 0.78, 280);
    shelf.scrollBy({ left: direction * amount, behavior: 'smooth' });
  }

  @HostListener('window:keydown', ['$event'])
  handleKeyboardEvent(event: KeyboardEvent): void {
    if (event.defaultPrevented || event.isComposing) return;

    if (this.detailDialog.nativeElement.open) {
      if (event.key === 'Escape' || event.key === 'Backspace') this.dismissDetail(event);
      else if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.key)) {
        const controls = Array.from(this.detailDialog.nativeElement.querySelectorAll<HTMLElement>('button, a[href]'));
        const index = controls.indexOf(document.activeElement as HTMLElement);
        const backward = event.key === 'ArrowUp' || event.key === 'ArrowLeft';
        this.moveFocus(event, controls[index + (backward ? -1 : 1)]);
      }
      return;
    }

    const focused = document.activeElement as HTMLElement | null;
    const field = this.searchField.nativeElement;
    if (event.key === 'Escape' && focused === field) {
      event.preventDefault();
      field.blur();
      return;
    }
    const emptySearchField = focused === field && this.searchInput.length === 0 && !event.repeat;
    if (event.key === 'Backspace' && (emptySearchField || !focused?.matches('input, textarea, [contenteditable="true"]'))) {
      event.preventDefault();
      void this.router.navigate(['/home']);
      return;
    }

    const shorts = this.shortCards.map(card => card.nativeElement);
    const tmdbs = this.tmdbCards.map(card => card.nativeElement);
    const firstCard = shorts[0] ?? tmdbs[0];
    const toolbar = this.searchBar.nativeElement;

    if (focused && toolbar.contains(focused)) {
      if (event.key === 'ArrowDown') this.moveFocus(event, firstCard);
      if (focused !== field && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
        const controls = Array.from(toolbar.querySelectorAll<HTMLElement>('a, input, button'));
        this.moveFocus(event, controls[controls.indexOf(focused) + (event.key === 'ArrowLeft' ? -1 : 1)]);
      }
      return;
    }

    const shortIndex = shorts.indexOf(focused as HTMLElement);
    if (shortIndex >= 0) {
      switch (event.key) {
        case 'ArrowUp': this.moveFocus(event, field); break;
        case 'ArrowDown': this.moveFocus(event, tmdbs[0]); break;
        case 'ArrowLeft': this.moveFocus(event, shorts[shortIndex - 1]); break;
        case 'ArrowRight': this.moveFocus(event, shorts[shortIndex + 1]); break;
      }
      return;
    }

    const tmdbIndex = tmdbs.indexOf(focused as HTMLElement);
    if (tmdbIndex < 0) {
      if (focused !== document.body) return;
      if (event.key === 'ArrowUp') this.moveFocus(event, field);
      if (event.key === 'ArrowDown') this.moveFocus(event, firstCard ?? field);
      return;
    }

    const firstTop = tmdbs[0].offsetTop;
    const nextRow = tmdbs.findIndex(card => card.offsetTop !== firstTop);
    const columns = nextRow < 0 ? tmdbs.length : nextRow;

    switch (event.key) {
      case 'ArrowUp':
        this.moveFocus(event, tmdbIndex < columns ? (shorts[0] ?? field) : tmdbs[tmdbIndex - columns]);
        break;
      case 'ArrowDown':
        this.moveFocus(event, tmdbs[tmdbIndex + columns]);
        break;
      case 'ArrowLeft':
        this.moveFocus(event, tmdbs[tmdbIndex - 1]);
        break;
      case 'ArrowRight':
        this.moveFocus(event, tmdbs[tmdbIndex + 1]);
        break;
    }
  }

  useFallbackPoster(event: Event): void {
    const image = event.target as HTMLImageElement;
    if (image.getAttribute('src') !== 'assets/poster.png') image.src = 'assets/poster.png';
  }

  private readTmdbLayout(): 'grid' | 'list' {
    try {
      return localStorage.getItem('searchTmdbLayout') === 'list' ? 'list' : 'grid';
    } catch {
      return 'grid';
    }
  }

  private moveFocus(event: KeyboardEvent, target?: HTMLElement): void {
    if (!target) return;
    event.preventDefault();
    target.focus({ preventScroll: true });
    target.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
  }

  private performSearch(query: string): void {
    const version = this.searchVersion;
    this.shortsLoading = true;
    this.tmdbLoading = true;
    this.tmdbSearchFailed = false;

    void this.channelsService.searchShortizle({
      q: query, genres: [], platform: '', kind: 'dublaj', sort: 'popular', view: 'grid', page: 1
    }).then(
      response => {
        if (version !== this.searchVersion) return;
        this.shortResults = response.items;
        this.shortsLoading = false;
      },
      () => {
        if (version !== this.searchVersion) return;
        this.shortsLoading = false;
        this.notifications.showError('Kısa dizi araması tamamlanamadı.');
      }
    );

    void this.metadata.search(query).then(
      response => {
        if (version !== this.searchVersion) return;
        this.tmdbConfigured = response.configured;
        this.tmdbResults = response.items;
        this.tmdbLoading = false;
      },
      () => {
        if (version !== this.searchVersion) return;
        this.tmdbSearchFailed = true;
        this.tmdbLoading = false;
      }
    );
  }
}
