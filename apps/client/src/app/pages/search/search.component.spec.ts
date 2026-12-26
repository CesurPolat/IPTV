import { Component } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { MetadataDetail, MetadataSearchItem, MetadataSearchResponse, MetadataService } from '../../services/metadata.service';
import { ShortizleSearchResult, ShortizleTitle, TvChannelsService } from '../../services/tv-channels.service';
import { SearchComponent } from './search.component';

@Component({ standalone: true, template: '' })
class DestinationComponent {}

describe('SearchComponent', () => {
  let metadataSearch: jasmine.Spy<MetadataService['search']>;
  let channels: jasmine.SpyObj<TvChannelsService>;
  let harness: RouterTestingHarness;
  let router: Router;

  const item: MetadataSearchItem = {
    id: 42, mediaType: 'tv', title: 'Gölge', originalTitle: 'Shadow', overview: 'Bir dizi.',
    posterUrl: null, backdropUrl: null, releaseYear: '2024', voteAverage: 8.4, voteCount: 12
  };
  const detail: MetadataDetail = {
    ...item, imdbId: 'tt123', imdbUrl: 'https://www.imdb.com/title/tt123/', genres: ['Dram'],
    tagline: null, status: null, runtimeMinutes: 45, numberOfSeasons: 2, numberOfEpisodes: 12
  };
  const shortItem: ShortizleTitle = {
    id: '23', slug: 'kisa', name: 'Kısa Dizi', url: 'https://shortizle.com/icerik/kisa',
    posterUrl: null, description: null, episodeCount: 60, hasDublaj: true, hasAltyazi: false, isAdult: false
  };
  const shortResponse: ShortizleSearchResult = {
    items: [shortItem], page: 1, lastPage: 1, perPage: 20, total: 1, options: { genres: [], platforms: [] }
  };

  beforeEach(async () => {
    localStorage.removeItem('searchTmdbLayout');
    channels = jasmine.createSpyObj('TvChannelsService', ['searchShortizle', 'searchContent', 'findProviderMatches']);
    channels.searchShortizle.and.resolveTo(shortResponse);
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([
          { path: 'search', component: SearchComponent },
          { path: 'series', component: DestinationComponent },
          { path: 'player', component: DestinationComponent },
          { path: 'home', component: DestinationComponent }
        ]),
        { provide: TvChannelsService, useValue: channels }
      ]
    });
    metadataSearch = spyOn(TestBed.inject(MetadataService), 'search')
      .and.resolveTo({ query: item.title, configured: true, items: [item] });
    router = TestBed.inject(Router);
    harness = await RouterTestingHarness.create();
  });

  const root = () => harness.routeNativeElement!;
  const sections = () => Array.from(root().querySelectorAll<HTMLElement>('.search-section'));
  const cards = () => Array.from(root().querySelectorAll<HTMLElement>('.result-card'));
  const dialog = () => root().querySelector('dialog')!;
  const render = async () => {
    await new Promise<void>(resolve => setTimeout(resolve, 0));
    await harness.fixture.whenStable();
    harness.detectChanges();
  };

  it('shows Short and Dizi & Film sections stacked together without waiting on each other', async () => {
    let resolveShorts!: (result: ShortizleSearchResult) => void;
    channels.searchShortizle.and.returnValue(new Promise(resolve => { resolveShorts = resolve; }));

    await harness.navigateByUrl('/search?q=G%C3%B6lge', SearchComponent);
    await render();

    expect(channels.searchContent).not.toHaveBeenCalled();
    expect(sections().map(s => s.querySelector('h2')?.textContent?.trim())).toEqual(['Kısa Dizi', 'Dizi & Film']);
    expect(sections()[1].querySelectorAll('.result-card').length).toBe(1);
    expect(sections()[1].textContent).toContain('★ 8.4');

    resolveShorts(shortResponse);
    await render();
    expect(sections()[0].querySelector('.shorts-slider')).not.toBeNull();
    expect(sections()[0].querySelectorAll('.result-card').length).toBe(1);
    expect(sections()[0].textContent).toContain(shortItem.name);
    const shortLink = sections()[0].querySelector<HTMLAnchorElement>('.result-card')!;
    expect(shortLink.pathname).toBe('/series');
    expect(router.parseUrl(shortLink.getAttribute('href')!).queryParams['url']).toBe(shortItem.url);
  });

  it('reopens cached TMDB detail after navigation and restores focus on Escape', async () => {
    const searchUrl = '/search?q=G%C3%B6lge';
    const http = TestBed.inject(HttpTestingController);
    await harness.navigateByUrl(searchUrl, SearchComponent);
    await render();
    const opener = cards()[1];
    opener.click();
    http.expectOne(request => request.url.endsWith('/Metadata/Detail')
      && request.params.get('mediaType') === item.mediaType
      && request.params.get('id') === String(item.id)).flush(detail);
    await render();

    expect(dialog().open).toBeTrue();
    expect(dialog().textContent).toContain('Shadow');
    expect(dialog().textContent).toContain('2 sezon');
    expect(dialog().textContent).toContain('45 dk');
    expect(dialog().querySelector<HTMLAnchorElement>('.imdb-link')?.href).toBe(detail.imdbUrl!);
    expect(channels.findProviderMatches).not.toHaveBeenCalled();

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }));
    expect(dialog().open).toBeFalse();
    expect(document.activeElement).toBe(opener);

    await harness.navigateByUrl('/home', DestinationComponent);
    await harness.navigateByUrl(searchUrl, SearchComponent);
    await render();
    cards()[1].click();
    await render();

    expect(dialog().open).toBeTrue();
    expect(dialog().textContent).toContain('45 dk');
    http.expectNone(request => request.url.endsWith('/Metadata/Detail'));
    http.verify();
  });

  it('keeps Short results visible even when TMDB is unconfigured', async () => {
    metadataSearch.and.resolveTo({ query: item.title, configured: false, items: [] });
    await harness.navigateByUrl('/search?q=G%C3%B6lge', SearchComponent);
    await render();

    expect(sections()[0].querySelectorAll('.result-card').length).toBe(1);
    expect(sections()[1].textContent).toContain('TMDB yapılandırılmamış.');
  });

  it('navigates home on Backspace when the search input is focused and empty', async () => {
    await harness.navigateByUrl('/search', SearchComponent);
    await render();
    const input = root().querySelector<HTMLInputElement>('input[type="search"]')!;
    input.focus();

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Backspace', cancelable: true }));
    await render();
    expect(router.url).toBe('/home');
  });

  it('uses list layout for Dizi & Film when configured in settings', async () => {
    localStorage.setItem('searchTmdbLayout', 'list');
    await harness.navigateByUrl('/search?q=G%C3%B6lge', SearchComponent);
    await render();

    expect(sections()[1].querySelector('.tmdb-list')).not.toBeNull();
    expect(sections()[1].querySelector('.row-overview')?.textContent).toContain(item.overview);
    localStorage.removeItem('searchTmdbLayout');
  });
});
