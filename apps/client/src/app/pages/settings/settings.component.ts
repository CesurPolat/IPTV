import { AfterViewInit, Component, HostListener, OnDestroy, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { NgIconComponent, provideIcons } from '@ng-icons/core';
import { matArrowBack, matDownload, matSystemUpdateAlt, matTune, matTv } from '@ng-icons/material-icons/baseline';
import { Subscription } from 'rxjs';
import { environment } from '../../../environments/environment';
import { AppUpdateService } from '../../services/app-update.service';
import { NotificationService } from '../../services/notification.service';
import { ApkDownloadService } from '../../services/apk-download.service';
import { Channel, TvChannelFilterMode, TvChannelsService } from '../../services/tv-channels.service';
import { isTvMode } from '../../services/tv-mode';

@Component({
    selector: 'app-settings',
    standalone: true,
    imports: [CommonModule, RouterLink, NgIconComponent],
    providers: [provideIcons({ matArrowBack, matDownload, matSystemUpdateAlt, matTune, matTv })],
    templateUrl: './settings.component.html',
    styleUrl: './settings.component.scss'
})
export class SettingsComponent implements OnInit, AfterViewInit, OnDestroy {
    private readonly archillectStorageKey = 'archillectTvEnabled';
    private readonly autoSwitchStorageKey = 'channelAutoSwitchEnabled';
    private readonly onlyLiveStorageKey = 'onlyLiveEnabled';
    private readonly searchTmdbLayoutStorageKey = 'searchTmdbLayout';
    private readonly baseSettingCount = 7;

    readonly appVersion = environment.version;
    tvMode = false;
    isArchillectTvEnabled = true;
    isChannelAutoSwitchEnabled = false;
    isOnlyLiveEnabled = true;
    searchTmdbLayout: 'grid' | 'list' = 'grid';
    tvChannelFilterMode: TvChannelFilterMode = 'all';
    availableTvChannels: Channel[] = [];
    isChannelFilterExpanded = false;
    selectedSettingIndex = 0;
    hasCheckedUpdates = false;
    isCheckingUpdates = false;
    isUpdateAvailable = false;
    isAndroidPlatform = false;
    isDownloadingLatestApk = false;
    private updateStateSubscription?: Subscription;

    constructor(
        private router: Router,
        private appUpdateService: AppUpdateService,
        private notificationService: NotificationService,
        private apkDownloadService: ApkDownloadService,
        private tvChannelsService: TvChannelsService
    ) { }

    ngOnInit(): void {
        this.tvMode = isTvMode();
        this.isOnlyLiveEnabled = this.readOnlyLiveSetting();
        this.isArchillectTvEnabled = this.readArchillectSetting();
        this.isChannelAutoSwitchEnabled = this.readAutoSwitchSetting();
        this.searchTmdbLayout = this.readSearchTmdbLayoutSetting();
        this.tvChannelFilterMode = this.tvChannelsService.getTvChannelFilterMode();
        this.isAndroidPlatform = this.apkDownloadService.isAndroidSupported();
        this.applyOnlyLiveDependencies();
        this.loadAvailableTvChannels();

        const state = this.appUpdateService.state;
        this.hasCheckedUpdates = state.hasChecked;
        this.isCheckingUpdates = state.isChecking;
        this.isUpdateAvailable = state.updateAvailable;

        this.updateStateSubscription = this.appUpdateService.state$.subscribe((nextState) => {
            this.hasCheckedUpdates = nextState.hasChecked;
            this.isCheckingUpdates = nextState.isChecking;
            this.isUpdateAvailable = nextState.updateAvailable;
        });

        if (!state.hasChecked && !state.isChecking) {
            void this.appUpdateService.checkForUpdates();
        }
    }

    ngOnDestroy(): void {
        this.updateStateSubscription?.unsubscribe();
    }

    ngAfterViewInit(): void {
        this.scheduleScrollToSelected();
    }

    @HostListener('window:resize')
    onResize(): void {
        this.tvMode = isTvMode();
    }

    onOnlyLiveToggle(event: Event): void {
        const target = event.target as HTMLInputElement;
        this.isOnlyLiveEnabled = target.checked;
        this.persistOnlyLiveSetting(this.isOnlyLiveEnabled);
        this.applyOnlyLiveDependencies();
    }

    toggleOnlyLiveSetting(): void {
        this.selectedSettingIndex = 0;
        this.isOnlyLiveEnabled = !this.isOnlyLiveEnabled;
        this.persistOnlyLiveSetting(this.isOnlyLiveEnabled);
        this.applyOnlyLiveDependencies();
    }

    onArchillectToggle(event: Event): void {
        if (!this.isOnlyLiveEnabled) {
            return;
        }
        const target = event.target as HTMLInputElement;
        this.isArchillectTvEnabled = target.checked;
        this.persistArchillectSetting(this.isArchillectTvEnabled);
    }

    toggleArchillectSetting(): void {
        this.selectedSettingIndex = 1;
        if (!this.isOnlyLiveEnabled) {
            return;
        }
        this.isArchillectTvEnabled = !this.isArchillectTvEnabled;
        this.persistArchillectSetting(this.isArchillectTvEnabled);
    }

    onAutoSwitchToggle(event: Event): void {
        const target = event.target as HTMLInputElement;
        this.isChannelAutoSwitchEnabled = target.checked;
        this.persistAutoSwitchSetting(this.isChannelAutoSwitchEnabled);
    }

    toggleAutoSwitchSetting(): void {
        this.selectedSettingIndex = 2;
        this.isChannelAutoSwitchEnabled = !this.isChannelAutoSwitchEnabled;
        this.persistAutoSwitchSetting(this.isChannelAutoSwitchEnabled);
    }

    toggleSearchTmdbLayout(): void {
        this.selectedSettingIndex = 5;
        this.searchTmdbLayout = this.searchTmdbLayout === 'list' ? 'grid' : 'list';
        this.persistSearchTmdbLayoutSetting(this.searchTmdbLayout);
    }

    toggleChannelFilterExpanded(): void {
        this.selectedSettingIndex = 6;
        this.isChannelFilterExpanded = !this.isChannelFilterExpanded;
        if (!this.isChannelFilterExpanded && this.selectedSettingIndex > this.baseSettingCount - 1) {
            this.selectedSettingIndex = this.baseSettingCount - 1;
        }

        this.scheduleScrollToSelected();
    }

    setTvChannelFilterMode(mode: TvChannelFilterMode): void {
        this.selectedSettingIndex = this.modeSelectionIndex;
        this.tvChannelFilterMode = mode;
        this.tvChannelsService.setTvChannelFilterMode(mode);
        this.scheduleScrollToSelected();
    }

    cycleTvChannelFilterMode(direction: 1 | -1 = 1): void {
        const modes: TvChannelFilterMode[] = ['all', 'include', 'exclude'];
        const currentIndex = modes.indexOf(this.tvChannelFilterMode);
        const nextIndex = (currentIndex + direction + modes.length) % modes.length;
        this.setTvChannelFilterMode(modes[nextIndex]);
    }

    toggleTvChannelSelection(channel: Channel): void {
        this.tvChannelsService.toggleTvChannelSelection(channel);
        this.scheduleScrollToSelected();
    }

    isTvChannelSelected(channel: Channel): boolean {
        return this.tvChannelsService.isTvChannelSelected(channel);
    }

    get channelFilterSummary(): string {
        const selectedCount = this.tvChannelsService.getSelectedTvChannelIds().length;

        if (this.tvChannelFilterMode === 'include') {
            return selectedCount > 0
                ? `${selectedCount} kanal dahil etme (Include) listesinde.`
                : 'Include modu açık, henüz kanal seçilmedi.';
        }

        if (this.tvChannelFilterMode === 'exclude') {
            return selectedCount > 0
                ? `${selectedCount} kanal gizleme (Exclude) listesinde.`
                : 'Exclude modu açık, henüz kanal seçilmedi.';
        }

        return selectedCount > 0
            ? `${selectedCount} kanal seçili, filtre pasif.`
            : 'Tüm TV kanalları aktif.';
    }

    get modeSelectionIndex(): number {
        return this.baseSettingCount;
    }

    get channelListStartIndex(): number {
        return this.baseSettingCount + 1;
    }

    get maxSelectableIndex(): number {
        if (!this.isChannelFilterExpanded) {
            return this.baseSettingCount - 1;
        }

        return this.channelListStartIndex + this.availableTvChannels.length - 1;
    }

    isChannelIndexSelected(index: number): boolean {
        return this.selectedSettingIndex === this.channelListStartIndex + index;
    }

    onUpdateClick(): void {
        this.selectedSettingIndex = 3;
        if (this.isCheckingUpdates) {
            return;
        }

        if (this.isUpdateAvailable) {
            void this.appUpdateService.applyUpdate();
            return;
        }

        void this.appUpdateService.checkForUpdates();
    }

    async onDownloadLatestApkClick(): Promise<void> {
        this.selectedSettingIndex = 4;
        if (this.isDownloadingLatestApk) {
            return;
        }

        if (!this.isAndroidPlatform) {
            this.notificationService.showInfo('Son APK indirme sadece Android cihazlarda desteklenir.');
            return;
        }

        this.isDownloadingLatestApk = true;
        const result = await this.apkDownloadService.downloadLatestApk();
        this.isDownloadingLatestApk = false;

        if (!result.success) {
            this.notificationService.showError(result.errorMessage ?? 'Son APK indirilemedi.');
            return;
        }

        this.notificationService.showSuccess('APK indirme başlatıldı. İndirilenler klasörünü kontrol edin.');
    }

    @HostListener('window:keydown', ['$event'])
    handleKeyboardEvent(event: KeyboardEvent): void {
        if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter', ' ', 'Backspace', 'Escape'].includes(event.key)) {
            event.preventDefault();
        }

        switch (event.key) {
            case 'ArrowUp':
                this.selectedSettingIndex = Math.max(0, this.selectedSettingIndex - 1);
                this.scheduleScrollToSelected();
                break;
            case 'ArrowDown':
                this.selectedSettingIndex = Math.min(this.maxSelectableIndex, this.selectedSettingIndex + 1);
                this.scheduleScrollToSelected();
                break;
            case 'ArrowLeft':
                if (this.selectedSettingIndex === this.modeSelectionIndex) {
                    this.cycleTvChannelFilterMode(-1);
                } else {
                    this.selectedSettingIndex = Math.max(0, this.selectedSettingIndex - 1);
                    this.scheduleScrollToSelected();
                }
                break;
            case 'ArrowRight':
                if (this.selectedSettingIndex === this.modeSelectionIndex) {
                    this.cycleTvChannelFilterMode(1);
                } else {
                    this.selectedSettingIndex = Math.min(this.maxSelectableIndex, this.selectedSettingIndex + 1);
                    this.scheduleScrollToSelected();
                }
                break;
            case 'Enter':
            case ' ':
                if (this.selectedSettingIndex === 0) {
                    this.toggleOnlyLiveSetting();
                } else if (this.selectedSettingIndex === 1) {
                    this.toggleArchillectSetting();
                } else if (this.selectedSettingIndex === 2) {
                    this.toggleAutoSwitchSetting();
                } else if (this.selectedSettingIndex === 3) {
                    this.onUpdateClick();
                } else if (this.selectedSettingIndex === 4) {
                    void this.onDownloadLatestApkClick();
                } else if (this.selectedSettingIndex === 5) {
                    this.toggleSearchTmdbLayout();
                } else if (this.selectedSettingIndex === 6) {
                    this.toggleChannelFilterExpanded();
                } else if (this.selectedSettingIndex === this.modeSelectionIndex) {
                    this.cycleTvChannelFilterMode(1);
                } else {
                    const channel = this.availableTvChannels[this.selectedSettingIndex - this.channelListStartIndex];
                    if (channel) {
                        this.toggleTvChannelSelection(channel);
                    }
                }
                break;
            case 'Backspace':
            case 'Escape':
                void this.router.navigate(['/home']);
                break;
        }
    }

    private loadAvailableTvChannels(): void {
        this.tvChannelsService.getAvailableTvChannels().subscribe({
            next: (channels) => {
                this.availableTvChannels = [...channels].sort((a, b) => a.name.localeCompare(b.name, 'tr'));
                this.scheduleScrollToSelected();
            },
            error: () => {
                this.availableTvChannels = [];
            }
        });
    }

    private scheduleScrollToSelected(): void {
        setTimeout(() => this.scrollToSelectedSetting());
    }

    private scrollToSelectedSetting(): void {
        const selectedElement = document.querySelector<HTMLElement>(`[data-setting-index="${this.selectedSettingIndex}"]`);
        if (!selectedElement) {
            return;
        }

        selectedElement.scrollIntoView({
            behavior: 'smooth',
            block: 'nearest'
        });
    }

    private readOnlyLiveSetting(): boolean {
        try {
            const stored = localStorage.getItem(this.onlyLiveStorageKey);
            return stored === null ? true : stored === 'true';
        } catch {
            return true;
        }
    }

    private persistOnlyLiveSetting(enabled: boolean): void {
        try {
            localStorage.setItem(this.onlyLiveStorageKey, String(enabled));
        } catch {
            // Ignore storage write issues to avoid breaking settings UI.
        }
    }

    private applyOnlyLiveDependencies(): void {
        if (this.isOnlyLiveEnabled) {
            return;
        }

        this.isArchillectTvEnabled = false;
        this.persistArchillectSetting(false);
    }

    private readArchillectSetting(): boolean {
        try {
            const stored = localStorage.getItem(this.archillectStorageKey);
            return stored === null ? true : stored === 'true';
        } catch {
            return true;
        }
    }

    private persistArchillectSetting(enabled: boolean): void {
        try {
            localStorage.setItem(this.archillectStorageKey, String(enabled));
        } catch {
            // Ignore storage write issues to avoid breaking settings UI.
        }
    }

    private readAutoSwitchSetting(): boolean {
        try {
            const stored = localStorage.getItem(this.autoSwitchStorageKey);
            return stored === null ? false : stored === 'true';
        } catch {
            return false;
        }
    }

    private persistAutoSwitchSetting(enabled: boolean): void {
        try {
            localStorage.setItem(this.autoSwitchStorageKey, String(enabled));
        } catch {
            // Ignore storage write issues to avoid breaking settings UI.
        }
    }

    private readSearchTmdbLayoutSetting(): 'grid' | 'list' {
        try {
            return localStorage.getItem(this.searchTmdbLayoutStorageKey) === 'list' ? 'list' : 'grid';
        } catch {
            return 'grid';
        }
    }

    private persistSearchTmdbLayoutSetting(layout: 'grid' | 'list'): void {
        try {
            localStorage.setItem(this.searchTmdbLayoutStorageKey, layout);
        } catch {
            // Ignore storage write issues to avoid breaking settings UI.
        }
    }
}
