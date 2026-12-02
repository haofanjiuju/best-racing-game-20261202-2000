// Sound, synthesized live with WebAudio — no audio files, no network. An engine hum that
// follows the player's speed, a beep for each countdown light, and a short fanfare at the
// finish. Everything starts on the first user gesture, so autoplay rules never block it.
export function createSound() {
  let context = null;
  let engineOsc = null;
  let engineGain = null;
  let enabled = true;

  function ensure() {
    if (context) return;
    try {
      const AudioContext = window.AudioContext ?? window.webkitAudioContext;
      context = new AudioContext();
      engineOsc = context.createOscillator();
      engineOsc.type = 'sawtooth';
      engineOsc.frequency.value = 60;
      const filter = context.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 700;
      engineGain = context.createGain();
      engineGain.gain.value = 0;
      engineOsc.connect(filter);
      filter.connect(engineGain);
      engineGain.connect(context.destination);
      engineOsc.start();
    } catch {
      context = null;
    }
  }

  function beep(frequency, seconds, when = 0) {
    if (!context || !enabled) return;
    try {
      const osc = context.createOscillator();
      const gain = context.createGain();
      osc.type = 'square';
      osc.frequency.value = frequency;
      gain.gain.setValueAtTime(0.12, context.currentTime + when);
      gain.gain.exponentialRampToValueAtTime(0.001, context.currentTime + when + seconds);
      osc.connect(gain);
      gain.connect(context.destination);
      osc.start(context.currentTime + when);
      osc.stop(context.currentTime + when + seconds + 0.02);
    } catch {
      // Sound is garnish: never let it break the game.
    }
  }

  return {
    /** Call from any user gesture; also starts the engine hum. */
    unlock() {
      ensure();
      if (context && context.state === 'suspended') context.resume().catch(() => {});
    },
    setEngine(speedRatio) {
      if (!context || !engineOsc || !engineGain || !enabled) return;
      engineOsc.frequency.setTargetAtTime(55 + speedRatio * 165, context.currentTime, 0.08);
      engineGain.gain.setTargetAtTime(0.028 + speedRatio * 0.035, context.currentTime, 0.1);
    },
    engineOff() {
      if (engineGain && context) engineGain.gain.setTargetAtTime(0, context.currentTime, 0.1);
    },
    count(final) {
      beep(final ? 880 : 440, final ? 0.5 : 0.18);
    },
    lap() {
      beep(660, 0.12);
      beep(990, 0.2, 0.12);
    },
    finish() {
      beep(523, 0.16);
      beep(659, 0.16, 0.16);
      beep(784, 0.16, 0.32);
      beep(1047, 0.4, 0.48);
    },
  };
}
