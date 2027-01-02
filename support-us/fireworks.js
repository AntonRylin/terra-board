// Fireworks in Terra's colours for the support pages: small bursts at a button, and a whole show on the
// thank-you page. One canvas over the page that takes no clicks; it stops drawing when the sky is empty.
// With the system's reduced-motion setting nothing flies.
const still = matchMedia('(prefers-reduced-motion: reduce)');
const night = matchMedia('(prefers-color-scheme: dark)');
const DAY = ['#d6457c', '#2563eb', '#f59e0b', '#16a34a', '#7c3aed', '#ea580c'];
const NIGHT = ['#ff8fb8', '#7fb0ff', '#ffd166', '#6ee7a8', '#c4a5ff', '#ffa36b'];
export const ROSE = { day: ['#d6457c', '#f07fa8', '#f59e0b'], night: ['#ff8fb8', '#ffc2d8', '#ffd166'] };
const HEARTS = { day: ['#d6457c', '#e8628f', '#f07fa8'], night: ['#ff6f9f', '#ff8fb8', '#ffb3cd'] };
const GOLD = { day: ['#e08a00', '#f5a524'], night: ['#ffd166', '#ffe3a3'] };

const HEART = new Path2D('M0-3.2C-1.6-7.4-8-6.6-8-1.4-8 3.2-2.6 6 0 8.4 2.6 6 8 3.2 8-1.4 8-6.6 1.6-7.4 0-3.2Z');
const MAX = 2000;
// A spark remembers where it was, for its trail: a place every 14 ms, whatever the screen's speed.
const TRAIL = 14;
let canvas, pen, scale = 1, drawing = 0, last = 0;
const sparks = [];
const rockets = [];
const flashes = [];

const pick = (list) => list[Math.floor(Math.random() * list.length)];
const between = (a, b) => a + Math.random() * (b - a);
const palette = (colors) => (colors ? (night.matches ? colors.night : colors.day) : night.matches ? NIGHT : DAY);

// The soft light around a spark, drawn once per colour and then only copied.
const glows = new Map();
function glowOf(color) {
  let g = glows.get(color);
  if (!g) {
    g = document.createElement('canvas');
    g.width = g.height = 32;
    const c = g.getContext('2d');
    const light = c.createRadialGradient(16, 16, 0, 16, 16, 16);
    light.addColorStop(0, color);
    light.addColorStop(0.25, color + '88');
    light.addColorStop(1, color + '00');
    c.fillStyle = light;
    c.fillRect(0, 0, 32, 32);
    glows.set(color, g);
  }
  return g;
}

function fit() {
  scale = Math.min(devicePixelRatio || 1, 2);
  canvas.width = innerWidth * scale;
  canvas.height = innerHeight * scale;
}
function ready() {
  if (!canvas) {
    canvas = document.createElement('canvas');
    canvas.className = 'sky';
    canvas.setAttribute('aria-hidden', 'true');
    document.body.append(canvas);
    pen = canvas.getContext('2d');
    addEventListener('resize', fit);
    fit();
  }
  if (!drawing) {
    last = performance.now();
    drawing = requestAnimationFrame(frame);
  }
}

function spark(x, y, vx, vy, color, more) {
  if (sparks.length < MAX)
    sparks.push({ x, y, vx, vy, color, age: 0, life: 1, size: 2.4, fall: 260, drag: 1.9, turn: 0, heart: false, twinkle: false, long: 6, seen: 0, trail: [], ...more });
}

function frame(now) {
  // A slow frame moves everything as far as the time that passed, up to a twentieth of a second.
  const step = Math.min((now - last) / 1000, 0.05);
  last = now;
  pen.setTransform(scale, 0, 0, scale, 0, 0);
  pen.clearRect(0, 0, innerWidth, innerHeight);
  // Light adds up on a dark page; on a light one it would only turn white.
  pen.globalCompositeOperation = night.matches ? 'lighter' : 'source-over';
  pen.lineCap = 'round';

  for (let i = flashes.length - 1; i >= 0; i--) {
    const f = flashes[i];
    f.age += step;
    const t = f.age / 0.42;
    if (t >= 1) { flashes.splice(i, 1); continue; }
    const r = f.size * (0.35 + 0.65 * t);
    const glow = pen.createRadialGradient(f.x, f.y, 0, f.x, f.y, r);
    glow.addColorStop(0, f.color);
    glow.addColorStop(1, f.color + '00');
    pen.globalAlpha = (1 - t) ** 2 * (night.matches ? 0.5 : 0.22);
    pen.fillStyle = glow;
    pen.fillRect(f.x - r, f.y - r, 2 * r, 2 * r);
  }

  for (let i = rockets.length - 1; i >= 0; i--) {
    const r = rockets[i];
    r.age += step;
    if (r.age < 0) continue;
    const t = Math.min(r.age / r.time, 1);
    const up = 1 - (1 - t) ** 2.2;
    const x = r.from + (r.x - r.from) * up;
    const y = innerHeight + 10 + (r.y - innerHeight - 10) * up;
    spark(x, y, between(-14, 14), between(20, 90), r.color, { life: between(0.25, 0.5), size: 1.7, fall: 60 });
    pen.globalAlpha = 1;
    pen.fillStyle = r.color;
    pen.beginPath();
    pen.arc(x, y, 2.6, 0, 7);
    pen.fill();
    if (t === 1) {
      rockets.splice(i, 1);
      SHAPES[r.shape](r.x, r.y, r.color, r.power);
      flashes.push({ x: r.x, y: r.y, age: 0, size: 190 * r.power, color: r.color });
    }
  }

  for (let i = sparks.length - 1; i >= 0; i--) {
    const s = sparks[i];
    s.age += step;
    // Not off yet: the hearts of a burst leave one after the other.
    if (s.age < 0) continue;
    const t = s.age / s.life;
    if (t >= 1) {
      // The last one takes its place: nothing has to move up.
      sparks[i] = sparks[sparks.length - 1];
      sparks.pop();
      continue;
    }
    const slow = Math.exp(-s.drag * step);
    s.vx *= slow;
    s.vy = s.vy * slow + s.fall * step;
    if (!s.heart && (s.seen += step * 1000) >= TRAIL) {
      s.seen = 0;
      s.trail.push(s.x, s.y);
      if (s.trail.length > s.long * 2) s.trail.splice(0, 2);
    }
    s.x += s.vx * step;
    s.y += s.vy * step;
    let alpha = t < 0.55 ? 1 : 1 - (t - 0.55) / 0.45;
    if (s.twinkle && t > 0.45) alpha *= 0.35 + 0.65 * Math.abs(Math.sin(s.age * 26 + s.turn));
    pen.globalAlpha = alpha;
    if (s.heart) {
      const size = (s.size / 8) * (t < 0.15 ? t / 0.15 : 1);
      pen.save();
      pen.translate(s.x, s.y);
      pen.rotate(Math.sin(s.age * 3 + s.turn) * 0.35);
      pen.scale(size, size);
      pen.fillStyle = s.color;
      pen.fill(HEART);
      pen.restore();
    } else {
      // The trail thins out and fades towards its end.
      const { trail } = s;
      const width = s.size * (1 - 0.45 * t);
      pen.strokeStyle = s.color;
      for (let part = 0; part < 3; part++) {
        const from = Math.floor((trail.length / 2) * (part / 3)) * 2;
        if (from >= trail.length) continue;
        pen.globalAlpha = alpha * [0.16, 0.3, 0.95][part];
        pen.lineWidth = width * [0.55, 0.8, 1][part];
        pen.beginPath();
        pen.moveTo(trail[from], trail[from + 1]);
        for (let k = from + 2; k < trail.length; k += 2) pen.lineTo(trail[k], trail[k + 1]);
        pen.lineTo(s.x, s.y);
        pen.stroke();
      }
      const r = s.size * (night.matches ? 4.2 : 3);
      pen.globalAlpha = alpha * (night.matches ? 0.75 : 0.35);
      pen.drawImage(glowOf(s.color), s.x - r, s.y - r, 2 * r, 2 * r);
    }
  }
  pen.globalAlpha = 1;
  drawing = sparks.length || rockets.length || flashes.length ? requestAnimationFrame(frame) : 0;
  if (!drawing) pen.clearRect(0, 0, innerWidth, innerHeight);
}

// How a rocket opens. The heart and Terra's X keep their shape while they fall.
const SHAPES = {
  ball(x, y, color, power) {
    const second = pick(palette());
    for (let i = 0; i < 150 * power; i++) {
      // Evenly over a ball seen from outside: dense at the rim, like a real one.
      const angle = Math.random() * Math.PI * 2;
      const speed = 640 * power * Math.sqrt(1 - Math.random() ** 2) * between(0.93, 1.05);
      spark(x, y, Math.cos(angle) * speed, Math.sin(angle) * speed, i % 4 ? color : second, {
        life: between(1.2, 2), size: between(2, 3.2), fall: 130, drag: 2.7, long: 9, twinkle: i % 3 === 0, turn: Math.random() * 6,
      });
    }
  },
  willow(x, y, _color, power) {
    const gold = palette(GOLD);
    for (let i = 0; i < 96 * power; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 460 * power * Math.sqrt(Math.random());
      spark(x, y, Math.cos(angle) * speed, Math.sin(angle) * speed - 60, pick(gold), {
        life: between(1.9, 2.9), size: between(1.6, 2.6), fall: 150, drag: 1.7, long: 26, twinkle: true, turn: i,
      });
    }
  },
  ring(x, y, color, power) {
    const tilt = between(0.35, 0.6);
    for (let i = 0; i < 80; i++) {
      const angle = (i / 80) * Math.PI * 2;
      spark(x, y, Math.cos(angle) * 640 * power, Math.sin(angle) * 640 * power * tilt, color, { life: 1.6, size: 3, fall: 110, drag: 2.4, long: 7 });
    }
    SHAPES.ball(x, y, pick(palette()), power * 0.6);
  },
  heart(x, y, _color, power) {
    const colors = palette(HEARTS);
    for (let i = 0; i < 90; i++) {
      const a = (i / 90) * Math.PI * 2;
      const hx = 16 * Math.sin(a) ** 3;
      const hy = -(13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a));
      for (const size of [1, 0.62])
        spark(x, y, hx * 25 * power * size, hy * 25 * power * size, size === 1 ? colors[0] : colors[1], {
          life: between(1.7, 2.1), size: size === 1 ? 3.6 : 2.6, fall: 60, long: 5, twinkle: true, turn: i,
        });
    }
  },
  x(x, y, color, power) {
    // The four strokes of the mark, from src/startup.css: 16 to 41 of 100.
    for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]])
      for (let i = 0; i < 24; i++) {
        const far = (9 + (25 * i) / 23) * 11 * power;
        for (let k = 0; k < 2; k++)
          spark(x, y, sx * far + between(-7, 7), sy * far + between(-7, 7), color, { life: between(1.7, 2.1), size: 3.2, fall: 60, long: 4, twinkle: true, turn: i });
      }
  },
};

/** Sparks and small hearts from the middle of an element, more of them for a bigger amount. */
export function burst(element, amount = 1, colors = null) {
  if (still.matches) return;
  ready();
  const box = element.getBoundingClientRect();
  const x = box.left + box.width / 2;
  const y = box.top + box.height / 2;
  const tones = palette(colors);
  for (let i = 0; i < 20 + 22 * amount; i++) {
    const angle = Math.random() * Math.PI * 2;
    const speed = between(170, 330 + 90 * amount);
    // From the edge, so that they come out from behind the words.
    spark(x + Math.cos(angle) * box.width * 0.42, y + Math.sin(angle) * box.height * 0.42,
      Math.cos(angle) * speed, Math.sin(angle) * speed - 90, pick(tones), { life: between(0.55, 1), size: between(2, 3.4), fall: 420 });
  }
  const many = Math.round(2 + 3 * amount);
  for (let i = 0; i < many; i++)
    floatHeart(box.left + box.width * ((i + between(0.2, 0.8)) / many), box.top + between(0, 10), between(8, 10 + 3 * amount), between(0, 0.32));
}
function floatHeart(x, y, size, delay = 0) {
  spark(x, y, between(-45, 45), between(-230, -110), pick(palette(HEARTS)), {
    age: -delay, life: between(1.1, 1.8), size, fall: -40, drag: 1.1, heart: true, turn: Math.random() * 6,
  });
}
/** A few hearts that rise from a button while the pointer is on it. Returns how to stop them. */
export function hearts(element) {
  if (still.matches) return () => {};
  const one = () => {
    ready();
    const box = element.getBoundingClientRect();
    floatHeart(box.left + between(0.15, 0.85) * box.width, box.top + 4, between(8, 13));
  };
  one();
  const timer = setInterval(one, 260);
  return () => clearInterval(timer);
}
const launch = (shape, across, high, delay, power, color) =>
  rockets.push({
    shape, power, color: color || pick(palette()), x: innerWidth * across, y: innerHeight * high,
    from: innerWidth * (across + between(-0.06, 0.06)), age: -delay, time: between(0.75, 0.95),
  });
/** The whole show, about five seconds: single rockets, a heart, Terra's X, and a finale. */
export function show() {
  if (still.matches) return;
  ready();
  const power = Math.min(1, 0.55 + innerWidth / 2600);
  const rose = palette(ROSE)[0];
  launch('ball', 0.24, 0.3, 0, power);
  launch('ring', 0.76, 0.26, 0.35, power);
  launch('heart', 0.5, 0.24, 0.95, power * 1.15, rose);
  launch('willow', 0.17, 0.3, 1.5, power);
  launch('ball', 0.84, 0.36, 1.7, power * 0.9);
  launch('x', 0.5, 0.26, 2.35, power * 1.1, palette()[1]);
  for (const [shape, at, high, after] of [['ball', 0.14, 0.28, 3.1], ['ball', 0.86, 0.26, 3.2], ['ball', 0.3, 0.42, 3.35], ['ball', 0.7, 0.4, 3.45], ['heart', 0.5, 0.24, 3.65], ['willow', 0.22, 0.2, 3.9], ['willow', 0.78, 0.2, 4]])
    launch(shape, at, high, after, shape === 'heart' ? power * 1.2 : power, shape === 'heart' ? rose : undefined);
}
