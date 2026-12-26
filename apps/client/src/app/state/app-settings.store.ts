import { Injectable, computed, signal } from '@angular/core';

export type TvChannelFilterMode = 'all' | 'include' | 'exclude';
type SearchTmdbLayout = 'grid' | 'list';

const keys = {
  onlyLive: 'onlyLiveEnabled',
  archillectTv: 'archillectTvEnabled',
  channelAutoSwitch: 'channelAutoSwitchEnabled',
  searchTmdbLayout: 'searchTmdbLayout',
  preferredAudioGroup: 'player_preferred_audio_group_v1',
  tvChannelFilterMode: 'tvChannelFilterMode',
  selectedTvChannelIds: 'tvChannelFilterIds'
} as const;

@Injectable({ providedIn: 'root' })
export class AppSettingsStore {
  private readonly onlyLiveState = signal(true);
  private readonly archillectTvState = signal(true);
  private readonly channelAutoSwitchState = signal(false);
  private readonly searchTmdbLayoutState = signal<SearchTmdbLayout>('grid');
  private readonly preferredAudioGroupState = signal('');
  private readonly tvChannelFilterModeState = signal<TvChannelFilterMode>('all');
  private readonly selectedTvChannelIdsState = signal<ReadonlySet<string>>(new Set());

  readonly onlyLive = this.onlyLiveState.asReadonly();
  readonly archillectTv = computed(() => this.onlyLive() && this.archillectTvState());
  readonly channelAutoSwitch = this.channelAutoSwitchState.asReadonly();
  readonly searchTmdbLayout = this.searchTmdbLayoutState.asReadonly();
  readonly preferredAudioGroup = this.preferredAudioGroupState.asReadonly();
  readonly tvChannelFilterMode = this.tvChannelFilterModeState.asReadonly();
  readonly selectedTvChannelIds = this.selectedTvChannelIdsState.asReadonly();

  constructor() {
    this.reloadFromStorage();
  }

  setOnlyLive(enabled: boolean): void {
    this.onlyLiveState.set(enabled);
    this.write(keys.onlyLive, String(enabled));
    if (!enabled) this.setArchillectTv(false);
  }

  setArchillectTv(enabled: boolean): void {
    if (enabled && !this.onlyLive()) return;
    this.archillectTvState.set(enabled);
    this.write(keys.archillectTv, String(enabled));
  }

  setChannelAutoSwitch(enabled: boolean): void {
    this.channelAutoSwitchState.set(enabled);
    this.write(keys.channelAutoSwitch, String(enabled));
  }

  setSearchTmdbLayout(layout: SearchTmdbLayout): void {
    this.searchTmdbLayoutState.set(layout);
    this.write(keys.searchTmdbLayout, layout);
  }

  setPreferredAudioGroup(group: string): void {
    this.preferredAudioGroupState.set(group);
    this.write(keys.preferredAudioGroup, group);
  }

  setTvChannelFilterMode(mode: TvChannelFilterMode): void {
    this.tvChannelFilterModeState.set(mode);
    this.write(keys.tvChannelFilterMode, mode);
  }

  toggleTvChannelId(id: string): void {
    const ids = new Set(this.selectedTvChannelIds());
    if (!ids.delete(id)) ids.add(id);
    this.selectedTvChannelIdsState.set(ids);
    this.write(keys.selectedTvChannelIds, JSON.stringify([...ids]));
  }

  reloadFromStorage(): void {
    const onlyLive = (this.read(keys.onlyLive) ?? 'true') === 'true';
    const archillectTv = this.read(keys.archillectTv) ?? 'true';
    const filterMode = this.read(keys.tvChannelFilterMode);
    this.onlyLiveState.set(onlyLive);
    this.archillectTvState.set(onlyLive && archillectTv === 'true');
    if (!onlyLive && archillectTv !== 'false') this.setArchillectTv(false);
    this.channelAutoSwitchState.set(this.read(keys.channelAutoSwitch) === 'true');
    this.searchTmdbLayoutState.set(this.read(keys.searchTmdbLayout) === 'list' ? 'list' : 'grid');
    this.preferredAudioGroupState.set(this.read(keys.preferredAudioGroup) ?? '');
    this.tvChannelFilterModeState.set(filterMode === 'include' || filterMode === 'exclude' ? filterMode : 'all');
    this.selectedTvChannelIdsState.set(this.readSelectedTvChannelIds());
  }

  private readSelectedTvChannelIds(): ReadonlySet<string> {
    try {
      const parsed: unknown = JSON.parse(this.read(keys.selectedTvChannelIds) ?? '[]');
      if (Array.isArray(parsed)) {
        return new Set(parsed.filter((id): id is string => typeof id === 'string'));
      }
    } catch {
      // Invalid saved selections fall back to an empty set.
    }
    return new Set();
  }

  private read(key: string): string | null {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  }

  private write(key: string, value: string): void {
    try {
      localStorage.setItem(key, value);
    } catch {
      // In-memory settings still work when storage is unavailable.
    }
  }
}
