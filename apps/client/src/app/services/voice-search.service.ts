import { Injectable, NgZone, OnDestroy, inject, signal } from '@angular/core';
import { NotificationService } from './notification.service';

interface SpeechRecognizer {
  lang: string;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  abort(): void;
}

type SpeechWindow = Window & {
  SpeechRecognition?: new () => SpeechRecognizer;
  webkitSpeechRecognition?: new () => SpeechRecognizer;
};

@Injectable()
export class VoiceSearchService implements OnDestroy {
  private readonly notifications = inject(NotificationService);
  private readonly zone = inject(NgZone);
  private recognition?: SpeechRecognizer;
  readonly listening = signal(false);

  start(onTranscript: (transcript: string) => void): void {
    if (this.recognition) return;
    if (!navigator.onLine) {
      this.notifications.showError('Sesli arama için internet bağlantısı gerekiyor.');
      return;
    }

    const { SpeechRecognition, webkitSpeechRecognition } = window as SpeechWindow;
    const Recognizer = SpeechRecognition ?? webkitSpeechRecognition;
    if (!Recognizer) {
      this.notifications.showError('Tarayıcınız sesli aramayı desteklemiyor.');
      return;
    }

    try {
      const recognition = new Recognizer();
      this.recognition = recognition;
      recognition.lang = 'tr-TR';
      recognition.onresult = event => this.zone.run(() => {
        const transcript = event.results[0]?.[0]?.transcript.trim();
        if (transcript) onTranscript(transcript);
      });
      recognition.onerror = event => this.zone.run(() => {
        const messages: Record<string, string> = {
          network: 'Ses tanıma servisine ulaşılamadı.',
          'not-allowed': 'Mikrofon izni reddedildi.',
          'no-speech': 'Konuşma algılanamadı.'
        };
        this.notifications.showError(messages[event.error] ?? 'Sesli arama sırasında bir hata oluştu.');
        this.reset();
      });
      recognition.onend = () => this.zone.run(() => this.reset());
      this.listening.set(true);
      recognition.start();
    } catch {
      this.reset();
      this.notifications.showError('Sesli arama başlatılamadı.');
    }
  }

  ngOnDestroy(): void {
    const recognition = this.recognition;
    this.reset();
    recognition?.abort();
  }

  private reset(): void {
    if (this.recognition) {
      this.recognition.onresult = null;
      this.recognition.onerror = null;
      this.recognition.onend = null;
      this.recognition = undefined;
    }
    this.listening.set(false);
  }
}
