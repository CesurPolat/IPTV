import { PlaybackTiming } from './playback-timing';

describe('PlaybackTiming', () => {
  let send: jasmine.Spy<typeof fetch>;

  beforeEach(() => {
    send = spyOn(window, 'fetch').and.resolveTo(new Response());
  });

  function lastReport() {
    return JSON.parse(send.calls.mostRecent().args[1]!.body as string);
  }

  it('reports one presented frame and ignores callbacks from replaced sources', () => {
    const timing = new PlaybackTiming('tv');
    const video = document.createElement('video');
    const request = spyOn(video, 'requestVideoFrameCallback').and.returnValue(1);
    const cancel = spyOn(video, 'cancelVideoFrameCallback');

    timing.begin();
    timing.playing(video);
    const previous = request.calls.mostRecent().args[0];
    timing.begin();
    expect(cancel).toHaveBeenCalledWith(1);
    previous(0, {} as VideoFrameCallbackMetadata);
    expect(send).not.toHaveBeenCalled();

    timing.playing(video);
    request.calls.mostRecent().args[0](0, {} as VideoFrameCallbackMetadata);
    timing.playing(video);
    expect(send.calls.count()).toBe(1);
    expect(lastReport()).toEqual({ surface: 'tv', outcome: 'frame', elapsedMs: jasmine.any(Number) });
  });

  it('uses the playing event for audio and reports a later playback error once', () => {
    const timing = new PlaybackTiming('radio');
    timing.begin();
    timing.playing();
    expect(lastReport().outcome).toBe('playing');
    timing.error(1);
    expect(send.calls.count()).toBe(1);
    timing.error(3);
    timing.error(3);
    expect(send.calls.count()).toBe(2);
    expect(lastReport()).toEqual({ surface: 'radio', outcome: 'error', errorCode: 3 });
  });
});
