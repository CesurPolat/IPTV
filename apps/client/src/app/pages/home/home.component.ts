import { AfterViewInit, Component, DestroyRef, ElementRef, HostListener, OnDestroy, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { NgIconComponent, provideIcons } from '@ng-icons/core';
import { matArrowForward, matMic, matMovie, matRadio, matSearch, matSettings, matTv } from '@ng-icons/material-icons/baseline';
import { environment } from '../../../environments/environment';
import { NotificationService } from '../../services/notification.service';
import { SeriesProgress, SeriesProgressService } from '../../services/series-progress.service';
import { Channel, ShortizleCollection, TvChannelsService } from '../../services/tv-channels.service';
import { isTvMode } from '../../services/tv-mode';
import { VoiceSearchService } from '../../services/voice-search.service';
import { ContinueActionsComponent } from '../../components/continue-actions/continue-actions.component';

type ArrowKey = 'ArrowUp' | 'ArrowDown' | 'ArrowLeft' | 'ArrowRight';

const bentoNeighbors: Record<string, Partial<Record<ArrowKey, string>>> = {
  search: { ArrowRight: 'voice', ArrowDown: 'tv' },
  voice: { ArrowLeft: 'search', ArrowDown: 'series' },
  tv: { ArrowUp: 'search', ArrowRight: 'series' },
  series: { ArrowUp: 'search', ArrowLeft: 'tv', ArrowDown: 'radio' },
  radio: { ArrowUp: 'series', ArrowLeft: 'tv', ArrowRight: 'settings' },
  settings: { ArrowUp: 'series', ArrowLeft: 'radio' }
};

@Component({
  selector: 'app-home',
  standalone: true,
  imports: [RouterLink, NgIconComponent, ContinueActionsComponent],
  providers: [
    VoiceSearchService,
    provideIcons({ matArrowForward, matMic, matMovie, matRadio, matSearch, matSettings, matTv })
  ],
  templateUrl: './home.component.html',
  styleUrl: './home.component.scss'
})
export class HomeComponent implements OnInit, AfterViewInit, OnDestroy {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly router = inject(Router);
  private readonly channelsService = inject(TvChannelsService);
  private readonly progressService = inject(SeriesProgressService);
  private readonly notifications = inject(NotificationService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly lastShelfCard = new WeakMap<HTMLElement, HTMLElement>();
  readonly voiceSearch = inject(VoiceSearchService);
  readonly appVersion = environment.version;

  channels: Channel[] = [];
  quickChannels: Channel[] = [];
  continueWatching: SeriesProgress[] = [];
  collections: ShortizleCollection[] = [];
  activeContinueMenu: SeriesProgress | null = null;
  tvMode = false;
  clock = '';
  private clockTimer?: number;
  private destroyed = false;
  private longPressTimer?: number;
  private suppressNextContinueClick = false;
  private keyboardLongPressItem: SeriesProgress | null = null;
  private keyboardLongPressTriggered = false;

  get firstChannel(): Channel | undefined {
    return this.channels[0];
  }

  ngOnInit(): void {
    this.updateTvMode();
    this.continueWatching = this.progressService.list();
    void this.loadCollections();
    this.channelsService.loadChannels().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: channels => {
        this.channels = channels.filter(channel => channel.category === 'TVChannel');
        this.quickChannels = this.channels.slice(0, 8);
      },
      error: () => this.notifications.showError('Canlı TV kanalları yüklenemedi.')
    });
  }

  ngAfterViewInit(): void {
    this.homeControl('tv')?.focus({ preventScroll: true });
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    window.clearInterval(this.clockTimer);
    window.clearTimeout(this.longPressTimer);
  }

  @HostListener('window:resize')
  updateTvMode(): void {
    this.tvMode = isTvMode();
    if (this.tvMode && this.clockTimer === undefined) {
      const format = new Intl.DateTimeFormat('tr-TR', { hour: '2-digit', minute: '2-digit', hour12: false });
      const updateClock = () => { this.clock = format.format(new Date()); };
      updateClock();
      this.clockTimer = window.setInterval(updateClock, 1000);
    } else if (!this.tvMode && this.clockTimer !== undefined) {
      window.clearInterval(this.clockTimer);
      this.clockTimer = undefined;
    }
  }

  @HostListener('window:keydown', ['$event'])
  handleKey(event: KeyboardEvent): void {
    if (this.activeContinueMenu) return;
    if (event.defaultPrevented || event.isComposing || event.ctrlKey || event.altKey || event.metaKey) return;

    const active = document.activeElement as HTMLElement | null;
    const current = active && this.host.nativeElement.contains(active) ? active : undefined;
    if (active?.isContentEditable || active?.matches('input, textarea, select')) return;

    if (event.key === '/') {
      event.preventDefault();
      void this.router.navigate(['/search']);
      return;
    }
    if (event.key !== ' ' && /^[^\p{C}]$/u.test(event.key)) {
      event.preventDefault();
      this.openSearch(event.key);
      return;
    }

    if (event.key === 'ContextMenu' && current?.dataset['shelf'] === 'progress') {
      const idx = Array.from(this.host.nativeElement.querySelectorAll<HTMLElement>('[data-shelf="progress"]')).indexOf(current);
      const item = this.continueWatching[idx];
      if (item) {
        this.openContinueMenu(item, event);
        return;
      }
    }

    if ((event.key === 'Enter' || event.key === ' ') && current?.dataset['shelf'] === 'progress') {
      event.preventDefault();
      if (event.repeat) return;
      const idx = Array.from(this.host.nativeElement.querySelectorAll<HTMLElement>('[data-shelf="progress"]')).indexOf(current);
      const item = this.continueWatching[idx];
      if (item) {
        this.keyboardLongPressItem = item;
        this.keyboardLongPressTriggered = false;
        this.startContinueLongPress(item);
      }
      return;
    }

    if (event.key === 'Enter' && current?.matches('[data-home], [data-shelf]')) {
      event.preventDefault();
      current.click();
      return;
    }

    if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.key)) return;
    if (active && active !== document.body && !current) return;

    event.preventDefault();
    const next = this.nextControl(current, event.key as ArrowKey);
    if (!next) return;
    next.focus({ preventScroll: true });
    const homeId = next.dataset['home'];
    if (homeId === 'search' || homeId === 'voice' || homeId === 'tv' || homeId === 'series') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      const shelf = next.closest<HTMLElement>('.shelf');
      if (shelf) this.revealShelfCard(shelf, next);
      else this.centerVertically(next);
    } else {
      this.centerVertically(next);
    }
  }

  @HostListener('focusin', ['$event'])
  rememberShelfCard(event: FocusEvent): void {
    const card = event.target;
    if (!(card instanceof HTMLElement) || !card.hasAttribute('data-shelf')) return;
    const shelf = card.closest<HTMLElement>('.shelf');
    if (shelf) this.lastShelfCard.set(shelf, card);
  }

  @HostListener('window:blur')
  onWindowBlur(): void {
    this.cancelContinueLongPress();
    this.keyboardLongPressItem = null;
    this.keyboardLongPressTriggered = false;
  }

  @HostListener('window:keyup', ['$event'])
  handleKeyUp(event: KeyboardEvent): void {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    if (!this.keyboardLongPressItem) return;
    event.preventDefault();
    const item = this.keyboardLongPressItem;
    const triggered = this.keyboardLongPressTriggered;
    this.cancelContinueLongPress();
    this.keyboardLongPressItem = null;
    this.keyboardLongPressTriggered = false;
    if (!triggered) {
      void this.resumeSeries(item);
    }
  }

  startVoiceSearch(): void {
    this.voiceSearch.start(transcript => this.openSearch(transcript));
  }

  onContinueClick(item: SeriesProgress, event: Event): void {
    event.preventDefault();
    if (this.suppressNextContinueClick) {
      this.suppressNextContinueClick = false;
      return;
    }
    void this.resumeSeries(item);
  }

  startContinueLongPress(item: SeriesProgress): void {
    this.cancelContinueLongPress();
    this.longPressTimer = window.setTimeout(() => {
      this.suppressNextContinueClick = true;
      this.keyboardLongPressTriggered = true;
      this.activeContinueMenu = item;
    }, 450);
  }

  cancelContinueLongPress(): void {
    window.clearTimeout(this.longPressTimer);
    this.longPressTimer = undefined;
  }

  openContinueMenu(item: SeriesProgress, event?: Event): void {
    event?.preventDefault();
    event?.stopPropagation();
    this.cancelContinueLongPress();
    this.activeContinueMenu = item;
  }

  openContinueSeries(item: SeriesProgress): void {
    this.activeContinueMenu = null;
    void this.router.navigate(['/series'], { queryParams: { url: item.series } });
  }

  async resumeSeries(item: SeriesProgress): Promise<void> {
    this.activeContinueMenu = null;
    try {
      const detail = await this.channelsService.getSeriesDetails(item.series);
      const seasons = detail ? (Array.isArray(detail.containsSeason) ? detail.containsSeason : detail.containsSeason ? [detail.containsSeason] : []) : [];
      const season = seasons.find(s => s.seasonNumber === item.season);
      const episodes = season ? (Array.isArray(season.episode) ? season.episode : season.episode ? [season.episode] : []) : [];
      const episode = episodes.find(e => e.episodeNumber === item.episode);
      if (!episode?.url) throw new Error('Kayıtlı bölüm bulunamadı.');
      let url = await this.channelsService.getVideoUrl(episode.url);
      if (item.source && Number.isSafeInteger(item.source) && item.source > 0) {
        url = await this.channelsService.getAlternativeSource(url, item.source);
      }
      await this.router.navigate(['/player'], {
        queryParams: {
          url,
          series: item.series,
          season: item.season,
          episode: item.episode,
          seriesName: detail?.name || item.name,
          seriesImage: detail?.image || item.image,
          ...(item.source ? { manualSource: '1', selectedSource: item.source } : {})
        }
      });
    } catch (error) {
      this.notifications.showError(error instanceof Error ? error.message : 'Bölüm açılamadı.');
    }
  }

  removeContinueWatching(item: SeriesProgress): void {
    this.activeContinueMenu = null;
    this.progressService.remove(item.series);
    this.continueWatching = this.progressService.list();
  }

  scrollShelf(container: HTMLElement, direction: -1 | 1): void {
    const amount = Math.max(240, Math.round(container.clientWidth * 0.8));
    container.scrollBy({ left: amount * direction, behavior: 'smooth' });
  }

  useFallbackPoster(event: Event): void {
    const image = event.target as HTMLImageElement;
    if (image.getAttribute('src') !== 'assets/poster.png') image.src = 'assets/poster.png';
  }

  private openSearch(query: string): void {
    void this.router.navigate(['/search'], { queryParams: { q: query } });
  }

  private async loadCollections(): Promise<void> {
    try {
      const catalog = await this.channelsService.getShortizleCollections();
      if (!this.destroyed) {
        this.collections = catalog.collections.filter(collection => collection.items.length > 0);
      }
    } catch {
      // Collections are optional on the home screen.
    }
  }

  private homeControl(id: string): HTMLElement | null {
    return this.host.nativeElement.querySelector<HTMLElement>(`[data-home="${id}"]`);
  }

  private centerVertically(control: HTMLElement): void {
    const bounds = control.getBoundingClientRect();
    window.scrollBy({ top: bounds.top + (bounds.height - window.innerHeight) / 2, behavior: 'smooth' });
  }

  private revealShelfCard(shelf: HTMLElement, card: HTMLElement): void {
    const bounds = card.getBoundingClientRect();
    const left = shelf.getBoundingClientRect().left + shelf.clientLeft;
    const right = left + shelf.clientWidth;
    if (bounds.left >= left + 8 && bounds.right <= right - 8) return;
    shelf.scrollBy({ left: (bounds.left + bounds.right - left - right) / 2, behavior: 'smooth' });
  }

  private entryCard(cards: HTMLElement[]): HTMLElement {
    const shelf = cards[0].closest<HTMLElement>('.shelf');
    if (!shelf) return cards[0];
    const remembered = this.lastShelfCard.get(shelf);
    const left = shelf.getBoundingClientRect().left + shelf.clientLeft;
    const right = left + shelf.clientWidth;
    const isVisible = (card: HTMLElement) => {
      const bounds = card.getBoundingClientRect();
      return bounds.left >= left - 1 && bounds.right <= right + 1;
    };
    if (remembered && cards.includes(remembered) && isVisible(remembered)) return remembered;
    return cards.find(isVisible) ?? cards.find(card => {
      const bounds = card.getBoundingClientRect();
      return bounds.left < right && bounds.right > left;
    }) ?? cards[0];
  }

  private nextControl(current: HTMLElement | undefined, key: ArrowKey): HTMLElement | null | undefined {
    if (!current) return this.homeControl(key === 'ArrowUp' ? 'search' : 'tv');

    const id = current.dataset['home'];
    if (id) {
      const neighbor = bentoNeighbors[id]?.[key];
      if (neighbor) return this.homeControl(neighbor);
      if (key !== 'ArrowDown') return;
    }

    const shelfGroups = new Map<string, HTMLElement[]>();
    this.host.nativeElement.querySelectorAll<HTMLElement>('[data-shelf]').forEach(control => {
      const name = control.dataset['shelf']!;
      const group = shelfGroups.get(name);
      if (group) group.push(control);
      else shelfGroups.set(name, [control]);
    });
    const shelves = Array.from(shelfGroups.values());

    if (id) {
      const shelf = shelves[0];
      return shelf ? this.entryCard(shelf) : undefined;
    }

    const shelf = shelfGroups.get(current.dataset['shelf'] ?? '');
    if (!shelf) return;
    const index = shelf.indexOf(current);
    if (key === 'ArrowLeft') return shelf[index - 1];
    if (key === 'ArrowRight') return shelf[index + 1];

    const nextShelf = shelves[shelves.indexOf(shelf) + (key === 'ArrowDown' ? 1 : -1)];
    if (nextShelf) return this.entryCard(nextShelf);
    const position = index / Math.max(shelf.length - 1, 1);
    if (key === 'ArrowUp') return this.homeControl(position < .55 ? 'tv' : position < .8 ? 'radio' : 'settings');
    return;
  }
}
