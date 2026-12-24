export function createGL(canvas, memory, shaders) {
  const gl = canvas.getContext('webgl2', {
    alpha: false, antialias: false, depth: true, stencil: false, powerPreference: 'high-performance',
  });
  if (!gl) throw new Error('WebGL2 is unavailable');

  const halfFloat = gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float');
  const anisotropy = gl.getExtension('EXT_texture_filter_anisotropic');
  const maxAnisotropy = anisotropy ? Math.min(4, gl.getParameter(anisotropy.MAX_TEXTURE_MAX_ANISOTROPY_EXT)) : 1;
  const maxAttachments = Math.min(gl.getParameter(gl.MAX_COLOR_ATTACHMENTS), gl.getParameter(gl.MAX_DRAW_BUFFERS));
  const maxSize = Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE), gl.getParameter(gl.MAX_RENDERBUFFER_SIZE));
  const maxUnits = gl.getParameter(gl.MAX_COMBINED_TEXTURE_IMAGE_UNITS);
  const decoder = new TextDecoder('utf-8', { fatal: true });
  const programs = new Map();
  const meshes = new Map();
  const targets = new Map();
  let current = null;
  let active = null;
  let depthWrite = true;
  gl.depthFunc(gl.LEQUAL);

  function text(address, length) {
    return decoder.decode(new Uint8Array(memory().buffer, address >>> 0, length >>> 0));
  }

  function lookup(table, id, type) {
    const value = table.get(id);
    if (!value) throw new Error(`Unknown ${type} ${id}`);
    return value;
  }

  function expand(name, stack = []) {
    if (stack.includes(name)) throw new Error(`Circular shader include: ${[...stack, name].join(' -> ')}`);
    const source = shaders.get(name);
    if (typeof source !== 'string') throw new Error(`Missing shader: ${name}`);
    return source.replace(/^[ \t]*#include[ \t]+"([^"\r\n]+)"[ \t]*(?:\/\/.*)?$/gm,
      (_, file) => expand(file, [...stack, name]));
  }

  function attach(program, name, type) {
    const source = expand(name);
    const shader = gl.createShader(type);
    if (!shader) throw new Error(`Cannot allocate shader ${name}`);
    try {
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        throw new Error(`${name}: ${gl.getShaderInfoLog(shader)}`);
      }
      gl.attachShader(program, shader);
    } finally {
      gl.deleteShader(shader);
    }
  }

  function program(id, vertex, fragment) {
    const handle = gl.createProgram();
    if (!handle) throw new Error(`Cannot allocate program ${id}`);
    try {
      attach(handle, vertex, gl.VERTEX_SHADER);
      attach(handle, fragment, gl.FRAGMENT_SHADER);
      gl.linkProgram(handle);
      if (!gl.getProgramParameter(handle, gl.LINK_STATUS)) {
        throw new Error(`${vertex} + ${fragment}: ${gl.getProgramInfoLog(handle)}`);
      }
    } catch (error) {
      gl.deleteProgram(handle);
      throw error;
    }
    const previous = programs.get(id);
    const next = { handle, uniforms: new Map() };
    programs.set(id, next);
    if (previous === current) use(id);
    if (previous) gl.deleteProgram(previous.handle);
  }

  function use(id) {
    current = lookup(programs, id, 'program');
    gl.useProgram(current.handle);
  }

  function uniform(address, length) {
    if (!current) throw new Error('No active program');
    const name = text(address, length);
    const cache = current.uniforms;
    if (!cache.has(name)) cache.set(name, gl.getUniformLocation(current.handle, name));
    return cache.get(name);
  }

  function createMesh() {
    const vao = gl.createVertexArray();
    const vertices = gl.createBuffer();
    const indices = gl.createBuffer();
    if (!vao || !vertices || !indices) throw new Error('Cannot allocate mesh');
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vertices);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indices);
    for (let location = 0; location < 3; location++) {
      gl.enableVertexAttribArray(location);
      gl.vertexAttribPointer(location, location === 2 ? 4 : 3, gl.FLOAT, false, 40, location * 12);
    }
    return { vao, vertices, indices, count: 0 };
  }

  function mesh(id, vertexAddress, floats, indexAddress, count) {
    if (floats <= 0 || floats % 10 || count <= 0 || count % 3) throw new Error(`Invalid mesh layout: ${id}`);
    const bytes = memory().buffer;
    const vertices = new Float32Array(bytes, vertexAddress >>> 0, floats);
    const indices = new Uint32Array(bytes, indexAddress >>> 0, count);
    const limit = floats / 10;
    for (let index = 0; index < count; index++) {
      if (indices[index] >= limit) throw new RangeError(`Mesh ${id}: index ${index} out of bounds`);
    }

    if (!meshes.has(id)) meshes.set(id, createMesh());
    const entry = meshes.get(id);
    gl.bindVertexArray(entry.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, entry.vertices);
    gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.DYNAMIC_DRAW);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.DYNAMIC_DRAW);
    entry.count = count;
  }

  function samplesFor(format, depth, requested) {
    if (requested <= 1) return 1;
    const supported = type => gl.getInternalformatParameter(gl.RENDERBUFFER, type, gl.SAMPLES);
    const depthCounts = depth && supported(gl.DEPTH_COMPONENT24);
    const common = supported(format).filter(count => count <= requested && (!depth || depthCounts.includes(count)));
    return Math.max(1, ...common);
  }

  function renderbuffer(target, format, point) {
    const buffer = gl.createRenderbuffer();
    if (!buffer) throw new Error('Cannot allocate renderbuffer');
    target.buffers.push(buffer);
    gl.bindRenderbuffer(gl.RENDERBUFFER, buffer);
    const { width, height, samples } = target;
    if (samples > 1) gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, format, width, height);
    else gl.renderbufferStorage(gl.RENDERBUFFER, format, width, height);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, point, gl.RENDERBUFFER, buffer);
  }

  function colorTexture(target, point) {
    const texture = gl.createTexture();
    if (!texture) throw new Error('Cannot allocate texture');
    target.textures.push(texture);
    const type = target.format === gl.RGBA16F ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE;
    const filter = target.linear ? gl.LINEAR : gl.NEAREST;
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, target.format, target.width, target.height, 0, gl.RGBA, type, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, point, gl.TEXTURE_2D, texture, 0);
  }

  function dispose(target) {
    for (const texture of target.textures) gl.deleteTexture(texture);
    for (const buffer of target.buffers) gl.deleteRenderbuffer(buffer);
    gl.deleteFramebuffer(target.frame);
    if (target.resolve) gl.deleteFramebuffer(target.resolve);
  }

  function complete(target) {
    gl.drawBuffers(target.points);
    return gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
  }

  function allocate(config, format, samples) {
    const frame = gl.createFramebuffer();
    if (!frame) throw new Error('Cannot allocate framebuffer');
    const target = { ...config, format, samples, frame, buffers: [], textures: [], resolve: null };
    try {
      if (samples > 1) {
        target.resolve = gl.createFramebuffer();
        if (!target.resolve) throw new Error('Cannot allocate resolve framebuffer');
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, target.resolve || frame);
      for (const point of target.points) colorTexture(target, point);
      if (target.resolve) {
        if (!complete(target)) return null;
        gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
        for (const point of target.points) renderbuffer(target, format, point);
      }
      if (config.depth) renderbuffer(target, gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT);
      target.ready = complete(target);
      return target.ready ? target : null;
    } finally {
      if (!target.ready) dispose(target);
    }
  }

  function makeTarget(config) {
    const prior = gl.getParameter(gl.TEXTURE_BINDING_2D);
    try {
      const formats = config.hdr && halfFloat ? [gl.RGBA16F, gl.RGBA8] : [gl.RGBA8];
      for (const format of formats) {
        const samples = samplesFor(format, config.depth, config.requested);
        const target = allocate(config, format, samples) || (samples > 1 && allocate(config, format, 1));
        if (target) return target;
      }
      throw new Error(`Incomplete framebuffer: ${config.width} × ${config.height}`);
    } finally {
      gl.bindTexture(gl.TEXTURE_2D, prior);
      gl.bindRenderbuffer(gl.RENDERBUFFER, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, active?.frame ?? null);
    }
  }

  function target(id, width, height, count, depth, linear, hdr, requested) {
    if (!id || width < 1 || height < 1 || width > maxSize || height > maxSize || count < 1 || count > maxAttachments) {
      throw new RangeError(`Invalid target ${id}: ${width} × ${height}, ${count} attachments`);
    }
    const old = targets.get(id);
    const config = { width, height, count, depth, linear, hdr, requested };
    if (old && Object.keys(config).every(key => old[key] === config[key])) return;
    config.points = Array.from({ length: count }, (_, index) => gl.COLOR_ATTACHMENT0 + index);
    const next = makeTarget(config);
    targets.set(id, next);
    if (active === old) bind(next);
    if (old) dispose(old);
  }

  function resolve(target) {
    if (!target?.resolve || !target.dirty) return;
    const { width, height, points } = target;
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, target.frame);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, target.resolve);
    for (const point of points) {
      gl.readBuffer(point);
      gl.drawBuffers(points.map(value => value === point ? point : gl.NONE));
      gl.blitFramebuffer(0, 0, width, height, 0, 0, width, height, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    }
    gl.drawBuffers(points);
    gl.readBuffer(gl.COLOR_ATTACHMENT0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, active?.frame ?? null);
    target.dirty = false;
  }

  function bind(next) {
    active = next;
    gl.bindFramebuffer(gl.FRAMEBUFFER, active?.frame ?? null);
    gl.viewport(0, 0, active?.width ?? gl.drawingBufferWidth, active?.height ?? gl.drawingBufferHeight);
  }

  function begin(id, clear) {
    const next = id ? lookup(targets, id, 'target') : null;
    if (active !== next) resolve(active);
    bind(next);
    if (!clear) return;
    if (active) active.dirty = true;
    gl.depthMask(true);
    gl.clearColor(0, 0, 0, 0);
    gl.clearDepth(1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.depthMask(depthWrite);
  }

  function state(test, write, cull, blend) {
    depthWrite = Boolean(write);
    gl.depthMask(depthWrite);
    if (test) gl.enable(gl.DEPTH_TEST); else gl.disable(gl.DEPTH_TEST);
    if (cull) gl.enable(gl.CULL_FACE); else gl.disable(gl.CULL_FACE);
    if (blend) gl.enable(gl.BLEND); else gl.disable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }

  function texture(address, length, unit, id, attachment) {
    const source = lookup(targets, id, 'target');
    if (source === active) throw new Error(`Cannot sample active render target ${id}`);
    if (!source.textures[attachment] || unit < 0 || unit >= maxUnits) throw new RangeError('Invalid texture binding');
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, source.textures[attachment]);
    gl.uniform1i(uniform(address, length), unit);
  }

  function mipmaps(id) {
    const source = lookup(targets, id, 'target');
    resolve(source);
    const prior = gl.getParameter(gl.TEXTURE_BINDING_2D);
    const filter = source.linear ? gl.LINEAR_MIPMAP_LINEAR : gl.NEAREST_MIPMAP_NEAREST;
    for (const image of source.textures) {
      gl.bindTexture(gl.TEXTURE_2D, image);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
      if (source.linear && anisotropy) {
        gl.texParameterf(gl.TEXTURE_2D, anisotropy.TEXTURE_MAX_ANISOTROPY_EXT, maxAnisotropy);
      }
    }
    gl.bindTexture(gl.TEXTURE_2D, prior);
  }

  function draw(id) {
    if (!current) throw new Error('No active program');
    if (active) active.dirty = true;
    if (id === undefined) {
      gl.bindVertexArray(null);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      return;
    }
    const entry = lookup(meshes, id, 'mesh');
    gl.bindVertexArray(entry.vao);
    gl.drawElements(gl.TRIANGLES, entry.count, gl.UNSIGNED_INT, 0);
  }

  function matrix(address, length, values, count, dimension) {
    if ((dimension !== 3 && dimension !== 4) || count !== dimension * dimension) {
      throw new RangeError(`Expected a ${dimension} × ${dimension} matrix`);
    }
    const data = new Float32Array(memory().buffer, values >>> 0, count);
    const location = uniform(address, length);
    if (dimension === 3) gl.uniformMatrix3fv(location, false, data);
    else gl.uniformMatrix4fv(location, false, data);
  }

  return {
    silk_gl_program: (id, vert, vertSize, frag, fragSize) => program(id, text(vert, vertSize), text(frag, fragSize)),
    silk_gl_use: use,
    silk_gl_mesh: mesh,
    silk_gl_draw: draw,
    silk_gl_fullscreen: () => draw(),
    silk_gl_target: target,
    silk_gl_begin: begin,
    silk_gl_state: state,
    silk_gl_additive() {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
    },
    silk_gl_texture: texture,
    silk_gl_mipmaps: mipmaps,
    silk_gl_f1: (address, length, first) => gl.uniform1f(uniform(address, length), first),
    silk_gl_f2: (address, length, first, second) => gl.uniform2f(uniform(address, length), first, second),
    silk_gl_f3: (address, length, first, second, third) => gl.uniform3f(uniform(address, length), first, second, third),
    silk_gl_f4: (address, length, first, second, third, fourth) =>
      gl.uniform4f(uniform(address, length), first, second, third, fourth),
    silk_gl_i1: (address, length, value) => gl.uniform1i(uniform(address, length), value),
    silk_gl_matrix: matrix,
  };
}
