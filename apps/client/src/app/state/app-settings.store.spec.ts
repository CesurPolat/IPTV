import { AppSettingsStore } from './app-settings.store';

describe('AppSettingsStore', () => {
  const savedSettings = {
    onlyLiveEnabled: 'true',
    archillectTvEnabled: 'false',
    channelAutoSwitchEnabled: 'true',
    searchTmdbLayout: 'list',
    player_preferred_audio_group_v1: 'altyazi',
    tvChannelFilterMode: 'include',
    tvChannelFilterIds: '["one","two","one",42]'
  };
  const keys = Object.keys(savedSettings);
  let originalValues: Map<string, string | null>;

  beforeEach(() => {
    originalValues = new Map(keys.map(key => [key, localStorage.getItem(key)]));
    keys.forEach(key => localStorage.removeItem(key));
  });

  afterEach(() => {
    for (const [key, value] of originalValues) {
      if (value === null) localStorage.removeItem(key);
      else localStorage.setItem(key, value);
    }
  });

  it('uses the existing defaults for empty storage', () => {
    const store = new AppSettingsStore();

    expect(store.onlyLive()).toBeTrue();
    expect(store.archillectTv()).toBeTrue();
    expect(store.channelAutoSwitch()).toBeFalse();
    expect(store.searchTmdbLayout()).toBe('grid');
    expect(store.preferredAudioGroup()).toBe('');
    expect(store.tvChannelFilterMode()).toBe('all');
    expect(store.selectedTvChannelIds().size).toBe(0);
  });

  it('reloads the existing storage keys and keeps only unique string channel IDs', () => {
    const store = new AppSettingsStore();
    for (const [key, value] of Object.entries(savedSettings)) {
      localStorage.setItem(key, value);
    }
    store.reloadFromStorage();

    expect(store.onlyLive()).toBeTrue();
    expect(store.archillectTv()).toBeFalse();
    expect(store.channelAutoSwitch()).toBeTrue();
    expect(store.searchTmdbLayout()).toBe('list');
    expect(store.preferredAudioGroup()).toBe('altyazi');
    expect(store.tvChannelFilterMode()).toBe('include');
    expect([...store.selectedTvChannelIds()]).toEqual(['one', 'two']);
  });

  it('disables and persists Archillect when Only Live is turned off', () => {
    const store = new AppSettingsStore();
    store.setOnlyLive(false);
    store.setArchillectTv(true);

    expect(store.onlyLive()).toBeFalse();
    expect(store.archillectTv()).toBeFalse();
    expect(localStorage.getItem('onlyLiveEnabled')).toBe('false');
    expect(localStorage.getItem('archillectTvEnabled')).toBe('false');

    store.setOnlyLive(true);
    expect(store.archillectTv()).toBeFalse();
    store.setArchillectTv(true);
    expect(store.archillectTv()).toBeTrue();
    expect(localStorage.getItem('archillectTvEnabled')).toBe('true');
  });

  it('normalizes older storage with Only Live disabled and Archillect enabled', () => {
    localStorage.setItem('onlyLiveEnabled', 'false');
    localStorage.setItem('archillectTvEnabled', 'true');
    const store = new AppSettingsStore();

    expect(store.onlyLive()).toBeFalse();
    expect(store.archillectTv()).toBeFalse();
    expect(localStorage.getItem('archillectTvEnabled')).toBe('false');
  });

  it('persists switches, layout, audio preference, filter mode, and channel toggles', () => {
    const store = new AppSettingsStore();
    store.setChannelAutoSwitch(true);
    store.setSearchTmdbLayout('list');
    store.setPreferredAudioGroup('dublaj');
    store.setTvChannelFilterMode('exclude');
    store.toggleTvChannelId('one');
    store.toggleTvChannelId('two');
    store.toggleTvChannelId('one');

    expect(localStorage.getItem('channelAutoSwitchEnabled')).toBe('true');
    expect(localStorage.getItem('searchTmdbLayout')).toBe('list');
    expect(localStorage.getItem('player_preferred_audio_group_v1')).toBe('dublaj');
    expect(localStorage.getItem('tvChannelFilterMode')).toBe('exclude');
    expect(localStorage.getItem('tvChannelFilterIds')).toBe('["two"]');
    expect([...store.selectedTvChannelIds()]).toEqual(['two']);
  });

  it('handles malformed JSON and unsupported filter values', () => {
    localStorage.setItem('tvChannelFilterIds', '[broken');
    localStorage.setItem('tvChannelFilterMode', 'invalid');
    const store = new AppSettingsStore();

    expect(store.tvChannelFilterMode()).toBe('all');
    expect(store.selectedTvChannelIds().size).toBe(0);
  });

  it('keeps settings usable when storage reads and writes throw', () => {
    const read = spyOn(Storage.prototype, 'getItem').and.throwError('Storage unavailable');
    const write = spyOn(Storage.prototype, 'setItem').and.throwError('Storage unavailable');
    try {
      const store = new AppSettingsStore();
      expect(store.onlyLive()).toBeTrue();
      store.setOnlyLive(false);
      store.setSearchTmdbLayout('list');
      expect(store.onlyLive()).toBeFalse();
      expect(store.archillectTv()).toBeFalse();
      expect(store.searchTmdbLayout()).toBe('list');
    } finally {
      read.and.callThrough();
      write.and.callThrough();
    }
  });
});
