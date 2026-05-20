/* ============================================================
   DUCKY RUSH v4 — Vegas Infinite
   Miami casino waterslide endless runner
============================================================ */

(() => {
'use strict';

// ============================================================
// CANVAS
// ============================================================
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
let W = 0, H = 0, DPR = 1;
function resize() {
  DPR = Math.min(window.devicePixelRatio || 1, 2);
  const r = canvas.getBoundingClientRect();
  W = r.width; H = r.height;
  canvas.width = W * DPR; canvas.height = H * DPR;
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
}
window.addEventListener('resize', resize);

// ============================================================
// ASSETS
// ============================================================
const IMG = {};
const assetList = {
  duckyBack:      'assets/DuckyBack.png',
  duckyLeanLeft:  'assets/DuckyLeanLeft.png',
  duckyLeanRight: 'assets/DuckyLeanRight.png',
  duckySideLeft:  'assets/DuckySideLeft.png',
  duckySideRight: 'assets/DuckySideRight.png',
  duckyFront:     'assets/DuckyFront.png',
  duckyFrontLeft: 'assets/DuckyFrontLeft.png',
  duckyFrontRight:'assets/DuckyFrontRight.png',
  backgroundDay:   'assets/backgroundDay.png',
  backgroundNight: 'assets/backgroundNight.png',
  chip1:          'assets/PokerChip1.png',
  chip25:         'assets/PokerChip25.png',
  chip35:         'assets/PokerChip35.png',
  chip75:         'assets/PokerChip75.png',
  inflatableTube: 'assets/InflatableTube.png',
  diamond:        'assets/Diamond.png',
  beachBall:      'assets/BeachBall.png',
  sunglasses:     'assets/Sunglasses.png',
  martini:        'assets/Martini.png',
  dice:           'assets/Dice.png',
  doubleCherry:   'assets/DoubleCherry.png',
  orcaTailLeft:   'assets/OrcaTailLeft.png',
  orcaTailRight:  'assets/OrcaTailRight.png',
};
let assetsReady = 0;
const totalAssets = Object.keys(assetList).length;
let allReady = false;
for (const [k, src] of Object.entries(assetList)) {
  const img = new Image();
  img.onload = () => { IMG[k] = img; assetsReady++; if (assetsReady === totalAssets) allReady = true; };
  img.onerror = () => { assetsReady++; if (assetsReady === totalAssets) allReady = true; };
  img.src = src;
}

const CRASH_SPIN_ORDER = ['duckyBack', 'duckyLeanRight', 'duckySideRight', 'duckyFront', 'duckySideLeft', 'duckyLeanLeft'];

// Y-axis spin sequence — 8 sprites for one full 360° Y-rotation (tube jump only)
// Player-specified order: Back → LeanLeft → SideLeft → FrontLeft → Front → FrontRight → SideRight → LeanRight → (loop)
const SPIN_SEQUENCE = [
  'duckyBack',
  'duckyLeanLeft',
  'duckySideLeft',
  'duckyFrontLeft',
  'duckyFront',
  'duckyFrontRight',
  'duckySideRight',
  'duckyLeanRight',
];

// ============================================================
// STATE
// ============================================================
const STATE = { IDLE: 'idle', STARTING: 'starting', RUNNING: 'running', ENDING: 'ending' };
const game = {
  state: STATE.IDLE,
  balance: 10000,
  bet: 100,
  multiplier: 1.0,
  // === INTRO SEQUENCE ===
  // Plays before each run: title swoosh + 3-2-1-GO countdown.
  // introTimer counts UP from 0 to total intro duration (~3 sec).
  introTimer: 0,
  introTotalDuration: 3.0,
  duckyLanePos: 0,
  duckyLanePosSmooth: 0,
  duckyTilt: 0,
  speed: 1.0,
  boost: 1.0,
  boosting: false,
  braking: false,
  jumpY: 0,
  jumpVel: 0,
  jumping: false,
  jumpTime: 0,
  jumpRotation: 0,
  didDoubleJump: false,
  megaBounceForce: false,  // forces Y-axis spin animation during mega bounce arc
  distance: 0,
  combo: 0,
  comboTimer: 0,
  invuln: 0,
  invinciblePower: 0,  // deprecated — kept at 0 for back-compat
  tubeStack: 0,        // 0-3, each tube = one safe hit from a damaging obstacle
  tubeFireFlash: 0,    // gold flash on Ducky after firing (seconds)
  tubeFireKickback: 0, // brief upward kick on Ducky after firing (px)
  // === DOUBLE CHERRY CLONE POSSE ===
  // Each clone is { sideOffset, hitFlash } where sideOffset is -1 (left of main) or +1 (right).
  // 0 clones = solo ducky. 1 clone = 2 duckies. 2 clones = 3 duckies (full posse).
  // Each clone absorbs ONE damaging hit (dice/beach ball) then pops.
  clones: [],
  cherryActivation: 0,   // 0.8s splash on cherry pickup
  diamondActive: 0,
  sunglassesActive: 0,
  nightMode: 0,
  nightActivation: 0,        // brief dramatic activation overlay (1.0s on trigger)
  nightBeatTimer: 0,
  martiniActive: 0,
  martiniActivation: 0,    // 1s dramatic activation overlay
  controlInvert: 1,
  lastTime: 0,
  history: [],
  soundOn: true,
  shakeAmount: 0,
  flashAmount: 0,
  flashColor: 'rgba(255,45,142,0.5)',
  crashRotation: 0,
  crashSpinPhase: 0,
};

const entities = [];
const particles = [];
const flyOffs = [];
const firedTubes = [];  // tube projectiles fired forward by the player
const toastLayer = document.getElementById('toastLayer');

// ============================================================
// AUDIO
// ============================================================
let actx = null;
function ac() { if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)(); return actx; }
function tone({ freq=440, type='sine', dur=0.1, gain=0.18, freqEnd=null, gainEnd=0.0001, delay=0 }) {
  if (!game.soundOn) return;
  const c = ac(); const t0 = c.currentTime + delay;
  const osc = c.createOscillator(); const g = c.createGain();
  osc.type = type; osc.frequency.setValueAtTime(freq, t0);
  if (freqEnd !== null) osc.frequency.exponentialRampToValueAtTime(Math.max(freqEnd,1), t0+dur);
  g.gain.setValueAtTime(gain, t0);
  g.gain.exponentialRampToValueAtTime(Math.max(gainEnd, 0.0001), t0+dur);
  osc.connect(g); g.connect(c.destination);
  osc.start(t0); osc.stop(t0+dur+0.02);
}
function noise({ dur=0.2, gain=0.15, filter=1500, delay=0 }) {
  if (!game.soundOn) return;
  const c = ac(); const t0 = c.currentTime + delay;
  const n = Math.floor(c.sampleRate * dur);
  const buf = c.createBuffer(1, n, c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i=0; i<n; i++) d[i] = (Math.random()*2-1) * (1-i/n);
  const src = c.createBufferSource(); src.buffer = buf;
  const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = filter;
  const g = c.createGain();
  g.gain.setValueAtTime(gain, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0+dur);
  src.connect(f); f.connect(g); g.connect(c.destination);
  src.start(t0); src.stop(t0+dur+0.02);
}
const sfx = {
  quack: () => { tone({freq:720,freqEnd:420,type:'sawtooth',dur:0.12,gain:0.18}); tone({freq:600,freqEnd:380,type:'square',dur:0.10,gain:0.10,delay:0.04}); },
  pickup: () => { tone({freq:880,freqEnd:1320,type:'triangle',dur:0.12,gain:0.14}); tone({freq:1320,type:'sine',dur:0.08,gain:0.10,delay:0.06}); },
  bigPickup: () => { [880,1100,1320,1760].forEach((f,i)=>tone({freq:f,type:'triangle',dur:0.15,gain:0.14,delay:i*0.04})); },
  diamondGet: () => { [1047,1319,1568,1976,2349].forEach((f,i)=>tone({freq:f,type:'triangle',dur:0.18,gain:0.13,delay:i*0.05})); },
  invincibleGet: () => { [523,659,784,1047,1319,1568].forEach((f,i)=>tone({freq:f,type:'triangle',dur:0.18,gain:0.16,delay:i*0.05})); },
  near: () => tone({freq:1800,freqEnd:2400,type:'sine',dur:0.06,gain:0.07}),
  swerve: () => tone({freq:220,type:'sine',dur:0.05,gain:0.05}),
  boost: () => {
    // ROCKET EXHAUST — heavy noise + bass thump, no melodic tones
    // Layer 1: bright noise burst (the rush of exhaust through air)
    noise({ dur: 0.75, gain: 0.22, filter: 5500 });
    // Layer 2: low-cut rumble (the deep thrust foundation)
    noise({ dur: 0.70, gain: 0.18, filter: 400 });
    // Layer 3: mid-band noise (gives the exhaust some body/grit)
    noise({ dur: 0.65, gain: 0.14, filter: 1800, delay: 0.03 });
    // Layer 4: sub-bass thump (the engine ignition kick)
    tone({ freq: 70, freqEnd: 30, type: 'sine', dur: 0.40, gain: 0.22 });
    // Layer 5: low sawtooth growl (turbine body — adds aggression)
    tone({ freq: 180, freqEnd: 90, type: 'sawtooth', dur: 0.50, gain: 0.10 });
  },
  brake: () => { noise({dur:0.2,gain:0.10,filter:800}); tone({freq:400,freqEnd:200,type:'sawtooth',dur:0.15,gain:0.06}); },
  jump: () => { tone({freq:300,freqEnd:700,type:'triangle',dur:0.18,gain:0.14}); },
  land: () => { tone({freq:200,freqEnd:120,type:'sine',dur:0.10,gain:0.10}); noise({dur:0.08,gain:0.06,filter:600}); },
  bounce: () => { tone({freq:600,freqEnd:300,type:'square',dur:0.15,gain:0.10}); tone({freq:800,type:'sine',dur:0.08,gain:0.08,delay:0.04}); },
  shades: () => { tone({freq:150,freqEnd:60,type:'sawtooth',dur:0.3,gain:0.10}); },
  drunk: () => { [400,330,440,300].forEach((f,i)=>tone({freq:f,type:'sine',dur:0.15,gain:0.08,delay:i*0.08})); },
  orcaGetcha: () => { noise({dur:0.6,gain:0.3,filter:400}); tone({freq:120,freqEnd:50,type:'sawtooth',dur:0.5,gain:0.15}); tone({freq:80,freqEnd:30,type:'square',dur:0.4,gain:0.12,delay:0.2}); },
  cashout: () => { [523,659,784,1047].forEach((f,i)=>tone({freq:f,type:'triangle',dur:0.18,gain:0.16,delay:i*0.06})); },
  bigWin: () => { [523,659,784,1047,1319,1568,1976].forEach((f,i)=>tone({freq:f,type:'triangle',dur:0.5,gain:0.16,delay:i*0.07})); noise({dur:0.4,gain:0.04,filter:8000,delay:0.2}); },
  crash: () => { noise({dur:0.5,gain:0.28,filter:600}); tone({freq:220,freqEnd:60,type:'sawtooth',dur:0.35,gain:0.14}); [330,311,294,277].forEach((f,i)=>tone({freq:f,type:'sawtooth',dur:0.22,gain:0.10,delay:0.3+i*0.13})); },
};

// ============================================================
// HELPERS
// ============================================================
const fmt = n => Math.round(n).toLocaleString('en-US');
const fmtMult = m => m.toFixed(2);
const clamp = (v,a,b) => Math.max(a, Math.min(b, v));
const lerp = (a,b,t) => a + (b-a) * t;
const rand = (a,b) => a + Math.random() * (b-a);

// ============================================================
// TRACK GEOMETRY
// ============================================================
const TRACK = {
  HORIZON_RATIO: 0.32,
  MAX_DEPTH: 80,
  CURVE_AMOUNT: 0.24,  // slightly reduced from 0.32 — keeps clones in view even on strong curves
};

function slideHalfWidthAtScreenY(sy) {
  const horizonY = H * TRACK.HORIZON_RATIO;
  const t = clamp((sy - horizonY) / (H - horizonY), 0, 1);
  const eased = Math.pow(t, 1.3);
  // Narrowed from 0.40 to 0.34 — keeps duckies (especially clones in outer lanes) inside canvas
  // even when the slide curves to extreme angles
  return W * (0.03 + (0.34 - 0.03) * eased);
}

function depthToScreenY(depth) {
  const horizonY = H * TRACK.HORIZON_RATIO;
  const t = clamp(1 - depth / TRACK.MAX_DEPTH, 0, 1);
  const eased = Math.pow(t, 1.7);
  return horizonY + eased * (H - horizonY);
}

function trackCurveOffset(z) {
  const t = (game.distance + z) * 0.022;
  // Layer multiple sines for more interesting snaking
  return (Math.sin(t) * 0.55 + Math.sin(t * 0.43 + 1.2) * 0.30 + Math.sin(t * 0.21 + 2.5) * 0.20) * TRACK.CURVE_AMOUNT;
}

// Curvature derivative at the camera (depth=0) tells us how much the world is "turning"
// — used to pan the background OPPOSITE direction (parallax cheat that sells turns)
function trackCurvatureAtCamera() {
  const here = trackCurveOffset(0);
  const ahead = trackCurveOffset(2);
  return (ahead - here);  // approx slope, in same units as curve offset
}

function project(lane, depth) {
  const sy = depthToScreenY(depth);
  const halfW = slideHalfWidthAtScreenY(sy);
  const curveOffset = trackCurveOffset(depth) * W;
  const cx = W / 2 + curveOffset;
  const sx = cx + lane * halfW;
  const tDepth = clamp(1 - depth / TRACK.MAX_DEPTH, 0, 1);
  const scale = 0.1 + Math.pow(tDepth, 1.6) * 1.4;
  return { x: sx, y: sy, scale, halfW, cx };
}

function troughOffsetAtLane(lane, halfW) {
  return lane * lane * halfW * 0.30;
}

// ============================================================
// BACKGROUND (FULL-SCREEN, PANNED)
// ============================================================
function renderBackground() {
  // Pick which background based on night mode
  const useNight = game.nightMode > 0;
  const img = useNight ? IMG.backgroundNight : IMG.backgroundDay;
  if (!img) {
    ctx.fillStyle = useNight ? '#06040C' : '#1a0840';
    ctx.fillRect(0, 0, W, H);
    return;
  }
  const progress = Math.min(0.80, game.distance / 220);
  const imgW = img.naturalWidth;
  const imgH = img.naturalHeight;
  const screenAspect = W / H;

  let cropW, cropH;
  if (screenAspect > 1) {
    cropW = imgW;
    cropH = cropW / screenAspect;
  } else {
    cropH = imgH * 0.7;
    cropW = cropH * screenAspect;
  }
  // === COUNTER-CURVE PARALLAX ===
  // The background pans HORIZONTALLY opposite to the slide curve direction.
  // When the slide curves right, the world appears to shift left (turn cue).
  const curvature = trackCurvatureAtCamera();
  // Max horizontal pan range as fraction of available crop slack
  const maxPanX = (imgW - cropW) * 0.5;
  const panX = -curvature * imgW * 0.8;  // negative to oppose
  const cropX = (imgW - cropW) / 2 + clamp(panX, -maxPanX, maxPanX);
  const cropYMax = imgH - cropH;
  const cropY = progress * cropYMax;

  // === BOOST BLUR ===
  // While boosting, apply motion blur to the background to sell speed.
  // Background only — slide/entities/Ducky stay crisp so gameplay is readable.
  const boosting = game.boosting && game.boost > 0.05 && game.state === STATE.RUNNING;
  if (boosting) {
    const blurAmount = clamp(game.boost, 0.3, 1) * 6;  // 0 → 6px
    ctx.filter = `blur(${blurAmount}px)`;
  }
  ctx.drawImage(img, cropX, cropY, cropW, cropH, 0, 0, W, H);
  if (boosting) {
    ctx.filter = 'none';
  }

  // Vignette
  const v = ctx.createRadialGradient(W/2, H*0.65, Math.min(W,H)*0.3, W/2, H*0.65, Math.max(W,H)*0.85);
  v.addColorStop(0, 'rgba(0,0,0,0)');
  v.addColorStop(1, useNight ? 'rgba(0,0,0,0.6)' : 'rgba(0,0,0,0.45)');
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, W, H);
}

// ============================================================
// SLIDE RENDER (translucent U-tube over the background)
// ============================================================
function renderSlide() {
  const horizonY = H * TRACK.HORIZON_RATIO;
  const steps = 36;

  // === WATER TROUGH (clipped to slide shape) ===
  ctx.save();
  ctx.beginPath();
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const y = horizonY + t * (H - horizonY);
    const depth = TRACK.MAX_DEPTH * Math.pow(1 - t, 1.7);
    const cx = W / 2 + trackCurveOffset(depth) * W;
    const halfW = slideHalfWidthAtScreenY(y);
    const innerHW = halfW * 0.85;
    const x = cx - innerHW;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  for (let i = steps; i >= 0; i--) {
    const t = i / steps;
    const y = horizonY + t * (H - horizonY);
    const depth = TRACK.MAX_DEPTH * Math.pow(1 - t, 1.7);
    const cx = W / 2 + trackCurveOffset(depth) * W;
    const halfW = slideHalfWidthAtScreenY(y);
    const innerHW = halfW * 0.85;
    const x = cx + innerHW;
    ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.clip();

  // Translucent water surface — background visible through it
  const waterGrad = ctx.createLinearGradient(0, horizonY, 0, H);
  waterGrad.addColorStop(0, 'rgba(120, 80, 200, 0.50)');
  waterGrad.addColorStop(0.5, 'rgba(100, 140, 240, 0.55)');
  waterGrad.addColorStop(1, 'rgba(150, 200, 255, 0.60)');
  ctx.fillStyle = waterGrad;
  ctx.fillRect(0, horizonY - 4, W, H - horizonY + 4);

  renderCaustics(horizonY);
  renderFlowLines(horizonY);
  drawLaneStripes(horizonY);

  ctx.restore();

  // === U-WALLS (translucent — background shows through) ===
  drawTubeWalls(horizonY);
  // === NEON RAILS ===
  drawNeonRails(horizonY);
  // === EDGE FOAM ===
  drawEdgeFoam(horizonY);
}

function renderCaustics(horizonY) {
  const cellSize = 30;
  const cols = Math.ceil(W / cellSize) + 1;
  const rows = Math.ceil((H - horizonY) / cellSize) + 4;
  const scroll = (game.distance * 9) % (cellSize * 2);
  const time = performance.now() * 0.001;

  ctx.globalCompositeOperation = 'screen';
  for (let row = -2; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const baseY = horizonY + row * cellSize + scroll;
      const baseX = col * cellSize + (row % 2) * cellSize * 0.5;
      const hash = ((col * 928371) ^ (row * 731)) & 0xffff;
      const offX = (hash & 0xff) / 255 * cellSize * 0.6;
      const offY = ((hash >> 8) & 0xff) / 255 * cellSize * 0.6;
      const x = baseX + offX;
      const y = baseY + offY;
      if (y < horizonY - 10 || y > H + 10) continue;
      const t = (y - horizonY) / (H - horizonY);
      const pulse = 0.4 + 0.6 * (0.5 + 0.5 * Math.sin(time * 1.5 + hash * 0.01));
      const r = cellSize * 0.45 * pulse * (0.4 + t * 0.8);
      const alpha = 0.10 + 0.22 * pulse * t;
      const grad = ctx.createRadialGradient(x, y, 0, x, y, r);
      grad.addColorStop(0, `rgba(200, 240, 255, ${alpha})`);
      grad.addColorStop(0.6, `rgba(140, 210, 255, ${alpha * 0.4})`);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
  }
  ctx.globalCompositeOperation = 'source-over';
}

function renderFlowLines(horizonY) {
  const lines = 14;
  const scroll = (game.distance * 14) % 80;
  for (let i = 0; i < lines; i++) {
    const lane = (i / lines) * 1.6 - 0.8;
    const startT = (i / lines + scroll / 80) % 1;
    const len = 0.12 + (i % 3) * 0.05;
    const endT = Math.min(1, startT + len);
    const startDepth = TRACK.MAX_DEPTH * Math.pow(1 - startT, 1.7);
    const endDepth = TRACK.MAX_DEPTH * Math.pow(1 - endT, 1.7);
    const sP = project(lane * 0.85, startDepth);
    const eP = project(lane * 0.85, endDepth);
    const alpha = 0.10 + startT * 0.20;
    ctx.strokeStyle = `rgba(230, 245, 255, ${alpha})`;
    ctx.lineWidth = lerp(0.5, 2.5, startT);
    ctx.beginPath();
    ctx.moveTo(sP.x, sP.y);
    ctx.lineTo(eP.x, eP.y);
    ctx.stroke();
  }
}

function drawLaneStripes(horizonY) {
  const scroll = (game.distance * 1.5) % 1;
  const dashCount = 14;
  for (const lanePos of [-0.33, 0.33]) {
    for (let i = 0; i < dashCount; i++) {
      const t1 = ((i / dashCount) + scroll) % 1;
      const t2 = t1 + (0.4 / dashCount);
      if (t2 > 1) continue;
      const y1 = horizonY + t1 * (H - horizonY);
      const y2 = horizonY + t2 * (H - horizonY);
      const depth1 = TRACK.MAX_DEPTH * Math.pow(1 - t1, 1.7);
      const depth2 = TRACK.MAX_DEPTH * Math.pow(1 - t2, 1.7);
      const cx1 = W / 2 + trackCurveOffset(depth1) * W;
      const cx2 = W / 2 + trackCurveOffset(depth2) * W;
      const hw1 = slideHalfWidthAtScreenY(y1) * 0.85;
      const hw2 = slideHalfWidthAtScreenY(y2) * 0.85;
      const x1 = cx1 + lanePos * hw1;
      const x2 = cx2 + lanePos * hw2;
      const alpha = 0.35 * Math.pow(t1, 0.6);
      ctx.strokeStyle = `rgba(255,255,255,${alpha})`;
      ctx.lineWidth = lerp(1, 4, t1);
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }
  }
}

function drawTubeWalls(horizonY) {
  const steps = 30;
  const wallStrips = 4;
  for (let side = -1; side <= 1; side += 2) {
    for (let s = 0; s < wallStrips; s++) {
      const stripStart = 0.85 + s * (0.15 / wallStrips);
      const stripEnd = 0.85 + (s + 1) * (0.15 / wallStrips);
      ctx.beginPath();
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const y = horizonY + t * (H - horizonY);
        const depth = TRACK.MAX_DEPTH * Math.pow(1 - t, 1.7);
        const cx = W / 2 + trackCurveOffset(depth) * W;
        const halfW = slideHalfWidthAtScreenY(y);
        const x = cx + side * halfW * stripStart;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      for (let i = steps; i >= 0; i--) {
        const t = i / steps;
        const y = horizonY + t * (H - horizonY);
        const depth = TRACK.MAX_DEPTH * Math.pow(1 - t, 1.7);
        const cx = W / 2 + trackCurveOffset(depth) * W;
        const halfW = slideHalfWidthAtScreenY(y);
        const x = cx + side * halfW * stripEnd;
        ctx.lineTo(x, y);
      }
      ctx.closePath();
      const inner = s / wallStrips;
      const wallColor = side < 0 ?
        `rgba(${180 - inner*40}, ${100 - inner*30}, ${230 - inner*30}, ${0.15 + inner*0.10})` :
        `rgba(${80 + inner*20}, ${180 - inner*20}, ${230 - inner*10}, ${0.13 + inner*0.10})`;
      ctx.fillStyle = wallColor;
      ctx.fill();
    }
  }
}

function drawNeonRails(horizonY) {
  const steps = 30;
  const isNight = game.nightMode > 0;
  // === TRON-STYLE NIGHT RAILS ===
  // During night mode, draw rails as MUCH thicker, brighter, glowing tubes.
  // Multi-pass: outer glow → mid stroke → bright core line.

  if (isNight) {
    // LEFT RAIL — magenta
    // Outer glow halo (big blur)
    ctx.shadowColor = 'rgba(255, 45, 142, 1)';
    ctx.shadowBlur = 50;
    ctx.strokeStyle = 'rgba(255, 100, 200, 0.85)';
    ctx.lineWidth = 14;
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const y = horizonY + t * (H - horizonY);
      const depth = TRACK.MAX_DEPTH * Math.pow(1 - t, 1.7);
      const cx = W / 2 + trackCurveOffset(depth) * W;
      const halfW = slideHalfWidthAtScreenY(y);
      const x = cx - halfW;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();
    // Bright core line (thin, no glow → reads as energy filament)
    ctx.shadowBlur = 20;
    ctx.strokeStyle = 'rgba(255, 220, 240, 1)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const y = horizonY + t * (H - horizonY);
      const depth = TRACK.MAX_DEPTH * Math.pow(1 - t, 1.7);
      const cx = W / 2 + trackCurveOffset(depth) * W;
      const halfW = slideHalfWidthAtScreenY(y);
      const x = cx - halfW;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();

    // RIGHT RAIL — cyan
    ctx.shadowColor = 'rgba(0, 229, 255, 1)';
    ctx.shadowBlur = 50;
    ctx.strokeStyle = 'rgba(80, 240, 255, 0.85)';
    ctx.lineWidth = 14;
    ctx.beginPath();
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const y = horizonY + t * (H - horizonY);
      const depth = TRACK.MAX_DEPTH * Math.pow(1 - t, 1.7);
      const cx = W / 2 + trackCurveOffset(depth) * W;
      const halfW = slideHalfWidthAtScreenY(y);
      const x = cx + halfW;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();
    // Bright core
    ctx.shadowBlur = 20;
    ctx.strokeStyle = 'rgba(220, 250, 255, 1)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const y = horizonY + t * (H - horizonY);
      const depth = TRACK.MAX_DEPTH * Math.pow(1 - t, 1.7);
      const cx = W / 2 + trackCurveOffset(depth) * W;
      const halfW = slideHalfWidthAtScreenY(y);
      const x = cx + halfW;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.lineCap = 'butt';
    return;
  }

  // === DAY MODE — standard rails ===
  ctx.shadowColor = 'rgba(180, 100, 255, 0.95)';
  ctx.shadowBlur = 22;
  ctx.strokeStyle = 'rgba(220, 160, 255, 0.95)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const y = horizonY + t * (H - horizonY);
    const depth = TRACK.MAX_DEPTH * Math.pow(1 - t, 1.7);
    const cx = W / 2 + trackCurveOffset(depth) * W;
    const halfW = slideHalfWidthAtScreenY(y);
    const x = cx - halfW;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.stroke();
  ctx.shadowColor = 'rgba(0, 220, 255, 0.95)';
  ctx.strokeStyle = 'rgba(160, 240, 255, 0.95)';
  ctx.beginPath();
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const y = horizonY + t * (H - horizonY);
    const depth = TRACK.MAX_DEPTH * Math.pow(1 - t, 1.7);
    const cx = W / 2 + trackCurveOffset(depth) * W;
    const halfW = slideHalfWidthAtScreenY(y);
    const x = cx + halfW;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.stroke();
  ctx.shadowBlur = 0;
}

function drawEdgeFoam(horizonY) {
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.5)';
  ctx.shadowColor = 'rgba(255,255,255,0.6)';
  ctx.shadowBlur = 5;
  const steps = 28;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const y = horizonY + t * (H - horizonY);
      const depth = TRACK.MAX_DEPTH * Math.pow(1 - t, 1.7);
      const cx = W / 2 + trackCurveOffset(depth) * W;
      const halfW = slideHalfWidthAtScreenY(y);
      const innerHW = halfW * 0.85;
      const wobble = Math.sin(game.distance * 6 + t * 30 + side) * 1.5;
      const x = cx + side * innerHW + wobble;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  ctx.shadowBlur = 0;
}

// ============================================================
// ENTITY DEFINITIONS
// ============================================================
const ENTITY_DEFS = {
  chip1:         { kind: 'pickup', img: 'chip1',     size: 0.42, effect: 'multiplier', value: 0.10 },
  chip25:        { kind: 'pickup', img: 'chip25',    size: 0.50, effect: 'multiplier', value: 0.25 },
  chip35:        { kind: 'pickup', img: 'chip35',    size: 0.55, effect: 'multiplier', value: 0.35 },
  chip75:        { kind: 'pickup', img: 'chip75',    size: 0.62, effect: 'multiplier', value: 0.75 },
  inflatableTube:{ kind: 'pickup', img: 'inflatableTube', size: 0.80, effect: 'invincible' },
  diamond:       { kind: 'pickup', img: 'diamond',   size: 0.70, effect: 'diamond' },
  beachBall:     { kind: 'obstacle', img: 'beachBall',  size: 0.85, effect: 'bounce' },
  sunglasses:    { kind: 'obstacle', img: 'sunglasses', size: 0.85, effect: 'dark' },
  martini:       { kind: 'obstacle', img: 'martini',    size: 0.90, effect: 'drunk' },
  dice:          { kind: 'obstacle', img: 'dice',       size: 0.62, effect: 'jumpover' },
  orca:          { kind: 'obstacle', img: 'orca',       size: 1.05, effect: 'gameover' },
  boostPad:      { kind: 'pickup',   img: null,             size: 0.90, effect: 'boostpad' },
  doubleCherry:  { kind: 'pickup',   img: 'doubleCherry',    size: 0.85, effect: 'cherry' },
};

const PICKUP_POOL = [
  ['chip25', 50],
  ['chip35', 30],
  ['chip75', 12],
  ['inflatableTube', 4],
  ['diamond', 4],
];
const OBSTACLE_POOL = [
  ['beachBall', 28],
  ['sunglasses', 22],
  ['martini', 22],
  ['dice', 22],
  ['orca', 6],
];

function pickWeighted(pool) {
  const total = pool.reduce((s, x) => s + x[1], 0);
  let r = Math.random() * total;
  for (const [key, w] of pool) {
    r -= w;
    if (r <= 0) return key;
  }
  return pool[0][0];
}

// ============================================================
// PATTERN DIRECTOR — designs the rhythm of the run
// ============================================================
// Each wave is a list of items to spawn relative to a base depth, with
// per-item lane offsets and depth offsets. The director picks waves
// based on the current "phase" of gameplay.
//
// Lanes use indices: -1 (left), 0 (center), +1 (right)
// Real lane positions: LANE_POS[lane_index + 1]
const LANE_POS = [-0.66, 0, 0.66];

// A "spawnItem" inside a wave: { type, laneIdx, depthOff }
// depthOff is added to the wave's base depth; spacing of ~1.5 means simultaneous-ish

// WAVE LIBRARY — each entry has:
//   id: name
//   tier: 'easy' | 'medium' | 'hard'   (how risky)
//   kind: 'reward' | 'challenge' | 'boss' | 'breath'
//   items: list of {type, laneIdx, depthOff}
//   cooldown: minimum seconds before next wave (defines pacing)
const WAVE_LIBRARY = [
  // ===== REWARD waves (mostly chip1, with rare-chip reward placement) =====
  // chip1 line straight ahead (gimme)
  {
    id: 'chip1-line',
    tier: 'easy', kind: 'reward',
    items: [
      { type: 'chip1', laneIdx: 0, depthOff: 0 },
      { type: 'chip1', laneIdx: 0, depthOff: 3 },
      { type: 'chip1', laneIdx: 0, depthOff: 6 },
      { type: 'chip1', laneIdx: 0, depthOff: 9 },
      { type: 'chip1', laneIdx: 0, depthOff: 12 },
    ],
    cooldown: 1.3,
  },
  // chip1 line with a chip25 reward at end if you stay the course
  {
    id: 'chip1-line-with-25',
    tier: 'easy', kind: 'reward',
    items: [
      { type: 'chip1', laneIdx: 0, depthOff: 0 },
      { type: 'chip1', laneIdx: 0, depthOff: 3 },
      { type: 'chip1', laneIdx: 0, depthOff: 6 },
      { type: 'chip25', laneIdx: 0, depthOff: 10 },
    ],
    cooldown: 1.4,
  },
  // chip1 line in left lane, BUT a chip35 is in right lane — pick your prize
  {
    id: 'chip1-line-vs-chip35',
    tier: 'easy', kind: 'reward',
    items: [
      { type: 'chip1', laneIdx: -1, depthOff: 0 },
      { type: 'chip1', laneIdx: -1, depthOff: 4 },
      { type: 'chip1', laneIdx: -1, depthOff: 8 },
      { type: 'chip1', laneIdx: -1, depthOff: 12 },
      { type: 'chip35', laneIdx: 1, depthOff: 6 },  // off to the side
    ],
    cooldown: 1.6,
  },
  // chip1 line in right lane, chip35 in left — mirror choice
  {
    id: 'chip1-line-vs-chip35-mirror',
    tier: 'easy', kind: 'reward',
    items: [
      { type: 'chip1', laneIdx: 1, depthOff: 0 },
      { type: 'chip1', laneIdx: 1, depthOff: 4 },
      { type: 'chip1', laneIdx: 1, depthOff: 8 },
      { type: 'chip1', laneIdx: 1, depthOff: 12 },
      { type: 'chip35', laneIdx: -1, depthOff: 6 },
    ],
    cooldown: 1.6,
  },
  // Rare chip75 reward — alone, all 3 lanes have a chip1 trail leading to chip75
  {
    id: 'chip1-funnel-to-75',
    tier: 'easy', kind: 'reward',
    items: [
      { type: 'chip1', laneIdx: -1, depthOff: 0 },
      { type: 'chip1', laneIdx: 1, depthOff: 0 },
      { type: 'chip1', laneIdx: -1, depthOff: 4 },
      { type: 'chip1', laneIdx: 1, depthOff: 4 },
      { type: 'chip1', laneIdx: 0, depthOff: 8 },
      { type: 'chip75', laneIdx: 0, depthOff: 12 },
    ],
    cooldown: 1.7,
  },
  // Zigzag of chip1 across lanes
  {
    id: 'chip1-zigzag',
    tier: 'easy', kind: 'reward',
    items: [
      { type: 'chip1', laneIdx: -1, depthOff: 0 },
      { type: 'chip1', laneIdx: 0, depthOff: 4 },
      { type: 'chip1', laneIdx: 1, depthOff: 8 },
      { type: 'chip1', laneIdx: 0, depthOff: 12 },
      { type: 'chip1', laneIdx: -1, depthOff: 16 },
    ],
    cooldown: 1.5,
  },
  // Triangle of chip1 — chip25 in middle (stay center for the prize)
  {
    id: 'chip1-triangle',
    tier: 'easy', kind: 'reward',
    items: [
      { type: 'chip1', laneIdx: -1, depthOff: 0 },
      { type: 'chip1', laneIdx: 1, depthOff: 0 },
      { type: 'chip25', laneIdx: 0, depthOff: 5 },
    ],
    cooldown: 1.4,
  },

  // ===== PATTERN WAVES — chips snake through lanes, forcing lane changes =====
  // S-CURVE: L → M → R → M → L. Full zigzag, must move both directions.
  {
    id: 'chip-S-curve',
    tier: 'easy', kind: 'reward',
    items: [
      { type: 'chip1', laneIdx: -1, depthOff: 0 },
      { type: 'chip1', laneIdx: 0,  depthOff: 5 },
      { type: 'chip25', laneIdx: 1, depthOff: 10 },
      { type: 'chip1', laneIdx: 0,  depthOff: 15 },
      { type: 'chip35', laneIdx: -1, depthOff: 20 },
    ],
    cooldown: 2.0,
  },
  // S-CURVE MIRROR: R → M → L → M → R
  {
    id: 'chip-S-curve-mirror',
    tier: 'easy', kind: 'reward',
    items: [
      { type: 'chip1', laneIdx: 1, depthOff: 0 },
      { type: 'chip1', laneIdx: 0, depthOff: 5 },
      { type: 'chip25', laneIdx: -1, depthOff: 10 },
      { type: 'chip1', laneIdx: 0, depthOff: 15 },
      { type: 'chip35', laneIdx: 1, depthOff: 20 },
    ],
    cooldown: 2.0,
  },
  // C-CURVE LEFT: starts L, arcs through M, ends L. Tempts you over to the side.
  {
    id: 'chip-C-curve-left',
    tier: 'easy', kind: 'reward',
    items: [
      { type: 'chip1', laneIdx: -1, depthOff: 0 },
      { type: 'chip1', laneIdx: -1, depthOff: 5 },
      { type: 'chip25', laneIdx: 0, depthOff: 12 },
      { type: 'chip1', laneIdx: -1, depthOff: 19 },
      { type: 'chip1', laneIdx: -1, depthOff: 24 },
    ],
    cooldown: 2.0,
  },
  // C-CURVE RIGHT mirror
  {
    id: 'chip-C-curve-right',
    tier: 'easy', kind: 'reward',
    items: [
      { type: 'chip1', laneIdx: 1, depthOff: 0 },
      { type: 'chip1', laneIdx: 1, depthOff: 5 },
      { type: 'chip25', laneIdx: 0, depthOff: 12 },
      { type: 'chip1', laneIdx: 1, depthOff: 19 },
      { type: 'chip1', laneIdx: 1, depthOff: 24 },
    ],
    cooldown: 2.0,
  },
  // L-PATTERN: line forward in middle, then 90° turn to right
  {
    id: 'chip-L-pattern-right',
    tier: 'easy', kind: 'reward',
    items: [
      { type: 'chip1', laneIdx: 0, depthOff: 0 },
      { type: 'chip1', laneIdx: 0, depthOff: 5 },
      { type: 'chip1', laneIdx: 0, depthOff: 10 },
      { type: 'chip25', laneIdx: 0, depthOff: 15 },
      { type: 'chip35', laneIdx: 1, depthOff: 15 },
    ],
    cooldown: 2.0,
  },
  // L-PATTERN mirror: forward middle → turn left
  {
    id: 'chip-L-pattern-left',
    tier: 'easy', kind: 'reward',
    items: [
      { type: 'chip1', laneIdx: 0, depthOff: 0 },
      { type: 'chip1', laneIdx: 0, depthOff: 5 },
      { type: 'chip1', laneIdx: 0, depthOff: 10 },
      { type: 'chip25', laneIdx: 0, depthOff: 15 },
      { type: 'chip35', laneIdx: -1, depthOff: 15 },
    ],
    cooldown: 2.0,
  },
  // 7-PATTERN: cross the top (L→M→R), then drop down the right
  {
    id: 'chip-7-pattern',
    tier: 'easy', kind: 'reward',
    items: [
      { type: 'chip1', laneIdx: -1, depthOff: 0 },
      { type: 'chip1', laneIdx: 0, depthOff: 0 },
      { type: 'chip1', laneIdx: 1, depthOff: 0 },
      { type: 'chip1', laneIdx: 1, depthOff: 6 },
      { type: 'chip25', laneIdx: 1, depthOff: 12 },
      { type: 'chip35', laneIdx: 1, depthOff: 18 },
    ],
    cooldown: 2.2,
  },
  // 7-PATTERN mirror: cross top, drop down left
  {
    id: 'chip-7-pattern-mirror',
    tier: 'easy', kind: 'reward',
    items: [
      { type: 'chip1', laneIdx: -1, depthOff: 0 },
      { type: 'chip1', laneIdx: 0, depthOff: 0 },
      { type: 'chip1', laneIdx: 1, depthOff: 0 },
      { type: 'chip1', laneIdx: -1, depthOff: 6 },
      { type: 'chip25', laneIdx: -1, depthOff: 12 },
      { type: 'chip35', laneIdx: -1, depthOff: 18 },
    ],
    cooldown: 2.2,
  },
  // SLALOM: tight L → R → L → R alternation — fast lane changes
  {
    id: 'chip-slalom',
    tier: 'easy', kind: 'reward',
    items: [
      { type: 'chip1', laneIdx: -1, depthOff: 0 },
      { type: 'chip1', laneIdx: 1, depthOff: 6 },
      { type: 'chip1', laneIdx: -1, depthOff: 12 },
      { type: 'chip25', laneIdx: 1, depthOff: 18 },
      { type: 'chip35', laneIdx: -1, depthOff: 24 },
    ],
    cooldown: 2.2,
  },
  // SLALOM mirror
  {
    id: 'chip-slalom-mirror',
    tier: 'easy', kind: 'reward',
    items: [
      { type: 'chip1', laneIdx: 1, depthOff: 0 },
      { type: 'chip1', laneIdx: -1, depthOff: 6 },
      { type: 'chip1', laneIdx: 1, depthOff: 12 },
      { type: 'chip25', laneIdx: -1, depthOff: 18 },
      { type: 'chip35', laneIdx: 1, depthOff: 24 },
    ],
    cooldown: 2.2,
  },
  // ZIGZAG with high-value end: classic short S-curve ending in chip75
  {
    id: 'chip-zigzag-jackpot',
    tier: 'easy', kind: 'reward',
    items: [
      { type: 'chip1', laneIdx: -1, depthOff: 0 },
      { type: 'chip1', laneIdx: 0, depthOff: 5 },
      { type: 'chip1', laneIdx: 1, depthOff: 10 },
      { type: 'chip1', laneIdx: 0, depthOff: 15 },
      { type: 'chip75', laneIdx: -1, depthOff: 22 },  // big prize at end
    ],
    cooldown: 2.4,
  },
  // W-PATTERN: L → M → R → M → L → M → R (very busy)
  {
    id: 'chip-W-pattern',
    tier: 'medium', kind: 'reward',
    items: [
      { type: 'chip1', laneIdx: -1, depthOff: 0 },
      { type: 'chip1', laneIdx: 0, depthOff: 5 },
      { type: 'chip1', laneIdx: 1, depthOff: 10 },
      { type: 'chip1', laneIdx: 0, depthOff: 15 },
      { type: 'chip25', laneIdx: -1, depthOff: 20 },
      { type: 'chip25', laneIdx: 0, depthOff: 25 },
      { type: 'chip35', laneIdx: 1, depthOff: 30 },
    ],
    cooldown: 2.8,
  },
  // DIAGONAL SWEEP LEFT-TO-RIGHT — chips drift across all three lanes
  {
    id: 'chip-diagonal-LR',
    tier: 'easy', kind: 'reward',
    items: [
      { type: 'chip1', laneIdx: -1, depthOff: 0 },
      { type: 'chip1', laneIdx: -1, depthOff: 3 },
      { type: 'chip1', laneIdx: 0, depthOff: 8 },
      { type: 'chip1', laneIdx: 0, depthOff: 11 },
      { type: 'chip25', laneIdx: 1, depthOff: 16 },
      { type: 'chip25', laneIdx: 1, depthOff: 19 },
    ],
    cooldown: 2.2,
  },
  // DIAGONAL SWEEP RIGHT-TO-LEFT
  {
    id: 'chip-diagonal-RL',
    tier: 'easy', kind: 'reward',
    items: [
      { type: 'chip1', laneIdx: 1, depthOff: 0 },
      { type: 'chip1', laneIdx: 1, depthOff: 3 },
      { type: 'chip1', laneIdx: 0, depthOff: 8 },
      { type: 'chip1', laneIdx: 0, depthOff: 11 },
      { type: 'chip25', laneIdx: -1, depthOff: 16 },
      { type: 'chip25', laneIdx: -1, depthOff: 19 },
    ],
    cooldown: 2.2,
  },

  // ===== DICE WALLS (Tetris-style formations) =====
  {
    id: 'dice-wall-full',
    tier: 'medium', kind: 'challenge',
    items: [
      { type: 'dice', laneIdx: -1, depthOff: 0 },
      { type: 'dice', laneIdx: 0, depthOff: 0 },
      { type: 'dice', laneIdx: 1, depthOff: 0 },
    ],
    cooldown: 2.4,
  },
  {
    id: 'dice-wall-gap-left',
    tier: 'medium', kind: 'challenge',
    items: [
      { type: 'dice', laneIdx: 0, depthOff: 0 },
      { type: 'dice', laneIdx: 1, depthOff: 0 },
    ],
    cooldown: 2.0,
  },
  {
    id: 'dice-wall-gap-right',
    tier: 'medium', kind: 'challenge',
    items: [
      { type: 'dice', laneIdx: -1, depthOff: 0 },
      { type: 'dice', laneIdx: 0, depthOff: 0 },
    ],
    cooldown: 2.0,
  },
  {
    id: 'dice-wall-gap-mid',
    tier: 'medium', kind: 'challenge',
    items: [
      { type: 'dice', laneIdx: -1, depthOff: 0 },
      { type: 'dice', laneIdx: 1, depthOff: 0 },
    ],
    cooldown: 2.0,
  },
  {
    id: 'dice-L-right',
    tier: 'hard', kind: 'challenge',
    items: [
      { type: 'dice', laneIdx: -1, depthOff: 0 },
      { type: 'dice', laneIdx: 0, depthOff: 0 },
      { type: 'dice', laneIdx: 1, depthOff: 5 },
    ],
    cooldown: 2.5,
  },
  {
    id: 'dice-L-left',
    tier: 'hard', kind: 'challenge',
    items: [
      { type: 'dice', laneIdx: 0, depthOff: 0 },
      { type: 'dice', laneIdx: 1, depthOff: 0 },
      { type: 'dice', laneIdx: -1, depthOff: 5 },
    ],
    cooldown: 2.5,
  },
  {
    id: 'dice-stairs-r',
    tier: 'hard', kind: 'challenge',
    items: [
      { type: 'dice', laneIdx: -1, depthOff: 0 },
      { type: 'dice', laneIdx: 0, depthOff: 4 },
      { type: 'dice', laneIdx: 1, depthOff: 8 },
    ],
    cooldown: 2.8,
  },
  {
    id: 'dice-double',
    tier: 'hard', kind: 'challenge',
    items: [
      { type: 'dice', laneIdx: -1, depthOff: 0 },
      { type: 'dice', laneIdx: 0, depthOff: 0 },
      { type: 'dice', laneIdx: 0, depthOff: 7 },
      { type: 'dice', laneIdx: 1, depthOff: 7 },
    ],
    cooldown: 3.2,
  },
  // === STACKED DICE WALLS ===
  // 2-high stack in middle: must lane-dodge left or right (cannot jump)
  {
    id: 'dice-tower-mid',
    tier: 'medium', kind: 'challenge',
    items: [
      { type: 'dice', laneIdx: 0, depthOff: 0, stackHeight: 2 },
    ],
    cooldown: 2.2,
  },
  // 2-high left + 2-high right: must go middle
  {
    id: 'dice-towers-sides',
    tier: 'medium', kind: 'challenge',
    items: [
      { type: 'dice', laneIdx: -1, depthOff: 0, stackHeight: 2 },
      { type: 'dice', laneIdx: 1, depthOff: 0, stackHeight: 2 },
    ],
    cooldown: 2.4,
  },
  // 2-high LEFT + jumpable middle: jump middle OR side-dodge right
  {
    id: 'dice-tower-with-jump-r',
    tier: 'medium', kind: 'challenge',
    items: [
      { type: 'dice', laneIdx: -1, depthOff: 0, stackHeight: 2 },
      { type: 'dice', laneIdx: 0, depthOff: 0, stackHeight: 1 },
    ],
    cooldown: 2.4,
  },
  {
    id: 'dice-tower-with-jump-l',
    tier: 'medium', kind: 'challenge',
    items: [
      { type: 'dice', laneIdx: 1, depthOff: 0, stackHeight: 2 },
      { type: 'dice', laneIdx: 0, depthOff: 0, stackHeight: 1 },
    ],
    cooldown: 2.4,
  },
  // 3-high tower in side lane: never go there
  {
    id: 'dice-mega-tower-l',
    tier: 'hard', kind: 'challenge',
    items: [
      { type: 'dice', laneIdx: -1, depthOff: 0, stackHeight: 3 },
    ],
    cooldown: 2.6,
  },
  {
    id: 'dice-mega-tower-r',
    tier: 'hard', kind: 'challenge',
    items: [
      { type: 'dice', laneIdx: 1, depthOff: 0, stackHeight: 3 },
    ],
    cooldown: 2.6,
  },
  // Arch: 2-high sides, jumpable middle
  {
    id: 'dice-arch',
    tier: 'hard', kind: 'challenge',
    items: [
      { type: 'dice', laneIdx: -1, depthOff: 0, stackHeight: 2 },
      { type: 'dice', laneIdx: 0, depthOff: 0, stackHeight: 1 },
      { type: 'dice', laneIdx: 1, depthOff: 0, stackHeight: 2 },
    ],
    cooldown: 3.0,
  },
  // Sequence: side-tower then center-jump
  {
    id: 'dice-tower-then-jump',
    tier: 'hard', kind: 'challenge',
    items: [
      { type: 'dice', laneIdx: -1, depthOff: 0, stackHeight: 2 },
      { type: 'dice', laneIdx: 0, depthOff: 7, stackHeight: 1 },
    ],
    cooldown: 2.8,
  },
  // === MORE SINGLE-DICE PATTERNS ===
  // Single dice in each lane (jumpable) — easy variety
  {
    id: 'dice-single-mid',
    tier: 'easy', kind: 'challenge',
    items: [{ type: 'dice', laneIdx: 0, depthOff: 0, stackHeight: 1 }],
    cooldown: 1.6,
  },
  {
    id: 'dice-single-l',
    tier: 'easy', kind: 'challenge',
    items: [{ type: 'dice', laneIdx: -1, depthOff: 0, stackHeight: 1 }],
    cooldown: 1.6,
  },
  {
    id: 'dice-single-r',
    tier: 'easy', kind: 'challenge',
    items: [{ type: 'dice', laneIdx: 1, depthOff: 0, stackHeight: 1 }],
    cooldown: 1.6,
  },
  // Spaced single dice down the slide — jump rhythm
  {
    id: 'dice-rhythm',
    tier: 'medium', kind: 'challenge',
    items: [
      { type: 'dice', laneIdx: 0, depthOff: 0, stackHeight: 1 },
      { type: 'dice', laneIdx: 0, depthOff: 6, stackHeight: 1 },
      { type: 'dice', laneIdx: 0, depthOff: 12, stackHeight: 1 },
    ],
    cooldown: 2.8,
  },
  // Zigzag of single dice (forces lane changes)
  {
    id: 'dice-zigzag',
    tier: 'medium', kind: 'challenge',
    items: [
      { type: 'dice', laneIdx: -1, depthOff: 0, stackHeight: 1 },
      { type: 'dice', laneIdx: 1, depthOff: 5, stackHeight: 1 },
      { type: 'dice', laneIdx: -1, depthOff: 10, stackHeight: 1 },
    ],
    cooldown: 2.6,
  },
  // Mixed 2-stack and single in line: must pick lane carefully
  {
    id: 'dice-mixed-line',
    tier: 'medium', kind: 'challenge',
    items: [
      { type: 'dice', laneIdx: -1, depthOff: 0, stackHeight: 1 },
      { type: 'dice', laneIdx: 0, depthOff: 0, stackHeight: 2 },
      { type: 'dice', laneIdx: 1, depthOff: 0, stackHeight: 1 },
    ],
    cooldown: 2.6,
  },
  // Triple-tower threat: 2-stacks in every lane (Hard — needs lane-clear weapon ideally)
  {
    id: 'dice-triple-tower',
    tier: 'hard', kind: 'challenge',
    items: [
      { type: 'dice', laneIdx: -1, depthOff: 0, stackHeight: 2 },
      { type: 'dice', laneIdx: 0, depthOff: 0, stackHeight: 1 },
      { type: 'dice', laneIdx: 1, depthOff: 0, stackHeight: 2 },
    ],
    cooldown: 3.5,
  },
  // Tower combo: 3-high left + jumpable middle + 2-high right
  {
    id: 'dice-cascade',
    tier: 'hard', kind: 'challenge',
    items: [
      { type: 'dice', laneIdx: -1, depthOff: 0, stackHeight: 3 },
      { type: 'dice', laneIdx: 0, depthOff: 0, stackHeight: 1 },
      { type: 'dice', laneIdx: 1, depthOff: 0, stackHeight: 2 },
    ],
    cooldown: 3.0,
  },
  // ===== BOUNCE-GRAB WAVES — chip floats high above a dice, must mega-bounce to collect =====
  // 1-stack dice + chip75 above (low bounce — easy)
  {
    id: 'bounce-grab-chip75',
    tier: 'medium', kind: 'challenge',
    items: [
      { type: 'dice', laneIdx: 0, depthOff: 0, stackHeight: 1 },
      { type: 'chip75', laneIdx: 0, depthOff: 0, floatHeight: 90 },  // floats above dice
    ],
    cooldown: 2.4,
  },
  {
    id: 'bounce-grab-chip75-l',
    tier: 'medium', kind: 'challenge',
    items: [
      { type: 'dice', laneIdx: -1, depthOff: 0, stackHeight: 1 },
      { type: 'chip75', laneIdx: -1, depthOff: 0, floatHeight: 90 },
    ],
    cooldown: 2.4,
  },
  {
    id: 'bounce-grab-chip75-r',
    tier: 'medium', kind: 'challenge',
    items: [
      { type: 'dice', laneIdx: 1, depthOff: 0, stackHeight: 1 },
      { type: 'chip75', laneIdx: 1, depthOff: 0, floatHeight: 90 },
    ],
    cooldown: 2.4,
  },
  // 2-stack + diamond above (skilled play — diamond reward!)
  {
    id: 'bounce-grab-diamond',
    tier: 'hard', kind: 'challenge',
    items: [
      { type: 'dice', laneIdx: 0, depthOff: 0, stackHeight: 2 },
      { type: 'diamond', laneIdx: 0, depthOff: 0, floatHeight: 160 },
    ],
    cooldown: 3.0,
  },
  // Chip trail in the air after bouncing — chain mega-bounce into floating chips
  {
    id: 'bounce-chip-trail',
    tier: 'hard', kind: 'challenge',
    items: [
      { type: 'dice', laneIdx: 0, depthOff: 0, stackHeight: 1 },
      { type: 'chip25', laneIdx: 0, depthOff: 4, floatHeight: 120 },
      { type: 'chip35', laneIdx: 0, depthOff: 8, floatHeight: 140 },
      { type: 'chip75', laneIdx: 0, depthOff: 12, floatHeight: 160 },
    ],
    cooldown: 3.0,
  },

  // ===== BEACH BALL waves =====
  {
    id: 'beachball-single',
    tier: 'easy', kind: 'challenge',
    items: [{ type: 'beachBall', laneIdx: 0, depthOff: 0 }],
    cooldown: 1.6,
  },
  {
    id: 'beachball-side',
    tier: 'easy', kind: 'challenge',
    items: [{ type: 'beachBall', laneIdx: -1, depthOff: 0 }],
    cooldown: 1.6,
  },
  {
    id: 'beachball-side2',
    tier: 'easy', kind: 'challenge',
    items: [{ type: 'beachBall', laneIdx: 1, depthOff: 0 }],
    cooldown: 1.6,
  },
  // Beach ball + chip1 trail in another lane — clear choice
  {
    id: 'beachball-trap',
    tier: 'medium', kind: 'challenge',
    items: [
      { type: 'beachBall', laneIdx: 0, depthOff: 0 },
      { type: 'chip1', laneIdx: -1, depthOff: 0 },
      { type: 'chip1', laneIdx: -1, depthOff: 4 },
      { type: 'chip25', laneIdx: -1, depthOff: 8 },
    ],
    cooldown: 2.0,
  },
  // 2 beach balls — left + right (must thread middle)
  {
    id: 'beachball-double',
    tier: 'medium', kind: 'challenge',
    items: [
      { type: 'beachBall', laneIdx: -1, depthOff: 0 },
      { type: 'beachBall', laneIdx: 1, depthOff: 0 },
    ],
    cooldown: 2.2,
  },
  // 3 beach balls staggered across depth - dodge dance
  {
    id: 'beachball-zigzag',
    tier: 'medium', kind: 'challenge',
    items: [
      { type: 'beachBall', laneIdx: -1, depthOff: 0 },
      { type: 'beachBall', laneIdx: 1, depthOff: 6 },
      { type: 'beachBall', laneIdx: 0, depthOff: 12 },
    ],
    cooldown: 2.6,
  },

  // ===== SUNGLASSES — Night Mode trigger (risk/reward) =====
  {
    id: 'sunglasses-offer',
    tier: 'medium', kind: 'challenge',
    items: [
      { type: 'sunglasses', laneIdx: 0, depthOff: 0 },
      { type: 'chip1', laneIdx: -1, depthOff: 0 },
      { type: 'chip1', laneIdx: -1, depthOff: 4 },
    ],
    cooldown: 1.8,
  },
  {
    id: 'sunglasses-offer-r',
    tier: 'medium', kind: 'challenge',
    items: [
      { type: 'sunglasses', laneIdx: 0, depthOff: 0 },
      { type: 'chip1', laneIdx: 1, depthOff: 0 },
      { type: 'chip1', laneIdx: 1, depthOff: 4 },
    ],
    cooldown: 1.8,
  },
  {
    id: 'sunglasses-tempting',
    tier: 'medium', kind: 'challenge',
    items: [
      { type: 'sunglasses', laneIdx: 0, depthOff: 0 },
      { type: 'chip75', laneIdx: 0, depthOff: 5 },  // BIG bait — only path to grab it is THROUGH the sunglasses
    ],
    cooldown: 2.0,
  },
  {
    id: 'sunglasses-side',
    tier: 'medium', kind: 'challenge',
    items: [
      { type: 'sunglasses', laneIdx: -1, depthOff: 0 },
      { type: 'chip1', laneIdx: 0, depthOff: 0 },
      { type: 'chip1', laneIdx: 1, depthOff: 0 },
    ],
    cooldown: 1.8,
  },

  // ===== MARTINI — disruption obstacle =====
  {
    id: 'martini-single',
    tier: 'medium', kind: 'challenge',
    items: [{ type: 'martini', laneIdx: 0, depthOff: 0 }],
    cooldown: 1.8,
  },
  {
    id: 'martini-side-l',
    tier: 'medium', kind: 'challenge',
    items: [{ type: 'martini', laneIdx: -1, depthOff: 0 }],
    cooldown: 1.8,
  },
  {
    id: 'martini-side-r',
    tier: 'medium', kind: 'challenge',
    items: [{ type: 'martini', laneIdx: 1, depthOff: 0 }],
    cooldown: 1.8,
  },
  {
    id: 'martini-trap',
    tier: 'medium', kind: 'challenge',
    items: [
      { type: 'martini', laneIdx: 1, depthOff: 0 },
      { type: 'chip25', laneIdx: -1, depthOff: 0 },
    ],
    cooldown: 1.8,
  },
  {
    id: 'martini-trap-mirror',
    tier: 'medium', kind: 'challenge',
    items: [
      { type: 'martini', laneIdx: -1, depthOff: 0 },
      { type: 'chip25', laneIdx: 1, depthOff: 0 },
    ],
    cooldown: 1.8,
  },
  {
    id: 'martini-double',
    tier: 'hard', kind: 'challenge',
    items: [
      { type: 'martini', laneIdx: -1, depthOff: 0 },
      { type: 'martini', laneIdx: 1, depthOff: 0 },
    ],
    cooldown: 2.0,
  },
  {
    id: 'martini-bait',
    tier: 'medium', kind: 'challenge',
    items: [
      { type: 'martini', laneIdx: 0, depthOff: 0 },
      { type: 'chip75', laneIdx: 0, depthOff: 6 },  // Tempting chip75 right after — but you're drunk!
    ],
    cooldown: 2.2,
  },

  // ===== POWER-UP REWARDS =====
  {
    id: 'tube-reward',
    tier: 'easy', kind: 'reward',
    items: [{ type: 'inflatableTube', laneIdx: 0, depthOff: 0 }],
    cooldown: 1.6,
  },
  // === F-ZERO BOOST PADS ===
  {
    id: 'boostpad-mid',
    tier: 'easy', kind: 'reward',
    items: [{ type: 'boostPad', laneIdx: 0, depthOff: 0 }],
    cooldown: 1.6,
  },
  {
    id: 'boostpad-l',
    tier: 'easy', kind: 'reward',
    items: [{ type: 'boostPad', laneIdx: -1, depthOff: 0 }],
    cooldown: 1.6,
  },
  {
    id: 'boostpad-r',
    tier: 'easy', kind: 'reward',
    items: [{ type: 'boostPad', laneIdx: 1, depthOff: 0 }],
    cooldown: 1.6,
  },
  // Boost pad with chip trail after — reward for taking it
  {
    id: 'boostpad-trail',
    tier: 'easy', kind: 'reward',
    items: [
      { type: 'boostPad', laneIdx: 0, depthOff: 0 },
      { type: 'chip25', laneIdx: 0, depthOff: 8 },
      { type: 'chip35', laneIdx: 0, depthOff: 14 },
      { type: 'chip75', laneIdx: 0, depthOff: 20 },
    ],
    cooldown: 2.2,
  },
  // ===== DOUBLE CHERRY — rare clone power-up =====
  {
    id: 'cherry-mid',
    tier: 'easy', kind: 'reward',
    items: [{ type: 'doubleCherry', laneIdx: 0, depthOff: 0 }],
    cooldown: 2.0,
  },
  {
    id: 'cherry-l',
    tier: 'easy', kind: 'reward',
    items: [{ type: 'doubleCherry', laneIdx: -1, depthOff: 0 }],
    cooldown: 2.0,
  },
  {
    id: 'cherry-r',
    tier: 'easy', kind: 'reward',
    items: [{ type: 'doubleCherry', laneIdx: 1, depthOff: 0 }],
    cooldown: 2.0,
  },
  // Cherry surrounded by chips — tempting moment
  {
    id: 'cherry-jackpot',
    tier: 'easy', kind: 'reward',
    items: [
      { type: 'doubleCherry', laneIdx: 0, depthOff: 0 },
      { type: 'chip25', laneIdx: -1, depthOff: 4 },
      { type: 'chip25', laneIdx: 1, depthOff: 4 },
      { type: 'chip75', laneIdx: 0, depthOff: 8 },
    ],
    cooldown: 2.4,
  },
  {
    id: 'tube-with-trail',
    tier: 'easy', kind: 'reward',
    items: [
      { type: 'inflatableTube', laneIdx: 0, depthOff: 0 },
      { type: 'chip1', laneIdx: 0, depthOff: 6 },
      { type: 'chip25', laneIdx: 0, depthOff: 10 },
      { type: 'chip75', laneIdx: 0, depthOff: 14 },
    ],
    cooldown: 1.8,
  },
  {
    id: 'diamond-reward',
    tier: 'easy', kind: 'reward',
    items: [
      { type: 'diamond', laneIdx: 0, depthOff: 0 },
      // Diamond gets followed by chip1 cluster across lanes (magnetism shows off)
      { type: 'chip1', laneIdx: -1, depthOff: 8 },
      { type: 'chip1', laneIdx: 0, depthOff: 8 },
      { type: 'chip1', laneIdx: 1, depthOff: 8 },
      { type: 'chip1', laneIdx: -1, depthOff: 12 },
      { type: 'chip1', laneIdx: 1, depthOff: 12 },
    ],
    cooldown: 1.8,
  },

  // ===== BOSS: ORCA =====
  {
    id: 'orca-boss',
    tier: 'hard', kind: 'boss',
    items: [{ type: 'orca', laneIdx: 0, depthOff: 0 }],
    cooldown: 4.5,
  },
  // Day-mode orca duo — 2 orcas flanking, must pick middle
  {
    id: 'orca-duo-day',
    tier: 'hard', kind: 'boss',
    items: [
      { type: 'orca', laneIdx: -1, depthOff: 0 },
      { type: 'orca', laneIdx: 1, depthOff: 0 },
    ],
    cooldown: 4.0,
  },
  // Day-mode orca flank — orca in middle + chip25s on sides (must dodge sideways while grabbing)
  {
    id: 'orca-flank-day',
    tier: 'hard', kind: 'boss',
    items: [
      { type: 'orca', laneIdx: 0, depthOff: 0 },
      { type: 'chip25', laneIdx: -1, depthOff: 0 },
      { type: 'chip25', laneIdx: 1, depthOff: 0 },
    ],
    cooldown: 4.0,
  },

  // ===== NIGHT MODE waves — chip75 storm + orca formations =====
  // Reward waves (chip75 patterns — worth 2× during night)
  {
    id: 'night-chip75-line',
    tier: 'medium', kind: 'reward', night: true,
    items: [
      { type: 'chip75', laneIdx: -1, depthOff: 0 },
      { type: 'chip75', laneIdx: 1, depthOff: 5 },
      { type: 'chip75', laneIdx: 0, depthOff: 10 },
    ],
    cooldown: 1.6,
  },
  {
    id: 'night-chip75-row',
    tier: 'medium', kind: 'reward', night: true,
    items: [
      { type: 'chip75', laneIdx: -1, depthOff: 0 },
      { type: 'chip75', laneIdx: 0, depthOff: 0 },
      { type: 'chip75', laneIdx: 1, depthOff: 0 },
    ],
    cooldown: 1.8,
  },
  {
    id: 'night-chip75-single',
    tier: 'medium', kind: 'reward', night: true,
    items: [{ type: 'chip75', laneIdx: 0, depthOff: 0 }],
    cooldown: 1.2,
  },
  {
    id: 'night-chip75-zigzag',
    tier: 'medium', kind: 'reward', night: true,
    items: [
      { type: 'chip75', laneIdx: -1, depthOff: 0 },
      { type: 'chip75', laneIdx: 0, depthOff: 4 },
      { type: 'chip75', laneIdx: 1, depthOff: 8 },
      { type: 'chip75', laneIdx: 0, depthOff: 12 },
    ],
    cooldown: 1.8,
  },
  // === NIGHT MODE PATTERN WAVES ===
  // S-curve with all chip75s — major payoff for working the zigzag
  {
    id: 'night-chip75-S-curve',
    tier: 'medium', kind: 'reward', night: true,
    items: [
      { type: 'chip75', laneIdx: -1, depthOff: 0 },
      { type: 'chip75', laneIdx: 0,  depthOff: 5 },
      { type: 'chip75', laneIdx: 1,  depthOff: 10 },
      { type: 'chip75', laneIdx: 0,  depthOff: 15 },
      { type: 'chip75', laneIdx: -1, depthOff: 20 },
    ],
    cooldown: 2.2,
  },
  {
    id: 'night-chip75-S-curve-mirror',
    tier: 'medium', kind: 'reward', night: true,
    items: [
      { type: 'chip75', laneIdx: 1,  depthOff: 0 },
      { type: 'chip75', laneIdx: 0,  depthOff: 5 },
      { type: 'chip75', laneIdx: -1, depthOff: 10 },
      { type: 'chip75', laneIdx: 0,  depthOff: 15 },
      { type: 'chip75', laneIdx: 1,  depthOff: 20 },
    ],
    cooldown: 2.2,
  },
  // Slalom: tight L-R-L-R alternation, 5 chip75s
  {
    id: 'night-chip75-slalom',
    tier: 'medium', kind: 'reward', night: true,
    items: [
      { type: 'chip75', laneIdx: -1, depthOff: 0 },
      { type: 'chip75', laneIdx: 1,  depthOff: 6 },
      { type: 'chip75', laneIdx: -1, depthOff: 12 },
      { type: 'chip75', laneIdx: 1,  depthOff: 18 },
      { type: 'chip75', laneIdx: -1, depthOff: 24 },
    ],
    cooldown: 2.4,
  },
  // 7-pattern: cross top L→M→R, drop down right with chip75s
  {
    id: 'night-chip75-7',
    tier: 'medium', kind: 'reward', night: true,
    items: [
      { type: 'chip75', laneIdx: -1, depthOff: 0 },
      { type: 'chip75', laneIdx: 0,  depthOff: 0 },
      { type: 'chip75', laneIdx: 1,  depthOff: 0 },
      { type: 'chip75', laneIdx: 1,  depthOff: 6 },
      { type: 'chip75', laneIdx: 1,  depthOff: 12 },
    ],
    cooldown: 2.4,
  },
  // 7-pattern mirror: drop down left
  {
    id: 'night-chip75-7-mirror',
    tier: 'medium', kind: 'reward', night: true,
    items: [
      { type: 'chip75', laneIdx: -1, depthOff: 0 },
      { type: 'chip75', laneIdx: 0,  depthOff: 0 },
      { type: 'chip75', laneIdx: 1,  depthOff: 0 },
      { type: 'chip75', laneIdx: -1, depthOff: 6 },
      { type: 'chip75', laneIdx: -1, depthOff: 12 },
    ],
    cooldown: 2.4,
  },
  // L-pattern: forward line in middle + chip75 to the side at the end
  {
    id: 'night-chip75-L-right',
    tier: 'medium', kind: 'reward', night: true,
    items: [
      { type: 'chip75', laneIdx: 0, depthOff: 0 },
      { type: 'chip75', laneIdx: 0, depthOff: 5 },
      { type: 'chip75', laneIdx: 0, depthOff: 10 },
      { type: 'chip75', laneIdx: 1, depthOff: 15 },
    ],
    cooldown: 2.0,
  },
  {
    id: 'night-chip75-L-left',
    tier: 'medium', kind: 'reward', night: true,
    items: [
      { type: 'chip75', laneIdx: 0, depthOff: 0 },
      { type: 'chip75', laneIdx: 0, depthOff: 5 },
      { type: 'chip75', laneIdx: 0, depthOff: 10 },
      { type: 'chip75', laneIdx: -1, depthOff: 15 },
    ],
    cooldown: 2.0,
  },
  // W-pattern in chip75s — busiest, biggest payoff
  {
    id: 'night-chip75-W',
    tier: 'medium', kind: 'reward', night: true,
    items: [
      { type: 'chip75', laneIdx: -1, depthOff: 0 },
      { type: 'chip75', laneIdx: 0,  depthOff: 5 },
      { type: 'chip75', laneIdx: 1,  depthOff: 10 },
      { type: 'chip75', laneIdx: 0,  depthOff: 15 },
      { type: 'chip75', laneIdx: -1, depthOff: 20 },
      { type: 'chip75', laneIdx: 0,  depthOff: 25 },
      { type: 'chip75', laneIdx: 1,  depthOff: 30 },
    ],
    cooldown: 2.8,
  },
  // RARE: Diamond Storm — multiple diamonds at once for the magnetism payoff
  {
    id: 'night-diamond-storm',
    tier: 'medium', kind: 'reward', night: true,
    items: [
      { type: 'diamond', laneIdx: 0, depthOff: 0 },
      { type: 'chip75', laneIdx: -1, depthOff: 6 },
      { type: 'chip75', laneIdx: 1, depthOff: 6 },
      { type: 'chip75', laneIdx: -1, depthOff: 10 },
      { type: 'chip75', laneIdx: 1, depthOff: 10 },
      { type: 'chip75', laneIdx: 0, depthOff: 14 },
    ],
    cooldown: 2.4,
  },

  // === ORCA THREAT WAVES ===
  // Single orca (still appears in night mode)
  {
    id: 'night-orca',
    tier: 'hard', kind: 'boss', night: true,
    items: [{ type: 'orca', laneIdx: 0, depthOff: 0 }],
    cooldown: 2.8,
  },
  // Orca duo — 2 orcas in different lanes, both AI-track player
  {
    id: 'night-orca-duo',
    tier: 'hard', kind: 'boss', night: true,
    items: [
      { type: 'orca', laneIdx: -1, depthOff: 0 },
      { type: 'orca', laneIdx: 1, depthOff: 0 },
    ],
    cooldown: 3.4,
  },
  // Orca wall — orca in middle, chip75s flanking it (must dodge AND grab)
  {
    id: 'night-orca-wall',
    tier: 'hard', kind: 'boss', night: true,
    items: [
      { type: 'orca', laneIdx: 0, depthOff: 0 },
      { type: 'chip75', laneIdx: -1, depthOff: 0 },
      { type: 'chip75', laneIdx: 1, depthOff: 0 },
    ],
    cooldown: 3.2,
  },
  // Orca staggered with chip75s — choose your dance
  {
    id: 'night-orca-staggered',
    tier: 'hard', kind: 'boss', night: true,
    items: [
      { type: 'orca', laneIdx: -1, depthOff: 0 },
      { type: 'chip75', laneIdx: 0, depthOff: 4 },
      { type: 'orca', laneIdx: 1, depthOff: 8 },
    ],
    cooldown: 3.6,
  },

  // ===== BREATH =====
  {
    id: 'breath',
    tier: 'easy', kind: 'breath',
    items: [],
    cooldown: 1.2,
  },
];

// Look up waves by tag
function wavesByKind(kind) { return WAVE_LIBRARY.filter(w => w.kind === kind); }
function wavesByTier(tier) { return WAVE_LIBRARY.filter(w => w.tier === tier); }
function wavesByPredicate(pred) { return WAVE_LIBRARY.filter(pred); }

// Director state — tracks pacing, difficulty, history
const director = {
  waveTimer: 0.0,          // countdown until next wave
  runTime: 0,              // seconds since round started
  lastOrcaTime: -999,      // for orca cooldown
  lastTubeTime: -999,
  lastDiamondTime: -999,
  lastBoostPadTime: -999,
  lastCherryTime: -999,
  recentWaveIds: [],       // last few wave IDs to avoid repeats
  lastKind: 'breath',
  consecutiveChallenge: 0,
};

function pickNextWave() {
  const t = director.runTime;

  // ===== NIGHT MODE — chip75 storm + orca formations =====
  if (game.nightMode > 0) {
    const r = Math.random();
    // Diamond storm — rare, big payoff
    if (r < 0.07 && (t - director.lastDiamondTime) > 8) {
      director.lastDiamondTime = t;
      return WAVE_LIBRARY.find(w => w.id === 'night-diamond-storm');
    }
    // Orca formations — high density (every ~6s) compared to daytime cooldown of 25s
    if ((t - director.lastOrcaTime) > 6 && r < 0.32) {
      director.lastOrcaTime = t;
      const orcaPool = WAVE_LIBRARY.filter(w =>
        w.night && w.kind === 'boss'
      );
      return pickWaveFromPool(orcaPool);
    }
    // Otherwise: chip75 reward wave
    const rewardPool = WAVE_LIBRARY.filter(w => w.night && w.kind === 'reward');
    return pickWaveFromPool(rewardPool);
  }

  // ===== DAY MODE =====
  // First 8 seconds: only easy chip rewards
  if (t < 8) {
    const pool = WAVE_LIBRARY.filter(w => w.kind === 'reward' && w.tier === 'easy' && !w.night);
    return pickWaveFromPool(pool);
  }

  // Pacing rule: never 4 challenges in a row
  if (director.consecutiveChallenge >= 3) {
    director.consecutiveChallenge = 0;
    if (Math.random() < 0.4) return pickWaveFromPool(WAVE_LIBRARY.filter(w => w.id === 'breath'));
    return pickWaveFromPool(WAVE_LIBRARY.filter(w => w.kind === 'reward' && !w.night));
  }

  const r = Math.random();

  // Orca chance — past 18s with 15s cooldown — meaningful threat density
  if (t > 18 && (t - director.lastOrcaTime) > 15 && r < 0.12) {
    director.lastOrcaTime = t;
    // Past 40s, occasional formation orca waves (still fewer than night mode)
    const useFormation = t > 40 && Math.random() < 0.35;
    if (useFormation) {
      const formationPool = WAVE_LIBRARY.filter(w =>
        w.id === 'orca-duo-day' || w.id === 'orca-flank-day'
      );
      const pick = pickWaveFromPool(formationPool);
      if (pick) return pick;
    }
    return WAVE_LIBRARY.find(w => w.id === 'orca-boss');
  }

  // Tube reward
  if ((t - director.lastTubeTime) > 22 && r < 0.10) {
    director.lastTubeTime = t;
    const pool = WAVE_LIBRARY.filter(w => w.id === 'tube-reward' || w.id === 'tube-with-trail');
    return pickWaveFromPool(pool);
  }

  // BOOST PAD reward — every ~22s, encourages high-speed runs
  if ((t - director.lastBoostPadTime) > 22 && r < 0.12) {
    director.lastBoostPadTime = t;
    const pool = WAVE_LIBRARY.filter(w => w.id.startsWith('boostpad'));
    return pickWaveFromPool(pool);
  }

  // DOUBLE CHERRY — rare reward, every ~30s. Only show if posse isn't already full.
  if ((t - director.lastCherryTime) > 30 && r < 0.12 && game.clones.length < 2) {
    director.lastCherryTime = t;
    const pool = WAVE_LIBRARY.filter(w => w.id.startsWith('cherry-'));
    return pickWaveFromPool(pool);
  }

  // Diamond reward
  if ((t - director.lastDiamondTime) > 32 && r < 0.08) {
    director.lastDiamondTime = t;
    return WAVE_LIBRARY.find(w => w.id === 'diamond-reward');
  }

  // Mix of reward + challenge based on phase
  let challengeChance, breathChance;
  if (t < 15) { challengeChance = 0.70; breathChance = 0.03; }
  else if (t < 35) { challengeChance = 0.82; breathChance = 0.02; }
  else { challengeChance = 0.92; breathChance = 0.01; }

  const r2 = Math.random();
  if (r2 < breathChance) return pickWaveFromPool(WAVE_LIBRARY.filter(w => w.id === 'breath'));
  if (r2 < breathChance + challengeChance) {
    let tierPool;
    if (t < 12) tierPool = WAVE_LIBRARY.filter(w => w.kind === 'challenge' && w.tier === 'easy' && !w.night);
    else if (t < 25) tierPool = WAVE_LIBRARY.filter(w => w.kind === 'challenge' && (w.tier === 'easy' || w.tier === 'medium') && !w.night);
    else tierPool = WAVE_LIBRARY.filter(w => w.kind === 'challenge' && !w.night);
    director.consecutiveChallenge++;
    return pickWaveFromPool(tierPool);
  }
  director.consecutiveChallenge = 0;
  return pickWaveFromPool(WAVE_LIBRARY.filter(w => w.kind === 'reward' && !w.night));
}

function pickWaveFromPool(pool) {
  if (pool.length === 0) return WAVE_LIBRARY.find(w => w.id === 'breath');
  // Filter out the last 2 used to avoid repetition
  let filtered = pool.filter(w => !director.recentWaveIds.includes(w.id));
  if (filtered.length === 0) filtered = pool;
  const wave = filtered[Math.floor(Math.random() * filtered.length)];
  director.recentWaveIds.push(wave.id);
  if (director.recentWaveIds.length > 6) director.recentWaveIds.shift();
  director.lastKind = wave.kind;
  return wave;
}

function spawnWave(wave) {
  const baseDepth = TRACK.MAX_DEPTH * 0.95;
  const orcaCount = wave.items.filter(i => i.type === 'orca').length;
  const orcasInFormation = orcaCount >= 2;
  for (const it of wave.items) {
    const laneIdx = it.laneIdx;
    const lane = LANE_POS[laneIdx + 1];
    const e = {
      type: it.type,
      lane,
      depth: baseDepth + it.depthOff,
      bob: Math.random() * Math.PI * 2,
      spin: 0,
      alive: true,
      counted: false,
      orcaTailFlip: 0,
      jumpIndicatorAlpha: 0,
      stackHeight: it.stackHeight || 1,
      floatHeight: it.floatHeight || 0,  // pixels above slide surface (only collectable at this height)
      orcaTrackingLane: laneIdx,
      orcaLeapTimer: 3.5,
      orcaLeapY: 0,
      orcaLeapVel: 0,
      orcaLeapType: 0,
      orcaIsLeaping: false,
      groupId: wave.id,
      partOfWave: it.type === 'orca' ? orcasInFormation : (wave.items.length > 1),
    };
    entities.push(e);
  }
}

function updateSpawns(dt) {
  director.runTime += dt;
  director.waveTimer -= dt;
  if (director.waveTimer <= 0) {
    const wave = pickNextWave();
    spawnWave(wave);
    director.waveTimer = wave.cooldown / clamp(game.speed * 0.85, 0.7, 1.7);
  }
}

function updateEntities(dt) {
  const effSpeed = game.speed * (game.braking ? 0.4 : 1.0) * (game.boosting && game.boost > 0.05 ? 1.9 : 1.0) * (game.martiniActive > 0 ? 0.9 : 1.0);
  const advance = 22 * effSpeed * dt;
  for (const e of entities) {
    e.depth -= advance;
    e.bob += dt * 5;
    e.spin += dt * 2.5;
    if (e.type === 'orca') {
      e.orcaTailFlip += dt;
      // === ORCA LANE LOCK ===
      // ALL orcas (single or formation) stay in their spawn lane. They commit, you dodge.
      // This makes orcas a pure positional threat — you ALWAYS have a safe lane to escape to.
      // (Previously orcas tracked the player, which felt unfair when the safe lane vanished.)

      // === ORCA LEAP (small breach when player jumps — visual menace only) ===
      if (game.jumping && !e.orcaIsLeaping && e.depth > 8 && e.depth < 22) {
        e.orcaIsLeaping = true;
        e.orcaLeapVel = -8;
      }
      if (e.orcaIsLeaping) {
        e.orcaLeapY += e.orcaLeapVel * dt * 8;
        e.orcaLeapVel += 14 * dt;
        if (e.orcaLeapY >= 0) {
          e.orcaLeapY = 0;
          e.orcaLeapVel = 0;
          e.orcaIsLeaping = false;
        }
      }
    }
    if (e.type === 'dice') {
      if (e.depth < 12) e.jumpIndicatorAlpha = clamp(e.jumpIndicatorAlpha + dt * 4, 0, 1);
    }
  }
  for (let i = entities.length - 1; i >= 0; i--) {
    if (entities[i].depth < -3) entities.splice(i, 1);
  }
  for (let i = flyOffs.length - 1; i >= 0; i--) {
    const f = flyOffs[i];
    f.x += f.vx;
    f.y += f.vy;
    f.vy += 0.4;
    f.rot += f.vrot;
    f.life -= dt;
    f.scale *= 0.98;
    if (f.life <= 0) flyOffs.splice(i, 1);
  }

  // === FIRED TUBES (projectiles) ===
  for (let i = firedTubes.length - 1; i >= 0; i--) {
    const t = firedTubes[i];
    if (!t.alive) { firedTubes.splice(i, 1); continue; }
    t.depth += t.speed * dt;
    t.spin += dt * 8;
    t.trailTimer -= dt;
    // Spawn sparkle trail
    if (t.trailTimer <= 0) {
      t.trailTimer = 0.03;
      const proj = project(t.lane, t.depth);
      for (let s = 0; s < 2; s++) {
        particles.push({
          x: proj.x + rand(-8, 8), y: proj.y - 30 + rand(-8, 8),
          vx: rand(-1, 1), vy: rand(0, 3),
          g: 0.1, life: 1, decay: 0.04,
          size: rand(2, 4),
          color: ['#b14cff','#00e5ff','#ff6bb0'][s % 3],
        });
      }
    }
    // Check for collisions with entities in same lane
    for (const e of entities) {
      if (!e.alive) continue;
      const laneDiff = Math.abs(e.lane - t.lane);
      const depthDiff = Math.abs(e.depth - t.depth);
      if (laneDiff < 0.45 && depthDiff < 1.5) {
        // HIT
        handleFiredTubeHit(t, e);
        t.alive = false;
        break;
      }
    }
    // Despawn if went too far
    if (t.depth > TRACK.MAX_DEPTH - 2) {
      t.alive = false;
    }
  }
}

// Handle what happens when a fired tube hits an entity
function handleFiredTubeHit(t, e) {
  const def = ENTITY_DEFS[e.type];
  if (!def) return;
  const hitX = project(t.lane, t.depth).x;
  const hitY = project(t.lane, t.depth).y - 40;

  if (def.kind === 'pickup') {
    // Pickup blast: chip collected as multiplier blast
    if (e.type.startsWith('chip')) {
      const value = def.value || 0.1;
      const blastBonus = value * 2;  // double-value collection
      game.multiplier += blastBonus;
      spawnToast(e, `BLAST +${blastBonus.toFixed(2)}×`, 'combo');
      sfx.bigPickup();
      updateMultiplierUI(); updatePotentialUI();
    } else if (e.type === 'inflatableTube') {
      // Tube collects a tube — just adds it back
      if (game.tubeStack < 3) {
        game.tubeStack += 1;
        updateTubeStackUI();
      }
      sfx.invincibleGet();
    } else if (e.type === 'diamond') {
      game.diamondActive = 7.0;
      sfx.diamondGet();
    }
    e.alive = false;
  } else {
    // Obstacle destroyed — explosive fling
    e.alive = false;
    if (e.type === 'orca') {
      // Big orca kill: massive flash + bonus
      game.multiplier += 0.5;
      spawnToast(e, 'ORCA SLAIN!  +0.50×', 'big');
      flashScreen(0.85, 'rgba(255, 50, 80, 0.7)');
      game.shakeAmount = 1.8;
      sfx.orcaGetcha();
      // CRANKED: Orca flies WAY off — high speed, fast spin, long life
      const dir = Math.random() < 0.5 ? -1 : 1;
      const orcaPos = project(e.lane, e.depth);
      flyOffs.push({
        imgKey: 'orcaTailRight',
        x: orcaPos.x, y: orcaPos.y,
        vx: dir * 32, vy: -36,
        rot: 0, vrot: dir * 0.9,  // very fast spin
        size: def.size * orcaPos.scale * 100, scale: 1.8,
        life: 2.6, maxLife: 2.6,  // stays on screen longer
      });
      // Add big debris cloud at orca death
      for (let i = 0; i < 30; i++) {
        const a = Math.random() * Math.PI * 2;
        particles.push({
          x: orcaPos.x, y: orcaPos.y - 40,
          vx: Math.cos(a) * rand(8, 18) + dir * 4,
          vy: Math.sin(a) * rand(6, 14) - 10,
          g: 0.32, life: 1, decay: 0.014,
          size: rand(4, 8),
          color: ['#ff2d8e','#ff6bb0','#ffd24d','#fff','#b14cff'][i % 5],
        });
      }
      updateMultiplierUI(); updatePotentialUI();
    } else {
      // Standard obstacle: smaller bonus, explosive fling
      game.multiplier += 0.10;
      spawnToast(e, 'SMASHED!', 'combo');
      flashScreen(0.35, 'rgba(180, 100, 255, 0.5)');
      sfx.bounce();
      flingItem(e, def);
      updateMultiplierUI(); updatePotentialUI();
    }
  }

  // Tube fragments / explosion at impact point
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * Math.PI * 2;
    particles.push({
      x: hitX, y: hitY,
      vx: Math.cos(a) * rand(5, 12),
      vy: Math.sin(a) * rand(4, 10) - 4,
      g: 0.22, life: 1, decay: 0.020,
      size: rand(3, 7),
      color: ['#b14cff','#ff6bb0','#00e5ff','#ffd24d','#fff'][i % 5],
    });
  }
}

function renderEntities() {
  // === DIAMOND TRACTOR BEAMS (drawn first, under the items) ===
  if (game.diamondActive > 0) {
    const duckyP = project(game.duckyLanePosSmooth, DUCKY_DEPTH);
    const duckyTrough = troughOffsetAtLane(game.duckyLanePosSmooth, duckyP.halfW);
    const duckyX = duckyP.x;
    const duckyY = duckyP.y - duckyTrough * 0.4 - 60 - DUCKY_Y_LIFT;
    for (const e of entities) {
      if (!e.alive || !e.magnetized) continue;
      if (!e.type.startsWith('chip')) continue;
      const p = project(e.lane, e.depth);
      const trough = troughOffsetAtLane(e.lane, p.halfW);
      const ex = p.x;
      const ey = p.y - trough * 0.4 - 30;
      // Beam alpha pulses
      const pulse = 0.4 + 0.3 * Math.sin(performance.now() * 0.012 + e.bob);
      ctx.save();
      ctx.strokeStyle = `rgba(220, 150, 255, ${pulse})`;
      ctx.lineWidth = 2;
      ctx.shadowColor = 'rgba(220, 150, 255, 0.8)';
      ctx.shadowBlur = 10;
      // Wiggle the beam with a slight sine curve
      ctx.beginPath();
      const steps = 6;
      for (let i = 0; i <= steps; i++) {
        const tt = i / steps;
        const lx = lerp(duckyX, ex, tt);
        const ly = lerp(duckyY, ey, tt);
        const offset = Math.sin(performance.now() * 0.008 + tt * 6) * 4 * (1 - Math.abs(tt - 0.5) * 2);
        if (i === 0) ctx.moveTo(lx, ly);
        else ctx.lineTo(lx + offset, ly);
      }
      ctx.stroke();
      ctx.restore();
    }
  }

  const sorted = entities.slice().sort((a, b) => b.depth - a.depth);
  for (const e of sorted) {
    if (!e.alive) continue;
    if (e.depth < 0.1 || e.depth > TRACK.MAX_DEPTH) continue;
    const def = ENTITY_DEFS[e.type];
    if (!def) continue;
    const p = project(e.lane, e.depth);
    const trough = troughOffsetAtLane(e.lane, p.halfW);
    const bobY = def.kind === 'pickup' ? Math.sin(e.bob) * 5 : Math.sin(e.bob * 0.6) * 3;
    const screenX = p.x;
    // floatHeight raises the chip above the slide surface (only collectable mid-jump at that height)
    const floatPx = (e.floatHeight || 0) * p.scale;
    const screenY = p.y - trough * 0.4 + bobY - floatPx;
    const size = def.size * p.scale * 100;

    drawItemShadow(p.x, p.y - trough * 0.4, size, p.scale);

    if (e.type === 'orca') {
      drawOrca(e, screenX, screenY - size * 0.4, size, p.scale);
    } else if (e.type === 'beachBall') {
      drawBeachBall(e, screenX, screenY - size * 0.5, size);
    } else if (e.type === 'boostPad') {
      drawBoostPad(e, screenX, screenY, size, p.scale);
    } else if (def.kind === 'pickup') {
      drawPickup(e, def, screenX, screenY - size * 0.5, size);
    } else {
      drawObstacle(e, def, screenX, screenY - size * 0.5, size);
    }

    if (e.type === 'dice' && e.jumpIndicatorAlpha > 0.05 && e.depth < 10) {
      const laneDiff = Math.abs(e.lane - game.duckyLanePosSmooth);
      if (laneDiff < 0.4) {
        const stackH = e.stackHeight || 1;
        const indicatorY = screenY - size * 1.5 - (stackH - 1) * size * 1.4;
        if (stackH === 1) {
          drawJumpIndicator(screenX, indicatorY, p.scale, e.jumpIndicatorAlpha);
        } else if (stackH === 2) {
          drawDoubleJumpIndicator(screenX, indicatorY, p.scale, e.jumpIndicatorAlpha);
        } else {
          drawDodgeIndicator(screenX, indicatorY, p.scale, e.jumpIndicatorAlpha);
        }
      }
    }
  }

  for (const f of flyOffs) {
    const img = IMG[f.imgKey];
    if (!img) continue;
    ctx.save();
    ctx.translate(f.x, f.y);
    ctx.rotate(f.rot);
    ctx.globalAlpha = clamp(f.life / f.maxLife, 0, 1);
    const s = f.size * f.scale;
    ctx.drawImage(img, -s, -s, s * 2, s * 2);
    ctx.restore();
  }
  ctx.globalAlpha = 1;

  // === FIRED TUBES (projectiles) ===
  for (const t of firedTubes) {
    if (!t.alive) continue;
    if (t.depth < 0.5 || t.depth > TRACK.MAX_DEPTH) continue;
    const p = project(t.lane, t.depth);
    const trough = troughOffsetAtLane(t.lane, p.halfW);
    const tubeSize = 130 * p.scale;
    ctx.save();
    ctx.translate(p.x, p.y - trough * 0.4 - 30);
    ctx.rotate(t.spin);
    // Big glow + motion-trail effect
    ctx.shadowColor = 'rgba(180, 100, 255, 1)';
    ctx.shadowBlur = 40;
    // Draw 3 ghost copies for motion blur
    for (let g = 2; g >= 0; g--) {
      ctx.globalAlpha = (g === 0) ? 1 : 0.35 / (g + 1);
      const offY = g * 6;
      ctx.drawImage(IMG.inflatableTube, -tubeSize + offY * 0.3, -tubeSize * 0.7 + offY, tubeSize * 2, tubeSize * 1.4);
    }
    ctx.restore();
  }
  ctx.globalAlpha = 1;
}

function drawItemShadow(x, y, size, scale) {
  ctx.save();
  ctx.globalAlpha = 0.32 * scale;
  ctx.fillStyle = '#000';
  ctx.beginPath();
  ctx.ellipse(x, y + 4, size * 0.55, size * 0.18, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawPickup(e, def, x, y, size) {
  const img = IMG[def.img];
  if (!img) return;
  const isFloating = (e.floatHeight || 0) > 0;
  ctx.save();
  ctx.translate(x, y);
  if (e.type.startsWith('chip')) ctx.rotate(e.spin * 0.4);
  else if (e.type === 'diamond') ctx.rotate(Math.sin(e.spin) * 0.2);
  else if (e.type === 'inflatableTube') ctx.rotate(Math.sin(e.spin * 0.5) * 0.15);
  ctx.shadowColor = e.type === 'diamond' ? 'rgba(220, 150, 255, 0.95)' :
                    e.type === 'inflatableTube' ? 'rgba(180, 100, 255, 0.9)' :
                    e.type === 'chip75' ? 'rgba(255, 220, 100, 0.95)' :
                    e.type === 'chip35' ? 'rgba(255, 120, 200, 0.8)' :
                    e.type === 'chip25' ? 'rgba(180, 130, 255, 0.7)' :
                    'rgba(140, 220, 255, 0.55)';
  // Floating chips get extra glow to advertise "bounce to grab me"
  ctx.shadowBlur = isFloating ? 40 : 22;
  ctx.drawImage(img, -size, -size, size * 2, size * 2);
  // Floating items get a pulsing sparkle ring underneath as a hint
  if (isFloating) {
    const pulse = 0.6 + 0.4 * Math.sin(performance.now() * 0.005 + e.bob);
    ctx.strokeStyle = `rgba(255, 220, 100, ${0.45 * pulse})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, size * 1.15, 0, Math.PI * 2);
    ctx.stroke();
    // Subtle "reach me" arrows pointing up
    ctx.fillStyle = `rgba(255, 220, 100, ${0.65 * pulse})`;
    ctx.beginPath();
    ctx.moveTo(0, size * 1.5);
    ctx.lineTo(-size * 0.18, size * 1.8);
    ctx.lineTo(size * 0.18, size * 1.8);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

// === BOOST PAD — procedural F-Zero style ===
// A flat oval pad on the slide with animated chevron arrows pointing forward.
// Pulses bright magenta + cyan. Sits flat in the slide trough.
function drawBoostPad(e, x, y, size, scale) {
  const t = performance.now() * 0.001;
  ctx.save();
  ctx.translate(x, y);

  // === BASE GLOW HALO ===
  const glowGrad = ctx.createRadialGradient(0, 0, 0, 0, 0, size * 1.6);
  glowGrad.addColorStop(0, 'rgba(255, 100, 200, 0.55)');
  glowGrad.addColorStop(0.5, 'rgba(255, 100, 200, 0.20)');
  glowGrad.addColorStop(1, 'rgba(255, 100, 200, 0)');
  ctx.fillStyle = glowGrad;
  ctx.fillRect(-size * 1.6, -size * 1.2, size * 3.2, size * 2.4);

  // === FLAT PAD BASE (ellipse on the slide) ===
  ctx.save();
  // Magenta+cyan pad
  ctx.shadowColor = 'rgba(255, 45, 142, 1)';
  ctx.shadowBlur = 24;
  ctx.fillStyle = 'rgba(30, 5, 50, 0.85)';
  ctx.beginPath();
  ctx.ellipse(0, 0, size * 1.05, size * 0.42, 0, 0, Math.PI * 2);
  ctx.fill();
  // Border ring
  ctx.strokeStyle = 'rgba(255, 65, 175, 1)';
  ctx.lineWidth = 4 * scale;
  ctx.stroke();
  ctx.restore();

  // === ANIMATED CHEVRONS — point forward (upward on screen) ===
  // 3 chevrons stacked, each pulsing/flowing forward over time
  ctx.save();
  for (let i = 0; i < 3; i++) {
    const phase = (t * 2.5 - i * 0.33) % 1;  // 0 → 1 cycle
    const yOffset = -size * 0.3 + phase * size * 0.8;  // moves from front to back
    const alpha = Math.sin(phase * Math.PI);  // fades in/out
    const colorIdx = i % 2;
    const color = colorIdx === 0 ? 'rgba(255, 230, 100, ' : 'rgba(0, 229, 255, ';
    ctx.strokeStyle = color + alpha + ')';
    ctx.shadowColor = colorIdx === 0 ? 'rgba(255, 230, 100, 1)' : 'rgba(0, 229, 255, 1)';
    ctx.shadowBlur = 12;
    ctx.lineWidth = 6 * scale;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    // Chevron: two diagonal lines forming an arrow pointing up
    const chevW = size * 0.55;
    const chevH = size * 0.18;
    ctx.beginPath();
    ctx.moveTo(-chevW, yOffset + chevH);
    ctx.lineTo(0, yOffset - chevH);
    ctx.lineTo(chevW, yOffset + chevH);
    ctx.stroke();
  }
  ctx.restore();

  // === LABEL TEXT ===
  ctx.save();
  ctx.shadowColor = 'rgba(255, 220, 100, 1)';
  ctx.shadowBlur = 10;
  ctx.fillStyle = 'rgba(255, 230, 130, 0.95)';
  ctx.font = `900 ${Math.floor(14 * scale)}px Orbitron, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('BOOST', 0, size * 0.55);
  ctx.restore();

  ctx.restore();
}

function drawObstacle(e, def, x, y, size) {
  const img = IMG[def.img];
  if (!img) return;
  if (e.type === 'dice') {
    // Draw stacked dice from bottom up
    const stackH = e.stackHeight || 1;
    const stackSpacing = size * 1.4;  // vertical spacing between dice in a stack
    for (let i = 0; i < stackH; i++) {
      ctx.save();
      // Each successive dice is higher up
      const stackY = y - i * stackSpacing;
      ctx.translate(x, stackY);
      // Each dice rotates slightly differently for visual interest
      ctx.rotate(Math.sin(e.spin + i * 0.7) * 0.18);
      // Top dice glows brighter (signaling threat level)
      const glowIntensity = i === stackH - 1 ? 0.9 : 0.6;
      ctx.shadowColor = `rgba(0, 150, 255, ${glowIntensity})`;
      ctx.shadowBlur = 18 + i * 4;
      ctx.drawImage(img, -size, -size, size * 2, size * 2);
      ctx.restore();
    }
    return;
  }
  ctx.save();
  ctx.translate(x, y);
  if (e.type === 'sunglasses') {
    ctx.rotate(Math.sin(e.spin * 0.7) * 0.1);
    ctx.shadowColor = 'rgba(255, 255, 255, 0.5)';
  } else if (e.type === 'martini') {
    ctx.rotate(Math.sin(e.spin) * 0.08);
    ctx.shadowColor = 'rgba(255, 150, 230, 0.7)';
  } else {
    ctx.shadowColor = 'rgba(255, 100, 200, 0.6)';
  }
  ctx.shadowBlur = 18;
  ctx.drawImage(img, -size, -size, size * 2, size * 2);
  ctx.restore();
}

function drawBeachBall(e, x, y, size) {
  const img = IMG.beachBall;
  if (!img) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(e.spin * 1.2);
  ctx.shadowColor = 'rgba(255, 180, 100, 0.7)';
  ctx.shadowBlur = 16;
  ctx.drawImage(img, -size, -size, size * 2, size * 2);
  ctx.restore();
}

function drawOrca(e, x, y, size, scale) {
  const useRight = (e.orcaTailFlip % 0.5) < 0.25;
  const img = useRight ? IMG.orcaTailRight : IMG.orcaTailLeft;
  if (!img) return;
  ctx.save();
  ctx.translate(x, y);
  // Apply leap offset (visual jump up)
  const leapOffset = e.orcaLeapY * size * 0.4;
  ctx.translate(0, leapOffset);
  const bob = Math.sin(e.bob * 1.5) * size * 0.04;
  ctx.translate(0, bob);
  ctx.shadowColor = 'rgba(255, 50, 80, 0.85)';
  ctx.shadowBlur = 30;
  const s = size * 1.25;
  ctx.drawImage(img, -s, -s, s * 2, s * 2);
  ctx.restore();

  // Warning ring when close
  if (e.depth < 12) {
    const alpha = (1 - e.depth / 12) * 0.5;
    ctx.save();
    ctx.translate(x, y);
    ctx.strokeStyle = `rgba(255, 50, 80, ${alpha})`;
    ctx.lineWidth = 4 * scale;
    const pulse = 1 + Math.sin(performance.now() * 0.01) * 0.1;
    ctx.beginPath();
    ctx.arc(0, 0, size * 1.5 * pulse, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // === LANE-DODGE TELEGRAPH ===
  // When orca is close, show a "DODGE!" warning above him.
  // This tells the player they MUST be in a different lane when he arrives.
  if (e.depth < 18 && e.depth > 0.5) {
    ctx.save();
    const telegraphY = y - leapOffset - size * 1.8;
    const alpha = clamp((18 - e.depth) / 10, 0.4, 1);
    ctx.globalAlpha = alpha;
    ctx.translate(x, telegraphY);
    const pulse = 1 + Math.sin(performance.now() * 0.014) * 0.18;
    ctx.scale(pulse, pulse);
    ctx.font = `900 ${22 * scale}px Orbitron, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = 'rgba(255, 50, 80, 1)';
    ctx.shadowBlur = 16;
    ctx.fillStyle = '#ff5050';
    ctx.fillText('DODGE!', 0, 0);
    // Left+right arrows showing escape options
    ctx.beginPath();
    ctx.moveTo(-26 * scale, 0);
    ctx.lineTo(-14 * scale, -8 * scale);
    ctx.lineTo(-14 * scale, 8 * scale);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(26 * scale, 0);
    ctx.lineTo(14 * scale, -8 * scale);
    ctx.lineTo(14 * scale, 8 * scale);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}

function drawDoubleJumpIndicator(x, y, scale, alpha) {
  ctx.save();
  const pulse = 1 + Math.sin(performance.now() * 0.012) * 0.18;
  ctx.translate(x, y);
  ctx.scale(pulse, pulse);
  ctx.globalAlpha = alpha;
  ctx.font = `900 ${26 * scale}px Orbitron, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(255, 100, 200, 1)';
  ctx.shadowBlur = 16;
  ctx.fillStyle = '#ff6bb0';
  ctx.fillText('JUMP × 2', 0, 0);
  // Double up-arrow
  ctx.beginPath();
  ctx.moveTo(0, 14 * scale);
  ctx.lineTo(-8 * scale, 22 * scale);
  ctx.lineTo(8 * scale, 22 * scale);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(0, 22 * scale);
  ctx.lineTo(-8 * scale, 30 * scale);
  ctx.lineTo(8 * scale, 30 * scale);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawDodgeIndicator(x, y, scale, alpha) {
  ctx.save();
  const pulse = 1 + Math.sin(performance.now() * 0.012) * 0.15;
  ctx.translate(x, y);
  ctx.scale(pulse, pulse);
  ctx.globalAlpha = alpha;
  ctx.font = `900 ${30 * scale}px Orbitron, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(255, 80, 80, 1)';
  ctx.shadowBlur = 16;
  ctx.fillStyle = '#ff5050';
  ctx.fillText('DODGE!', 0, 0);
  // Left+right arrows
  ctx.beginPath();
  ctx.moveTo(-24 * scale, 0);
  ctx.lineTo(-14 * scale, -8 * scale);
  ctx.lineTo(-14 * scale, 8 * scale);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(24 * scale, 0);
  ctx.lineTo(14 * scale, -8 * scale);
  ctx.lineTo(14 * scale, 8 * scale);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawJumpIndicator(x, y, scale, alpha) {
  ctx.save();
  const pulse = 1 + Math.sin(performance.now() * 0.012) * 0.15;
  ctx.translate(x, y);
  ctx.scale(pulse, pulse);
  ctx.globalAlpha = alpha;
  ctx.font = `900 ${30 * scale}px Orbitron, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(255, 220, 50, 1)';
  ctx.shadowBlur = 16;
  ctx.fillStyle = '#ffe04d';
  ctx.fillText('JUMP!', 0, 0);
  ctx.beginPath();
  ctx.moveTo(0, 16 * scale);
  ctx.lineTo(-10 * scale, 24 * scale);
  ctx.lineTo(10 * scale, 24 * scale);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

// ============================================================
// COLLISIONS
// ============================================================
const DUCKY_DEPTH = 1.8;
const DUCKY_Y_LIFT = 70;  // pixels upward to position Ducky higher in the frame (Mario Kart style)

// === DOUBLE CHERRY clone helpers ===
// Compute the actual lane positions of clones. Each clone has a preferred side
// (laneOffset -1 = prefers left of main, +1 = prefers right of main). It tries to
// occupy the adjacent lane on its preferred side. If main is at an edge and that
// adjacent slot doesn't exist, the clone WRAPS to the other available slot so it
// always stays visible and contributes to gameplay.
function computeClonePositions() {
  const out = [];
  const mainLane = game.duckyLanePos;
  const mainSlot = Math.round(mainLane / 0.66);  // -1, 0, or +1
  const availableSlots = [-1, 0, 1].filter(s => s !== mainSlot);

  const takenSlots = new Set();
  for (let i = 0; i < game.clones.length; i++) {
    const c = game.clones[i];
    // Preferred slot = main's slot + clone's lane offset, clamped to valid slot range
    let preferredSlot = mainSlot + c.laneOffset;
    if (preferredSlot < -1) preferredSlot = -1;
    if (preferredSlot > 1) preferredSlot = 1;
    // If preferred is on main's slot OR already taken by another clone,
    // fall back to the first open available slot.
    if (preferredSlot === mainSlot || takenSlots.has(preferredSlot)) {
      // Find the closest open slot to main
      const open = availableSlots
        .filter(s => !takenSlots.has(s))
        .sort((a, b) => Math.abs(a - mainSlot) - Math.abs(b - mainSlot))[0];
      if (open !== undefined) preferredSlot = open;
    }
    takenSlots.add(preferredSlot);
    out.push({
      lane: preferredSlot * 0.66,
      originalOffset: c.laneOffset,
      cloneIndex: i,
    });
  }
  return out;
}

// When a clone gets hit by a damaging obstacle, remove it from the clones array
// with a satisfying visual flourish (debris cloud + flash).
function popClone(cloneIndex, hitEntity, hitDef) {
  if (cloneIndex < 0 || cloneIndex >= game.clones.length) return;
  const clonePos = computeClonePositions()[cloneIndex];
  if (!clonePos) return;
  // Remove the clone from the array
  game.clones.splice(cloneIndex, 1);
  // Visual: red poof + Ducky-shaped flyOff falling away
  const projected = project(clonePos.lane, DUCKY_DEPTH);
  // Fling the obstacle off too (it shattered the clone)
  if (hitDef) flingItem(hitEntity, hitDef);
  // Cherry-red explosion at clone position
  for (let i = 0; i < 26; i++) {
    const a = Math.random() * Math.PI * 2;
    particles.push({
      x: projected.x,
      y: projected.y - 50,
      vx: Math.cos(a) * rand(5, 12),
      vy: Math.sin(a) * rand(4, 9) - 5,
      g: 0.25, life: 1, decay: 0.020,
      size: rand(3, 7),
      color: ['#ff2d50','#ff6080','#ffd24d','#fff','#40d030'][i % 5],
    });
  }
  // "Phantom Ducky" flyOff — looks like the clone fell off the slide
  const dir = clonePos.originalOffset > 0 ? 1 : -1;
  flyOffs.push({
    imgKey: 'duckyBack',
    x: projected.x,
    y: projected.y - 60,
    vx: dir * 12 + rand(-2, 2),
    vy: -16 - Math.random() * 4,
    rot: 0, vrot: dir * 0.4,
    size: 90, scale: 1,
    life: 1.6, maxLife: 1.6,
  });
  spawnToast({ lane: clonePos.lane, depth: DUCKY_DEPTH }, '★ CLONE DOWN', 'near');
  // SFX — soft poof + small splash
  tone({ freq: 400, freqEnd: 100, type: 'triangle', dur: 0.25, gain: 0.14 });
  noise({ dur: 0.20, gain: 0.10, filter: 1200 });
  flashScreen(0.35, 'rgba(255, 50, 80, 0.45)');
  game.shakeAmount = Math.max(game.shakeAmount, 0.5);
  // Update HUD
  updateClonesUI();
}

// === ORCA DEVOURS A CLONE ===
// Big dramatic clone-eaten visual. Other duckies continue playing.
function orcaDevourClone(cloneIndex, orca) {
  if (cloneIndex < 0 || cloneIndex >= game.clones.length) return;
  const clonePos = computeClonePositions()[cloneIndex];
  if (!clonePos) return;
  game.clones.splice(cloneIndex, 1);
  const projected = project(clonePos.lane, DUCKY_DEPTH);
  // Bigger explosion — orca chomp
  for (let i = 0; i < 50; i++) {
    const a = Math.random() * Math.PI * 2;
    particles.push({
      x: projected.x,
      y: projected.y - 50,
      vx: Math.cos(a) * rand(6, 16),
      vy: Math.sin(a) * rand(6, 14) - 6,
      g: 0.30, life: 1, decay: rand(0.015, 0.025),
      size: rand(3, 8),
      color: ['#ff2d50','#ff6080','#00e5ff','#fff','#1a3a4a'][i % 5],
    });
  }
  // DRAMATIC spin-off — the devoured ducky flies HIGH and spins
  const dir = clonePos.originalOffset > 0 ? 1 : -1;
  flyOffs.push({
    imgKey: 'duckyBack',
    x: projected.x,
    y: projected.y - 60,
    vx: dir * 18 + rand(-3, 3),
    vy: -28 - Math.random() * 6,
    rot: 0, vrot: dir * 0.7,
    size: 110, scale: 1,
    life: 2.2, maxLife: 2.2,
  });
  spawnToast({ lane: clonePos.lane, depth: DUCKY_DEPTH }, '★ CHOMP! CLONE DOWN', 'big');
  // Orca chomp SFX — abbreviated version of the full orcaGetcha
  noise({ dur: 0.35, gain: 0.22, filter: 500 });
  tone({ freq: 110, freqEnd: 55, type: 'sawtooth', dur: 0.35, gain: 0.14 });
  tone({ freq: 70, freqEnd: 35, type: 'square', dur: 0.30, gain: 0.10, delay: 0.10 });
  flashScreen(0.6, 'rgba(255, 30, 60, 0.55)');
  game.shakeAmount = Math.max(game.shakeAmount, 1.0);
  updateClonesUI();
}

// === ORCA DEVOURS THE MAIN DUCKY ===
// Main gets eaten but a surviving clone gets promoted to be the new main.
// The visual: dramatic spin-off in current lane, then main "respawns" as a clone in a different lane.
function orcaDevourMain(orca) {
  if (game.clones.length === 0) return;  // shouldn't happen — caller checks
  const projected = project(game.duckyLanePosSmooth, DUCKY_DEPTH);
  // Bigger explosion + main fly-off
  for (let i = 0; i < 60; i++) {
    const a = Math.random() * Math.PI * 2;
    particles.push({
      x: projected.x,
      y: projected.y - 50,
      vx: Math.cos(a) * rand(7, 18),
      vy: Math.sin(a) * rand(6, 14) - 6,
      g: 0.30, life: 1, decay: rand(0.015, 0.025),
      size: rand(3, 9),
      color: ['#ffd24d','#ff2d50','#00e5ff','#fff','#1a3a4a'][i % 5],
    });
  }
  // Main flies off — bigger, more dramatic since this is "you"
  const dir = game.duckyLanePosSmooth > 0 ? -1 : 1;  // fly opposite of current lane
  flyOffs.push({
    imgKey: 'duckyBack',
    x: projected.x,
    y: projected.y - 60,
    vx: dir * 18 + rand(-3, 3),
    vy: -30 - Math.random() * 6,
    rot: 0, vrot: dir * 0.75,
    size: 140, scale: 1,
    life: 2.4, maxLife: 2.4,
  });
  // === PROMOTE A CLONE TO MAIN ===
  // Take the first clone, move main's position to that clone's lane, remove that clone slot.
  const promotedClone = game.clones.shift();
  const clonePositions = computeClonePositions();  // recompute after shift — these are remaining
  // Compute the lane the promoted clone WAS in (use its original offset from where main USED to be)
  const promotedLane = clamp(game.duckyLanePosSmooth + promotedClone.laneOffset * 0.66, -0.66, 0.66);
  // Move main to the promoted clone's lane
  game.duckyLanePos = Math.round(promotedLane / 0.66) * 0.66;  // snap to lane
  game.duckyLanePosSmooth = promotedLane;
  // Remaining clones: keep their lane offsets the same relative to the NEW main.
  // Recompute their offsets so they sit in their actual current lanes relative to new main.
  // Actually simpler: their physical positions should stay where they were, so recompute offset.
  // The remaining clones array's laneOffsets are still relative to OLD main. New main is at promotedClone's spot.
  // Offset shift: new clone offsets = old offset - promotedClone.laneOffset
  for (const c of game.clones) {
    c.laneOffset = c.laneOffset - promotedClone.laneOffset;
  }
  // Brief invuln so promotion doesn't cascade into another instant death
  game.invuln = 0.6;
  spawnToast({ lane: game.duckyLanePosSmooth, depth: DUCKY_DEPTH }, '★ CHOMP! MAIN DOWN  CLONE PROMOTED', 'big');
  // Full orca chomp SFX (this is more catastrophic — main lost)
  noise({ dur: 0.55, gain: 0.30, filter: 400 });
  tone({ freq: 130, freqEnd: 50, type: 'sawtooth', dur: 0.5, gain: 0.18 });
  tone({ freq: 85, freqEnd: 30, type: 'square', dur: 0.45, gain: 0.13, delay: 0.18 });
  flashScreen(0.75, 'rgba(255, 30, 60, 0.65)');
  game.shakeAmount = Math.max(game.shakeAmount, 1.3);
  updateClonesUI();
}

function updateClonesUI() {
  // Posse indicator: bottom-left "POSSE ×N" badge
  const el = document.getElementById('posseIndicator');
  if (!el) return;
  const total = 1 + game.clones.length;
  if (total <= 1) {
    el.style.display = 'none';
  } else {
    el.style.display = 'block';
    el.textContent = `POSSE × ${total}`;
  }
}

// === DAMAGE MAIN — non-fatal hit handler when clones exist ===
// When main gets hit by a damaging obstacle (dice, etc.) AND there are clones,
// the formerly-main duck dies dramatically (debris + flyoff) and a surviving
// clone is promoted to be the new main. Game continues.
// Returns true if a clone was successfully promoted, false if no clones (caller must crash).
function damageMain(e, def, hitLabel) {
  if (game.clones.length === 0) return false;
  const projected = project(game.duckyLanePosSmooth, DUCKY_DEPTH);
  // Smaller explosion than orca (this is a dice hit, not a chomp)
  for (let i = 0; i < 40; i++) {
    const a = Math.random() * Math.PI * 2;
    particles.push({
      x: projected.x,
      y: projected.y - 50,
      vx: Math.cos(a) * rand(5, 14),
      vy: Math.sin(a) * rand(5, 12) - 5,
      g: 0.30, life: 1, decay: rand(0.018, 0.028),
      size: rand(3, 7),
      color: ['#ffd24d','#ff2d50','#00e5ff','#fff','#b14cff'][i % 5],
    });
  }
  // Main flies off — smaller arc than orca chomp
  const dir = game.duckyLanePosSmooth > 0 ? -1 : 1;
  flyOffs.push({
    imgKey: 'duckyBack',
    x: projected.x,
    y: projected.y - 60,
    vx: dir * 14 + rand(-3, 3),
    vy: -24 - Math.random() * 5,
    rot: 0, vrot: dir * 0.65,
    size: 130, scale: 1,
    life: 2.0, maxLife: 2.0,
  });
  // Also fling the obstacle that hit
  flingItem(e, def);
  // === PROMOTE A CLONE TO MAIN ===
  const promotedClone = game.clones.shift();
  const promotedLane = clamp(game.duckyLanePosSmooth + promotedClone.laneOffset * 0.66, -0.66, 0.66);
  game.duckyLanePos = Math.round(promotedLane / 0.66) * 0.66;
  game.duckyLanePosSmooth = promotedLane;
  for (const c of game.clones) {
    c.laneOffset = c.laneOffset - promotedClone.laneOffset;
  }
  // Brief invuln so promotion doesn't cascade
  game.invuln = 0.6;
  const label = hitLabel || '★ HIT! MAIN DOWN  CLONE PROMOTED';
  spawnToast({ lane: game.duckyLanePosSmooth, depth: DUCKY_DEPTH }, label, 'big');
  // Impact SFX — not the catastrophic orca chomp, but a meaningful thud
  sfx.crash && sfx.crash();
  tone({ freq: 180, freqEnd: 60, type: 'sawtooth', dur: 0.4, gain: 0.15 });
  tone({ freq: 90, freqEnd: 40, type: 'sine', dur: 0.35, gain: 0.15, delay: 0.05 });
  noise({ dur: 0.30, gain: 0.18, filter: 800 });
  flashScreen(0.55, 'rgba(255, 100, 100, 0.55)');
  game.shakeAmount = Math.max(game.shakeAmount, 1.0);
  updateClonesUI();
  return true;
}

function checkCollisions() {
  // Widened depth range so at high boost speeds (entities can travel 2+ depth/frame),
  // they don't skip past the player undetected. The "hit window" is centered on
  // DUCKY_DEPTH (1.8) and is now wide enough to catch entities even in a single frame
  // at max speed.
  const hitDepthRange = 2.5;
  const hitLaneTolerance = 0.35;
  const nearLaneTolerance = 0.55;

  // === CLONE PRE-PASS ===
  // Each clone occupies a lane offset from main.  Compute their actual lane positions
  // by offsetting from main's snapped lane and clamping to slide bounds [-0.66, 0.66].
  // Then check each clone's collision with entities. Clones absorb damaging hits (dice/beachBall)
  // and auto-collect pickups in their lane. Orcas → fall through to main hit (apex threat).
  if (game.clones.length > 0) {
    const clonePositions = computeClonePositions();
    // Loop entities and check each against each clone position
    for (const e of entities) {
      if (!e.alive) continue;
      const depthDiff = Math.abs(e.depth - DUCKY_DEPTH);
      if (depthDiff > hitDepthRange) continue;
      const def = ENTITY_DEFS[e.type];
      if (!def) continue;
      // === ORCA ON CLONE — devour just that clone, keep playing if any ducky survives ===
      // Only the ducky in the orca's lane gets eaten. Others continue.
      // If main is the one in the orca's lane AND there are surviving clones, promote a clone to main.
      // If no duckies survive at all → real game over.
      if (e.type === 'orca') {
        const depthDiff2 = Math.abs(e.depth - DUCKY_DEPTH);
        if (depthDiff2 < hitDepthRange) {
          // Use SNAPPED duckyLanePos (the committed target lane) — not smoothed —
          // so a duck that's mid-transition between lanes isn't unfairly caught.
          const mainLaneDiff = Math.abs(e.lane - game.duckyLanePos);
          // Then check each clone
          let cloneHitIdx = -1;
          for (let ci = 0; ci < clonePositions.length; ci++) {
            const cp = clonePositions[ci];
            const cloneLaneDiff = Math.abs(e.lane - cp.lane);
            if (cloneLaneDiff < hitLaneTolerance) {
              cloneHitIdx = ci;
              break;
            }
          }
          if (mainLaneDiff < hitLaneTolerance) {
            // Main got hit. If there are clones left, promote one to main and devour main.
            if (game.clones.length > 0) {
              orcaDevourMain(e);
              e.alive = false;
              continue;
            }
            // No clones — real game over, fall through to main collision pass
          } else if (cloneHitIdx >= 0) {
            // A clone got eaten — game continues
            orcaDevourClone(cloneHitIdx, e);
            e.alive = false;
            continue;
          }
        }
        // Orca was in lane with no ducky → it passes harmlessly. Continue to next entity.
        continue;
      }
      // Skip dice mega-bounce / jump logic — only main can do tricks
      // For clones, dice in their lane is just "tube-eat or clone-pop"
      for (let ci = clonePositions.length - 1; ci >= 0; ci--) {
        const cp = clonePositions[ci];
        const laneDiff = Math.abs(e.lane - cp.lane);
        const cloneLaneTolerance = (def.effect === 'dark' || def.effect === 'drunk') ? 0.50 : hitLaneTolerance;
        if (laneDiff > cloneLaneTolerance) continue;

        // PICKUP — clone auto-collects (and triggers effects)
        if (def.kind === 'pickup') {
          // Floating chips: clone must be at jump-height too. Clones share main's jumpY.
          if (e.floatHeight && e.floatHeight > 0) {
            const heightMatch = Math.abs((-game.jumpY) - e.floatHeight) < 35;
            if (!heightMatch) continue;
          }
          e.alive = false;
          handlePickup(e, def);
          break;  // entity consumed, next entity
        }

        // OBSTACLE — clone absorbs hit
        // Dice: jumpable stacks pass over harmlessly when main is jumping (clones share jumpY)
        if (e.type === 'dice') {
          const stackH = e.stackHeight || 1;
          const airborne = game.jumpY < -30;
          // Clones use main's jump state — if main cleared it, all clones did
          if ((stackH === 1 && airborne) ||
              (stackH === 2 && airborne && game.didDoubleJump)) {
            continue;  // clone clears it just like main does
          }
          // Clone takes the hit — eats a tube first, then pops the clone
          if (game.tubeStack > 0) {
            e.alive = false;
            game.tubeStack -= 1;
            flingTopTubeWithObstacle(e, def);
            updateTubeStackUI();
            spawnToast(e, `SAVED! TUBE -1`, 'combo');
            sfx.bounce();
            flashScreen(0.4, 'rgba(180, 100, 255, 0.45)');
          } else {
            // Pop this clone
            popClone(ci, e, def);
            e.alive = false;
          }
          break;
        }
        // Beach ball — same logic (tube first, then clone pop)
        if (e.type === 'beachBall') {
          if (game.tubeStack > 0) {
            e.alive = false;
            game.tubeStack -= 1;
            flingTopTubeWithObstacle(e, def);
            updateTubeStackUI();
            spawnToast(e, `SAVED! TUBE -1`, 'combo');
            sfx.bounce();
            flashScreen(0.4, 'rgba(180, 100, 255, 0.45)');
          } else {
            popClone(ci, e, def);
            e.alive = false;
          }
          break;
        }
        // Sunglasses / Martini — clones trigger them too, no death
        if (def.effect === 'dark' || def.effect === 'drunk') {
          handleObstacle(e, def);
          break;
        }
      }
    }
  }

  for (const e of entities) {
    if (!e.alive) continue;
    const depthDiff = Math.abs(e.depth - DUCKY_DEPTH);
    if (depthDiff > hitDepthRange) continue;
    const def = ENTITY_DEFS[e.type];
    // Damaging obstacles use SNAPPED lane (the player's committed target) — fair collision.
    // Pickups + status effects use SMOOTHED lane (forgiving collection mid-tween).
    const isDamagingObstacle = def && (
      e.type === 'orca' || e.type === 'dice' || e.type === 'beachBall'
    );
    const playerLane = isDamagingObstacle ? game.duckyLanePos : game.duckyLanePosSmooth;
    const laneDiff = Math.abs(e.lane - playerLane);
    // Status-effect obstacles (sunglasses, martini) and Double Cherry get a wider catch radius
    // since you usually WANT to collect them.
    const myLaneTolerance = (def && (def.effect === 'dark' || def.effect === 'drunk' || def.effect === 'cherry')) ? 0.50 : hitLaneTolerance;

    if (laneDiff < myLaneTolerance) {
      // Dice: jump-clearing rules:
      //   - stack 1: single jump (jumpY < -30) clears it → bonus
      //   - stack 2: requires DOUBLE JUMP (didDoubleJump && airborne) → bigger bonus
      //   - stack 3: NEVER clearable by jumping — must lane-dodge or tank with a tube
      // BONUS — MEGA BOUNCE: if you're descending AND your jumpY matches the dice TOP height,
      //   you LAND on the dice and re-launch with a big mega-bounce.
      //   Heights: 1-stack top ~30px, 2-stack ~80px, 3-stack ~140px.
      //   Works on ANY stack — including 3-stack! Skilled players can chain mega-bounces.
      if (e.type === 'dice') {
        const stackH = e.stackHeight || 1;
        const airborne = game.jumpY < -30;

        // MEGA BOUNCE detection — descending, jumpY in the dice-top range
        if (game.jumping && game.jumpVel > 0) {  // descending
          // Calculate the "top of dice" Y range. jumpY is NEGATIVE when airborne.
          // 1-stack: top ~30px above surface (jumpY between -10 and -50 = landing zone)
          // 2-stack: top ~80px above (jumpY between -60 and -110)
          // 3-stack: top ~140px above (jumpY between -110 and -170)
          const stackTops = { 1: [-50, -10], 2: [-110, -60], 3: [-170, -110] };
          const range = stackTops[stackH];
          if (range && game.jumpY >= range[0] && game.jumpY <= range[1]) {
            if (!e.counted) {
              e.counted = true;
              e.alive = false;
              // MEGA BOUNCE — re-launch upward, scaled by stack height
              const bounceVels = { 1: -22, 2: -28, 3: -34 };
              const bounceBonuses = { 1: 0.30, 2: 0.50, 3: 1.00 };
              const bounceLabels = {
                1: '★ BOUNCE!  +0.30×',
                2: '★★ MEGA BOUNCE!  +0.50×',
                3: '★★★ TRIPLE TRICK!  +1.00×'
              };
              game.jumpVel = bounceVels[stackH];
              game.jumpTime = 0;          // reset spin timer for new arc
              game.didDoubleJump = false; // re-arm double-jump for chaining
              game.megaBounceForce = true; // forces Y-axis spin animation
              game.multiplier += bounceBonuses[stackH];
              spawnToast(e, bounceLabels[stackH], 'big');
              sfx.bigPickup();
              // Bigger flash for bigger bounces
              const flashAlpha = 0.35 + stackH * 0.15;
              flashScreen(flashAlpha, 'rgba(255, 220, 100, 0.55)');
              game.shakeAmount = Math.max(game.shakeAmount, 0.6 + stackH * 0.2);
              // Smash debris — dice gets pulverized
              flingItem(e, def);
              // Extra particle burst from impact
              const impactPos = project(e.lane, e.depth);
              for (let i = 0; i < 22; i++) {
                const a = Math.random() * Math.PI * 2;
                particles.push({
                  x: impactPos.x,
                  y: impactPos.y - 30,
                  vx: Math.cos(a) * rand(5, 12),
                  vy: Math.sin(a) * rand(4, 9) - 5,
                  g: 0.28, life: 1, decay: 0.020,
                  size: rand(3, 7),
                  color: ['#ffd24d','#ffae42','#00e5ff','#fff','#b14cff'][i % 5],
                });
              }
              updateMultiplierUI(); updatePotentialUI();
              continue;
            }
          }
        }

        // Normal jump-over clears for stack 1 + 2
        if (stackH === 1 && airborne) {
          if (!e.counted) {
            e.counted = true;
            game.multiplier += 0.10;
            spawnToast(e, 'JUMPED! +0.10×', 'combo');
            sfx.near();
            updateMultiplierUI(); updatePotentialUI();
          }
          continue;
        }
        if (stackH === 2 && airborne && game.didDoubleJump) {
          if (!e.counted) {
            e.counted = true;
            game.multiplier += 0.25;
            spawnToast(e, '★ DOUBLE JUMPED!  +0.25×', 'combo');
            sfx.bigPickup();
            flashScreen(0.3, 'rgba(255, 220, 100, 0.4)');
            updateMultiplierUI(); updatePotentialUI();
          }
          continue;
        }
        // 3-stack (or unjumped 2-stack with no double-jump) → fall through to normal collision
      }
      // Orca: he can't be jumped or ducked. If you're in his lane when he arrives, you're done.
      // The only escape is lane-dodging. (Visual: if player jumps, the orca leaps too — see updateEntities.)
      if (def.kind === 'pickup') {
        // Floating chip — must be at matching height (mid-jump) to collect.
        // floatHeight is in PIXELS above slide surface. jumpY is NEGATIVE when airborne.
        // Match if Ducky's -jumpY is within ±35px of the chip's float height.
        if (e.floatHeight && e.floatHeight > 0) {
          const heightMatch = Math.abs((-game.jumpY) - e.floatHeight) < 35;
          if (!heightMatch) continue;  // miss — Ducky too low or too high
        }
        e.alive = false;
        handlePickup(e, def);
      } else {
        // Orca: if it hits us, ALL tubes are wiped AND it's still game over
        if (e.type === 'orca') {
          if (game.tubeStack > 0) {
            flingAllTubes();
            game.tubeStack = 0;
            updateTubeStackUI();
          }
          handleObstacle(e, def);
        }
        // Damaging obstacles (dice, beachBall) — consume 1 tube if available
        else if ((def.effect === 'jumpover' || def.effect === 'bounce') && game.tubeStack > 0) {
          e.alive = false;
          game.tubeStack -= 1;
          flingTopTubeWithObstacle(e, def);
          updateTubeStackUI();
          spawnToast(e, `SAVED! TUBE -1  (${game.tubeStack}/3)`, 'combo');
          sfx.bounce();
          flashScreen(0.4, 'rgba(180, 100, 255, 0.45)');
        }
        // Status-effect obstacles (sunglasses, martini) — ALWAYS trigger their effect.
        // Boost shield does NOT eat these — they're "transformations" not damage.
        else if (def.effect === 'dark' || def.effect === 'drunk') {
          handleObstacle(e, def);
        }
        // Boost shield invulnerability (short window after boost) — for damaging obstacles only
        else if (game.invuln > 0) {
          e.alive = false;
          game.multiplier += 0.15;
          spawnToast(e, '+0.15× SHIELDED', 'near');
          sfx.near();
          updateMultiplierUI(); updatePotentialUI();
          flingItem(e, def);
        } else {
          handleObstacle(e, def);
        }
      }
    } else if (!e.counted && def.kind === 'obstacle' && laneDiff < nearLaneTolerance && e.depth < DUCKY_DEPTH + 0.3) {
      e.counted = true;
      if (e.type !== 'orca') {
        game.multiplier += 0.05;
        spawnToast(e, '+0.05× NEAR MISS', 'near');
        sfx.near();
        updateMultiplierUI(); updatePotentialUI();
      }
    }
  }

  // Diamond magnetism — pulls chips toward the NEAREST ducky (main or clone) with tractor beam effect
  if (game.diamondActive > 0) {
    // Collect all ducky lanes (main + clones)
    const allDuckyLanes = [game.duckyLanePosSmooth];
    if (game.clones.length > 0) {
      const clonePositions = computeClonePositions();
      for (const cp of clonePositions) {
        const smoothLane = (game.cloneSmoothLanes && game.cloneSmoothLanes[cp.cloneIndex] !== undefined)
          ? game.cloneSmoothLanes[cp.cloneIndex]
          : cp.lane;
        allDuckyLanes.push(smoothLane);
      }
    }
    for (const e of entities) {
      if (!e.alive) continue;
      if (!e.type.startsWith('chip')) continue;
      const depthDiff = e.depth - DUCKY_DEPTH;
      if (depthDiff < 12 && depthDiff > -1) {
        // Find the closest ducky lane and pull toward it
        let closestLane = allDuckyLanes[0];
        let closestDist = Math.abs(e.lane - closestLane);
        for (let i = 1; i < allDuckyLanes.length; i++) {
          const d = Math.abs(e.lane - allDuckyLanes[i]);
          if (d < closestDist) { closestDist = d; closestLane = allDuckyLanes[i]; }
        }
        const laneDelta = closestLane - e.lane;
        e.lane += laneDelta * 0.14;
        e.magnetized = true;
      } else {
        e.magnetized = false;
      }
    }
  }
}

function handlePickup(e, def) {
  if (def.effect === 'multiplier') {
    // Chip75 worth 2× during Night Mode
    let value = def.value;
    let nightBonus = false;
    if (game.nightMode > 0 && e.type === 'chip75') {
      value = def.value * 2;
      nightBonus = true;
    }
    game.multiplier += value;
    game.combo += 1;
    game.comboTimer = 2.5;
    if (game.combo > 0 && game.combo % 5 === 0) {
      const bonus = 0.3 + game.combo * 0.04;
      game.multiplier += bonus;
      spawnToast(e, `STREAK ×${game.combo}  +${bonus.toFixed(2)}×`, 'combo');
      sfx.bigPickup();
      flashScreen(0.4, 'rgba(255,107,176,0.5)');
    } else if (nightBonus) {
      spawnToast(e, `★ 2× NIGHT  +${value.toFixed(2)}×`, 'big');
      sfx.bigPickup();
      flashScreen(0.3, 'rgba(255, 220, 100, 0.4)');
    } else {
      spawnToast(e, `+${value.toFixed(2)}×`, 'pickup');
      sfx.pickup();
    }
    game.speed = Math.min(game.speed + 0.005, 5.5);
    spawnPickupParticles(e, nightBonus ? '#ffd24d' : '#ffd24d');
  } else if (def.effect === 'invincible') {
    if (game.tubeStack < 3) {
      game.tubeStack += 1;
      spawnToast(e, `TUBE +1  (${game.tubeStack}/3)`, 'big');
      sfx.invincibleGet();
      flashScreen(0.5, 'rgba(180, 100, 255, 0.5)');
      spawnPickupParticles(e, '#b14cff');
      updateTubeStackUI();
    } else {
      // Already at 3 tubes — convert to multiplier bonus
      const bonus = 0.5;
      game.multiplier += bonus;
      spawnToast(e, `MAX TUBES!  +${bonus.toFixed(2)}×`, 'big');
      sfx.bigPickup();
      flashScreen(0.5, 'rgba(255, 200, 100, 0.5)');
      spawnPickupParticles(e, '#ffd24d');
    }
  } else if (def.effect === 'diamond') {
    game.diamondActive = 7.0;
    spawnToast(e, 'DIAMOND MAGNET!', 'big');
    sfx.diamondGet();
    flashScreen(0.5, 'rgba(220, 150, 255, 0.5)');
    spawnPickupParticles(e, '#e0a4ff');
  } else if (def.effect === 'boostpad') {
    // F-Zero style: refill boost meter to full + small multiplier bonus
    game.boost = 1.0;
    game.multiplier += 0.10;
    game.invuln = 0.4;  // brief shield like activating boost
    spawnToast(e, '★ BOOST PAD!  +FULL BOOST', 'big');
    tone({ freq: 300, freqEnd: 1500, type: 'sawtooth', dur: 0.4, gain: 0.16 });
    tone({ freq: 600, freqEnd: 2400, type: 'square', dur: 0.3, gain: 0.10, delay: 0.05 });
    flashScreen(0.55, 'rgba(255, 100, 200, 0.55)');
    spawnPickupParticles(e, '#ff2d8e');
    spawnPickupParticles(e, '#00e5ff');
    updateBoostUI();
  } else if (def.effect === 'cherry') {
    // === DOUBLE CHERRY ===
    // Spawns a clone at a fixed lane offset from main. Up to 2 clones (3 total duckies).
    // Clones absorb damaging hits (dice/beachball) and auto-collect anything in their lanes.
    // Orcas still wipe everyone.
    if (game.clones.length >= 2) {
      // Already at max — give bonus instead
      game.multiplier += 0.50;
      spawnToast(e, '★ FULL POSSE  +0.50×', 'big');
      sfx.bigPickup();
      flashScreen(0.4, 'rgba(255, 80, 100, 0.55)');
    } else {
      // Add a clone. Pick a side that's both empty AND keeps clones on the slide.
      // Lane offsets: clones occupy adjacent lanes from main's "snapped" position.
      // Existing clones use offset -1 or +1; max 2 clones means one on each side.
      const usedOffsets = game.clones.map(c => c.laneOffset);
      let newOffset;
      if (usedOffsets.length === 0) {
        // First clone: random L or R, but only if main isn't already at the edge.
        // duckyLanePos snaps to -0.66 (left), 0 (mid), 0.66 (right).
        // If main is at left, clone must go right. If right, clone must go left. Otherwise random.
        if (game.duckyLanePos > 0.3) newOffset = -1;          // main on right → clone left
        else if (game.duckyLanePos < -0.3) newOffset = 1;     // main on left → clone right
        else newOffset = Math.random() < 0.5 ? -1 : 1;
      } else {
        // Second clone: take the open side
        newOffset = usedOffsets[0] === -1 ? 1 : -1;
      }
      game.clones.push({ laneOffset: newOffset });
      game.cherryActivation = 0.8;
      updateClonesUI();
      const posseSize = 1 + game.clones.length;
      spawnToast(e, `★ DOUBLE CHERRY!  ×${posseSize} DUCKY POSSE`, 'big');
      // Layered cherry pickup SFX — playful bounce + sparkle
      tone({ freq: 600, freqEnd: 1200, type: 'triangle', dur: 0.25, gain: 0.14 });
      tone({ freq: 900, freqEnd: 1500, type: 'triangle', dur: 0.20, gain: 0.10, delay: 0.08 });
      tone({ freq: 1200, freqEnd: 1800, type: 'sine', dur: 0.18, gain: 0.10, delay: 0.16 });
      flashScreen(0.55, 'rgba(255, 50, 80, 0.55)');
      spawnPickupParticles(e, '#ff2d50');
      spawnPickupParticles(e, '#40d030');  // cherry green leaf
      game.shakeAmount = Math.max(game.shakeAmount, 0.5);
    }
  }
  updateMultiplierUI();
  updateComboUI();
  updatePotentialUI();
}

function handleObstacle(e, def) {
  e.alive = false;
  if (def.effect === 'gameover') {
    crash(e, true);
    return;
  } else if (def.effect === 'bounce') {
    const laneSlots = [-0.66, 0, 0.66];
    const currentIdx = laneSlots.findIndex(l => Math.abs(l - game.duckyLanePos) < 0.01);
    const validNext = laneSlots.filter((_, i) => i !== currentIdx);
    const newLane = validNext[Math.floor(Math.random() * validNext.length)];
    game.duckyLanePos = newLane;
    spawnToast(e, 'BOUNCED!', 'near');
    sfx.bounce();
    flashScreen(0.3, 'rgba(255, 200, 100, 0.4)');
    flingItem(e, def);
    game.shakeAmount = 0.6;
  } else if (def.effect === 'dark') {
    // SUNGLASSES → trigger Night Mode (12 seconds of Vegas neon nightlife)
    game.nightMode = 12.0;
    game.nightBeatTimer = 0.3;
    game.nightActivation = 1.0;  // 1.0s of dramatic activation overlay (counts down)
    game.sunglassesActive = 0.6;
    game.shakeAmount = Math.max(game.shakeAmount, 1.0);
    spawnToast(e, 'NIGHT MODE!', 'big');
    sfx.shades();
    // BIG screen flash — gold + magenta
    flashScreen(0.9, 'rgba(255, 100, 200, 0.7)');
    // Layered activation SFX — power-up surge
    tone({ freq: 200, freqEnd: 800, type: 'sawtooth', dur: 0.6, gain: 0.18 });
    tone({ freq: 400, freqEnd: 1200, type: 'square', dur: 0.5, gain: 0.12, delay: 0.1 });
    tone({ freq: 80, freqEnd: 40, type: 'sine', dur: 0.8, gain: 0.20, delay: 0.0 });  // bass drop
    flingItem(e, def);
  } else if (def.effect === 'drunk') {
    game.martiniActive = 4.0;
    game.martiniActivation = 1.0;  // 1s of activation splash
    game.shakeAmount = Math.max(game.shakeAmount, 0.9);
    spawnToast(e, 'TIPSY!', 'big');
    sfx.drunk();
    // Layered "wobble drop" SFX
    tone({ freq: 600, freqEnd: 200, type: 'sine', dur: 0.5, gain: 0.16 });
    tone({ freq: 400, freqEnd: 150, type: 'triangle', dur: 0.6, gain: 0.12, delay: 0.1 });
    tone({ freq: 180, freqEnd: 80, type: 'sawtooth', dur: 0.4, gain: 0.10 });
    flingItem(e, def);
    flashScreen(0.85, 'rgba(255, 100, 200, 0.7)');
  } else if (def.effect === 'jumpover') {
    // Dice hit MAIN. If clones exist, sacrifice main and promote a clone.
    if (damageMain(e, def, '★ HIT! MAIN DOWN  CLONE PROMOTED')) return;
    crash(e, false);
  } else {
    // Generic obstacle hit — same rule, try clone promotion before crash
    if (damageMain(e, def, '★ HIT! MAIN DOWN  CLONE PROMOTED')) return;
    crash(e, false);
  }
}

function flingItem(e, def) {
  const p = project(e.lane, e.depth);
  const dirSign = e.lane >= 0 ? 1 : -1;
  // CRANKED: much higher velocity, faster spin, longer life
  flyOffs.push({
    imgKey: e.type === 'orca' ? 'orcaTailRight' : def.img,
    x: p.x, y: p.y,
    vx: (16 + Math.random() * 10) * dirSign,
    vy: -24 - Math.random() * 8,
    rot: 0,
    vrot: dirSign * (0.7 + Math.random() * 0.6),  // much faster spin
    size: def.size * p.scale * 100,
    scale: 1.4,  // start a bit bigger
    life: 2.2, maxLife: 2.2,  // travel further
  });
  // Debris cloud — smaller fragments fly off too
  for (let i = 0; i < 18; i++) {
    const a = Math.random() * Math.PI * 2;
    particles.push({
      x: p.x, y: p.y - 30,
      vx: Math.cos(a) * rand(6, 14) + dirSign * 5,
      vy: Math.sin(a) * rand(4, 10) - 8,
      g: 0.32, life: 1, decay: 0.018,
      size: rand(3, 7),
      color: ['#ff6bb0','#00e5ff','#ffd24d','#b14cff','#fff'][i % 5],
    });
  }
  // Impact ring expanding outward
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    particles.push({
      x: p.x, y: p.y - 30,
      vx: Math.cos(a) * 9,
      vy: Math.sin(a) * 9,
      g: 0, life: 0.6, decay: 0.045,
      size: 5,
      color: '#fff',
    });
  }
}

// Fling a single tube off Ducky (called when a damaging obstacle is absorbed)
function flingTopTube() {
  const p = project(game.duckyLanePosSmooth, DUCKY_DEPTH);
  const dir = Math.random() < 0.5 ? -1 : 1;
  flyOffs.push({
    imgKey: 'inflatableTube',
    x: p.x, y: p.y - 60,
    vx: dir * (10 + Math.random() * 4),
    vy: -16 - Math.random() * 4,
    rot: 0,
    vrot: dir * (0.25 + Math.random() * 0.25),
    size: 120,
    scale: 1.2,
    life: 1.6, maxLife: 1.6,
  });
  // Burst of sparkles
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    particles.push({
      x: p.x, y: p.y - 30,
      vx: Math.cos(a) * rand(3, 7),
      vy: Math.sin(a) * rand(2, 5) - 3,
      g: 0.20, life: 1, decay: 0.025,
      size: rand(2, 5),
      color: ['#b14cff','#ff6bb0','#00e5ff'][i % 3],
    });
  }
}

// Fling the obstacle AND the top tube TOGETHER — both go up and off to the side.
// This is the satisfying "you just spent a tube" beat.
function flingTopTubeWithObstacle(e, def) {
  const dir = Math.random() < 0.5 ? -1 : 1;
  const obstaclePos = project(e.lane, e.depth);
  const duckyPos = project(game.duckyLanePosSmooth, DUCKY_DEPTH);

  // Obstacle flies off — always upward, to either side
  flyOffs.push({
    imgKey: e.type === 'orca' ? 'orcaTailRight' : def.img,
    x: obstaclePos.x,
    y: obstaclePos.y,
    vx: dir * (14 + Math.random() * 6),
    vy: -22 - Math.random() * 6,
    rot: 0,
    vrot: dir * (0.4 + Math.random() * 0.4),
    size: def.size * obstaclePos.scale * 100,
    scale: 1.4,
    life: 1.8, maxLife: 1.8,
  });

  // Tube flies off in same direction (paired with the obstacle)
  flyOffs.push({
    imgKey: 'inflatableTube',
    x: duckyPos.x,
    y: duckyPos.y - 60,
    vx: dir * (12 + Math.random() * 4),
    vy: -20 - Math.random() * 4,
    rot: 0,
    vrot: dir * (0.3 + Math.random() * 0.3),
    size: 130,
    scale: 1.3,
    life: 1.8, maxLife: 1.8,
  });

  // Big particle burst at the impact point
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    particles.push({
      x: duckyPos.x,
      y: duckyPos.y - 40,
      vx: Math.cos(a) * rand(4, 9),
      vy: Math.sin(a) * rand(3, 7) - 4,
      g: 0.22, life: 1, decay: 0.022,
      size: rand(3, 6),
      color: ['#b14cff','#ff6bb0','#00e5ff','#fff'][i % 4],
    });
  }
}

// Fling ALL tubes off Ducky (orca hit) — dramatic visual
function flingAllTubes() {
  const p = project(game.duckyLanePosSmooth, DUCKY_DEPTH);
  for (let t = 0; t < game.tubeStack; t++) {
    const angle = (t / game.tubeStack) * Math.PI - Math.PI/2 + (Math.random() - 0.5) * 0.4;
    const dir = Math.cos(angle) > 0 ? 1 : -1;
    flyOffs.push({
      imgKey: 'inflatableTube',
      x: p.x, y: p.y - 60 - t * 30,
      vx: dir * (12 + Math.random() * 8),
      vy: -18 - Math.random() * 6 - t * 2,
      rot: 0,
      vrot: dir * (0.3 + Math.random() * 0.3),
      size: 120,
      scale: 1.3,
      life: 1.8, maxLife: 1.8,
    });
  }
  // Big sparkle burst
  for (let i = 0; i < 40; i++) {
    const a = Math.random() * Math.PI * 2;
    particles.push({
      x: p.x, y: p.y - 50,
      vx: Math.cos(a) * rand(5, 12),
      vy: Math.sin(a) * rand(4, 8) - 4,
      g: 0.25, life: 1, decay: 0.018,
      size: rand(3, 7),
      color: ['#b14cff','#ff6bb0','#00e5ff','#fff'][i % 4],
    });
  }
}

function crash(e, isOrca) {
  if (game.state !== STATE.RUNNING) return;
  game.state = STATE.ENDING;
  game.shakeAmount = 1.5;
  flashScreen(0.85, 'rgba(255,61,90,0.6)');
  if (isOrca) {
    sfx.orcaGetcha();
    game.multiplier = 0;
    updateMultiplierUI();
  } else {
    sfx.crash();
  }
  const p = project(e.lane, 1.5);
  for (let i = 0; i < 80; i++) {
    particles.push({
      x: p.x + rand(-30,30), y: p.y + rand(-20,20),
      vx: rand(-8,8), vy: rand(-12,-2),
      g: 0.35, life: 1, decay: rand(0.012, 0.024),
      size: rand(2,6), color: Math.random() < 0.5 ? '#00e5ff' : '#fff',
    });
  }
  endRound(false);
}

function spawnPickupParticles(e, color) {
  const p = project(e.lane, Math.max(e.depth, 0.5));
  for (let i = 0; i < 18; i++) {
    const a = (i/18) * Math.PI * 2;
    particles.push({
      x: p.x, y: p.y - 20,
      vx: Math.cos(a) * rand(2,6),
      vy: Math.sin(a) * rand(2,6) - 3,
      g: 0.18, life: 1, decay: 0.022,
      size: rand(2,5), color,
    });
  }
}

// ============================================================
// DUCKY RENDER
// ============================================================
// Render Double Cherry clones — each gets a smaller version of main's render at its lane offset.
// Clones share main's jump/animation state but render at their offset lane.
function renderClones() {
  if (game.clones.length === 0) return;
  const clonePositions = computeClonePositions();

  // === SMOOTH CLONE LANE INTERPOLATION ===
  // Maintain a per-clone "smoothed lane" that eases toward its target slot,
  // matching the responsiveness of main's lane smoothing.
  if (!game.cloneSmoothLanes) game.cloneSmoothLanes = {};
  for (const cp of clonePositions) {
    const key = cp.cloneIndex;
    if (game.cloneSmoothLanes[key] === undefined) game.cloneSmoothLanes[key] = cp.lane;
    game.cloneSmoothLanes[key] += (cp.lane - game.cloneSmoothLanes[key]) * 0.18;
  }
  // Clean up smoothed lanes for clones that no longer exist
  const validKeys = new Set(clonePositions.map(c => c.cloneIndex));
  for (const k of Object.keys(game.cloneSmoothLanes)) {
    if (!validKeys.has(parseInt(k, 10))) delete game.cloneSmoothLanes[k];
  }

  // Mirror main's pose logic
  const steerSignal = game.duckyLanePos - game.duckyLanePosSmooth;

  for (const cp of clonePositions) {
    const smoothLane = game.cloneSmoothLanes[cp.cloneIndex] ?? cp.lane;
    const p = project(smoothLane, DUCKY_DEPTH);
    const trough = troughOffsetAtLane(smoothLane, p.halfW);
    const baseSize = 0.55 * p.scale * 220;
    const wobble = Math.sin(performance.now() * 0.006 + cp.cloneIndex * 0.7) * 4 * (1 + game.speed * 0.5);

    // Wake particles trail behind each clone (cyan/magenta/gold during boost, soft cyan otherwise)
    spawnWakeParticles(p.x, p.y - trough * 0.4, baseSize);

    // Ground shadow for clone
    const shadowBaseY = p.y - trough * 0.4 - DUCKY_Y_LIFT + 30;
    const jumpFraction = clamp(Math.abs(game.jumpY) / 100, 0, 1);
    const shadowScale = 1 - jumpFraction * 0.45;
    const shadowAlpha = 0.22 - jumpFraction * 0.14;
    ctx.save();
    ctx.globalAlpha = clamp(shadowAlpha, 0.05, 0.25);
    ctx.fillStyle = '#000';
    ctx.beginPath();
    ctx.ellipse(p.x, shadowBaseY, baseSize * 0.46 * shadowScale, baseSize * 0.10 * shadowScale, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // ====== INFLATABLE TUBE STACK FOR CLONE (mirrors main's stack) ======
    const hasTubes = game.tubeStack > 0 && IMG.inflatableTube;
    const tubeLiftPerTube = baseSize * 0.36;
    const totalTubeLift = hasTubes ? tubeLiftPerTube * game.tubeStack : 0;
    if (hasTubes) {
      const tubeBob = Math.sin(performance.now() * 0.003 + cp.cloneIndex * 1.1) * baseSize * 0.04;
      const tubeSize = baseSize * 1.55;
      for (let i = 0; i < game.tubeStack; i++) {
        const tubeY = p.y - trough * 0.4 - baseSize * 0.22 + wobble + game.jumpY + tubeBob - i * tubeLiftPerTube - DUCKY_Y_LIFT;
        ctx.save();
        ctx.translate(p.x, tubeY);
        ctx.rotate(clamp(game.duckyTilt * 0.08, -0.12, 0.12));
        ctx.shadowColor = 'rgba(180, 100, 255, 0.85)';
        ctx.shadowBlur = 28;
        ctx.drawImage(IMG.inflatableTube, -tubeSize, -tubeSize * 0.7, tubeSize * 2, tubeSize * 1.4);
        ctx.shadowBlur = 0;
        ctx.restore();
      }
    }

    // Pose selection — mirror main's jump state
    let img;
    let applyZRotation = false;
    if (game.state === STATE.ENDING) {
      const idx = Math.floor(game.crashSpinPhase * CRASH_SPIN_ORDER.length) % CRASH_SPIN_ORDER.length;
      img = IMG[CRASH_SPIN_ORDER[idx]] || IMG.duckyBack;
    } else if (game.jumping && (game.tubeStack > 0 || game.megaBounceForce)) {
      const spinTurns = (game.tubeStack >= 2 || game.megaBounceForce) ? 2 : 1;
      const rotationProgress = game.jumpTime / 0.6;
      const sequenceProgress = (rotationProgress * spinTurns * SPIN_SEQUENCE.length) % SPIN_SEQUENCE.length;
      const idx = Math.floor(sequenceProgress) % SPIN_SEQUENCE.length;
      img = IMG[SPIN_SEQUENCE[idx]] || IMG.duckyBack;
    } else if (game.jumping) {
      img = IMG.duckyBack;
      applyZRotation = true;
    } else {
      if (Math.abs(steerSignal) < 0.05) img = IMG.duckyBack;
      else if (steerSignal < -0.4) img = IMG.duckySideLeft;
      else if (steerSignal < -0.08) img = IMG.duckyLeanLeft;
      else if (steerSignal > 0.4) img = IMG.duckySideRight;
      else if (steerSignal > 0.08) img = IMG.duckyLeanRight;
      else img = IMG.duckyBack;
    }

    if (img) {
      ctx.save();
      ctx.translate(p.x, p.y - trough * 0.4 - baseSize * 0.55 + wobble + game.jumpY - totalTubeLift - DUCKY_Y_LIFT);
      const bodyRoll = clamp(game.duckyTilt * 0.06, -0.1, 0.1);
      ctx.rotate(bodyRoll);
      if (applyZRotation && game.state !== STATE.ENDING) {
        ctx.rotate(game.jumpRotation);
      }
      // Subtle red tint to mark them as clones (so player can tell main apart)
      ctx.shadowColor = 'rgba(255, 80, 100, 0.7)';
      ctx.shadowBlur = 18;
      ctx.drawImage(img, -baseSize, -baseSize, baseSize * 2, baseSize * 2);
      ctx.shadowBlur = 0;
      ctx.restore();
    }

    // === DIAMOND ORBIT (shared diamond effect — each clone gets one too) ===
    if (game.diamondActive > 0 && IMG.diamond) {
      // Phase-offset orbit per clone so they don't spin in lockstep
      const orbit = performance.now() * 0.003 + cp.cloneIndex * 1.7;
      const fade = game.diamondActive < 2 ? (Math.sin(performance.now() * 0.015) * 0.5 + 0.5) : 1;
      const radius = baseSize * 1.3;
      const dx = Math.cos(orbit) * radius;
      const dy = Math.sin(orbit) * radius * 0.5;
      const ds = baseSize * 0.4;
      ctx.save();
      ctx.globalAlpha = fade;
      ctx.shadowColor = 'rgba(220, 150, 255, 1)';
      ctx.shadowBlur = 24;
      ctx.drawImage(
        IMG.diamond,
        p.x + dx - ds,
        p.y - trough * 0.4 - baseSize * 0.55 + wobble + game.jumpY - totalTubeLift - DUCKY_Y_LIFT + dy - ds,
        ds * 2, ds * 2
      );
      ctx.restore();
    }
  }
}

function renderDucky() {
  game.duckyLanePosSmooth += (game.duckyLanePos - game.duckyLanePosSmooth) * 0.18;
  const steerSignal = game.duckyLanePos - game.duckyLanePosSmooth;
  const targetTilt = clamp(steerSignal * 2.5, -1, 1);
  game.duckyTilt += (targetTilt - game.duckyTilt) * 0.15;

  const p = project(game.duckyLanePosSmooth, DUCKY_DEPTH);
  const trough = troughOffsetAtLane(game.duckyLanePosSmooth, p.halfW);
  const baseSize = 0.55 * p.scale * 220;
  const wobble = Math.sin(performance.now() * 0.006) * 4 * (1 + game.speed * 0.5);
  const drunkSway = game.martiniActive > 0 ? Math.sin(performance.now() * 0.0035) * 50 + Math.sin(performance.now() * 0.0072) * 25 : 0;

  // === GROUND SHADOW ===
  // A flat ellipse sitting just beneath Ducky's body. Stays grounded on the slide (close to him,
  // not separated). When jumping, shadow shrinks + lightens (ground-shadow effect, like Mario Kart).
  const shadowBaseY = p.y - trough * 0.4 - DUCKY_Y_LIFT + 30;  // sits below his feet, just under
  const jumpFraction = clamp(Math.abs(game.jumpY) / 100, 0, 1);  // 0 = grounded, 1 = top of jump
  const shadowScale = 1 - jumpFraction * 0.45;  // shrinks to 55% at top of jump
  const shadowAlpha = 0.28 - jumpFraction * 0.18;  // 0.28 grounded → 0.10 airborne
  ctx.save();
  ctx.globalAlpha = clamp(shadowAlpha, 0.05, 0.30);
  ctx.fillStyle = '#000';
  ctx.beginPath();
  ctx.ellipse(
    p.x + drunkSway,
    shadowBaseY,
    baseSize * 0.46 * shadowScale,
    baseSize * 0.10 * shadowScale,
    0, 0, Math.PI * 2
  );
  ctx.fill();
  ctx.restore();

  spawnWakeParticles(p.x + drunkSway, p.y - trough * 0.4, baseSize);

  // ====== INFLATABLE TUBE STACK (Ducky rides on top of N tubes, 0-3) ======
  const hasTubes = game.tubeStack > 0 && IMG.inflatableTube;
  // Each tube under Ducky lifts him up by this much (smaller per tube so 3 tubes feels chunky but not absurd)
  const tubeLiftPerTube = baseSize * 0.36;
  const totalTubeLift = hasTubes ? tubeLiftPerTube * game.tubeStack : 0;

  // === DRAW TUBES (under Ducky, from bottom of stack up) ===
  if (hasTubes) {
    const tubeBob = Math.sin(performance.now() * 0.003) * baseSize * 0.04;
    const tubeSize = baseSize * 1.55;
    for (let i = 0; i < game.tubeStack; i++) {
      // Bottom tube sits at the trough; each subsequent tube sits on top
      const tubeY = p.y - trough * 0.4 - baseSize * 0.22 + wobble + game.jumpY + tubeBob - i * tubeLiftPerTube - DUCKY_Y_LIFT;
      ctx.save();
      ctx.translate(p.x + drunkSway, tubeY);
      ctx.rotate(clamp(game.duckyTilt * 0.08, -0.12, 0.12));
      ctx.shadowColor = 'rgba(180, 100, 255, 0.85)';
      ctx.shadowBlur = 28;
      ctx.drawImage(IMG.inflatableTube, -tubeSize, -tubeSize * 0.7, tubeSize * 2, tubeSize * 1.4);
      ctx.shadowBlur = 0;
      ctx.restore();
    }
  }

  // Pose selection — TWO DISTINCT JUMP STYLES:
  //   - No tubes: Z-axis SIDE FLIP. We keep duckyBack throughout and rotate via canvas.
  //   - On tubes: Y-axis SPIN. We CYCLE through the 8 sprites to show his face turning.
  //               Body stays upright (no Z rotation), only the sprite swaps.
  let img;
  let applyZRotation = false;
  if (game.state === STATE.ENDING) {
    const idx = Math.floor(game.crashSpinPhase * CRASH_SPIN_ORDER.length) % CRASH_SPIN_ORDER.length;
    img = IMG[CRASH_SPIN_ORDER[idx]] || IMG.duckyBack;
  } else if (game.jumping && (game.tubeStack > 0 || game.megaBounceForce)) {
    // === Y-AXIS SPIN (tube jump OR mega bounce) — sprite swap, no Z rotation ===
    // 1 full Y-spin normally, 2 spins on 2+ tubes OR mega bounce trick
    const spinTurns = (game.tubeStack >= 2 || game.megaBounceForce) ? 2 : 1;
    const rotationProgress = game.jumpTime / 0.6;
    const sequenceProgress = (rotationProgress * spinTurns * SPIN_SEQUENCE.length) % SPIN_SEQUENCE.length;
    const idx = Math.floor(sequenceProgress) % SPIN_SEQUENCE.length;
    img = IMG[SPIN_SEQUENCE[idx]] || IMG.duckyBack;
    // applyZRotation stays false — body upright while spinning
  } else if (game.jumping) {
    // === Z-AXIS SIDE FLIP (no tubes) — back sprite, rotated by canvas ===
    img = IMG.duckyBack;
    applyZRotation = true;
  } else {
    const transitioning = Math.abs(steerSignal);
    if (transitioning < 0.05) {
      img = IMG.duckyBack;
    } else if (steerSignal < -0.4) {
      img = IMG.duckySideLeft;
    } else if (steerSignal < -0.08) {
      img = IMG.duckyLeanLeft;
    } else if (steerSignal > 0.4) {
      img = IMG.duckySideRight;
    } else if (steerSignal > 0.08) {
      img = IMG.duckyLeanRight;
    } else {
      img = IMG.duckyBack;
    }
  }

  if (img) {
    ctx.save();
    ctx.translate(p.x + drunkSway, p.y - trough * 0.4 - baseSize * 0.55 + wobble + game.jumpY - totalTubeLift - game.tubeFireKickback - DUCKY_Y_LIFT);
    if (game.state === STATE.ENDING) {
      ctx.rotate(game.crashRotation);
    }
    const bodyRoll = clamp(game.duckyTilt * 0.06, -0.1, 0.1);
    ctx.rotate(bodyRoll);
    // Z-axis side flip ONLY for non-tube jumps
    if (applyZRotation && game.state !== STATE.ENDING) {
      ctx.rotate(game.jumpRotation);
    }
    if (game.tubeFireFlash > 0) {
      // Just fired a tube — gold flash overrides other glows
      const flashIntensity = game.tubeFireFlash / 0.25;
      ctx.shadowColor = `rgba(255, 220, 100, ${flashIntensity})`;
      ctx.shadowBlur = 50 + flashIntensity * 30;
    } else if (hasTubes) {
      // While riding tubes — purple glow
      ctx.shadowColor = 'rgba(180, 100, 255, 0.75)';
      ctx.shadowBlur = 30;
    } else if (game.boosting && game.boost > 0.05) {
      ctx.shadowColor = 'rgba(255, 45, 142, 1)';
      ctx.shadowBlur = 60;
    } else if (game.invuln > 0) {
      ctx.shadowColor = 'rgba(0,229,255,0.9)';
      ctx.shadowBlur = 30;
    } else {
      ctx.shadowColor = 'rgba(255,180,80,0.25)';
      ctx.shadowBlur = 10;
    }
    ctx.drawImage(img, -baseSize, -baseSize, baseSize * 2, baseSize * 2);
    ctx.shadowBlur = 0;
    ctx.restore();
  }

  // Diamond orbit effect
  if (game.diamondActive > 0 && IMG.diamond) {
    const orbit = performance.now() * 0.003;
    const fade = game.diamondActive < 2 ? (Math.sin(performance.now() * 0.015) * 0.5 + 0.5) : 1;
    const radius = baseSize * 1.3;
    const dx = Math.cos(orbit) * radius;
    const dy = Math.sin(orbit) * radius * 0.5;
    const ds = baseSize * 0.4;
    ctx.save();
    ctx.globalAlpha = fade;
    ctx.shadowColor = 'rgba(220, 150, 255, 1)';
    ctx.shadowBlur = 24;
    ctx.drawImage(IMG.diamond, p.x + drunkSway + dx - ds, p.y - trough * 0.4 - baseSize * 0.55 + wobble + game.jumpY - totalTubeLift - DUCKY_Y_LIFT + dy - ds, ds * 2, ds * 2);
    ctx.restore();
  }

  // Tube-riding sparkles — subtle orbit around Ducky on top of the stack
  if (hasTubes) {
    const sparkles = 4 + game.tubeStack * 2;  // more sparkles with more tubes
    for (let i = 0; i < sparkles; i++) {
      const a = (performance.now() * 0.004 + i * Math.PI * 2 / sparkles) % (Math.PI * 2);
      const r = baseSize * 1.3;
      const sx = p.x + drunkSway + Math.cos(a) * r;
      const sy = p.y - trough * 0.4 - baseSize * 0.30 + wobble + game.jumpY - totalTubeLift + Math.sin(a) * r * 0.35;
      ctx.save();
      ctx.fillStyle = ['#ffd24d','#ff6bb0','#b14cff','#00e5ff'][i % 4];
      ctx.shadowColor = ctx.fillStyle;
      ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.arc(sx, sy, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }
}

function spawnWakeParticles(x, y, size) {
  if (game.state !== STATE.RUNNING) return;
  const boosting = game.boosting && game.boost > 0.05;
  const intensity = boosting ? 10 : 2;
  for (let i = 0; i < intensity; i++) {
    if (boosting) {
      // Boost trail: long magenta+gold streaks shooting downward (behind Ducky from camera POV)
      const colors = ['#ff2d8e', '#ff6bb0', '#ffd24d', '#ffae42', '#fff'];
      particles.push({
        x: x + rand(-size*0.5, size*0.5),
        y: y + rand(-size*0.1, size*0.2),
        vx: rand(-2, 2),
        vy: rand(6, 14) * game.speed,
        g: 0.05, life: 1, decay: 0.035,
        size: rand(3, 6),
        color: colors[i % colors.length],
      });
    } else {
      particles.push({
        x: x + rand(-size*0.4, size*0.4),
        y: y + rand(0, size*0.2),
        vx: rand(-3,3), vy: rand(3,8) * game.speed,
        g: 0.15, life: 1, decay: 0.05,
        size: rand(2,4),
        color: Math.random() < 0.5 ? '#fff' : '#aef0ff',
      });
    }
  }
}

function updateParticles(dt) {
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.x += p.vx; p.y += p.vy; p.vy += p.g;
    p.life -= p.decay;
    if (p.life <= 0) particles.splice(i, 1);
  }
}

function renderParticles() {
  for (const p of particles) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, p.life);
    ctx.fillStyle = p.color;
    ctx.shadowColor = p.color;
    ctx.shadowBlur = 10;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  ctx.shadowBlur = 0;
}

function spawnToast(e, text, kind) {
  const p = project(e.lane, Math.max(e.depth, 0.5));
  const div = document.createElement('div');
  div.className = 'toast ' + kind;
  div.style.left = p.x + 'px';
  div.style.top = (p.y - 40) + 'px';
  div.style.transform = 'translateX(-50%)';
  div.textContent = text;
  toastLayer.appendChild(div);
  setTimeout(() => div.remove(), 1100);
}

// ============================================================
// SCREEN FX
// ============================================================
function flashScreen(amount, color) {
  game.flashAmount = Math.max(game.flashAmount, amount);
  game.flashColor = color;
}

function renderBoostSpeedLines() {
  if (!(game.boosting && game.boost > 0.05 && game.state === STATE.RUNNING)) return;

  // Collect ALL ducky origin points (main + clones)
  const origins = [];
  // Main
  {
    const p = project(game.duckyLanePosSmooth, DUCKY_DEPTH);
    const trough = troughOffsetAtLane(game.duckyLanePosSmooth, p.halfW);
    const baseSizeApprox = 90 * p.scale;
    origins.push({
      x: p.x,
      y: p.y - trough * 0.4 - baseSizeApprox * 0.55 - DUCKY_Y_LIFT + 20,
      isClone: false,
    });
  }
  // Each clone
  if (game.clones.length > 0) {
    const clonePositions = computeClonePositions();
    for (const cp of clonePositions) {
      const lane = (game.cloneSmoothLanes && game.cloneSmoothLanes[cp.cloneIndex] !== undefined)
        ? game.cloneSmoothLanes[cp.cloneIndex]
        : cp.lane;
      const p = project(lane, DUCKY_DEPTH);
      const trough = troughOffsetAtLane(lane, p.halfW);
      const baseSizeApprox = 90 * p.scale;
      origins.push({
        x: p.x,
        y: p.y - trough * 0.4 - baseSizeApprox * 0.55 - DUCKY_Y_LIFT + 20,
        isClone: true,
      });
    }
  }

  // Draw lines around every ducky
  for (const origin of origins) {
    drawSpeedLinesAt(origin.x, origin.y, origin.isClone ? 0.7 : 1.0);
  }
}

// Draw speed lines around a center point. scaleFactor reduces ring count + radii.
function drawSpeedLinesAt(originX, originY, scaleFactor) {
  const boostIntensity = clamp(game.boost, 0.3, 1);
  const time = performance.now() * 0.001;
  ctx.save();
  ctx.lineCap = 'round';
  const rings = [
    {
      count: Math.max(8, Math.round(36 * scaleFactor)),
      innerR: 60 * scaleFactor,
      lenBase: 80, lenVar: 70,
      animSpeed: 1.8,
      widthBase: 3.0, widthVar: 2.2,
      alphaBoost: 1.15,
    },
    {
      count: Math.max(8, Math.round(30 * scaleFactor)),
      innerR: 160 * scaleFactor,
      lenBase: 100, lenVar: 90,
      animSpeed: 1.0,
      widthBase: 2.4, widthVar: 1.6,
      alphaBoost: 0.85,
    },
  ];
  for (const ring of rings) {
    for (let i = 0; i < ring.count; i++) {
      const angle = (i / ring.count) * Math.PI * 2 + time * ring.animSpeed;
      const animOffset = ((i * 7919 + (time * 800) % 200) % 200);
      const innerR = ring.innerR + animOffset;
      const len = ring.lenBase + ((i * 3271) % ring.lenVar) * boostIntensity;
      const cosA = Math.cos(angle);
      const sinA = Math.sin(angle);
      const sx = originX + cosA * innerR;
      const sy = originY + sinA * innerR * 0.85;
      const ex = originX + cosA * (innerR + len);
      const ey = originY + sinA * (innerR + len) * 0.85;
      if (sx < -60 || sx > W + 60 || sy < -60 || sy > H + 60) continue;
      const useCyan = i % 2 === 0;
      const fadeFactor = Math.max(0, 1 - (innerR - ring.innerR) / (200 + ring.lenVar));
      const alpha = (0.55 + 0.4 * boostIntensity) * fadeFactor * ring.alphaBoost;
      ctx.strokeStyle = useCyan ?
        `rgba(0, 229, 255, ${alpha})` :
        `rgba(255, 65, 175, ${alpha})`;
      ctx.lineWidth = ring.widthBase + boostIntensity * ring.widthVar;
      ctx.shadowColor = useCyan ? 'rgba(0, 229, 255, 0.7)' : 'rgba(255, 65, 175, 0.7)';
      ctx.shadowBlur = 8;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(ex, ey);
      ctx.stroke();
    }
  }
  ctx.shadowBlur = 0;
  ctx.restore();
}

// Draw a stylized neon palm tree silhouette for Night Mode background atmosphere
// colorIdx: 0=magenta, 1=cyan, 2=purple
function drawNeonPalm(x, y, time, colorIdx) {
  const colors = [
    { stroke: '#ff2d8e', glow: 'rgba(255, 45, 142, 0.9)' },  // magenta
    { stroke: '#00e5ff', glow: 'rgba(0, 229, 255, 0.9)' },   // cyan
    { stroke: '#b14cff', glow: 'rgba(177, 76, 255, 0.9)' },  // purple
  ];
  const c = colors[colorIdx % 3];
  // Subtle sway
  const sway = Math.sin(time * 0.0008 + colorIdx) * 0.05;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(sway);
  ctx.strokeStyle = c.stroke;
  ctx.shadowColor = c.glow;
  ctx.shadowBlur = 12;
  ctx.lineCap = 'round';
  ctx.lineWidth = 4;
  // Trunk — slightly curved
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(-4, -50, 2, -100);
  ctx.stroke();
  // Fronds — 6 leaves radiating from top
  ctx.lineWidth = 3;
  const top = { x: 2, y: -100 };
  const fronds = [
    { ex: -35, ey: -115, cx: -18, cy: -118 },
    { ex: 38, ey: -115, cx: 20, cy: -118 },
    { ex: -45, ey: -95,  cx: -22, cy: -108 },
    { ex: 48, ey: -95,   cx: 24, cy: -108 },
    { ex: -25, ey: -132, cx: -10, cy: -125 },
    { ex: 30, ey: -132,  cx: 14, cy: -125 },
  ];
  for (const f of fronds) {
    ctx.beginPath();
    ctx.moveTo(top.x, top.y);
    ctx.quadraticCurveTo(f.cx, f.cy, f.ex, f.ey);
    ctx.stroke();
  }
  ctx.restore();
}

// === NIGHT MODE ATMOSPHERE — drawn between background and slide ===
// Palm silhouettes, neon sign, confetti, base tint
function renderNightAtmosphere() {
  if (!(game.nightMode > 0)) return;
  const t = performance.now();

  // === DEEP PURPLE/MAGENTA NIGHTCLUB TINT ===
  ctx.fillStyle = 'rgba(35, 10, 50, 0.32)';
  ctx.fillRect(0, 0, W, H);

  // === VEGAS INFINITE NEON SIGN ===
  ctx.save();
  const signY = H * 0.14;
  const signGlow = 0.7 + 0.3 * Math.sin(t * 0.004);
  ctx.font = '900 32px Orbitron, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = `rgba(255, 45, 142, ${signGlow})`;
  ctx.shadowBlur = 30;
  ctx.fillStyle = `rgba(255, 100, 200, ${signGlow})`;
  ctx.fillText('VEGAS', W/2 - 65, signY);
  ctx.shadowColor = `rgba(0, 229, 255, ${signGlow})`;
  ctx.shadowBlur = 30;
  ctx.fillStyle = `rgba(80, 240, 255, ${signGlow})`;
  ctx.fillText('INFINITE', W/2 + 50, signY);
  ctx.shadowBlur = 0;
  for (let i = 0; i < 6; i++) {
    const sparkleX = W/2 + Math.sin(t * 0.001 + i * 1.7) * 180 + Math.cos(t * 0.0023 + i) * 40;
    const sparkleY = signY + Math.sin(t * 0.0017 + i * 0.9) * 20 - 8;
    const sparkleA = 0.5 + 0.5 * Math.sin(t * 0.005 + i * 2);
    ctx.fillStyle = `rgba(255, 220, 100, ${sparkleA})`;
    ctx.beginPath();
    ctx.arc(sparkleX, sparkleY, 2.5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // === NEON PALMS ===
  drawNeonPalm(W * 0.06, H * 0.78, t, 0);
  drawNeonPalm(W * 0.94, H * 0.78, t, 1);
  drawNeonPalm(W * 0.13, H * 0.92, t, 2);
  drawNeonPalm(W * 0.87, H * 0.92, t, 0);
}

// === INTRO SEQUENCE RENDERER ===
// Title swoosh + 3-2-1-GO countdown that plays before the run.
function renderIntro() {
  if (game.state !== STATE.STARTING) return;
  const t = game.introTimer;

  // ==== 0.0–1.2s: TITLE SWOOSH "DUCKY RUSH" ====
  // "DUCKY" flies in from left, "RUSH" from right, they slam together at 0.4s,
  // then settle/hold briefly and fade out.
  if (t < 1.4) {
    // Each half has its own progression
    // Slide in: 0 -> 0.4s, hold: 0.4 -> 0.8s, fade out: 0.8 -> 1.2s
    let slideProgress, holdAlpha;
    if (t < 0.4) {
      slideProgress = t / 0.4;  // 0 → 1 (ease-out for snap)
      slideProgress = 1 - Math.pow(1 - slideProgress, 3);  // cubic ease-out
      holdAlpha = 1;
    } else if (t < 0.8) {
      slideProgress = 1;
      holdAlpha = 1;
    } else {
      slideProgress = 1;
      holdAlpha = Math.max(0, 1 - (t - 0.8) / 0.6);
    }
    const offscreenDist = W * 0.6;  // how far each half starts off-screen
    const duckyX = W / 2 - 180 + (1 - slideProgress) * (-offscreenDist);
    const rushX = W / 2 + 180 + (1 - slideProgress) * offscreenDist;
    const titleY = H * 0.42;

    // Impact flash at the moment of meeting
    if (slideProgress >= 1 && t < 0.5) {
      const flashAlpha = Math.max(0, 1 - (t - 0.4) / 0.1);
      ctx.fillStyle = `rgba(255, 255, 255, ${0.6 * flashAlpha})`;
      ctx.fillRect(0, 0, W, H);
    }

    // Title backdrop — dim the world
    ctx.fillStyle = `rgba(0, 0, 0, ${0.35 * holdAlpha})`;
    ctx.fillRect(0, 0, W, H);

    ctx.save();
    ctx.globalAlpha = holdAlpha;
    ctx.font = '900 96px Orbitron, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // "DUCKY" — magenta neon
    ctx.shadowColor = 'rgba(255, 45, 142, 1)';
    ctx.shadowBlur = 40;
    ctx.fillStyle = '#ff2d8e';
    ctx.fillText('DUCKY', duckyX, titleY);
    // Bright core
    ctx.shadowBlur = 18;
    ctx.fillStyle = '#ffffff';
    ctx.fillText('DUCKY', duckyX, titleY);

    // "RUSH" — cyan neon
    ctx.shadowColor = 'rgba(0, 229, 255, 1)';
    ctx.shadowBlur = 40;
    ctx.fillStyle = '#00e5ff';
    ctx.fillText('RUSH', rushX, titleY);
    ctx.shadowBlur = 18;
    ctx.fillStyle = '#ffffff';
    ctx.fillText('RUSH', rushX, titleY);

    // Underline accent that flares in at the moment of impact
    if (slideProgress >= 1) {
      const lineAlpha = holdAlpha * 0.85;
      ctx.shadowColor = 'rgba(255, 220, 100, 1)';
      ctx.shadowBlur = 28;
      ctx.strokeStyle = `rgba(255, 220, 100, ${lineAlpha})`;
      ctx.lineWidth = 6;
      const lineWidth = 460;
      ctx.beginPath();
      ctx.moveTo(W / 2 - lineWidth / 2, titleY + 70);
      ctx.lineTo(W / 2 + lineWidth / 2, titleY + 70);
      ctx.stroke();
    }
    ctx.restore();
  }

  // ==== 0.8–3.0s: COUNTDOWN 3 → 2 → 1 → GO! ====
  const countdownItems = [
    { start: 0.8, end: 1.4, text: '3', color: '#ff2d8e', glow: 'rgba(255, 45, 142, 1)' },
    { start: 1.4, end: 2.0, text: '2', color: '#00e5ff', glow: 'rgba(0, 229, 255, 1)' },
    { start: 2.0, end: 2.6, text: '1', color: '#b14cff', glow: 'rgba(177, 76, 255, 1)' },
    { start: 2.6, end: 3.0, text: 'GO!', color: '#ffd24d', glow: 'rgba(255, 220, 100, 1)' },
  ];
  for (const c of countdownItems) {
    if (t < c.start || t > c.end) continue;
    const phase = (t - c.start) / (c.end - c.start);  // 0 → 1
    // Pop in: 0 → 0.2 (scale from 2.5 → 1, alpha 0 → 1)
    // Hold: 0.2 → 0.6 (scale 1, alpha 1)
    // Fade out: 0.6 → 1 (scale 1 → 1.3, alpha 1 → 0)
    let scale, alpha;
    if (phase < 0.2) {
      const p = phase / 0.2;
      scale = 2.5 - p * 1.5;  // 2.5 → 1
      alpha = p;
    } else if (phase < 0.6) {
      scale = 1;
      alpha = 1;
    } else {
      const p = (phase - 0.6) / 0.4;
      scale = 1 + p * 0.3;
      alpha = 1 - p;
    }
    // For GO! — way bigger, more intense
    const sizeBase = c.text === 'GO!' ? 220 : 180;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(W / 2, H / 2);
    ctx.scale(scale, scale);
    ctx.font = `900 ${sizeBase}px Orbitron, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = c.glow;
    ctx.shadowBlur = 60;
    ctx.fillStyle = c.color;
    ctx.fillText(c.text, 0, 0);
    // White core for punch
    ctx.shadowBlur = 22;
    ctx.fillStyle = '#ffffff';
    ctx.font = `900 ${sizeBase * 0.92}px Orbitron, sans-serif`;
    ctx.fillText(c.text, 0, 0);
    ctx.restore();

    // GO! gets extra radial flash
    if (c.text === 'GO!' && phase < 0.3) {
      const flashIntensity = (1 - phase / 0.3);
      const grad = ctx.createRadialGradient(W/2, H/2, 0, W/2, H/2, W * 0.6);
      grad.addColorStop(0, `rgba(255, 220, 100, ${0.45 * flashIntensity})`);
      grad.addColorStop(1, 'rgba(255, 220, 100, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, H);
    }
  }
}

function renderScreenFX() {
  // === DOUBLE CHERRY ACTIVATION SPLASH ===
  if (game.cherryActivation > 0) {
    const act = game.cherryActivation / 0.8;  // 1.0 → 0
    const fadeIn = 1 - act;
    // Cherry-red + green flash that fades
    ctx.fillStyle = `rgba(255, 45, 80, ${0.45 * act})`;
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = `rgba(64, 208, 48, ${0.18 * act})`;
    ctx.fillRect(0, 0, W, H);
    // Massive splash text
    ctx.save();
    const splashScale = Math.min(1, fadeIn * 3.5);
    const splashAlpha = act < 0.3 ? act / 0.3 : 1;
    ctx.globalAlpha = splashAlpha;
    ctx.translate(W/2, H/2);
    ctx.scale(splashScale, splashScale);
    ctx.font = '900 76px Orbitron, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = 'rgba(255, 45, 80, 1)';
    ctx.shadowBlur = 40;
    ctx.fillStyle = '#ff5070';
    ctx.fillText('DOUBLE CHERRY!', 0, -20);
    const posseSize = 1 + game.clones.length;
    ctx.font = '900 28px Orbitron, sans-serif';
    ctx.shadowColor = 'rgba(64, 208, 48, 1)';
    ctx.shadowBlur = 24;
    ctx.fillStyle = '#5fd84a';
    ctx.fillText(`★ POSSE × ${posseSize} ★`, 0, 32);
    ctx.restore();
  }

  if (game.sunglassesActive > 0) {
    const dark = Math.min(0.5, game.sunglassesActive * 0.7);
    ctx.fillStyle = `rgba(0, 0, 10, ${dark})`;
    ctx.fillRect(0, 0, W, H);
  }
  // === NIGHT MODE — VEGAS NEON FOREGROUND EFFECTS ===
  // (Atmosphere — tint, sign, palms — drawn earlier in renderNightAtmosphere)
  if (game.nightMode > 0) {
    const t = performance.now();
    // Beat-synced pulse (about 128 BPM — 2.13 beats/sec)
    const beatPhase = (t / 1000 * 2.13) % 1;
    const beatPulse = Math.pow(1 - beatPhase, 2);

    // === ACTIVATION SPLASH (first ~1.0s of Night Mode) ===
    // Hard to miss. Pulses the whole screen + huge splash text in center.
    if (game.nightActivation > 0) {
      const act = game.nightActivation;  // 1.0 → 0
      const fadeIn = 1 - act;  // 0 → 1 over the activation period
      // Full screen bright magenta/cyan flash that fades
      ctx.fillStyle = `rgba(255, 100, 200, ${0.55 * act})`;
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = `rgba(120, 230, 255, ${0.35 * act})`;
      ctx.fillRect(0, 0, W, H);
      // Massive splash text — grows from 0 to full size, alpha fades at end
      ctx.save();
      const splashScale = Math.min(1, fadeIn * 3);  // pops in fast
      const splashAlpha = act < 0.3 ? act / 0.3 : 1;
      ctx.globalAlpha = splashAlpha;
      ctx.translate(W/2, H/2);
      ctx.scale(splashScale, splashScale);
      ctx.font = '900 80px Orbitron, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      // Layered glow + fill for impact
      ctx.shadowColor = 'rgba(255, 45, 142, 1)';
      ctx.shadowBlur = 40;
      ctx.fillStyle = '#ff6bb0';
      ctx.fillText('NIGHT MODE', 0, -20);
      ctx.font = '900 28px Orbitron, sans-serif';
      ctx.shadowColor = 'rgba(255, 220, 100, 1)';
      ctx.shadowBlur = 24;
      ctx.fillStyle = '#ffd24d';
      ctx.fillText('★ CHIP75 × 2 ★', 0, 30);
      ctx.restore();
    }

    // === BEAT STROBE — pulses on the beat ===
    const strobeColors = ['rgba(255, 45, 142, ', 'rgba(0, 229, 255, ', 'rgba(177, 76, 255, '];
    const beatNum = Math.floor(t / 1000 * 2.13);
    const strobeColor = strobeColors[beatNum % strobeColors.length];
    ctx.fillStyle = strobeColor + (0.10 * beatPulse) + ')';
    ctx.fillRect(0, 0, W, H);

    // === DRIFTING NEON CONFETTI ===
    ctx.save();
    const confettiCount = 50;
    for (let i = 0; i < confettiCount; i++) {
      const seed = i * 137.5;
      const x = ((seed + t * 0.04) % (W + 100)) - 50;
      const y = ((seed * 1.7 + t * 0.08) % (H + 80)) - 40;
      const colors = ['rgba(255, 65, 175, 0.7)', 'rgba(0, 229, 255, 0.7)', 'rgba(255, 220, 100, 0.7)', 'rgba(177, 76, 255, 0.7)'];
      ctx.fillStyle = colors[i % 4];
      const twinkle = 0.5 + 0.5 * Math.sin(t * 0.003 + i);
      ctx.globalAlpha = twinkle;
      ctx.beginPath();
      ctx.arc(x, y, 2 + (i % 3), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.restore();

    // === VIGNETTE — soft club lighting ===
    const vignetteGrad = ctx.createRadialGradient(W/2, H * 0.4, Math.min(W,H) * 0.3, W/2, H * 0.5, Math.max(W,H) * 0.75);
    vignetteGrad.addColorStop(0, 'rgba(0,0,0,0)');
    vignetteGrad.addColorStop(1, 'rgba(20, 0, 40, 0.55)');
    ctx.fillStyle = vignetteGrad;
    ctx.fillRect(0, 0, W, H);

    // === BANNER ===
    ctx.save();
    const flashing = game.nightMode < 3 ? (Math.sin(t * 0.014) * 0.5 + 0.5) : 1;
    ctx.globalAlpha = 0.6 * clamp(flashing, 0.5, 1);
    ctx.fillStyle = 'rgba(15, 5, 35, 0.85)';
    ctx.fillRect(W/2 - 200, H * 0.04, 400, 56);
    ctx.strokeStyle = 'rgba(255, 45, 142, 0.95)';
    ctx.lineWidth = 2;
    ctx.strokeRect(W/2 - 200, H * 0.04, 400, 56);
    ctx.globalAlpha = clamp(flashing * 0.95, 0.6, 1);
    ctx.font = '900 24px Orbitron, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = 'rgba(255, 45, 142, 1)';
    ctx.shadowBlur = 16;
    ctx.fillStyle = '#ff6bb0';
    ctx.fillText(`★ NIGHT MODE ★  ${game.nightMode.toFixed(1)}s`, W/2, H*0.04 + 18);
    ctx.font = '700 12px Orbitron, sans-serif';
    ctx.fillStyle = '#ffd24d';
    ctx.shadowColor = 'rgba(255, 220, 100, 0.8)';
    ctx.fillText('CHIP75 × 2  •  WATCH FOR ORCAS', W/2, H*0.04 + 40);
    ctx.restore();
  }
  if (game.flashAmount > 0) {
    ctx.fillStyle = game.flashColor;
    ctx.globalAlpha = game.flashAmount;
    ctx.fillRect(0, 0, W, H);
    ctx.globalAlpha = 1;
    game.flashAmount = Math.max(0, game.flashAmount - 0.04);
  }
  if (game.boosting && game.boost > 0.05 && game.state === STATE.RUNNING) {
    const boostIntensity = clamp(game.boost, 0.3, 1);

    // (Speed lines drawn separately in renderBoostSpeedLines, BEFORE Ducky.)

    // === CHROMATIC ABERRATION on edges ===
    // Red shift on left, cyan shift on right — sells "speed warping the world"
    const aberrationAlpha = 0.18 * boostIntensity;
    ctx.save();
    const leftGrad = ctx.createLinearGradient(0, 0, W * 0.25, 0);
    leftGrad.addColorStop(0, `rgba(255, 45, 142, ${aberrationAlpha})`);
    leftGrad.addColorStop(1, 'rgba(255, 45, 142, 0)');
    ctx.fillStyle = leftGrad;
    ctx.fillRect(0, 0, W * 0.25, H);
    const rightGrad = ctx.createLinearGradient(W * 0.75, 0, W, 0);
    rightGrad.addColorStop(0, 'rgba(0, 229, 255, 0)');
    rightGrad.addColorStop(1, `rgba(0, 229, 255, ${aberrationAlpha})`);
    ctx.fillStyle = rightGrad;
    ctx.fillRect(W * 0.75, 0, W * 0.25, H);
    ctx.restore();

    // === EDGE VIGNETTE PULSE (radial darkening from edges) ===
    const vigGrad = ctx.createRadialGradient(W/2, H/2, Math.min(W,H) * 0.3, W/2, H/2, Math.max(W,H) * 0.7);
    vigGrad.addColorStop(0, 'rgba(0,0,0,0)');
    vigGrad.addColorStop(1, `rgba(255, 45, 142, ${0.22 * boostIntensity})`);
    ctx.fillStyle = vigGrad;
    ctx.fillRect(0, 0, W, H);
  }
  if (game.martiniActive > 0) {
    // === DRAMATIC ACTIVATION SPLASH (first ~1s) ===
    if (game.martiniActivation > 0) {
      const act = game.martiniActivation;
      const fadeIn = 1 - act;
      // Bright pink/cyan flash that fades
      ctx.fillStyle = `rgba(255, 100, 200, ${0.6 * act})`;
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = `rgba(120, 230, 255, ${0.30 * act})`;
      ctx.fillRect(0, 0, W, H);
      // Massive splash text
      ctx.save();
      const splashScale = Math.min(1, fadeIn * 3);
      const splashAlpha = act < 0.3 ? act / 0.3 : 1;
      ctx.globalAlpha = splashAlpha;
      ctx.translate(W/2, H/2);
      // Wobble — sells the "drunk" feeling
      const wobble = Math.sin(fadeIn * 8) * 4 * act;
      ctx.translate(wobble, 0);
      ctx.rotate(Math.sin(fadeIn * 6) * 0.05);
      ctx.scale(splashScale, splashScale);
      ctx.font = '900 80px Orbitron, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.shadowColor = 'rgba(255, 100, 200, 1)';
      ctx.shadowBlur = 40;
      ctx.fillStyle = '#ff6bb0';
      ctx.fillText('TIPSY!', 0, -20);
      ctx.font = '900 26px Orbitron, sans-serif';
      ctx.shadowColor = 'rgba(0, 229, 255, 1)';
      ctx.shadowBlur = 22;
      ctx.fillStyle = '#4ddcff';
      ctx.fillText('★ CONTROLS REVERSED ★', 0, 28);
      ctx.restore();
    }

    const fade = Math.min(1, game.martiniActive / 1.5);
    // Strong pink/magenta wash
    const t = performance.now() * 0.003;
    const r1 = 255, g1 = 100 + Math.sin(t) * 40, b1 = 200 + Math.cos(t * 1.3) * 40;
    ctx.fillStyle = `rgba(${r1.toFixed(0)}, ${g1.toFixed(0)}, ${b1.toFixed(0)}, ${0.22 * fade})`;
    ctx.fillRect(0, 0, W, H);
    // Chromatic aberration ish — cyan wash on left, magenta on right
    const sideGradL = ctx.createLinearGradient(0, 0, W * 0.5, 0);
    sideGradL.addColorStop(0, `rgba(0, 200, 255, ${0.12 * fade})`);
    sideGradL.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = sideGradL;
    ctx.fillRect(0, 0, W, H);
    const sideGradR = ctx.createLinearGradient(W * 0.5, 0, W, 0);
    sideGradR.addColorStop(0, 'rgba(0,0,0,0)');
    sideGradR.addColorStop(1, `rgba(255, 50, 200, ${0.15 * fade})`);
    ctx.fillStyle = sideGradR;
    ctx.fillRect(0, 0, W, H);
    // Pulsing vignette
    const pulse = 0.5 + 0.3 * Math.sin(t * 2.5);
    const v = ctx.createRadialGradient(W/2, H*0.5, Math.min(W,H)*0.2, W/2, H*0.5, Math.max(W,H)*0.7);
    v.addColorStop(0, 'rgba(0,0,0,0)');
    v.addColorStop(1, `rgba(255, 60, 200, ${0.32 * fade * pulse})`);
    ctx.fillStyle = v;
    ctx.fillRect(0, 0, W, H);
  }
}

// ============================================================
// UI
// ============================================================
const elBalance = document.getElementById('balance');
const elBet = document.getElementById('betInput');
const elPotential = document.getElementById('potentialWin');
const elMultiplier = document.getElementById('multiplier');
const elSpeed = document.getElementById('speedValue');
const elCombo = document.getElementById('comboValue');
const elComboHud = document.getElementById('comboHud');
const elActionBtn = document.getElementById('actionBtn');
const elActionLabel = elActionBtn.querySelector('.action-btn-label');
const elActionSub = elActionBtn.querySelector('.action-btn-sub');
const elRecent = document.getElementById('recent');
const elResultOverlay = document.getElementById('resultOverlay');
const elResultLabel = document.getElementById('resultLabel');
const elResultAmount = document.getElementById('resultAmount');
const elResultMult = document.getElementById('resultMult');
const elBoostBar = document.getElementById('boostBar');

function updateBalance(amount, flash = null) {
  game.balance = Math.max(0, amount);
  elBalance.textContent = fmt(game.balance);
  if (flash) {
    elBalance.classList.remove('win', 'loss');
    void elBalance.offsetWidth;
    elBalance.classList.add(flash);
    setTimeout(() => elBalance.classList.remove(flash), 800);
  }
}
function updateMultiplierUI() {
  elMultiplier.firstChild.nodeValue = fmtMult(game.multiplier);
  elMultiplier.classList.remove('tier-2', 'tier-3', 'tier-4', 'tier-5');
  if (game.multiplier >= 50) elMultiplier.classList.add('tier-5');
  else if (game.multiplier >= 10) elMultiplier.classList.add('tier-4');
  else if (game.multiplier >= 3) elMultiplier.classList.add('tier-3');
  else if (game.multiplier >= 1.5) elMultiplier.classList.add('tier-2');
}
function updateComboUI() {
  if (game.combo >= 2) {
    elCombo.textContent = '×' + game.combo;
    elComboHud.classList.add('show');
  } else elComboHud.classList.remove('show');
}
function updatePotentialUI() {
  const bet = Math.max(0, +elBet.value || 0);
  const value = Math.floor(bet * game.multiplier);
  if (game.state === STATE.RUNNING) {
    elPotential.textContent = fmt(value) + ' VI';
    elActionSub.textContent = fmt(value) + ' VI';
  } else {
    elPotential.textContent = fmt(bet) + ' VI';
  }
}
function updateSpeedUI() { elSpeed.textContent = game.speed.toFixed(1) + '×'; }
function updateBoostUI() { elBoostBar.style.width = (game.boost * 100) + '%'; }
function updateTubeStackUI() {
  const el = document.getElementById('tubeStack');
  if (!el) return;
  if (game.tubeStack <= 0) {
    el.classList.remove('show');
    el.innerHTML = '';
    return;
  }
  el.classList.add('show');
  let html = '<div class="tube-label">SHIELDS</div><div class="tube-icons">';
  for (let i = 0; i < game.tubeStack; i++) {
    html += '<span class="tube-icon">⬭</span>';
  }
  for (let i = game.tubeStack; i < 3; i++) {
    html += '<span class="tube-icon empty">⬭</span>';
  }
  html += '</div>';
  el.innerHTML = html;
}

// ============================================================
// ROUND CONTROL
// ============================================================
function startRound() {
  const bet = Math.floor(+elBet.value || 0);
  if (bet <= 0 || bet > game.balance) { flashScreen(0.4, 'rgba(255,61,90,0.4)'); return; }
  game.bet = bet;
  game.state = STATE.STARTING;
  game.introTimer = 0;
  game.multiplier = 1.0;
  game.speed = 0.7;
  game.boost = 1.0;
  game.boosting = false;
  game.braking = false;
  game.invuln = 0;
  game.invinciblePower = 0;
  game.tubeStack = 0;
  game.clones = [];
  game.cloneSmoothLanes = {};
  game.cherryActivation = 0;
  game.diamondActive = 0;
  game.sunglassesActive = 0;
  game.nightMode = 0;
  game.nightActivation = 0;
  game.nightBeatTimer = 0;
  game.martiniActive = 0;
  game.martiniActivation = 0;
  game.distance = 0;
  game.combo = 0;
  game.jumpY = 0;
  game.jumpVel = 0;
  game.jumping = false;
  game.jumpTime = 0;
  game.jumpRotation = 0;
  game.didDoubleJump = false;
  game.megaBounceForce = false;
  game.duckyLanePos = 0;
  game.duckyLanePosSmooth = 0;
  game.crashRotation = 0;
  entities.length = 0;
  particles.length = 0;
  flyOffs.length = 0;
  firedTubes.length = 0;
  // Reset Pattern Director
  director.waveTimer = 1.0;
  director.runTime = 0;
  director.lastOrcaTime = -999;
  director.lastTubeTime = -999;
  director.lastDiamondTime = -999;
  director.lastBoostPadTime = -999;
  director.lastCherryTime = -999;
  director.recentWaveIds = [];
  director.lastKind = 'breath';
  director.consecutiveChallenge = 0;
  // Reset clones (Double Cherry posse)
  game.clones = [];
  game.cherryActivation = 0;

  updateBalance(game.balance - bet);
  updateMultiplierUI(); updateSpeedUI(); updateComboUI(); updatePotentialUI(); updateBoostUI(); updateTubeStackUI();
  elActionBtn.classList.add('cashout');
  elActionLabel.textContent = 'CASH OUT';
  elActionSub.textContent = fmt(bet) + ' VI';
  elResultOverlay.classList.remove('show');
  elBet.disabled = true;
  sfx.quack();
  // === INTRO LAUNCH SFX — title swoosh ===
  // Music will start at GO! (handled in tick when STARTING transitions to RUNNING)
  noise({ dur: 0.6, gain: 0.18, filter: 4500 });
  tone({ freq: 200, freqEnd: 1200, type: 'sawtooth', dur: 0.6, gain: 0.14 });
  tone({ freq: 80, freqEnd: 40, type: 'sine', dur: 0.5, gain: 0.18 });
}
function cashOut() {
  if (game.state !== STATE.RUNNING) return;
  game.state = STATE.ENDING;
  stopMusic();
  const win = Math.floor(game.bet * game.multiplier);
  updateBalance(game.balance + win, 'win');
  addRecent(game.multiplier, true);
  for (let i = 0; i < 80; i++) {
    particles.push({
      x: W/2, y: H*0.5,
      vx: rand(-8,8), vy: rand(-12,-2),
      g: 0.25, life: 1, decay: rand(0.008, 0.018),
      size: rand(3,6),
      color: ['#FF2D8E','#00E5FF','#B14CFF','#FFE08A','#22E07A','#fff'][Math.floor(Math.random()*6)],
    });
  }
  if (game.multiplier >= 10) sfx.bigWin(); else sfx.cashout();
  showResult('win', `+${fmt(win)} VI`, `at ${fmtMult(game.multiplier)}× multiplier`);
  setTimeout(resetToIdle, 2500);
}
function endRound(won) {
  addRecent(game.multiplier, false);
  showResult('loss', `-${fmt(game.bet)} VI`, `crashed at ${fmtMult(game.multiplier)}×`);
  stopMusic();
  let t = 0;
  game.crashSpinPhase = 0;
  const spin = setInterval(() => {
    t += 0.05;
    game.crashRotation = t * 2.2;
    game.crashSpinPhase = (t * 4) % 1;
    if (t > 1.6) clearInterval(spin);
  }, 30);
  setTimeout(resetToIdle, 2500);
}
function resetToIdle() {
  game.state = STATE.IDLE;
  game.introTimer = 0;
  game.multiplier = 1.0; game.combo = 0; game.speed = 0.7; game.boost = 1.0;
  game.invinciblePower = 0; game.tubeStack = 0; game.clones = []; game.cloneSmoothLanes = {}; game.cherryActivation = 0; game.diamondActive = 0; game.sunglassesActive = 0; game.nightMode = 0; game.martiniActive = 0; game.martiniActivation = 0;
  game.jumpY = 0; game.jumpVel = 0; game.jumping = false; game.jumpTime = 0; game.jumpRotation = 0; game.didDoubleJump = false; game.megaBounceForce = false;
  entities.length = 0; particles.length = 0; flyOffs.length = 0; firedTubes.length = 0;
  game.crashRotation = 0;
  elActionBtn.classList.remove('cashout');
  elActionLabel.textContent = 'START RUN';
  elActionSub.textContent = 'Launch Ducky down the slide';
  elResultOverlay.classList.remove('show');
  elBet.disabled = false;
  updateMultiplierUI(); updateSpeedUI(); updateComboUI(); updatePotentialUI(); updateBoostUI(); updateTubeStackUI();
}
function showResult(kind, amount, mult) {
  elResultLabel.className = 'result-label ' + kind;
  elResultLabel.textContent = kind === 'win' ? 'CASHED OUT!' : 'WIPED OUT';
  elResultAmount.textContent = amount;
  elResultMult.textContent = mult;
  elResultOverlay.classList.add('show');
}
function addRecent(m, won) {
  game.history.unshift({ m, won });
  game.history = game.history.slice(0, 12);
  renderRecent();
}
function renderRecent() {
  elRecent.innerHTML = '';
  for (const h of game.history) {
    const chip = document.createElement('div');
    chip.className = 'recent-chip';
    if (h.m < 1.5) chip.classList.add('low');
    else if (h.m < 3) chip.classList.add('mid');
    else if (h.m < 10) chip.classList.add('high');
    else chip.classList.add('huge');
    chip.textContent = fmtMult(h.m) + '×';
    elRecent.appendChild(chip);
  }
}

// ============================================================
// INPUT
// ============================================================
const LANE_STEP = 0.66;
function moveLeft() {
  if (game.state !== STATE.RUNNING) return;
  const dir = game.martiniActive > 0 ? game.controlInvert : 1;
  if (dir > 0) {
    if (game.duckyLanePos > -LANE_STEP) { game.duckyLanePos = Math.max(-LANE_STEP, game.duckyLanePos - LANE_STEP); sfx.swerve(); }
  } else {
    if (game.duckyLanePos < LANE_STEP) { game.duckyLanePos = Math.min(LANE_STEP, game.duckyLanePos + LANE_STEP); sfx.swerve(); }
  }
}
function moveRight() {
  if (game.state !== STATE.RUNNING) return;
  const dir = game.martiniActive > 0 ? game.controlInvert : 1;
  if (dir > 0) {
    if (game.duckyLanePos < LANE_STEP) { game.duckyLanePos = Math.min(LANE_STEP, game.duckyLanePos + LANE_STEP); sfx.swerve(); }
  } else {
    if (game.duckyLanePos > -LANE_STEP) { game.duckyLanePos = Math.max(-LANE_STEP, game.duckyLanePos - LANE_STEP); sfx.swerve(); }
  }
}
function triggerBoostStart() {
  sfx.boost();
  game.invuln = 0.4;
  // === IGNITION FLASH ===
  game.shakeAmount = Math.max(game.shakeAmount, 0.8);
  flashScreen(0.35, 'rgba(255, 100, 200, 0.5)');
  // Extra burst of particles behind Ducky for ignition
  const p = project(game.duckyLanePosSmooth, DUCKY_DEPTH);
  for (let i = 0; i < 24; i++) {
    const a = Math.PI / 2 + rand(-0.6, 0.6);  // mostly downward (behind on screen)
    particles.push({
      x: p.x + rand(-30, 30),
      y: p.y - 40,
      vx: Math.cos(a) * rand(2, 6),
      vy: Math.sin(a) * rand(8, 16),
      g: 0.08, life: 1, decay: 0.025,
      size: rand(3, 6),
      color: ['#ff2d8e','#ff6bb0','#ffd24d','#00e5ff','#fff'][i % 5],
    });
  }
}

function tryJump() {
  if (game.state !== STATE.RUNNING) return;
  if (!game.jumping) {
    // First jump
    game.jumping = true;
    game.jumpVel = -14;
    game.jumpTime = 0;
    game.jumpRotation = 0;
    game.didDoubleJump = false;
    sfx.jump();
    if (game.tubeStack > 0) {
      tone({ freq: 800, freqEnd: 1600, type: 'sine', dur: 0.4, gain: 0.10 });
      tone({ freq: 600, freqEnd: 1200, type: 'sine', dur: 0.5, gain: 0.08, delay: 0.1 });
    }
  } else if (!game.didDoubleJump && game.jumpY < -10) {
    // DOUBLE JUMP — only if airborne (not just barely off the ground) and haven't used it yet
    game.didDoubleJump = true;
    game.jumpVel = -12;  // slightly weaker than first jump
    // Visual: extra spin boost
    game.jumpRotation += Math.PI;  // half rotation on second jump
    // SFX: rising whoosh signaling second push
    tone({ freq: 1000, freqEnd: 2000, type: 'sine', dur: 0.3, gain: 0.12 });
    tone({ freq: 1500, freqEnd: 3000, type: 'square', dur: 0.2, gain: 0.06, delay: 0.05 });
    // Particle burst at Ducky's feet
    const p = project(game.duckyLanePosSmooth, DUCKY_DEPTH);
    for (let i = 0; i < 14; i++) {
      const a = Math.random() * Math.PI * 2;
      particles.push({
        x: p.x, y: p.y - 30 + game.jumpY,
        vx: Math.cos(a) * rand(3, 7),
        vy: Math.sin(a) * rand(2, 5) + 2,
        g: 0.15, life: 1, decay: 0.030,
        size: rand(2, 4),
        color: ['#ffd24d','#00e5ff','#fff'][i % 3],
      });
    }
  }
}

// === FIRE A TUBE FORWARD AS A WEAPON ===
function fireTube() {
  if (game.state !== STATE.RUNNING) return;
  if (game.tubeStack <= 0) return;
  game.tubeStack -= 1;
  updateTubeStackUI();
  firedTubes.push({
    lane: game.duckyLanePosSmooth,
    depth: DUCKY_DEPTH + 0.5,
    speed: 55,            // faster launch (was 50)
    spin: 0,
    trailTimer: 0,
    launchTimer: 0.3,     // 0.3s of "launching" animation (scale + extra trail)
    alive: true,
  });
  // Trigger gold flash on Ducky for 0.25s
  game.tubeFireFlash = 0.25;
  // Recoil — push Ducky's jumpY upward briefly (visual kick)
  if (!game.jumping) {
    game.tubeFireKickback = 18;  // px upward push that decays
  }
  // Launch SFX — bigger, more layered
  tone({ freq: 150, freqEnd: 900, type: 'sawtooth', dur: 0.45, gain: 0.20 });
  tone({ freq: 350, freqEnd: 1400, type: 'square', dur: 0.35, gain: 0.13, delay: 0.04 });
  tone({ freq: 600, freqEnd: 200, type: 'sine', dur: 0.2, gain: 0.10, delay: 0.0 });
  noise({ dur: 0.35, gain: 0.16, filter: 4500 });
  noise({ dur: 0.4, gain: 0.10, filter: 800, delay: 0.05 });  // low rumble
  flashScreen(0.45, 'rgba(255, 220, 100, 0.55)');  // gold flash
  game.shakeAmount = Math.max(game.shakeAmount, 0.6);

  // === EXPLOSION OF PARTICLES at Ducky's position ===
  const launchPos = project(game.duckyLanePosSmooth, DUCKY_DEPTH);
  // Big radial burst
  for (let i = 0; i < 32; i++) {
    const a = (i / 32) * Math.PI * 2;
    particles.push({
      x: launchPos.x, y: launchPos.y - 50,
      vx: Math.cos(a) * rand(6, 14),
      vy: Math.sin(a) * rand(4, 10) - 6,
      g: 0.25, life: 1, decay: 0.022,
      size: rand(3, 7),
      color: ['#ffd24d','#ffae42','#ff6bb0','#b14cff','#fff'][i % 5],
    });
  }
  // Forward-direction concentrated burst (like a muzzle flash)
  for (let i = 0; i < 16; i++) {
    const a = -Math.PI / 2 + rand(-0.4, 0.4);  // mostly upward (forward = up on screen)
    particles.push({
      x: launchPos.x + rand(-15, 15),
      y: launchPos.y - 30,
      vx: Math.cos(a) * rand(3, 8),
      vy: Math.sin(a) * rand(15, 25),  // strong forward velocity
      g: 0.05, life: 1, decay: 0.030,
      size: rand(2, 5),
      color: i % 2 === 0 ? '#ffd24d' : '#fff',
    });
  }

  const fakeE = { lane: game.duckyLanePosSmooth, depth: DUCKY_DEPTH };
  spawnToast(fakeE, `TUBE FIRED!  (${game.tubeStack}/3)`, 'big');
}

const keys = {};
document.addEventListener('keydown', (e) => {
  if (document.activeElement.tagName === 'INPUT') return;
  if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
    if (game.state === STATE.RUNNING && !keys.left) { moveLeft(); keys.left = true; }
    e.preventDefault();
  }
  else if (e.code === 'ArrowRight' || e.code === 'KeyD') {
    if (game.state === STATE.RUNNING && !keys.right) { moveRight(); keys.right = true; }
    e.preventDefault();
  }
  else if (e.code === 'ArrowUp' || e.code === 'KeyW') {
    if (game.state === STATE.RUNNING) {
      if (!keys.up && !game.boosting && game.boost > 0.05) { triggerBoostStart(); }
      game.boosting = true;
    }
    keys.up = true; e.preventDefault();
  }
  else if (e.code === 'ArrowDown' || e.code === 'KeyS') {
    if (game.state === STATE.RUNNING) {
      if (!keys.down) { sfx.brake(); }
      game.braking = true;
    }
    keys.down = true; e.preventDefault();
  }
  else if (e.code === 'Space') { e.preventDefault(); if (game.state === STATE.IDLE) startRound(); else tryJump(); }
  else if (e.code === 'AltLeft' || e.code === 'AltRight' || e.code === 'KeyF') { e.preventDefault(); if (game.state === STATE.RUNNING && !keys.alt) { fireTube(); keys.alt = true; } }
  else if (e.code === 'Enter' || e.code === 'KeyC') { e.preventDefault(); if (game.state === STATE.IDLE) startRound(); else if (game.state === STATE.RUNNING) cashOut(); }
});
document.addEventListener('keyup', (e) => {
  if (e.code === 'ArrowLeft' || e.code === 'KeyA') keys.left = false;
  if (e.code === 'ArrowRight' || e.code === 'KeyD') keys.right = false;
  if (e.code === 'ArrowUp' || e.code === 'KeyW') { keys.up = false; game.boosting = false; }
  if (e.code === 'ArrowDown' || e.code === 'KeyS') { keys.down = false; game.braking = false; }
  if (e.code === 'AltLeft' || e.code === 'AltRight' || e.code === 'KeyF') keys.alt = false;
});
document.getElementById('touchLeft').addEventListener('click', moveLeft);
document.getElementById('touchRight').addEventListener('click', moveRight);
const touchBoost = document.getElementById('touchBoost');
const touchBrake = document.getElementById('touchBrake');
const touchJump = document.getElementById('touchJump');
if (touchBoost) {
  touchBoost.addEventListener('touchstart', (e) => { e.preventDefault(); if (!game.boosting && game.boost > 0.05) { triggerBoostStart(); } game.boosting = true; }, { passive: false });
  touchBoost.addEventListener('touchend', () => { game.boosting = false; });
  touchBoost.addEventListener('mousedown', () => { if (!game.boosting && game.boost > 0.05) { triggerBoostStart(); } game.boosting = true; });
  touchBoost.addEventListener('mouseup', () => { game.boosting = false; });
}
if (touchBrake) {
  touchBrake.addEventListener('touchstart', (e) => { e.preventDefault(); sfx.brake(); game.braking = true; }, { passive: false });
  touchBrake.addEventListener('touchend', () => { game.braking = false; });
  touchBrake.addEventListener('mousedown', () => { sfx.brake(); game.braking = true; });
  touchBrake.addEventListener('mouseup', () => { game.braking = false; });
}
if (touchJump) {
  touchJump.addEventListener('click', tryJump);
}
const touchFire = document.getElementById('touchFire');
if (touchFire) {
  touchFire.addEventListener('click', fireTube);
}

let swipeStart = null;
const canvasWrap = document.querySelector('.canvas-wrap');
canvasWrap.addEventListener('touchstart', (e) => {
  if (e.target.classList.contains('touch-btn')) return;
  if (e.touches.length === 1) swipeStart = { x: e.touches[0].clientX, y: e.touches[0].clientY };
}, { passive: true });
canvasWrap.addEventListener('touchend', (e) => {
  if (!swipeStart) return;
  const t = e.changedTouches[0];
  const dx = t.clientX - swipeStart.x;
  const dy = t.clientY - swipeStart.y;
  if (Math.abs(dy) > Math.abs(dx) && dy < -30) tryJump();
  else if (Math.abs(dx) > 30) { dx < 0 ? moveLeft() : moveRight(); }
  swipeStart = null;
});

elActionBtn.addEventListener('click', () => {
  if (game.state === STATE.IDLE) startRound();
  else if (game.state === STATE.RUNNING) cashOut();
});
elBet.addEventListener('input', () => {
  if (+elBet.value < 0) elBet.value = 0;
  updatePotentialUI();
});
document.querySelectorAll('.preset-btn').forEach(b => {
  b.addEventListener('click', () => {
    if (game.state !== STATE.IDLE) return;
    elBet.value = b.dataset.amount;
    updatePotentialUI();
  });
});
document.querySelectorAll('.quick-btn').forEach(b => {
  b.addEventListener('click', () => {
    if (game.state !== STATE.IDLE) return;
    const c = +elBet.value || 0;
    if (b.dataset.bet === 'half') elBet.value = Math.max(1, Math.floor(c/2));
    else if (b.dataset.bet === 'double') elBet.value = Math.min(game.balance, c*2);
    else if (b.dataset.bet === 'max') elBet.value = game.balance;
    updatePotentialUI();
  });
});
// === BACKGROUND MUSIC ===
const bgMusic = document.getElementById('bgMusic');
if (bgMusic) {
  bgMusic.volume = 0;  // start silent — we fade in
}
let _musicFadeId = null;
function startMusic() {
  if (!bgMusic || !game.soundOn) return;
  // Reset to beginning for clean track start
  try {
    bgMusic.currentTime = 0;
    const playPromise = bgMusic.play();
    if (playPromise) playPromise.catch(() => {/* autoplay blocked is fine */});
  } catch (e) { /* swallow */ }
  // Fade in over 1s
  if (_musicFadeId) { clearInterval(_musicFadeId); _musicFadeId = null; }
  const target = 0.55;  // peak volume — music should sit under SFX
  let v = 0;
  _musicFadeId = setInterval(() => {
    v += 0.05;
    if (v >= target) { v = target; clearInterval(_musicFadeId); _musicFadeId = null; }
    bgMusic.volume = v;
  }, 50);
}
function stopMusic() {
  if (!bgMusic) return;
  if (_musicFadeId) { clearInterval(_musicFadeId); _musicFadeId = null; }
  // Fade out over 0.6s then pause
  let v = bgMusic.volume;
  _musicFadeId = setInterval(() => {
    v -= 0.07;
    if (v <= 0) {
      v = 0; clearInterval(_musicFadeId); _musicFadeId = null;
      try { bgMusic.pause(); } catch (e) {}
    }
    bgMusic.volume = v;
  }, 40);
}

document.getElementById('soundToggle').addEventListener('click', (e) => {
  game.soundOn = !game.soundOn;
  e.currentTarget.classList.toggle('muted', !game.soundOn);
  // Mute or unmute background music to match
  if (bgMusic) {
    if (!game.soundOn) {
      bgMusic.pause();
    } else if (game.state === STATE.RUNNING) {
      startMusic();
    }
  }
});

// ============================================================
// MAIN LOOP
// ============================================================
function tick(now) {
  const dt = Math.min(0.05, (now - (game.lastTime || now)) / 1000);
  game.lastTime = now;

  if (game.state === STATE.STARTING) {
    // === INTRO TIMING ===
    // Phases:
    //   0.0-0.8s: title swoosh
    //   0.8-1.4s: "3"
    //   1.4-2.0s: "2"
    //   2.0-2.6s: "1"
    //   2.6-3.0s: "GO!" + transition to RUNNING
    const prev = game.introTimer;
    game.introTimer += dt;
    const cues = [
      { t: 0.8, freq: 440 },
      { t: 1.4, freq: 554 },
      { t: 2.0, freq: 659 },
    ];
    for (const c of cues) {
      if (prev < c.t && game.introTimer >= c.t) {
        tone({ freq: c.freq, freqEnd: c.freq * 1.1, type: 'triangle', dur: 0.18, gain: 0.18 });
        tone({ freq: c.freq * 2, type: 'sine', dur: 0.12, gain: 0.10, delay: 0.02 });
      }
    }
    if (prev < 2.6 && game.introTimer >= 2.6) {
      tone({ freq: 880, freqEnd: 1320, type: 'square', dur: 0.3, gain: 0.20 });
      tone({ freq: 440, freqEnd: 880, type: 'triangle', dur: 0.35, gain: 0.16 });
      noise({ dur: 0.25, gain: 0.16, filter: 5000 });
      flashScreen(0.5, 'rgba(255, 220, 100, 0.55)');
      game.shakeAmount = Math.max(game.shakeAmount, 0.8);
    }
    if (game.introTimer >= game.introTotalDuration) {
      game.state = STATE.RUNNING;
      startMusic();
    }
  }

  if (game.state === STATE.RUNNING) {
    if (game.boosting && game.boost > 0) {
      // Drain rate cut nearly in half — full meter now lasts ~3.5 seconds (was ~1.8s)
      game.boost = Math.max(0, game.boost - dt * 0.28);
      if (game.boost <= 0) game.boosting = false;
    } else {
      // Regen boosted from 0.18 to 0.28 — re-charges in ~3.6s (was ~5.5s)
      game.boost = Math.min(1, game.boost + dt * 0.28);
    }
    game.invuln = Math.max(0, game.invuln - dt);
    // Tube fire flash + kickback decay
    if (game.tubeFireFlash > 0) game.tubeFireFlash = Math.max(0, game.tubeFireFlash - dt);
    if (game.tubeFireKickback > 0) game.tubeFireKickback = Math.max(0, game.tubeFireKickback - dt * 80);
    if (game.cherryActivation > 0) game.cherryActivation = Math.max(0, game.cherryActivation - dt);
    // === SPEED RAMP ===
    // Open-ended progression: starts at 0.7, climbs with diminishing rate.
    // 30s ≈ 2.0×, 60s ≈ 2.7×, 90s ≈ 3.2×, 120s ≈ 3.7×, 180s ≈ 4.4×, asymptotically toward ~5.0×.
    // This makes the game progressively harder forever — only the best survive past 2-3 minutes.
    const t = director.runTime;
    const targetSpeed = 0.7 + 4.3 * (1 - Math.exp(-t / 75));  // exponential approach to 5.0
    if (game.speed < targetSpeed) {
      game.speed += dt * 0.10;  // smooth ramp toward target
    }
    // No hard upper cap — chip pickups can push slightly above the curve as a reward.
    if (game.diamondActive > 0) game.diamondActive = Math.max(0, game.diamondActive - dt);
    if (game.sunglassesActive > 0) game.sunglassesActive = Math.max(0, game.sunglassesActive - dt);
    if (game.nightMode > 0) {
      const prevNight = game.nightMode;
      game.nightMode = Math.max(0, game.nightMode - dt);
      if (game.nightActivation > 0) game.nightActivation = Math.max(0, game.nightActivation - dt);
      // === CLUB BASS PULSE ===
      // Bass kick every ~0.94s (128 BPM, 2.13 beats/sec → kick every 2 beats)
      game.nightBeatTimer = (game.nightBeatTimer || 0) - dt;
      if (game.nightBeatTimer <= 0) {
        game.nightBeatTimer = 0.94;
        if (game.soundOn) {
          // Deep punchy kick: short sine sweep low frequency
          tone({ freq: 90, freqEnd: 45, type: 'sine', dur: 0.18, gain: 0.18 });
          tone({ freq: 180, freqEnd: 60, type: 'triangle', dur: 0.10, gain: 0.10 });
        }
      }
      // When night mode ends: fling sunglasses off Ducky to signal it's over
      if (prevNight > 0 && game.nightMode === 0) {
        const p = project(game.duckyLanePosSmooth, DUCKY_DEPTH);
        flyOffs.push({
          imgKey: 'sunglasses',
          x: p.x, y: p.y - 60,
          vx: rand(-2, 2) + (Math.random() < 0.5 ? -8 : 8),
          vy: -16,
          rot: 0, vrot: (Math.random() - 0.5) * 0.6,
          size: 80, scale: 1,
          life: 1.6, maxLife: 1.6,
        });
        flashScreen(0.4, 'rgba(255, 220, 100, 0.4)');
        sfx.cashout();
        // Big multiplier reward toast for surviving night mode
        game.multiplier += 1.0;
        const fakeE = { lane: 0, depth: DUCKY_DEPTH };
        spawnToast(fakeE, '★ SURVIVED NIGHT  +1.00×', 'big');
        updateMultiplierUI(); updatePotentialUI();
      }
    }
    if (game.martiniActive > 0) {
      game.martiniActive = Math.max(0, game.martiniActive - dt);
      if (game.martiniActivation > 0) game.martiniActivation = Math.max(0, game.martiniActivation - dt);
      game.controlInvert = -1;  // FULL inversion the entire time you're drunk
    } else {
      game.controlInvert = 1;
    }

    // Jump physics
    if (game.jumping) {
      game.jumpY += game.jumpVel;
      game.jumpVel += 0.7;
      game.jumpTime += dt;
      // Z-flip rotation (only used when no tubes). Single 360° over the jump arc.
      const expectedJumpDuration = 0.6;
      const t = clamp(game.jumpTime / expectedJumpDuration, 0, 1);
      game.jumpRotation = t * Math.PI * 2;
      if (game.jumpY >= 0) {
        game.jumpY = 0;
        game.jumpVel = 0;
        game.jumping = false;
        game.jumpTime = 0;
        game.jumpRotation = 0;
        game.didDoubleJump = false;
        game.megaBounceForce = false;
        sfx.land();
      }
    }

    const effSpeed = game.speed * (game.braking ? 0.4 : 1.0) * (game.boosting && game.boost > 0 ? 1.9 : 1.0) * (game.martiniActive > 0 ? 0.9 : 1.0);
    game.distance += effSpeed * dt * 3;

    game.comboTimer -= dt;
    if (game.comboTimer <= 0 && game.combo > 0) { game.combo = 0; updateComboUI(); }

    updateSpawns(dt);
    checkCollisions();
    updateSpeedUI();
    updateBoostUI();
  }

  updateEntities(dt);
  updateParticles(dt);
  if (game.shakeAmount > 0) game.shakeAmount *= 0.88;

  ctx.save();
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = '#06040C';
  ctx.fillRect(0, 0, W, H);

  let wobbleX = 0, wobbleY = 0;
  if (game.martiniActive > 0) {
    const intensity = Math.min(1, game.martiniActive / 2);
    wobbleX = Math.sin(performance.now() * 0.004) * 18 * intensity + Math.sin(performance.now() * 0.0083) * 6 * intensity;
    wobbleY = Math.cos(performance.now() * 0.0035) * 12 * intensity + Math.sin(performance.now() * 0.0091) * 4 * intensity;
  }
  if (game.shakeAmount > 0.02) {
    wobbleX += rand(-1,1) * game.shakeAmount * 14;
    wobbleY += rand(-1,1) * game.shakeAmount * 14;
  }
  // Boost camera shake — subtle but constant while boosting
  if (game.boosting && game.boost > 0.05 && game.state === STATE.RUNNING) {
    const boostShakeAmt = clamp(game.boost, 0.3, 1) * 4.5;
    wobbleX += rand(-1,1) * boostShakeAmt;
    wobbleY += rand(-1,1) * boostShakeAmt;
  }
  ctx.translate(wobbleX, wobbleY);

  // === FOV ZOOM during boost ===
  // Subtle scale around center to sell "world rushing toward you"
  if (game.boosting && game.boost > 0.05 && game.state === STATE.RUNNING) {
    const boostZoom = 1 + 0.055 * clamp(game.boost, 0.3, 1);
    ctx.translate(W/2, H/2);
    ctx.scale(boostZoom, boostZoom);
    ctx.translate(-W/2, -H/2);
  }

  renderBackground();
  renderNightAtmosphere();
  renderSlide();
  renderEntities();
  renderBoostSpeedLines();
  renderClones();
  renderDucky();
  renderParticles();
  renderScreenFX();
  renderIntro();

  ctx.restore();

  requestAnimationFrame(tick);
}

function init() {
  resize();
  updatePotentialUI(); updateMultiplierUI(); updateBoostUI();
  const wait = setInterval(() => {
    if (allReady) { clearInterval(wait); requestAnimationFrame(tick); }
  }, 50);
  setTimeout(() => { if (!allReady) requestAnimationFrame(tick); }, 4000);
}
init();

})();
