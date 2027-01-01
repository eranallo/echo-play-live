// Drawing: skinned characters, painted scenery, glowing effects and soft shadows.
"use strict";
var GL = (() => {
  let gl, skin, flat, W = 1, H = 1, VP, eye; const models = {}, files = {};
  const VS = `#version 300 es
precision highp float;uniform mat4 vp;uniform vec3 lo,ex;uniform vec4 pal[69];
layout(location=0)in vec3 p;layout(location=1)in vec2 b;layout(location=2)in float w;layout(location=3)in vec3 n;layout(location=4)in vec2 t;layout(location=5)in vec4 c;layout(location=6)in float gl;
out vec2 uv;out vec4 col;out vec3 N,P;out float gloss;
void main(){vec4 q=vec4(lo+p*ex,1.);int i=int(b.x)*3,j=int(b.y)*3;vec4 r0=mix(pal[j],pal[i],w),r1=mix(pal[j+1],pal[i+1],w),r2=mix(pal[j+2],pal[i+2],w);P=vec3(dot(r0,q),dot(r1,q),dot(r2,q));N=vec3(dot(r0.xyz,n),dot(r1.xyz,n),dot(r2.xyz,n));uv=t;col=c;gloss=gl;gl_Position=vp*vec4(P,1.);}`;
  const FS = `#version 300 es
precision highp float;uniform sampler2D tx;uniform vec3 eye,key,keyC,amb,low,rim,lampP,lampC;uniform vec4 tint;uniform float gone;in vec2 uv;in vec4 col;in vec3 N,P;in float gloss;out vec4 o;
float h(vec3 p){return fract(sin(dot(floor(p*46.),vec3(12.9,78.2,37.7)))*43758.5);}
void main(){if(gone>0.&&h(P)<gone)discard;vec4 t=texture(tx,uv);float em=clamp((1.-t.a*col.a)*2.,0.,1.);vec3 a=t.rgb*col.rgb,n=normalize(N),v=normalize(eye-P);if(dot(n,v)<-.25)n=-n;
float k=smoothstep(-.25,.95,dot(n,key));vec3 L=mix(low,amb,n.y*.5+.5)+keyC*k;vec3 q=lampP-P;float d=length(q);L+=lampC*max(dot(n,q/d)*.7+.3,0.)/(1.+d*d*1.6);
float f=pow(1.-max(dot(n,v),0.),3.);vec3 c=a*L+rim*f*(.35+.65*smoothstep(-.3,.6,n.y+.2));c+=keyC*pow(max(dot(n,normalize(key+v)),0.),26.)*gloss*.75;c=mix(c,a*1.12,em);c=mix(c,tint.rgb,tint.a);if(gone>0.)c+=vec3(1.,.55,.2)*smoothstep(.16,0.,h(P)-gone);o=vec4(c,1.);}`;
  const VF = `#version 300 es
precision highp float;uniform mat4 vp;layout(location=0)in vec3 p;layout(location=1)in vec2 t;layout(location=2)in vec4 c;out vec2 uv;out vec4 col;void main(){uv=t;col=c;gl_Position=vp*vec4(p,1.);}`;
  const FF = `#version 300 es
precision highp float;uniform sampler2D tx;uniform float cut;in vec2 uv;in vec4 col;out vec4 o;void main(){vec4 t=texture(tx,uv);if(cut>0.&&t.a<cut)discard;o=t*col;}`;
  const prog = (v, f) => { const p = gl.createProgram(); for (const [k, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) { const h = gl.createShader(k); gl.shaderSource(h, s); gl.compileShader(h); if (!gl.getShaderParameter(h, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(h)); gl.attachShader(p, h); } gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p)); const u = {}; for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) { const a = gl.getActiveUniform(p, i).name.replace('[0]', ''); u[a] = gl.getUniformLocation(p, a); } return { p, u }; };
  function init(cv) { gl = cv.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' }); if (!gl) return false; skin = prog(VS, FS); flat = prog(VF, FF); gl.enable(gl.DEPTH_TEST); flat.vb = gl.createBuffer(); flat.va = gl.createVertexArray(); gl.bindVertexArray(flat.va); gl.bindBuffer(gl.ARRAY_BUFFER, flat.vb); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 36, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 36, 12); gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 36, 20); gl.bindVertexArray(null); return true; }
  const bytes = s => { const b = atob(s), o = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) o[i] = b.charCodeAt(i); return o; };
  // the meshes travel squeezed; this opens them up again
  async function open(s, cols) { let b = new Uint8Array(await new Response(new Blob([bytes(s)]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()); if (!cols) return b; const n = b.length / cols, o = new Uint8Array(b.length); for (let c = 0; c < cols; c++) for (let i = 0; i < n; i++) o[i * cols + c] = b[c * n + i]; return o; }
  function texture(img, o = {}) { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, !!o.pre); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); const w = o.repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE; gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, w); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, w); const e = gl.getExtension('EXT_texture_filter_anisotropic'); if (e) gl.texParameterf(gl.TEXTURE_2D, e.TEXTURE_MAX_ANISOTROPY_EXT, 4); return t; }
  const image = src => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(Error('picture')); i.src = src; });
  // model and picture files are plain scripts that hand their data to GL.file()
  const waiting = {}; function file(name, data) { files[name] = data; if (waiting[name]) waiting[name](data); }
  const fetchFile = (name, path) => files[name] ? Promise.resolve(files[name]) : new Promise((ok, no) => { waiting[name] = ok; const s = document.createElement('script'); s.src = path; s.onerror = () => no(Error('missing ' + name)); document.head.appendChild(s); });
  async function model(id) {
    if (models[id]) return models[id]; const d = await fetchFile('m:' + id, `d/${id}.js`), m = { ...d.info }; const [img, VB, IB] = await Promise.all([image(d.tex), open(d.vb, 22), open(d.ib)]); m.tex = texture(img);
    m.va = gl.createVertexArray(); gl.bindVertexArray(m.va); const vb = gl.createBuffer(), ib = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, VB, gl.STATIC_DRAW); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, IB, gl.STATIC_DRAW);
    const A = (i, n, t, nm, o) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, t, nm, 22, o); }; A(0, 3, gl.UNSIGNED_SHORT, true, 0); A(1, 2, gl.UNSIGNED_BYTE, false, 6); A(2, 1, gl.UNSIGNED_BYTE, true, 8); A(3, 3, gl.BYTE, true, 9); A(4, 2, gl.UNSIGNED_SHORT, true, 12); A(5, 4, gl.UNSIGNED_BYTE, true, 16); A(6, 1, gl.UNSIGNED_BYTE, true, 20); gl.bindVertexArray(null);
    m.big = m.nv >= 65536; m.parts = m.ranges.map((r, i) => ({ v: r[0], a: r[1], n: (i + 1 < m.ranges.length ? m.ranges[i + 1][1] : m.ni) - r[1] })); Rig.setup(m); files['m:' + id] = null; return models[id] = m;
  }
  function size(w, h) { W = w; H = h; gl.viewport(0, 0, w, h); }
  function camera(e, at, fov, sy = 0, sx = 0) { eye = e; const P = B3.persp(fov, W / H, .08, 60); P[9] -= sy; P[8] -= sx; VP = B3.m4(P, B3.look(e, at)); } // sy slides the picture up, clear of the menus
  function project(p) { const c = [0, 1, 2, 3].map(r => VP[r] * p[0] + VP[4 + r] * p[1] + VP[8 + r] * p[2] + VP[12 + r]); return c[3] <= .01 ? null : [(c[0] / c[3] * .5 + .5), (.5 - c[1] / c[3] * .5), c[3]]; }
  function clear(c) { gl.clearColor(c[0], c[1], c[2], 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); }
  function person(m, L, o = {}) { const u = skin.u; gl.useProgram(skin.p); gl.uniformMatrix4fv(u.vp, false, VP); gl.uniform3fv(u.lo, m.lo); gl.uniform3fv(u.ex, m.ex); gl.uniform4fv(u.pal, m.pal); gl.uniform3fv(u.eye, eye); gl.uniform3fv(u.key, B3.norm(L.dir)); gl.uniform3fv(u.keyC, L.key); gl.uniform3fv(u.amb, L.amb); gl.uniform3fv(u.low, L.low); gl.uniform3fv(u.rim, L.rim); gl.uniform3fv(u.lampP, o.lampP || [0, -9, 0]); gl.uniform3fv(u.lampC, o.lampC || [0, 0, 0]); gl.uniform4fv(u.tint, o.tint || [0, 0, 0, 0]); gl.uniform1f(u.gone, o.gone || 0);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, m.tex); gl.uniform1i(u.tx, 0); gl.bindVertexArray(m.va); for (const p of m.parts) if (m.show(p.v)) gl.drawElements(gl.TRIANGLES, p.n, m.big ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT, p.a * (m.big ? 4 : 2)); gl.bindVertexArray(null); }
  // flat shapes: v is a list of [x,y,z,u,v,r,g,b,a]; blend is 'solid', 'alpha' or 'add'
  function shape(tex, v, n, blend = 'solid', o = {}) { if (!n) return; gl.useProgram(flat.p); gl.uniformMatrix4fv(flat.u.vp, false, VP); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform1i(flat.u.tx, 0); gl.uniform1f(flat.u.cut, o.cut || 0);
    if (blend !== 'solid') { gl.enable(gl.BLEND); gl.blendFunc(blend === 'add' ? gl.ONE : gl.ONE, blend === 'add' ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); } if (o.top) gl.disable(gl.DEPTH_TEST);
    if (o.buf) { gl.bindVertexArray(o.buf.va); } else { gl.bindVertexArray(flat.va); gl.bindBuffer(gl.ARRAY_BUFFER, flat.vb); gl.bufferData(gl.ARRAY_BUFFER, v, gl.DYNAMIC_DRAW); } gl.drawArrays(gl.TRIANGLES, 0, n); gl.bindVertexArray(null); if (blend !== 'solid') { gl.disable(gl.BLEND); gl.depthMask(true); } if (o.top) gl.enable(gl.DEPTH_TEST); }
  function keep(arr) { const va = gl.createVertexArray(), vb = gl.createBuffer(); gl.bindVertexArray(va); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(arr), gl.STATIC_DRAW); [[0, 3, 0], [1, 2, 12], [2, 4, 20]].forEach(([i, n, o]) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, 36, o); }); gl.bindVertexArray(null); return { va, n: arr.length / 9 }; }
  return { init, model, models, file, fetchFile, image, texture, size, camera, project, clear, person, shape, keep, get eye() { return eye; } };
})();
