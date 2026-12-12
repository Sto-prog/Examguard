import { useEffect, useRef, useState } from 'react';

type Props = { className?: string };

type Instance = { x: number; y: number; z: number; scale: number; seed: number; color: [number, number, number] };

const cubeVertices = new Float32Array((() => {
  const faces: Array<{ n: [number, number, number]; c: Array<[number, number, number]> }> = [
    { n: [0, 0, 1], c: [[-.5,-.5,.5],[.5,-.5,.5],[.5,.5,.5],[-.5,.5,.5]] },
    { n: [0, 0, -1], c: [[.5,-.5,-.5],[-.5,-.5,-.5],[-.5,.5,-.5],[.5,.5,-.5]] },
    { n: [1, 0, 0], c: [[.5,-.5,.5],[.5,-.5,-.5],[.5,.5,-.5],[.5,.5,.5]] },
    { n: [-1, 0, 0], c: [[-.5,-.5,-.5],[-.5,-.5,.5],[-.5,.5,.5],[-.5,.5,-.5]] },
    { n: [0, 1, 0], c: [[-.5,.5,.5],[.5,.5,.5],[.5,.5,-.5],[-.5,.5,-.5]] },
    { n: [0, -1, 0], c: [[-.5,-.5,-.5],[.5,-.5,-.5],[.5,-.5,.5],[-.5,-.5,.5]] },
  ];
  const data: number[] = [];
  const order = [0, 1, 2, 0, 2, 3];
  faces.forEach((face) => order.forEach((index) => data.push(...face.c[index], ...face.n)));
  return data;
})());

const instances: Instance[] = [
  { x: -.98, y: .47, z: .1, scale: .24, seed: .12, color: [.16, .24, .98] },
  { x: -.28, y: .58, z: -.2, scale: .13, seed: .31, color: [.92, .94, 1] },
  { x: .42, y: .55, z: .2, scale: .21, seed: .51, color: [.43, .3, .98] },
  { x: 1.05, y: .25, z: -.1, scale: .29, seed: .73, color: [.16, .24, .98] },
  { x: -.78, y: -.23, z: -.25, scale: .16, seed: .92, color: [.92, .94, 1] },
  { x: -.12, y: -.12, z: .15, scale: .27, seed: 1.13, color: [.2, .28, .96] },
  { x: .62, y: -.2, z: -.2, scale: .14, seed: 1.32, color: [.76, .98, .08] },
  { x: 1.16, y: -.49, z: .18, scale: .2, seed: 1.53, color: [.87, .89, 1] },
  { x: -.43, y: -.7, z: .08, scale: .2, seed: 1.74, color: [.48, .32, .98] },
  { x: .32, y: -.67, z: -.1, scale: .11, seed: 1.91, color: [.87, .89, 1] },
  { x: .93, y: .75, z: -.25, scale: .1, seed: 2.11, color: [.76, .98, .08] },
  { x: -.04, y: .88, z: .12, scale: .09, seed: 2.33, color: [.46, .55, 1] },
  { x: .86, y: -.83, z: .08, scale: .12, seed: 2.51, color: [.46, .55, 1] },
  { x: -1.2, y: .78, z: -.1, scale: .1, seed: 2.74, color: [.46, .55, 1] },
];

const vertexShader = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPosition;
layout(location=1) in vec3 aNormal;
layout(location=2) in vec3 aOffset;
layout(location=3) in float aScale;
layout(location=4) in float aSeed;
layout(location=5) in vec3 aColor;
uniform float uTime;
uniform vec2 uPointer;
uniform vec2 uResolution;
out vec3 vColor;
out float vAlpha;
mat3 rotateX(float a){float c=cos(a),s=sin(a);return mat3(1.,0.,0.,0.,c,s,0.,-s,c);}
mat3 rotateY(float a){float c=cos(a),s=sin(a);return mat3(c,0.,-s,0.,1.,0.,s,0.,c);}
void main(){
  float t=uTime*.32+aSeed*5.7;
  float rx=sin(t)*.32+uPointer.y*.20;
  float ry=cos(t*.82)*.5+uPointer.x*.28;
  mat3 rot=rotateY(ry)*rotateX(rx);
  vec3 center=aOffset;
  vec2 pointerWorld=vec2((uPointer.x)*1.5,(uPointer.y)*1.05);
  vec2 away=center.xy-pointerWorld;
  float distanceToPointer=length(away);
  center.xy+=normalize(away+vec2(.0001))*(.13*exp(-distanceToPointer*2.1));
  vec3 local=rot*(aPosition*aScale);
  vec3 position=local+center;
  position.y+=sin(t*1.4)*.025;
  vec3 normal=normalize(rot*aNormal);
  float light=.48+max(dot(normal,normalize(vec3(-.45,.7,1.))),0.)*.55;
  vColor=aColor*light;
  vAlpha=.84;
  float aspect=uResolution.x/max(uResolution.y,1.);
  gl_Position=vec4(position.x*.88/max(aspect,.8),position.y*1.04,position.z*.12,1.);
}`;

const fragmentShader = `#version 300 es
precision highp float;
in vec3 vColor;
in float vAlpha;
out vec4 outColor;
void main(){outColor=vec4(vColor,vAlpha);}`;

function compileShader(gl: WebGL2RenderingContext, type: number, source: string): WebGLShader {
  const shader = gl.createShader(type);
  if (!shader) throw new Error('Unable to create WebGL shader');
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const message = gl.getShaderInfoLog(shader) || 'Unknown shader compilation error';
    gl.deleteShader(shader);
    throw new Error(message);
  }
  return shader;
}

function createProgram(gl: WebGL2RenderingContext): WebGLProgram {
  const vertex = compileShader(gl, gl.VERTEX_SHADER, vertexShader);
  const fragment = compileShader(gl, gl.FRAGMENT_SHADER, fragmentShader);
  const program = gl.createProgram();
  if (!program) throw new Error('Unable to create WebGL program');
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  gl.deleteShader(vertex);
  gl.deleteShader(fragment);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const message = gl.getProgramInfoLog(program) || 'Unknown WebGL program link error';
    gl.deleteProgram(program);
    throw new Error(message);
  }
  return program;
}

export default function InteractiveCanvas({ className = '' }: Props) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [fallback, setFallback] = useState(false);
  const readoutRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const lowPower = (navigator.hardwareConcurrency || 8) <= 4 || window.matchMedia('(max-width: 640px)').matches;
    if (reducedMotion || lowPower) { setFallback(true); return; }

    const gl = canvas.getContext('webgl2', { alpha: true, antialias: true, powerPreference: 'low-power' });
    if (!gl) { setFallback(true); return; }

    let program: WebGLProgram | null = null;
    let vao: WebGLVertexArrayObject | null = null;
    let cubeBuffer: WebGLBuffer | null = null;
    let instanceBuffer: WebGLBuffer | null = null;
    let frame = 0;
    let isRunning = true;
    let resizeObserver: ResizeObserver | null = null;
    let disposed = false;
    const pointer = { x: 0, y: 0, targetX: 0, targetY: 0 };
    const start = performance.now();

    try {
      program = createProgram(gl);
      vao = gl.createVertexArray();
      cubeBuffer = gl.createBuffer();
      instanceBuffer = gl.createBuffer();
      if (!vao || !cubeBuffer || !instanceBuffer) throw new Error('Unable to initialize WebGL buffers');
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, cubeBuffer);
      gl.bufferData(gl.ARRAY_BUFFER, cubeVertices, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);

      const instanceData = new Float32Array(instances.flatMap((item) => [item.x, item.y, item.z, item.scale, item.seed, ...item.color]));
      gl.bindBuffer(gl.ARRAY_BUFFER, instanceBuffer);
      gl.bufferData(gl.ARRAY_BUFFER, instanceData, gl.STATIC_DRAW);
      const stride = 8 * Float32Array.BYTES_PER_ELEMENT;
      const attributes: Array<{ location: number; size: number; offset: number }> = [
        { location: 2, size: 3, offset: 0 }, { location: 3, size: 1, offset: 3 },
        { location: 4, size: 1, offset: 4 }, { location: 5, size: 3, offset: 5 },
      ];
      attributes.forEach(({ location, size, offset }) => {
        gl.enableVertexAttribArray(location);
        gl.vertexAttribPointer(location, size, gl.FLOAT, false, stride, offset * Float32Array.BYTES_PER_ELEMENT);
        gl.vertexAttribDivisor(location, 1);
      });
      gl.bindVertexArray(null);
      gl.enable(gl.DEPTH_TEST);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.clearColor(0, 0, 0, 0);

      const resize = () => {
        if (!canvas || disposed) return;
        const rect = canvas.getBoundingClientRect();
        const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
        const width = Math.max(1, Math.round(rect.width * dpr));
        const height = Math.max(1, Math.round(rect.height * dpr));
        if (canvas.width !== width || canvas.height !== height) {
          canvas.width = width;
          canvas.height = height;
          gl.viewport(0, 0, width, height);
        }
      };
      resizeObserver = new ResizeObserver(resize);
      resizeObserver.observe(canvas);
      resize();

      const onPointerMove = (event: PointerEvent) => {
        const rect = canvas.getBoundingClientRect();
        pointer.targetX = Math.max(-1, Math.min(1, ((event.clientX - rect.left) / rect.width) * 2 - 1));
        pointer.targetY = Math.max(-1, Math.min(1, 1 - ((event.clientY - rect.top) / rect.height) * 2));
        if (readoutRef.current) readoutRef.current.textContent = `${Math.round((pointer.targetX + 1) * 50)} / ${Math.round((pointer.targetY + 1) * 50)}`;
      };
      window.addEventListener('pointermove', onPointerMove, { passive: true });

      const timeLocation = gl.getUniformLocation(program, 'uTime');
      const pointerLocation = gl.getUniformLocation(program, 'uPointer');
      const resolutionLocation = gl.getUniformLocation(program, 'uResolution');
      const render = (now: number) => {
        if (disposed || !isRunning) return;
        if (document.visibilityState === 'hidden') return;
        resize();
        pointer.x += (pointer.targetX - pointer.x) * .075;
        pointer.y += (pointer.targetY - pointer.y) * .075;
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        gl.useProgram(program);
        gl.uniform1f(timeLocation, (now - start) / 1000);
        gl.uniform2f(pointerLocation, pointer.x, pointer.y);
        gl.uniform2f(resolutionLocation, canvas.width, canvas.height);
        gl.bindVertexArray(vao);
        gl.drawArraysInstanced(gl.TRIANGLES, 0, 36, instances.length);
        gl.bindVertexArray(null);
        frame = window.requestAnimationFrame(render);
      };
      const onVisibilityChange = () => {
        if (document.visibilityState === 'hidden') {
          isRunning = false;
          window.cancelAnimationFrame(frame);
        } else if (!isRunning) {
          isRunning = true;
          frame = window.requestAnimationFrame(render);
        }
      };
      document.addEventListener('visibilitychange', onVisibilityChange);
      frame = window.requestAnimationFrame(render);

      return () => {
        disposed = true;
        window.cancelAnimationFrame(frame);
        window.removeEventListener('pointermove', onPointerMove);
        document.removeEventListener('visibilitychange', onVisibilityChange);
        resizeObserver?.disconnect();
        if (vao) gl.deleteVertexArray(vao);
        if (cubeBuffer) gl.deleteBuffer(cubeBuffer);
        if (instanceBuffer) gl.deleteBuffer(instanceBuffer);
        if (program) gl.deleteProgram(program);
      };
    } catch (error) {
      console.warn('ExamGuard interactive canvas fell back to CSS:', error);
      setFallback(true);
      if (program) gl.deleteProgram(program);
      return () => { disposed = true; window.cancelAnimationFrame(frame); resizeObserver?.disconnect(); };
    }
  }, []);

  return <div className={`interactive-canvas ${className}`} aria-hidden="true">
    <canvas ref={canvasRef} />
    {fallback && <div className="interactive-canvas-fallback" />}
    <div className="interactive-canvas-hud"><span>INTERACTIVE SYSTEM</span><b ref={readoutRef}>50 / 50</b></div>
  </div>;
}
