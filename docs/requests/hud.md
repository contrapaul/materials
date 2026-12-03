hud: the station card calls training.answer/rank itself and gets an
Outcome whose events (stationPassed, itemDone, doorOpen, ...) go to the hud,
but the game's shared handle() (doors opening, toasts wired there) lives in
src/game/main.ts, which this role does not own. With the current stub
signature createHud(training), hud.events() is only called by main, so a
station passed from the card does not open its door. Asking the lead to pass
a callback into createHud (e.g. createHud(training, (ev) => handle(ev))) so
post-answer events reach the same pipeline as runFinished events. Until that
lands, the card shows the toast and the subtitle but doors stay shut.
