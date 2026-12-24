#!/usr/bin/env python3
"""Build the original Silk counterpart of bench.silk next to a modules checkout.

usage: python3 original_bench.py /path/to/modules [output-directory]

The program reuses the scene builders of gpu_scene/tests/src/main.silk and
replaces its entry point with the loops of bench.silk. Build and run it with
  silk build --optimization speed --ignore-warnings
  taskset -c 2 build/x86_64-unknown-linux-gnu/release/graphics-gpu-scene-bench
It prints one "name nanoseconds" line per measurement on standard error.
"""
import os
import sys

BENCH = r'''
fn nanos(start: &Mark, end: &Mark) -> i64 {
  return (end.*.seconds() - start.*.seconds()) * 1000000000
    + u32.toI64(end.*.subsecondNanoseconds())
    - u32.toI64(start.*.subsecondNanoseconds())
}

fn report(name: string<'static>, total: i64, count: i64) -> () {
  StderrWriter.print("{} {}\n", &(name, total / count))
}

/// Render, copy to the reused readback buffer and map it: one complete frame.
effect fn frame(
  device: &Device,
  queue: &Queue,
  renderer: &mut SceneRenderer,
  scene: &Scene,
  texture: &gpu.Texture,
  view: &gpu.TextureView,
  readback: &gpu.Buffer,
) -> u8
  ! GpuError | OutOfMemoryError
  ? &mut Allocator {
  run renderer.render(device, queue, scene, view, background())
  let size = u32.toUsize(WIDTH * HEIGHT * 4)
  let mut encoder = run gpu.createCommandEncoder(device, b"scene readback")
  let source = TexelCopyTextureInfo.default().withTexture(texture)
  let mut layout: TexelCopyBufferLayout = TexelCopyBufferLayout.default()
  layout.setBytesPerRow(WIDTH * 4)
  layout.setRowsPerImage(HEIGHT)
  let mut destination = TexelCopyBufferInfo.default().withBuffer(readback)
  destination.setLayout(layout)
  encoder.copyTextureToBuffer(&source, &destination, &extent(WIDTH, HEIGHT))
  drop destination
  drop source
  let commands = run encoder.finish(b"scene readback")
  queue.submit(&[commands.reference()])
  let bytes = run runtime.mapRead(device, readback, 0, size)
  return bytes.asSlice()[size / 2]
}

effect fn timeScene(
  name: string<'static>,
  submitName: string<'static>,
  device: &Device,
  queue: &Queue,
  renderer: &mut SceneRenderer,
  scene: &Scene,
  texture: &gpu.Texture,
  view: &gpu.TextureView,
  readback: &gpu.Buffer,
) -> ()
  ! GpuError | OutOfMemoryError
  ? &mut Allocator | &mut MonotonicClock {
  let mut i: i64 = 0
  while i < 20 {
    drop run frame(device, queue, &mut renderer, scene, texture, view, readback)
    i = i + 1
  }
  let start = run MonotonicClock.now()
  i = 0
  while i < 200 {
    drop run frame(device, queue, &mut renderer, scene, texture, view, readback)
    i = i + 1
  }
  let end = run MonotonicClock.now()
  report(name, nanos(&start, &end), 200)
  let begin = run MonotonicClock.now()
  i = 0
  while i < 200 {
    run renderer.render(device, queue, scene, view, background())
    i = i + 1
  }
  let stop = run MonotonicClock.now()
  drop run frame(device, queue, &mut renderer, scene, texture, view, readback)
  report(submitName, nanos(&begin, &stop), 200)
}

/// The recorder alone: 300 fills of one star coverage with layers, gradients and images.
effect fn timeRecord() -> ()
  ! OutOfMemoryError | GeometryError
  ? &mut Allocator | &mut MonotonicClock {
  let mut raster = Rasterizer.make()
  let mut coverage = Coverage.make(WIDTH, HEIGHT)
  let id = Affine.identity()
  let s = run star(64.0, 48.0, 44.0, 18.0)
  run raster.fill(&s, &id, NONZERO, &mut coverage)
  let stops = [
    Stop { offset: 0.0, color: Rgba8.make(255, 60, 0, 255) },
    Stop { offset: 1.0, color: Rgba8.make(40, 0, 120, 255) },
  ]
  let mut linear = Gradient.linear(10.0, 0.0, 70.0, 20.0, SPREAD_REFLECT, &id)
  run linear.setStops(&stops)
  let image = run sampleImage()
  let pattern = ImagePattern.make(&image, &Affine.scale(6.1, 7.3), SAMPLE_NEAREST, EXTEND_CLAMP)
  let mut scene = Scene.make(WIDTH, HEIGHT)
  let mut total: usize = 0
  let start = run MonotonicClock.now()
  let mut round: i64 = 0
  while round < 2200 {
    if round == 200 { total = 0 }
    scene.clear()
    let mut k: u32 = 0
    while k < 200 {
      if k % 20 == 0 { run scene.pushLayer() }
      run scene.fill(&coverage, Rgba8.make(u32.toU8(k), 90, 230, 160), 255)
      if k % 20 == 19 { run scene.popLayer(BLEND_NORMAL, 200, NO_MASK) }
      k = k + 1
    }
    k = 0
    while k < 50 {
      run scene.fillGradient(&coverage, &linear, 240)
      run scene.fillImage(&coverage, &pattern, 230)
      k = k + 1
    }
    total = total + scene.runs().length + scene.ramps().length
    round = round + 1
  }
  let end = run MonotonicClock.now()
  report("record", nanos(&start, &end), 2200)
  StderrWriter.print("record-bytes {}\n", &.(usize.toU32(total / 2000)))
}

effect fn timeFilters(device: &Device, queue: &Queue) -> ()
  ! GpuError | OutOfMemoryError | GeometryError
  ? &mut Allocator | &mut MonotonicClock {
  let mut f = run FilterRenderer.make(device, queue)
  let a = run filterSource(0.0, Rgba8.make(220, 60, 30, 255))
  let b = run filterSource(10.0, Rgba8.make(90, 20, 160, 255))
  let gpuA = run FilterImage.make(device, WIDTH, HEIGHT)
  gpuA.write(queue, &a)
  let gpuB = run FilterImage.make(device, WIDTH, HEIGHT)
  gpuB.write(queue, &b)
  let gpuOut = run FilterImage.make(device, WIDTH, HEIGHT)
  let spare = run FilterImage.make(device, WIDTH, HEIGHT)
  let scratch = run FilterImage.make(device, WIDTH, HEIGHT)
  let region = Region.make(9, 7, 117, 90)
  let horizontal = run BlurPlan.make(3.0)
  let vertical = run BlurPlan.make(1.0)
  let saturate: [f32; 1] = [0.3]
  let m = colorMatrixOf(SATURATE, &saturate)
  let k: [f32; 4] = [0.5, 0.7, 0.3, -0.1]
  let size = u32.toUsize(WIDTH * HEIGHT * 4)
  let readback = run gpu.createBuffer(
    device,
    &BufferDescriptor.make(b"filter readback", usize.toU64(size), flags.WGPUBufferUsage_CopyDst | flags.WGPUBufferUsage_MapRead, false),
  )
  let mut start = run MonotonicClock.now()
  let mut encodeTotal: i64 = 0
  let mut i: i64 = 0
  while i < 220 {
    if i == 20 {
      start = run MonotonicClock.now()
      encodeTotal = 0
    }
    let t0 = run MonotonicClock.now()
    let mut encoder = run gpu.createCommandEncoder(device, b"filter bench")
    run f.gaussianBlur(device, queue, &mut encoder, &spare, &gpuA, &scratch, &horizontal, &vertical, region)
    run f.colorMatrix(device, queue, &mut encoder, &gpuOut, &spare, m, region)
    run f.morphology(device, queue, &mut encoder, &spare, &gpuOut, &scratch, MORPHOLOGY_DILATE, 2, 2, region)
    run f.composite(device, queue, &mut encoder, &gpuOut, &spare, &gpuB, 0, k, region)
    let source = TexelCopyTextureInfo.default().withTexture(&gpuOut.texture)
    let mut layout: TexelCopyBufferLayout = TexelCopyBufferLayout.default()
    layout.setBytesPerRow(WIDTH * 4)
    layout.setRowsPerImage(HEIGHT)
    let mut destination = TexelCopyBufferInfo.default().withBuffer(&readback)
    destination.setLayout(layout)
    encoder.copyTextureToBuffer(&source, &destination, &extent(WIDTH, HEIGHT))
    drop destination
    drop source
    run submit(queue, move encoder, &mut f)
    let t1 = run MonotonicClock.now()
    encodeTotal = encodeTotal + nanos(&t0, &t1)
    drop run runtime.mapRead(device, &readback, 0, size)
    i = i + 1
  }
  let end = run MonotonicClock.now()
  report("filters-frame", nanos(&start, &end), 200)
  report("filters-submit", encodeTotal, 200)
}

effect fn program() -> i32
  ! GpuError | OutOfMemoryError | GeometryError
  ? &mut MonotonicClock {
  let mut allocator = Allocator.systemAllocatorProvider()
  let instance = run Instance.create()
  let adapter = run instance.requestAdapter(&RequestAdapterOptions.default())
  let device = run adapter.requestDevice(
    &DeviceDescriptor.default().withRequiredFeatures(SceneRenderer.requiredFeatures(&adapter)),
  )
  let queue = run gpu.getQueue(&device)
  let mut renderer = run SceneRenderer.make(&device)
  let mut descriptor = TextureDescriptor.default().withLabel(b"scene target")
  descriptor.setSize(extent(WIDTH, HEIGHT))
  descriptor.setFormat(FORMAT)
  descriptor.setDimension(flags.WGPUTextureDimension_2D)
  descriptor.setMipLevelCount(1)
  descriptor.setSampleCount(1)
  descriptor.setUsage(flags.WGPUTextureUsage_RenderAttachment | flags.WGPUTextureUsage_CopySrc)
  let texture = run gpu.createTexture(&device, &descriptor)
  let view = run texture.createView(&TextureViewDescriptor.default())
  let size = u32.toUsize(WIDTH * HEIGHT * 4)
  let readback = run gpu.createBuffer(
    &device,
    &BufferDescriptor.make(b"scene readback", usize.toU64(size), flags.WGPUBufferUsage_CopyDst | flags.WGPUBufferUsage_MapRead, false),
  )
  run timeRecord() |> Effect.provideMut<Allocator>(&mut allocator)
  let solid = run solids() |> Effect.provideMut<Allocator>(&mut allocator)
  run timeScene("solids-frame", "solids-submit", &device, &queue, &mut renderer, &solid.scene, &texture, &view, &readback)
    |> Effect.provideMut<Allocator>(&mut allocator)
  let gradient = run gradients() |> Effect.provideMut<Allocator>(&mut allocator)
  run timeScene("gradients-frame", "gradients-submit", &device, &queue, &mut renderer, &gradient.scene, &texture, &view, &readback)
    |> Effect.provideMut<Allocator>(&mut allocator)
  let layered = run layers() |> Effect.provideMut<Allocator>(&mut allocator)
  run timeScene("layers-frame", "layers-submit", &device, &queue, &mut renderer, &layered.scene, &texture, &view, &readback)
    |> Effect.provideMut<Allocator>(&mut allocator)
  let imaged = run projectiveImages() |> Effect.provideMut<Allocator>(&mut allocator)
  run timeScene("images-frame", "images-submit", &device, &queue, &mut renderer, &imaged.scene, &texture, &view, &readback)
    |> Effect.provideMut<Allocator>(&mut allocator)
  run timeFilters(&device, &queue) |> Effect.provideMut<Allocator>(&mut allocator)
  return 0
}

effect fn failed<E>(error: E) -> i32 {
  drop error
  StderrWriter.print("scene bench failed\n", &())
  return 2
}

effect fn gpuFailed(error: GpuError) -> i32
  ! never {
  StderrWriter.print("scene bench failed with GPU error {}: {:?}\n", &(error.code, error.message.asSlice()))
  return 2
}

pub fn main() -> i32 {
  let mut clock = OsMonotonicClock.make()
  return run Effect.catchAll(Effect.catch<GpuError>(program(), gpuFailed), failed)
    |> Effect.provideMut<MonotonicClock>(&mut clock)
}
'''

IMPORTS = """import silk.num.i64
import silk.system.monotonic_clock { MonotonicClock }
import silk.system.monotonic_clock_native { OsMonotonicClock }
import silk.time.mark { Mark }
"""


def main():
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    modules = os.path.abspath(sys.argv[1])
    out = sys.argv[2] if len(sys.argv) > 2 else "build/gpu_scene_original_bench"
    lib = os.path.join(modules, "lib")
    source = open(os.path.join(lib, "graphics/modules/gpu_scene/tests/src/main.silk")).read()
    head = source[:source.index("effect fn program() -> i32")]
    head = head.replace("import silk.num.f64\n", "import silk.num.f64\n" + IMPORTS, 1)
    version = "0.1.0-dev.119+69cd26ea5991"
    for line in open(os.path.join(modules, "silk.toml")):
        if line.startswith("silk-version"):
            version = line.split('"')[1]
    os.makedirs(os.path.join(out, "src"), exist_ok=True)
    with open(os.path.join(out, "silk.toml"), "w") as f:
        f.write(f"""[package]
name = "graphics-gpu-scene-bench"
version = "0.1.0"
silk-version = "{version}"

[dependencies]
vector = {{ path = "{lib}/graphics/modules/vector", package = "graphics-vector" }}
gpu_scene = {{ path = "{lib}/graphics/modules/gpu_scene", package = "graphics-gpu-scene" }}
webgpu = {{ path = "{lib}/native/modules/gpu/webgpu", package = "gpu-webgpu" }}
webgpu_sys = {{ path = "{lib}/native/modules/gpu/webgpu/sys", package = "gpu-webgpu-sys" }}
""")
    with open(os.path.join(out, "src/main.silk"), "w") as f:
        f.write(head + BENCH)
    print(out)


if __name__ == "__main__":
    main()
