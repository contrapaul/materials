notebook: the notebook opens with the N key and main.ts calls
document.exitPointerLock(). Until the mouse is re-locked, ui.update shows the
"Paused" overlay (src/ui/index.ts), which covers the notebook panel. The
notebook needs pointer clicks after exitPointerLock. Worked around it with a
body.nb-open class in src/notebook/notebook.css that hides .lab-pause and
.lab-start while the notebook is open; the class is removed when the panel
closes. A cleaner fix is for the lead to skip the pause overlay while a
notebook/jobs panel is open (the notebook already sets notebookView.open).
