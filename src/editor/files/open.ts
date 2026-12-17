// Which room the editor opens, as in DART's builder: the one `?room=`
// names, else the one saved last, else a new one. A built-in room opens
// only when asked for, as a copy. Pure, so it is tested headless.

export type OpenChoice =
  | { kind: "stored"; id: string }
  | { kind: "builtIn"; id: string }
  | { kind: "new" };

/** `stored`: the saved rooms' ids, newest first. */
export function openChoice(param: string | null, stored: string[], builtIn: string[]): OpenChoice {
  if (param && stored.includes(param)) return { kind: "stored", id: param };
  if (param && builtIn.includes(param)) return { kind: "builtIn", id: param };
  return stored[0] ? { kind: "stored", id: stored[0] } : { kind: "new" };
}
