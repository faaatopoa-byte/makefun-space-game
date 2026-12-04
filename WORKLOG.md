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
