// The quiet click when a visitor moves on (the Design panel's Sound, off unless its owner turns
// it on). Made here, not a file to load: a short falling note.

let audio: AudioContext | undefined;

export function click() {
  try {
    audio ??= new AudioContext();
    // Browsers start sound only after a press; one that refuses stays silent.
    audio.resume().catch(() => {});
    const at = audio.currentTime;
    const note = audio.createOscillator();
    const volume = audio.createGain();
    note.type = "triangle";
    note.frequency.setValueAtTime(1700, at);
    note.frequency.exponentialRampToValueAtTime(340, at + 0.035);
    volume.gain.setValueAtTime(0.14, at);
    volume.gain.exponentialRampToValueAtTime(0.001, at + 0.06);
    note.connect(volume).connect(audio.destination);
    note.start(at);
    note.stop(at + 0.07);
  } catch {
    // No sound here.
  }
}
