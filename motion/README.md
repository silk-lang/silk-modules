# Motion

Port of `lib/gfx/modules/math/src/timeline.silk` and `lib/gfx/modules/motion/src/flip.silk`. The timeline keeps caller-provided storage sorted by track and time. Sampling takes logarithmic time, insertion takes linear time and neither allocates. The caller chooses numeric track IDs. Replacing a key at the same timestamp works even if the buffer is full.

```vel
import motion { Timeline, Keyframe }

fn main() -> i32 {
  keys: [2]Keyframe = {};
  timeline := Timeline.make(keys[..]);
  if (!timeline.put(1, 0, 0, .EaseInOut)) return 1;
  if (!timeline.put(1, 2, 100, .Linear)) return 2;
  return match timeline.sample(1, 1) { .Some(v) => v == 50 ? 0 : 3, .None => 4 };
}
```

Times are in seconds. The earlier key selects the segment curve. Evaluation clamps to the first and last values, and returns `.None` for unknown tracks or nonfinite times. Linear, smoothstep, steps, cubic Bézier and analytic underdamped, critically damped and overdamped springs support arbitrary seek order. Springs use the system exponential.

Pass two layout rectangles to `motion.invert(first, last, progress)` or use `FlipAnimator` to pair many snapshots by stable key. Apply the result as translation and scale about the final box's top left. The host owns playback and drawing.
