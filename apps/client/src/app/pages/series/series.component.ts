import { Component, OnInit, AfterViewInit, OnDestroy, HostListener, ViewChild, ViewChildren, QueryList, ElementRef, NgZone } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TvChannelsService, DizipalSeriesDetail, DizipalSeason, DizipalEpisode, ShortizleSearchQuery, ShortizleSearchResult, ShortizleSearchOptions } from '../../services/tv-channels.service';
import { NavigationService } from '../../services/navigation.service';
import { Subscription } from 'rxjs';
import { SeriesProgress, SeriesProgressService } from '../../services/series-progress.service';
import { SeriesFilterComponent } from './series-filter.component';

interface Episode {
  id: string;
  name: string;
  source: string;
  description?: string;
}

interface Season {
  id: string;
  name: string;
  episodes: Episode[];
}

const EPISODES_PER_RANGE = 25;
const DEFAULT_ARCHIVE_QUERY: ShortizleSearchQuery = { q: '', genres: [], platform: '', kind: 'dublaj', sort: 'popular', view: 'grid', page: 1 };

@Component({
  selector: 'app-series',
  standalone: true,
  imports: [CommonModule, RouterLink, FormsModule, SeriesFilterComponent],
  templateUrl: './series.component.html',
  styleUrl: './series.component.scss'
})
export class SeriesComponent implements OnInit, AfterViewInit, OnDestroy {
  @ViewChild('archiveHome') archiveHome?: ElementRef<HTMLAnchorElement>;
  private readonly wideArchive = window.matchMedia('(min-width: 900px)');
  private searchTimer?: ReturnType<typeof setTimeout>;
  continueError = '';
  continueLoading = false;
  @ViewChildren('episodeCard') episodeCards!: QueryList<ElementRef>;
  @ViewChildren('seasonTab') seasonTabs!: QueryList<ElementRef>;
  @ViewChildren('episodeRange') episodeRangeButtons!: QueryList<ElementRef<HTMLButtonElement>>;
  @ViewChildren('heroAction') heroActions!: QueryList<ElementRef<HTMLButtonElement>>;
  @ViewChildren('catalogCard') catalogCards!: QueryList<ElementRef>;
  @ViewChildren('filterControl', { read: ElementRef }) filterControls!: QueryList<ElementRef<HTMLElement>>;
  @ViewChildren(SeriesFilterComponent) filterMenus!: QueryList<SeriesFilterComponent>;
  @ViewChildren('resultsAction') resultsActions!: QueryList<ElementRef<HTMLButtonElement>>;
  private lastFilterIndex = 0;
  archiveResult: ShortizleSearchResult | null = null;
  archiveQuery: ShortizleSearchQuery = { ...DEFAULT_ARCHIVE_QUERY };
  filterOptions: ShortizleSearchOptions = { genres: [], platforms: [] };
  readonly kindOptions = [{value: '', label: 'Tümü'}, {value: 'dublaj', label: 'Dublajlı'}, {value: 'altyazi', label: 'Altyazılı'}];
  readonly sortOptions = [{value: 'popular', label: 'En çok izlenen'}, {value: 'new', label: 'En yeni'}, {value: 'rating', label: 'En yüksek puan'}];
  readonly viewOptions = [{value: 'grid', label: 'Izgara'}, {value: 'list', label: 'Liste'}];
  error = '';
  playbackError = '';
  activeTitleIndex = 0;
  private routeSubscription?: Subscription;
  private loadVersion = 0;
  private pendingHeroFocus = false;
  private heroFocusSubscription?: Subscription;
  loadingMore = false;
  loadMoreError = '';
  private archiveEnded = false;
  private loadedArchiveQuery?: ShortizleSearchQuery;
  private archiveObserver?: IntersectionObserver;
  private archiveSentinel?: HTMLElement;
  private observeFrame?: number;
  private destroyed = false;

  @ViewChild('archiveSentinel') set sentinel(ref: ElementRef<HTMLElement> | undefined) {
    this.archiveObserver?.disconnect();
    this.archiveSentinel = ref?.nativeElement;
    if (!this.archiveSentinel || typeof IntersectionObserver === 'undefined') return;
    this.archiveObserver = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting) && !this.loadMoreError)
        this.zone.run(() => { void this.loadNextArchivePage(); });
    }, { rootMargin: '600px 0px' });
    this.archiveObserver.observe(this.archiveSentinel);
  }

  seriesUrl: string = '';
  seriesData: DizipalSeriesDetail | null = null;
  seasons: Season[] = [];
  selectedSeason: Season | null = null;
  currentSeriesProgress: SeriesProgress | null = null;
  isLoading: boolean = true;

  activeSection: 'hero' | 'seasons' | 'episodes' = 'hero';
  activeSeasonIndex: number = 0;
  activeEpisodeIndex: number = 0;
  activeEpisodeRangeIndex = 0;

  get episodeRanges() {
    const count = this.selectedSeason?.episodes.length ?? 0;
    if (count <= EPISODES_PER_RANGE) return [];
    return Array.from({ length: Math.ceil(count / EPISODES_PER_RANGE) }, (_, index) => {
      const start = index * EPISODES_PER_RANGE;
      return `${start + 1}–${Math.min(start + EPISODES_PER_RANGE, count)}`;
    });
  }

  get visibleEpisodes(): Episode[] {
    const start = this.activeEpisodeRangeIndex * EPISODES_PER_RANGE;
    return this.selectedSeason?.episodes.slice(start, start + EPISODES_PER_RANGE) ?? [];
  }

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private tvChannelsService: TvChannelsService,
    private navService: NavigationService,
    private zone: NgZone,
    private progress: SeriesProgressService
  ) {}

  ngOnInit() {
    this.routeSubscription = this.route.queryParams.subscribe(params => {
      this.archiveObserver?.disconnect();
      if (this.observeFrame !== undefined) cancelAnimationFrame(this.observeFrame);
      this.loadingMore = false;
      this.loadMoreError = '';
      this.seriesUrl = params['url'] || '';
      this.continueError = '';
      this.seriesData = null;
      this.playbackError = '';
      this.seasons = [];
      this.selectedSeason = null;
      this.currentSeriesProgress = null;
      if (this.seriesUrl) {
        this.cancelArchiveSearch();
        this.fetchSeriesDetails();
      } else {
        const query: ShortizleSearchQuery = { q: params['q'] || '', genres: params['genres'] ? [params['genres']].flat() : [],
          platform: params['platform'] || '', kind: params['kind'] ?? DEFAULT_ARCHIVE_QUERY.kind,
          sort: params['sort'] || DEFAULT_ARCHIVE_QUERY.sort, view: params['view'] || DEFAULT_ARCHIVE_QUERY.view,
          page: Number(params['page']) || 1 };
        const q = this.searchTimer === undefined ? query.q : this.archiveQuery.q;
        this.archiveQuery = { ...query, q };
        void this.fetchArchive(query);
      }
    });
  }

  ngAfterViewInit() {
    this.heroFocusSubscription = this.heroActions.changes.subscribe(() => this.focusPendingHero());
    this.focusPendingHero();
  }

  private focusPendingHero() {
    if (!this.pendingHeroFocus || this.destroyed || !this.seriesUrl) return;
    const target = this.heroActions?.first?.nativeElement;
    if (!target) return;
    this.pendingHeroFocus = false;
    target.focus({ preventScroll: true });
  }

  ngOnDestroy() {
    this.destroyed = true;
    this.cancelArchiveSearch();
    this.routeSubscription?.unsubscribe(); this.loadVersion++;
    this.heroFocusSubscription?.unsubscribe();
    this.archiveObserver?.disconnect();
    if (this.observeFrame !== undefined) cancelAnimationFrame(this.observeFrame);
  }

  goBack() {
    this.navService.back('/series');
  }

  retry() { this.seriesUrl ? this.fetchSeriesDetails() : this.fetchArchive(); }

  searchArchive() {
    this.cancelArchiveSearch();
    void this.router.navigate(['/series'], {
      queryParams: { ...this.archiveQuery, q: this.archiveQuery.q.trim(), page: 1 },
      replaceUrl: true
    });
  }

  queueArchiveSearch(q: string) {
    this.archiveQuery.q = q;
    this.cancelArchiveSearch();
    this.searchTimer = setTimeout(() => this.searchArchive(), 300);
  }

  changeArchiveFilter<K extends Exclude<keyof ShortizleSearchQuery, 'q' | 'page'>>(key: K, value: ShortizleSearchQuery[K]) {
    this.archiveQuery[key] = value;
    this.searchArchive();
  }

  private cancelArchiveSearch() {
    clearTimeout(this.searchTimer);
    this.searchTimer = undefined;
  }

  async fetchArchive(query = this.loadedArchiveQuery ?? this.archiveQuery) {
    const version = ++this.loadVersion;
    this.isLoading = true;
    this.error = '';
    this.archiveResult = null;
    this.loadingMore = false;
    this.loadMoreError = '';
    this.archiveEnded = false;
    this.loadedArchiveQuery = { ...query, genres: [...query.genres] };
    try {
      const result = await this.tvChannelsService.searchShortizle(this.loadedArchiveQuery);
      if (version !== this.loadVersion) return;
      this.archiveResult = result;
      this.archiveEnded = result.items.length === 0;
      this.filterOptions = result.options;
      this.activeTitleIndex = 0;
    } catch {
      if (version === this.loadVersion) this.error = 'Dizi araması yapılamadı. Lütfen tekrar deneyin.';
    } finally { if (version === this.loadVersion) this.isLoading = false; }
  }

  get hasMoreArchive(): boolean {
    return !!this.archiveResult && !this.archiveEnded && this.archiveResult.page < this.archiveResult.lastPage;
  }

  async loadNextArchivePage() {
    if (this.destroyed || this.seriesUrl || this.isLoading || this.loadingMore || !this.hasMoreArchive || !this.loadedArchiveQuery) return;
    const version = this.loadVersion;
    const current = this.archiveResult!;
    const page = current.page + 1;
    this.loadingMore = true;
    this.loadMoreError = '';
    try {
      const result = await this.tvChannelsService.searchShortizle({ ...this.loadedArchiveQuery, page });
      if (version !== this.loadVersion) return;
      if (result.page !== page) throw new Error('Unexpected archive page');
      const seen = new Set(current.items.map(item => item.url));
      const additions = result.items.filter(item => {
        if (seen.has(item.url)) return false;
        seen.add(item.url); return true;
      });
      this.archiveResult = { ...result, items: [...current.items, ...additions] };
      this.archiveEnded = result.items.length === 0;
      // Recheck after rendering: short pages may leave the sentinel visible.
      this.observeFrame = requestAnimationFrame(() => {
        if (version !== this.loadVersion || !this.archiveSentinel || !this.hasMoreArchive) return;
        this.archiveObserver?.unobserve(this.archiveSentinel);
        this.archiveObserver?.observe(this.archiveSentinel);
      });
    } catch {
      if (version === this.loadVersion) this.loadMoreError = 'Diğer diziler yüklenemedi. Tekrar deneyin.';
    } finally {
      if (version === this.loadVersion) this.loadingMore = false;
    }
  }

  async fetchSeriesDetails() {
    const version = ++this.loadVersion;
    this.isLoading = true;
    this.error = '';
    try {
      const result = await this.tvChannelsService.getSeriesDetails(this.seriesUrl);
      if (version !== this.loadVersion) return;
      if (result) {
        this.seriesData = result;
        const saved = this.progress.get(this.seriesUrl);
        this.currentSeriesProgress = null;
        
        // Handle single or array for seasons
        const apiSeasons = Array.isArray(result.containsSeason) 
          ? result.containsSeason 
          : result.containsSeason ? [result.containsSeason] : [];

        this.seasons = apiSeasons.map((s: DizipalSeason) => {
          // Handle single or array for episodes
          const apiEpisodes = Array.isArray(s.episode) 
            ? s.episode 
            : s.episode ? [s.episode] : [];

          return {
            id: s.seasonNumber.toString(),
            name: `${s.seasonNumber}. Sezon`,
            episodes: apiEpisodes.map((e: DizipalEpisode) => ({
              id: e.episodeNumber.toString(),
              name: e.name || `${e.episodeNumber}. Bölüm`,
              source: e.url,
              description: e.description
            }))
          };
        });

        if (this.seasons.length > 0) {
          const savedSeasonIndex = this.seasons.findIndex(season => season.id === String(saved?.season));
          const savedEpisodeIndex = this.seasons[savedSeasonIndex]?.episodes.findIndex(episode => episode.id === String(saved?.episode)) ?? -1;
          this.currentSeriesProgress = savedEpisodeIndex >= 0 ? saved ?? null : null;
          this.selectSeason(this.currentSeriesProgress ? savedSeasonIndex : 0);
          if (this.currentSeriesProgress) {
            this.activeEpisodeRangeIndex = Math.floor(savedEpisodeIndex / EPISODES_PER_RANGE);
            this.activeEpisodeIndex = savedEpisodeIndex % EPISODES_PER_RANGE;
          }
          this.activeSection = (this.currentSeriesProgress || this.seasons[0]?.episodes?.length) ? 'hero' : 'seasons';
        }
      } else this.error = 'Dizi detayları yüklenemedi. Lütfen tekrar deneyin.';
      this.isLoading = false;
      if (this.seriesData) {
        this.pendingHeroFocus = true;
        this.focusPendingHero();
      }
    } catch (error) {
      if (version !== this.loadVersion) return;
      console.error('Error fetching series details:', error);
      this.error = 'Dizi detayları yüklenemedi. Lütfen tekrar deneyin.';
      this.isLoading = false;
    }
  }

  selectSeason(index: number) {
    this.activeSeasonIndex = index;
    this.selectedSeason = this.seasons[index];
    this.selectEpisodeRange(0);
  }

  selectEpisodeRange(index: number) {
    this.activeEpisodeRangeIndex = index;
    this.activeEpisodeIndex = 0;
    if (this.activeSection === 'hero') this.activeSection = 'seasons';
  }

  isResumeEpisode(episode: Episode): boolean {
    const saved = this.currentSeriesProgress;
    return !!saved && this.selectedSeason?.id === String(saved.season) && episode.id === String(saved.episode);
  }

  playFirstEpisode() {
    const first = this.seasons[0]?.episodes[0];
    if (!first) return;
    this.selectSeason(0);
    void this.playEpisode(first, 0);
  }

  async playEpisode(episode: Episode, index: number) {
    this.playbackError = '';
    this.continueError = '';
    this.activeEpisodeIndex = index;
    this.activeSection = 'episodes';
    
    try {
      this.isLoading = true;
      const mediaUrl = await this.tvChannelsService.getVideoUrl(episode.source);
      this.router.navigate(['/player'], { queryParams: {
        url: mediaUrl, series: this.seriesUrl, season: this.selectedSeason?.id, episode: episode.id,
        seriesName: this.seriesData?.name || '', seriesImage: this.seriesData?.image || ''
      } });
    } catch (error) {
      console.error('Error playing episode:', error);
      this.playbackError = error instanceof Error ? error.message : 'Bölüm oynatılamadı. Lütfen tekrar deneyin.';
    } finally {
      this.isLoading = false;
    }
  }

  async resumeSeries(item: SeriesProgress) {
    if (this.continueLoading) return;
    this.continueLoading = true;
    this.continueError = '';
    try {
      const detail = item.series === this.seriesUrl && this.seriesData
        ? this.seriesData : await this.tvChannelsService.getSeriesDetails(item.series);
      const seasons = detail ? (Array.isArray(detail.containsSeason) ? detail.containsSeason : detail.containsSeason ? [detail.containsSeason] : []) : [];
      const season = seasons.find(s => s.seasonNumber === item.season);
      const episodes = season ? (Array.isArray(season.episode) ? season.episode : season.episode ? [season.episode] : []) : [];
      const episode = episodes.find(e => e.episodeNumber === item.episode);
      if (!episode?.url) throw new Error('Kayıtlı bölüm bulunamadı. Dizi listesinden başka bir bölüm seçebilirsiniz.');
      let url = await this.tvChannelsService.getVideoUrl(episode.url);
      if (item.source && Number.isSafeInteger(item.source) && item.source > 0) url = await this.tvChannelsService.getAlternativeSource(url, item.source);
      if (this.destroyed) return;
      const navigated = await this.router.navigate(['/player'], { queryParams: {
        url, series: item.series, season: item.season, episode: item.episode,
        seriesName: detail?.name || item.name, seriesImage: detail?.image || item.image,
        ...(item.source ? { manualSource: '1', selectedSource: item.source } : {})
      } });
      if (!navigated) throw new Error('Bölüm açılamadı.');
    } catch (error) {
      if (!this.destroyed) this.continueError = error instanceof Error ? error.message : 'Bölüm açılamadı. Lütfen tekrar deneyin.';
    } finally { this.continueLoading = false; }
  }

  @HostListener('window:keydown', ['$event'])
  handleKeyboardEvent(event: KeyboardEvent) {
    const openMenu = this.filterMenus?.find(menu => menu.isOpen);
    if (openMenu) { openMenu.handleKey(event); return; }
    if (event.defaultPrevented) return;
    if (event.key === 'Backspace' || event.key === 'Escape') {
      if (event.key === 'Backspace' && (event.target as HTMLElement | null)?.closest?.('input, textarea, [contenteditable="true"]')) return;
      event.preventDefault();
      this.goBack();
      return;
    }
    if ((event.target as HTMLElement | null)?.closest?.('form, input, select, textarea, button')) return;
    if (this.isLoading || this.error) return;
    if (!this.seriesUrl) { this.handleCatalogKey(event); return; }
    const episodes = this.visibleEpisodes;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.key)) {
      event.preventDefault();
    }

    switch (event.key) {
      case 'ArrowRight':
        if (this.activeSection === 'seasons') {
          if (this.activeSeasonIndex < this.seasons.length - 1) {
            this.selectSeason(this.activeSeasonIndex + 1);
          }
        } else {
          if (this.activeEpisodeIndex < episodes.length - 1) {
            this.activeEpisodeIndex++;
          }
        }
        break;
      case 'ArrowLeft':
        if (this.activeSection === 'seasons') {
          if (this.activeSeasonIndex > 0) {
            this.selectSeason(this.activeSeasonIndex - 1);
          }
        } else {
          if (this.activeEpisodeIndex > 0) {
            this.activeEpisodeIndex--;
          }
        }
        break;
      case 'ArrowUp':
        if (this.activeSection === 'episodes') {
          const columns = this.episodeColumns();
          if (this.activeEpisodeIndex >= columns) {
            this.activeEpisodeIndex -= columns;
          } else {
            const range = this.episodeRangeButtons?.get(this.activeEpisodeRangeIndex)?.nativeElement;
            if (range) {
              range.focus();
              return;
            }
            this.activeSection = 'seasons';
          }
        } else if (this.heroActions?.first) {
          this.heroActions.first.nativeElement.focus();
          return;
        }
        break;
      case 'ArrowDown':
        if (this.activeSection === 'hero') {
          this.activeSection = 'seasons';
        } else if (this.activeSection === 'seasons') {
          if (episodes.length) this.activeSection = 'episodes';
        } else {
          const next = this.activeEpisodeIndex + this.episodeColumns();
          if (next < episodes.length) this.activeEpisodeIndex = next;
        }
        break;
      case 'Enter':
        event.preventDefault();
        if (!episodes.length) break;
        if (this.activeSection === 'seasons') this.activeSection = 'episodes';
        else void this.playEpisode(episodes[this.activeEpisodeIndex], this.activeEpisodeIndex);
        break;
    }
    this.scrollToActive();
  }

  private handleCatalogKey(event: KeyboardEvent) {
    const items = this.archiveResult?.items;
    if (!items?.length) return;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter'].includes(event.key)) event.preventDefault();
    switch (event.key) {
      case 'ArrowRight': this.activeTitleIndex = Math.min(this.activeTitleIndex + 1, items.length - 1); break;
      case 'ArrowLeft':
        if (this.wideArchive.matches && this.activeTitleIndex % this.archiveColumns() === 0) {
          this.focusFilter(this.lastFilterIndex);
          return;
        }
        this.activeTitleIndex = Math.max(0, this.activeTitleIndex - 1);
        break;
      case 'ArrowDown': {
        const nextIndex = this.activeTitleIndex + this.archiveColumns();
        if (nextIndex >= items.length) {
          if (this.loadMoreError) {
            this.resultsActions?.first?.nativeElement.focus();
            return;
          }
          void this.loadNextArchivePage();
        }
        this.activeTitleIndex = Math.min(nextIndex, items.length - 1);
        break;
      }
      case 'ArrowUp': {
        const columns = this.archiveColumns();
        if (this.activeTitleIndex < columns) {
          this.focusFilter(this.lastFilterIndex);
          return;
        }
        this.activeTitleIndex -= columns;
        break;
      }
      case 'Enter':
        this.router.navigate(['/series'], { queryParams: { url: items[this.activeTitleIndex].url } });
        return;
      default: return;
    }
    const card = this.catalogCards.get(this.activeTitleIndex)?.nativeElement;
    card?.focus({ preventScroll: true });
    card?.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'center' });
  }

  private controls(): HTMLElement[] {
    return this.filterControls?.toArray().map(ref => ref.nativeElement.matches('input, button')
      ? ref.nativeElement : ref.nativeElement.querySelector<HTMLElement>('button')!)
      .filter(element => !!element && !(element as HTMLButtonElement).disabled) || [];
  }

  rememberFilterFocus() {
    const index = this.controls().findIndex(element => element === document.activeElement);
    if (index >= 0) this.lastFilterIndex = index;
  }

  private focusFilter(index: number) {
    const controls = this.controls();
    const target = controls[Math.min(index, controls.length - 1)];
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  handleArchiveHomeKey(event: KeyboardEvent) {
    if (event.key === 'Enter') {
      event.stopPropagation();
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      this.focusFilter(this.lastFilterIndex);
    } else if (event.key === 'ArrowRight' && this.wideArchive.matches) {
      event.preventDefault();
      this.focusArchive();
    }
  }

  private focusArchive() {
    const target = this.catalogCards?.get(this.activeTitleIndex)?.nativeElement
      ?? this.resultsActions?.find(action => !action.nativeElement.disabled)?.nativeElement;
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  handleFilterKey(event: KeyboardEvent) {
    if (!event.key.startsWith('Arrow')) return;
    const controls = this.controls();
    const index = controls.findIndex(element => element === document.activeElement);
    if (index < 0) return;
    const current = controls[index];
    if (current.tagName === 'INPUT' && ['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
    event.preventDefault();
    if (event.key === 'ArrowRight' && this.wideArchive.matches) {
      this.focusArchive();
      return;
    }
    const rect = current.getBoundingClientRect();
    const horizontal = event.key === 'ArrowLeft' || event.key === 'ArrowRight';
    const sign = event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 1;
    const candidates = controls.map((element, i) => {
      const next = element.getBoundingClientRect();
      const dx = (next.left + next.right - rect.left - rect.right) / 2;
      const dy = (next.top + next.bottom - rect.top - rect.bottom) / 2;
      const distance = (horizontal ? dx : dy) * sign;
      return { i, distance, score: distance + Math.abs(horizontal ? dy : dx) * 3 };
    }).filter(candidate => candidate.distance > 5).sort((a, b) => a.score - b.score);
    if (candidates.length) this.focusFilter(candidates[0].i);
    else if (event.key === 'ArrowDown') this.focusArchive();
    else if (event.key === 'ArrowUp') this.archiveHome?.nativeElement.focus();
  }

  private archiveColumns(): number {
    const cards = this.catalogCards.toArray();
    const top = cards[0]?.nativeElement.getBoundingClientRect().top;
    return Math.max(1, cards.filter(card => Math.abs(card.nativeElement.getBoundingClientRect().top - top) < 10).length);
  }

  private episodeColumns(): number {
    const cards = this.episodeCards?.toArray() ?? [];
    const first = cards[0]?.nativeElement.getBoundingClientRect();
    if (!first?.width || !first.height) return 4;
    return cards.filter(card => Math.abs(card.nativeElement.getBoundingClientRect().top - first.top) < 10).length;
  }

  handleEpisodeRangeKey(event: KeyboardEvent, index: number) {
    if (event.key === 'Enter') {
      event.preventDefault();
      this.selectEpisodeRange(index);
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      const step = event.key === 'ArrowRight' ? 1 : -1;
      this.episodeRangeButtons.get(index + step)?.nativeElement.focus();
    } else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      event.preventDefault();
      (event.currentTarget as HTMLElement).blur();
      this.activeSection = event.key === 'ArrowUp' ? 'seasons' : 'episodes';
      this.scrollToActive();
    }
  }

  handleHeroKey(event: KeyboardEvent, index: number) {
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      this.heroActions.get(index + (event.key === 'ArrowRight' ? 1 : -1))?.nativeElement.focus();
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      (event.currentTarget as HTMLElement).blur();
      this.activeSection = 'seasons';
      this.scrollToActive();
    }
  }

  scrollToActive() {
    setTimeout(() => {
      let target;
      if (this.activeSection === 'seasons') {
        target = this.seasonTabs?.get(this.activeSeasonIndex);
      } else {
        target = this.episodeCards?.get(this.activeEpisodeIndex);
      }
      
      if (target) {
        target.nativeElement.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    });
  }
}
