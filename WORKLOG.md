# Worklog

Farlight Survey, built for the make.fun best space exploration game bounty
(best-space-exploration-game-20261204-1200).

## Design calls

- One survey loop: scan planets for samples, mind fuel and oxygen, dock home.
  Far planets pay more samples, so every route is a fuel decision.
- The ship drifts. Thrust is the only brake, which makes asteroid fields and
  docking a handling problem, not just a steering one.
- Scans reveal fuel caches. A discovery changes the next move, which is where
  the depth lives: go further on the cache, or bank the run and head home.
- The discovery log and the sector chart stay on screen the whole mission.
  What you found and where you have been are always one glance away.
- No libraries, no images, no audio files. Canvas drawing, seeded sector
  generation, and WebAudio synthesis only.

## Build notes

- Screenshot scenes fly the real ship with an autopilot through the same
  thrust and scan inputs a player gives, from a fixed seed.
- Planet label placement flips above the planet when it sits low in the
  frame, so labels never fight the prompt bar.
- The discovery card owns the bottom band while it is up; the prompt line
  waits underneath it instead of overlapping.

## v2 fixes (comparison review)

- End screens stand alone over the dimmed world; the HUD, mission strip,
  log and minimap no longer peek half-cut around the debrief panel.
- The world is clipped below the HUD bands and objects fade in over their
  last half-radius at frame edges, so no torn planet or rock fragment
  clings under the strip.
- Docking opens only after the first scan. The ship spawns inside dock
  range, and a held scan key used to end the run seconds after launch;
  the spawn prompt now invites flight instead.
- An empty tank no longer fails the run on the spot. Thrust stops, but
  momentum carries the ship; the run ends only when the drift dies below
  40 units a second, so a fast coast can still reach a cache or Homeport.
  Oxygen still bounds the drift.
- The ship is drawn larger with a soft pulsing glow ring and a short-lived
  name tag, so the eye finds it before any planet.
- Space and E confirm on non-play screens (the scan branch used to swallow
  Space before the confirm branch saw it).
- The Samples bar fills against the sector's true sample total.
- The log panel carries a ten-planet checklist under the entries.
- The discovery card picks the berth with the most clearance from the
  planet it celebrates, the ship and revealed caches, instead of always
  sitting on the planet's lower half.
- Course clicks are swallowed only by the panels actually drawn (HUD
  bands, log panel, minimap); open space below the log panel stays
  clickable.
- Scan progress no longer carries between planets, and a failed run no
  longer overwrites the best score.
