// Moving the camera the way SketchUp does: where it goes for an orbit, a zoom toward a point, a recentre, and to fit
// points in view. r, u and f are the camera's right, up and forward unit vectors. Pure: no page, no three.js.
import { clamp } from './units.js';
import { v3 } from './vec3.js';

/* zooming in closer than this (m) to a surface keeps this step, so you can pass through it rather than stall */
const NEAR = 0.5;

/** The camera's place after turning about target by az (sideways) and pol (up and over) radians, verticals upright. */
export function orbitAbout(pos, target, az, pol) {
  const x = pos.x - target.x,
    y = pos.y - target.y,
    z = pos.z - target.z,
    d = Math.hypot(x, y, z),
    th = Math.atan2(x, z) + az,
    ph = clamp(Math.acos(clamp(y / (d || 1), -1, 1)) + pol, 0.01, Math.PI - 0.01);
  return v3(
    target.x + d * Math.sin(ph) * Math.sin(th),
    target.y + d * Math.cos(ph),
    target.z + d * Math.sin(ph) * Math.cos(th),
  );
}

/** The camera's place after scaling its distance to point p by k (under 1 is closer): p stays put on screen. */
export function zoomTo(pos, p, k, near = NEAR) {
  const to = v3(p.x - pos.x, p.y - pos.y, p.z - pos.z),
    d = to.length();
  return v3(pos.x, pos.y, pos.z).addScaledVector(to.normalize(), (1 - k) * Math.max(d, near));
}

/** The sideways move that brings point p to the middle of the view, without turning or getting closer. */
export function recentreBy(pos, p, f) {
  const to = v3(p.x - pos.x, p.y - pos.y, p.z - pos.z);
  return to.addScaledVector(f, -to.dot(f));
}

/** Where a perspective camera facing f just sees every point; tx, ty = tan of half its view angles. */
export function fitPersp(pts, r, u, f, tx, ty) {
  const axis = (a, t) => {
    const lo = Math.max(...pts.map((p) => a.dot(p) - t * f.dot(p))),
      hi = Math.min(...pts.map((p) => a.dot(p) + t * f.dot(p)));
    return { at: (lo + hi) / 2, back: (hi - lo) / (2 * t) };
  };
  const x = axis(r, tx),
    y = axis(u, ty);
  return v3().addScaledVector(r, x.at).addScaledVector(u, y.at).addScaledVector(f, Math.min(x.back, y.back));
}
