import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { ActivatedRoute, Router } from '@angular/router';
import { EMPTY } from 'rxjs';
import { TvChannelsService } from '../../services/tv-channels.service';
import { TvComponent } from './tv.component';

describe('Live TV controls', () => {
  let fixture: ComponentFixture<TvComponent>;
  let component: TvComponent;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [TvComponent],
      providers: [
        { provide: TvChannelsService, useValue: { loadChannels: () => EMPTY } },
        { provide: ActivatedRoute, useValue: {} },
        { provide: Router, useValue: {} }
      ]
    });
    fixture = TestBed.createComponent(TvComponent);
    component = fixture.componentInstance;
    component.player = { paused: () => false, dispose: () => {} };
    fixture.detectChanges();
  });

  it('hides the cursor while idle, wakes on mouse movement, and keeps the menu visible', fakeAsync(() => {
    const container = fixture.nativeElement.querySelector('.video-container') as HTMLElement;
    const video = container.querySelector('video') as HTMLVideoElement;
    const moveMouse = (clientX: number) => container.dispatchEvent(new MouseEvent('mousemove', { clientX }));

    moveMouse(50);
    tick(2000);
    moveMouse(50);
    tick(1000);
    fixture.detectChanges();
    expect(component.showPlayerControls).toBeFalse();
    expect(getComputedStyle(video).cursor).toBe('none');

    moveMouse(51);
    expect(component.showPlayerControls).toBeTrue();
    component.toggleChannelMenu();
    tick(3000);
    expect(component.showPlayerControls).toBeTrue();
    component.toggleChannelMenu();
    tick(3000);
    expect(component.showPlayerControls).toBeFalse();
    fixture.destroy();
  }));

  it('preserves browser shortcuts and native keyboard activation of focused buttons', fakeAsync(() => {
    const button = fixture.nativeElement.querySelector('button') as HTMLButtonElement;
    const shortcut = new KeyboardEvent('keydown', { key: 'ArrowLeft', altKey: true, bubbles: true, cancelable: true });
    const tab = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
    const enter = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });

    button.dispatchEvent(shortcut);
    button.dispatchEvent(tab);
    button.dispatchEvent(enter);
    expect(shortcut.defaultPrevented).toBeFalse();
    expect(tab.defaultPrevented).toBeFalse();
    expect(enter.defaultPrevented).toBeFalse();
    fixture.destroy();
  }));
});
