/**
 * Window light falling across the desk.
 *
 * One quad, multiplied over the whole page, so sun and shade cross the type and
 * the paper alike. The sun follows the hour, and the tree outside follows the
 * season: bare in January, full by June. Without WebGL the page is simply lit.
 */
const VERT = 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}';
const FRAG = `precision highp float;
uniform vec2 res;uniform float t,hour,leaf,autumn;
float h1(vec2 p){p=fract(p*vec2(127.31,311.7));p+=dot(p,p+34.23);return fract(p.x*p.y);}
vec2 h2(vec2 p){return vec2(h1(p),h1(p+19.19));}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*noise(p);p=p*2.03+7.1;a*=.5;}return s;}
// How far p is from a tapering limb running from a to b, bent by noise.
float limb(vec2 p,vec2 a,vec2 b,float w,float soft){p+=(vec2(fbm(p*2.3),fbm(p*2.3+9.))-.5)*.13;
  vec2 d=b-a;float k=clamp(dot(p-a,d)/dot(d,d),0.,1.);float r=length(p-a-d*k);return 1.-smoothstep(w*(1.-.75*k),w*(1.-.75*k)+soft,r);}
// One layer of leaves: an ellipse in most cells, each turning a little in the wind.
float leaves(vec2 p,float size,float amount,float soft){p/=size;vec2 c=floor(p);float s=0.;
  for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec2 g=c+vec2(x,y);vec2 r=h2(g);
    if(h1(g+3.3)>amount)continue;
    vec2 o=g+.2+.6*r-p;float a=r.x*6.28+.35*sin(t*(.6+r.y)+r.x*9.);o=mat2(cos(a),-sin(a),sin(a),cos(a))*o;
    s=max(s,1.-smoothstep(.34-soft,.34+soft,length(o*vec2(1.,2.1))));}
  return s;}
void main(){
  vec2 uv=gl_FragCoord.xy/res;float asp=res.x/res.y;vec2 p=vec2(uv.x*asp,uv.y);
  float day=smoothstep(5.6,7.6,hour)*(1.-smoothstep(17.2,19.4,hour));
  float k=clamp((hour-6.)/12.,0.,1.);                 // 0 at sunrise, 1 at sunset
  float low=abs(k-.5)*2.;                             // long, warm light at both ends of the day
  // Carry the page point back through the slanted beam to the window it came from.
  float lean=mix(.75,-.75,k);
  vec2 q=p-vec2(mix(asp*.98,asp*.02,k),.5);
  q.x-=q.y*lean;q=q/vec2(mix(.92,1.25,low)*max(asp,1.)*.62,1.12)+.5;
  float soft=.018+.03*low;
  vec2 e=smoothstep(vec2(0.),vec2(soft*2.2),q)*smoothstep(vec2(0.),vec2(soft*2.2),1.-q);
  vec2 g=abs(fract(q*vec2(3.,2.))-.5);                // three panes by two
  vec2 bar=1.-smoothstep(.5-.028-soft*2.,.5-.022,g);
  float pane=e.x*e.y*bar.x*bar.y;
  // The tree, in the window's own space so it moves with the beam.
  vec2 w=p*1.05;w.x-=w.y*lean*.55;w.x+=mix(-.5,.5,k);w+=vec2(sin(t*.45+w.y*2.),cos(t*.37+w.x*2.))*.006;
  float tree=0.;
  tree=max(tree,limb(w,vec2(1.9,-.1),vec2(.35,.95),.030,.03));
  tree=max(tree,limb(w,vec2(1.25,.36),vec2(1.5,1.15),.017,.03));
  tree=max(tree,limb(w,vec2(.95,.55),vec2(.1,.45),.013,.03));
  tree=max(tree,limb(w,vec2(1.55,.1),vec2(2.4,.75),.018,.035));
  tree=max(tree,limb(w,vec2(.62,.77),vec2(.75,1.3),.010,.028));
  float crown=smoothstep(.30,.62,fbm(w*1.55+2.));    // leaves gather in clumps
  float am=leaf*crown;
  tree=max(tree,.92*leaves(w,.085,am,.10));tree=max(tree,.80*leaves(w+3.7,.115,am*.8,.16));tree=max(tree,.55*leaves(w+8.1,.17,am*.6,.26));
  float sun=pane*(1.-.86*tree)*day;
  vec3 warm=mix(vec3(1.,.985,.94),vec3(1.,.86,.66),smoothstep(.35,1.,low));
  warm=mix(warm,warm*vec3(1.,.96,.88),autumn);
  vec3 shade=mix(vec3(.68,.74,.82),vec3(.70,.69,.78),smoothstep(.5,1.,low));
  // After dark, a lamp just off the page.
  float lamp=exp(-pow(length((p-vec2(asp*.70,.74))*vec2(.85,1.1)),2.)*1.25);
  vec3 night=mix(vec3(.66,.71,.86),vec3(1.,.93,.80),clamp(lamp*1.08,0.,1.));
  vec3 c=mix(night,mix(shade,warm,sun),day);
  gl_FragColor=vec4(c+(h1(gl_FragCoord.xy)-.5)*.012,1.);
}`;

/** Leaves on the tree, 0 to 1, for a northern garden. Buds in late March, bare by December. */
export function season(time) {
  const d = new Date(time), day = (Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - Date.UTC(d.getUTCFullYear(), 0, 1)) / 864e5;
  const ramp = (a, b) => { const k = Math.min(1, Math.max(0, (day - a) / (b - a))); return k * k * (3 - 2 * k); };
  return { leaf: ramp(78, 135) * (1 - ramp(275, 330)), autumn: ramp(260, 290) * (1 - ramp(325, 345)) };
}

export function light(canvas) {
  const gl = canvas.getContext('webgl', { alpha: false, antialias: false, powerPreference: 'low-power' });
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const at = new Date(), now = { hour: at.getHours() + at.getMinutes() / 60, ...season(+at) }, want = { ...now };
  if (!gl) { canvas.remove(); return { set() {} }; }
  const shader = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
  const prog = gl.createProgram(); gl.attachShader(prog, shader(gl.VERTEX_SHADER, VERT)); gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, FRAG)); gl.linkProgram(prog); gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const u = Object.fromEntries(['res', 't', 'hour', 'leaf', 'autumn'].map((n) => [n, gl.getUniformLocation(prog, n)]));

  const size = () => { canvas.width = Math.ceil(innerWidth / 2); canvas.height = Math.ceil(innerHeight / 2); gl.viewport(0, 0, canvas.width, canvas.height); draw(performance.now()); };
  let last = 0, spare = 0;
  function draw(ms) {
    const dt = Math.min(.1, (ms - last) / 1000); last = ms;
    // However far the date jumps, the sun crosses the desk at a pace that is easy on the eyes.
    if (spare > 0) { const step = Math.min(spare, dt * 13); spare -= step; now.hour = (now.hour + step) % 24; } else now.hour = want.hour;
    for (const k of ['leaf', 'autumn']) now[k] += (want[k] - now[k]) * Math.min(1, dt * 2.6);
    gl.uniform2f(u.res, canvas.width, canvas.height); gl.uniform1f(u.t, still.matches ? 0 : ms / 1000);
    gl.uniform1f(u.hour, now.hour); gl.uniform1f(u.leaf, now.leaf); gl.uniform1f(u.autumn, now.autumn);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  let frame = 0;
  const loop = (ms) => { if (!document.hidden && (spare > 0 || ms - frame > 40)) { frame = ms; draw(ms); } requestAnimationFrame(loop); };
  addEventListener('resize', size); size(); if (!still.matches) requestAnimationFrame(loop);
  return {
    /** Moves the light to a time. `days` of travel show as that many sweeps, up to three. */
    set(time, days = 0) {
      const d = new Date(time); want.hour = d.getHours() + d.getMinutes() / 60; Object.assign(want, season(time));
      if (still.matches) { Object.assign(now, want); draw(0); return; }
      spare = Math.min(3, Math.floor(days)) * 24 + ((want.hour - now.hour + 24) % 24);
    },
  };
}
