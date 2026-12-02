// Kleine WebGL-viewer voor het geüploade model: belicht met zichtbare printlagen, draait langzaam
// rond en is met een horizontale veeg te draaien. Geen bibliotheek nodig.

const VERTEX = `
attribute vec3 position;
attribute vec3 normal;
uniform mat3 rotation;
uniform vec2 scale;
varying vec3 vNormal;
varying float vHeight;
void main() {
  vec3 p = rotation * position;
  vNormal = rotation * normal;
  vHeight = position.z;
  gl_Position = vec4(p.x * scale.x, p.y * scale.y, -p.z * 0.5, 1.0);
}`;

const FRAGMENT = `
precision mediump float;
varying vec3 vNormal;
varying float vHeight;
void main() {
  // abs(): ook driehoeken met omgekeerde normaal worden netjes belicht.
  float light = abs(dot(normalize(vNormal), normalize(vec3(0.35, 0.55, 0.75))));
  // Printlagen: om de zoveel hoogte een iets donkerdere band, zoals bij een echte print.
  float layer = 1.0 - 0.13 * step(0.5, fract(vHeight * 26.0));
  gl_FragColor = vec4(vec3(1.0, 0.61, 0.72) * (0.5 + 0.5 * light) * layer, 1.0);
}`;

const TILT = (-65 * Math.PI) / 180; // model staat met z omhoog; we kijken er schuin bovenop

export function createViewer(canvas) {
  const gl = canvas.getContext('webgl', { antialias: true, alpha: true });
  if (!gl) {
    canvas.hidden = true;
    return null;
  }

  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  gl.useProgram(program);
  gl.enable(gl.DEPTH_TEST);

  const buffers = { position: gl.createBuffer(), normal: gl.createBuffer() };
  const uRotation = gl.getUniformLocation(program, 'rotation');
  const uScale = gl.getUniformLocation(program, 'scale');

  let count = 0;
  let yaw = 0.6;
  let spinning = !matchMedia('(prefers-reduced-motion: reduce)').matches;
  let frame = 0;

  function bind(name, data) {
    const location = gl.getAttribLocation(program, name);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffers[name]);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(location);
    gl.vertexAttribPointer(location, 3, gl.FLOAT, false, 0, 0);
  }

  function draw() {
    frame = 0;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.round(canvas.clientWidth * ratio);
    const height = Math.round(canvas.clientHeight * ratio);
    if (!width || !height) return;
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    gl.viewport(0, 0, width, height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    if (!count) return;

    const c = Math.cos(yaw), s = Math.sin(yaw);
    const ca = Math.cos(TILT), sa = Math.sin(TILT);
    // Rx(TILT) · Rz(yaw), kolomsgewijs
    gl.uniformMatrix3fv(uRotation, false, [c, ca * s, sa * s, -s, ca * c, sa * c, 0, -sa, ca]);
    const aspect = width / height;
    gl.uniform2f(uScale, aspect > 1 ? 1 / aspect : 1, aspect > 1 ? 1 : aspect);
    gl.drawArrays(gl.TRIANGLES, 0, count);

    if (spinning) {
      yaw += 0.006;
      schedule();
    }
  }

  function schedule() {
    if (!frame) frame = requestAnimationFrame(draw);
  }

  // Slepen draait het model; verticaal scrollen blijft gewoon werken (touch-action: pan-y).
  let dragX = null;
  canvas.addEventListener('pointerdown', (e) => {
    dragX = e.clientX;
    spinning = false;
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (dragX === null) return;
    yaw += (e.clientX - dragX) * 0.012;
    dragX = e.clientX;
    schedule();
  });
  for (const type of ['pointerup', 'pointercancel']) canvas.addEventListener(type, () => (dragX = null));
  window.addEventListener('resize', schedule);

  return {
    /** @param positions Float32Array met 9 getallen per driehoek */
    show(positions) {
      const min = [Infinity, Infinity, Infinity];
      const max = [-Infinity, -Infinity, -Infinity];
      for (let i = 0; i < positions.length; i++) {
        const axis = i % 3;
        if (positions[i] < min[axis]) min[axis] = positions[i];
        if (positions[i] > max[axis]) max[axis] = positions[i];
      }
      const center = min.map((m, i) => (m + max[i]) / 2);
      const radius = Math.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2]) / 2 || 1;
      const fit = 0.92 / radius;

      const scaled = new Float32Array(positions.length);
      const normals = new Float32Array(positions.length);
      for (let i = 0; i < positions.length; i += 9) {
        for (let k = 0; k < 9; k++) scaled[i + k] = (positions[i + k] - center[k % 3]) * fit;
        const ux = scaled[i + 3] - scaled[i], uy = scaled[i + 4] - scaled[i + 1], uz = scaled[i + 5] - scaled[i + 2];
        const vx = scaled[i + 6] - scaled[i], vy = scaled[i + 7] - scaled[i + 1], vz = scaled[i + 8] - scaled[i + 2];
        const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        for (let k = 0; k < 9; k += 3) {
          normals[i + k] = nx;
          normals[i + k + 1] = ny;
          normals[i + k + 2] = nz;
        }
      }
      bind('position', scaled);
      bind('normal', normals);
      count = positions.length / 3;
      schedule();
    },
  };
}
