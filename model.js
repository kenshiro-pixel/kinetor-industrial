/* Kinetor — an original visual study of a flexible shaft coupling.
 * The model is illustrative, not dimensioned engineering or selectable hardware.
 * All meshes, machining marks, studio reflections and motion are generated here.
 */
const stage = document.querySelector('[data-drive-model]');
if (stage) {
  stage.dataset.render = 'poster';
  if ('IntersectionObserver' in window) {
    const near = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) { near.disconnect(); mount(stage); }
    }, { rootMargin: '320px' });
    near.observe(stage);
  } else mount(stage);
}

const tau = 2 * Math.PI;
const saturate = n => Math.max(0, Math.min(1, n));

async function mount(stage) {
  const panel = stage.closest('[data-drive-lab]') || stage.parentElement;
  const still = stage.querySelector('[data-drive-fallback]');
  const choices = [...panel.querySelectorAll('[data-drive-mode]')];
  const pause = panel.querySelector('[data-drive-pause]');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const ctl = new AbortController(), { signal } = ctl;
  const canvas = document.createElement('canvas');
  canvas.dataset.driveCanvas = '';
  canvas.setAttribute('aria-hidden', 'true');
  Object.assign(canvas.style, {
    display:'block', position:'absolute', inset:'0', width:'100%', height:'100%', pointerEvents:'none'
  });
  const retained = new Set();
  const hold = resource => (retained.add(resource), resource);
  const oldVisibility = still?.style.visibility || '';
  const oldAttrs = ['tabindex','aria-label','role'].map(k => [k,stage.getAttribute(k)]);
  const fixedParam = new URLSearchParams(location.search).get('drive-time');
  const fixed = fixedParam !== null && Number.isFinite(Number(fixedParam)) ?
    Math.min(10000, Math.max(0, Number(fixedParam))) : null;
  let T, gl, renderer, scene, camera, parts, resize, track;
  let ready = false, disposed = false, looping = false, visible = true, paused = false;
  let mode = 'assembled', separation = 0, elapsed = fixed || 0, last = null, lastPaint = -Infinity;
  let aspect = 1.55, pan = 0, shownPan = 0, lever = null, baseDistance = 1;
  let originalCursor = stage.style.cursor, originalTouch = stage.style.touchAction;
  const removePos = getComputedStyle(stage).position === 'static';
  function controls() {
    for (const b of choices) {
      b.disabled = !ready;
      b.setAttribute('aria-pressed', String(mode === b.dataset.driveMode));
    }
    if (pause) {
      pause.disabled = !ready || reduce.matches || fixed !== null;
      pause.setAttribute('aria-pressed', String(paused || reduce.matches));
      const label = reduce.matches ? 'Движение отключено в настройках устройства' :
        (paused ? 'Возобновить движение модели' : 'Приостановить движение модели');
      pause.setAttribute('aria-label', label); pause.title = label;
      const text = pause.querySelector('[data-drive-pause-label]');
      if (text) text.textContent = paused ? 'Продолжить' : 'Пауза';
      else if (!pause.firstElementChild) pause.textContent = paused ? 'Продолжить' : 'Пауза';
    }
    stage.dataset.mode = mode;
  }
  function stop() {
    if (looping) renderer.setAnimationLoop(null);
    looping = false; last = null; lastPaint = -Infinity;
  }
  function dispose() {
    if (disposed) return;
    disposed = true; ready = false; stop();
    ctl.abort(); resize?.disconnect(); track?.disconnect();
    for (const resource of retained) resource.dispose();
    if (renderer) {
      renderer.dispose();
      if (!renderer.getContext().isContextLost()) renderer.forceContextLoss();
    } else gl?.getExtension('WEBGL_lose_context')?.loseContext();
    canvas.remove();
  }
  function poster() {
    dispose();
    if (still) still.style.visibility = oldVisibility;
    if (removePos) stage.style.position = '';
    stage.style.cursor = originalCursor; stage.style.touchAction = originalTouch;
    for (const [k,v] of oldAttrs) {
      if (v === null) stage.removeAttribute(k); else stage.setAttribute(k,v);
    }
    stage.removeAttribute('data-separation');
    controls(); stage.dataset.render = 'fallback'; stage.dataset.motion = 'static';
  }
  function size() {
    const w = Math.max(1, stage.clientWidth), h = Math.max(1, stage.clientHeight);
    aspect = w/h;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, w < 500 ? 1.5 : 1.65));
    renderer.setSize(w,h,false);
    baseDistance = 1;
  }
  function frame(dt, instant=false) {
    const target = mode === 'exploded' ? 1 : 0;
    const blend = instant ? 1 : 1 - Math.exp(-7*dt);
    separation += (target-separation)*blend;
    if (Math.abs(separation-target)<.0008) separation = target;
    shownPan += (pan-shownPan)*(instant ? 1 : 1-Math.exp(-11*dt));
    const s = separation, t = elapsed;
    // The part axis approaches the viewer at left. The light sweep is deliberately small.
    parts.root.rotation.set(.22 + Math.sin(t*.30)*.022, -.94 + shownPan + Math.sin(t*.24)*.065, -.10, 'ZXY');
    parts.root.position.y = .015 + Math.sin(t*.47)*.023;
    parts.front.position.z = .99*s;
    parts.rear.position.z = -.99*s;
    parts.spider.rotation.z = .075*s;
    parts.guide.position.z = 0;
    parts.guideM.opacity = .47*s;
    parts.guide.visible = s>.015;
    parts.shadow.material.opacity = .28 - .07*s;
    parts.shadow.scale.x = 1 + .21*s;
    // Expand the camera only as far as the viewport needs. Portrait remains uncropped.
    const half = Math.max(1.50 + .16*s, (1.92 + .87*s)/aspect);
    if (Math.abs(half-baseDistance)>.0001) {
      camera.left = -half*aspect; camera.right = half*aspect;
      camera.top = half; camera.bottom = -half;
      camera.updateProjectionMatrix(); baseDistance = half;
    }
    stage.dataset.separation = s.toFixed(2);
  }
  function paint() { renderer.render(scene,camera); }
  function tick(now) {
    if (last !== null && now-lastPaint < 1000/30-1.6) return;
    const dt = last === null ? 0 : Math.min(.09,(now-last)/1000);
    last = now; lastPaint = now;
    if (!paused && !reduce.matches && fixed === null) elapsed += dt;
    frame(dt); paint();
    if ((paused || reduce.matches || fixed !== null) && Math.abs((mode==='exploded'?1:0)-separation)<.001 &&
      Math.abs(pan-shownPan)<.001) stop();
  }
  function refresh() {
    if (!ready) return;
    if (!visible || document.hidden) { stop(); stage.dataset.motion = 'offscreen'; return; }
    if (paused || reduce.matches || fixed !== null) {
      stop(); frame(0,true); paint(); stage.dataset.motion = paused ? 'paused' : 'static'; return;
    }
    stage.dataset.motion = 'running';
    if (!looping) { looping = true; renderer.setAnimationLoop(tick); }
  }

  controls();
  try {
    if (navigator.connection?.saveData) { poster(); return; }
    const attrs = { alpha:true, antialias:true, stencil:false, powerPreference:'low-power' };
    gl = canvas.getContext('webgl2', attrs);
    if (!gl) { poster(); return; }
    T = await import('./vendor/three-0.187.0.min.js');
    renderer = new T.WebGLRenderer({ canvas, context:gl, ...attrs });
    renderer.setClearColor(0,0);
    renderer.outputColorSpace = T.SRGBColorSpace;
    renderer.toneMapping = T.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.02;
    scene = new T.Scene();
    const env = hold(studio(T,renderer));
    scene.environment = env.texture; scene.environmentIntensity = 1.03;
    scene.add(new T.AmbientLight(0xb9cbe0,.33));
    for (const [col,p,x,y,z] of [[0xffefe0,2.1,-3,4,5],[0xd8edff,1.43,4,3,-2],[0xc5ddfa,.48,2,-1,4]]) {
      const light = new T.DirectionalLight(col,p);
      light.position.set(x,y,z); scene.add(light);
    }
    camera = new T.OrthographicCamera(-3,3,2,-2,.1,30);
    camera.position.set(0,.15,9); camera.lookAt(0,0,0);
    parts = coupling(T,scene,hold);
    if (removePos) stage.style.position = 'relative';
    stage.append(canvas); size(); frame(0,true); paint();
    if (gl.isContextLost() || renderer.info.render.triangles < 1000) throw Error('No visible geometry');
    ready = true; stage.dataset.render = 'webgl';
    if (still) still.style.visibility = 'hidden';
    controls();
    stage.setAttribute('role','group'); stage.setAttribute('tabindex','0');
    stage.setAttribute('aria-label','Интерактивная модель кулачковой муфты. Поверните перетаскиванием или стрелками влево и вправо.');
    stage.style.touchAction = 'pan-y'; stage.style.cursor = 'grab';
    const bounds = stage.getBoundingClientRect();
    visible = bounds.top < window.innerHeight && bounds.bottom > 0;
    canvas.addEventListener('webglcontextlost', e=>{ e.preventDefault(); poster(); },{once:true,signal});
    for (const b of choices) b.addEventListener('click',()=>{
      if (!['assembled','exploded'].includes(b.dataset.driveMode)) return;
      mode = b.dataset.driveMode; controls(); refresh();
    },{signal});
    pause?.addEventListener('click',()=>{paused=!paused; controls(); refresh();},{signal});
    stage.addEventListener('keydown',e=>{
      if (!['Home','ArrowLeft','ArrowRight'].includes(e.key)) return;
      e.preventDefault();
      pan = e.key==='Home' ? 0 : Math.max(-1.25,Math.min(1.25,pan+(e.key==='ArrowRight'?.2:-.2)));
      refresh();
    },{signal});
    stage.addEventListener('pointerdown', e=>{
      if (e.isPrimary && e.button===0) lever = { id:e.pointerId,x:e.clientX,y:e.clientY,a:pan,dragging:false };
    },{signal});
    stage.addEventListener('pointermove', e=>{
      if (!lever || e.pointerId!==lever.id) return;
      const dx=e.clientX-lever.x, dy=e.clientY-lever.y;
      if (!lever.dragging) {
        if (Math.abs(dy)>Math.abs(dx) && Math.abs(dy)>8) { lever=null; return; }
        if (Math.abs(dx)<5) return;
        lever.dragging=true; stage.style.cursor='grabbing'; stage.setPointerCapture(e.pointerId);
      }
      pan=Math.max(-1.25,Math.min(1.25,lever.a+dx*.008)); refresh();
    },{signal});
    const finish = ()=>{lever=null; stage.style.cursor='grab';};
    for (const evt of ['pointerup','pointercancel','lostpointercapture']) stage.addEventListener(evt,finish,{signal});
    stage.addEventListener('pointerleave',()=>{if (lever && !lever.dragging) finish();},{signal});
    if ('ResizeObserver' in window) {
      resize = new ResizeObserver(()=>{if (ready) {size(); frame(0); if (visible && !document.hidden) paint();}});
      resize.observe(stage);
    } else window.addEventListener('resize',()=>{size(); refresh();},{signal});
    if ('IntersectionObserver' in window) {
      track = new IntersectionObserver(([entry])=>{visible=entry.isIntersecting; refresh();});
      track.observe(stage);
    }
    document.addEventListener('visibilitychange',refresh,{signal});
    reduce.addEventListener('change',()=>{controls(); refresh();},{signal});
    window.addEventListener('pagehide',e=>{if(e.persisted) stop(); else dispose();},{signal});
    window.addEventListener('pageshow',refresh,{signal});
    refresh();
  } catch { poster(); }
}

function studio(T,renderer) {
  const c=document.createElement('canvas'); c.width=512; c.height=256;
  const g=c.getContext('2d'), grad=g.createLinearGradient(0,0,0,256);
  for(const [k,v] of [[0,'#bccbdb'],[.23,'#a6b0bd'],[.44,'#4e5867'],[.52,'#172235'],[.66,'#526176'],[1,'#909599']]) grad.addColorStop(k,v);
  g.fillStyle=grad; g.fillRect(0,0,512,256);
  function strip(x,y,w,h,blur,color) {
    g.save(); g.filter='blur('+blur+'px)'; g.fillStyle=color; g.fillRect(x,y,w,h); g.restore();
  }
  strip(12,37,106,38,5,'#fffaef'); strip(120,51,11,101,2,'#eff8ff');
  strip(182,29,79,67,6,'#ffffff'); strip(205,109,66,33,3,'#151921');
  strip(282,48,13,139,3,'#dae9fa'); strip(314,59,80,40,4,'#e1edff');
  strip(378,94,77,32,3,'#1d2739'); strip(439,24,52,47,5,'#fff2df');
  const texture=new T.CanvasTexture(c); texture.mapping=T.EquirectangularReflectionMapping;
  texture.colorSpace=T.SRGBColorSpace;
  const baker=new T.PMREMGenerator(renderer);
  try {return baker.fromEquirectangular(texture);}
  finally {texture.dispose();baker.dispose();}
}

// Revolve a closed sectional silhouette around Z. Independent bevel normals and one material
// batch per finish preserve the clear turned highlights without one draw call per tool mark.
function shell(T,profile,mats,hold,N=112) {
  const pos=[],norm=[],uv=[],bins=mats.map(()=>[]);
  let total=0; const walk=[0];
  for(let k=1;k<profile.length;k++) {
    total+=Math.hypot(profile[k][0]-profile[k-1][0],profile[k][1]-profile[k-1][1]); walk.push(total);
  }
  for(let k=0;k<profile.length-1;k++) {
    const [r0,z0,mi=0]=profile[k],[r1,z1]=profile[k+1],dr=r1-r0,dz=z1-z0,d=Math.hypot(dr,dz);
    const start=pos.length/3, bin=bins[mi];
    for(let i=0;i<=N;i++) {
      const a=i/N*tau,c=Math.cos(a),s=Math.sin(a);
      for(const [r,z,v] of [[r0,z0,walk[k]],[r1,z1,walk[k+1]]]) {
        pos.push(c*r,s*r,z); norm.push(c*dz/d,s*dz/d,-dr/d); uv.push(i/N,v/total);
      }
      if(i<N) {const j=start+i*2;bin.push(j,j+2,j+1,j+2,j+3,j+1);}
    }
  }
  const geo=hold(new T.BufferGeometry()), inds=[];
  bins.forEach((v,i)=>{if(v.length){geo.addGroup(inds.length,v.length,i); inds.push(...v);}});
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  geo.setAttribute('normal',new T.Float32BufferAttribute(norm,3));
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2)); geo.setIndex(inds);
  return new T.Mesh(geo,mats);
}

function grain(T,hold) {
  const c=document.createElement('canvas'); c.width=192; c.height=384;
  const g=c.getContext('2d');
  let seed=8735;
  for(let y=0;y<c.height;y++) {
    seed=(1664525*seed+1013904223)>>>0;
    const l=183+Math.round((seed/4294967296)*51);
    g.fillStyle='rgb('+l+','+l+','+l+')'; g.fillRect(0,y,c.width,1);
  }
  return hold(new T.CanvasTexture(c));
}

function coupling(T,scene,hold) {
  const grainMap=grain(T,hold);
  const mat=(color,metalness,roughness,brushed=false)=>hold(new T.MeshStandardMaterial({
    color,metalness,roughness,...(brushed?{roughnessMap:grainMap}:{})
  }));
  const bright=mat(0xb8c3d0,.91,.29,true), steel=mat(0x8996a3,.9,.35,true);
  const bevel=mat(0xe4e9ec,.95,.20,true), cast=mat(0x687686,.88,.40,true);
  const bore=mat(0x25313c,.84,.39), black=mat(0x27323a,.74,.34);
  const orange=mat(0xff6a0a,.06,.36), clearOrange=mat(0xf75b03,.12,.43);
  const darkHex=mat(0x101923,.3,.52);
  const root=new T.Group(); scene.add(root);
  const front=new T.Group(),rear=new T.Group(),spider=new T.Group();
  root.add(front,rear,spider); rear.rotation.y=Math.PI;
  const mesh=(g,m)=>new T.Mesh(g,m);
  const positiveBody=shell(T,[
    [.411,.265,3],[1.055,.265,2],[1.106,.302,0],[1.126,.326,1],
    [1.126,.678,0],[1.12,.700,2],[1.082,.742,0],[.802,.742,2],
    [.759,.774,3],[.727,.817,1],[.696,.885,1],[.696,1.246,3],
    [.689,1.274,2],[.655,1.302,0],[.425,1.302,2],
    [.388,1.267,4],[.388,.307,4],[.411,.265]
  ],[bright,steel,bevel,cast,bore],hold);
  front.add(positiveBody);rear.add(positiveBody.clone());
  // Concentric turning marks at the hub shoulder and a small barrel relief.
  for(const [r,start,end] of [[1.124,.368,.380],[1.124,.616,.627],[.696,.944,.958],[.696,1.21,1.221]]) {
    const mark=shell(T,[[r-.005,start],[r+.002,start+.003],[r+.002,end-.003],[r-.005,end]], [cast],hold);
    front.add(mark);rear.add(mark.clone());
  }
  for(const [r,z] of [[.504,1.3025],[.621,1.3025],[.833,.7425],[1.048,.7425]]) {
    const mark=shell(T,[[r+.003,z],[r-.003,z]],[cast],hold);
    front.add(mark); rear.add(mark.clone());
  }
  const sector=(r0,r1,half,depth,bevelSize)=>{
    const sh=new T.Shape();
    sh.moveTo(r0*Math.cos(-half),r0*Math.sin(-half));
    sh.lineTo(r1*Math.cos(-half),r1*Math.sin(-half));
    sh.absarc(0,0,r1,-half,half,false);
    sh.lineTo(r0*Math.cos(half),r0*Math.sin(half));
    sh.absarc(0,0,r0,half,-half,true); sh.closePath();
    return hold(new T.ExtrudeGeometry(sh,{depth,bevelEnabled:true,bevelSize,bevelThickness:bevelSize,
      bevelSegments:3,steps:1,curveSegments:26}));
  };
  const tooth=sector(.67,1.101,.175,.44,.026);
  for (const [i,half] of [front,rear].entries()) {
    for (let j=0;j<3;j++) {
      const jaw=mesh(tooth,[steel,cast]); jaw.rotation.z=(j*120+30+i*60)*Math.PI/180;
      jaw.position.z=-.178; half.add(jaw);
    }
  }
  // The molded insert has continuous rounded fillets instead of faceted extrusion walls.
  const star=mesh(moldedStar(T,hold),[orange,clearOrange]);spider.add(star);
  // Shallow recessed fasteners are part of the outer shoulder, not floating dots.
  const socket=shell(T,[[.089,-.002,0],[.085,.009,1],[.072,.013,0],
    [.060,.009,0],[.049,.005,2],[.001,.005,2]], [black,bevel,bore],hold,42);
  const hex=hold(new T.CylinderGeometry(.040,.040,.006,6));
  for (const [i,half] of [front,rear].entries()) {
    for(let j=0;j<6;j++) {
      const a=(j*60+17+i*7)*Math.PI/180,x=.943*Math.cos(a),y=.943*Math.sin(a);
      const seat=socket.clone();seat.position.set(x,y,.743);half.add(seat);
      const bit=mesh(hex,darkHex);bit.rotation.x=Math.PI/2;bit.rotateY(.22);bit.position.set(x,y,.751);half.add(bit);
    }
  }
  for (const [i,half] of [front,rear].entries()) {
    const plug=new T.Group(),a=.56+i*.30;
    plug.position.set(.695*Math.cos(a),.695*Math.sin(a),1.08);
    plug.rotation.z=a;plug.rotateY(Math.PI/2);plug.scale.setScalar(.85);
    plug.add(socket.clone());
    const bit=mesh(hex,darkHex);bit.rotation.x=Math.PI/2;bit.position.z=.008;
    plug.add(bit);half.add(plug);
  }
  // Local engraving, applied as an alpha-only face decal so it never closes the bore.
  const engraving=engrave(T,hold);
  const stamp=mesh(hold(new T.PlaneGeometry(1.31,1.31)),hold(new T.MeshBasicMaterial({
    map:engraving,transparent:true,opacity:.84,depthWrite:false,toneMapped:false,
    polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1
  })));
  stamp.position.z=1.304; front.add(stamp); rear.add(stamp.clone());
  const guide=new T.Group(),guideM=hold(new T.MeshBasicMaterial({
    color:0xb6d5e5,transparent:true,opacity:0,depthWrite:false,toneMapped:false
  }));
  root.add(guide);
  const dash=hold(new T.CylinderGeometry(.007,.007,.091,6));
  for(let i=-16;i<=16;i++) {
    const d=mesh(dash,guideM);d.rotation.x=Math.PI/2;d.position.z=i*.145;guide.add(d);
  }
  const shTex=shadowMap(T,hold), sm=hold(new T.MeshBasicMaterial({
    map:shTex,transparent:true,opacity:.26,depthWrite:false,toneMapped:false,color:0x10161c
  }));
  const shadow=mesh(hold(new T.PlaneGeometry(4.5,.57)),sm);
  shadow.position.set(0,-1.27,-1.3); shadow.renderOrder=-2;scene.add(shadow);
  return {root,front,rear,spider,guide,guideM,shadow};
}

function moldedStar(T,hold) {
  const pos=[],norm=[],uv=[],bins=[[],[]],N=216;
  const radius=t=>{
    const v=saturate(((Math.cos(6*t)+1)*.5-.22)/.62);
    return .657+.434*v*v*v*(10+v*(-15+v*6));
  };
  const emit=(p,n)=>{pos.push(...p);norm.push(...n);uv.push((p[0]+1.2)/2.4,(p[1]+1.2)/2.4);};
  const vertex=(t,ring)=>{
    const c=Math.cos(t),s=Math.sin(t),r=radius(t),v=(radius(t+.001)-radius(t-.001))/.002;
    const div=Math.hypot(r,v),nx=(r*c+v*s)/div,ny=(r*s-v*c)/div;
    const [rim,z,rad,out,up]=ring;
    if(rim==='outer')emit([r*c+rad*nx,r*s+rad*ny,z],[nx*out,ny*out,up]);
    else emit([rad*c,rad*s,z],[c*out,s*out,up]);
  };
  const wall=(low,high,material)=>{
    const start=pos.length/3,bin=bins[material];
    for(let i=0;i<=N;i++) {
      vertex(tau*i/N,low);vertex(tau*i/N,high);
      if(i<N){const j=start+i*2;bin.push(j,j+2,j+1,j+2,j+3,j+1);}
    }
  };
  const size=.04,half=.239,inner=.381;
  wall(['inner',-half,inner+size,0,-1],['outer',-half,-size,0,-1],0);
  let edge=['outer',-half,-size,0,-1];
  for(let i=1;i<=5;i++){
    const a=-Math.PI*.5 + Math.PI*.5*i/5;
    const next=['outer',-half+size+size*Math.sin(a),-size+size*Math.cos(a),Math.cos(a),Math.sin(a)];
    wall(edge,next,1);edge=next;
  }
  let next=['outer',half-size,0,1,0];wall(edge,next,1);edge=next;
  for(let i=1;i<=5;i++){
    const a=Math.PI*.5*i/5;
    next=['outer',half-size+size*Math.sin(a),-size+size*Math.cos(a),Math.cos(a),Math.sin(a)];
    wall(edge,next,1);edge=next;
  }
  wall(['outer',half,-size,0,1],['inner',half,inner+size,0,1],0);
  const k=.7071068;
  wall(['inner',half,inner+size,-k,k],['inner',half-size,inner,-k,k],1);
  wall(['inner',half-size,inner,-1,0],['inner',-half+size,inner,-1,0],1);
  wall(['inner',-half+size,inner,-k,-k],['inner',-half,inner+size,-k,-k],1);
  const geo=hold(new T.BufferGeometry()),ix=[];
  bins.forEach((v,i)=>{geo.addGroup(ix.length,v.length,i);ix.push(...v);});
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  geo.setAttribute('normal',new T.Float32BufferAttribute(norm,3));
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));geo.setIndex(ix);
  return geo;
}

function engrave(T,hold) {
  const c=document.createElement('canvas'); c.width=c.height=384;
  const g=c.getContext('2d'); g.translate(192,192);
  const letters=(text,y,rad,step)=>{
    g.font='600 13px ui-monospace, Menlo, monospace';g.fillStyle='rgba(29,43,54,.9)';
    g.textAlign='center';g.textBaseline='middle';
    [...text].forEach((ch,j)=>{
      const a=(j-(text.length-1)*.5)*step;
      g.save();g.rotate(y<0?a:-a);g.translate(0,y*rad);g.fillText(ch,0,0);g.restore();
    });
  };
  letters('K I N E T O R',-1,167,.063);letters('D R I V E',1,166,.063);
  const t=hold(new T.CanvasTexture(c));t.colorSpace=T.SRGBColorSpace;return t;
}
function shadowMap(T,hold) {
  const c=document.createElement('canvas');c.width=c.height=96;
  const g=c.getContext('2d'),f=g.createRadialGradient(48,48,2,48,48,47);
  f.addColorStop(0,'rgba(255,255,255,.82)');f.addColorStop(.54,'rgba(255,255,255,.34)');f.addColorStop(1,'rgba(255,255,255,0)');
  g.fillStyle=f;g.fillRect(0,0,96,96);return hold(new T.CanvasTexture(c));
}
