track(function()
  remap("drape", 1, 0, 2)
  remap("drape", 0.5, 2, 2)
  remap("drape", 1, 2, 0)
end)

track(function()
  camera(2.5, {0.55, 0.14, 4.5}, {-0.55, 0.14, 4.5})
end)

track(function()
  target(2.5, {-0.1, 0, 0}, {-0.1, 0, 0})
end)
