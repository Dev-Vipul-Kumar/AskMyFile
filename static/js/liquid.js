// Liquid surfaces. DOM motion and optics share one demand-driven frame clock.
(() => {
  'use strict';
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const opaque = matchMedia('(prefers-reduced-transparency: reduce), (prefers-contrast: more)');
  const canvas = document.getElementById('lenses');
  let image = document.getElementById('tide');
  const panels = '.glass-card,.card,.stat-card,.admin-section,.admin-plan,.share-item,.modal-box,.toast';
  const fields = '.form-input,.admin-search input,.otp-box';
  const buttons = 'button,.btn,.filter-pill,.navbar a,.sidebar-link,.drop-zone,[role="button"]';
  const badges = '.secure-pill,.quota-chip,.neon-badge,.neon-badge-violet,.auth-symbol,.file-pill,.otp-reveal';
  const interactive = [buttons,fields,panels,badges].join(',');
  const lenses = [
    '.navbar,.btn,.navbar-toggle,.channel-pill,.filter-pill,.drop-zone',
    panels, fields, badges
  ].join(',');

  let draw = null;
  let frame = 0;
  let trackUntil = 0;
  let pointerX = -1000, pointerY = -1000;
  let wave = null;
  const springs = new Map();
  let hover = null, held = null, keyboard = null;

  function schedule() {
    if (!frame && !document.hidden) frame = requestAnimationFrame(tick);
  }

  function tick(now) {
    frame = 0;
    for (const [node, state] of springs) advance(node, state, now);
    if (wave && now - wave.start > 650) wave = null;
    if (incoming) updateFade(now);
    if (draw && !opaque.matches) {
      draw(now);
      if (wave || now < trackUntil) schedule();
    }
  }

  // Exact underdamped oscillator step. Retargeting keeps current velocity,
  // even on an interrupted tap or a long frame on a low-power device.
  function step(s, goal, dt, decay, frequency) {
    const delta = s.x - goal;
    const k = Math.exp(-decay * dt);
    const c = Math.cos(frequency * dt);
    const t = Math.sin(frequency * dt) / frequency;
    const b = s.v + decay * delta;
    s.x = goal + k * (delta*c + b*t);
    s.v = k * (s.v*c - (decay*b + frequency*frequency*delta)*t);
    if (Math.abs(s.x-goal) < .002 && Math.abs(s.v) < .05) {
      s.x = goal;
      s.v = 0;
      return false;
    }
    return true;
  }

  function wake(node) {
    if (!springs.has(node)) {
      const panel = node.matches(panels + ',.drop-zone,.otp-reveal');
      const field = node.matches(fields) && !node.matches('.otp-box');
      // Large surfaces carry more weight. Keep text fields steady for typing.
      const weight = field ? .16 : panel ? .38 : 1;
      const rect = node.getBoundingClientRect();
      springs.set(node, {
        lift: {x:0,v:0}, press: {x:0,v:0}, weight,
        widthFactor: Math.min(weight, 8/Math.max(1, rect.width*.05)),
        heightFactor: Math.min(weight, 12/Math.max(1, rect.height*.16)),
        time: performance.now()
      });
    }
    // An idle spring can go seconds between events. Don't integrate that
    // time against a target that was only just requested.
    const state = springs.get(node);
    state.time = performance.now();
    schedule();
    return state;
  }

  function reset(node) {
    node.style.removeProperty('scale');
    node.style.removeProperty('translate');
    springs.delete(node);
  }

  function advance(node, state, now) {
    if (!node.isConnected || reduced.matches) return reset(node);
    const dt = Math.max(0, (now - state.time)/1000);
    state.time = Math.max(now, state.time);
    const down = held === node || keyboard === node;
    const up = hover === node && !down;
    const moving = step(state.lift, up ? 1 : 0, dt, 10, 20);
    const flexing = step(state.press, down ? 1 : 0, dt, down ? 19 : 8.8, down ? 32 : 24);
    if (moving || flexing) schedule();
    else if (!down && !up) return reset(node);
    const lift = state.lift.x;
    const squash = Math.min(1.38, Math.max(-.78,state.press.x));
    const sx = 1 + (.036*lift + .047*squash)*state.widthFactor;
    const sy = 1 + (.06*lift - .155*squash)*state.heightFactor;
    // Bias compression toward the press point to keep the hit under the
    // fingertip, including near the upper or lower edge of a small control.
    const dy = (state.anchor || 0)*.155*squash*state.heightFactor - state.weight*lift;
    if (sx !== state.sx || sy !== state.sy) {
      node.style.scale = sx + ' ' + sy;
      node.style.translate = '0 ' + dy + 'px';
      state.sx = sx;
      state.sy = sy;
    }
  }

  function target(event) {
    const node = event.target.closest?.(interactive);
    if (!node || node.matches(':disabled,.disabled,[aria-disabled="true"]')) return null;
    // Do not move a form or text panel when the user follows an inline link.
    if (node.matches(panels) && event.target.closest('a,input,textarea,select,label')) return null;
    return node;
  }

  function point(event) {
    if (reduced.matches || event.pointerType === 'touch' || !event.isPrimary) return;
    pointerX = event.clientX;
    pointerY = event.clientY;
    const next = target(event);
    if (hover !== next) {
      if (hover && springs.has(hover)) springs.get(hover).time = performance.now();
      hover = next;
      if (hover) wake(hover);
    }
    schedule();
  }

  function pulse(node, event) {
    const state = wake(node);
    state.press.v = 18;
    const r = node.getBoundingClientRect();
    if (!r.width || !r.height) return;
    state.anchor = event ? (event.clientY - r.top - r.height/2) : 0;
    wave = {
      node, start: performance.now(),
      x: event ? (event.clientX-r.left)/r.width : .5,
      y: event ? (event.clientY-r.top)/r.height : .5
    };
  }

  function release(node, cancelled = false) {
    if (!node) return;
    const state = springs.get(node);
    if (!state) return;
    state.time = performance.now();
    if (!cancelled) {
      // Preserve a visible compression even for taps shorter than one frame.
      state.press.x = Math.max(.72,state.press.x);
      state.press.v = Math.min(0,state.press.v);
    } else {
      state.press.v = 0;
      wave = null;
    }
    schedule();
  }

  document.addEventListener('pointerover', point, {passive:true});
  document.addEventListener('pointermove', point, {passive:true});
  document.addEventListener('pointerleave', () => {
    if (hover && springs.has(hover)) springs.get(hover).time = performance.now();
    hover = null;
    pointerX = pointerY = -1000;
    schedule();
  });
  document.addEventListener('pointerdown', event => {
    if (reduced.matches || !event.isPrimary || event.button !== 0) return;
    held = target(event);
    if (held) pulse(held,event);
  }, {passive:true});
  for (const type of ['pointerup','pointercancel','dragstart']) {
    window.addEventListener(type, event => {
      if (event.isPrimary === false || (type === 'pointerup' && event.button !== 0)) return;
      release(held, type !== 'pointerup');
      held = null;
    }, {capture:true,passive:true});
  }
  document.addEventListener('keydown', event => {
    if (reduced.matches || event.repeat || !['Enter',' '].includes(event.key)) return;
    const node = target(event);
    if (!node?.matches(buttons)) return;
    keyboard = node;
    pulse(node);
  });
  window.addEventListener('keyup', event => {
    if (event.key === 'Enter' || event.key === ' ') {
      release(keyboard);
      keyboard = null;
    }
  },true);
  document.addEventListener('focusin', event => {
    if (!reduced.matches && event.target.matches(fields) && event.target !== held) {
      wake(event.target).press.v = -13;
    }
  });
  document.addEventListener('input', event => {
    if (!reduced.matches && event.target.matches('.otp-box')) wake(event.target).press.v = 24;
  },true);
  function clearMotion() {
    hover = keyboard = held = wave = null;
    pointerX = pointerY = -1000;
    for (const node of springs.keys()) reset(node);
    schedule();
  }
  window.addEventListener('blur', clearMotion);
  window.addEventListener('pagehide', clearMotion);
  reduced.addEventListener('change', clearMotion);

  // WebGL is optional. All input and spring responses also work with transparent CSS surfaces.
  if (!canvas || !image) return;

  // One active photo and at most one incoming photo, including during a fade.
  const scenery = document.getElementById('scenery');
  const navbar = document.querySelector('.navbar');
  function syncNavbar() {
    // On scroll the glass must transmit scenery, not text passing underneath.
    if (!navbar) return;
    navbar.style.setProperty('--scene', `url("${image.src}")`);
    if (incoming) navbar.style.setProperty('--incoming', `url("${incoming.photo.src}")`);
    else {
      navbar.style.removeProperty('--incoming');
      navbar.style.removeProperty('--blend');
    }
  }
  function whenIdle(task) {
    if (window.requestIdleCallback) requestIdleCallback(task,{timeout:600});
    else setTimeout(task,32);
  }
  const HOLD_MS = 12000, FADE_MS = 1600;
  let index = askMyScenery.index;
  let prefetchTimer, changeTimer, pending, incoming, fadeStart = 0, blend = 0;
  let waiting = false;

  function saveScene() {
    try {
      sessionStorage.setItem('askmyfile.scenery',JSON.stringify({index}));
    } catch { /* Private browsing can disable storage. */ }
  }

  function canPlay() {
    return !document.hidden && !opaque.matches && !reduced.matches && !navigator.connection?.saveData;
  }

  function planSlide() {
    clearTimeout(prefetchTimer);
    clearTimeout(changeTimer);
    if (!canPlay() || waiting || incoming) return;
    prefetchTimer = setTimeout(prepare, HOLD_MS - 3000);
    changeTimer = setTimeout(advanceScene, HOLD_MS);
  }

  async function loadPhoto(first) {
    // Skip an unavailable asset without ever removing the visible background.
    for (let step = first ? 0 : 1; step < askMyScenery.count; step++) {
      const i = (index+step)%askMyScenery.count;
      const photo = first ? image : new Image();
      photo.alt = '';
      if (!first) photo.fetchPriority = 'low';
      if (!first || step > 0) photo.src = askMyScenery.source(i);
      try {
        await photo.decode();
        return {photo, index:i};
      } catch { /* Try the next local scene. */ }
    }
    return null;
  }

  function prepare() {
    if (!pending) {
      pending = loadPhoto(false);
      pending.then(slide => {
        if (slide) whenIdle(() => {
          if (pending && !incoming && canPlay()) draw?.preload(slide.photo);
        });
      });
    }
    return pending;
  }

  async function advanceScene() {
    if (waiting || incoming) return;
    waiting = true;
    planSlide();
    const loaded = await prepare();
    waiting = false;
    if (!loaded || !canPlay()) {
      if (!loaded) pending = null;
      planSlide();
      return;
    }
    pending = null;
    incoming = loaded;
    incoming.photo.style.opacity = '0';
    incoming.photo.style.transform = image.style.transform;
    scenery.append(incoming.photo);
    syncNavbar();
    fadeStart = performance.now();
    schedule();
  }

  function updateFade(now) {
    const t = reduced.matches ? 1 : Math.max(0,Math.min(1,(now-fadeStart)/FADE_MS));
    blend = t*t*(3-2*t);
    incoming.photo.style.opacity = String(blend);
    if (navbar?.classList.contains('scrolled')) navbar.style.setProperty('--blend',String(blend));
    if (t < 1) {
      schedule();
      return;
    }
    image.remove();
    image = incoming.photo;
    image.id = 'tide';
    index = incoming.index;
    incoming = null;
    blend = 0;
    syncNavbar();
    saveScene();
    planSlide();
  }

  async function startScenes() {
    const first = await loadPhoto(true);
    if (!first) return;
    askMyScenery.preview.remove();
    // Release the initial image references when the slideshow takes ownership.
    askMyScenery.preview = askMyScenery.first = null;
    index = first.index;
    syncNavbar();
    document.addEventListener('visibilitychange',() => {
      planSlide();
      if (!document.hidden) schedule();
    });
    opaque.addEventListener('change',planSlide);
    reduced.addEventListener('change',planSlide);
    navigator.connection?.addEventListener?.('change',planSlide);
    planSlide();
    // Paint the photo and controls first, then initialize the optical layer.
    requestAnimationFrame(() => whenIdle(start));
  }

  const vertex = `
    attribute vec2 position;
    uniform vec2 viewport;
    uniform vec4 box;
    varying vec2 pixel;
    void main() {
      pixel = box.xy + position * box.zw;
      gl_Position = vec4((pixel / viewport * 2.0 - 1.0) * vec2(1., -1.), 0., 1.);
    }`;

  const fragment = `
    precision highp float;
    uniform sampler2D wallpaper, nextWallpaper;
    uniform float mixAmount;
    uniform vec2 viewport, pointer;
    uniform vec3 view;
    uniform vec4 box;
    uniform vec4 ripple;
    uniform vec2 radius;
    uniform float pressure, alpha;
    varying vec2 pixel;

    vec2 uv(vec2 p) {
      // Match the centered CSS object-fit: cover crop on every aspect ratio.
      float relative = viewport.x * 9. / (viewport.y * 16.);
      vec2 crop = min(vec2(1.), vec2(relative,1./relative));
      return ((p - view.xy)/viewport - .5) * crop/view.z + .5;
    }

    vec3 sharpAt(vec2 p) {
      vec3 a = texture2D(wallpaper,p).rgb;
      if (mixAmount > 0.) a = mix(a,texture2D(nextWallpaper,p).rgb,mixAmount);
      return a;
    }

    void main() {
      // Normalize the elliptical corners of a squashed rounded rectangle.
      vec2 size = box.zw * .5;
      vec2 local = pixel - box.xy - size;
      vec2 q = (abs(local) - size) / radius + 1.;
      vec2 corner = max(q, 0.);
      float depth = (1. - length(corner) - min(max(q.x,q.y),0.)) * min(radius.x,radius.y);
      if (depth <= 0.) discard;
      vec2 delta = pointer - pixel;
      float proximity = exp(-dot(delta,delta)/34000.);
      float bevel = min(min(radius.x,radius.y), 23.) * (1. - .19*pressure);
      vec2 base = pixel - local*(.035-.016*pressure);
      // The flat center has no dispersion or reflection. Shade it with one
      // sample, leaving the more expensive optics for edges and live waves.
      if (depth >= bevel && ripple.w == 0.) {
        vec3 c = sharpAt(uv(base)) * vec3(.53,.55,.60) + vec3(.008,.016,.038);
        c += vec3(.76,.9,1.) * (.09*proximity);
        gl_FragColor = vec4(c * alpha,alpha);
        return;
      }
      vec2 n = sign(local) * corner / radius;
      vec2 normal = n / max(length(n),.00001);

      // The wave travels out from the contact point, in the lens's own frame.
      vec2 bend = vec2(0.);
      float crest = 0.;
      if (ripple.w > 0.) {
        vec2 radial = pixel - ripple.xy;
        float distancePx = length(radial);
        float front = (distancePx - ripple.z) * .065;
        float envelope = exp(-front*front*.29) * ripple.w;
        bend = radial / max(1.,distancePx) * sin(front*2.2) * envelope * 13.;
        crest = cos(front*2.2) * envelope;
      }

      // Compute glass transmission with Snell's law.
      float slope = 1. - smoothstep(0.,bevel,depth);
      float cosine = sqrt(max(0.,1. - slope*slope));
      vec3 surface = vec3(normal*slope,cosine);
      vec3 ray = refract(vec3(0.,0.,-1.),surface,1./1.5);
      vec2 offset = ray.xy / max(.1,-ray.z) * bevel * (2.18 - .31*pressure);
      vec2 samplePos = base + offset + bend;
      vec2 center = uv(samplePos);
      // Keep the center in focus. Split wavelengths only where the ray bends.
      vec3 color = sharpAt(center);
      if (slope > 0. || ripple.w > 0.) {
        vec2 dispersion = uv(samplePos + (offset + bend)*.033) - center;
        color.r = sharpAt(center + dispersion).r;
        color.b = sharpAt(center - dispersion).b;
      }
      // Damp bright skies before applying glints, keeping labels readable.
      color = color * vec3(.53,.55,.60) + vec3(.008,.016,.038);
      color += vec3(.76,.9,1.) * (.09*proximity + .19*crest);

      if (slope > .0) {
        // Grazing angles reflect more of the surrounding wallpaper (Schlick).
        float fresnel = .04 + .96*pow(1. - cosine,5.);
        vec3 environment = sharpAt(uv(pixel + normal*(42. + 68.*slope))).rgb;
        vec2 light = vec2(-.63,-.8) + proximity*delta/37. + vec2(crest*.4,pressure*.34);
        float alignment = dot(light,normal) / max(.001,length(light));
        float glint = pow(min(1.,abs(alignment)),7.) * (alignment > 0. ? 1. : .73);
        float edge = exp(-depth* .52);
        float shade = exp(-abs(depth-3.3)*.63);
        color *= 1. - shade*.34*(1.-glint);
        color = mix(color,environment*.76, slope*(.15+.45*fresnel));
        color += vec3(.88,.94,1.) * (edge*(.11+.93*glint) + .31*fresnel +
                  slope*(.10*glint + .16*proximity) + .055*shade);
      }
      float coverage = smoothstep(0.,1.,depth) * alpha;
      gl_FragColor = vec4(color * coverage, coverage);
    }`;

  async function makeRenderer() {
    const gl = canvas.getContext('webgl', {antialias:false, depth:false, powerPreference:'low-power'});
    if (!gl) return null;
    const parallel = gl.getExtension('KHR_parallel_shader_compile');
    const program = gl.createProgram();
    for (const [type,source] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader,source);
      gl.compileShader(shader);
      gl.attachShader(program,shader);
      gl.deleteShader(shader);
    }
    gl.linkProgram(program);
    // Checking compile/link status too early synchronously stalls the browser.
    while (parallel && !gl.getProgramParameter(program,parallel.COMPLETION_STATUS_KHR)) {
      if (gl.isContextLost()) return null;
      await new Promise(resolve => requestAnimationFrame(resolve));
    }
    if (!gl.getProgramParameter(program,gl.LINK_STATUS)) {
      console.warn('Glass renderer unavailable',gl.getProgramInfoLog(program));
      return null;
    }
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([0,0,1,0,0,1,1,1]),gl.STATIC_DRAW);
    const position = gl.getAttribLocation(program,'position');
    gl.enableVertexAttribArray(position);
    gl.vertexAttribPointer(position,2,gl.FLOAT,false,0,0);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
    const uniforms = {};
    for (const name of ['viewport','pointer','view','box','radius','pressure','ripple','alpha','wallpaper','nextWallpaper','mixAmount']) {
      uniforms[name] = gl.getUniformLocation(program,name);
    }

    // Keep one full-resolution texture for each side of the crossfade.
    const limit = gl.getParameter(gl.MAX_TEXTURE_SIZE);
    const maps = [];
    for (let unit=0; unit<2; unit++) {
      gl.activeTexture(gl.TEXTURE0+unit);
      const texture = gl.createTexture();
      maps.push(texture);
      gl.bindTexture(gl.TEXTURE_2D,texture);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
    }

    function upload(unit, photo) {
      let source = photo;
      if (photo.naturalWidth > limit) {
        source = document.createElement('canvas');
        source.width = limit;
        source.height = Math.round(limit*photo.naturalHeight/photo.naturalWidth);
        source.getContext('2d').drawImage(photo,0,0,source.width,source.height);
      }
      gl.activeTexture(gl.TEXTURE0+unit);
      gl.bindTexture(gl.TEXTURE_2D,maps[unit]);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,source);
    }
    const slots = new WeakMap();
    function bindPhoto(photo,unit) {
      if (!slots.has(photo)) {
        upload(unit,photo);
        slots.set(photo,unit);
      }
      return slots.get(photo);
    }
    let current = bindPhoto(image,0);
    if (gl.getError() !== gl.NO_ERROR) return null;
    let shiftX = 0, shiftY = 0, lastTime = 0;
    let lastTransform = '';
    let slowFrames = 0;
    // Bound GPU bandwidth separately from the resolution of the wallpaper.
    let pixelBudget = 1500000;
    function render(now) {
      const w = canvas.clientWidth, h = canvas.clientHeight;
      if (!w || !h || gl.isContextLost()) return;
      // The original wallpaper stays sharp. Scale only the transparent effects
      // layer on dense screens or when the device repeatedly misses frames.
      const elapsed = now - lastTime;
      if (elapsed > 0 && elapsed < 100) {
        slowFrames = Math.max(0,slowFrames + (elapsed > 25 ? 1 : -1));
        if (slowFrames >= 12) {
          pixelBudget = Math.max(720000, Math.min(pixelBudget,w*h*devicePixelRatio**2)*.7);
          slowFrames = 0;
        }
      }
      const ratio = Math.min(devicePixelRatio,1.5,Math.sqrt(pixelBudget/(w*h)));
      const width = Math.round(w*ratio), height = Math.round(h*ratio);
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      gl.viewport(0,0,width,height);
      gl.clear(gl.COLOR_BUFFER_BIT);
      current = bindPhoto(image,1-current);
      const other = incoming ? bindPhoto(incoming.photo,1-current) : current;
      gl.uniform1i(uniforms.wallpaper,current);
      gl.uniform1i(uniforms.nextWallpaper,other);
      gl.uniform1f(uniforms.mixAmount,blend);
      gl.uniform2f(uniforms.viewport,w,h);
      gl.uniform2f(uniforms.pointer,pointerX,pointerY);

      const tracking = !reduced.matches && pointerX >= 0 && pointerX <= w && pointerY <= h;
      const dx = (tracking ? (w/2-pointerX)*.024 : 0) - shiftX;
      const dy = (tracking ? (h/2-pointerY)*.024 : 0) - shiftY;
      const easing = reduced.matches ? 1 : 1 - Math.exp(-Math.min(40,now-lastTime)/95);
      lastTime = now;
      shiftX += dx*easing;
      shiftY += dy*easing;
      const zoom = reduced.matches ? 1 : 1.03;
      gl.uniform3f(uniforms.view,shiftX,shiftY,zoom);
      if (Math.abs(dx)+Math.abs(dy) > .05) schedule();

      const hit = wave?.node.getBoundingClientRect();
      const age = wave ? Math.max(0,(now-wave.start)/650) : 1;
      for (const node of visibleTargets) {
        const r = node.getBoundingClientRect();
        if (!r.width || !r.height || r.bottom <= 0 || r.top >= h || r.right <= 0 || r.left >= w) continue;
        let g = geometry.get(node);
        if (!g) {
          const style = getComputedStyle(node);
          const width = node.offsetWidth, height = node.offsetHeight;
          if (!width || !height) continue;
          const radius = Math.min(parseFloat(style.borderTopLeftRadius),width/2,height/2);
          if (!radius) continue;
          g = {style, rx:radius/width, ry:radius/height};
          geometry.set(node,g);
        }
        const opacity = Number(g.style.opacity);
        if (!opacity || g.style.visibility === 'hidden') continue;
        gl.uniform4f(uniforms.box,r.x,r.y,r.width,r.height);
        gl.uniform2f(uniforms.radius,g.rx*r.width,g.ry*r.height);
        gl.uniform1f(uniforms.alpha,opacity);
        gl.uniform1f(uniforms.pressure,springs.get(node)?.press.x || 0);
        if (wave && hit.width && node.contains(wave.node)) {
          gl.uniform4f(uniforms.ripple,hit.x+hit.width*wave.x,hit.y+hit.height*wave.y,
            age*330,(1-age)*(node === wave.node ? 1 : .58));
        } else {
          gl.uniform4f(uniforms.ripple,0,0,0,0);
        }
        gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
      }
      const transform = `translate3d(${shiftX.toFixed(2)}px,${shiftY.toFixed(2)}px,0) scale(${zoom})`;
      if (transform !== lastTransform) {
        image.style.transform = transform;
        if (incoming) incoming.photo.style.transform = transform;
        lastTransform = transform;
      }
    }
    render.preload = photo => {
      if (!gl.isContextLost()) bindPhoto(photo,1-current);
    };
    return render;
  }

  const targets = [...document.querySelectorAll(lenses)].filter(node => !node.closest('.modal-backdrop,.toast'));
  const visible = new Set();
  let visibleTargets = [];
  const geometry = new WeakMap();
  const intersections = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (entry.isIntersecting) visible.add(entry.target);
      else visible.delete(entry.target);
    }
    // Keep DOM stacking order for lenses nested inside larger cards.
    visibleTargets = targets.filter(node => visible.has(node));
    schedule();
  }, {rootMargin:'80px'});
  // Border radii and layout dimensions only change on resize, whereas the
  // transformed screen rect moves on every scroll and spring frame.
  const sizes = new ResizeObserver(entries => {
    for (const entry of entries) geometry.delete(entry.target);
    schedule();
  });
  for (const node of targets) {
    intersections.observe(node);
    sizes.observe(node);
  }
  sizes.observe(document.body);
  sizes.observe(canvas);

  function track(event) {
    if (!event.target.matches(lenses + ',.navbar-links,[data-animate],.fade-in')) return;
    if (event.propertyName && !['opacity','transform','left'].includes(event.propertyName)) return;
    if (!reduced.matches) trackUntil = performance.now() + 450;
    schedule();
  }
  document.addEventListener('animationstart',track);
  document.addEventListener('transitionrun',track);
  document.addEventListener('animationend',schedule);
  document.addEventListener('transitionend',schedule);
  window.addEventListener('scroll',schedule,{passive:true,capture:true});
  window.addEventListener('pageshow',schedule);

  let starting = false;
  async function start() {
    if (starting) return;
    if (!draw && !opaque.matches && image.complete && image.naturalWidth) {
      starting = true;
      try {
        draw = await makeRenderer();
      } finally {
        starting = false;
      }
      if (draw) document.documentElement.classList.add('optical');
    }
    // Motion events keep the renderer active only while geometry is changing.
    schedule();
  }
  canvas.addEventListener('webglcontextlost', event => {
    event.preventDefault();
    draw = null;
    document.documentElement.classList.remove('optical');
    image.style.removeProperty('transform');
  });
  canvas.addEventListener('webglcontextrestored',start);
  opaque.addEventListener('change',start);
  startScenes();
})();
