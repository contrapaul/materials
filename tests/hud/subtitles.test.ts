import { describe, expect, test } from "vitest";
import { SubtitleQueue, subtitleMs, SUBTITLE_CAP, BASE_MS, MS_PER_CHAR } from "../../src/hud/subtitles";
import type { VoiceLine } from "../../src/core/types";

const line = (id: string, text = "hello"): VoiceLine => ({ id, text });

describe("subtitle duration", () => {
  test("4 s plus 60 ms per character", () => {
    expect(subtitleMs(line("a", ""))).toBe(BASE_MS);
    expect(subtitleMs(line("a", "abcdef"))).toBe(BASE_MS + 6 * MS_PER_CHAR);
  });
});

describe("subtitle queue", () => {
  test("shows lines in order", () => {
    const q = new SubtitleQueue();
    q.enqueue(line("a"));
    q.enqueue(line("b"));
    q.enqueue(line("c"));
    expect(q.currentLine()).toBeNull();
    expect(q.next()?.id).toBe("a");
    expect(q.currentLine()?.id).toBe("a");
    expect(q.next()?.id).toBe("b");
    expect(q.next()?.id).toBe("c");
    expect(q.next()).toBeNull();
  });

  test("caps the queue at 20, dropping the oldest queued line", () => {
    const q = new SubtitleQueue();
    for (let i = 0; i < SUBTITLE_CAP + 5; i++) q.enqueue(line(`l${i}`));
    expect(q.size).toBe(SUBTITLE_CAP);
    const seen: string[] = [];
    let l;
    while ((l = q.next()) !== null) seen.push(l.id);
    expect(seen[0]).toBe("l5");
    expect(seen[seen.length - 1]).toBe(`l${SUBTITLE_CAP + 4}`);
    expect(seen.length).toBe(SUBTITLE_CAP);
  });

  test("clear empties the queue", () => {
    const q = new SubtitleQueue();
    q.enqueue(line("a"));
    q.next();
    q.clear();
    expect(q.next()).toBeNull();
    expect(q.currentLine()).toBeNull();
  });
});
