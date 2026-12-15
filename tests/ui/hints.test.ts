import { describe, expect, it } from "vitest";
import { hints, TOUCH_BUTTONS } from "../../src/ui/hints";

// The control hints must name only controls the device has.
describe("control hints", () => {
  it("never mentions keys on a touch screen", () => {
    const h = hints(true);
    for (const text of [h.start, h.status, h.bench("tensile", false), h.bench("tensile", true)]) {
      expect(text).not.toMatch(/WASD|\bE\b|\bN\b|Shift|Space|Click/);
    }
  });

  it("names every touch button the touch layer draws, and no others", () => {
    const h = hints(true);
    for (const b of TOUCH_BUTTONS) expect(h.start.toLowerCase()).toContain(b.label.toLowerCase());
    expect(h.start).not.toMatch(/jump|sprint/i);
  });

  it("keeps the keyboard hints on a computer", () => {
    const h = hints(false);
    expect(h.status).toContain("WASD");
    expect(h.bench("press", false)).toBe("E: use press bench");
    expect(h.bench("press", true)).toBe("Locked: press bench");
  });

  it("on touch, the bench prompt points at the Use button", () => {
    expect(hints(true).bench("press", false)).toBe("Use: press bench");
  });
});
