const ORDER_ALERT_SRC = "/sounds/order-alert.wav";

let ctx: AudioContext | null = null;
let decodedAlertBuffer: AudioBuffer | null = null;
let loadingAlertBuffer: Promise<AudioBuffer | null> | null = null;
let lastPlayedAt = 0;

function setTransientAudioSession() {
  try {
    // Use "transient" (NOT "playback") so iOS does not show a Now Playing / Music
    // player card on the lock screen for short notification chimes.
    const nav = navigator as Navigator & { audioSession?: { type: string } };
    if (nav.audioSession && nav.audioSession.type !== "transient") {
      nav.audioSession.type = "transient";
    }
  } catch {
    // Not supported on this browser.
  }
  try {
    if ("mediaSession" in navigator) {
      navigator.mediaSession.playbackState = "none";
      navigator.mediaSession.metadata = null;
    }
  } catch {
    // Ignore if unavailable.
  }
}

function audioContext() {
  if (typeof window === "undefined") return null;
  const AC =
    window.AudioContext ||
    (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  if (!ctx) ctx = new AC();
  return ctx;
}

function loadAlertBuffer(audio: AudioContext): Promise<AudioBuffer | null> {
  if (decodedAlertBuffer) return Promise.resolve(decodedAlertBuffer);
  if (loadingAlertBuffer) return loadingAlertBuffer;

  loadingAlertBuffer = fetch(ORDER_ALERT_SRC)
    .then((res) => (res.ok ? res.arrayBuffer() : null))
    .then((data) => (data ? audio.decodeAudioData(data.slice(0)) : null))
    .then((buffer) => {
      if (buffer) decodedAlertBuffer = buffer;
      return buffer;
    })
    .catch(() => null)
    .finally(() => {
      loadingAlertBuffer = null;
    });

  return loadingAlertBuffer;
}

export function unlockOrderChime() {
  setTransientAudioSession();
  const audio = audioContext();
  if (!audio) return;
  if (audio.state === "suspended") {
    void audio.resume().catch(() => undefined);
  }
  // Preload and decode via Web Audio API (never HTMLAudioElement) so mobile OSes
  // treat this as a sound effect rather than a music track.
  void loadAlertBuffer(audio);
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

function playDecodedOrSynth(audio: AudioContext) {
  if (decodedAlertBuffer) {
    const source = audio.createBufferSource();
    const gain = audio.createGain();
    source.buffer = decodedAlertBuffer;
    gain.gain.value = 1.0;
    source.connect(gain);
    gain.connect(audio.destination);
    source.start(0);
    return;
  }
  playSynthAlert(audio);
  void loadAlertBuffer(audio);
}

export function playOrderChime(force = false) {
  const now = Date.now();
  if (!force && now - lastPlayedAt < 500) return;
  lastPlayedAt = now;

  try {
    setTransientAudioSession();
    navigator.vibrate?.([350, 100, 350, 100, 500]);

    const audio = audioContext();
    if (!audio) return;

    if (audio.state === "running") {
      playDecodedOrSynth(audio);
      return;
    }

    void audio
      .resume()
      .then(() => {
        if (audio.state === "running") playDecodedOrSynth(audio);
      })
      .catch(() => undefined);
  } catch {
    // Browser may still block audio before any user interaction.
  }
}
