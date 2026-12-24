# gamepad

Reads gamepads: for games, for tools that turn a 3D view with a stick, for cameras and robots. Buttons have names by where they are, so the same code works with Xbox, PlayStation and other pads.

```silk
import gamepad { Gamepads }

var pads = Gamepads.new(a)
while (running) {
  pads.update()
  const pad = pads.first()
  if (pad.pressed(.South)) jump()
  move(pad.leftStick)
}
```

| Call | What it does |
| --- | --- |
| `pads.update()` | Reads what happened. Once a frame. It finds pads that are plugged in later |
| `pads.first()`, `pads.at(player)`, `pads.count()` | The first pad there is, or the pad of a player from 0 to 3. One that is not there has nothing pressed |
| `pad.held(.West)`, `pad.pressed(.West)`, `pad.released(.West)` | Is down, went down, went up since the update before |
| `pad.leftStick`, `pad.rightStick` | Right and up, never longer than 1 |
| `pad.leftTrigger`, `pad.rightTrigger` | From 0 to 1. Beyond the half they are buttons too |
| `pad.name()`, `pad.connected`, `pad.deadZone` | What it calls itself, whether it is there, and how far a stick moves before it counts |

The buttons are `South East West North LeftBumper RightBumper LeftTrigger RightTrigger Select Start LeftStick RightStick Up Down Left Right`.

## What is missing

It reads pads on Linux. Elsewhere it builds, and says that there are none. Pads do not shake yet. The tests feed it the messages of Linux from files: it has not been tried with a real gamepad.
