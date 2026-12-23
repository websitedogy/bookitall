const ORDER_ALERT_SRC = "/sounds/order-alert.wav";

let ctx: AudioContext | null = null;
let alertAudio: HTMLAudioElement | null = null;
let audioUnlocked = false;
let lastPlayedAt = 0;

function setPlaybackAudioSession() {
  try {
    const nav = navigator as Navigator & { audioSession?: { type: string } };
    if (nav.audioSession && nav.audioSession.type !== "playback") {
      nav.audioSession.type = "playback";
    }
  } catch {
    // Not supported on this browser.
  }
}

function audioContext() {
  if (typeof window === "undefined") return null;
  const AC = window.AudioContext || (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  if (!ctx) ctx = new AC();
  return ctx;
}

function getAlertAudio() {
  if (typeof window === "undefined") return null;
  if (!alertAudio) {
    alertAudio = new Audio(ORDER_ALERT_SRC);
    alertAudio.preload = "auto";
    alertAudio.volume = 1;
    alertAudio.setAttribute("playsinline", "true");
  }
  return alertAudio;
}

export function unlockOrderChime() {
  setPlaybackAudioSession();
  const audio = audioContext();
  if (audio && audio.state === "suspended") {
    void audio.resume().catch(() => undefined);
  }
  const el = getAlertAudio();
  if (el && !audioUnlocked) {
    audioUnlocked = true;
    const prevMuted = el.muted;
    el.muted = true;
    el.currentTime = 0;
    const attempt = el.play();
    if (attempt && typeof attempt.then === "function") {
      void attempt
        .then(() => {
          el.pause();
          el.currentTime = 0;
          el.muted = prevMuted;
        })
        .catch(() => {
          el.muted = prevMuted;
          audioUnlocked = false;
        });
    } else {
      el.muted = prevMuted;
    }
  }
}

function tone(
  audio: AudioContext,
  destination: AudioNode,
  frequency: number,
  start: number,
  duration: number,
  type: OscillatorType,
  peak: number,
) {
  const osc = audio.createOscillator();
  const gain = audio.createGain();
  osc.type = type;
  osc.frequency.value = frequency;
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.linearRampToValueAtTime(peak, start + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  osc.connect(gain);
  gain.connect(destination);
  osc.start(start);
  osc.stop(start + duration + 0.03);
}

function playSynthAlert(audio: AudioContext) {
  const compressor = audio.createDynamicsCompressor();
  compressor.threshold.value = -14;
  compressor.knee.value = 12;
  compressor.ratio.value = 12;
  compressor.attack.value = 0.002;
  compressor.release.value = 0.12;

  const master = audio.createGain();
  master.gain.value = 1.0;
  compressor.connect(master);
  master.connect(audio.destination);

  const t = audio.currentTime;
  const notes = [
    { f: 1046.5, at: 0.0, dur: 0.34 },
    { f: 1318.5, at: 0.16, dur: 0.34 },
    { f: 1568.0, at: 0.32, dur: 0.42 },
    { f: 1046.5, at: 0.72, dur: 0.3 },
    { f: 1318.5, at: 0.87, dur: 0.3 },
    { f: 1568.0, at: 1.02, dur: 0.42 },
  ];
  for (const n of notes) {
    tone(audio, compressor, n.f, t + n.at, n.dur, "triangle", 0.9);
    tone(audio, compressor, n.f * 2, t + n.at, n.dur * 0.7, "sine", 0.45);
    tone(audio, compressor, n.f * 3, t + n.at, n.dur * 0.45, "sine", 0.25);
  }
}

function playFallbackSynth() {
  const audio = audioContext();
  if (!audio) return;
  if (audio.state === "running") {
    playSynthAlert(audio);
    return;
  }
  void audio
    .resume()
    .then(() => {
      if (audio.state === "running") playSynthAlert(audio);
    })
    .catch(() => undefined);
}

export function playOrderChime(force = false) {
  const now = Date.now();
  if (!force && now - lastPlayedAt < 500) return;
  lastPlayedAt = now;

  try {
    setPlaybackAudioSession();
    navigator.vibrate?.([350, 100, 350, 100, 500]);

    const el = getAlertAudio();
    if (el) {
      el.muted = false;
      el.volume = 1;
      el.currentTime = 0;
      const played = el.play();
      if (played && typeof played.catch === "function") {
        void played.catch(() => playFallbackSynth());
      }
      return;
    }

    playFallbackSynth();
  } catch {
    try {
      playFallbackSynth();
    } catch {
      // Browser may still block audio before any user interaction.
    }
  }
}
