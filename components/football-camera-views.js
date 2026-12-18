/* ------------------------------------------------------------------
   football-camera-views.js
   Three procedural "broadcast camera" renderers used whenever a camera
   in preloader/cameras.json has no usable pre-rendered clip:

     behind   Camera A — wide angle from behind the penalty spot
     strike   Camera B — tight run-up / strike close-up (side angle)
     goalnet  Camera C — through-the-net goal-line cam (ball flies at camera)

   Each view draws into a full-viewport Canvas 2D context sized by the
   CameraDirector. All art is procedural: generic red/white No. 7 kit,
   fictional scoreboard text from the manifest, no real likeness.
   ------------------------------------------------------------------ */

import {
  TAU,
  clamp,
  lerp,
  smooth,
  easeOutCubic,
  mulberry32,
  capsule,
  roundedRect,
  drawBallShape,
  drawGoalAndNet,
  drawKeeper,
  drawPlayer,
  drawBall,
  drawParticles,
  drawGoalText,
} from "./football-penalty-figures.js";

export const VIEW_IDS = ["behind", "strike", "goalnet"];

const DEFAULT_VIEW_BY_INDEX = ["behind", "strike", "goalnet"];

export function fallbackView(cameraId, index = 0) {
  const map = { A: "behind", B: "strike", C: "goalnet" };
  return map[String(cameraId).toUpperCase()] || DEFAULT_VIEW_BY_INDEX[index % DEFAULT_VIEW_BY_INDEX.length];
}

/* ---------- shared backdrop pieces ---------- */
function paintNightStand(b, w, h, horizon, opts = {}) {
  const { seed = 0x51ad, redBias = 0.14, blueBias = 0.16, haze = 0.15, lightY = -h * 0.02 } = opts;
  const sky = b.createLinearGradient(0, 0, 0, horizon);
  sky.addColorStop(0, "#03040a");
  sky.addColorStop(0.55, "#080c18");
  sky.addColorStop(1, "#0b111c");
  b.fillStyle = sky;
  b.fillRect(0, 0, w, horizon);

  // red / blaugrana stadium haze
  const hz = b.createRadialGradient(w * 0.5, horizon * 0.35, 0, w * 0.5, horizon * 0.35, Math.max(w, h) * 0.62);
  hz.addColorStop(0, `rgba(218,41,28,${haze})`);
  hz.addColorStop(0.55, `rgba(60,26,80,${haze * 0.45})`);
  hz.addColorStop(1, "rgba(0,0,0,0)");
  b.fillStyle = hz;
  b.fillRect(0, 0, w, horizon);

  // floodlight blooms
  b.save();
  b.globalCompositeOperation = "lighter";
  const lights = [
    { x: w * 0.12, y: lightY, r: h * 0.6, a: 0.16 },
    { x: w * 0.88, y: lightY, r: h * 0.6, a: 0.16 },
    { x: w * 0.5, y: lightY - h * 0.08, r: h * 0.5, a: 0.09 },
  ];
  for (const l of lights) {
    const g = b.createRadialGradient(l.x, l.y, 0, l.x, l.y, l.r);
    g.addColorStop(0, `rgba(255,236,205,${l.a})`);
    g.addColorStop(0.4, `rgba(255,220,180,${l.a * 0.35})`);
    g.addColorStop(1, "rgba(255,220,180,0)");
    b.fillStyle = g;
    b.beginPath();
    b.arc(l.x, l.y, l.r, 0, TAU);
    b.fill();
  }
  b.restore();

  // crowd speckle (deterministic, cached in the backdrop)
  const rnd = mulberry32(seed);
  const count = Math.round(clamp((w * h) / 5200, 150, 520));
  const top = Math.max(8, horizon * 0.12);
  const bottom = horizon * 0.94;
  for (let i = 0; i < count; i++) {
    const x = rnd() * w;
    const y = lerp(top, bottom, Math.pow(rnd(), 0.85));
    const r = lerp(0.7, 2.2, rnd());
    const pick = rnd();
    const col =
      pick < redBias ? "218,41,28" : pick < redBias + blueBias ? "86,104,196" : pick < redBias + blueBias + 0.08 ? "237,187,0" : "238,236,228";
    b.fillStyle = `rgba(${col},${lerp(0.05, 0.28, rnd())})`;
    b.beginPath();
    b.arc(x, y, r, 0, TAU);
    b.fill();
  }
  // stands separation bands
  b.fillStyle = "rgba(0,0,0,.22)";
  b.fillRect(0, horizon * 0.52, w, Math.max(2, horizon * 0.035));
  b.fillStyle = "rgba(255,255,255,.025)";
  b.fillRect(0, horizon * 0.52 + Math.max(2, horizon * 0.035), w, 1);
}

function paintPitchBands(b, w, h, topY, bottomY, bands = 10, power = 1.85, seed = 0) {
  const grad = b.createLinearGradient(0, topY, 0, bottomY);
  grad.addColorStop(0, "#173524");
  grad.addColorStop(0.45, "#0f2418");
  grad.addColorStop(1, "#060d09");
  b.fillStyle = grad;
  b.fillRect(0, topY, w, bottomY - topY);
  const rnd = mulberry32(0x9e37 + seed);
  for (let i = 0; i < bands; i++) {
    const t0 = Math.pow(i / bands, power);
    const t1 = Math.pow((i + 1) / bands, power);
    const y0 = lerp(topY, bottomY, t0);
    const y1 = lerp(topY, bottomY, t1);
    const light = i % 2 === 0;
    b.fillStyle = light ? `rgba(255,255,255,${lerp(0.012, 0.04, rnd())})` : `rgba(0,0,0,${lerp(0.05, 0.11, rnd())})`;
    b.fillRect(0, y0, w, y1 - y0 + 1);
  }
}

function paintVignette(b, w, h) {
  const vg = b.createRadialGradient(w * 0.5, h * 0.48, Math.min(w, h) * 0.24, w * 0.5, h * 0.48, Math.max(w, h) * 0.78);
  vg.addColorStop(0, "rgba(0,0,0,0)");
  vg.addColorStop(0.68, "rgba(0,0,0,.22)");
  vg.addColorStop(1, "rgba(0,0,0,.72)");
  b.fillStyle = vg;
  b.fillRect(0, 0, w, h);
}

/* ==================================================================
   CAMERA A — "behind": wide angle from behind the penalty spot
   ================================================================== */
function behindGeom(w, h) {
  const horizon = h * 0.45;
  const goalW = Math.min(w * 0.28, h * 0.5);
  const goalH = goalW * 0.34;
  const goalX = w * 0.5 - goalW / 2 + w * 0.02;
  const goalY = horizon - goalH;
  const ballX = w * 0.53;
  const ballY = h * 0.655;
  return {
    w,
    h,
    horizon,
    groundY: horizon,
    goalW,
    goalH,
    goalX,
    goalY,
    ballX,
    ballY,
    ballR: clamp(h * 0.013, 5, 14),
    playerH: clamp(h * 0.58, 250, 640),
    impactX: goalX + goalW * 0.72,
    impactY: goalY + goalH * 0.38,
  };
}

function buildBehindBackdrop(b, w, h) {
  const g = behindGeom(w, h);
  const { horizon, goalX, goalW, goalY, goalH, ballX, ballY, ballR } = g;
  paintNightStand(b, w, h, horizon, { seed: 0xbe41, redBias: 0.2, blueBias: 0.12, haze: 0.17 });

  // far end / horizon glow
  const glow = b.createLinearGradient(0, horizon - h * 0.08, 0, horizon + h * 0.02);
  glow.addColorStop(0, "rgba(180,210,255,0)");
  glow.addColorStop(1, "rgba(200,225,255,.10)");
  b.fillStyle = glow;
  b.fillRect(0, horizon - h * 0.08, w, h * 0.1);

  paintPitchBands(b, w, h, horizon, h, 11, 1.9, 3);

  // pitch markings in perspective
  b.strokeStyle = "rgba(240,240,230,.2)";
  b.lineWidth = Math.max(1, w * 0.0014);
  b.beginPath();
  b.moveTo(0, horizon + 1);
  b.lineTo(w, horizon + 1);
  // 18-yard box
  b.moveTo(w * 0.02, h * 0.97);
  b.lineTo(w * 0.3, horizon + 4);
  b.lineTo(w * 0.7, horizon + 4);
  b.lineTo(w * 0.98, h * 0.97);
  // 6-yard box
  b.moveTo(w * 0.3, h * 0.68);
  b.lineTo(w * 0.4, horizon + 6);
  b.lineTo(w * 0.6, horizon + 6);
  b.lineTo(w * 0.7, h * 0.68);
  // penalty arc (near the viewer)
  b.moveTo(w * 0.34, h * 0.86);
  b.quadraticCurveTo(w * 0.5, h * 1.02, w * 0.66, h * 0.86);
  b.stroke();

  // goal frame + net
  const gGoal = { ...g, groundY: horizon + 1 };
  drawGoalAndNet(b, gGoal, -1);
  // keeper in front of the goal line (proportional to the distant goal)
  drawKeeper(b, { ...gGoal, playerH: goalH * 1.11 }, 0.5);

  // penalty spot + ball
  b.fillStyle = "rgba(240,240,230,.3)";
  b.beginPath();
  b.ellipse(ballX, ballY + ballR * 0.9, ballR * 2.4, ballR * 0.7, 0, 0, TAU);
  b.fill();
  b.fillStyle = "rgba(0,0,0,.45)";
  b.beginPath();
  b.ellipse(ballX + ballR * 0.4, ballY + ballR * 0.95, ballR * 1.5, ballR * 0.42, 0, 0, TAU);
  b.fill();
  drawBallShape(b, ballX, ballY, ballR, 0.5);

  // tiny hint of the goal frame's shadow on the line
  b.fillStyle = "rgba(0,0,0,.3)";
  b.fillRect(goalX, horizon + 1, goalW, Math.max(1, h * 0.003));

  paintVignette(b, w, h);
}

/* back-view red/white No. 7 player running from the camera toward the spot */
function drawBackPlayer(ctx, cx, feetY, H, p) {
  const run = easeOutCubic(clamp(p / 0.96));
  const scale = lerp(1.05, 0.8, run);
  const x = cx;
  const y = feetY;
  const amp = 1 - smooth(clamp((p - 0.84) / 0.16));
  const phase = p * 13.2;
  const bob = Math.abs(Math.sin(phase)) * 0.014 * H * amp;

  ctx.save();
  ctx.translate(x, y);

  // ground shadow
  ctx.fillStyle = "rgba(0,0,0,.5)";
  ctx.beginPath();
  ctx.ellipse(0, 4, H * 0.19 * scale, H * 0.035 * scale, 0, 0, TAU);
  ctx.fill();

  ctx.scale(scale, scale);
  ctx.translate(0, -bob);

  const skin = "#7a4b36";
  const skinFar = "#5f3b2b";
  const red = "#DA291C";
  const redFar = "#b31c13";
  const sock = "#f6f3ea";
  const sockFar = "#d8d4ca";

  // legs
  for (const s of [-1, 1]) {
    const off = s > 0 ? 0 : Math.PI;
    const lift = Math.max(0, Math.sin(phase + off)) * 0.17 * H * amp;
    const sway = Math.sin(phase + off) * 0.022 * H * amp;
    const far = s < 0;
    const hipX = s * 0.055 * H;
    const kneeX = s * 0.062 * H + sway * 0.6;
    const kneeY = -0.235 * H - lift * 0.55;
    const footX = s * 0.068 * H + sway * 1.25;
    const footY = -0.035 * H - lift;
    capsule(ctx, hipX, -0.47 * H, kneeX, kneeY, 0.068 * H, far ? skinFar : skin);
    capsule(ctx, kneeX, kneeY, footX, footY, 0.056 * H, far ? sockFar : sock);
    capsule(ctx, kneeX, kneeY, lerp(kneeX, footX, 0.24), lerp(kneeY, footY, 0.24), 0.06 * H, far ? redFar : red);
    ctx.fillStyle = far ? "#050507" : "#0c0c10";
    ctx.beginPath();
    ctx.ellipse(footX + s * 0.012 * H, footY + 0.008 * H, 0.056 * H, 0.03 * H, s * -0.18, 0, TAU);
    ctx.fill();
  }

  // white shorts (back view)
  ctx.fillStyle = "#f4f1ea";
  roundedRect(ctx, -0.1 * H, -0.53 * H, 0.2 * H, 0.18 * H, 0.045 * H);
  ctx.fill();
  ctx.fillStyle = "rgba(0,0,0,.12)";
  ctx.fillRect(-0.008 * H, -0.37 * H, 0.016 * H, 0.02 * H);
  ctx.strokeStyle = red;
  ctx.lineWidth = 0.012 * H;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(-0.088 * H, -0.51 * H);
  ctx.lineTo(-0.088 * H, -0.43 * H);
  ctx.moveTo(0.088 * H, -0.51 * H);
  ctx.lineTo(0.088 * H, -0.43 * H);
  ctx.stroke();

  // red jersey back
  const topY = -0.81 * H;
  const waistY = -0.5 * H;
  const jersey = ctx.createLinearGradient(-0.12 * H, topY, 0.12 * H, waistY);
  jersey.addColorStop(0, "#f04231");
  jersey.addColorStop(0.55, red);
  jersey.addColorStop(1, redFar);
  ctx.fillStyle = jersey;
  ctx.beginPath();
  ctx.moveTo(-0.125 * H, topY + 0.025 * H);
  ctx.quadraticCurveTo(0, topY - 0.022 * H, 0.125 * H, topY + 0.025 * H);
  ctx.quadraticCurveTo(0.14 * H, topY + 0.12 * H, 0.1 * H, waistY);
  ctx.quadraticCurveTo(0, waistY + 0.03 * H, -0.1 * H, waistY);
  ctx.quadraticCurveTo(-0.14 * H, topY + 0.12 * H, -0.125 * H, topY + 0.025 * H);
  ctx.closePath();
  ctx.fill();

  // white collar band + shoulder accents
  ctx.strokeStyle = "rgba(255,255,255,.92)";
  ctx.lineWidth = 0.016 * H;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(-0.062 * H, topY + 0.022 * H);
  ctx.quadraticCurveTo(0, topY + 0.052 * H, 0.062 * H, topY + 0.022 * H);
  ctx.stroke();
  ctx.lineWidth = 0.011 * H;
  ctx.strokeStyle = "rgba(255,255,255,.55)";
  ctx.beginPath();
  ctx.moveTo(-0.118 * H, topY + 0.038 * H);
  ctx.lineTo(-0.108 * H, topY + 0.052 * H);
  ctx.moveTo(0.118 * H, topY + 0.038 * H);
  ctx.lineTo(0.108 * H, topY + 0.052 * H);
  ctx.stroke();

  // big 7 on the back
  ctx.fillStyle = "rgba(255,255,255,.96)";
  ctx.font = `900 ${Math.round(0.17 * H)}px Anton, Impact, "Arial Black", sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("7", 0, -0.635 * H);

  // arms (behind torso edges, swinging opposite the legs)
  for (const s of [-1, 1]) {
    const off = s > 0 ? Math.PI : 0;
    const swing = Math.sin(phase + off) * amp;
    const far = s < 0;
    const sx = s * 0.112 * H;
    const sy = topY + 0.055 * H;
    const ex = s * (0.168 * H) + s * 0.018 * H * Math.abs(swing);
    const ey = -0.635 * H + swing * 0.045 * H;
    const hx = s * (0.176 * H) + s * 0.02 * H * Math.abs(swing);
    const hy = -0.47 * H + swing * 0.085 * H;
    capsule(ctx, sx, sy, ex, ey, 0.062 * H, far ? redFar : red);
    capsule(ctx, lerp(sx, ex, 0.45), lerp(sy, ey, 0.45), lerp(sx, ex, 0.78), lerp(sy, ey, 0.78), 0.066 * H, "#f4f1ea");
    capsule(ctx, ex, ey, hx, hy, 0.044 * H, far ? skinFar : skin);
    ctx.fillStyle = far ? skinFar : skin;
    ctx.beginPath();
    ctx.arc(hx, hy, 0.03 * H, 0, TAU);
    ctx.fill();
  }

  // neck + head from behind
  ctx.fillStyle = skin;
  roundedRect(ctx, -0.032 * H, topY - 0.055 * H, 0.064 * H, 0.07 * H, 0.02 * H);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(0, -0.9 * H, 0.074 * H, 0, TAU);
  ctx.fill();
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(s * 0.07 * H, -0.892 * H, 0.016 * H, 0.026 * H, 0, 0, TAU);
    ctx.fill();
  }
  // short dark hair (top + back of the head)
  ctx.fillStyle = "#17110e";
  ctx.beginPath();
  ctx.arc(0, -0.912 * H, 0.076 * H, Math.PI * 0.98, Math.PI * 2.02);
  ctx.quadraticCurveTo(0.05 * H, -0.872 * H, 0, -0.858 * H);
  ctx.quadraticCurveTo(-0.05 * H, -0.872 * H, -0.076 * H, -0.912 * H);
  ctx.fill();

  ctx.restore();
}

function drawBehindView(ctx, w, h, state) {
  const g = behindGeom(w, h);
  const p = clamp(state.p);
  const t = state.t;

  // subtle broadcast handheld drift + tiny push-in
  const driftX = Math.sin(t * 1.4) * w * 0.004 + Math.sin(t * 3.7) * w * 0.0012;
  const driftY = Math.cos(t * 1.1) * h * 0.003;
  ctx.save();
  ctx.translate(driftX, driftY);
  ctx.scale(1 + p * 0.03, 1 + p * 0.03);
  ctx.translate(-driftX, -driftY);

  // running player: from lower-left foreground toward the spot
  const runT = easeOutCubic(clamp(p / 0.95));
  const H = g.playerH;
  const startFeet = h * 1.045;
  const endFeet = h * 0.735;
  const feetY = lerp(startFeet, endFeet, runT);
  const startX = g.ballX - H * 0.52;
  const endX = g.ballX - H * 0.22;
  const px = lerp(startX, endX, runT) + Math.sin(p * 24) * H * 0.008 * (1 - runT);
  drawBackPlayer(ctx, px, feetY, H, p);

  ctx.restore();

  // focus-line glow from the spot toward the goal (broadcast telestration)
  const aim = clamp((p - 0.1) / 0.5);
  if (aim > 0) {
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.strokeStyle = `rgba(255,120,90,${0.28 * (1 - aim * 0.65)})`;
    ctx.lineWidth = Math.max(1.2, w * 0.0016);
    ctx.setLineDash([w * 0.012, w * 0.01]);
    ctx.beginPath();
    ctx.moveTo(g.ballX, g.ballY);
    ctx.lineTo(g.impactX, g.impactY);
    ctx.stroke();
    ctx.restore();
  }

  // scoreboard/GOAL celebration is handled by the HUD + last cut; keep this
  // view clean if the timeline holds here.
  if (state.goalDt > 0) {
    drawParticles(ctx, { ...g, playerH: g.goalH * 2.2, groundY: g.horizon }, state.goalDt);
    drawGoalText(ctx, g, state.goalDt);
  }
}

/* ==================================================================
   CAMERA B — "strike": tight run-up + strike close-up (side angle)
   ================================================================== */
function strikeGeom(w, h) {
  const groundY = h * 0.8;
  const goalW = Math.min(w * 0.4, h * 0.66);
  const goalH = goalW * 0.42;
  const goalX = w - goalW - Math.max(w * 0.05, 18);
  const goalY = groundY - goalH;
  const playerH = clamp(Math.min(h * 0.5, w * 1.05), 170, 560);
  const ballStartX = w * 0.43;
  const playerX = Math.max(playerH * 0.24, ballStartX - playerH * 0.46);
  const ballR = Math.max(6, playerH * 0.035);
  const impactX = goalX + goalW * 0.76;
  const impactY = goalY + goalH * 0.27;
  return { w, h, groundY, goalW, goalH, goalX, goalY, playerH, ballStartX, playerX, ballR, impactX, impactY };
}

function buildStrikeBackdrop(b, w, h) {
  const g = strikeGeom(w, h);
  const { groundY, goalX, goalW, ballStartX } = g;
  paintNightStand(b, w, h, groundY, { seed: 0x5712, redBias: 0.22, blueBias: 0.1, haze: 0.14, lightY: -h * 0.03 });
  paintPitchBands(b, w, h, groundY, h, 9, 1.55, 7);

  b.strokeStyle = "rgba(240,240,230,.2)";
  b.lineWidth = Math.max(1, w * 0.0012);
  b.beginPath();
  b.moveTo(0, groundY);
  b.lineTo(w, groundY);
  // penalty area trapezoid
  const pbL = Math.max(0, goalX - w * 0.26);
  const pbR = Math.min(w, goalX + goalW + w * 0.06);
  const bottomY = h * 1.02;
  b.moveTo(pbL, groundY);
  b.lineTo(pbL - w * 0.13, bottomY);
  b.moveTo(pbR, groundY);
  b.lineTo(pbR + w * 0.09, bottomY);
  b.moveTo(pbL - w * 0.11, h * 0.95);
  b.lineTo(pbR + w * 0.075, h * 0.95);
  b.stroke();

  // penalty spot
  b.fillStyle = "rgba(240,240,230,.28)";
  b.beginPath();
  b.ellipse(ballStartX, groundY + (h - groundY) * 0.075, Math.max(2, w * 0.005), Math.max(1, w * 0.0019), 0, 0, TAU);
  b.fill();

  paintVignette(b, w, h);
}

function drawStrikeView(ctx, w, h, state) {
  const g = strikeGeom(w, h);
  const p = clamp(state.p);
  // Map this cut's local progress onto the shared figure timeline:
  // 0.55 (mid run-up) ... 1.60 wind-up ... 1.72 strike ... 1.97 ball in flight
  const legacyT = 0.55 + p * 1.42;
  const push = 1 + 0.055 * easeOutCubic(p);
  const driftX = Math.sin(state.t * 1.9) * w * 0.0045 + Math.sin(state.t * 4.6) * w * 0.0013;
  const driftY = Math.cos(state.t * 1.5) * h * 0.004;

  ctx.save();
  ctx.translate(w / 2 + driftX, h / 2 + driftY);
  ctx.scale(push, push);
  ctx.translate(-w / 2, -h / 2);

  drawGoalAndNet(ctx, g, -1);
  drawKeeper(ctx, g, legacyT);
  drawPlayer(ctx, g, legacyT, 2.6);
  drawBall(ctx, g, legacyT, 2.6);

  // boot-meets-ball impact flash at the exact strike instant
  const strikeK = clamp((legacyT - 1.6) / 0.07) * (1 - clamp((legacyT - 1.72) / 0.16));
  if (strikeK > 0.01) {
    const fx = g.ballStartX + g.ballR * 0.4;
    const fy = g.groundY - g.ballR;
    const r = g.playerH * 0.2 * (0.6 + strikeK);
    const grad = ctx.createRadialGradient(fx, fy, 0, fx, fy, r);
    grad.addColorStop(0, `rgba(255,255,255,${0.75 * strikeK})`);
    grad.addColorStop(0.4, `rgba(255,150,110,${0.35 * strikeK})`);
    grad.addColorStop(1, "rgba(255,120,90,0)");
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(fx, fy, r, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  // speed lines trailing off the ball once it has left the boot
  if (legacyT > 1.74) {
    const u = clamp((legacyT - 1.72) / 0.88);
    const k = Math.min(1, u * 3.2);
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.strokeStyle = `rgba(255,220,200,${0.22 * k})`;
    ctx.lineWidth = Math.max(1, g.ballR * 0.14);
    ctx.lineCap = "round";
    for (let i = 0; i < 4; i++) {
      const oy = (i - 1.5) * g.ballR * 0.55;
      ctx.beginPath();
      ctx.moveTo(g.ballStartX - g.ballR * 2.4 - i * 8, g.groundY - g.ballR * 2.2 + oy);
      ctx.lineTo(g.ballStartX - g.ballR * 5.6 - i * 14, g.groundY - g.ballR * 1.7 + oy * 1.6);
      ctx.stroke();
    }
    ctx.restore();
  }
  ctx.restore();
}

/* ==================================================================
   CAMERA C — "goalnet": through-the-net goal-line cam
   ================================================================== */
function goalnetGeom(w, h) {
  const horizon = h * 0.36;
  const postL = w * 0.085;
  const postR = w * 0.915;
  const barY = h * 0.135;
  const lineY = h * 0.86;
  const gw = postR - postL;
  const gh = lineY - barY;
  const impactX = w * 0.675;
  const impactY = h * 0.43;
  const ballR = clamp(Math.min(w, h) * 0.085, 24, 72);
  const keeperH = clamp(Math.min(gh * 0.58, gw * 0.72), 130, 380);
  return {
    w,
    h,
    horizon,
    postL,
    postR,
    barY,
    lineY,
    gw,
    gh,
    impactX,
    impactY,
    ballR,
    keeperH,
    spotX: w * 0.44,
    spotY: horizon + (h - horizon) * 0.175,
    // fields shared with the particle / goal-text helpers
    goalX: postL,
    goalY: barY,
    goalW: gw,
    goalH: gh,
    groundY: lineY,
    playerH: keeperH,
  };
}

function buildGoalnetBackdrop(b, w, h) {
  const g = goalnetGeom(w, h);
  const { horizon } = g;
  paintNightStand(b, w, h, horizon, { seed: 0x60a1, redBias: 0.1, blueBias: 0.24, haze: 0.13, lightY: -h * 0.05 });
  paintPitchBands(b, w, h, horizon, h, 12, 1.78, 11);

  // far goal at the opposite end + far penalty box
  const fgw = Math.min(w * 0.2, h * 0.36);
  const fgh = fgw * 0.3;
  const fgx = w * 0.5 - fgw / 2;
  const fgy = horizon - fgh + 1;
  b.strokeStyle = "rgba(240,240,230,.16)";
  b.lineWidth = Math.max(1, w * 0.0012);
  b.beginPath();
  b.moveTo(w * 0.34, horizon + 1);
  b.lineTo(w * 0.24, h * 0.6);
  b.moveTo(w * 0.66, horizon + 1);
  b.lineTo(w * 0.76, h * 0.6);
  b.moveTo(w * 0.27, h * 0.52);
  b.lineTo(w * 0.73, h * 0.52);
  b.stroke();
  b.strokeStyle = "rgba(244,241,234,.5)";
  b.lineWidth = Math.max(1.5, w * 0.0022);
  b.beginPath();
  b.moveTo(fgx, horizon + 1);
  b.lineTo(fgx, fgy);
  b.lineTo(fgx + fgw, fgy);
  b.lineTo(fgx + fgw, horizon + 1);
  b.stroke();
  b.strokeStyle = "rgba(232,238,255,.1)";
  b.lineWidth = 1;
  for (let i = 1; i < 8; i++) {
    const x = fgx + (fgw * i) / 8;
    b.beginPath();
    b.moveTo(x, fgy);
    b.lineTo(x, horizon + 1);
    b.stroke();
  }
  for (let j = 1; j < 3; j++) {
    const y = fgy + (fgh * j) / 3;
    b.beginPath();
    b.moveTo(fgx, y);
    b.lineTo(fgx + fgw, y);
    b.stroke();
  }
  // far penalty spot
  b.fillStyle = "rgba(240,240,230,.3)";
  b.beginPath();
  b.ellipse(g.spotX, g.spotY + h * 0.004, Math.max(2, w * 0.003), Math.max(1, h * 0.0015), 0, 0, TAU);
  b.fill();
  // glow behind the goal mouth
  const mg = b.createRadialGradient(w * 0.5, h * 0.42, 0, w * 0.5, h * 0.42, Math.max(w, h) * 0.5);
  mg.addColorStop(0, "rgba(140,170,255,.05)");
  mg.addColorStop(1, "rgba(0,0,0,0)");
  b.fillStyle = mg;
  b.fillRect(0, 0, w, h);
  paintVignette(b, w, h);
}

function drawDistantTaker(ctx, g, goalDt) {
  const H = clamp(g.h * 0.16, 56, 132);
  const x = g.spotX - g.w * 0.035;
  const feetY = g.spotY + H * 0.02;
  const cel = goalDt > 0 ? smooth(clamp(goalDt / 0.3)) : 0;
  const hop = goalDt > 0 ? Math.sin(clamp(goalDt / 0.55) * Math.PI) * H * 0.14 : 0;

  ctx.save();
  ctx.translate(x, feetY);
  ctx.fillStyle = "rgba(0,0,0,.4)";
  ctx.beginPath();
  ctx.ellipse(0, hop + 2, H * 0.2, H * 0.05, 0, 0, TAU);
  ctx.fill();
  ctx.translate(0, -hop);

  // legs
  for (const s of [-1, 1]) {
    capsule(ctx, s * 0.05 * H, -0.45 * H, s * 0.065 * H, -0.2 * H, 0.06 * H, s < 0 ? "#5f3b2b" : "#7a4b36");
    capsule(ctx, s * 0.065 * H, -0.2 * H, s * 0.075 * H, -0.03 * H, 0.05 * H, "#e9e5db");
    capsule(ctx, s * 0.065 * H, -0.2 * H, s * 0.068 * H, -0.145 * H, 0.053 * H, "#b31c13");
    ctx.fillStyle = "#0c0c10";
    ctx.beginPath();
    ctx.ellipse(s * 0.08 * H, -0.02 * H, 0.045 * H, 0.024 * H, 0, 0, TAU);
    ctx.fill();
  }
  // shorts + red jersey
  ctx.fillStyle = "#f4f1ea";
  roundedRect(ctx, -0.085 * H, -0.5 * H, 0.17 * H, 0.13 * H, 0.03 * H);
  ctx.fill();
  ctx.fillStyle = "#DA291C";
  roundedRect(ctx, -0.1 * H, -0.78 * H, 0.2 * H, 0.31 * H, 0.05 * H);
  ctx.fill();
  ctx.fillStyle = "#fff";
  ctx.font = `900 ${Math.round(0.1 * H)}px Anton, Impact, "Arial Black", sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("7", 0, -0.63 * H);

  // arms swing up to celebrate once the goal goes in
  for (const s of [-1, 1]) {
    const a = lerp(s * 0.35, s * 2.74, cel);
    const sx = s * 0.09 * H;
    const sy = -0.73 * H;
    const ex = sx + Math.sin(a) * 0.15 * H;
    const ey = sy + Math.cos(a) * 0.15 * H;
    const hx = ex + Math.sin(a + s * 0.2) * 0.13 * H;
    const hy = ey + Math.cos(a + s * 0.2) * 0.13 * H;
    capsule(ctx, sx, sy, ex, ey, 0.062 * H, "#DA291C");
    capsule(ctx, ex, ey, hx, hy, 0.042 * H, "#7a4b36");
  }
  // head
  ctx.fillStyle = "#7a4b36";
  ctx.beginPath();
  ctx.arc(0, -0.86 * H, 0.068 * H, 0, TAU);
  ctx.fill();
  ctx.fillStyle = "#15100d";
  ctx.beginPath();
  ctx.arc(0, -0.875 * H, 0.07 * H, Math.PI, TAU);
  ctx.fill();
  ctx.restore();
}

/* lime keeper seen from behind, diving across the goal line */
function drawGoalLineKeeper(ctx, g, p) {
  const H = g.keeperH;
  const baseX = g.postL + g.gw * 0.47;
  const floorY = g.lineY - H * 0.02;
  const dive = smooth(clamp((p - 0.46) / 0.34));
  const jump = Math.sin(dive * Math.PI) * H * 0.07;
  const kx = baseX - dive * g.gw * 0.16;
  const ky = floorY - jump;

  // shadow on the goal line
  ctx.save();
  ctx.fillStyle = "rgba(0,0,0,.45)";
  ctx.beginPath();
  ctx.ellipse(kx - dive * H * 0.1, floorY + 4, H * (0.2 + dive * 0.22), H * 0.045, 0, 0, TAU);
  ctx.fill();
  ctx.restore();

  // origin at torso centre so the dive rotates around the hips
  ctx.save();
  ctx.translate(kx, ky - H * 0.5);
  ctx.rotate(-dive * 1.18);

  const lime = "#c8f24a";
  const limeD = "#93bd2c";
  const dark = "#10151c";
  const skin = "#7a4a36";
  const skinFar = "#5f3b2b";
  const white = "#f4f1ea";

  // legs
  for (const s of [-1, 1]) {
    const hipX = s * 0.052 * H;
    const kneeX = s * 0.07 * H - dive * 0.03 * H;
    const footX = s * 0.078 * H - dive * 0.07 * H;
    capsule(ctx, hipX, 0.15 * H, kneeX, 0.34 * H, 0.072 * H, dark);
    capsule(ctx, kneeX, 0.34 * H, footX, 0.5 * H, 0.056 * H, s < 0 ? "#82aa26" : limeD);
    ctx.fillStyle = "#0a0c10";
    ctx.beginPath();
    ctx.ellipse(footX, 0.512 * H, 0.052 * H, 0.028 * H, 0, 0, TAU);
    ctx.fill();
  }

  // shorts
  ctx.fillStyle = dark;
  roundedRect(ctx, -0.098 * H, 0.01 * H, 0.196 * H, 0.15 * H, 0.04 * H);
  ctx.fill();

  // lime jersey (back view)
  const jersey = ctx.createLinearGradient(-0.1 * H, -0.3 * H, 0.1 * H, 0.04 * H);
  jersey.addColorStop(0, lime);
  jersey.addColorStop(0.55, "#b6e33f");
  jersey.addColorStop(1, limeD);
  ctx.fillStyle = jersey;
  roundedRect(ctx, -0.108 * H, -0.3 * H, 0.216 * H, 0.34 * H, 0.058 * H);
  ctx.fill();
  ctx.fillStyle = dark;
  ctx.font = `900 ${Math.round(0.15 * H)}px Anton, Impact, "Arial Black", sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("1", 0, -0.12 * H);

  // arms: relaxed at the sides, then both reach up-left into the dive
  for (const s of [-1, 1]) {
    const far = s < 0;
    const a = lerp(s * 0.36, s < 0 ? -2.42 : -2.02, dive);
    const bend = s < 0 ? 0.18 : -0.18;
    const sx = s * 0.1 * H;
    const sy = -0.255 * H;
    const ex = sx + Math.sin(a) * 0.17 * H;
    const ey = sy + Math.cos(a) * 0.17 * H;
    const hx = ex + Math.sin(a + bend) * 0.15 * H;
    const hy = ey + Math.cos(a + bend) * 0.15 * H;
    capsule(ctx, sx, sy, lerp(sx, ex, 0.72), lerp(sy, ey, 0.72), 0.064 * H, far ? limeD : lime);
    capsule(ctx, ex, ey, hx, hy, 0.044 * H, far ? skinFar : skin);
    ctx.fillStyle = far ? "#d9d5cb" : white;
    ctx.beginPath();
    ctx.arc(hx, hy, 0.04 * H, 0, TAU);
    ctx.fill();
  }

  // neck + head from behind
  ctx.fillStyle = skin;
  roundedRect(ctx, -0.032 * H, -0.36 * H, 0.064 * H, 0.08 * H, 0.02 * H);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(0, -0.415 * H, 0.07 * H, 0, TAU);
  ctx.fill();
  ctx.fillStyle = "#15100d";
  ctx.beginPath();
  ctx.arc(0, -0.428 * H, 0.072 * H, Math.PI * 0.98, Math.PI * 2.02);
  ctx.quadraticCurveTo(0.046 * H, -0.386 * H, 0, -0.372 * H);
  ctx.quadraticCurveTo(-0.046 * H, -0.386 * H, -0.072 * H, -0.428 * H);
  ctx.fill();

  ctx.restore();
}

function drawNetcamNet(ctx, g, goalDt, t) {
  const { w, h, postL, postR, barY, lineY, impactX, impactY } = g;
  const gw = postR - postL;
  const gh = lineY - barY;
  const ripple = goalDt > 0 ? Math.exp(-goalDt * 2.05) : 0;
  const idle = Math.sin(t * 1.3) * gw * 0.002;

  const netPoint = (u, v) => {
    let x = postL + u * gw;
    let y = barY + v * gh;
    const sag = Math.sin(u * Math.PI) * Math.sin(v * Math.PI);
    x += sag * idle * 0.5;
    y += sag * gw * 0.006;
    if (goalDt > 0) {
      const dx = x - impactX;
      const dy = y - impactY;
      const d = Math.hypot(dx, dy) || 1;
      const decay = Math.exp(-d / (gw * 0.27));
      const wave = Math.sin(goalDt * 21 - d * 0.045) * ripple * decay;
      const bulge = ripple * decay;
      x += (dx / d) * wave * gw * 0.07;
      y += (dy / d) * wave * gh * 0.085 + bulge * gh * 0.05;
    }
    return [x, y];
  };

  ctx.save();
  // darken the goal mouth so the mesh reads against the pitch
  ctx.fillStyle = "rgba(2,4,10,.24)";
  ctx.fillRect(postL, barY, gw, gh);

  ctx.strokeStyle = "rgba(234,240,255,.24)";
  ctx.lineWidth = Math.max(0.8, w * 0.0013);
  ctx.lineJoin = "round";
  const cols = w < 640 ? 16 : 26;
  const rows = w < 640 ? 12 : 17;
  for (let i = 0; i <= cols; i++) {
    const u = i / cols;
    ctx.beginPath();
    for (let j = 0; j <= 16; j++) {
      const [x, y] = netPoint(u, j / 16);
      j ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
    }
    ctx.stroke();
  }
  for (let j = 0; j <= rows; j++) {
    const v = j / rows;
    ctx.beginPath();
    for (let i = 0; i <= 22; i++) {
      const [x, y] = netPoint(i / 22, v);
      i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
    }
    ctx.stroke();
  }

  // frame: posts + crossbar in the foreground
  ctx.strokeStyle = "#f6f3ec";
  ctx.lineWidth = Math.max(8, w * 0.013);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.shadowColor = "rgba(255,255,255,.4)";
  ctx.shadowBlur = 16;
  ctx.beginPath();
  ctx.moveTo(postL, lineY + h * 0.03);
  ctx.lineTo(postL, barY);
  ctx.lineTo(postR, barY);
  ctx.lineTo(postR, lineY + h * 0.03);
  ctx.stroke();
  ctx.restore();

  // impact flash
  if (goalDt > 0 && goalDt < 0.5) {
    const k = 1 - goalDt / 0.5;
    const r = g.ballR * 2 + goalDt * gw * 0.45;
    const grad = ctx.createRadialGradient(impactX, impactY, 0, impactX, impactY, r);
    grad.addColorStop(0, `rgba(255,255,255,${0.55 * k})`);
    grad.addColorStop(0.35, `rgba(255,120,90,${0.3 * k})`);
    grad.addColorStop(1, "rgba(255,80,60,0)");
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(impactX, impactY, r, 0, TAU);
    ctx.fill();
    ctx.restore();
  }
}

function drawNetcamBall(ctx, g, p, goalDt) {
  const x0 = g.spotX - g.w * 0.045;
  const y0 = g.spotY - g.ballR * 0.25;
  const r0 = Math.max(3, g.ballR * 0.15);
  const pos = (u) => {
    const uu = clamp(u);
    const e = Math.pow(uu, 0.92);
    return {
      x: lerp(x0, g.impactX, e) + Math.sin(e * Math.PI) * g.w * 0.045,
      y: lerp(y0, g.impactY, e) - Math.sin(e * Math.PI) * g.h * 0.055,
      r: lerp(r0, g.ballR, Math.pow(uu, 2.1)),
    };
  };

  ctx.save();
  if (goalDt <= 0) {
    const u = clamp(p);
    for (let i = 6; i >= 1; i--) {
      const q = pos(u - i * 0.028);
      ctx.fillStyle = `rgba(255,150,120,${0.16 * (1 - i / 8)})`;
      ctx.beginPath();
      ctx.arc(q.x, q.y, q.r * (1 - i * 0.04), 0, TAU);
      ctx.fill();
    }
    const q = pos(u);
    if (u > 0.6) {
      const k = (u - 0.6) / 0.4;
      ctx.strokeStyle = `rgba(255,235,220,${0.25 * k})`;
      ctx.lineWidth = Math.max(1, q.r * 0.08);
      ctx.lineCap = "round";
      for (let i = 0; i < 3; i++) {
        const a = Math.PI * (0.75 + i * 0.12);
        ctx.beginPath();
        ctx.moveTo(q.x + Math.cos(a) * q.r * 1.15, q.y + Math.sin(a) * q.r * 1.15);
        ctx.lineTo(q.x + Math.cos(a) * q.r * (2.4 + k * 1.6), q.y + Math.sin(a) * q.r * (2.4 + k * 1.6));
        ctx.stroke();
      }
    }
    drawBallShape(ctx, q.x, q.y, q.r, u * 26);
  } else {
    const drop = easeOutCubic(clamp(goalDt / 0.62));
    const restY = g.impactY + g.h * 0.135;
    const bounce = Math.max(0, Math.sin(clamp((goalDt - 0.62) / 0.5) * Math.PI)) * g.h * 0.018;
    const bx = g.impactX + Math.sin(goalDt * 8.5) * g.ballR * 0.22 * Math.exp(-goalDt * 3.2) + drop * g.ballR * 0.3;
    const by = lerp(g.impactY, restY, drop) - bounce;
    ctx.fillStyle = "rgba(0,0,0,.3)";
    ctx.beginPath();
    ctx.ellipse(bx + g.ballR * 0.2, Math.min(restY + g.ballR * 0.9, g.lineY - 4), g.ballR * 0.95, g.ballR * 0.3, 0, 0, TAU);
    ctx.fill();
    drawBallShape(ctx, bx, by, g.ballR * 0.96, 26 + goalDt * 5.5);
  }
  ctx.restore();
}

function drawGoalnetView(ctx, w, h, state) {
  const g = goalnetGeom(w, h);
  const p = state.reduced ? 1 : clamp(state.p);
  const goalDt = state.goalDt;

  let sx = 0;
  let sy = 0;
  if (goalDt > 0 && goalDt < 0.55) {
    const k = Math.exp(-goalDt * 8);
    sx = Math.sin(goalDt * 95) * Math.max(2, w * 0.0045) * k;
    sy = Math.cos(goalDt * 78) * Math.max(1.5, h * 0.004) * k;
  }

  ctx.save();
  ctx.translate(sx, sy);
  const push = 1 + p * 0.035;
  ctx.translate(w * 0.53, h * 0.42);
  ctx.scale(push, push);
  ctx.translate(-w * 0.53, -h * 0.42);

  drawDistantTaker(ctx, g, goalDt);
  drawGoalLineKeeper(ctx, g, p);
  drawNetcamNet(ctx, g, goalDt, state.t);
  drawNetcamBall(ctx, g, p, goalDt);
  drawParticles(ctx, g, goalDt);
  ctx.restore();

  drawGoalText(ctx, { w, h }, goalDt);
}

/* ---------- backdrop cache + dispatcher used by CameraDirector ---------- */
const BACKDROP_PAINTERS = {
  behind: buildBehindBackdrop,
  strike: buildStrikeBackdrop,
  goalnet: buildGoalnetBackdrop,
};

export function buildViewBackdrop(view, w, h, dpr) {
  const id = VIEW_IDS.includes(view) ? view : "behind";
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w * dpr));
  c.height = Math.max(1, Math.round(h * dpr));
  const b = c.getContext("2d");
  if (!b) return c;
  b.setTransform(dpr, 0, 0, dpr, 0, 0);
  b.clearRect(0, 0, w, h);
  BACKDROP_PAINTERS[id](b, w, h);
  return c;
}

export function drawView(ctx, view, w, h, backdrop, state) {
  const id = VIEW_IDS.includes(view) ? view : "behind";
  if (backdrop) ctx.drawImage(backdrop, 0, 0, w, h);
  if (id === "behind") drawBehindView(ctx, w, h, state);
  else if (id === "strike") drawStrikeView(ctx, w, h, state);
  else drawGoalnetView(ctx, w, h, state);
}
