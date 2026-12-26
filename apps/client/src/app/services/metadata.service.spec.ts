import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { environment } from '../../environments/environment';
import { MetadataDetail, MetadataMediaType, MetadataService } from './metadata.service';

describe('MetadataService detail cache', () => {
  const url = `${environment.baseUrl}/Metadata/Detail`;
  const detail: MetadataDetail = {
    id: 42, mediaType: 'tv', title: 'Shadow', originalTitle: 'Shadow', overview: '',
    posterUrl: null, backdropUrl: null, releaseYear: '2024', voteAverage: 8.4, voteCount: 12,
    imdbId: null, imdbUrl: null, tagline: null, status: null, runtimeMinutes: 45,
    numberOfSeasons: 2, numberOfEpisodes: 12, genres: ['Drama']
  };

  let service: MetadataService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(MetadataService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  function expectDetailRequest(mediaType: MetadataMediaType, id: number) {
    return http.expectOne(request => request.method === 'GET' && request.url === url
      && request.params.get('mediaType') === mediaType && request.params.get('id') === String(id));
  }

  it('shares the first request and serves later reads without another HTTP call', async () => {
    const first = service.getDetail('tv', 42);
    const concurrent = service.getDetail('tv', 42);
    expectDetailRequest('tv', 42).flush(detail);

    expect(await first).toEqual(detail);
    expect(await concurrent).toEqual(detail);
    expect(await service.getDetail('tv', 42)).toEqual(detail);
    http.expectNone(request => request.url === url);
  });

  it('caches TV and movie details separately when they share an ID', async () => {
    const tv = service.getDetail('tv', 42);
    expectDetailRequest('tv', 42).flush(detail);
    await tv;

    const movieDetail: MetadataDetail = { ...detail, mediaType: 'movie' };
    const movie = service.getDetail('movie', 42);
    expectDetailRequest('movie', 42).flush(movieDetail);
    await movie;

    expect(await service.getDetail('tv', 42)).toEqual(detail);
    expect(await service.getDetail('movie', 42)).toEqual(movieDetail);
    http.expectNone(request => request.url === url);
  });

  it('retries details after a failed request', async () => {
    const failure = service.getDetail('tv', 42);
    expectDetailRequest('tv', 42).flush('', { status: 503, statusText: 'Unavailable' });
    await expectAsync(failure).toBeRejected();

    const retry = service.getDetail('tv', 42);
    expectDetailRequest('tv', 42).flush(detail);
    expect(await retry).toEqual(detail);
  });
});
