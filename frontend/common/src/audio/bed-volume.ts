/**
 * Ready-made soundscapes are a whole produced bed rather than one mixer
 * channel. Full scale by default (same as speech).
 */
export const SOUNDSCAPE_ELEMENT_VOLUME = 1;

/**
 * Mixer fader 100% (music and every other bed channel) maps to the same
 * level as a ready-made soundscape at default listen volume.
 */
export const BED_GAIN_PEAK_VOLUME = SOUNDSCAPE_ELEMENT_VOLUME;

/** Narration / voice sample level — always full scale in preview and bake. */
export const SPEECH_ELEMENT_VOLUME = 1;

/**
 * Short bed lead-in for Create voice/bed audition previews.
 * Library / generate sessions use {@link DEFAULT_MEDITATION_LEAD_IN_SECONDS}
 * (or the per-meditation `leadInSeconds` field).
 */
export const BED_VOICE_INTRO_SECONDS = 1.5;

/**
 * Default bed-only lead-in for meditation playback when the library row
 * omits `leadInSeconds`. Short bed before voice; Create can still choose 0 or 20.
 */
export const DEFAULT_MEDITATION_LEAD_IN_SECONDS = 1;

/**
 * After the voice stem ends: hold beds at level, then fade them out before
 * dismissing the player. Music (and other live beds) otherwise cut or run on.
 */
export const BED_OUTRO_HOLD_SECONDS = 10;
export const BED_OUTRO_FADE_SECONDS = 10;

export function bedElementVolume(gain: number): number {
  const g = Math.min(100, Math.max(0, Number.isFinite(gain) ? gain : 0));
  return (g / 100) * BED_GAIN_PEAK_VOLUME;
}

/**
 * Dev listen trim for ready-made soundscapes.
 * 100% = current production playback (`SOUNDSCAPE_ELEMENT_VOLUME`); only reductive.
 */
export function soundscapeListenVolume(faderPercent = 100): number {
  const f = Math.min(
    100,
    Math.max(0, Number.isFinite(faderPercent) ? faderPercent : 100),
  );
  return SOUNDSCAPE_ELEMENT_VOLUME * (f / 100);
}

/** Apply after src/load — browsers reset HTMLMediaElement.volume to 1 on load(). */
export function applyBedElementVolume(
  el: HTMLMediaElement | null,
  gain: number,
): void {
  if (!el) return;
  el.volume = bedElementVolume(gain);
}

/** Apply after src/load so voice previews stay at full scale. */
export function applySpeechElementVolume(el: HTMLMediaElement | null): void {
  if (!el) return;
  el.volume = SPEECH_ELEMENT_VOLUME;
}
