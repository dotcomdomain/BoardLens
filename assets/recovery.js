// Startup and recovery only. Ordinary motion samples never enter the glyph classifier.
const alphabet = "PNBRQKpnbrqk";
function identities(game) {
  return game
    .board()
    .flat()
    .map((p) => (p ? (p.color === "w" ? p.type.toUpperCase() : p.type) : "."))
    .join("");
}
function glyph(im, g, n) {
  const { width, height, data } = im;
  // Grid refinement allows a two-pixel overhang at a screen edge.
  // An out-of-bounds sample would turn the whole glyph into NaNs.
  const at = (u, v) =>
    4 *
    (Math.max(0, Math.min(width - 1, Math.floor(g.x + ((n % 8) + u) * g.s))) +
      width * Math.max(0, Math.min(height - 1, Math.floor(g.y + ((n >> 3) + v) * g.s))));
  const edge = [];
  for (const a of [0.055, 0.945])
    for (const b of [0.15, 0.3, 0.5, 0.7, 0.85]) edge.push(at(a, b), at(b, a));
  const bg = [0, 1, 2].map(
    (k) => edge.map((i) => data[i + k]).sort((a, b) => a - b)[10],
  );
  const features = new Float32Array(512);
  for (let y = 0; y < 48; y++)
    for (let x = 0; x < 48; x++) {
      const i = at((x + 0.5) / 48, (y + 0.5) / 48);
      const delta = Math.max(
        Math.abs(data[i] - bg[0]),
        Math.abs(data[i + 1] - bg[1]),
        Math.abs(data[i + 2] - bg[2]),
      );
      const weight = Math.min(1, Math.max(0, (delta - 16) / 46)) / 9;
      const j = 2 * (16 * Math.floor(y / 3) + Math.floor(x / 3));
      features[j] += weight;
      features[j + 1] +=
        weight * ((data[i] + data[i + 1] + data[i + 2]) / 382.5 - 1);
    }
  return features;
}
// Thin, bright pieces can fall just below the normal occupancy cutoff.
// Require shape evidence before counting them. Once calibrated, the local
// templates handle repeated observations without running the classifier.
function confirmFaintPieces(im, g, obs, bank, acquiring) {
  for (let i = 0; i < obs.length; i++) {
    const [ink, dark, light] = obs[i];
    if (ink < 0.1 || ink >= 0.17 || light < ink * 0.85) continue;
    const x = glyph(im, g, i);
    let code = matchGlyph(x, bank);
    if (acquiring && (!code || code !== code.toUpperCase())) {
      const detail = {};
      code = predictGlyph(x, detail);
      if (detail.confidence < 0.9) continue;
    }
    if (!code || code !== code.toUpperCase()) continue;
    // Preserve the measured light/dark ratio for nearest-sample matching.
    const coverage = 44 / 256;
    obs[i] = [coverage, (dark * coverage) / ink, (light * coverage) / ink];
  }
}
function glyphs(im, g, obs) {
  return obs.map((p, i) => (p[0] < 0.17 ? null : glyph(im, g, i)));
}
function templates(cells, game, flip) {
  const sums = {},
    counts = {},
    pieces = identities(game);
  cells.forEach((x, i) => {
    let key = pieces[flip ? 63 - i : i];
    if (!x || key === ".") return;
    // A pale piece may show only its outline on one tile and a solid
    // silhouette on the other. Keep both appearances for the same piece.
    key += ((i >> 3) + i) & 1;
    if (!sums[key]) {
      sums[key] = new Float32Array(512);
      counts[key] = 0;
    }
    counts[key]++;
    for (let j = 0; j < x.length; j++) sums[key][j] += x[j];
  });
  const out = {};
  for (const k in sums)
    out[k] = Array.from(sums[k], (v) => Math.round((31 * v) / counts[k]));
  return out;
}
function matchGlyph(x, bank) {
  // Cosine similarity tolerates changes in contrast on light and dark squares.
  const norm = x.reduce((a, v) => a + v * v, 0);
  let best = Infinity,
    second = Infinity,
    code;
  const distances = {};
  for (const k in bank) {
    let dot = 0,
      magnitude = 0;
    for (let i = 0; i < x.length; i++) {
      const v = bank[k][i];
      dot += x[i] * v;
      magnitude += v * v;
    }
    const sum = 1 - dot / Math.sqrt(magnitude * norm);
    distances[k[0]] = Math.min(distances[k[0]] ?? Infinity, sum);
  }
  // Compare distinct pieces, including single-letter templates from older saves.
  for (const [k, sum] of Object.entries(distances)) {
    if (sum < best) {
      second = best;
      best = sum;
      code = k;
    } else second = Math.min(second, sum);
  }
  return best < 0.12 && best < 0.84 * second ? code : null;
}
function predictGlyph(x, detail) {
  for (let l = 0; l < glyphWeights.length; l++) {
    const [scale, w, b] = glyphWeights[l];
    const next = new Float32Array(b.length);
    for (let k = 0; k < b.length; k++) {
      let t = 0;
      for (let j = 0; j < x.length; j++) t += x[j] * w[k * x.length + j];
      next[k] = l === 0 ? Math.max(0, b[k] + scale * t) : b[k] + scale * t;
    }
    x = next;
  }
  const best = Math.max(...x);
  const confidence = 1 / x.reduce((sum, v) => sum + Math.exp(v - best), 0);
  if (detail) {
    detail.prediction = alphabet[x.indexOf(best)];
    detail.confidence = Math.round(confidence * 1000) / 1000;
  }
  return confidence >= 0.78 ? alphabet[x.indexOf(best)] : null;
}
function boardFen(pieces, turn, reject = () => null) {
  if (!/^[.pnbrqkPNBRQK]{64}$/.test(pieces)) return reject("bad layout");
  for (const color of [
    pieces.replace(/[a-z.]/g, ""),
    pieces.replace(/[A-Z.]/g, "").toUpperCase(),
  ]) {
    if (
      color.length > 16 ||
      color.split("K").length !== 2 ||
      color.split("P").length > 9
    )
      return reject("invalid piece count or missing/duplicate king");
  }
  if (/[pP]/.test(pieces.slice(0, 8) + pieces.slice(56)))
    return reject("pawn on back rank");
  const board = pieces
    .match(/.{8}/g)
    .map((rank) => rank.replace(/\.+/g, (s) => s.length))
    .join("/");
  const other = new Chess(
    board + " " + (turn === "w" ? "b" : "w") + " - - 0 1",
  );
  if (other.in_check()) return reject("non-moving king in check");
  return board + " " + turn + " - - 0 1";
}
function orientation(pieces) {
  let sum = 0;
  for (let i = 0; i < 64; i++)
    if (pieces[i] !== ".")
      sum += ((i >> 3) - 3.5) * (/[A-Z]/.test(pieces[i]) ? 1 : -1);
  return sum < 0;
}
// A one-sided template bank can confidently match the silhouette of the
// opposite color. Check contradictory foreground brightness with the model
// before letting a template label that square. Only used during recovery.
function checkedTemplate(x, bank, obs, detail = {}) {
  const code = matchGlyph(x, bank);
  if (!code || !obs) return code;
  const [ink, dark, light] = obs;
  const white = code === code.toUpperCase();
  if ((white ? dark : light) <= ink * 0.75) return code;
  const label = predictGlyph(x, detail);
  if (
    label &&
    detail.confidence >= 0.95 &&
    (label === label.toUpperCase()) !== white
  )
    return null;
  return code;
}
function identify(cells, bank, obs) {
  let result = "";
  for (const x of cells) {
    if (!x) {
      result += ".";
      continue;
    }
    const piece =
      checkedTemplate(x, bank, obs?.[result.length]) || predictGlyph(x);
    if (!piece) return null;
    result += piece;
  }
  return result;
}

// A weak label can confirm a piece already on its square, but must not create
// a new piece. Require the complete board to match a legal continuation.
function verifiedContinuation(fen, readings, details = {}) {
  const previous = new Chess();
  if (!previous.load(fen)) return null;
  const before = identities(previous);
  const labels = readings.map((x) =>
    x ? x.template || x.accepted || x.prediction : ".",
  );
  if (labels.some((x) => !x)) return null;
  for (const king of ["K", "k"]) {
    const home = before.indexOf(king);
    if (home < 0 || labels[home] !== king) continue;
    const duplicates = labels
      .map((v, i) => (v === king && i !== home ? i : -1))
      .filter((i) => i >= 0);
    if (duplicates.length !== 1) continue;
    // A queen on this theme can look like a second king. Only consider
    // a queen if the original king is still present and the move proves it.
    const target = duplicates[0];
    const queen = king === "K" ? "Q" : "q";
    if (
      before[target] === queen ||
      before.includes(queen) ||
      (king === "K" ? target < 8 : target >= 56)
    )
      labels[target] = queen;
  }
  for (let i = 0; i < 64; i++) {
    const x = readings[i];
    if (!x || x.template || x.accepted) continue;
    if (x.confidence < 0.45) return null;
    if (
      labels[i] !== before[i] &&
      !(x.prediction === "K" && labels[i] === "Q") &&
      !(x.prediction === "k" && labels[i] === "q")
    )
      return null;
  }
  const pieces = labels.join("");
  if (pieces === before) return previous.fen();
  const seen = pieces.replace(/./g, (c) =>
    c === "." ? "-" : c === c.toUpperCase() ? "w" : "b",
  );
  if (successor(previous, seen, (next) => identities(next) === pieces))
    return identities(previous) === pieces ? previous.fen() : null;
  const recovered = burstContinuation(previous, before, pieces, seen);
  if (!recovered) return null;
  details.burst = true;
  // Different legal move orders can reach the same visible layout.
  // Never infer an en passant target from an unknown last move.
  const fields = recovered.split(" ");
  fields[3] = "-";
  return fields.join(" ");
}

// Only called on recovery. Search shortest lines first, from changed squares
// only. Permit intermediate landings for exchanges and repeated piece moves.
// The visit budget covers all depths, including unsuccessful probes.
function burstContinuation(board, before, pieces, seen) {
  const changes = difference(before, pieces);
  if (changes < 3 || changes > 16) return null;
  // Each missing destination needs a move of its color. Castling can
  // supply two destinations in one move. Prune before generating replies.
  function reachable(current, left) {
    let white = 0, black = 0;
    for (let i = 0; i < 64; i++) {
      if (current[i] === pieces[i]) continue;
      if (seen[i] === "w") white++;
      if (seen[i] === "b") black++;
    }
    if (current[60] === "K" && (pieces[58] === "K" || pieces[62] === "K")) white--;
    if (current[4] === "k" && (pieces[2] === "k" || pieces[6] === "k")) black--;
    const half = left >> 1;
    const extra = left & 1;
    return board.turn() === "w"
      ? white <= half + extra && black <= half
      : black <= half + extra && white <= half;
  }
  let budget = 768, result = null;
  function probe(left, current, delta) {
    if (!reachable(current, left)) return;
    board.visitChanged(seen, () => {
      if (--budget <= 0) return true;
      const after = identities(board);
      const remaining = difference(after, pieces);
      if (!remaining) {
        result = board.fen();
        return true;
      }
      if (left > 1 && remaining <= delta)
        probe(left - 1, after, remaining);
      return !!result || budget <= 0;
    });
  }
  for (let depth = 3; depth <= 6 && !result && budget > 0; depth++)
    probe(depth, before, changes);
  return result;
}
