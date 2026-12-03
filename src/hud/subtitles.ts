import type { VoiceLine } from "../core/types";

/** Subtitle display: shown one at a time, about 4 s plus 60 ms per
 *  character (or until an audio file ends, if one is given). */
export const SUBTITLE_CAP = 20;
export const BASE_MS = 4000;
export const MS_PER_CHAR = 60;

export function subtitleMs(line: VoiceLine): number {
  return BASE_MS + MS_PER_CHAR * line.text.length;
}

export class SubtitleQueue {
  private queue: VoiceLine[] = [];
  current: VoiceLine | null = null;

  enqueue(line: VoiceLine) {
    if (this.queue.length >= SUBTITLE_CAP) this.queue.shift();
    this.queue.push(line);
  }

  next(): VoiceLine | null {
    this.current = this.queue.shift() ?? null;
    return this.current;
  }

  currentLine(): VoiceLine | null {
    return this.current;
  }

  clear() {
    this.queue = [];
    this.current = null;
  }

  get size() {
    return this.queue.length;
  }
}
