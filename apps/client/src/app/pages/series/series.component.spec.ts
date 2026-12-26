import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router } from '@angular/router';
import { RouterTestingModule } from '@angular/router/testing';
import { BehaviorSubject } from 'rxjs';
import { SeriesComponent } from './series.component';
import { TvChannelsService } from '../../services/tv-channels.service';
import { NavigationService } from '../../services/navigation.service';
import { SeriesProgressService } from '../../services/series-progress.service';

describe('Shortizle collection screen', () => {
  let fixture: ComponentFixture<SeriesComponent>;
  let params: BehaviorSubject<Record<string, string>>;
  let service: jasmine.SpyObj<TvChannelsService>;
  let intersect: IntersectionObserverCallback;
  let observer: jasmine.SpyObj<IntersectionObserver>;
  beforeEach(async () => {
    observer = jasmine.createSpyObj('IntersectionObserver', ['observe', 'unobserve', 'disconnect']);
    spyOn(window, 'IntersectionObserver').and.callFake(function(callback: IntersectionObserverCallback) {
      intersect = callback; return observer;
    });
    params = new BehaviorSubject<Record<string, string>>({ collections: '1' });
    service = jasmine.createSpyObj('TvChannelsService', ['getShortizleCollections', 'getSeriesDetails', 'getVideoUrl', 'searchShortizle']);
    service.searchShortizle.and.resolveTo({ items: [], page: 1, lastPage: 1, perPage: 30, total: 0, options: { genres: [], platforms: [] } });
    service.getShortizleCollections.and.resolveTo({ heading: 'Koleksiyonlar', collections: [{ key: 'popular', title: 'Popüler', items: [{
      id: '1', slug: 'example', name: 'Example', url: 'https://shortizle.com/icerik/example', posterUrl: null,
      description: null, episodeCount: 2, hasDublaj: true, hasAltyazi: true, isAdult: false
    }] }] });
    await TestBed.configureTestingModule({ imports: [SeriesComponent, RouterTestingModule], providers: [
      { provide: TvChannelsService, useValue: service }, { provide: ActivatedRoute, useValue: { queryParams: params } }
    ] }).compileComponents();
    fixture = TestBed.createComponent(SeriesComponent);
  });

  it('shows grouped titles on the explicit collections route', async () => {
    fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Popüler');
    expect(fixture.nativeElement.textContent).toContain('Example');
    const card = fixture.nativeElement.querySelector('.catalog-card');
    expect(card.getAttribute('href')).toContain('shortizle.com');
    const router = TestBed.inject(Router);
    spyOn(router, 'navigate').and.resolveTo(true);
    fixture.componentInstance.handleKeyboardEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    expect(router.navigate).toHaveBeenCalledWith(['/series'], { queryParams: { url: 'https://shortizle.com/icerik/example' } });
  });

  it('lists dubbed series by default while preserving an explicit All selection', async () => {
    params.next({});
    fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
    expect(service.searchShortizle.calls.mostRecent().args[0].kind).toBe('dublaj');
    expect(fixture.componentInstance.archiveMode).toBeTrue();
    params.next({ archive: '1', kind: '' });
    await fixture.whenStable(); fixture.detectChanges();
    expect(service.searchShortizle.calls.mostRecent().args[0].kind).toBe('');
  });

  it('moves from filters to results and back using only arrows', async () => {
    fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
    fixture.nativeElement.querySelector('.filter-toggle').click(); fixture.detectChanges();
    const input = fixture.nativeElement.querySelector('input[name="q"]'); input.focus();
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
    expect(document.activeElement!.closest('app-series-filter')).not.toBeNull();
    const reset = fixture.nativeElement.querySelector('.reset-filters'); reset.focus();
    reset.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
    const card = fixture.nativeElement.querySelector('.catalog-card'); expect(document.activeElement).toBe(card);
    card.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true, cancelable: true }));
    expect(document.activeElement).toBe(reset);
  });

  it('closes an open filter on Android Back without leaving Movies', async () => {
    const navigation = TestBed.inject(NavigationService); spyOn(navigation, 'back');
    fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
    fixture.nativeElement.querySelector('.filter-toggle').click(); fixture.detectChanges();
    fixture.nativeElement.querySelector('app-series-filter button').click(); fixture.detectChanges();
    const event = new KeyboardEvent('keydown', { key: 'Backspace', bubbles: true, cancelable: true });
    document.dispatchEvent(event); fixture.detectChanges();
    expect(event.defaultPrevented).toBeTrue(); expect(navigation.back).not.toHaveBeenCalled();
    expect(fixture.nativeElement.querySelector('[role="dialog"]')).toBeNull();
  });

  it('keeps filters collapsed until opened and closes them on Back', async () => {
    const navigation = TestBed.inject(NavigationService); spyOn(navigation, 'back');
    fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
    const toggle = fixture.nativeElement.querySelector('.filter-toggle') as HTMLButtonElement;
    const form = fixture.nativeElement.querySelector('#series-filters') as HTMLFormElement;
    expect(form.hidden).toBeTrue();
    toggle.focus(); fixture.detectChanges();
    expect(form.hidden).toBeFalse();
    const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    toggle.dispatchEvent(event); fixture.detectChanges();
    expect(form.hidden).toBeTrue();
    expect(document.activeElement).toBe(toggle);
    expect(navigation.back).not.toHaveBeenCalled();
  });

  it('handles the Android back event even while loading or showing an error', () => {
    const navigation = TestBed.inject(NavigationService);
    spyOn(navigation, 'back');
    fixture.componentInstance.archiveMode = true;
    fixture.componentInstance.isLoading = true;
    fixture.componentInstance.error = 'Unavailable';
    const event = new KeyboardEvent('keydown', { key: 'Backspace', cancelable: true });
    fixture.componentInstance.handleKeyboardEvent(event);
    expect(event.defaultPrevented).toBeTrue();
    expect(navigation.back).toHaveBeenCalledWith('/series');
  });

  it('keeps Backspace available for editing the search input', async () => {
    const navigation = TestBed.inject(NavigationService); spyOn(navigation, 'back');
    fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
    const input = fixture.nativeElement.querySelector('input[name="q"]');
    const event = new KeyboardEvent('keydown', { key: 'Backspace', bubbles: true, cancelable: true });
    input.dispatchEvent(event);
    expect(event.defaultPrevented).toBeFalse();
    expect(navigation.back).not.toHaveBeenCalled();
  });

  it('shows a retry action when collection loading fails', async () => {
    service.getShortizleCollections.and.rejectWith(new Error('unavailable'));
    fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role="alert"]').textContent).toContain('Koleksiyonlar yüklenemedi');
    fixture.nativeElement.querySelector('[role="alert"] button').click();
    expect(service.getShortizleCollections).toHaveBeenCalledTimes(2);
  });

  it('restores URL filters and displays empty results without pagination buttons', async () => {
    params.next({ archive: '1', q: 'selam', genres: 'aksiyon', platform: 'reelshort', kind: 'dublaj', sort: 'popular', view: 'list' });
    fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
    expect(service.searchShortizle).toHaveBeenCalledWith({ q: 'selam', genres: ['aksiyon'], platform: 'reelshort', kind: 'dublaj', sort: 'popular', view: 'list', page: 1 });
    expect(fixture.nativeElement.querySelector('[role="status"]').textContent).toContain('dizi bulunamadı');
    expect(fixture.nativeElement.querySelector('.archive-pagination')).toBeNull();
    expect(fixture.componentInstance.hasMoreArchive).toBeFalse();
  });

  const title = (id: string) => ({ id, slug: id, name: id, url: 'https://shortizle.com/icerik/' + id,
    posterUrl: null, description: null, episodeCount: 1, hasDublaj: true, hasAltyazi: false, isAdult: false });
  const page = (number: number, ids: string[], lastPage = 3) => ({ items: ids.map(title), page: number, lastPage,
    perPage: 2, total: 6, options: { genres: [], platforms: [] } });

  it('appends pages on scroll, deduplicates titles and prevents overlapping requests', async () => {
    params.next({ q: 'submitted' });
    service.searchShortizle.and.resolveTo(page(1, ['one', 'two']));
    fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
    let resolve!: (result: ReturnType<typeof page>) => void;
    service.searchShortizle.and.returnValue(new Promise(done => resolve = done));
    fixture.componentInstance.archiveQuery.q = 'unsubmitted edit';
    intersect([{ isIntersecting: true }] as IntersectionObserverEntry[], observer);
    intersect([{ isIntersecting: true }] as IntersectionObserverEntry[], observer);
    expect(service.searchShortizle).toHaveBeenCalledTimes(2);
    expect(service.searchShortizle.calls.mostRecent().args[0]).toEqual(jasmine.objectContaining({ page: 2, q: 'submitted', kind: 'dublaj' }));
    expect(fixture.componentInstance.isLoading).toBeFalse();
    resolve(page(2, ['two', 'three'])); await fixture.whenStable(); fixture.detectChanges();
    expect(fixture.componentInstance.archiveResult!.items.map(item => item.id)).toEqual(['one', 'two', 'three']);
    service.searchShortizle.and.resolveTo(page(3, ['four']));
    intersect([{ isIntersecting: true }] as IntersectionObserverEntry[], observer);
    await fixture.whenStable(); fixture.detectChanges();
    expect(fixture.componentInstance.hasMoreArchive).toBeFalse();
    await fixture.componentInstance.loadNextArchivePage();
    expect(service.searchShortizle).toHaveBeenCalledTimes(3);
    expect(fixture.nativeElement.textContent).toContain('Tüm sonuçlar gösteriliyor');
  });

  it('keeps existing results on a next-page failure and retries the same page', async () => {
    params.next({}); service.searchShortizle.and.resolveTo(page(1, ['one']));
    fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
    service.searchShortizle.and.rejectWith(new Error('offline'));
    await fixture.componentInstance.loadNextArchivePage(); fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.catalog-card').textContent).toContain('one');
    expect(fixture.componentInstance.archiveResult!.page).toBe(1);
    expect(fixture.componentInstance.loadMoreError).toBeTruthy();
    service.searchShortizle.and.resolveTo(page(2, ['two']));
    fixture.nativeElement.querySelector('.archive-load-status button').click();
    await fixture.whenStable(); fixture.detectChanges();
    expect(service.searchShortizle.calls.mostRecent().args[0].page).toBe(2);
    expect(fixture.componentInstance.archiveResult!.items.length).toBe(2);
    expect(fixture.componentInstance.loadMoreError).toBe('');
  });

  it('discards a pending older page after filters change and disconnects on exit', async () => {
    params.next({ q: 'old' }); service.searchShortizle.and.resolveTo(page(1, ['old']));
    fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
    let resolve!: (result: ReturnType<typeof page>) => void;
    service.searchShortizle.and.returnValue(new Promise(done => resolve = done));
    const pending = fixture.componentInstance.loadNextArchivePage();
    service.searchShortizle.and.resolveTo(page(1, ['new']));
    params.next({ q: 'new' });
    resolve(page(2, ['stale'])); await pending; await fixture.whenStable(); fixture.detectChanges();
    expect(fixture.componentInstance.archiveResult!.items.map(item => item.id)).toEqual(['new']);
    expect(fixture.componentInstance.loadingMore).toBeFalse();
    fixture.destroy(); expect(observer.disconnect).toHaveBeenCalled();
  });

  it('resets paging when submitting edited filters and preserves filters for the next page', async () => {
    const router = TestBed.inject(Router); spyOn(router, 'navigate').and.resolveTo(true);
    const component = fixture.componentInstance;
    component.archiveQuery = { q: 'selam', genres: ['aksiyon'], platform: 'reelshort', kind: 'dublaj', sort: 'popular', view: 'grid', page: 5 };
    component.searchArchive();
    expect(router.navigate).toHaveBeenCalledWith(['/series'], { queryParams: { archive: '1', ...component.archiveQuery, page: 1 } });
    component.searchArchive(2);
    expect(router.navigate).toHaveBeenCalledWith(['/series'], { queryParams: { archive: '1', ...component.archiveQuery, page: 2 } });
  });

  it('shows episodes and sends the resolved HLS URL to the player', async () => {
    params.next({ url: 'https://shortizle.com/icerik/example' });
    service.getSeriesDetails.and.resolveTo({ name: 'Example', description: '', image: '', url: '', containsSeason: [{
      seasonNumber: 1, numberOfEpisodes: 1, episode: [{ name: 'Bölüm 1', episodeNumber: 1, url: '/resolver' }]
    }] });
    service.getVideoUrl.and.resolveTo('https://api.example/master.m3u8');
    const router = TestBed.inject(Router);
    spyOn(router, 'navigate').and.resolveTo(true);
    fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Bölüm 1');
    await fixture.componentInstance.playEpisode(fixture.componentInstance.seasons[0].episodes[0], 0);
    expect(router.navigate).toHaveBeenCalledWith(['/player'], { queryParams: {
      url: 'https://api.example/master.m3u8', series: 'https://shortizle.com/icerik/example', season: '1', episode: '1',
      seriesName: 'Example', seriesImage: ''
    } });
  });

  const seriesUrl = 'https://shortizle.com/icerik/example';
  const savedProgress = { series: seriesUrl, name: 'Example', image: '', season: 2, episode: 27, position: 42, updatedAt: 10 };
  const season = (seasonNumber: number, count: number) => ({
    seasonNumber,
    numberOfEpisodes: count,
    episode: Array.from({ length: count }, (_, index) => ({
      name: `Bölüm ${index + 1}`, episodeNumber: index + 1, url: `/season-${seasonNumber}/episode-${index + 1}`
    }))
  });

  async function renderDetails(...seasons: ReturnType<typeof season>[]) {
    params.next({ url: seriesUrl });
    service.getSeriesDetails.and.resolveTo({ name: 'Example', description: '', image: '', url: seriesUrl, containsSeason: seasons });
    service.getVideoUrl.and.resolveTo('https://api.example/master.m3u8');
    fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
  }

  it('opens the saved season and range, marks the episode and offers resume and first-episode actions', async () => {
    const progress = TestBed.inject(SeriesProgressService);
    spyOn(progress, 'get').and.returnValue(savedProgress);
    const router = TestBed.inject(Router);
    spyOn(router, 'navigate').and.resolveTo(true);
    await renderDetails(season(1, 2), season(2, 40));

    const component = fixture.componentInstance;
    const view: HTMLElement = fixture.nativeElement;
    expect(progress.get).toHaveBeenCalledWith(seriesUrl);
    expect(component.selectedSeason?.id).toBe('2');
    expect(component.activeSeasonIndex).toBe(1);
    expect(component.activeEpisodeRangeIndex).toBe(1);
    expect(component.activeEpisodeIndex).toBe(1);
    expect(view.querySelector('.season-tab.selected')?.textContent).toContain('2. Sezon (40)');
    expect(view.querySelector('.resume-episode h3')?.textContent).toBe('Bölüm 27');
    expect(view.querySelector('.resume-badge')?.textContent).toBe('Kaldığın yer');

    const actions = view.querySelectorAll<HTMLButtonElement>('.hero-actions button');
    expect(actions[0].textContent?.trim()).toBe('▶ Devam Et · S2 B27');
    expect(actions[1].textContent?.trim()).toBe('1. Bölümden Başla');
    actions[0].click();
    await fixture.whenStable();
    expect(service.getVideoUrl).toHaveBeenCalledWith('/season-2/episode-27');
    expect(router.navigate).toHaveBeenCalledWith(['/player'], jasmine.objectContaining({
      queryParams: jasmine.objectContaining({ season: 2, episode: 27 })
    }));

    actions[1].click();
    await fixture.whenStable();
    expect(service.getVideoUrl).toHaveBeenCalledWith('/season-1/episode-1');
    expect(router.navigate).toHaveBeenCalledWith(['/player'], jasmine.objectContaining({
      queryParams: jasmine.objectContaining({ season: '1', episode: '1' })
    }));
  });

  it('pages long seasons and navigates only the visible episodes using the rendered column count', async () => {
    const router = TestBed.inject(Router);
    spyOn(router, 'navigate').and.resolveTo(true);
    await renderDetails(season(1, 50), season(2, 25));
    const view: HTMLElement = fixture.nativeElement;
    const component = fixture.componentInstance;
    const ranges = view.querySelectorAll<HTMLButtonElement>('.episode-ranges button');
    expect(Array.from(ranges, range => range.textContent?.trim())).toEqual(['1–25', '26–50']);
    expect(view.querySelector('.hero-primary')?.textContent?.trim()).toBe('▶ 1. Bölümü İzle');
    expect(view.querySelectorAll('.episode-card').length).toBe(25);
    expect(view.querySelector('.episode-card h3')?.textContent).toBe('Bölüm 1');
    ranges[1].click();
    fixture.detectChanges();
    expect(ranges[1].getAttribute('aria-pressed')).toBe('true');
    expect(view.querySelector('.episode-card h3')?.textContent).toBe('Bölüm 26');
    expect(component.activeEpisodeIndex).toBe(0);

    const cards = view.querySelectorAll<HTMLElement>('.episode-card');
    cards.forEach((card, index) => spyOn(card, 'getBoundingClientRect').and.returnValue(
      new DOMRect(index % 2 * 120, Math.floor(index / 2) * 100, 120, 100)));
    component.handleKeyboardEvent(new KeyboardEvent('keydown', { key: 'ArrowDown' }));
    component.handleKeyboardEvent(new KeyboardEvent('keydown', { key: 'ArrowDown' }));
    expect(component.activeEpisodeIndex).toBe(2);
    component.handleKeyboardEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    await fixture.whenStable();
    expect(service.getVideoUrl).toHaveBeenCalledWith('/season-1/episode-28');

    component.selectSeason(1);
    fixture.detectChanges();
    expect(view.querySelector('.episode-ranges')).toBeNull();
    expect(view.querySelectorAll('.episode-card').length).toBe(25);
  });

  it('switches catalog modes, toggles the filters and clears submitted filter chips', async () => {
    const router = TestBed.inject(Router);
    spyOn(router, 'navigate').and.callFake(async (_commands, extras) => {
      params.next(extras?.queryParams ?? {});
      return true;
    });
    fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
    const view: HTMLElement = fixture.nativeElement;
    const [discover, collections] = Array.from(view.querySelectorAll<HTMLButtonElement>('.catalog-switcher button'));
    const toggle = view.querySelector<HTMLButtonElement>('.filter-toggle')!;
    const form = view.querySelector<HTMLFormElement>('#series-filters')!;

    discover.click();
    await fixture.whenStable(); fixture.detectChanges();
    expect(discover.getAttribute('aria-pressed')).toBe('true');
    expect(form.hidden).toBeTrue();
    toggle.click(); fixture.detectChanges();
    expect(form.hidden).toBeFalse();
    toggle.click(); fixture.detectChanges();
    expect(form.hidden).toBeTrue();
    collections.click();
    await fixture.whenStable(); fixture.detectChanges();
    expect(collections.getAttribute('aria-pressed')).toBe('true');
    expect(fixture.componentInstance.archiveMode).toBeFalse();

    service.searchShortizle.and.resolveTo({ ...page(1, []), options: {
      genres: [{ value: 'aksiyon', label: 'Aksiyon' }], platforms: [{ value: 'reelshort', label: 'ReelShort' }]
    } });
    params.next({ archive: '1', q: 'selam', genres: 'aksiyon', platform: 'reelshort', kind: 'altyazi', sort: 'new' });
    await fixture.whenStable(); fixture.detectChanges();
    const chips = Array.from(view.querySelectorAll('.active-filters span'), chip => chip.textContent);
    expect(chips).toEqual(['selam', 'Aksiyon', 'ReelShort', 'Altyazılı', 'En yeni']);
    view.querySelector<HTMLButtonElement>('.active-filters button')!.click();
    await fixture.whenStable(); fixture.detectChanges();
    expect(service.searchShortizle.calls.mostRecent().args[0]).toEqual({
      q: '', genres: [], platform: '', kind: 'dublaj', sort: 'popular', view: 'grid', page: 1
    });
    expect(view.querySelector('.active-filters button')).toBeNull();
  });

  it('resumes episode on continue-card click and opens detail/remove via action sheet', async () => {
    const progress = TestBed.inject(SeriesProgressService);
    const key = 'series_progress_v1';
    const original = localStorage.getItem(key);
    localStorage.removeItem(key);
    try {
      progress.save(savedProgress);
      const other = { ...savedProgress, series: seriesUrl + '-other', name: 'Other', updatedAt: 1 };
      progress.save(other);
      spyOn(progress, 'remove').and.callThrough();
      const resumeSpy = spyOn(fixture.componentInstance, 'resumeSeries').and.resolveTo();
      fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
      const view: HTMLElement = fixture.nativeElement;
      const card = view.querySelector<HTMLButtonElement>('.continue-card')!;

      card.click();
      expect(resumeSpy).toHaveBeenCalledOnceWith(savedProgress);

      const navSpy = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
      card.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
      fixture.detectChanges();
      view.querySelector<HTMLButtonElement>('.sheet-btn.primary')!.click();
      expect(navSpy).toHaveBeenCalledWith(['/series'], { queryParams: { url: seriesUrl } });

      card.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
      fixture.detectChanges();
      const removeBtn = view.querySelector<HTMLButtonElement>('.sheet-btn.danger')!;
      expect(removeBtn).toBeTruthy();
      removeBtn.click();
      fixture.detectChanges();

      expect(progress.remove).toHaveBeenCalledOnceWith(seriesUrl);
      expect(progress.list()).toEqual([other]);
      expect(fixture.componentInstance.continueWatching).toEqual([other]);
      expect(view.querySelectorAll('.continue-item').length).toBe(1);
      expect(service.getSeriesDetails).not.toHaveBeenCalled();
    } finally {
      if (original === null) localStorage.removeItem(key);
      else localStorage.setItem(key, original);
    }
  });
});
