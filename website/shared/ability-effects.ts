import { phase, type AbilityPose, type CompanionId } from './abilities';
import { handPosition, trickArmAngles } from './hero-rig';

type Pen = CanvasRenderingContext2D;
type Point = readonly [number, number];
type Effects = (
  c: Pen,
  t: number,
  body: AbilityPose,
  front: boolean,
  bodyTime: number,
) => void;
const tau = Math.PI * 2;
const wave = (t: number) => Math.sin(t * Math.PI);
const fade = (t: number) => Math.min(1, t * 7, (1 - t) * 5);

function stroke(
  c: Pen,
  points: Point[],
  color: string,
  width = 1,
  start = 0,
  end = points.length,
) {
  if (end - start < 2) return;
  c.beginPath();
  c.moveTo(points[start][0], points[start][1]);
  for (let i = start + 1; i < end; i++) c.lineTo(points[i][0], points[i][1]);
  c.strokeStyle = color;
  c.lineWidth = width;
  c.stroke();
}
function ring(
  c: Pen,
  x: number,
  y: number,
  rx: number,
  ry: number,
  color: string,
  width = 1,
  from = 0,
  to = tau,
) {
  if (rx <= 0.05 || ry <= 0.05) return;
  c.beginPath();
  c.ellipse(x, y, rx, ry, 0, from, to);
  c.strokeStyle = color;
  c.lineWidth = width;
  c.stroke();
}
function dot(c: Pen, x: number, y: number, color: string, size = 1) {
  c.fillStyle = color;
  c.fillRect(Math.round(x - size / 2), Math.round(y - size / 2), size, size);
}
function glint(c: Pen, x: number, y: number, size: number, color: string) {
  if (size <= 0.1) return;
  c.fillStyle = color;
  c.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i * tau) / 8,
      r = i % 2 ? size * 0.26 : size;
    const xx = x + Math.cos(a) * r,
      yy = y + Math.sin(a) * r;
    if (i === 0) c.moveTo(xx, yy);
    else c.lineTo(xx, yy);
  }
  c.closePath();
  c.fill();
}
// A soft rim under a crisp pixel shape keeps bright effects legible on pale habitats.
function glow(c: Pen, x: number, y: number, radius: number, color: string) {
  if (radius < 0.1) return;
  const light = c.createRadialGradient(x, y, 0, x, y, radius);
  light.addColorStop(0, color + '99');
  light.addColorStop(1, color + '00');
  c.fillStyle = light;
  c.fillRect(x - radius, y - radius, radius * 2, radius * 2);
}

function motes(
  c: Pen,
  x: number,
  y: number,
  t: number,
  radius: number,
  color: string,
  count = 9,
) {
  for (let i = 0; i < count; i++) {
    const a = i * 2.4;
    const spread = radius * (0.6 + (i % 4) * 0.13) * t;
    dot(
      c,
      x + Math.cos(a) * spread,
      y + Math.sin(a) * spread + 5 * t * t,
      color,
      i % 3 === 0 ? 2 : 1,
    );
  }
}

function tinyHeart(c: Pen, x: number, y: number, color: string) {
  const px = Math.round(x);
  const py = Math.round(y);
  c.fillStyle = color;
  c.fillRect(px - 2, py - 1, 2, 1);
  c.fillRect(px + 1, py - 1, 2, 1);
  c.fillRect(px - 2, py, 5, 1);
  c.fillRect(px - 1, py + 1, 3, 1);
  c.fillRect(px, py + 2, 1, 1);
}

const foxfire: Effects = (c, t, _, front) => {
  if (!front) {
    // Glowing hearth ring anchors the spiral on the desk.
    const ringPulse = wave(phase(t, 0.04, 0.92));
    if (ringPulse > 0.02) {
      ring(c, 0, 0, 8 + 16 * ringPulse, 2 + 2.5 * ringPulse, '#ff9d47', 1.1);
      ring(c, 0, 0, 4 + 10 * ringPulse, 1 + 1.5 * ringPulse, '#ffe59c', 0.7);
    }
    // Small flames kindle in sequence and curl away from the tail.
    for (let i = 0; i < 6; i++) {
      const age = phase(t, 0.04 + i * 0.055, 0.68 + i * 0.05);
      if (age <= 0 || age >= 1) continue;
      const x = (i - 2.5) * 6.5,
        h = (10 + (i % 3) * 3.5) * wave(age);
      glow(c, x, -h / 2, h, '#ff8636');
      c.beginPath();
      c.moveTo(x - 2.2, 0);
      c.quadraticCurveTo(x - 4, -h * 0.42, x + 3 * Math.sin(age * 5.5), -h);
      c.quadraticCurveTo(x + 4, -h * 0.32, x + 2.2, 0);
      c.fillStyle = '#f49846';
      c.fill();
      c.beginPath();
      c.moveTo(x - 1, 0);
      c.quadraticCurveTo(x, -h * 0.4, x + 1.5 * Math.sin(age * 5.5), -h * 0.65);
      c.quadraticCurveTo(x + 1.2, -h * 0.2, x + 1, 0);
      c.fillStyle = '#ffe59c';
      c.fill();
      dot(c, x + Math.sin(age * 6) * 2.5, -h - 7 * age, '#ffe7a0');
    }
  }
  for (let i = 0; i < 3; i++) {
    const a = t * tau * 1.45 + (i * tau) / 3;
    if (Math.sin(a) > 0 !== front) continue;
    const point = (d: number): Point => [
      Math.cos(a - d) * (13 + 11 * wave(t)),
      -5 - 24 * t + Math.sin(a - d) * 5.5 + d * 2,
    ];
    const trail = Array.from({ length: 14 }, (_, j) => point((13 - j) * 0.08));
    stroke(c, trail, '#e56a3c', 2.8);
    stroke(c, trail, '#ffbc58', 1.7, 5);
    stroke(c, trail, '#fff3b8', 0.9, 9);
    const [x, y] = point(0);
    glow(c, x, y, 6, '#ff9038');
    glint(c, x, y, 3.6, '#fff3b0');
    dot(c, x - 1, y - 4, '#ffad53');
  }
  if (front && t > 0.62) {
    motes(c, 0, -14, phase(t, 0.62, 1), 16, '#ffd27a', 8);
  }
};

const constellation: Effects = (c, t, body, front) => {
  const stars: Point[] = [
    [-26, -18],
    [-19, -36],
    [-6, -42],
    [8, -46],
    [20, -34],
    [27, -18],
  ];
  if (!front) {
    const canopy = wave(phase(t, 0.06, 0.94));
    if (canopy > 0.05) {
      glow(c, 0, -30, 24 * canopy, '#8e86e6');
    }
    const comet = phase(t, 0.36, 0.92);
    if (comet > 0 && comet < 1) {
      const path = (u: number): Point => [-36 + 72 * u, -33 - 15 * wave(u)];
      const tail = Array.from({ length: 11 }, (_, i) =>
        path(Math.max(0, comet - i * 0.016)),
      );
      stroke(c, tail, '#c699eb', 1.7);
      stroke(c, tail, '#fff0c9', 0.9, 0, 5);
      const [x, y] = path(comet);
      glow(c, x, y, 8, '#af9fff');
      glint(c, x, y, 3.4 * wave(comet), '#fff5d4');
    }
    const draw = phase(t, 0, 0.56) * (stars.length - 1);
    for (let i = 0; i < stars.length - 1 && i < draw; i++) {
      const [x, y] = stars[i],
        [xx, yy] = stars[i + 1],
        u = Math.min(1, draw - i);
      stroke(
        c,
        [
          [x, y],
          [x + (xx - x) * u, y + (yy - y) * u],
        ],
        '#b9b6f2',
        0.75,
      );
    }
    stars.forEach(([x, y], i) => {
      if (i <= draw + 0.1) {
        const twinkle = 1.6 + Math.abs(Math.sin(t * 7 + i * 1.4)) * 1.2;
        glint(c, x, y, twinkle, '#fff3cd');
      }
    });
  } else {
    // Forehead crescent resonance glow.
    const crest = wave(phase(t, 0.1, 0.85));
    if (crest > 0.05) {
      glow(c, body.x, -body.lift - 24, 6 * crest, '#ffe399');
    }
    const angle = t * tau * 0.95;
    const x = Math.cos(angle) * 22,
      y = -21 - Math.sin(angle) * 10;
    glow(c, x, y, 8, '#eac985');
    // Two offset arcs outline the crescent without punching through the scene.
    c.beginPath();
    c.moveTo(x + 2, y - 4.2);
    c.bezierCurveTo(x - 6.2, y - 2, x - 5.2, y + 6.2, x + 3.2, y + 4.2);
    c.bezierCurveTo(x - 1, y + 3, x - 1, y - 1, x + 2, y - 4.2);
    c.fillStyle = '#ffe9aa';
    c.fill();
    for (let j = 1; j <= 7; j++)
      dot(
        c,
        Math.cos(angle - j * 0.085) * 22,
        -21 - Math.sin(angle - j * 0.085) * 10,
        j % 2 ? '#d7caff' : '#fff0c2',
        j <= 2 ? 2 : 1,
      );
  }
};

const bloom: Effects = (c, t, _, front) => {
  if (!front) {
    const meadow = wave(phase(t, 0.05, 0.92));
    if (meadow > 0.05) {
      ring(c, 0, 0, 10 + 18 * meadow, 2 + 2 * meadow, '#98cf84', 0.9);
    }
    for (const side of [-1, 1]) {
      const u = phase(t, side < 0 ? 0.22 : 0.34, 1);
      if (!u) continue;
      const x = side * (12 + 19 * u),
        y = -9 - 24 * u - 3.5 * Math.sin(9 * u);
      const wing =
        (1.3 + 2.0 * Math.abs(Math.cos(u * 16))) * Math.min(1, u * 8);
      for (const direction of [-1, 1]) {
        c.fillStyle = side < 0 ? '#ffaec9' : '#dec0ff';
        c.beginPath();
        c.ellipse(
          x + direction * wing * 0.63,
          y - 1,
          wing,
          1.9,
          direction * 0.65,
          0,
          tau,
        );
        c.fill();
      }
      dot(c, x, y, '#ffe6a4');
      for (let i = 1; i < 5; i++)
        dot(c, x - side * i * 2, y + i * 2 + Math.sin(i + u * 6), '#d6e59c');
    }
  }
  for (let i = 0; i < 7; i++) {
    if ((i % 2 === 0) !== front) continue;
    const u = phase(t, i * 0.032, 0.62 + i * 0.032),
      x = (i - 3) * 7.8;
    const h = (9 + ((i * 7) % 13)) * u,
      sway = Math.sin(t * tau + i) * 2.2;
    if (!u) continue;
    c.beginPath();
    c.moveTo(x, 0);
    c.quadraticCurveTo(x - 2, -h * 0.5, x + sway, -h);
    c.strokeStyle = '#73ba74';
    c.lineWidth = 1.2;
    c.stroke();
    stroke(
      c,
      [
        [x, -h * 0.35],
        [x + 3.2, -h * 0.56],
        [x, -h * 0.5],
      ],
      '#abdb85',
      1.3,
    );
    if (u > 0.54) {
      const size = 2.4 * phase(u, 0.54, 1);
      for (let j = 0; j < 5; j++)
        dot(
          c,
          x + sway + Math.cos((j * tau) / 5) * size,
          -h + Math.sin((j * tau) / 5) * size,
          i % 3 ? '#f7bec2' : '#e9d8ff',
          2,
        );
      dot(c, x + sway, -h, '#ffe37f', 2);
    }
    if (t > 0.5)
      dot(
        c,
        x + sway + Math.sin(i + t * 5) * 5.5,
        -h - 15 * phase(t, 0.5, 1),
        '#e8f4a6',
      );
  }
};

const webs: Effects = (c, t, body, front, bodyTime) => {
  const hand = handPosition('spider-man', bodyTime, body, 'right', 26, 26);
  if (front && t < 0.32) {
    const signal = wave(phase(t, 0, 0.32));
    for (const side of [-1, 1]) {
      const x = body.x + side * 11,
        y = -body.lift - 25;
      stroke(
        c,
        [
          [x, y],
          [x + side * 3 * signal, y - 3],
          [x + side * 4.5 * signal, y - 1],
          [x + side * 8 * signal, y - 5.5],
        ],
        '#ffbc96',
        signal * 1.5 + 0.15,
      );
    }
  }
  if (!front) {
    const reach = phase(t, 0.03, 0.21),
      release = phase(t, 0.65, 0.88);
    if (reach <= 0 || release >= 1) return;
    const anchor: Point = [22, -52];
    const end: Point = [
      hand[0] + (anchor[0] - hand[0]) * reach,
      hand[1] + (anchor[1] - hand[1]) * reach,
    ];
    const start: Point = [
      hand[0] + (end[0] - hand[0]) * release,
      hand[1] + (end[1] - hand[1]) * release,
    ];
    stroke(
      c,
      [
        start,
        [(start[0] + end[0]) / 2 - 2.2 * (1 - reach), (start[1] + end[1]) / 2],
        end,
      ],
      '#e3f7ff',
      1.3,
    );
    const pulse = phase(t, 0.2, 0.64);
    if (pulse > 0 && pulse < 1)
      glint(
        c,
        start[0] + (end[0] - start[0]) * pulse,
        start[1] + (end[1] - start[1]) * pulse,
        2.3,
        '#ffffff',
      );
    if (reach === 1) {
      const knots: Point[] = [];
      for (let i = 0; i < 8; i++) {
        const a = (i * tau) / 8;
        knots.push([
          anchor[0] + Math.cos(a) * 3.4,
          anchor[1] + Math.sin(a) * 3.4,
        ]);
        stroke(
          c,
          [
            anchor,
            [anchor[0] + Math.cos(a) * 6.8, anchor[1] + Math.sin(a) * 6.8],
          ],
          '#a5c9e4',
          0.65,
        );
      }
      stroke(c, [...knots, knots[0]], '#edfaff', 0.65);
    }
  } else if (t > 0.24 && t < 0.78) {
    for (let i = 0; i < 4; i++)
      ring(
        c,
        1,
        -34,
        23 + i * 3,
        21 + i * 2,
        i % 2 === 1 ? '#f2f2ff' : '#92b4db',
        0.85,
        1.45 + t * 0.5,
        2.7 - t * 0.45,
      );
  } else if (t > 0.78) {
    const land = phase(t, 0.78, 1);
    ring(c, 4.5, 0, 2 + land * 14, 1 + land * 2.5, '#d5e5fa', 0.9);
    motes(c, 4.5, -1, land, 13, '#c9dbf4', 8);
  }
};

const repulsor: Effects = (c, t, body, front, bodyTime) => {
  const y = -body.lift;
  if (!front) {
    const scan = phase(t, 0.03, 0.62);
    if (scan > 0 && scan < 1) {
      const radius = 22 - 5 * scan;
      for (let i = 0; i < 6; i++) {
        const angle = (i * tau) / 6 + scan * 1.1;
        ring(
          c,
          body.x,
          y - 16,
          radius,
          radius,
          '#69cce0',
          0.8,
          angle,
          angle + 0.4,
        );
      }
      ring(
        c,
        body.x,
        y - 16,
        radius * 0.66,
        radius * 0.66,
        '#a8f2ff',
        0.55,
        -scan * 1.6,
        -scan * 1.6 + 1.8,
      );
    }
    for (const boot of [-5, 5]) {
      const x = body.x + boot,
        length =
          (8 + body.lift) * wave(t) * (1 + 0.14 * Math.sin(t * 36 + boot));
      glow(c, x, y + 2, 5 * wave(t), '#4fd4ff');
      stroke(
        c,
        [
          [x, y - 2],
          [x - 1, y + length * 0.45],
          [x - 2, y + length],
        ],
        '#48aada',
        3.6,
      );
      stroke(
        c,
        [
          [x, y - 2],
          [x - 1, y + length * 0.7],
        ],
        '#e8ffff',
        1.6,
      );
    }
    ring(c, body.x, 1, 9 + wave(t) * 14, 2 + wave(t) * 2.4, '#67d6f0', 0.85);
  } else {
    const [x, hand] = handPosition('iron-man', bodyTime, body, 'right', 26, 26);
    const blast = wave(phase(t, 0.36, 0.82));
    glow(c, body.x, y - 14, 4.5 * wave(t), '#74ebff');
    ring(c, x, hand, 2 + wave(t) * 2.2, 2 + wave(t) * 2.2, '#b6f6ff', 1.1);
    if (blast > 0.01) {
      const tip: Point = [x + 35 * blast, hand - 10 * blast];
      stroke(c, [[x, hand], tip], '#49c8eb', 4.0 * blast);
      stroke(c, [[x, hand], tip], '#f0ffff', 1.5 * blast);
      for (let i = 1; i <= 4; i++) {
        const u = (t * 4.5 + i / 4) % 1;
        ring(
          c,
          x + 35 * blast * u,
          hand - 10 * blast * u,
          0.9,
          blast * (3.4 - u * 1.1),
          '#b5f7ff',
          0.85,
        );
      }
      glow(c, ...tip, blast * 7.5, '#4ce4ff');
      glint(c, ...tip, 3.6 * blast, '#e0feff');
      motes(c, ...tip, blast * 0.7, 8, '#a6f4ff', 6);
    }
  }
};

const thunder: Effects = (c, t, body, front, bodyTime) => {
  const hammer = handPosition('thor', bodyTime, body, 'left', 6, 19);
  if (!front) {
    const storm = wave(phase(t, 0, 0.94));
    for (let i = 0; i < 6; i++) {
      const x = -20 + i * 6.5,
        y = -48 - (i % 3) * 2.2;
      c.beginPath();
      c.ellipse(x, y, (5.5 + (i % 2)) * storm, 2.8 * storm, 0, 0, tau);
      c.fillStyle = i % 2 ? '#7b7c9c' : '#5e5c82';
      c.fill();
      const drop = phase(t, 0.28 + i * 0.05, 0.74 + i * 0.04);
      if (drop > 0 && drop < 1)
        stroke(
          c,
          [
            [x - 1, y + 5 + 13 * drop],
            [x - 3, y + 9.5 + 13 * drop],
          ],
          '#b0c4ec',
          0.95,
        );
    }
    const charge = phase(t, 0, 0.42);
    for (let i = 0; i < 3; i++)
      ring(
        c,
        hammer[0],
        hammer[1],
        4 + i * 2.2 + charge * 3.5,
        4 + i * 2.2 + charge * 3.5,
        '#b4c5ff',
        0.9,
        t * 6 + i * 2,
        t * 6 + i * 2 + 1.35,
      );
    const u = phase(t, 0.3, 0.56);
    if (!u || t > 0.85) return;
    const points: Point[] = [
      [-8, -54],
      [2, -45],
      [-3, -40],
      [9, -38],
      [4, -30],
      hammer,
    ];
    const n = u * (points.length - 1);
    const bolt = points.slice(0, Math.floor(n) + 1);
    const last = bolt[bolt.length - 1],
      next = points[Math.min(points.length - 1, bolt.length)];
    bolt.push([
      last[0] + (next[0] - last[0]) * (n % 1),
      last[1] + (next[1] - last[1]) * (n % 1),
    ]);
    c.globalAlpha *= 1 - phase(t, 0.6, 0.85);
    glow(c, ...bolt[bolt.length - 1], 10, '#8fb9ff');
    stroke(c, bolt, '#7b9aff', 3.5);
    stroke(c, bolt, '#f7fdff', 1.3);
    if (u > 0.58) {
      stroke(
        c,
        [
          [-3, -40],
          [-13, -37],
          [-11, -33],
          [-20, -29],
        ],
        '#c2dfff',
        1.0,
      );
      stroke(
        c,
        [
          [9, -38],
          [17, -34],
          [15, -29],
          [22, -25],
        ],
        '#c2dfff',
        0.85,
      );
    }
  } else if (t > 0.51) {
    const u = phase(t, 0.51, 1);
    ring(c, 3, 0, 3 + u * 29, 1 + u * 4.5, '#8acaff', 1.5);
    ring(c, 3, 0, 1 + u * 18, 0.6 + u * 2.5, '#e8f7ff', 0.9);
    glow(c, ...hammer, 7 * wave(u), '#9bd1ff');
    motes(c, ...hammer, u, 17, '#e2f1ff', 10);
  }
};

const gamma: Effects = (c, t, body, front) => {
  const u = phase(t, 0.52, 1);
  if (!front && t < 0.54) {
    const aura = wave(phase(t, 0.05, 0.54));
    glow(c, body.x, -body.lift - 14, 14 * aura, '#8de46e');
    for (let i = 0; i < 7; i++) {
      const x = (i - 3) * 5;
      stroke(
        c,
        [
          [x, -2 - body.lift],
          [x + 1, -6 - body.lift - wave(t * 1.7) * 7],
        ],
        '#a5ec87',
        1.0,
      );
    }
  } else if (u > 0 && !front) {
    for (const side of [-1, 1]) {
      const x = side * (9 + 25 * u),
        y = -2 - 8.5 * wave(u);
      c.save();
      c.translate(x, y);
      c.rotate(side * u * 3.1);
      c.fillStyle = '#6b775c';
      c.fillRect(-3.2, -2, 6.4, 4.2);
      stroke(
        c,
        [
          [-3.2, -2],
          [0, -2],
          [1, 0],
          [3.2, 0],
        ],
        '#d6f59f',
        1.1,
      );
      c.restore();
      for (let i = 0; i < 3; i++)
        glow(
          c,
          side * (9 + 22 * u - i * 3),
          -1 - (i % 2),
          (4.5 + i) * wave(u),
          '#a1b481',
        );
    }
    for (let i = 0; i < 2; i++) {
      const p = phase(u, i * 0.18, 1);
      if (p > 0)
        ring(c, 2, 0, 3 + p * 35, 1 + p * 4.5, i ? '#baff99' : '#71c578', 1.5);
    }
  } else if (u > 0) {
    for (let i = 0; i < 14; i++) {
      const sign = i % 2 ? 1 : -1,
        x = 2 + sign * (6 + (11 + (i % 5) * 4.2) * u),
        y = -wave(u) * (5 + ((i * 3) % 13));
      dot(c, x, y, i % 3 ? '#a0ae7c' : '#d5fb9f', i % 4 === 0 ? 3 : 2);
    }
    for (const side of [-1, 1])
      stroke(
        c,
        [
          [2, 0],
          [2 + side * 9 * u, -1.2],
          [2 + side * 14 * u, 1.2],
          [2 + side * 26 * u, 0],
        ],
        '#e8ffcc',
        1.15,
      );
  }
};

const shield: Effects = (c, t, body, front, bodyTime) => {
  const p = phase(t, 0.22, 0.83);
  const [startX, startY] = handPosition(
    'captain-america',
    bodyTime,
    body,
    'left',
    10,
    26,
  );
  if (p <= 0 || p >= 1) {
    if (front && t > 0.83) {
      const catchTime = phase(t, 0.83, 1);
      glow(c, startX, startY, 6 * wave(catchTime), '#ffe7ba');
      for (let i = 0; i < 6; i++) {
        const a = (i * tau) / 6;
        stroke(
          c,
          [
            [
              startX + Math.cos(a) * (4 + 3 * catchTime),
              startY + Math.sin(a) * (4 + 3 * catchTime),
            ],
            [
              startX + Math.cos(a) * (6 + 8 * catchTime),
              startY + Math.sin(a) * (6 + 8 * catchTime),
            ],
          ],
          '#ffeab8',
          1.1,
        );
      }
    }
    return;
  }
  const orbit = (v: number): Point => [
    startX + Math.sin(v * tau) * 26,
    startY - 17 * wave(v) + 4 * Math.sin(v * tau),
  ];
  // Crisp ricochet impact sparks at both wing turning points!
  if (front) {
    for (const bounceAt of [0.25, 0.75]) {
      const impact = phase(p, bounceAt - 0.04, bounceAt + 0.14);
      if (impact > 0 && impact < 1) {
        const [bx, by] = orbit(bounceAt);
        ring(c, bx, by, 2 + impact * 6, 2 + impact * 6, '#ffeec2', 0.9);
        glint(c, bx, by, 3.2 * wave(impact), '#fff8de');
      }
    }
  }
  if (p > 0.5 !== front) return;
  const trail = Array.from({ length: 12 }, (_, i) =>
    orbit(Math.max(0, p - (11 - i) * 0.012)),
  );
  for (const [offset, color] of [
    [-1.8, '#e37174'],
    [0, '#fff4e3'],
    [1.8, '#7eb4ee'],
  ] as const) {
    stroke(
      c,
      trail.map(([x, y], i) => [x, y + offset * (1 - i / trail.length)]),
      color,
      1.15,
    );
  }
  const [x, y] = orbit(p),
    rx = 2.4 + Math.abs(Math.cos(p * tau * 2.2)) * 2.7;
  c.fillStyle = '#e96562';
  c.beginPath();
  c.ellipse(x, y, rx, 4.8, p * 0.7, 0, tau);
  c.fill();
  ring(c, x, y, rx * 0.72, 3.4, '#fcf2dd', 1.05);
  ring(c, x, y, rx * 0.39, 1.9, '#66a5d8', 1.65);
  glint(c, x, y, 1.8, '#fffaf0');
};

const widow: Effects = (c, t, body, front, bodyTime) => {
  const left = t > 0.46,
    u = left ? phase(t, 0.46, 0.89) : phase(t, 0.12, 0.52);
  if (!u || u >= 1) return;
  const d = left ? -1 : 1,
    [x, y] = handPosition(
      'black-widow',
      bodyTime,
      body,
      left ? 'left' : 'right',
      left ? 10 : 26,
      26,
    );
  if (!front) {
    for (let i = 0; i < 4; i++)
      stroke(
        c,
        [
          [body.x - d * (9 + i * 4), y + i * 2],
          [body.x - d * (23 + i * 2), y + 3 + i * 2],
        ],
        i % 2 ? '#f58c9c' : '#c84b61',
        1.0,
      );
  } else {
    const end: Point = [x + d * (5 + 18 * wave(u)), y - 7.5 * wave(u)];
    const arc: Point[] = [
      [x, y],
      [x + d * 6, y - 4.5],
      [x + d * 8.5, y - 1],
      [end[0] - d * 4, end[1] - 2.2],
      end,
    ];
    const lock = wave(u);
    for (const sign of [-1, 1]) {
      const yy = end[1] + sign * (7.5 - 4.5 * lock);
      stroke(
        c,
        [
          [end[0] - 2.7, yy],
          [end[0] + 2.7, yy],
          [end[0], yy - sign * 3.2],
          [end[0] - 2.7, yy],
        ],
        '#ff8fa4',
        0.9,
      );
    }
    glow(c, ...end, 7 * lock, '#809aff');
    stroke(c, arc, '#6e90ff', 3.0);
    stroke(c, arc, '#dcf8ff', 1.15);
    glint(c, ...end, 3.5 * wave(u), '#f2fbff');
    motes(c, ...end, u, 8, '#b4e4ff', 5);
  }
};

const trickShot: Effects = (c, t, body, front, bodyTime) => {
  const hand = handPosition('hawkeye', bodyTime, body, 'right', 28, 22),
    target: Point = [35, -28];
  if (!front) {
    const r = 5 + 4.5 * (1 - phase(t, 0, 0.44));
    for (let i = 0; i < 4; i++)
      ring(
        c,
        ...target,
        r,
        r,
        '#e2c2ff',
        0.9,
        (i * Math.PI) / 2 + 0.15 + t * 0.8,
        (i * Math.PI) / 2 + 1.15 + t * 0.8,
      );
    if (t < 0.49) {
      const draw = phase(t, 0.04, 0.4);
      for (let i = 1; i <= 6 * draw; i++) {
        const u = i / 7;
        dot(
          c,
          hand[0] + (target[0] - hand[0]) * u,
          hand[1] + (target[1] - hand[1]) * u - 3 * wave(u),
          '#d3a2d8',
        );
      }
    }
    dot(c, ...target, '#f6e7ff');
    return;
  }
  if (t < 0.49) {
    const pull = phase(t, 0.02, 0.43) * 6.5;
    stroke(
      c,
      [
        [hand[0] + 2, hand[1] - 6],
        [hand[0] - pull, hand[1]],
        [hand[0] + 3, hand[1] + 6],
      ],
      '#ecd2ff',
      0.8,
    );
    stroke(
      c,
      [
        [hand[0] - pull, hand[1]],
        [hand[0] + 7.5, hand[1] - 2],
      ],
      '#ffd99e',
      1.1,
    );
    glint(c, hand[0] + 7.5, hand[1] - 2, 1.8 * phase(t, 0.25, 0.48), '#fff1c7');
  } else if (t < 0.72) {
    const u = phase(t, 0.49, 0.72),
      x = 7 + 28 * u,
      y = -16 - 12 * u - 3.2 * wave(u);
    stroke(
      c,
      [
        [x - 13, y + 4.5],
        [x, y],
      ],
      '#b180e8',
      2.2,
    );
    stroke(
      c,
      [
        [x - 7.5, y + 2.2],
        [x, y],
      ],
      '#f8d7a2',
      1.1,
    );
    stroke(
      c,
      [
        [x - 2, y - 1],
        [x, y],
        [x - 1, y + 2],
      ],
      '#ffeccb',
      1.1,
    );
  } else {
    const u = phase(t, 0.72, 1);
    ring(c, ...target, 2 + u * 8.5, 2 + u * 8.5, '#f2d0ff', 0.9);
    for (const side of [-1, 1]) {
      const x = target[0] + 10 * u,
        y = target[1] + side * 13 * u;
      stroke(
        c,
        [
          [target[0] + 4 * u, target[1] + side * 5 * u],
          [x, y],
        ],
        '#b68de0',
        1.1,
      );
      stroke(
        c,
        [
          [x - 2, y - side * 3],
          [x, y],
          [x - 3, y - side],
        ],
        '#ffe0a3',
        1.1,
      );
    }
    glow(c, ...target, 8.5 * wave(u), '#c8a4ff');
    motes(c, ...target, u, 11, '#efc9ff', 10);
  }
};

const bubbles: Effects = (c, t, body, front) => {
  if (!front) {
    const pulse = wave(phase(t, 0.06, 0.94));
    if (pulse > 0.04) {
      glow(c, body.x, -body.lift - 18, 16 * pulse, '#5adbf2');
      ring(c, body.x, 0, 7 + 15 * pulse, 1.5 + 2 * pulse, '#7be8fb', 0.85);
    }
  }
  for (let i = 0; i < 10; i++) {
    if ((i % 2 === 0) !== front) continue;
    const age = phase(t, i * 0.06, 0.62 + i * 0.04);
    if (age <= 0 || age >= 1) continue;
    const x = body.x * (1 - age) + Math.sin(i * 2.3 + age * 4) * (8 + 18 * age);
    const y = -11 - body.lift * (1 - age) - age * (25 + (i % 3) * 5.5);
    if (age > 0.84) {
      // Crisp bubble pop-sparkle right as it peaks!
      const pop = phase(age, 0.84, 1);
      ring(c, x, y, 2 + pop * 3.5, 2 + pop * 3.5, '#baf6ff', 0.7);
      dot(c, x + 2.5 * pop, y - 2 * pop, '#e8fcff');
      dot(c, x - 2.5 * pop, y + 1.5 * pop, '#a0edff');
    } else {
      const radius = (2.1 + (i % 3) * 0.95) * Math.min(1, age * 4.5);
      ring(c, x, y, radius, radius, '#72e4f8', 0.95);
      dot(c, x - radius * 0.38, y - radius * 0.45, '#e8fdff');
    }
  }
};

const effects: Record<CompanionId, Effects> = {
  ember: foxfire,
  moon: constellation,
  moss: bloom,
  'blue-jelly': bubbles,
  'spider-man': webs,
  'iron-man': repulsor,
  thor: thunder,
  hulk: gamma,
  'captain-america': shield,
  'black-widow': widow,
  hawkeye: trickShot,
};

export function drawAbility(
  c: Pen,
  id: CompanionId,
  t: number,
  body: AbilityPose,
  x: number,
  y: number,
  scale: number,
  facing: number,
  front: boolean,
  bodyTime = t,
) {
  c.save();
  c.translate(x, y);
  c.scale(scale * facing, scale);
  c.lineJoin = 'round';
  c.lineCap = 'round';
  c.globalAlpha *= fade(t);
  effects[id](c, t, body, front, bodyTime);
  c.restore();
}

/** Crisp, distinctive stationary micro-trick VFX when staying still on the desk. */
const trickEffects: Record<CompanionId, Effects> = {
  ember: (c, t, body, front) => {
    if (!front) return;
    for (let i = 0; i < 4; i++) {
      const age = phase(t, 0.14 + i * 0.12, 0.8 + i * 0.06);
      if (age <= 0 || age >= 1) continue;
      const x = body.x + (i % 2 ? 1 : -1) * (8 + 8 * age);
      const y = -8 - body.lift - 18 * age;
      glow(c, x, y, 3.5 * wave(age), '#ff9c42');
      dot(c, x, y, '#ffeaa8', i === 0 ? 2 : 1);
    }
  },
  moon: (c, t, body, front) => {
    if (!front) {
      const g = wave(t);
      glow(c, body.x, -body.lift - 24, 9 * g, '#b4a8ff');
      return;
    }
    for (let i = 0; i < 4; i++) {
      const a = t * tau + (i * tau) / 4;
      const x = body.x + Math.cos(a) * 14;
      const y = -18 - body.lift + Math.sin(a) * 5;
      glint(c, x, y, 2.0 * wave(t), i % 2 ? '#fff1c1' : '#d6c8ff');
    }
  },
  moss: (c, t, body, front) => {
    if (!front) return;
    for (let i = 0; i < 5; i++) {
      const age = phase(t, 0.12 + i * 0.08, 0.85 + i * 0.03);
      if (age <= 0 || age >= 1) continue;
      const x = body.x + Math.sin(i * 2.1 + age * 4) * (10 + 6 * age);
      const y = -20 - body.lift - 14 * age;
      dot(c, x, y, i % 2 ? '#b8e88c' : '#ffd8e4', i === 1 ? 2 : 1);
    }
  },
  'blue-jelly': (c, t, body, front) => {
    if (!front) {
      glow(c, body.x, -body.lift - 16, 11 * wave(t), '#63e3f8');
      return;
    }
    for (let i = 0; i < 5; i++) {
      const age = phase(t, 0.1 + i * 0.1, 0.78 + i * 0.05);
      if (age <= 0 || age >= 1) continue;
      const x = body.x + Math.sin(i * 2.2 + age * 3.5) * 11;
      const y = -14 - body.lift - 20 * age;
      const r = 1.6 + (i % 2) * 0.8;
      ring(c, x, y, r, r, '#88ecff', 0.8);
      dot(c, x - 0.6, y - 0.7, '#e9fdff');
    }
  },
  'spider-man': (c, t, body, front, bodyTime) => {
    const hand = handPosition(
      'spider-man',
      bodyTime,
      body,
      'right',
      26,
      26,
      trickArmAngles('spider-man', bodyTime),
    );
    if (front && t < 0.35) {
      const s = wave(phase(t, 0, 0.35));
      for (const side of [-1, 1]) {
        const x = body.x + side * 10,
          y = -body.lift - 26;
        stroke(
          c,
          [
            [x, y],
            [x + side * 3 * s, y - 2.5],
            [x + side * 5.5 * s, y - 1],
          ],
          '#ffc39e',
          1.1,
        );
      }
    }
    if (!front) {
      const web = wave(phase(t, 0.2, 0.72));
      if (web > 0.05) {
        stroke(
          c,
          [hand, [hand[0] + 13 * web, hand[1] - 18 * web]],
          '#e3f7ff',
          1.1,
        );
        glint(c, hand[0] + 13 * web, hand[1] - 18 * web, 1.8 * web, '#ffffff');
      }
    }
  },
  'iron-man': (c, t, body, front) => {
    const y = -body.lift;
    const hover = wave(phase(t, 0.14, 0.88));
    if (!front && hover > 0.05) {
      for (const boot of [-5, 5]) {
        const x = body.x + boot;
        const len = (5 + body.lift * 0.7) * hover;
        stroke(
          c,
          [
            [x, y - 1],
            [x, y + len],
          ],
          '#4fc9ee',
          2.8,
        );
        stroke(
          c,
          [
            [x, y - 1],
            [x, y + len * 0.65],
          ],
          '#eaffff',
          1.2,
        );
      }
      ring(c, body.x, 0.5, 6 + 7 * hover, 1.4 + hover, '#7de6ff', 0.75);
    } else if (front && hover > 0.1) {
      const a = t * 4;
      ring(c, body.x, y - 16, 14, 14, '#79e2f2', 0.7, a, a + 0.9);
      ring(
        c,
        body.x,
        y - 16,
        14,
        14,
        '#79e2f2',
        0.7,
        a + Math.PI,
        a + Math.PI + 0.9,
      );
    }
  },
  thor: (c, t, body, front, bodyTime) => {
    if (!front) return;
    const hammer = handPosition(
      'thor',
      bodyTime,
      body,
      'left',
      6,
      19,
      trickArmAngles('thor', bodyTime),
    );
    const spin = wave(phase(t, 0.16, 0.86));
    if (spin > 0.05) {
      ring(
        c,
        hammer[0],
        hammer[1],
        5.5,
        5.5,
        '#9ec7ff',
        0.95,
        t * 14,
        t * 14 + 2.6,
      );
      glint(
        c,
        hammer[0] + Math.cos(t * 14) * 5.5,
        hammer[1] + Math.sin(t * 14) * 5.5,
        2.1 * spin,
        '#edf8ff',
      );
    }
  },
  hulk: (c, t, body, front) => {
    if (!front) return;
    const thump = phase(t, 0.36, 0.86);
    if (thump > 0 && thump < 1) {
      ring(c, body.x, 0, 4 + thump * 16, 1 + thump * 2.5, '#a8f087', 1.1);
      motes(c, body.x, -4, thump, 10, '#c8f7a4', 5);
    }
  },
  'captain-america': (c, t, body, front, bodyTime) => {
    if (!front) return;
    const shieldPos = handPosition(
      'captain-america',
      bodyTime,
      body,
      'left',
      9,
      25,
      trickArmAngles('captain-america', bodyTime),
    );
    const sheen = wave(phase(t, 0.2, 0.82));
    if (sheen > 0.05) {
      glint(c, shieldPos[0], shieldPos[1], 3.2 * sheen, '#fff8dc');
      ring(
        c,
        shieldPos[0],
        shieldPos[1],
        4.5 * sheen,
        4.5 * sheen,
        '#a2d2ff',
        0.75,
      );
    }
  },
  'black-widow': (c, t, body, front, bodyTime) => {
    if (!front) return;
    const charge = wave(phase(t, 0.14, 0.86));
    if (charge <= 0.05) return;
    const angles = trickArmAngles('black-widow', bodyTime);
    for (const side of ['left', 'right'] as const) {
      const hand = handPosition(
        'black-widow',
        bodyTime,
        body,
        side,
        side === 'left' ? 10 : 26,
        26,
        angles,
      );
      glow(c, hand[0], hand[1], 4 * charge, '#7ca2ff');
      glint(c, hand[0], hand[1], 2.2 * charge, '#dcf8ff');
    }
  },
  hawkeye: (c, t, body, front, bodyTime) => {
    if (!front) return;
    const hand = handPosition(
      'hawkeye',
      bodyTime,
      body,
      'right',
      28,
      22,
      trickArmAngles('hawkeye', bodyTime),
    );
    const aim = wave(phase(t, 0.15, 0.85));
    if (aim > 0.05) {
      ring(c, hand[0] + 10, hand[1] - 4, 3.5 * aim, 3.5 * aim, '#dfb9ff', 0.8);
      dot(c, hand[0] + 10, hand[1] - 4, '#fff1cc');
    }
  },
};

export function drawTrick(
  c: Pen,
  id: CompanionId,
  t: number,
  body: AbilityPose,
  x: number,
  y: number,
  scale: number,
  facing: number,
  front: boolean,
  bodyTime = t,
) {
  c.save();
  c.translate(x, y);
  c.scale(scale * facing, scale);
  c.lineJoin = 'round';
  c.lineCap = 'round';
  c.globalAlpha *= fade(t);
  trickEffects[id](c, t, body, front, bodyTime);
  c.restore();
}

export interface AmbientEffectState {
  elapsed: number;
  petting: number;
  blissAge: number;
  perkAge: number;
  startleAge: number;
  landingAge: number;
  alertAge: number;
  catchReady: boolean;
  running: boolean;
  flying: boolean;
  dragging: boolean;
}

const affectionColors: Record<CompanionId, readonly [string, string]> = {
  ember: ['#ff9c82', '#ffe099'],
  moon: ['#dfb8ff', '#fff0c4'],
  moss: ['#f6a5b8', '#c8ea9b'],
  'blue-jelly': ['#7ce9ff', '#ffd0ea'],
  'spider-man': ['#ff8d8d', '#d9f2ff'],
  'iron-man': ['#7eeeff', '#ffcf7d'],
  thor: ['#9ed0ff', '#ffe8a3'],
  hulk: ['#a9f28b', '#ffe0a3'],
  'captain-america': ['#8ec5ff', '#ff9e9e'],
  'black-widow': ['#ff8ea5', '#b5dcff'],
  hawkeye: ['#d6a8ff', '#ffe29c'],
};

/** Subtle, interactive micro-VFX for petting, hover-perks, startles, landings, and flight trails. */
export function drawAmbientEffects(
  c: Pen,
  id: CompanionId,
  state: AmbientEffectState,
  x: number,
  y: number,
  scale: number,
  facing: number,
) {
  c.save();
  c.translate(x, y);
  c.scale(scale, scale);
  const [primary, secondary] = affectionColors[id];

  // Continuous affection hearts/sparkles while being petted.
  if (state.petting > 0.16) {
    const count = state.petting > 0.6 ? 3 : 2;
    for (let i = 0; i < count; i++) {
      const cycle = ((state.elapsed + i * 380) % 1150) / 1150;
      const px =
        (i - (count - 1) / 2) * 11 + Math.sin(cycle * Math.PI * 2 + i) * 3;
      const py = -25 - cycle * 19;
      c.save();
      c.globalAlpha = Math.min(1, state.petting * 1.1) * (1 - cycle);
      if (id === 'blue-jelly') {
        ring(c, px, py, 2.2, 2.2, primary, 0.85);
        dot(c, px - 0.7, py - 0.7, '#e8fdff');
      } else {
        tinyHeart(c, px, py, i % 2 ? secondary : primary);
      }
      c.restore();
    }
  }

  // Bliss flourish burst after sustained petting or head-pat!
  if (state.blissAge >= 0 && state.blissAge < 1100) {
    const u = state.blissAge / 1100;
    c.save();
    c.globalAlpha = 1 - u;
    for (let i = 0; i < 6; i++) {
      const a = (i * tau) / 6 - Math.PI / 2;
      const r = 7 + 16 * u;
      const px = Math.cos(a) * r;
      const py = -20 + Math.sin(a) * r * 0.75 - 6 * u;
      if (i % 2 === 0) tinyHeart(c, px, py, primary);
      else glint(c, px, py, 2.2 * (1 - u), secondary);
    }
    c.restore();
  }

  // Subtle approach greeting perk sparkle.
  if (state.perkAge >= 0 && state.perkAge < 520) {
    const u = state.perkAge / 520;
    c.save();
    c.globalAlpha = wave(u) * 0.9;
    glint(c, 11 * facing, -31 - 4 * u, 2.4 * wave(u), secondary);
    c.restore();
  }

  // Fast cursor swipe reflex (Spider-Sense for Spider-Man, alert spark for others).
  if (state.startleAge >= 0 && state.startleAge < 600) {
    const u = state.startleAge / 600;
    const s = wave(u);
    c.save();
    c.globalAlpha = s;
    if (id === 'spider-man') {
      for (const side of [-1, 1]) {
        const sx = side * 11;
        const sy = -28;
        stroke(
          c,
          [
            [sx, sy],
            [sx + side * 3 * s, sy - 3],
            [sx + side * 5 * s, sy - 1],
            [sx + side * 8 * s, sy - 4.5],
          ],
          '#ffbc96',
          1.2,
        );
      }
    } else {
      for (const side of [-1, 1]) {
        stroke(
          c,
          [
            [side * 9, -30],
            [side * 12, -34],
          ],
          secondary,
          1.0,
        );
      }
    }
    c.restore();
  }

  // AI agent alert / permission prompt attention pulse.
  if (state.alertAge >= 0 && state.alertAge < 900) {
    const u = state.alertAge / 900;
    c.save();
    c.globalAlpha = (1 - u) * 0.85;
    ring(c, 0, -28, 4 + 12 * u, 4 + 12 * u, primary, 0.9);
    c.restore();
  }

  // Catch-ready shimmer while dragging a file over the pet.
  if (state.catchReady) {
    const pulse = 0.5 + 0.5 * Math.sin(state.elapsed / 180);
    c.save();
    c.globalAlpha = 0.45 + 0.4 * pulse;
    glint(c, -10, -29 - pulse * 2, 2.0, primary);
    glint(c, 10, -27 - (1 - pulse) * 2, 1.8, secondary);
    c.restore();
  }

  // Juicy landing dust / sparkle puff after dropping from a drag!
  if (state.landingAge >= 0 && state.landingAge < 520) {
    const u = state.landingAge / 520;
    c.save();
    c.globalAlpha = (1 - u) * 0.85;
    ring(c, 0, 0, 4 + 14 * u, 1 + 2 * u, secondary, 0.9);
    for (const side of [-1, 1]) {
      dot(c, side * (6 + 11 * u), -2 - 4 * wave(u), '#ece6d8', 2);
      dot(c, side * (4 + 8 * u), -1 - 2 * wave(u), primary, 1);
    }
    c.restore();
  }

  // Iron Man boot thrusters when flying/sprinting, or subtle running speed dust.
  if (state.flying && id === 'iron-man') {
    const flicker = 0.85 + 0.2 * Math.sin(state.elapsed / 35);
    for (const boot of [-5, 5]) {
      stroke(
        c,
        [
          [boot, -2],
          [boot - 2 * facing, 5 * flicker],
        ],
        '#4ac7ee',
        2.6,
      );
      stroke(
        c,
        [
          [boot, -2],
          [boot - 1 * facing, 3.2 * flicker],
        ],
        '#ecffff',
        1.1,
      );
    }
  } else if (state.running) {
    const dustPhase = (state.elapsed % 320) / 320;
    c.save();
    c.globalAlpha = (1 - dustPhase) * 0.7;
    if (id === 'blue-jelly') {
      ring(
        c,
        -9 * facing - 7 * facing * dustPhase,
        -10 - 5 * dustPhase,
        1.8,
        1.8,
        '#8beeff',
        0.8,
      );
    } else if (id === 'thor') {
      dot(
        c,
        -8 * facing - 8 * facing * dustPhase,
        -8 - 4 * dustPhase,
        '#b8e0ff',
        2,
      );
    } else {
      dot(
        c,
        -8 * facing - 8 * facing * dustPhase,
        -1 - 3 * dustPhase,
        '#ded9cc',
        2,
      );
    }
    c.restore();
  }

  c.restore();
}
