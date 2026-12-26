import { environment } from '../../environments/environment';

type Surface = 'series' | 'tv' | 'radio';
type PlaybackOutcome = 'frame' | 'playing' | 'error';

export class PlaybackTiming {
  private startedAt?: number;
  private pendingFrame?: { video: HTMLVideoElement; id: number };
  private generation = 0;
  private active = false;

  constructor(private readonly surface: Surface) {}

  begin(): void {
    this.cancel();
    this.active = true;
    this.startedAt = performance.now();
  }

  playing(video?: HTMLVideoElement): void {
    if (this.startedAt === undefined || this.pendingFrame) return;
    if (typeof video?.requestVideoFrameCallback !== 'function') {
      this.finish('playing');
      return;
    }
    const generation = this.generation;
    const id = video.requestVideoFrameCallback(() => {
      if (generation !== this.generation) return;
      this.pendingFrame = undefined;
      this.finish('frame');
    });
    this.pendingFrame = { video, id };
  }

  error(code?: number): void {
    if (code === 1 || !this.active) return; // MEDIA_ERR_ABORTED is a user or source cancellation.
    const elapsedMs = this.elapsed();
    this.cancel();
    this.report('error', elapsedMs, code);
  }

  cancel(): void {
    const frame = this.pendingFrame;
    frame?.video.cancelVideoFrameCallback?.(frame.id);
    this.pendingFrame = undefined;
    this.startedAt = undefined;
    this.active = false;
    this.generation++;
  }

  private finish(outcome: 'frame' | 'playing'): void {
    const elapsedMs = this.elapsed();
    this.startedAt = undefined;
    if (elapsedMs !== undefined) this.report(outcome, elapsedMs);
  }

  private elapsed(): number | undefined {
    return this.startedAt === undefined ? undefined : Math.min(300000, Math.round(performance.now() - this.startedAt));
  }

  private report(outcome: PlaybackOutcome, elapsedMs?: number, errorCode?: number): void {
    void fetch(`${environment.baseUrl}/telemetry/playback`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ surface: this.surface, outcome, elapsedMs, errorCode }),
      keepalive: true
    }).catch(() => { /* Telemetry is best effort. */ });
  }
}
