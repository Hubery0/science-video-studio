export function orbitVectors(angle, radius = 150) {
  return {
    position: {x: radius * Math.cos(angle), y: radius * Math.sin(angle)},
    velocity: {x: -Math.sin(angle), y: Math.cos(angle)},
    acceleration: {x: -Math.cos(angle), y: -Math.sin(angle)},
  };
}
