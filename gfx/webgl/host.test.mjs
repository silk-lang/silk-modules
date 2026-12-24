import assert from 'node:assert/strict';
import test from 'node:test';
import { createGL } from './host.mjs';

function recordingContext() {
  const calls = [];
  const memory = new WebAssembly.Memory({ initial: 1 });
  const shaders = new Map();
  const gl = new Proxy({
    drawingBufferWidth: 800, drawingBufferHeight: 600,
    COLOR_ATTACHMENT0: 36064, NONE: 0,
    getExtension: () => null,
    getParameter: key => key === gl.TEXTURE_BINDING_2D ? null : 4096,
    getInternalformatParameter: (_, format) => format === gl.DEPTH_COMPONENT24 ? [2] : [4, 2],
    checkFramebufferStatus: () => gl.FRAMEBUFFER_COMPLETE,
    getShaderParameter: () => true,
    getProgramParameter: () => true,
  }, {
    get(context, key) {
      if (key in context) return context[key];
      if (/^[A-Z]/.test(key)) return key;
      return (...args) => {
        calls.push({ key, args });
        if (key.startsWith('create')) return {};
      };
    },
  });
  const env = createGL({ getContext: () => gl }, () => memory, shaders);
  const recorded = name => calls.filter(call => call.key === name).map(call => call.args);
  return { env, gl, recorded, memory, shaders };
}

test('MSAA resolves each attachment once when leaving a dirty pass and rejects feedback', () => {
  const { env, gl, recorded } = recordingContext();
  env.silk_gl_target(1, 64, 32, 2, 1, 1, 0, 4);
  const storage = recorded('renderbufferStorageMultisample');
  assert.deepEqual(storage.map(args => args[1]), [2, 2, 2]);
  env.silk_gl_begin(1, 1);
  assert.throws(() => env.silk_gl_texture(0, 0, 0, 1, 1), /active render target/);
  assert.equal(recorded('blitFramebuffer').length, 0);

  env.silk_gl_begin(0, 1);
  const first = gl.COLOR_ATTACHMENT0;
  assert.deepEqual(recorded('readBuffer').slice(0, 2), [[first], [first + 1]]);
  assert.deepEqual(recorded('drawBuffers').slice(-3), [
    [[first, gl.NONE]], [[gl.NONE, first + 1]], [[first, first + 1]],
  ]);
  assert.deepEqual(recorded('viewport').at(-1), [0, 0, 800, 600]);
  env.silk_gl_begin(1, 0);
  env.silk_gl_begin(0, 0);
  const blit = [0, 0, 64, 32, 0, 0, 64, 32, gl.COLOR_BUFFER_BIT, gl.NEAREST];
  assert.deepEqual(recorded('blitFramebuffer'), [blit, blit]);
});

test('identical targets reuse storage; resizing an active target replaces it and updates the viewport', () => {
  const { env, recorded } = recordingContext();
  const resize = width => env.silk_gl_target(3, width, 24, 1, 1, 0, 0, 4);
  resize(32);
  env.silk_gl_begin(3, 1);
  resize(32);
  assert.equal(recorded('createTexture').length, 1);
  resize(96);
  assert.equal(recorded('createTexture').length, 2);
  assert.equal(recorded('deleteTexture').length, 1);
  assert.equal(recorded('deleteFramebuffer').length, 2);
  assert.equal(recorded('deleteRenderbuffer').length, 2);
  assert.deepEqual(recorded('viewport').at(-1), [0, 0, 96, 24]);
});

test('nested shader includes expand from the map and report cycles or missing files', () => {
  const { env, memory, shaders, recorded } = recordingContext();
  new Uint8Array(memory.buffer).set(new TextEncoder().encode('vertfrag'));
  shaders.set('vert', '#version 300 es\n#include "shared"');
  shaders.set('frag', 'void main() {}');
  shaders.set('shared', '  #include "body"');
  const compile = () => env.silk_gl_program(1, 0, 4, 4, 4);
  assert.throws(compile, /Missing shader: body/);
  shaders.set('body', '#include "shared"');
  assert.throws(compile, /shared -> body -> shared/);
  shaders.set('body', 'void main() {}');
  compile();
  assert.equal(recorded('shaderSource')[0][1], '#version 300 es\nvoid main() {}');
});

test('invalid triangle indices cannot overwrite a previously uploaded mesh', () => {
  const { env, memory, recorded } = recordingContext();
  const indices = new Uint32Array(memory.buffer, 120, 3);
  indices.set([0, 1, 2]);
  const upload = () => env.silk_gl_mesh(7, 0, 30, 120, 3);
  upload();
  indices[2] = 3;
  assert.throws(upload, /out of bounds/);
  assert.equal(recorded('bufferData').length, 2);
});
