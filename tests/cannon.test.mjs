import test from 'node:test';
import assert from 'node:assert/strict';
import { simulateCannonFlight } from '../video/cannon-physics.mjs';

const launchRadius = 1.16;
const speeds = [0.28, 0.78, 1, 1.15, 1.6];
const radius = ({ x, y }) => Math.hypot(x, y);
const energy = (point) => (point.vx ** 2 + point.vy ** 2) / 2 - 1 / radius(point);
const angularMomentum = ({ x, y, vx, vy }) => x * vy - y * vx;
const angleFromLaunch = ({ x, y }) => Math.atan2(x, -y);

function near(actual, expected, tolerance, label) {
  assert.ok(Math.abs(actual - expected) < tolerance,
    `${label}: expected ${expected}, received ${actual} (tolerance ${tolerance})`);
}

test('all speeds share the specified launch point and tangential velocity', () => {
  for (const speed of speeds) {
    for (const r of [launchRadius, 1.4]) {
      const { points } = simulateCannonFlight(speed, { launchRadius: r, maxTime: 0.01 });
      assert.deepEqual(points[0], {
        t: 0, x: 0, y: -r, vx: speed * Math.sqrt(1 / r), vy: 0,
      });
    }
  }
});

test('0.28 and 0.78 hit the surface; the faster shot travels farther', () => {
  const flights = [0.28, 0.78].map((speed) => simulateCannonFlight(speed));
  for (const [i, flight] of flights.entries()) {
    assert.ok(flight.impactTime > 0 && flight.impactTime < 14);
    const end = flight.points.at(-1);
    assert.equal(end.t, flight.impactTime);
    near(radius(end), 1, 1e-14, 'surface contact');
    assert.ok(flight.points.at(-2).t < flight.impactTime);
    assert.ok(radius(flight.points.at(-2)) > 1);
    assert.ok(Math.abs(flight.impactTime * 240 - Math.round(flight.impactTime * 240)) > 1e-4);

    const speed = [0.28, 0.78][i];
    const eccentricity = 1 - speed ** 2;
    const semiLatusRectum = launchRadius * speed ** 2;
    const expectedAngle = Math.PI - Math.acos((semiLatusRectum - 1) / eccentricity);
    near(angleFromLaunch(end), expectedAngle, 1e-5, 'Keplerian landing angle');
  }
  assert.ok(flights[1].impactTime > flights[0].impactTime);
  assert.ok(angleFromLaunch(flights[1].points.at(-1)) > angleFromLaunch(flights[0].points.at(-1)));
});

test('speed 1.0 stays on a circular orbit throughout the default duration', () => {
  const { points, impactTime } = simulateCannonFlight(1);
  assert.equal(impactTime, null);
  assert.equal(points.at(-1).t, 14);
  for (const point of points) {
    near(radius(point), launchRadius, 1e-5, 'circular radius');
    near(energy(point), -1 / (2 * launchRadius), 1e-9, 'circular energy');
    near(angularMomentum(point), Math.sqrt(launchRadius), 1e-9, 'circular angular momentum');
  }
});

test('RK4 conserves energy and angular momentum for falling, bound and escaping shots', () => {
  for (const speed of speeds) {
    const { points, impactTime } = simulateCannonFlight(speed);
    const initialEnergy = energy(points[0]);
    const initialMomentum = angularMomentum(points[0]);
    for (const point of points) {
      const tolerance = point.t === impactTime ? 1e-5 : 1e-8;
      near(energy(point), initialEnergy, tolerance, `energy at speed ${speed}`);
      near(angularMomentum(point), initialMomentum, tolerance, `angular momentum at speed ${speed}`);
    }
  }
});

test('one circular period returns to the launch position and velocity', () => {
  const period = 2 * Math.PI * launchRadius ** 1.5;
  const { points, impactTime } = simulateCannonFlight(1, { maxTime: period });
  assert.equal(impactTime, null);
  assert.equal(points.at(-1).t, period);
  for (const key of ['x', 'y', 'vx', 'vy']) {
    near(points.at(-1)[key], points[0][key], 1e-8, `one-period ${key}`);
  }
});

test('every returned sample is finite, outside the Earth and strictly later than its predecessor', () => {
  for (const speed of speeds) {
    const { points } = simulateCannonFlight(speed);
    for (const [i, point] of points.entries()) {
      assert.ok(Object.values(point).every(Number.isFinite));
      assert.ok(radius(point) >= 1 - 1e-14);
      if (i > 0) assert.ok(point.t > points[i - 1].t);
    }
  }
});

test('non-colliding trajectories end exactly at maxTime with a shortened last RK4 step', () => {
  const { points, impactTime } = simulateCannonFlight(1, { dt: 0.03, maxTime: 0.1 });
  assert.equal(impactTime, null);
  assert.equal(points.length, 5);
  assert.equal(points.at(-1).t, 0.1);
  near(points.at(-2).t, 0.09, 1e-15, 'penultimate time');
  const theta = 0.1 / launchRadius ** 1.5;
  near(points.at(-1).x, launchRadius * Math.sin(theta), 1e-8, 'final RK4 x');
  near(points.at(-1).y, -launchRadius * Math.cos(theta), 1e-8, 'final RK4 y');

  for (const speed of [1.15, 1.6]) {
    const flight = simulateCannonFlight(speed);
    assert.equal(flight.impactTime, null);
    assert.equal(flight.points.at(-1).t, 14);
  }
});

test('maxTime shorter than dt still integrates to the exact end time', () => {
  const flight = simulateCannonFlight(1, { dt: 0.1, maxTime: 0.001 });
  assert.equal(flight.impactTime, null);
  assert.equal(flight.points.length, 2);
  assert.equal(flight.points[1].t, 0.001);
  assert.ok(flight.points[1].x > 0);
});

test('a falling shot stopped before impact returns null and the requested final time', () => {
  const flight = simulateCannonFlight(0.28, { maxTime: 0.1 });
  assert.equal(flight.impactTime, null);
  assert.equal(flight.points.at(-1).t, 0.1);
  assert.ok(radius(flight.points.at(-1)) > 1);
});

test('identical inputs produce identical complete outputs', () => {
  for (const speed of [0.28, 0.78, 1]) {
    assert.deepEqual(simulateCannonFlight(speed), simulateCannonFlight(speed));
  }
});

test('launching on the surface records immediate contact without underground samples', () => {
  const flight = simulateCannonFlight(0.78, { launchRadius: 1 });
  assert.equal(flight.impactTime, 0);
  assert.deepEqual(flight.points, [{ t: 0, x: 0, y: -1, vx: 0.78, vy: 0 }]);
});

test('invalid public numeric parameters and below-surface launches are rejected', () => {
  const invalid = [NaN, Infinity, -Infinity, 0, -1, null, '1'];
  assert.throws(() => simulateCannonFlight(), RangeError);
  for (const value of invalid) {
    assert.throws(() => simulateCannonFlight(value), RangeError);
    for (const name of ['launchRadius', 'dt', 'maxTime']) {
      assert.throws(() => simulateCannonFlight(1, { [name]: value }), RangeError);
    }
  }
  assert.throws(() => simulateCannonFlight(1, { launchRadius: 0.99 }), RangeError);
});
