# Editor: files, a blank start and models kept in the room (approved 2026-12-17)

Paul: the editor lacks things DART's builder has. There is no File menu,
model import is hidden, and every session starts with a full room instead
of a canvas. Copy DART's builder (`dart/editor.html`, `src/editor/main.ts`).

| Step | What | Done when |
| --- | --- | --- |
| E1 Blank start (built 2026-12-17) | A new room is a floor, one ceiling light and the player start (Paul, 2026-12-17). The editor opens the room saved last; with none, a new one. The training room opens only from Open, as a copy. Nothing makes a copy just by visiting. | Opening the editor twice makes no new room; a browser with no rooms gets the blank one |
| E2 File menu (built 2026-12-17) | New, Open (the Rooms screen), Export, Import, Import model, in one File menu like DART's. Help and Play stay in the bar | Every file action is in the menu; the outliner's "+ Add model" stays as a shortcut |
| E3 Models kept in the room (built 2026-12-17) | An imported model's bytes are stored with the room (`modelData`, base64, as DART's `modelAssets`) in IndexedDB and in the exported file, under a size limit in `data/editor.json`. The editor and the game register them before drawing | A model survives a reload, export and import, and Play |

Each step has a test, a browser check and its own commit.

Not in this plan: DART's Blueprint view, assets, section view and the other
builder tools. Paul names any he wants next.
