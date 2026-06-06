export function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function easeInOutCubic(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

export function formatMoney(cents) {
  return `$${(Number(cents || 0) / 100).toFixed(2)}`;
}

export function formatHex(value, size = 12) {
  if (!value) {
    return '—';
  }
  const text = String(value);
  return text.length <= size ? text : `${text.slice(0, size)}…`;
}

export function formatTime(value) {
  if (!value) {
    return '—';
  }
  return new Date(value).toLocaleString();
}

export async function apiJson(url, options = {}) {
  const response = await fetch(url, {
    headers: {
      'content-type': 'application/json',
      ...(options.headers || {})
    },
    ...options
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(payload.error || `Request failed: ${response.status}`);
  }
  return payload;
}

export function loadPrefs() {
  try {
    return JSON.parse(localStorage.getItem('plinko:prefs') || '{}');
  } catch {
    return {};
  }
}

export function savePrefs(prefs) {
  localStorage.setItem('plinko:prefs', JSON.stringify(prefs));
}

export function setupCanvas(canvas) {
  const rect = canvas.getBoundingClientRect();
  const dpr = Math.max(1, window.devicePixelRatio || 1);
  canvas.width = Math.max(1, Math.floor(rect.width * dpr));
  canvas.height = Math.max(1, Math.floor(rect.height * dpr));
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return ctx;
}

export function computeBoardMetrics(canvas) {
  const rect = canvas.getBoundingClientRect();
  const width = rect.width;
  const height = rect.height;
  const spacingX = clamp(Math.min((width - 72) / 12, 54), 28, 54);
  const centerX = width / 2;
  const pegTopY = 88;
  const binY = height - 60;
  const rowSpacing = Math.min((binY - pegTopY - 28) / 12, 36);
  const ballRadius = clamp(spacingX * 0.18, 7.5, 13);
  return {
    width,
    height,
    centerX,
    spacingX,
    pegTopY,
    rowSpacing,
    binY,
    ballRadius
  };
}

function getCubicBezierPoint(p0, p1, p2, p3, t) {
  const oneMinusT = 1 - t;
  const mt2 = oneMinusT * oneMinusT;
  const mt3 = mt2 * oneMinusT;
  const t2 = t * t;
  const t3 = t2 * t;

  return {
    x: mt3 * p0.x + 3 * mt2 * t * p1.x + 3 * oneMinusT * t2 * p2.x + t3 * p3.x,
    y: mt3 * p0.y + 3 * mt2 * t * p1.y + 3 * oneMinusT * t2 * p2.y + t3 * p3.y
  };
}

export function buildReplayPoints(path, metrics, binIndex, dropColumn = 6) {
  if (!path || !path.length) {
    return [];
  }

  const { centerX, spacingX, pegTopY, rowSpacing, ballRadius, binY } = metrics;
  const points = [];

  // 1. Initial fall from dropColumn to the top peg (row 0)
  const startX = centerX + (dropColumn - 6) * spacingX;
  const startY = pegTopY - rowSpacing * 1.5;

  const p0_init = { x: startX, y: startY };
  const p3_init = { x: centerX, y: pegTopY - ballRadius };
  const p1_init = { x: startX, y: startY + rowSpacing * 0.4 };
  const p2_init = { x: centerX, y: pegTopY - rowSpacing * 0.6 };

  for (let i = 0; i < 12; i += 1) {
    points.push(getCubicBezierPoint(p0_init, p1_init, p2_init, p3_init, i / 12));
  }

  // 2. Parabolic bounces from peg to peg
  for (let idx = 0; idx < path.length; idx += 1) {
    const step = path[idx];
    const r = step.row;
    const x_peg = centerX + (step.pegIndex - r / 2) * spacingX;
    const y_peg = pegTopY + r * rowSpacing;

    // Next peg
    const nextPegIndex = step.direction === 'L' ? step.pegIndex : step.pegIndex + 1;
    const x_next = centerX + (nextPegIndex - (r + 1) / 2) * spacingX;
    const y_next = pegTopY + (r + 1) * rowSpacing;

    const p0 = { x: x_peg, y: y_peg - ballRadius };

    // If we are at the last row, the end point is the bin
    if (idx === path.length - 1) {
      const x_bin = centerX + (binIndex - 6) * spacingX;
      const y_bin = binY;
      const p3 = { x: x_bin, y: y_bin - ballRadius * 0.15 };

      let p1, p2;
      if (step.direction === 'L') {
        p1 = { x: x_peg - spacingX * 0.22, y: y_peg + rowSpacing * 0.15 };
        p2 = { x: x_bin, y: y_bin - rowSpacing * 0.5 };
      } else {
        p1 = { x: x_peg + spacingX * 0.22, y: y_peg + rowSpacing * 0.15 };
        p2 = { x: x_bin, y: y_bin - rowSpacing * 0.5 };
      }

      for (let i = 0; i <= 15; i += 1) {
        points.push(getCubicBezierPoint(p0, p1, p2, p3, i / 15));
      }
    } else {
      const p3 = { x: x_next, y: y_next - ballRadius };

      let p1, p2;
      if (step.direction === 'L') {
        p1 = { x: x_peg - spacingX * 0.22, y: y_peg + rowSpacing * 0.05 };
        p2 = { x: x_next + spacingX * 0.08, y: y_next - rowSpacing * 0.4 };
      } else {
        p1 = { x: x_peg + spacingX * 0.22, y: y_peg + rowSpacing * 0.05 };
        p2 = { x: x_next - spacingX * 0.08, y: y_next - rowSpacing * 0.4 };
      }

      for (let i = 0; i < 15; i += 1) {
        points.push(getCubicBezierPoint(p0, p1, p2, p3, i / 15));
      }
    }
  }

  return points;
}

function buildGrad(ctx, metrics, torch) {
  const base = ctx.createLinearGradient(0, 0, 0, metrics.height);
  base.addColorStop(0, torch ? '#2b1308' : '#0b1730');
  base.addColorStop(1, torch ? '#110702' : '#02050c');
  return base;
}

export function drawBoardFrame(ctx, metrics, options = {}) {
  const {
    pathPoints = [],
    currentPoint = null,
    pulseBin = null,
    highlightBin = null,
    confetti = [],
    torch = false,
    showDebug = false,
    showTrail = false,
    nextStep = null,
    path = [],
    goldenBall = false,
    risk = 'medium',
    ripples = []
  } = options;

  const { width, height, centerX, spacingX, pegTopY, rowSpacing, binY, ballRadius } = metrics;
  ctx.clearRect(0, 0, width, height);

  ctx.save();
  ctx.fillStyle = buildGrad(ctx, metrics, torch);
  ctx.fillRect(0, 0, width, height);

  const mist = ctx.createRadialGradient(centerX, pegTopY + 90, 30, centerX, pegTopY + 120, width * 0.6);
  mist.addColorStop(0, torch ? 'rgba(255, 189, 85, 0.24)' : goldenBall ? 'rgba(255, 215, 0, 0.22)' : 'rgba(116, 224, 215, 0.18)');
  mist.addColorStop(1, 'transparent');
  ctx.fillStyle = mist;
  ctx.fillRect(0, 0, width, height);

  ctx.save();
  ctx.translate(0, 0);
  ctx.fillStyle = 'rgba(255,255,255,0.03)';
  ctx.fillRect(width * 0.08, 24, width * 0.84, height - 84);
  ctx.restore();

  ctx.fillStyle = 'rgba(255,255,255,0.07)';
  ctx.fillRect(width * 0.08, 36, width * 0.84, 18);

  // Bins
  const binWidth = spacingX * 0.82;
  for (let bin = 0; bin <= 12; bin += 1) {
    const x = centerX + (bin - 6) * spacingX;
    const isActive = highlightBin === bin;
    const pulse = pulseBin === bin ? 1 + Math.sin(performance.now() / 60) * 0.04 : 1;
    
    let strokeColor = 'rgba(255,255,255,0.12)';
    let fillColor = 'rgba(255,255,255,0.04)';
    let textColor = '#d0d6ea';

    if (isActive) {
      if (risk === 'low') {
        strokeColor = 'rgba(72, 201, 176, 0.65)';
        fillColor = 'rgba(72, 201, 176, 0.24)';
        textColor = '#a3e4d7';
      } else if (risk === 'high') {
        strokeColor = 'rgba(236, 112, 99, 0.65)';
        fillColor = 'rgba(236, 112, 99, 0.24)';
        textColor = '#fadbd8';
      } else {
        strokeColor = 'rgba(246, 184, 75, 0.65)';
        fillColor = 'rgba(246, 184, 75, 0.24)';
        textColor = '#ffe7a8';
      }
    } else {
      // Idle colors based on risk
      if (risk === 'low') {
        strokeColor = 'rgba(72, 201, 176, 0.15)';
        fillColor = 'rgba(72, 201, 176, 0.02)';
        textColor = 'rgba(163, 228, 215, 0.8)';
      } else if (risk === 'high') {
        strokeColor = 'rgba(236, 112, 99, 0.15)';
        fillColor = 'rgba(236, 112, 99, 0.02)';
        textColor = 'rgba(250, 219, 216, 0.8)';
      }
    }

    ctx.save();
    ctx.translate(x, binY);
    ctx.scale(pulse, pulse);
    ctx.fillStyle = fillColor;
    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = 1.1;
    roundRect(ctx, -binWidth / 2, -22, binWidth, 44, 12);
    ctx.fill();
    ctx.stroke();
    
    ctx.fillStyle = textColor;
    ctx.font = '700 14px "Cascadia Mono", "SFMono-Regular", Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(bin), 0, 1);
    ctx.restore();
  }

  // Peg lattice
  for (let row = 0; row < 12; row += 1) {
    for (let pegIndex = 0; pegIndex <= row; pegIndex += 1) {
      const x = centerX + (pegIndex - row / 2) * spacingX;
      const y = pegTopY + row * rowSpacing;
      const glow = nextStep && nextStep.row === row && nextStep.pegIndex === pegIndex;
      ctx.beginPath();
      ctx.arc(x, y, glow ? 6.4 : 5.3, 0, Math.PI * 2);
      ctx.fillStyle = glow ? 'rgba(246, 184, 75, 0.95)' : 'rgba(255,255,255,0.78)';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(x, y, glow ? 11 : 9.5, 0, Math.PI * 2);
      ctx.fillStyle = glow ? 'rgba(246, 184, 75, 0.18)' : 'rgba(255,255,255,0.06)';
      ctx.fill();
    }
  }

  // Active peg ripples (expanding glow circles)
  if (ripples && ripples.length) {
    ctx.save();
    for (const ripple of ripples) {
      const alpha = clamp(ripple.life, 0, 1);
      ctx.beginPath();
      ctx.arc(ripple.x, ripple.y, ripple.radius, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(116, 224, 215, ${alpha * 0.75})`;
      ctx.lineWidth = 2.2;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(ripple.x, ripple.y, ripple.radius * 1.5, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(246, 184, 75, ${alpha * 0.35})`;
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }
    ctx.restore();
  }

  // Path trail
  if (showTrail && pathPoints.length > 1) {
    ctx.beginPath();
    ctx.moveTo(pathPoints[0].x, pathPoints[0].y);
    for (let i = 1; i < pathPoints.length; i += 1) {
      ctx.lineTo(pathPoints[i].x, pathPoints[i].y);
    }
    if (goldenBall) {
      ctx.strokeStyle = 'rgba(255, 215, 0, 0.65)';
      ctx.lineWidth = 3.5;
      ctx.shadowBlur = 10;
      ctx.shadowColor = '#ffd700';
    } else {
      ctx.strokeStyle = torch ? 'rgba(255, 182, 77, 0.35)' : 'rgba(116, 224, 215, 0.32)';
      ctx.lineWidth = 2.5;
    }
    ctx.stroke();
    ctx.shadowBlur = 0;
  }

  // Ball
  if (currentPoint) {
    ctx.save();
    const gradient = ctx.createRadialGradient(
      currentPoint.x - ballRadius * 0.35,
      currentPoint.y - ballRadius * 0.35,
      1,
      currentPoint.x,
      currentPoint.y,
      ballRadius * 2.5
    );
    gradient.addColorStop(0, '#ffffff');
    if (goldenBall) {
      gradient.addColorStop(0.35, '#ffb300');
    } else {
      gradient.addColorStop(0.35, torch ? '#ffd27a' : '#7ef5ea');
    }
    gradient.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.arc(currentPoint.x, currentPoint.y, ballRadius * 1.08, 0, Math.PI * 2);
    ctx.fill();

    if (goldenBall) {
      ctx.fillStyle = '#fff9c4';
    } else {
      ctx.fillStyle = torch ? '#ffe3a5' : '#dffbff';
    }
    ctx.beginPath();
    ctx.arc(currentPoint.x, currentPoint.y, ballRadius * 0.78, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Debug overlay
  if (showDebug && path && path.length) {
    ctx.save();
    for (const step of path) {
      const r = step.row;
      const x = centerX + (step.pegIndex - r / 2) * spacingX;
      const y = pegTopY + r * rowSpacing;

      ctx.beginPath();
      ctx.arc(x, y, 9, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(245, 111, 72, 0.7)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.fillStyle = 'rgba(10, 16, 32, 0.88)';
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.15)';
      ctx.lineWidth = 1;
      roundRect(ctx, x + 10, y - 14, 96, 26, 4);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#ffffff';
      ctx.font = '600 8px var(--mono)';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(`Bias: ${step.bias.toFixed(4)}`, x + 14, y - 10);
      ctx.fillText(`Roll: ${step.roll.toFixed(4)}`, x + 14, y - 2);
    }
    ctx.restore();
  } else if (showDebug) {
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.16)';
    ctx.setLineDash([6, 6]);
    for (let row = 0; row < 12; row += 1) {
      const y = pegTopY + row * rowSpacing;
      ctx.beginPath();
      ctx.moveTo(width * 0.08, y);
      ctx.lineTo(width * 0.92, y);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Torch spotlight mask
  if (torch && currentPoint) {
    ctx.save();
    const mask = ctx.createRadialGradient(
      currentPoint.x,
      currentPoint.y,
      ballRadius * 0.5,
      currentPoint.x,
      currentPoint.y,
      ballRadius * 9
    );
    mask.addColorStop(0, 'rgba(0,0,0,0)');
    mask.addColorStop(0.3, 'rgba(0,0,0,0.1)');
    mask.addColorStop(0.7, 'rgba(0,0,0,0.72)');
    mask.addColorStop(1, 'rgba(0,0,0,0.97)');
    ctx.fillStyle = mask;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }

  // Confetti
  for (const particle of confetti) {
    ctx.save();
    ctx.translate(particle.x, particle.y);
    ctx.rotate(particle.spin);
    ctx.fillStyle = particle.color;
    ctx.globalAlpha = clamp(particle.life, 0, 1);
    ctx.fillRect(-particle.size / 2, -particle.size / 2, particle.size, particle.size * 1.4);
    ctx.restore();
  }

  // Edge vignette
  const vignette = ctx.createRadialGradient(centerX, height * 0.52, width * 0.1, centerX, height * 0.52, width * 0.8);
  vignette.addColorStop(0, 'rgba(0,0,0,0)');
  vignette.addColorStop(1, 'rgba(0,0,0,0.58)');
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, width, height);
  ctx.restore();
}

function roundRect(ctx, x, y, width, height, radius) {
  const r = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + width, y, x + width, y + height, r);
  ctx.arcTo(x + width, y + height, x, y + height, r);
  ctx.arcTo(x, y + height, x, y, r);
  ctx.arcTo(x, y, x + width, y, r);
  ctx.closePath();
}
