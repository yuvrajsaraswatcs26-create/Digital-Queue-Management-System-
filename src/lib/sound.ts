import type { MyTokenView } from "./queueStore";

let audioCtx: AudioContext | null = null;
let ringInterval: number | null = null;
let ringListeners = new Set<(ringing: boolean) => void>();

export function subscribeRing(fn: (ringing: boolean) => void): () => void {
  ringListeners.add(fn);
  return () => ringListeners.delete(fn);
}

function notifyRing(ringing: boolean) {
  ringListeners.forEach((fn) => fn(ringing));
}

export function unlockAudio() {
  try {
    const Ctor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    audioCtx = audioCtx || new Ctor();
    if (audioCtx.state !== "running") {
      void audioCtx.resume();
    }
  } catch {
    // Ignore audio context restrictions
  }
}

export function stopRing() {
  if (ringInterval !== null) {
    window.clearInterval(ringInterval);
    ringInterval = null;
  }
  notifyRing(false);
  try {
    navigator.vibrate?.(0);
  } catch {
    // Ignore
  }
}

export function startRing(voiceEnabled: boolean) {
  stopRing();
  unlockAudio();
  notifyRing(true);
  let count = 0;

  const beep = () => {
    if (audioCtx) {
      const t0 = audioCtx.currentTime;
      [
        [988, 0],
        [1319, 0.22],
      ].forEach(([freq, offset]) => {
        if (!audioCtx) return;
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = "square";
        osc.frequency.value = freq;
        gain.gain.setValueAtTime(0, t0 + offset);
        gain.gain.linearRampToValueAtTime(0.9, t0 + offset + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, t0 + offset + 0.5);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start(t0 + offset);
        osc.stop(t0 + offset + 0.55);
      });
    }
    try {
      navigator.vibrate?.([300, 150, 300]);
    } catch {
      // Ignore
    }
    count += 1;
    if (count >= (voiceEnabled ? 4 : 14)) {
      stopRing();
    }
  };

  beep();
  ringInterval = window.setInterval(beep, 1000);
}

export function speakText(text: string, times = 1): boolean {
  if (!("speechSynthesis" in window)) return false;
  try {
    window.speechSynthesis.cancel();
    for (let i = 0; i < times; i++) {
      const utter = new SpeechSynthesisUtterance(text);
      utter.volume = 1;
      utter.rate = 0.92;
      utter.pitch = 1.05;
      window.speechSynthesis.speak(utter);
    }
    return true;
  } catch {
    return false;
  }
}

export function cancelSpeech() {
  if ("speechSynthesis" in window) {
    window.speechSynthesis.cancel();
  }
}

export function formatPositionAnnouncement(t: MyTokenView): string {
  if (t.st === "called") {
    return `Token number ${t.seq}. It is your turn. Please go to the counter now.`;
  }
  if (t.ahead === 0) {
    return "You are next in line. Please stay close to the counter.";
  }
  return `Attention please. There ${
    t.ahead === 1 ? "is 1 person" : `are ${t.ahead} people`
  } ahead of you.`;
}
