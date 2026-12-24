# audio

Plays many sounds at once, places them in space, and makes sounds and music for programs that have
no recordings. For games, films, applications and tools. It has no dependencies and links nothing:
the system's sound library is opened while the program runs.

```silk
import audio { Audio, Patch, Sound }

const audio = Audio.open(alloc)
const laser = audio.add(Patch.laser(4).render(alloc)).volume(0.6)
const door = audio.add(Sound.open(alloc, "door.wav"))

audio.play(laser)
const it = audio.play(door.at(3.0, 0.0, -8.0).pitch(0.9))
audio.move(it, 4.0, 0.0, -8.0)
audio.listen(eye, ahead, up)
```

`add` returns a cue: a sound with the way it is usually played. Every method on it returns a changed
copy, so a cue can be set up once and varied each time.

| On a cue | |
| --- | --- |
| `volume`, `pitch`, `pan` | 1 is as recorded. Pan runs from -1 to 1 |
| `at(x, y, z)`, `near`, `far` | A place in metres, how far it stays loud, and where it can no longer be heard |
| `looped`, `after`, `fadeIn` | For ever, later, softly |
| `on(.Music)` | Effects, Music, Voice, Ambience or Interface |
| `echo`, `muffled` | How much goes into the room, and what a wall takes away |

`play` returns a handle for `move`, `stop`, `pause`, `setVolume`, `setPitch` and `setMuffled`. An old
handle does nothing. Y is up and -Z is ahead, as in the 3D library.

A sound in space gets quieter and duller with distance, reaches the far ear a little later, and
changes pitch as it passes. `setRoom(seconds, amount)` puts everything in a room. `setBus`,
`pauseBus` and `muffleBus` work on a whole group, for a pause menu or for going under water. 64
sounds play at once, and past that the quietest makes room. Many loud sounds together are turned
down rather than cut off.

## Sounds from a description

```silk
Patch.saw(900.0).slideTo(80.0).fades(0.25).muffled(6000.0, 400.0).render(alloc)
```

Ready made, each with a seed for another one of its kind: `laser`, `coin`, `jump`, `hurt`, `powerUp`,
`explosion`, `thud`, `footstep`, `swoosh`. Also `click`, the instruments `bell`, `pluck`, `bass`,
`pad`, `kick`, `snare` and `hat`, and the loops `wind`, `rain` and `motor`.

## Music as text

```silk
var tune = Tune.new(alloc, 96.0)
tune.play(Patch.bass(55.0), 0.5, "a1:2 a1:2 f1:2 g1:2")
tune.play(Patch.pluck(440.0), 0.4, "a3+c4+e4:4 | f3+a3+c4:2 g3+b3+d4:2")
audio.play(audio.add(tune.looped()).on(.Music).looped())
```

## Without a sound card

`Audio.silent(alloc)` gives its samples to whoever calls `render`, for tests and for sound that goes
into a video. `writeWav` makes a file of them. [example/main.silk](example/main.silk) mixes a scene
into a file that way, and `Audio.open` on a machine without a card just stays quiet.

## Limits

WAV is the only file format, up to two channels, and files are read whole. There is no Ogg, MP3 or
recording. Output goes through ALSA on Linux, AudioQueue on macOS and waveOut on Windows. Linux was
run against ALSA without a real card. The macOS and Windows parts compile and have not been run.

## Speed

64 sounds with a room take about 5% of one core of a cloud x86-64 machine, in space or not
(`bench/main.silk`, `-O3`).
