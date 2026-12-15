# Aether Gestures and Ink

Gestures are commands only in the explicit **gesture** ink tool. Ordinary handwriting never goes through command recognition. The recognizer requires a sufficiently large mark and at least 0.87 confidence. An unclear gesture changes nothing.

| Deliberate shape               | Supported action                              | Conventional alternative    |
| ------------------------------ | --------------------------------------------- | --------------------------- |
| Tick beside/over task          | Complete nearest checklist/planner task       | Checkbox                    |
| Two-stroke X over task         | Cancel nearest task                           | Cancel task button          |
| Horizontal line over task      | Complete task and show strike-through         | Checkbox                    |
| Closed circle around ink       | Select enclosed ink                           | Lasso tool                  |
| Lasso around ink               | Select ink for explicit deletion              | Lasso then Delete selection |
| Zigzag across ink              | Select affected ink; require Delete selection | Eraser or lasso             |
| Triple-click empty header grip | Persist trash and run Gravity Drop            | Delete note button          |

Draw both X strokes within about half a second. Draw a tick with a short downward leg followed by a longer rising leg. Task recognition uses the gesture's vertical position to choose the nearest row; draw directly over that row. Cancelled tasks remain in the note and can be restored. Undo or the ordinary checkbox reverses a task gesture.

Drawing covers the current note content, including a long scrolling page. The pen controls remain at the bottom of the visible body while scrolling. This is not an infinite drawing canvas; use a separate sketch note for large drawings. Click the header's Ink button to enter drawing mode and again to return to typing. Lasso selects ink, not arbitrary rich text or image objects. Circle-to-word, note-connection arrows, flick commands and corner-peel gestures are not implemented; use the editor selection, native drag, duplicate and close controls.

Ink is stored as vector points with tool, color, width, opacity, pressure and tilt. Pens have different width/pressure/smoothing behavior; neon/glitter are lightweight visual treatments and rainbow cycles stroke colors. Physical nib simulation, custom saved pen presets and handwriting recognition are not included. Supported hardware supplies pressure/tilt; mouse input cannot reproduce a pressure-sensitive stylus.
