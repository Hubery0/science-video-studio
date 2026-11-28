function derivative([x, y, vx, vy]) {
  const inverseRadiusCubed = 1 / Math.hypot(x, y) ** 3;
  return [vx, vy, -x * inverseRadiusCubed, -y * inverseRadiusCubed];
}

function rk4(state, h) {
  const k1 = derivative(state);
  const k2 = derivative(state.map((value, i) => value + h * k1[i] / 2));
  const k3 = derivative(state.map((value, i) => value + h * k2[i] / 2));
  const k4 = derivative(state.map((value, i) => value + h * k3[i]));
  return state.map((value, i) =>
    value + h * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]) / 6);
}

function surfaceIntersection([x, y], [nextX, nextY]) {
  const dx = nextX - x;
  const dy = nextY - y;
  const a = dx * dx + dy * dy;
  const b = x * dx + y * dy;
  const c = x * x + y * y - 1;
  const discriminant = b * b - a * c;
  if (a === 0 || b >= 0 || discriminant < 0) return null;

  const fraction = c / (-b + Math.sqrt(discriminant));
  return fraction >= 0 && fraction <= 1 ? fraction : null;
}

export function simulateCannonFlight(
  speedFraction,
  { launchRadius = 1.16, dt = 1 / 240, maxTime = 14 } = {},
) {
  for (const [name, value] of Object.entries({ speedFraction, launchRadius, dt, maxTime })) {
    if (!Number.isFinite(value) || value <= 0) {
      throw new RangeError(`${name} must be a finite positive number`);
    }
  }
  if (launchRadius < 1) {
    throw new RangeError('launchRadius must be at least 1');
  }

  let state = [0, -launchRadius, speedFraction * Math.sqrt(1 / launchRadius), 0];
  let t = 0;
  const points = [{ t, x: state[0], y: state[1], vx: state[2], vy: state[3] }];
  if (launchRadius === 1) return { points, impactTime: 0 };

  for (let step = 1; t < maxTime; step += 1) {
    const nextTime = Math.min(step * dt, maxTime);
    const next = rk4(state, nextTime - t);
    const fraction = surfaceIntersection(state, next);
    if (fraction !== null) {
      const impactTime = t + fraction * (nextTime - t);
      const hit = state.map((value, i) => value + fraction * (next[i] - value));
      const radius = Math.hypot(hit[0], hit[1]);
      points.push({
        t: impactTime,
        x: hit[0] / radius,
        y: hit[1] / radius,
        vx: hit[2],
        vy: hit[3],
      });
      return { points, impactTime };
    }

    state = next;
    t = nextTime;
    points.push({ t, x: state[0], y: state[1], vx: state[2], vy: state[3] });
  }

  return { points, impactTime: null };
}
