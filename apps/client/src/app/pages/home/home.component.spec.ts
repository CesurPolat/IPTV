import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, UrlTree, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { SeriesProgress, SeriesProgressService } from '../../services/series-progress.service';
import { Channel, TvChannelsService } from '../../services/tv-channels.service';
import { HomeComponent } from './home.component';

describe('HomeComponent', () => {
  let fixture: ComponentFixture<HomeComponent>;
  let router: Router;
  let navigate: jasmine.Spy;
  let list: jasmine.Spy;

  const channel: Channel = {
    id: 'channel', name: 'Kanal 1', category: 'TVChannel', source: '', poster: '', originalIndex: 7
  };

  beforeEach(() => {
    list = jasmine.createSpy('list').and.returnValue([]);
    TestBed.configureTestingModule({
      imports: [HomeComponent],
      providers: [
        provideRouter([]),
        { provide: TvChannelsService, useValue: { loadChannels: () => of([channel]) } },
        { provide: SeriesProgressService, useValue: { list } }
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
