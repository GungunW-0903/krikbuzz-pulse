import { useEffect, useRef, useState } from 'react';
import { englishAnswerVoice, isSpeechSupported, reserveAskAudio } from './voiceCommentary';

interface RecognitionResult extends ArrayLike<{ transcript: string }> { isFinal: boolean }
interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: { results: ArrayLike<RecognitionResult> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

const micErrors: Record<string, string> = {
  'not-allowed': 'Allow microphone access for this site in your browser, then tap the mic again.',
  'service-not-allowed': 'Your browser has disabled speech recognition. Type your question or try a browser with voice input.',
  'audio-capture': 'Check that a microphone is connected and selected, then tap the mic again.',
  network: 'The speech recognition service could not connect. Try the mic again or send your question as text.',
  'language-not-supported': 'English recognition is unavailable on this device. Type your question or choose a prompt.',
};

function answerChunks(text: string) {
  const chunks: string[] = [];
  let chunk = '';
  for (const word of text.trim().split(/\s+/)) {
    if (chunk && (chunk.length + word.length > 135 || /[.!?]$/.test(chunk))) {
      chunks.push(chunk);
      chunk = '';
    }
    chunk = chunk ? chunk + ' ' + word : word;
  }
  if (chunk) chunks.push(chunk);
  return chunks;
}

export function useAskVoice() {
  const [listening, setListening] = useState(false);
  const [speakingId, setSpeakingId] = useState<number | null>(null);
  const [notice, setNotice] = useState('');
  const session = useRef<{ cancel(): void; finish?: () => void } | null>(null);

  function stop() {
    session.current?.cancel();
    setListening(false);
    setSpeakingId(null);
  }

  useEffect(() => {
    const leave = () => stop();
    window.addEventListener('pagehide', leave);
    return () => {
      window.removeEventListener('pagehide', leave);
      session.current?.cancel();
    };
  }, []);

  function listen(onText: (text: string) => void, onQuestion: (text: string) => void) {
    if (session.current?.finish) {
      session.current.finish();
      return;
    }
    stop();
    setNotice('');
    const browser = window as Window & {
      SpeechRecognition?: new () => Recognition;
      webkitSpeechRecognition?: new () => Recognition;
    };
    const Recognizer = browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
    if (!Recognizer || !window.isSecureContext) {
      setNotice('Voice input needs a supported browser on HTTPS or localhost. Type a question or choose a prompt.');
      return;
    }
    const createRecognizer = () => new Recognizer();
    const release = reserveAskAudio();
    let rec: Recognition | null = null;
    let timer: ReturnType<typeof setTimeout>;
    let transcript = '';
    let final = false;
    let retried = false;
    let finishing = false;
    function detach() {
      clearTimeout(timer);
      if (rec) {
        rec.onend = rec.onresult = rec.onerror = null;
        try { rec.abort(); } catch { /* Already stopped. */ }
        rec = null;
      }
    }
    function cancel() {
      detach();
      session.current = null;
      release();
    }
    function finish(message = '') {
      cancel();
      setListening(false);
      setNotice(message);
      if (!message && transcript) onQuestion(transcript);
    }
    function endRecognition() {
      if (finishing) return;
      finishing = true;
      clearTimeout(timer);
      // Some engines deliver their final transcript only after stop().
      timer = setTimeout(ended, 1000);
      try { rec?.stop(); } catch { ended(); }
    }
    function ended() {
      if (transcript) {
        finish(final || finishing ? '' : 'The microphone stopped early. Edit the transcript and press Send, or try again.');
      } else if (!retried && !finishing) {
        retried = true;
        detach();
        timer = setTimeout(start, 250);
      } else {
        finish('No speech received. Tap the mic to try again, or type a question.');
      }
    }
    function start() {
      try {
        rec = createRecognizer();
        rec.lang = 'en-IN';
        rec.continuous = true;
        rec.interimResults = true;
        rec.onresult = ({ results }) => {
          const phrases = Array.from(results);
          const text = phrases.map(result => result[0]?.transcript.trim()).filter(Boolean).join(' ');
          if (!text) return;
          transcript = text;
          final = phrases.every(result => result.isFinal);
          onText(text);
          clearTimeout(timer);
          timer = final
            ? setTimeout(endRecognition, 1600)
            : setTimeout(() => finish('The transcript is ready to edit. Press Send or tap the mic again.'), 12000);
        };
        rec.onerror = ({ error }) => {
          if (error === 'no-speech') ended();
          else finish(micErrors[error] ?? 'Voice input was interrupted. Try the mic again or type your question.');
        };
        rec.onend = ended;
        timer = setTimeout(() => finish('No speech received. Check microphone access, then try again.'), 20000);
        rec.start();
      } catch {
        finish('The microphone could not start. Check site permissions, then tap it again.');
      }
    }
    session.current = { cancel, finish: endRecognition };
    setListening(true);
    start();
  }

  function read(id: number, text: string) {
    stop();
    setNotice('');
    if (!isSpeechSupported() || typeof SpeechSynthesisUtterance === 'undefined') {
      setNotice('This browser cannot read answers aloud. The full answer is below.');
      return;
    }
    const chunks = answerChunks(text);
    if (!chunks.length) return;
    const synth = window.speechSynthesis;
    const release = reserveAskAudio();
    let index = 0;
    let active: SpeechSynthesisUtterance | null = null;
    let timer: ReturnType<typeof setTimeout>;
    function clearChunk() {
      clearTimeout(timer);
      if (active) active.onstart = active.onend = active.onerror = null;
      active = null;
    }
    function cancel() {
      clearChunk();
      session.current = null;
      try { synth.cancel(); } finally { release(); }
    }
    function play(retry = false) {
      const failed = (blocked = false) => {
        clearChunk();
        if (retry || blocked) {
          stop();
          setNotice('Audio playback stopped. Tap Read aloud on the answer to try again.');
        } else {
          synth.cancel();
          timer = setTimeout(() => play(true), 100);
        }
      };
      try {
        const utter = new SpeechSynthesisUtterance(chunks[index]);
        active = utter;
        if (!retry) utter.voice = englishAnswerVoice();
        utter.lang = utter.voice?.lang ?? 'en-US';
        utter.onstart = () => {
          clearTimeout(timer);
          timer = setTimeout(failed, 24000);
        };
        utter.onerror = event => failed(event.error === 'not-allowed');
        utter.onend = () => {
          clearChunk();
          index += 1;
          if (index < chunks.length) play();
          else {
            session.current = null;
            release();
            setSpeakingId(null);
          }
        };
        if (synth.paused) synth.resume();
        timer = setTimeout(failed, 4500);
        synth.speak(utter);
      } catch { failed(); }
    }
    session.current = { cancel };
    setSpeakingId(id);
    play();
  }

  return { listening, speakingId, notice, listen, read, stop, clearNotice: () => setNotice('') };
}
