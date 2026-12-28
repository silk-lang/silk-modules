local pause = 0.5

track(function()
  move("porter", 1, {-1, 0, 0}, {0, 0, 0})
  wait(pause)
  move("porter", 1, {0, 0, 0}, {1, 0, 0})
end)

track(function()
  camera(2.5, {-0.75, 0.68, 2.3}, {1.25, 0.68, 2.3})
end)

track(function()
  target(2.5, {-0.94, 0.465, 0}, {1.06, 0.465, 0})
end)

track(function()
  move("parcel", 2.5, {1.35, 0.85, -0.39}, {-1.35, 0.85, -0.39})
end)

track(function()
  wait(0.9)
  light("signal", 0.6, 0.015, 0.73)
  light("signal", 0.4, 0.73, 0.015)
end)

track(function()
  wait(1)
  sound("brake")
  wait(pause / 2)
  sound("relay")
  wait(pause / 2)
  sound("release")
end)
