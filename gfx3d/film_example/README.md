# One second on the dial

Render a teal desk timer, then cut from the whole case to the moving hand.
The timer, lights and camera moves are all in `timer.silk`. No assets, window
or video encoder are needed.

From `silk-modules`, prepare Dawn once with `sh gpu/prepare.sh`. Point
`SILK_DAWN` at its absolute library path and use a writable output directory:

```sh
export SILK_DAWN="$PWD/build/gpu/libsilk_dawn.dylib"  # Linux: libsilk_dawn.so
cd gfx3d/film_example
out=$(mktemp -d)
silk run -O3 -- still "$out/cover-"
```

Open `cover-00006.png` in that directory. The red hand should be just left
of twelve. The argument is a **prefix**, not a filename. `still` in
`main.silk` requests one frame, `[6, 7)`, at 24 fps: the shutter opens at
0.25 s. It uses `g.FrameRange.new`, `g.Develop.filmic()` and the same
`g.saveFramesWith` call as the sequence. Change `job.look.stops` from `0.25`
to `-0.75` in `still`, then run with `"$out/darker-"` to halve the light
before tone mapping. Use `g.Develop.neutral()` and zero stops for a direct
linear-to-sRGB conversion with highlights clipped at white.

## See the cut and stop there

```sh
silk run -O3 -- preview "$out/test-"
silk run -O3 -- pause   "$out/dial-"
silk run -O3 -- resume  "$out/dial-"
```

`preview` writes the complete 24-frame motion as smaller PNGs. To watch it
at normal speed with an optional player, use
`ffplay -framerate 24 -loop 0 "$out/test-%05d.png"`.

`pause` starts a full render. Its progress callback returns `false` after
frame 11 has been published. `resume` verifies those twelve frames and
renders frames 12–23. Watch the close-up begin at `dial-00012.png`. Run
`resume` again: all 24 should be verified without drawing a new frame.
For an uninterrupted take and a motion comparison, use two fresh prefixes:

```sh
silk run -O3 -- render "$out/continuous-"
silk run -O3 -- sharp  "$out/frozen-"
```

| Command | Pixels | Samples | Shutter | Pictures per frame |
| --- | --- | ---: | --- | --- |
| `still` | 960×540 | 8 | Sharp | PNG |
| `preview` | 384×216 | 4 | 180° | PNG |
| `render`, `pause`, `resume` | 640×360 | 6 | 180° | PNG + PFM |
| `sharp` | 640×360 | 6 | Sharp | PNG + PFM |

The sequence uses `[0, 24)`. Each frame starts at `frame / 24` seconds.
`.Sharp` samples that instant repeatedly; `.Midpoint` distributes samples
at the centres of equal intervals across the next 1/48 second, including
when there is only one sample. The second `timeline.camera()` has an
explicit start position at 0.5 s. No sample from frame 11 reaches that cut.
The camera uses a 58 mm lens. Shake moves it by up to 0.45 mm per camera
axis at 3 Hz (seed 17); the still has no shake. To compare motion blur,
inspect the **tip** of the hand in `continuous-00012.png` and `frozen-00012.png`.

- **PFM** is scene-linear RGB before the look, with highlights above one
  preserved. It stores bottom-up little-endian 32-bit floats, no alpha.
- **PNG** is ready for display. Only the sequence adds grain (0.009,
  seed 42) after the look. Don't apply the look again to the PNG.
- **`.frame`** is the completion receipt. Keep it with its images. The
  example supplies a revision for the scene, since the exporter cannot
  infer a changed mesh, material or animation from render settings.

## Mistakes and recovery

- Repeat `still` with the same prefix to see an existing-output error.
  Nothing is replaced. Pick a new prefix. Create missing parent directories
  first; the command reports the prefix and the failed frame.
- Run `resume "$out/test-"` to see a format mismatch. Use
  `resume "$out/dial-"` instead. Only the full 180° take has matching
  settings. When changing `timer.silk`, bump `job.revision` in `sequence`
  and start a new prefix. Use one writer per prefix.
- A completely missing frame can be rendered again. A damaged image or
  partial set is **not** a valid checkpoint. Move the affected frame's
  images and receipt together to a backup directory, then resume with the
  original settings, or start fresh elsewhere. The CLI never requests
  `.Overwrite`.

This example uses a process-local allocator and borrows the scene,
timeline and output prefix for the call. Every pose comes from absolute
time, not from stepping the previous picture. Keep that property if you
replace the hand with another animation. Existing `g.saveFrames` callers
can keep their original timing and output; this example opts into the
new linear capture and finishing path.

To measure rendering without compilation, run `silk build --backend=direct -O3`
and time `.silk-cache/out/film_example render "$out/bench-"` with
`/usr/bin/time -l` on macOS. Repeat with `--backend=llvm` and a fresh prefix.
