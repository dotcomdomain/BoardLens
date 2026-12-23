// Grid search using alternating four-quadrant corner responses.
function grid({ width: w, height: h, data: d }, last, tracking = false) {
  const pixel = (x, y) => 4 * (Math.floor(y) * w + Math.floor(x));
  function corner(x, y, r) {
    const a = pixel(x - r, y - r),
      b = pixel(x + r, y + r),
      c = pixel(x - r, y + r),
      e = pixel(x + r, y - r);
    let h = 0,
      v = 0;
    for (let i = 0; i < 3; i++) {
      h += Math.min(
        Math.abs(d[a + i] - d[e + i]),
        Math.abs(d[b + i] - d[c + i]),
      );
      v += Math.min(
        Math.abs(d[a + i] - d[c + i]),
        Math.abs(d[b + i] - d[e + i]),
      );
    }
    return Math.min(1, h / 105, v / 105);
  }
  function score(x, y, s, r, minimum = 0) {
    // At small scales, subpixel probes can land on the same pixel.
    const radius = Math.max(0.8, s * r);
    let sum = 0;
    // Each unvisited corner contributes at most one. Keep ties and a
    // rounding margin so pruning cannot change which grid wins.
    const required = minimum * 49 - 1e-9;
    for (let i = 1; i < 8; i++) {
      for (let j = 1; j < 8; j++) sum += corner(x + i * s, y + j * s, radius);
      if (sum + 7 * (7 - i) < required) return 0;
    }
    return sum / 49;
  }
  // A clipped board can score highly when toolbar edges fill the missing
  // rows. Verify the *same alternating colors* span both outer ranks/files.
  // Work only on the final candidate, never during the scale search.
  function complete({ x, y, s }) {
    const sums = [0, 0, 0],
      edges = [[], [], [], []];
    for (let i = 1; i < 8; i++)
      for (let j = 1; j < 8; j++) {
        const u = x + i * s,
          v = y + j * s,
          r = 0.09 * s;
        const a = pixel(u - r, v - r),
          b = pixel(u + r, v + r),
          c = pixel(u - r, v + r),
          e = pixel(u + r, v - r);
        const contrast = [];
        for (let k = 0; k < 3; k++) {
          const value =
            (d[a + k] + d[b + k] - d[c + k] - d[e + k]) *
            ((i + j) % 2 ? -1 : 1);
          contrast.push(value);
          sums[k] += value;
        }
        if (i === 1) edges[0].push(contrast);
        if (i === 7) edges[1].push(contrast);
        if (j === 1) edges[2].push(contrast);
        if (j === 7) edges[3].push(contrast);
      }
    const strength = Math.hypot(...sums);
    if (strength < 49 * 20) return false;
    return edges.every(
      (edge) =>
        edge.filter(
          (c) =>
            c[0] * sums[0] + c[1] * sums[1] + c[2] * sums[2] > strength * 20,
        ).length >= 3,
    );
  }
  if (last && score(last.x, last.y, last.s, 0.055) > 0.52 && complete(last))
    return last;
  if (tracking) return null;
  let best = 0.4,
    found = null;
  const size = Math.min(w, h);
  for (let s = size / 8; s >= size / 17; s -= 0.85) {
    const bonus = (0.08 * s) / size;
    if (best >= 1 + bonus) break;
    let step = s * 0.135;
    for (let x = 0; x + 8 * s <= w + 0.1; x += step)
      for (let y = 0; y + 8 * s <= h + 0.1; y += step) {
        const middle =
          corner(x + 3 * s, y + 3 * s, s * 0.116) +
          corner(x + 5 * s, y + 5 * s, s * 0.116);
        if (middle < 0.55) continue;
        // The coarse score uses these exact two probes when radius >= 0.8.
        if (s * 0.116 >= 0.8 && middle + 47 < (best - bonus) * 49 - 1e-9)
          continue;
        let v = score(x, y, s, 0.116, best - bonus) + bonus;
        if (v > best) {
          best = v;
          found = { x, y, s };
        }
      }
  }
  if (!found) return null;
  for (let radius of [0.065, 0.03, 0.014]) {
    const { x, y, s } = found;
    // A perfect center uniquely wins because every shift has a penalty.
    // Otherwise use its score as a lower bound, preserving traversal order.
    const center = score(x, y, s, radius);
    if (center === 1) {
      best = center;
      continue;
    }
    best = 0;
    for (let i = -4; i <= 4; i++)
      for (let j = -4; j <= 4; j++)
        for (let k = -3; k <= 3; k++) {
          let a = x + i * s * radius * 0.65,
            b = y + j * s * radius * 0.65,
            t = s + k * s * radius * 0.14;
          if (a < -2 || b < -2 || a + 8 * t > w + 2 || b + 8 * t > h + 2)
            continue;
          const penalty = 0.0001 * (i * i + j * j + k * k);
          if (best >= 1 - penalty) continue;
          let v =
            score(a, b, t, radius, Math.max(center, best) + penalty) - penalty;
          if (v > best) {
            best = v;
            found = { x: a, y: b, s: t };
          }
        }
  }
  return best > 0.38 && complete(found) ? found : null;
}
// Per-square foreground statistics relative to the local background.
function observe(im, g) {
  const { data: d, width: w } = im;
  // The same 16 probe coordinates repeat across each rank and file.
  const xs = new Int32Array(128),
    ys = new Int32Array(128);
  for (let i = 0; i < 128; i++) {
    const offset = ((i >> 4) + (0.18 + 0.04 * (i & 15))) * g.s;
    xs[i] = 4 * Math.floor(g.x + offset);
    ys[i] = 4 * w * Math.floor(g.y + offset);
  }
  const reds = new Uint8Array(16),
    greens = new Uint8Array(16),
    blues = new Uint8Array(16);
  return Array.from({ length: 64 }, (_, n) => {
    const colBase = (n % 8) * 16,
      rowBase = (n >> 3) * 16;
    function pixel(u, v) {
      return (
        4 *
        (Math.floor(g.x + ((n % 8) + u) * g.s) +
          w * Math.floor(g.y + ((n >> 3) + v) * g.s))
      );
    }
    let count = 0;
    function border(p) {
      reds[count] = d[p];
      greens[count] = d[p + 1];
      blues[count++] = d[p + 2];
    }
    for (let a of [0.08, 0.92])
      for (let b of [0.17, 0.33, 0.67, 0.83]) {
        border(pixel(a, b));
        border(pixel(b, a));
      }
    const red = reds.sort()[8],
      green = greens.sort()[8],
      blue = blues.sort()[8];
    let dark = 0,
      light = 0,
      ink = 0;
    for (let i = 0; i < 16; i++)
      for (let j = 0; j < 16; j++) {
        const p = xs[colBase + i] + ys[rowBase + j];
        const r = d[p],
          gr = d[p + 1],
          b = d[p + 2];
        if (gr - r > 55 || b - gr > 54 || r - b > 125) continue;
        if (
          Math.abs(r - red) > 32 ||
          Math.abs(gr - green) > 32 ||
          Math.abs(b - blue) > 32
        ) {
          const v = (r + gr + b) / 765;
          ink++;
          dark += 1 - v;
          light += v;
        }
      }
    // Ivory pieces on cream tiles can leave only their dark outline visible.
    // Look for a bright interior enclosed by ink on both sides of several rows.
    if (ink >= 16 && ink < 90 && Math.min(red, green, blue) > 165) {
      let enclosed = 0;
      for (let row = 0; row < 12; row++) {
        const y = 0.26 + row * 0.05;
        let left = false,
          right = false;
        for (let col = 0; col < 13; col++) {
          for (const side of [-1, 1]) {
            const p = pixel(0.5 + side * (0.075 + col * 0.025), y);
            const r = d[p],
              g = d[p + 1],
              b = d[p + 2];
            if (r + g + b > 480 || g - r > 55 || b - g > 54 || r - b > 125)
              continue;
            if (side < 0) left = true;
            else right = true;
          }
        }
        const p = pixel(0.5, y);
        if (left && right && Math.min(d[p], d[p + 1], d[p + 2]) > 155)
          enclosed++;
      }
      if (enclosed >= 3) {
        const fill = Math.max(0, 96 - ink);
        ink += fill;
        light += fill * 0.9;
        dark += fill * 0.1;
      }
    }
    return [ink / 256, dark / 256, light / 256];
  });
}
function layout(chess) {
  return chess.colors();
}
function fit(obs, expected, side) {
  const near = obs.slice(48).reduce((a, p) => a + p[2] - p[1], 0);
  const far = obs.slice(0, 16).reduce((a, p) => a + p[2] - p[1], 0);
  const flip = side ? side === 2 : near < far;
  const cells = flip ? obs.slice().reverse() : obs;
  const centroids = ["-", "w", "b"].map((c) => {
    let group = cells.filter((_, i) => expected[i] === c);
    return [0, 1, 2].map(
      (k) => group.reduce((a, p) => a + p[k], 0) / group.length,
    );
  });
  if (
    centroids.some((p) => !Number.isFinite(p[0])) ||
    centroids[0][0] > 0.14 ||
    Math.min(...centroids.slice(1).map((p) => p[0])) < 0.24
  )
    return null;
  // Exclude changed squares when starting just after an opening move.
  const labels = cells
    .map((p, i) => (p[0] < 0.17 === (expected[i] === "-") ? expected[i] : "?"))
    .join("");
  if (difference(labels, expected) > 4) return null;
  return { flip, samples: cells, expected: labels };
}
function classify(obs, model) {
  if (model.flip) obs = obs.slice().reverse();
  return obs
    .map((p, index) => {
      if (model.overrides?.[index]) {
        if (p.every((v, k) => Math.abs(v - model.samples[index][k]) < 0.025))
          return model.overrides[index];
      }
      if (p[0] < 0.17) return "-";
      // A single nearest sample is equivalent to taking the minimum for
      // each class first. Keep the old tie order and skip unknown samples.
      let best = Infinity,
        winner = 0;
      for (let j = 0; j < model.samples.length; j++) {
        const label = "-wb".indexOf(model.expected[j]);
        if (label < 0) continue;
        const q = model.samples[j];
        const d0 = p[0] - q[0],
          d1 = p[1] - q[1],
          d2 = p[2] - q[2];
        const d = d0 * d0 + d1 * d1 + d2 * d2;
        if (d < best || (d === best && label < winner)) {
          best = d;
          winner = label;
        }
      }
      return "-wb"[winner];
    })
    .join("");
}
function difference(a, b) {
  let count = 0;
  for (let i = 0; i < 64; i++) if (a[i] !== b[i]) count++;
  return count;
}
// Compare observations from two verified board states. If the destination now
// looks like the recapturing piece and no longer resembles its old occupant,
// this evidence can disambiguate a highlighted glyph. The legal move matcher
// also requires exactly one valid pair and a match on all 64 square colors.
function transferredPiece(before, after, from, to) {
  if (!before) return false;
  const distance = (a, b) => a.reduce((sum, x, i) => sum + (x - b[i]) ** 2, 0);
  const source = distance(before[from], after[to]);
  const original = distance(before[to], after[to]);
  return source < 0.01 && original > 0.01 && source * 4 < original;
}
// Restrict matching to legal successors, including captures and castling.
function successor(game, seen, verifyExchange) {
  let current = layout(game),
    changes = difference(current, seen);
  if (!changes || changes > 6) return null;
  const square = (s) => (8 - Number(s[1])) * 8 + s.charCodeAt(0) - 97;
  let single,
    pair,
    ambiguous = false;
  game.visitChanged(seen, (m) => {
    const delta = difference(layout(game), seen);
    if (!delta) {
      single = m;
      return true;
    }
    // A reply can change at most four squares (castling). Prefer an exact
    // single move even when an earlier candidate has a matching reply.
    if (delta > 4 || ambiguous || (pair && changes !== 2)) return;
    const exchange = changes === 2;
    if (
      exchange &&
      (!verifyExchange ||
        !m.captured ||
        m.promotion ||
        seen[square(m.from)] !== "-" ||
        seen[square(m.to)] !== current[square(m.to)])
    )
      return;
    if (changes < 2) return;
    game.visitChanged(seen, (n) => {
      if (
        exchange &&
        (n.to !== m.to || n.promotion || seen[square(n.from)] !== "-")
      )
        return;
      if (layout(game) !== seen) return;
      if (exchange && !verifyExchange(game, square(n.to), n)) return;
      if (pair) return (ambiguous = true);
      pair = [m, n];
      return !exchange;
    });
  });
  // Only the committed moves need public metadata and algebraic notation.
  if (single) return [game.move(single)];
  if (!pair || ambiguous) return null;
  return pair.map((m) => game.move(m));
}
