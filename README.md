# BeamerBuddy

<p align="center"><a href="https://on-a-scale-of-1-to-10.github.io/BeamerBuddy/"><img src="assets/launch-banner.svg" alt="BeamerBuddy: click to launch" width="820"></a></p>

A browser-based 3D planner for projection in galleries, theatres and outdoor sites.

- **Start here**: a few plain questions, your own picture or video, and a working mockup. It suggests an everyday
  projector, considers rental ones too, or shows what the projector you already have can do in the room; one projector
  or two side by side
- **Undo and redo** for every change. Plans save themselves in your browser, download as a file, and are kept for you
  when an example or another plan takes their place
- **Share a link**: someone else can look around your plan in their browser without changing it. The plan is packed into
  the link itself and isn't uploaded anywhere. Artwork, costs, notes and saved options are left out
- **Install sheet**: a printable drawing with heights and distances for whoever hangs the projectors
- Christie, Barco, BenQ, Epson, Optoma, Panasonic, NEC and other projectors and lenses, with a search box (including BenQ short throw, ultra short throw and portable
  models with their built-in lens offsets), plus your own custom projectors and lenses
- Throw distance, zoom fitting, lens shift and content aspect
- Edge blending: side-by-side pictures fade into each other where they overlap, in the picture and in the brightness figures
- Keystone correction per projector, limited to each model's published range (1D vertical, 2D, or built-in warp),
  with the source linked. Applying it squares the picture on flat surfaces in every view and shows how much of the
  chip (and so how much resolution) is left; the far side stays dimmer, as it does in reality
- Flat and curved screens: curved left to right (up to full 360°), top to bottom, or both ways as a dish;
  risers, rear-projection screens
- Indoor gallery, theatre (proscenium, stage, apron, raked house, balcony), outdoor sloped site, or an imported SketchUp export (.dae / .obj / .stl / .glb)
- Doors and openings in the walls of an indoor gallery, rectangular or drawn to any shape: real holes you can see, walk
  and project through. Doors open or close, and a closed one blocks light. Each shows its clear width, and you are told
  when a person, furniture, riser or screen stands in the doorway or the door's swing (a planning aid, not a code check)
- Gallery furniture: benches with or without a back, bean bags, ottomans, stools, lounge chairs and plinths. Place, turn,
  resize, name and group them; each blocks projector light at its real height, and you can seat people on them
- Surface colours: an imported .dae or .glb keeps its own material colours (glass stays see-through), or pick colours for
  the walls, floor and ceiling, or for one material; a work light slider sets how bright unlit surfaces are drawn
- Venue display: shade the room or imported model by face direction, draw it in one colour, with a grid or
  checker pattern, see-through, or as lines only, so beams, screens and equipment stand out (display only; light
  readings don't change). Presets: Plain, Clay, Blueprint, See-through, Lines only
- Brightness heatmaps in nits, foot-lamberts or lux, image-edge coverage view, blend overlap
- Artwork preview: give each projector a picture or a video (JPG, PNG, WebP or MP4; drop it on the Artwork section) and see it
  projected on every surface, with falloff, overlap and shadows (images are kept in the browser, not in the plan code)
- Options: save versions of a plan (different projectors, screens or positions) and compare them side by side:
  brightness against target, coverage, uniformity, contrast, shadows, pixel size, problems and cost
- Proposal sheet: a printable page (or PDF) for a curator, venue or funder with renders of the space and the
  artwork, the equipment list with costs, how each screen performs, the options comparison and open issues
- Shadow checks for audience members, performers and instruments
- Crowd areas: drag a rectangle on the floor and it fills with standing or seated people at the occupant load in
  IBC Table 1004.5 (5 sq ft each standing, 7 on chairs, 15 at tables and chairs), with varied adult heights, facing
  the nearest screen, a compass direction or random directions (like visitors in an installation). Shadow and in-beam warnings are grouped per area
- Dimensions on the selected object: height, the nearest wall each way and its screen (square to the face and off
  centre). Click a number and type a distance (12, 12' 6", 3.8 m) to move the object exactly there. Projector
  measurements are taken from the center of the projector body
- Measure tool: click any two points to get the distance, with the floor and height parts. Ends snap to lenses,
  screen corners and edges, people, furniture and risers, and measurements follow those objects when they move
- Top view is a true plan (no perspective), like a drafted floor plan
- Export to SketchUp as COLLADA (.dae): venue, screens, risers, projectors, beams, people and furniture as named groups,
  optionally with the brightness map painted on as textures. With an imported model, the export uses that
  model's own coordinates so it drops back into the original .skp in place
- Walk: see the show at eye level as someone in the audience (standing, seated, wheelchair or child height, or any eye
  height you type). Drag to look around, or choose Walk to drag your way through; the arrow keys, WASD and the buttons
  in the view walk too
- Groups: Shift-click a second object (or use Group in the side panel) and they move as one. Untick "Move together"
  to move one on its own, or take it out of the group
- Move about the view as in SketchUp (see [Moving around](#moving-around)), plus WASD camera movement and lens view
- Edit right in the 3D view: click a projector or screen and a small card appears beside it with its everyday
  settings, plus buttons to aim it, fill the screen and place it at a good level. On a selected projector, drag the
  dot at the middle of the beam to point it at a screen (or anywhere else), and drag the arrow above it to raise or
  lower it. Press Escape to cancel a drag, and click empty space to deselect

## Moving around

The mouse, trackpad and keys work as they do in SketchUp.

| To                          | Do this                                                                                       | Or with the toolbar                                                                                 |
| --------------------------- | --------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| Orbit                       | Drag with the middle button, or drag empty space. On a Mac trackpad: Control + Command + drag | Orbit (`O`), then drag                                                                              |
| Pan                         | Shift + either orbit drag, or drag with the right button                                      | Pan (`H`), then drag                                                                                |
| Zoom at the pointer         | Scroll, or pinch on a trackpad                                                                | Zoom (`Z`), then drag up or down (Shift + drag changes the lens angle)                              |
| Centre a spot               | Double-click it with the middle button                                                        | Double-click it with Orbit, Pan or Zoom on                                                          |
| Fill the view with one part |                                                                                               | View options: Zoom window, then drag a box                                                          |
| See the whole venue         | `Shift` + `Z`                                                                                 | Show all                                                                                            |
| See it from one side        |                                                                                               | View options: Iso, Front, Back, Left, Right                                                         |
| Stand somewhere             |                                                                                               | View options: Stand here, then click the floor, or press there and drag to what you want to look at |
| Go back to selecting        | `Space` (`Esc` goes back to the tool you were using)                                          | Select                                                                                              |

With Orbit, Pan or Zoom on, the arrow keys do the same as dragging. The middle button and the wheel also work while you
measure, place guides or draw. In Top view an orbit drag slides the plan instead, so it stays square; Lens view stays at
the lens.

In Walk, the Walk tool goes further and faster the longer the drag. Hold Shift to move up, down and sideways, Ctrl
(Option on a Mac) to run, and Alt (Command on a Mac) to pass through walls.

## Running it

The live version is at **https://on-a-scale-of-1-to-10.github.io/BeamerBuddy/** (the banner above links there). GitHub Pages
rebuilds it from `main` on every push, so the link always opens the latest version.

It is a single file, so you can also open `index.html` straight from a copy of the repository, or a downloaded copy,
in a modern browser: double-click it. Nothing to install.

An internet connection is needed: three.js and fonts load from public CDNs.

`index.html` is built from the code in `src/`. To change the app, see [CONTRIBUTING.md](CONTRIBUTING.md).

## Notes

Plans, custom equipment and imported models are saved in the browser you use. Use **Save and open** and
**Catalog → My equipment → Import / export** to move them between browsers.

Throw ratios and lumen figures are planning estimates. Confirm lens choice and shift range with the
manufacturers' lens calculators before ordering.
