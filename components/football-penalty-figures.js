/* ------------------------------------------------------------------
   football-penalty-figures.js
   Pure Canvas-2D drawing helpers for the football preloader.

   Everything here is procedural vector art (no raster assets, no real
   player likeness, no official club crest). Palette:
   #DA291C red / white kit accents, abstract rival sheet colours live in CSS.
   ------------------------------------------------------------------ */

export const TAU = Math.PI * 2;

export const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (t) => {
  t = clamp(t);
  return t * t * (3 - 2 * t);
};
export const easeOutCubic = (t) => 1 - Math.pow(1 - clamp(t), 3);
export const easeInOutCubic = (t) => {
  t = clamp(t);
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
};

export function mulberry32(seed) {
  let a = seed | 0;
  return function () {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function capsule(ctx, x1, y1, x2, y2, width, color) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
}

export function roundedRect(ctx, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function solveLimb(x, y, angle, bend, upper, lower) {
  const jx = x + Math.sin(angle) * upper;
  const jy = y + Math.cos(angle) * upper;
  const endAngle = angle - bend;
  const ex = jx + Math.sin(endAngle) * lower;
  const ey = jy + Math.cos(endAngle) * lower;
  return { jx, jy, ex, ey, endAngle };
}

/* ---------- goal + rippling net ---------- */
export function drawGoalAndNet(ctx, g, goalDt) {
  const { goalX: gx, goalY: gy, goalW: gw, goalH: gh, groundY, impactX, impactY } = g;
  const ripple = goalDt > 0 ? Math.exp(-goalDt * 2.25) : 0;

  // dark interior so the white net reads
  ctx.save();
  ctx.fillStyle = "rgba(2,4,8,.34)";
  ctx.fillRect(gx, gy, gw, gh);

  const netPoint = (px, py) => {
    const u = (px - gx) / gw;
    const v = (py - gy) / gh;
    const sag = Math.sin(u * Math.PI) * Math.sin(v * Math.PI) * gw * 0.012;
    let x = px + sag;
    let y = py + sag * 0.4;
    if (goalDt > 0) {
      const dx = px - impactX;
      const dy = py - impactY;
      const d = Math.hypot(dx, dy) || 1;
      const decay = Math.exp(-d / (gw * 0.34));
      const wave = Math.sin(goalDt * 18 - d * 0.07) * ripple * decay;
      x += (dx / d) * wave * gw * 0.085;
      y += (dy / d) * wave * gh * 0.12 + wave * gh * 0.05;
    }
    return [x, y];
  };

  ctx.strokeStyle = "rgba(232,238,255,.24)";
  ctx.lineWidth = Math.max(0.8, gw * 0.0016);
  ctx.lineJoin = "round";

  const cols = Math.max(10, Math.round(gw / Math.max(10, g.playerH * 0.055)));
  for (let i = 0; i <= cols; i++) {
    const x = gx + (gw * i) / cols;
    ctx.beginPath();
    for (let j = 0; j <= 12; j++) {
      const y = gy + (gh * j) / 12;
      const [rx, ry] = netPoint(x, y);
      j ? ctx.lineTo(rx, ry) : ctx.moveTo(rx, ry);
    }
    ctx.stroke();
  }

  const rows = Math.max(8, Math.round(gh / Math.max(8, g.playerH * 0.045)));
  for (let i = 0; i <= rows; i++) {
    const y = gy + (gh * i) / rows;
    ctx.beginPath();
    for (let j = 0; j <= 16; j++) {
      const x = gx + (gw * j) / 16;
      const [rx, ry] = netPoint(x, y);
      j ? ctx.lineTo(rx, ry) : ctx.moveTo(rx, ry);
    }
    ctx.stroke();
  }

  // side-net depth on the right
  const depth = gw * 0.13;
  ctx.strokeStyle = "rgba(232,238,255,.12)";
  ctx.beginPath();
  ctx.moveTo(gx + gw, gy);
  ctx.lineTo(gx + gw + depth, gy + gh * 0.12);
  ctx.lineTo(gx + gw + depth, groundY - gh * 0.06);
  ctx.lineTo(gx + gw, groundY);
  for (let i = 1; i < 4; i++) {
    const k = i / 4;
    ctx.moveTo(gx + gw, lerp(gy, groundY, k));
    ctx.lineTo(gx + gw + depth, lerp(gy + gh * 0.12, groundY - gh * 0.06, k));
  }
  ctx.stroke();

  // frame: posts + crossbar
  ctx.strokeStyle = "#f4f1ea";
  ctx.lineWidth = Math.max(4, gw * 0.013);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.shadowColor = "rgba(255,255,255,.45)";
  ctx.shadowBlur = 12;
  ctx.beginPath();
  ctx.moveTo(gx, groundY);
  ctx.lineTo(gx, gy);
  ctx.lineTo(gx + gw, gy);
  ctx.lineTo(gx + gw, groundY);
  ctx.stroke();
  ctx.restore();

  // impact flash
  if (goalDt > 0 && goalDt < 0.45) {
    const k = 1 - goalDt / 0.45;
    const r = gw * (0.16 + goalDt * 1.15);
    const grad = ctx.createRadialGradient(impactX, impactY, 0, impactX, impactY, r);
    grad.addColorStop(0, `rgba(255,255,255,${0.62 * k})`);
    grad.addColorStop(0.35, `rgba(255,120,90,${0.32 * k})`);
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

/* ---------- keeper ---------- */
export function drawKeeper(ctx, g, t) {
  // Keep the keeper proportional to the goal on narrow phones too, otherwise
  // a full-size keeper would overlap the penalty taker on a 390px viewport.
  const H = Math.min(g.playerH * 0.72, g.goalH * 1.75);
  const groundY = g.groundY;
  const dive = smooth((t - 1.9) / 0.55);
  const dir = -1; // dives toward the penalty taker, ball bends into the far corner
  const baseX = g.goalX + g.goalW * 0.47;
  const x = baseX + dir * dive * g.goalW * 0.28;
  const y = groundY - Math.sin(dive * Math.PI) * H * 0.08;

  ctx.save();
  ctx.fillStyle = "rgba(0,0,0,.4)";
  ctx.beginPath();
  ctx.ellipse(x, groundY + 2, H * 0.19, H * 0.026, 0, 0, TAU);
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.translate(x, y - H * 0.46);
  ctx.rotate(dir * dive * 1.02);

  const green = "#c8f24a";
  const greenD = "#93bd2c";
  const dark = "#0c1117";
  const tights = "#2a3745";
  const white = "#f4f1ea";
  const skin = "#7a4a36";
  const shoulderY = -0.29 * H;

  // legs (slate tights / green socks / dark boots) — slate stays readable on the night stand
  for (const side of [-1, 1]) {
    const hipX = side * 0.042 * H;
    const kneeX = side * 0.06 * H + dive * side * 0.02 * H;
    const footX = side * 0.07 * H + dive * side * 0.04 * H;
    capsule(ctx, hipX, 0, kneeX, 0.22 * H, 0.06 * H, side < 0 ? "#222d3a" : tights);
    capsule(ctx, kneeX, 0.22 * H, footX, 0.46 * H, 0.048 * H, side < 0 ? "#82aa26" : greenD);
    ctx.fillStyle = dark;
    ctx.beginPath();
    ctx.ellipse(footX, 0.475 * H, 0.045 * H, 0.026 * H, 0, 0, TAU);
    ctx.fill();
  }

  // shorts + torso
  ctx.fillStyle = dark;
  roundedRect(ctx, -0.085 * H, -0.055 * H, 0.17 * H, 0.14 * H, 0.04 * H);
  ctx.fill();
  const jersey = ctx.createLinearGradient(-0.08 * H, shoulderY, 0.08 * H, 0);
  jersey.addColorStop(0, greenD);
  jersey.addColorStop(0.5, green);
  jersey.addColorStop(1, greenD);
  ctx.fillStyle = jersey;
  roundedRect(ctx, -0.085 * H, shoulderY, 0.17 * H, 0.31 * H, 0.055 * H);
  ctx.fill();

  // arms / gloves
  const drawArm = (sx, angle, bend, far) => {
    const L1 = 0.17 * H;
    const L2 = 0.16 * H;
    const ex = sx + Math.sin(angle) * L1;
    const ey = shoulderY + 0.02 * H + Math.cos(angle) * L1;
    const la = angle + bend * (sx < 0 ? 1 : -1);
    const hx = ex + Math.sin(la) * L2;
    const hy = ey + Math.cos(la) * L2;
    capsule(ctx, sx, shoulderY + 0.02 * H, ex, ey, 0.05 * H, far ? greenD : green);
    capsule(ctx, ex, ey, hx, hy, 0.042 * H, far ? greenD : green);
    ctx.fillStyle = far ? "#d9d5cb" : white;
    ctx.beginPath();
    ctx.arc(hx, hy, 0.034 * H, 0, TAU);
    ctx.fill();
  };
  const armL = lerp(-2.0, -2.72, dive);
  const armR = lerp(2.0, -1.95 + TAU, dive);
  drawArm(-0.072 * H, armL, lerp(0.4, 0.16, dive), true);
  drawArm(0.072 * H, armR, lerp(0.4, 0.16, dive), false);

  // head
  ctx.fillStyle = skin;
  ctx.beginPath();
  ctx.arc(0, -0.375 * H, 0.064 * H, 0, TAU);
  ctx.fill();
  ctx.fillStyle = "#15100d";
  ctx.beginPath();
  ctx.arc(0, -0.383 * H, 0.066 * H, Math.PI, TAU);
  ctx.fill();

  ctx.restore();
}

/* ---------- red/white kit player ---------- */
export function drawPlayer(ctx, g, t, goalAt) {
  const H = g.playerH;
  const groundY = g.groundY;

  const runT = easeOutCubic(clamp(t / 1.35));
  const follow = smooth(clamp((t - 1.72) / 0.4));
  const x = lerp(g.playerX - H * 0.5, g.playerX, runT) + H * 0.055 * follow;

  const runAmp = 1 - smooth(clamp((t - 1.22) / 0.22));
  const p = t * 12.8;
  const windup = smooth(clamp((t - 1.28) / 0.32));
  const strike = smooth(clamp((t - 1.6) / 0.13));
  const cel = smooth(clamp((t - goalAt) / 0.32));
  const jump = Math.sin(clamp((t - goalAt) / 0.55) * Math.PI) * H * 0.05;
  const y = groundY - jump;

  // legs: run cycle -> plant + wind-up -> strike -> follow-through -> celebrate
  let rThigh = 0.62 * Math.sin(p + Math.PI) * runAmp;
  let rKnee = Math.max(0, -Math.cos(p + Math.PI)) * 1.15 * runAmp;
  rThigh = lerp(rThigh, -0.95, windup);
  rKnee = lerp(rKnee, 1.35, windup);
  rThigh = lerp(rThigh, 1.05, strike);
  rKnee = lerp(rKnee, 0.1, strike);
  rThigh = lerp(rThigh, 1.28, follow);
  rKnee = lerp(rKnee, 0.02, follow);
  rThigh = lerp(rThigh, 0.2, cel);
  rKnee = lerp(rKnee, 0.12, cel);

  let lThigh = 0.62 * Math.sin(p) * runAmp;
  let lKnee = Math.max(0, -Math.cos(p)) * 1.15 * runAmp;
  lThigh = lerp(lThigh, 0.06, windup);
  lKnee = lerp(lKnee, 0.08, windup);
  lThigh = lerp(lThigh, -0.12, cel);
  lKnee = lerp(lKnee, 0.08, cel);

  // arms: opposite swing -> balance -> both raised
  let lArm = -0.62 * Math.sin(p) * runAmp;
  let rArm = 0.62 * Math.sin(p) * runAmp;
  lArm = lerp(lArm, -1.25, windup);
  rArm = lerp(rArm, 0.75, windup);
  lArm = lerp(lArm, -1.55, strike);
  rArm = lerp(rArm, 0.65, strike);
  lArm = lerp(lArm, -2.45, cel);
  rArm = lerp(rArm, 2.45, cel);

  const elbow = lerp(0.85 * runAmp + 0.15, 0.45, windup);
  let lElbow = lerp(elbow, 0.35, strike);
  let rElbow = lerp(elbow, 0.45, strike);
  lElbow = lerp(lElbow, 0.1, cel);
  rElbow = lerp(rElbow, 0.1, cel);

  ctx.save();
  ctx.translate(x, y);

  // ground shadow
  const shadowScale = 1 - clamp(jump / (H * 0.08)) * 0.35;
  ctx.fillStyle = "rgba(0,0,0,.48)";
  ctx.beginPath();
  ctx.ellipse(0, 3, H * 0.17 * shadowScale, H * 0.027 * shadowScale, 0, 0, TAU);
  ctx.fill();

  const hipY = -0.45 * H;
  const shoulderY = -0.77 * H;
  const hipTopY = -0.46 * H;
  const leanX = H * 0.035 * Math.sin(clamp((t - 1.28) / 0.45) * Math.PI);
  const skin = "#7a4b36";
  const skinFar = "#5f3b2b";
  const sock = "#f6f3ea";
  const sockFar = "#d8d4ca";
  const red = "#DA291C";
  const redFar = "#b31c13";

  const drawLeg = (hipOffset, thighA, kneeBend, far) => {
    const L1 = 0.23 * H;
    const L2 = 0.22 * H;
    const hx = hipOffset;
    const sol = solveLimb(hx, hipY, thighA, kneeBend, L1, L2);
    capsule(ctx, hx, hipY, sol.jx, sol.jy, 0.062 * H, far ? skinFar : skin);
    capsule(ctx, sol.jx, sol.jy, sol.ex, sol.ey, 0.05 * H, far ? sockFar : sock);
    const bx = lerp(sol.jx, sol.ex, 0.2);
    const by = lerp(sol.jy, sol.ey, 0.2);
    capsule(ctx, sol.jx, sol.jy, bx, by, 0.054 * H, far ? redFar : red);
    ctx.fillStyle = far ? "#070709" : "#0c0c10";
    ctx.beginPath();
    ctx.ellipse(sol.ex + 0.016 * H, sol.ey + 0.006 * H, 0.05 * H, 0.027 * H, sol.endAngle * 0.35, 0, TAU);
    ctx.fill();
  };

  // far leg -> near leg
  drawLeg(-0.04 * H, lThigh, lKnee, true);
  drawLeg(0.04 * H, rThigh, rKnee, false);

  // white shorts
  ctx.fillStyle = "#f4f1ea";
  roundedRect(ctx, -0.078 * H, hipTopY - 0.035 * H, 0.156 * H, 0.145 * H, 0.035 * H);
  ctx.fill();
  ctx.strokeStyle = red;
  ctx.lineWidth = 0.012 * H;
  ctx.beginPath();
  ctx.moveTo(-0.07 * H, hipTopY + 0.01 * H);
  ctx.lineTo(-0.07 * H, hipTopY + 0.095 * H);
  ctx.moveTo(0.07 * H, hipTopY + 0.01 * H);
  ctx.lineTo(0.07 * H, hipTopY + 0.095 * H);
  ctx.stroke();

  // red jersey
  const jersey = ctx.createLinearGradient(-0.09 * H, shoulderY, 0.09 * H, hipTopY + 0.05 * H);
  jersey.addColorStop(0, "#ef3a2a");
  jersey.addColorStop(0.55, red);
  jersey.addColorStop(1, redFar);
  ctx.fillStyle = jersey;
  ctx.beginPath();
  ctx.moveTo(-0.088 * H + leanX, shoulderY + 0.01 * H);
  ctx.quadraticCurveTo(leanX, shoulderY - 0.024 * H, 0.088 * H + leanX, shoulderY + 0.01 * H);
  ctx.quadraticCurveTo(0.102 * H, shoulderY + 0.1 * H, 0.078 * H, hipTopY + 0.03 * H);
  ctx.quadraticCurveTo(0, hipTopY + 0.06 * H, -0.078 * H, hipTopY + 0.03 * H);
  ctx.quadraticCurveTo(-0.102 * H, shoulderY + 0.1 * H, -0.088 * H + leanX, shoulderY + 0.01 * H);
  ctx.closePath();
  ctx.fill();

  // white collar V
  ctx.strokeStyle = "rgba(255,255,255,.92)";
  ctx.lineWidth = 0.014 * H;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(leanX - 0.046 * H, shoulderY + 0.022 * H);
  ctx.lineTo(leanX, shoulderY + 0.078 * H);
  ctx.lineTo(leanX + 0.046 * H, shoulderY + 0.022 * H);
  ctx.stroke();

  // number 7
  ctx.save();
  ctx.fillStyle = "rgba(255,255,255,.95)";
  ctx.font = `900 ${Math.round(0.118 * H)}px Anton, Impact, "Arial Black", sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("7", leanX * 0.6, (shoulderY + hipTopY) / 2 + 0.034 * H);
  ctx.restore();

  // head
  const headX = leanX * 1.4;
  const headY = -0.878 * H;
  ctx.fillStyle = skin;
  ctx.beginPath();
  ctx.arc(headX, headY, 0.07 * H, 0, TAU);
  ctx.fill();
  ctx.fillStyle = "#17110e";
  ctx.beginPath();
  ctx.arc(headX, headY - 0.01 * H, 0.072 * H, Math.PI * 1.02, Math.PI * 1.98);
  ctx.fill();
  ctx.fillStyle = skin;
  ctx.beginPath();
  ctx.arc(headX + 0.062 * H, headY + 0.012 * H, 0.017 * H, 0, TAU);
  ctx.fill();

  const drawArm = (sx, angle, bend, far) => {
    const L1 = 0.17 * H;
    const L2 = 0.16 * H;
    const sy = shoulderY + 0.035 * H;
    const ex = sx + Math.sin(angle) * L1;
    const ey = sy + Math.cos(angle) * L1;
    const la = angle + bend * (sx < 0 ? 1 : -1);
    const hx = ex + Math.sin(la) * L2;
    const hy = ey + Math.cos(la) * L2;
    const armSkin = far ? skinFar : skin;
    const sleeve = far ? redFar : red;
    capsule(ctx, sx, sy, ex, ey, 0.044 * H, armSkin);
    // short sleeve + white cuff
    const mx = lerp(sx, ex, 0.58);
    const my = lerp(sy, ey, 0.58);
    capsule(ctx, sx, sy, mx, my, 0.064 * H, sleeve);
    capsule(ctx, lerp(sx, ex, 0.5), lerp(sy, ey, 0.5), mx, my, 0.067 * H, "#f4f1ea");
    capsule(ctx, ex, ey, hx, hy, 0.036 * H, armSkin);
    ctx.fillStyle = armSkin;
    ctx.beginPath();
    ctx.arc(hx, hy, 0.027 * H, 0, TAU);
    ctx.fill();
  };
  drawArm(-0.078 * H + leanX, lArm, lElbow, true);
  drawArm(0.078 * H + leanX, rArm, rElbow, false);

  ctx.restore();
}

/* ---------- ball ---------- */
function ballPath(g, u) {
  const p0 = { x: g.ballStartX, y: g.groundY - g.ballR };
  const p3 = { x: g.impactX, y: g.impactY };
  const p1 = { x: lerp(p0.x, p3.x, 0.38), y: p0.y - g.playerH * 1.05 };
  const p2 = { x: lerp(p0.x, p3.x, 0.72), y: p3.y - g.playerH * 0.75 };
  const v = 1 - u;
  return {
    x: v * v * v * p0.x + 3 * v * v * u * p1.x + 3 * v * u * u * p2.x + u * u * u * p3.x,
    y: v * v * v * p0.y + 3 * v * v * u * p1.y + 3 * v * u * u * p2.y + u * u * u * p3.y,
  };
}

export function drawBallShape(ctx, x, y, r, spin) {
  ctx.save();
  ctx.translate(x, y);
  const grad = ctx.createRadialGradient(-r * 0.3, -r * 0.35, r * 0.1, 0, 0, r * 1.05);
  grad.addColorStop(0, "#ffffff");
  grad.addColorStop(0.7, "#f2eee4");
  grad.addColorStop(1, "#c9c3b6");
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, TAU);
  ctx.fill();
  // pentagon patches
  ctx.fillStyle = "#141418";
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.24, 0, TAU);
  ctx.fill();
  for (let k = 0; k < 5; k++) {
    const a = spin + (k * TAU) / 5;
    const px = Math.cos(a) * r * 0.62;
    const py = Math.sin(a) * r * 0.62;
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(a);
    ctx.beginPath();
    for (let i = 0; i < 5; i++) {
      const pa = (i * TAU) / 5 - Math.PI / 2;
      const vx = Math.cos(pa) * r * 0.2;
      const vy = Math.sin(pa) * r * 0.2;
      i ? ctx.lineTo(vx, vy) : ctx.moveTo(vx, vy);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  ctx.strokeStyle = "rgba(0,0,0,.18)";
  ctx.lineWidth = Math.max(0.7, r * 0.06);
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.98, 0, TAU);
  ctx.stroke();
  ctx.restore();
}

export function drawBall(ctx, g, t, goalAt) {
  const startT = 1.72;
  const r = g.ballR;
  ctx.save();
  if (t < startT) {
    const by = g.groundY - r;
    ctx.fillStyle = "rgba(0,0,0,.42)";
    ctx.beginPath();
    ctx.ellipse(g.ballStartX + r * 0.5, g.groundY + 1, r * 1.4, r * 0.38, 0, 0, TAU);
    ctx.fill();
    drawBallShape(ctx, g.ballStartX, by, r, 0.4);
  } else if (t < goalAt) {
    const u = clamp((t - startT) / (goalAt - startT));
    // motion trail
    for (let i = 6; i >= 1; i--) {
      const u2 = clamp(u - i * 0.028);
      const p = ballPath(g, u2);
      ctx.fillStyle = `rgba(255,120,90,${0.2 * (1 - i / 7)})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r * lerp(0.9, 0.55, u2) * (1 - i * 0.04), 0, TAU);
      ctx.fill();
    }
    const p = ballPath(g, u);
    const br = r * lerp(1, 0.82, u);
    // ground shadow fades as it rises
    const hgt = clamp((g.groundY - r - p.y) / (g.playerH * 1.2));
    ctx.fillStyle = `rgba(0,0,0,${0.4 * (1 - hgt)})`;
    ctx.beginPath();
    ctx.ellipse(p.x, g.groundY + 1, br * 1.5 * (1 - hgt * 0.4), br * 0.4, 0, 0, TAU);
    ctx.fill();
    drawBallShape(ctx, p.x, p.y, br, u * 22);
  } else {
    const dt = t - goalAt;
    const drop = Math.sin(dt * 11) * g.playerH * 0.03 * Math.exp(-dt * 3);
    const br = r * 0.82;
    const p = { x: g.impactX + Math.sin(dt * 9) * r * 0.5 * Math.exp(-dt * 4), y: g.impactY + drop };
    ctx.fillStyle = "rgba(0,0,0,.3)";
    ctx.beginPath();
    ctx.ellipse(p.x, p.y + br * 0.2, br * 1.2, br * 0.45, 0, 0, TAU);
    ctx.fill();
    drawBallShape(ctx, p.x, p.y, br, 22 + dt * 6);
  }
  ctx.restore();
}

/* ---------- sparks + camera flashes ---------- */
let particleCache = null;
function getParticles() {
  if (particleCache) return particleCache;
  const rnd = mulberry32(0x7a11);
  particleCache = Array.from({ length: 54 }, (_, i) => {
    const a = rnd() * TAU;
    const sp = lerp(0.25, 1.15, rnd());
    return {
      a,
      sp,
      life: lerp(0.35, 0.95, rnd()),
      size: lerp(1.2, 3.4, rnd()),
      color: i % 3 === 0 ? "#ffffff" : i % 3 === 1 ? "#ff6a4d" : "#ffd9a8",
      streak: rnd() > 0.55,
    };
  });
  return particleCache;
}

export function drawParticles(ctx, g, goalDt) {
  if (goalDt <= 0 || goalDt > 1.6) return;
  const rnd = mulberry32(0x51f0);
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  // crowd camera flashes
  for (let i = 0; i < 26; i++) {
    const x = rnd() * g.w;
    const y = lerp(g.h * 0.08, g.groundY * 0.74, rnd());
    const at = rnd() * 0.85;
    const d = goalDt - at;
    if (d > 0 && d < 0.14) {
      const k = 1 - d / 0.14;
      const rr = lerp(3, 8, rnd());
      const grad = ctx.createRadialGradient(x, y, 0, x, y, rr * 2.6);
      grad.addColorStop(0, `rgba(255,255,255,${0.95 * k})`);
      grad.addColorStop(0.4, `rgba(255,236,210,${0.35 * k})`);
      grad.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(x, y, rr * 2.6, 0, TAU);
      ctx.fill();
    }
  }
  // impact sparks
  const baseR = Math.max(28, g.goalW * 0.1);
  for (const p of getParticles()) {
    if (goalDt > p.life) continue;
    const k = goalDt / p.life;
    const dist = p.sp * baseR * (0.35 + k * 2.2);
    const x = g.impactX + Math.cos(p.a) * dist;
    const y = g.impactY + Math.sin(p.a) * dist + k * k * g.playerH * 0.16;
    const alpha = 1 - k;
    ctx.fillStyle = p.color;
    ctx.globalAlpha = alpha;
    if (p.streak) {
      const tx = g.impactX + Math.cos(p.a) * dist * 0.8;
      const ty = g.impactY + Math.sin(p.a) * dist * 0.8 + k * k * g.playerH * 0.13;
      ctx.strokeStyle = p.color;
      ctx.lineWidth = p.size * 0.6;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(tx, ty);
      ctx.lineTo(x, y);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.arc(x, y, p.size * (1 - k * 0.5), 0, TAU);
      ctx.fill();
    }
  }
  ctx.restore();
}

/* ---------- GOAL lettering ---------- */
export function drawGoalText(ctx, g, goalDt) {
  if (goalDt <= 0.05) return;
  const appear = clamp((goalDt - 0.05) / 0.28);
  const fade = 1 - clamp((goalDt - 1.15) / 0.45);
  const alpha = easeOutCubic(appear) * fade;
  if (alpha <= 0) return;
  const size = Math.min(g.w * 0.22, g.h * 0.17);
  const scale = lerp(1.22, 1, easeOutCubic(appear));
  ctx.save();
  ctx.translate(g.w * 0.5, g.h * 0.21);
  ctx.scale(scale, scale);
  ctx.globalAlpha = alpha;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `900 ${size}px Anton, Impact, "Arial Black", sans-serif`;
  ctx.fillStyle = "rgba(218,41,28,.92)";
  ctx.fillText("GOAL", size * 0.045, size * 0.055);
  ctx.fillStyle = "#f6f2e9";
  ctx.fillText("GOAL", 0, 0);
  ctx.restore();
}
