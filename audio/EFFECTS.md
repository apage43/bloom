# How the effects were made

`python3 audio/effects.py` rebuilds every file listed here (numpy and ffmpeg; `python3 audio/effects.py kill` rebuilds one). Output is mono 48 kHz Ogg Vorbis, highest peak -0.3 dBFS. Names, ids, routes and lengths are in `cues.blood`. Files numbered 2 and 3 are variants with their own speed and noise.

Three kinds of material go in:

- **Synthesis**: filtered noise, gliding bands, decaying thumps, short cracks, grains and small resonant bodies, all written in `effects.py`. No melodic or tonal material.
- **Bloom's own effects**: the originals that were reworked are kept unchanged in `takes/` (`gun`, `gun2`, `gun3`, `rack2`, `dash`, `meat`, `bone`, `sprout`). `slam`, `haul`, `cable`, `vine` and `sun` are read from this folder.
- **Generated takes**: the other files in `takes/`, made with Codex's sound plugin for effects only. Each was chosen from `bloom-sfx/review/`, whose `index.md` holds its prompt and edits. No Codex or GPT model was used for music.

| File | Take (number in bloom-sfx) | What was done |
|---|---|---|
| rush | spit-gulp (01-rush-1), rush-plant (01-rush-4) | one growl climbing into a hiss; foot plant at 0.55 s |
| fan | kill-rupture (07-3) | short low glugs that speed up and rise under a gargled throat; thrown at 0.83 s |
| trip | dam-vines-bind-3 (17) | low cord dragged sideways under strain, thud at 0.62 s; nothing above 2.4 kHz, no metal |
| reach | none | dry claw digs and one long scrape, snap at 0.61 s; high, no wetness |
| crawl | none | rumble, grit and one knock |
| meat | flesh (05-5) | one wet slap 34 ms after the trigger, behind the gun's crack |
| stagger | stagger-crack (06-1), recoil-low (14-2) | one low recoil and crack; joint groan falling away |
| kill | wall-tear (02-projectile-fan-2) | the tear's crunch at 0, wet tear, the body's weight at 0.21 s, pieces falling |
| iron | pellets-iron-1 (08) | resonant plate |
| growth | none | own `sprout`; eight separate stem pops, rising, with dry leaf flutter |
| gun | shotgun-sub-1 (10) | own `gun`, long boom 4 dB down, new edge and thump in the first 30 ms |
| breech | breech-lock-1 (11) | own `rack2`; seat at 0, lock at 0.255 s |
| last | last-shell-1 (12) | open action rattling; layered over the gun |
| blunt, burn, whip | none (whip uses own `meat`) | what hit the player |
| dam-breath | dam-first-breath-2, -3 (13) | two takes under synthesised throat noise |
| dam-step | dam-footfall-1 (14) | own `slam` slowed |
| dam-wind | dam-final-windup-2 (15) | groans that climb and stop dead |
| dam-fall | dam-collapse-2 (16) | landings at 0.96 and 1.78 s |
| bind | dam-vines-bind-3 (17) | own `vine`; cinch at 1.05 s |
| solar | giant-sunflower-1, -3 (18) | own `sun`; opens at 0.33 s; -3 only below 400 Hz |
| gate | vine-portcullis-1 (21), dam-vines-bind-1 (17) | own `slam`; seats at 0.73 s, the length of the door's lift |
| wheel | waterwheel-2 (19), channel-1 (25-1) | own `haul`; one lurch |
| sluice | sluice-break-2 (20) | gate knock under a head of water |
| coil | none | launcher taking weight |
| launch | pressure-vent-1 (22) | own `dash`; peaks at once |
| dash | none | own `dash` without its 120 ms run-up |
| surge | sluice-break-1 (20), thick-wave-2 (23) | red wave front |
| erupt | channel-meadow-2 (24) | own `sprout`; slabs break up to 0.9 s, then growth |
| fluid | channel-2 (25-2) | repeat every 1.2 s and the ends cross over |

The visual beats these times match are constants in `reckoning.blood`, `breach_fall.blood` and `weapon.blood`. Change both sides together.
