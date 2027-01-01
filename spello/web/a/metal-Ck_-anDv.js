import{i as e,p as t,u as n}from"./index-CrDdRKef.js";import{ht as r}from"./KitApp-Cp5mrHJI.js";import{t as i}from"./use-2VgjgNXr.js";import{n as a}from"./src-U9U8Vs3T.js";var o=t(n(),1),s=e(),c=`attribute vec2 p; varying vec2 u; void main() { u = p * .5 + .5; u.y = 1. - u.y; gl_Position = vec4(p, 0., 1.); }`,l=`
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec2 u;
uniform vec2 size;                       // the picture, in page pixels
uniform sampler2D lights, glow;          // live light, sharp and soft
uniform sampler2D s0, s1, s2, s3, s4;    // slopes: r, g = lean; b = dark glass; a = how much of a device is here
uniform vec4 a0, a1, a2, a3, a4;         // picture → piece: the turning part of the transform
uniform vec4 b0, b1, b2, b3, b4;         // its move, its strength, how sharp the clip is
uniform vec4 c0, c1, c2, c3, c4;         // the opening it is seen through
uniform vec4 rings[4];                   // where, when, how strong
uniform float t, rise, dark, stir, unit, seed, framed;
uniform vec3 flat_, up_, low_;
float S(float a, float b, float x) { x = clamp((x - a) / (b - a), 0., 1.); return x * x * (3. - 2. * x); }
// the studio around the metal, seen in it. x to the right, y up
vec3 room(vec2 r) {
  float s = .06 * sin(t * .23), y = r.y + .035 * sin(t * .31 + r.x * 1.7), x = r.x + s;
  vec3 c = flat_;
  if (dark < .5) {
    c = mix(c, vec3(1.1), S(.10, .42, y)); c = mix(c, up_, S(.62, .95, y));
    c = mix(c, low_, S(-.10, -.34, y)); c = mix(c, vec3(.67, .71, .75), S(-.50, -.88, y));
    float d = (abs(x) - .50) / .09; c = mix(c, vec3(.165, .19, .22), exp(-d * d) * S(.35, 0., abs(y)) * .75);
    d = (abs(x) - .74) / .10; c = mix(c, vec3(1.1), exp(-d * d) * .9);
  } else {
    c = mix(c, vec3(.93, .95, .97), S(.22, .40, y) * (1. - S(.62, .80, y))); c = mix(c, up_, S(.80, .96, y));
    c = mix(c, low_, S(-.08, -.30, y)); c = mix(c, vec3(.36, .40, .45), S(-.62, -.92, y));
    float d = (abs(x) - .72) / .09; c = mix(c, vec3(.87, .91, .94), exp(-d * d) * .8);
  }
  return c;
}
void lay(inout vec4 g, sampler2D s, vec4 a, vec4 b, vec4 c, vec2 q) {
  if (b.z <= 0.) return;
  vec2 v = vec2(a.x * q.x + a.z * q.y, a.y * q.x + a.w * q.y) + b.xy;
  if (v.x < 0. || v.y < 0. || v.x > 1. || v.y > 1. || q.x < c.x || q.y < c.y || q.x > c.z || q.y > c.w) return;
  vec4 m = texture2D(s, v); vec2 l = (m.rg - .50196) * 2.; l = sign(l) * l * l * 6.;   // finer steps where the metal is nearly flat
  // a piece that is turned, mirrored or made smaller leans accordingly
  vec4 I = vec4(a.x, a.y * .6, a.z, a.w * .6) * size.x; l = vec2(I.x * l.x + I.y * l.y, I.z * l.x + I.w * l.y) / max(1e-4, length(I.xy));
  g.rg = g.rg * (1. - m.a) + l * b.z; g.b = mix(g.b, m.b, m.a); g.a = max(g.a, m.a * b.z);
}
void main() {
  vec2 q = u * size; vec4 g = vec4(0.);
  // the picture has no frame, so nothing may be cut at its border: a body that runs out of it sinks back into the sheet, and light dies away before it. A view through a window or a camera does have one
  float far = min(min(q.x, size.x - q.x), min(q.y, size.y - q.y)) / unit, sink = max(framed, S(0., 10., far)), fade = max(framed, S(0., 34., far));
  lay(g, s0, a0, b0, c0, q); lay(g, s1, a1, b1, c1, q); lay(g, s2, a2, b2, c2, q); lay(g, s3, a3, b3, c3, q); lay(g, s4, a4, b4, c4, q);
  g *= sink; vec2 n = g.rg * rise; float wall = 1. - g.a * .72;
  // the sheet is never quite still while something works in it
  vec4 L = texture2D(lights, u) * fade; vec2 w = q / unit; float A = stir * (wall * .7 + L.a * 1.25); w += seed;
  n += A * vec2(cos(w.x * .050 + w.y * .021 + t * .80) * .050 + cos(w.x * .083 - w.y * .047 - t * 1.13) * .034, cos(w.y * .062 + w.x * .017 - t * .66) * .050 + sin(w.y * .097 + w.x * .038 + t * .94) * .030);
  for (int i = 0; i < 4; i++) { vec4 o = rings[i]; if (o.w <= 0.) continue; vec2 d = (q - o.xy) / unit; float r = length(d) + .001, age = o.z, f = r - age * 118.; n += (d / r) * o.w * wall * exp(-f * f * .0026) * sin(f * .19) * exp(-age * 1.5) * S(0., 10., r); }
  vec2 px = vec2(2.2) * unit / size;
  // light stands in the metal as a low ridge, so air is seen as something that flows
  // the fine step finds the edge of a lamp, the wide one the roundness of a stream; two taps each way, because eight bits of light are a staircase
  #define LA(x, y) texture2D(lights, u + vec2(x, y) * px).a
  vec2 fine = vec2(LA(1., 0.) - LA(-1., 0.), LA(0., 1.) - LA(0., -1.)), wide = vec2(LA(2.6, .8) + LA(4.2, -1.) - LA(-2.6, -.8) - LA(-4.2, 1.), LA(-.8, 2.6) + LA(1., 4.2) - LA(.8, -2.6) - LA(-1., -4.2));
  n += (fine * .20 + wide * .085) * wall * fade; n *= sink;
  float z = 1. / sqrt(1. + dot(n, n)); vec2 r = vec2(-n.x, n.y) * 2. * z * z;
  // where light lies on the sheet, the sheet does not lean far enough to mirror the dark floor: coloured light stays clean
  float low = -.055 - .03 * (1. - exp(min(0., r.y + .055) / .03)); r.y = mix(r.y, max(r.y, low), (1. - g.a) * S(.0, .22, L.a));
  vec3 c = room(r); float lum = dot(c, vec3(.3, .59, .11));
  // dark glass is the same liquid, tinted
  c = mix(c, c * c * vec3(.21, .24, .29), g.b * mix(.88, .7, dark));
  // the light of the device, mirrored in whatever leans towards it
  vec4 near = texture2D(glow, u + r * vec2(1., -1.) * vec2(26., 26.) * unit / size); float edge = S(.02, .75, length(r)); c = mix(c, near.rgb / max(near.a, .001) * (.35 + .95 * lum), near.a * (.22 * fade + .72 * edge * sink));
  // and the light itself: coloured metal on the wall, a full lit liquid behind an opening
  if (L.a > .003) { vec3 e = L.rgb / L.a; float s = mix(.70, .56, g.a) + mix(.44, .60, g.a) * mix(max(lum, .46), lum, g.a); c = mix(c, e * mix(1., s, .78 - .48 * dark) + smoothstep(.86, 1.08, lum) * .55, L.a * .94); }
  gl_FragColor = vec4(c, 1.);
}`,u,d=e=>{let t=e.createTexture();e.bindTexture(e.TEXTURE_2D,t);for(let[t,n]of[[e.TEXTURE_WRAP_S,e.CLAMP_TO_EDGE],[e.TEXTURE_WRAP_T,e.CLAMP_TO_EDGE],[e.TEXTURE_MIN_FILTER,e.LINEAR],[e.TEXTURE_MAG_FILTER,e.LINEAR]])e.texParameteri(e.TEXTURE_2D,t,n);return t},f=e=>{let t=/^#(..)(..)(..)/.exec(e.trim());return t?[1,2,3].map(e=>parseInt(t[e],16)/255):[.8,.83,.86]};function p(){let e=o.useRef(null),{afford:t,scheme:n}=r();return i(e,!0,60,(e,r)=>{let i=r.getContext(`2d`,{alpha:!1}),o=r.parentElement,s=()=>document.createElement(`canvas`).getContext(`2d`),p=s(),m=s(),h=Math.random()*400,g=+!!o.matches(`.k-cam, .k-sky`),_=0,v=0,y=1,b=1,x=0,S=0,C=0,w=[],T=0,E=(e,t,n)=>{w=[...w.filter(e=>T-e.at<2.6),{x:e,y:t,at:T,k:n}].slice(-4)},D=t=>{let n=o.getBoundingClientRect();E(t.clientX-n.left,t.clientY-n.top,.42),e.touch(2600)};return o.addEventListener(`pointerdown`,D),{fit(){if(_=o.clientWidth,v=o.clientHeight,!_||!v)return;y=Math.min(t.dpr,devicePixelRatio||1),r.width=Math.round(_*y),r.height=Math.round(v*y),b=_<240?Math.max(1,Math.min(4,300*t.dpr/(_*y))):1,i.fillStyle=getComputedStyle(o).getPropertyValue(`--k-pic-wall`)||`#888`,i.fillRect(0,0,r.width,r.height);let e=Math.min(1,540/_);p.canvas.width=Math.round(_*e),p.canvas.height=Math.round(v*e),m.canvas.width=Math.max(8,Math.round(_/9)),m.canvas.height=Math.max(6,Math.round(v/9))},idle:()=>w.some(e=>T-e.at<2.6)||x<.999&&x>0,draw(t,s,y){let D=function(){if(u!==void 0)return u;if(u=null,typeof document>`u`)return null;try{let e=document.createElement(`canvas`),t=e.getContext(`webgl`,{alpha:!1,antialias:!1,depth:!1,stencil:!1,preserveDrawingBuffer:!0,powerPreference:`low-power`});if(!t||t.getParameter(t.MAX_TEXTURE_IMAGE_UNITS)<8)return null;let n=t.createProgram();for(let[e,r]of[[t.VERTEX_SHADER,c],[t.FRAGMENT_SHADER,l]]){let i=t.createShader(e);if(t.shaderSource(i,r),t.compileShader(i),!t.getShaderParameter(i,t.COMPILE_STATUS))return console.error(`home-kit: metal`,t.getShaderInfoLog(i)),null;t.attachShader(n,i)}if(t.linkProgram(n),!t.getProgramParameter(n,t.LINK_STATUS))return null;t.useProgram(n),t.bindBuffer(t.ARRAY_BUFFER,t.createBuffer()),t.bufferData(t.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),t.STATIC_DRAW);let r=t.getAttribLocation(n,`p`);t.enableVertexAttribArray(r),t.vertexAttribPointer(r,2,t.FLOAT,!1,0,0);let i=new Map,a=e=>(i.has(e)||i.set(e,t.getUniformLocation(n,e)),i.get(e));t.pixelStorei(t.UNPACK_PREMULTIPLY_ALPHA_WEBGL,!1);let o=d(t);t.texImage2D(t.TEXTURE_2D,0,t.RGBA,1,1,0,t.RGBA,t.UNSIGNED_BYTE,new Uint8Array([128,128,0,0])),u={gl:t,el:e,at:a,tex:new WeakMap,blank:o,lights:d(t),glow:d(t)},[`lights`,`glow`,`s0`,`s1`,`s2`,`s3`,`s4`].forEach((e,n)=>t.uniform1i(a(e),n)),e.addEventListener(`webglcontextlost`,e=>{e.preventDefault(),u=void 0})}catch{u=null}return u}();if(!D){a();return}if(!_)return;let{gl:O,at:k}=D;if(T+=s,y&&(x=s?.02:1,S=0,s&&E(_/2,v*.45,.5)),s)for(let e=0;e<2;e++)S+=((1-x)*62-S*9.5)*(s/2),x+=s/2*S;else x=1;e.paint(p,null,p.canvas.width/_,{ky:p.canvas.height/v,erase:!0,soft:!0,words:!1}),m.clearRect(0,0,m.canvas.width,m.canvas.height),m.imageSmoothingEnabled=!0,m.drawImage(p.canvas,0,0,m.canvas.width,m.canvas.height);let A=+!!e.moving;C+=(A-C)*(s?1-Math.exp(-s*1.6):0);let j=Math.round(r.width*b),M=Math.round(r.height*b);(D.el.width!==j||D.el.height!==M)&&(D.el.width=j,D.el.height=M),O.viewport(0,0,j,M);let N=(e,t,n)=>{O.activeTexture(O.TEXTURE0+e),O.bindTexture(O.TEXTURE_2D,t),n&&O.texImage2D(O.TEXTURE_2D,0,O.RGBA,O.RGBA,O.UNSIGNED_BYTE,n)};O.pixelStorei(O.UNPACK_PREMULTIPLY_ALPHA_WEBGL,!0),N(0,D.lights,p.canvas),N(1,D.glow,m.canvas),O.pixelStorei(O.UNPACK_PREMULTIPLY_ALPHA_WEBGL,!1);let P=e.pieces.filter(e=>e.img.complete&&e.img.naturalWidth&&e.alpha>.01).slice(0,5);for(let e=0;e<5;e++){let t=P[e];if(!t){N(2+e,D.blank),O.uniform4f(k(`b${e}`),0,0,0,0);continue}let n=D.tex.get(t.img);n?N(2+e,n):(n=d(O),D.tex.set(t.img,n),N(2+e,n,t.img));let[r,i,a,o,s,c]=t.m,l=t.img.clientWidth||_,u=t.img.clientHeight||v,f=r*o-i*a||1e-6;O.uniform4f(k(`a${e}`),o/f/l,-i/f/u,-a/f/l,r/f/u),O.uniform4f(k(`b${e}`),(a*c-o*s)/f/l,(i*s-r*c)/f/u,t.alpha,0);let p=t.clip??[-1e4,-1e4,1e4,1e4];O.uniform4f(k(`c${e}`),...p)}let F=new Float32Array(16);w.forEach((e,t)=>F.set([e.x,e.y,T-e.at,T-e.at<2.6?e.k:0],t*4)),O.uniform4fv(k(`rings`),F);let I=getComputedStyle(o),L=n===`dark`,R=f(I.getPropertyValue(`--k-pic-wall`));O.uniform2f(k(`size`),_,v),O.uniform1f(k(`unit`),_/360),O.uniform1f(k(`seed`),h),O.uniform1f(k(`t`),T),O.uniform1f(k(`rise`),x),O.uniform1f(k(`framed`),g),O.uniform1f(k(`dark`),+!!L),O.uniform1f(k(`stir`),C),O.uniform3f(k(`flat_`),R[0],R[1],R[2]),O.uniform3f(k(`up_`),...L?[.235,.275,.314]:[.56,.6,.65]),O.uniform3f(k(`low_`),...L?[.008,.012,.016]:[.05,.067,.086]),O.drawArrays(O.TRIANGLES,0,3),i.imageSmoothingQuality=`high`,i.drawImage(D.el,0,0,r.width,r.height),x<.995&&e.touch(200)},stop(){o.removeEventListener(`pointerdown`,D)}}}),s.jsx(`canvas`,{ref:e,className:`k-paint`,"aria-hidden":!0})}export{p as Metal};