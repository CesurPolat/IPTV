import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, UrlTree, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { SeriesProgress, SeriesProgressService } from '../../services/series-progress.service';
import { Channel, ShortizleTitle, TvChannelsService } from '../../services/tv-channels.service';
import { HomeComponent } from './home.component';

describe('HomeComponent', () => {
  let fixture: ComponentFixture<HomeComponent>;
  let router: Router;
  let navigate: jasmine.Spy;
  let list: jasmine.Spy;
  let remove: jasmine.Spy;
  let getShortizleCollections: jasmine.Spy<TvChannelsService['getShortizleCollections']>;

  const channel: Channel = {
    id: 'channel', name: 'Kanal 1', category: 'TVChannel', source: '', poster: '', originalIndex: 7
  };

  beforeEach(() => {
    list = jasmine.createSpy('list').and.returnValue([]);
    remove = jasmine.createSpy('remove');
    getShortizleCollections = jasmine.createSpy('getShortizleCollections').and.resolveTo({ heading: '', collections: [] });
    TestBed.configureTestingModule({
      imports: [HomeComponent],
      providers: [
        provideRouter([]),
        { provide: TvChannelsService, useValue: { loadChannels: () => of([channel]), getShortizleCollections } },
        { provide: SeriesProgressService, useValue: { list, remove } }
      ]
    });
    router = TestBed.inject(Router);
    navigate = spyOn(router, 'navigateByUrl').and.resolveTo(true);
  });

  function render(): void {
    fixture = TestBed.createComponent(HomeComponent);
    fixture.detectChanges();
  }

  function press(key: string): void {
    const target = document.activeElement ?? document.body;
    target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
  }

  function expectFocus(id: string): void {
    expect(document.activeElement).toBe(fixture.nativeElement.querySelector(`[data-home="${id}"]`));
  }

  function expectRoute(path: string): void {
    const url = navigate.calls.mostRecent().args[0] as UrlTree;
    expect(router.serializeUrl(url)).toBe(path);
  }

  it('focuses the live TV hero initially and opens its first channel with Enter', () => {
    render();
    expectFocus('tv');
    press('Enter');
    expectRoute('/tv/7');
  });

  it('moves directly up to Search and right to Voice Search', () => {
    render();
    press('ArrowUp');
    expectFocus('search');
    press('Enter');
    expectRoute('/search');
    press('ArrowRight');
    expectFocus('voice');
  });

  it('opens Series, Radio and Settings with the D-pad and Enter', () => {
    render();
    press('ArrowRight');
    expectFocus('series');
    press('Enter');
    expectRoute('/series');

    press('ArrowDown');
    expectFocus('radio');
    press('Enter');
    expectRoute('/radio');

    press('ArrowRight');
    expectFocus('settings');
    press('Enter');
    expectRoute('/settings');
  });

  it('shows series progress and resumes playback on short Enter', () => {
    const item: SeriesProgress = {
      series: '/example', name: 'Örnek Dizi', image: '', season: 2, episode: 3, position: 30, updatedAt: 1
    };
    list.and.returnValue([item]);
    render();
    const resumeSpy = spyOn(fixture.componentInstance, 'resumeSeries').and.resolveTo();
    const shelf = fixture.nativeElement.querySelector('[aria-labelledby="continue-heading"]');
    expect(shelf.textContent).toContain('Örnek Dizi');
    expect(shelf.textContent).toContain('S2 · B3');
    expect(shelf.querySelector('img').getAttribute('src')).toBe('assets/poster.png');

    press('ArrowDown');
    expect(document.activeElement).toBe(shelf.querySelector('a'));
    press('Enter');
    window.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', bubbles: true, cancelable: true }));
    expect(resumeSpy).toHaveBeenCalledOnceWith(item);
    press('ArrowDown');
    expect(document.activeElement).toBe(fixture.nativeElement.querySelector('[data-shelf="channels"]'));
  });

  it('opens action sheet on Enter long-press over a progress card', (done) => {
    const item: SeriesProgress = {
      series: '/example', name: 'Örnek Dizi', image: '', season: 2, episode: 3, position: 30, updatedAt: 1
    };
    list.and.returnValue([item]);
    render();
    press('ArrowDown');
    press('Enter');
    setTimeout(() => {
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('.action-sheet')).toBeTruthy();
      window.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', bubbles: true, cancelable: true }));
      expect(navigate).not.toHaveBeenCalled();
      done();
    }, 500);
  });

  it('hides the progress shelf when empty and moves directly to quick channels', () => {
    render();
    expect(fixture.nativeElement.querySelector('[aria-labelledby="continue-heading"]')).toBeNull();
    press('ArrowDown');
    expect(document.activeElement).toBe(fixture.nativeElement.querySelector('[data-shelf="channels"]'));
    press('ArrowUp');
    expectFocus('tv');
  });

  it('shows every saved series in a horizontal shelf and keeps all remaining records after removal', () => {
    const items: SeriesProgress[] = Array.from({ length: 9 }, (_, index) => ({
      series: '/series-' + index, name: 'Dizi ' + index, image: '',
      season: 1, episode: 2, position: 30, updatedAt: 9 - index
    }));
    list.and.returnValue(items);
    render();

    const shelf: HTMLElement = fixture.nativeElement.querySelector('.progress-shelf');
    shelf.style.width = '320px';
    const cards = Array.from(shelf.querySelectorAll<HTMLElement>('.progress-card'));
    expect(cards.map(card => card.querySelector('strong')?.textContent)).toEqual(items.map(item => item.name));
    expect(shelf.scrollWidth).toBeGreaterThan(shelf.clientWidth);

    const scroll = spyOn(shelf, 'scrollBy');
    shelf.parentElement!.querySelector<HTMLButtonElement>('.shelf-arrow.next')!.click();
    expect((scroll.calls.mostRecent().args[0] as ScrollToOptions).left).toBeGreaterThan(0);
    shelf.parentElement!.querySelector<HTMLButtonElement>('.shelf-arrow.prev')!.click();
    expect((scroll.calls.mostRecent().args[0] as ScrollToOptions).left).toBeLessThan(0);

    cards[0].focus({ preventScroll: true });
    for (let index = 1; index < cards.length; index++) press('ArrowRight');
    expect(document.activeElement).toBe(cards[8]);

    list.and.returnValue(items.slice(1));
    fixture.componentInstance.removeContinueWatching(items[0]);
    fixture.detectChanges();
    expect(remove).toHaveBeenCalledOnceWith(items[0].series);
    expect(shelf.querySelectorAll('.progress-card').length).toBe(8);
  });

  it('loads collection shelves below quick channels and opens a title with the D-pad', async () => {
    const title: ShortizleTitle = {
      id: '1', slug: 'ornek', name: 'Örnek Dizi', url: 'https://shortizle.com/icerik/ornek',
      posterUrl: null, description: null, episodeCount: 12, hasDublaj: true, hasAltyazi: true, isAdult: true
    };
    const nextTitle = { ...title, id: '2', slug: 'yeni', name: 'Yeni Dizi', url: 'https://shortizle.com/icerik/yeni' };
    getShortizleCollections.and.resolveTo({
      heading: 'Koleksiyonlar',
      collections: [
        { key: 'popular', title: 'Popüler', items: [title, nextTitle] },
        { key: 'empty', title: 'Boş Raf', items: [] },
        { key: 'new', title: 'Yeni Diziler', items: [title, nextTitle] }
      ]
    });
    render();
    const view: HTMLElement = fixture.nativeElement;
    press('ArrowDown');
    expect(document.activeElement).toBe(view.querySelector('[data-shelf="channels"]'));
    expect(view.querySelector('.collection-shelf')).toBeNull();
    await fixture.whenStable();
    fixture.detectChanges();

    const shelves = Array.from(view.querySelectorAll<HTMLElement>('.collection-shelf'));
    expect(shelves.map(shelf => shelf.closest('section')?.querySelector('h2')?.textContent?.trim())).toEqual(['Popüler', 'Yeni Diziler']);
    const firstCards = shelves[0].querySelectorAll('.collection-card');
    const secondCards = shelves[1].querySelectorAll<HTMLElement>('.collection-card');
    const topScroll = spyOn(shelves[0], 'scrollBy');
    const bottomScroll = spyOn(shelves[1], 'scrollBy');
    shelves[1].parentElement!.querySelector<HTMLButtonElement>('.shelf-arrow.next')!.click();
    expect(bottomScroll.calls.count()).toBe(1);
    expect((bottomScroll.calls.mostRecent().args[0] as ScrollToOptions).left).toBeGreaterThan(0);
    expect(topScroll).not.toHaveBeenCalled();
    bottomScroll.calls.reset();

    expect(firstCards[0].textContent).toContain('12 bölüm · 18+');
    expect(firstCards[0].textContent).toContain('Dublaj');
    expect(firstCards[0].textContent).toContain('Altyazı');
    expect(firstCards[0].querySelector('img')?.getAttribute('src')).toBe('assets/poster.png');

    press('ArrowDown');
    expect(document.activeElement).toBe(firstCards[0]);
    press('ArrowRight');
    expect(document.activeElement).toBe(firstCards[1]);
    press('ArrowDown');
    expect(document.activeElement).toBe(secondCards[0]);
    expect(topScroll).not.toHaveBeenCalled();
    expect(bottomScroll).not.toHaveBeenCalled();
    press('ArrowRight');
    expect(document.activeElement).toBe(secondCards[1]);
    press('ArrowUp');
    expect(document.activeElement).toBe(firstCards[1]);
    press('ArrowLeft');
    expect(document.activeElement).toBe(firstCards[0]);
    press('ArrowDown');
    expect(document.activeElement).toBe(secondCards[1]);
    press('Enter');
    const url = navigate.calls.mostRecent().args[0] as UrlTree;
    expect(url.root.children['primary'].segments.map(segment => segment.path)).toEqual(['series']);
    expect(url.queryParams).toEqual({ url: nextTitle.url });

    topScroll.calls.reset();
    bottomScroll.calls.reset();
    shelves[1].style.width = '180px';
    secondCards[0].focus({ preventScroll: true });
    press('ArrowRight');
    expect(bottomScroll.calls.count()).toBe(1);
    const options = bottomScroll.calls.mostRecent().args[0] as ScrollToOptions;
    expect(options.left).toBeGreaterThan(0);
    expect(topScroll).not.toHaveBeenCalled();
  });

  it('opens Search with the slash shortcut', () => {
    render();
    press('/');
    expectRoute('/search');
  });

  it('starts Search with the typed character as the query', () => {
    render();
    press('ş');
    expectRoute('/search?q=%C5%9F');
  });
});
