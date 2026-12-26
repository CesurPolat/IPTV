import { AfterViewInit, Component, ElementRef, HostListener, OnDestroy, OnInit, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { NgIconComponent, provideIcons } from '@ng-icons/core';
import { matArrowBack, matPause, matPlayArrow, matRadio, matSkipNext, matSkipPrevious } from '@ng-icons/material-icons/baseline';
import videojs from 'video.js';
import Player from 'video.js/dist/types/player';
import { Channel } from '../../services/tv-channels.service';
import { isTvMode } from '../../services/tv-mode';
import { PlaybackTiming } from '../../services/playback-timing';

@Component({
  selector: 'app-radio',
  standalone: true,
  imports: [CommonModule, RouterLink, NgIconComponent],
  providers: [provideIcons({ matArrowBack, matPause, matPlayArrow, matRadio, matSkipNext, matSkipPrevious })],
  templateUrl: './radio.component.html',
  styleUrl: './radio.component.scss'
})
export class RadioComponent implements OnInit, OnDestroy, AfterViewInit {
  @ViewChild('channelList') channelList?: ElementRef<HTMLElement>;
  @ViewChild('audioPlayer', { static: false }) audioPlayerRef?: ElementRef<HTMLVideoElement>;
  private readonly playbackTiming = new PlaybackTiming('radio');

  player: Player | null = null;
  tvMode = false;
  channels: Channel[] = [
    {
      id: 'r1',
      name: 'Power Türk FM',
      source: 'https://live.powerapp.com.tr/powerturk/abr/playlist.m3u8',
      poster: 'https://www.canliradyodinle.fm/wp-content/uploads/power-turk-dinle.png',
      category: 'Radyo'
    },
    {
      id: 'r2',
      name: 'Süper FM',
      source: 'https://28553.live.streamtheworld.com/SUPER_FM128AAC.aac?ttag=G:f,m,AG:2,3,SES:1,2,OC:1,2,3,4,6,INT:1,3,7,CH:3?/;stream.mp3',
      poster: 'https://www.canliradyodinle.fm/wp-content/uploads/super-fm-dinle.jpg',
      category: 'Radyo'
    },
    {
      id: 'r3',
      name: 'Joy Türk',
      source: 'https://25633.live.streamtheworld.com/JOY_TURK128AAC.aac?ttag=G:f,m,AG:1,2,SES:1,2,OC:1,3,6,7,INT:2,5,6,CH:3?/;stream.mp3',
      poster: 'https://www.canliradyodinle.fm/wp-content/uploads/joy-turk-dinle.jpg',
      category: 'Radyo'
    },
    {
      id: 'r4',
      name: 'Slow Türk',
      source: 'https://radyo.duhnet.tv/slowturk?/;stream.mp3',
      poster: 'https://www.canliradyodinle.fm/wp-content/uploads/slow-turk-dinle.jpg',
      category: 'Radyo'
    },
    {
      id: 'r5',
      name: 'Virgin Radio Türkiye',
      source: 'https://25653.live.streamtheworld.com/VIRGIN_RADIO128AAC.aac?/;stream.mp3',
      poster: 'https://www.canliradyodinle.fm/wp-content/uploads/virgin-radio.jpg',
      category: 'Radyo'
    },
    {
      id: 'r6',
      name: 'Radyo Fenomen',
      source: 'https://live.radyofenomen.com/fenomen/abr/playlist.m3u8',
      poster: 'https://www.canliradyodinle.fm/wp-content/uploads/radyo-fenomen.jpg',
      category: 'Radyo'
    },
    {
      id: 'r7',
      name: 'Kral Pop Radyo',
      source: 'https://dygedge.radyotvonline.net/kralpop/playlist.m3u8',
      poster: 'https://www.canliradyodinle.fm/wp-content/uploads/kral-pop.jpg',
      category: 'Radyo'
    },
    {
      id: 'r8',
      name: 'Alem FM',
      source: 'https://alemfm.radyotvonline.net/alemfmaac?/;stream.mp3',
      poster: 'https://www.canliradyodinle.fm/wp-content/uploads/alem-fm.jpg',
      category: 'Radyo'
    },
    {
      id: 'r9',
      name: 'Radyo 7',
      source: 'https://moondigitaledge.radyotvonline.net/radyo7/playlist.m3u8',
      poster: 'https://www.canliradyodinle.fm/wp-content/uploads/radyo-7.jpg',
      category: 'Radyo'
    }
  ];

  currentChannelIndex = 0;
  isPlaying = false;
  isChanging = false;
  private changeTimer?: number;
  private settleTimer?: number;

  constructor(private router: Router) { }

  ngOnInit(): void {
    this.tvMode = isTvMode();
    if (this.channels.length > 0) {
      this.currentChannelIndex = 0;
    }
  }

  ngAfterViewInit(): void {
    this.initPlayer();
    this.startFromBeginning();
  }

  @HostListener('window:resize')
  onResize(): void {
    this.tvMode = isTvMode();
  }

  get currentChannel(): Channel | null {
    return this.channels.length > 0 ? this.channels[this.currentChannelIndex] : null;
  }

  @HostListener('window:keydown', ['$event'])
  handleKeyDown(event: KeyboardEvent): void {
    switch (event.key) {
      case 'ArrowRight':
      case 'ArrowDown':
        event.preventDefault();
        this.nextChannel();
        break;
      case 'ArrowLeft':
      case 'ArrowUp':
        event.preventDefault();
        this.previousChannel();
        break;
      case ' ':
      case 'Enter':
        event.preventDefault();
        this.togglePlay();
        break;
      case 'Backspace':
      case 'Escape':
        event.preventDefault();
        void this.router.navigate(['/home']);
        break;
    }
  }

  togglePlay(): void {
    if (!this.currentChannel || !this.player) return;

    if (this.isPlaying) {
      this.player.pause();
    } else {
      this.playbackTiming.begin();
      this.player.src(this.buildSource(this.currentChannel));
      const playPromise = this.player.play();
      if (playPromise !== undefined) {
        playPromise.catch(() => { this.isPlaying = false; });
      }
    }
  }

  nextChannel(): void {
    this.selectChannel((this.currentChannelIndex + 1) % this.channels.length);
  }

  previousChannel(): void {
    this.selectChannel((this.currentChannelIndex - 1 + this.channels.length) % this.channels.length);
  }

  selectChannel(index: number): void {
    if (this.currentChannelIndex === index) return;

    window.clearTimeout(this.changeTimer);
    window.clearTimeout(this.settleTimer);

    this.isChanging = true;
    this.changeTimer = window.setTimeout(() => {
      this.currentChannelIndex = index;
      this.updateSourceAndPlay();
      this.scrollToActiveChannel();
      this.settleTimer = window.setTimeout(() => {
        this.isChanging = false;
      }, 300);
    }, 320);
  }

  useFallbackPoster(event: Event): void {
    const img = event.target as HTMLImageElement;
    if (img.getAttribute('src') !== 'assets/poster.png') {
      img.src = 'assets/poster.png';
    }
  }

  private initPlayer(): void {
    if (!this.audioPlayerRef) return;

    this.player = videojs(this.audioPlayerRef.nativeElement, {
      autoplay: false,
      controls: false,
      preload: 'auto',
      techOrder: ['html5']
    });

    this.player.on('play', () => { this.isPlaying = true; });
    this.player.on('playing', () => this.playbackTiming.playing());
    this.player.on('pause', () => { this.isPlaying = false; });
    this.player.on('error', () => {
      this.playbackTiming.error(this.player?.error()?.code);
      this.isPlaying = false;
    });
  }

  private startFromBeginning(): void {
    if (!this.player || !this.currentChannel) return;

    this.playbackTiming.begin();
    this.player.src(this.buildSource(this.currentChannel));
    this.player.currentTime(0);

    const playPromise = this.player.play();
    if (playPromise !== undefined) {
      playPromise.catch((error) => {
        console.warn('Autoplay blocked or failed:', error);
        this.isPlaying = false;
      });
    }
  }

  private updateSourceAndPlay(): void {
    if (!this.player || !this.currentChannel) return;

    const wasPlaying = this.isPlaying;
    if (wasPlaying) this.playbackTiming.begin();
    else this.playbackTiming.cancel();
    this.player.src(this.buildSource(this.currentChannel));
    if (wasPlaying) {
      const playPromise = this.player.play();
      if (playPromise !== undefined) {
        playPromise.catch(() => { this.isPlaying = false; });
      }
    }
  }

  private buildSource(channel: Channel): { src: string; type: string } {
    return {
      src: channel.source,
      type: channel.source.includes('.m3u8') ? 'application/x-mpegURL' : 'audio/mpeg'
    };
  }

  private scrollToActiveChannel(): void {
    window.setTimeout(() => {
      const container = this.channelList?.nativeElement;
      const activeElement = document.getElementById('channel-' + this.currentChannelIndex);
      if (!container || !activeElement) return;

      const scrollTo = activeElement.offsetTop - (container.offsetHeight / 2) + (activeElement.offsetHeight / 2);
      container.scrollTo({ top: scrollTo, behavior: 'smooth' });
    }, 80);
  }

  ngOnDestroy(): void {
    this.playbackTiming.cancel();
    window.clearTimeout(this.changeTimer);
    window.clearTimeout(this.settleTimer);
    if (this.player) {
      this.player.dispose();
      this.player = null;
    }
  }
}
