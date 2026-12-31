let cfg = JSON.parse(Lens.config());
const game = new Chess();
const canvas = document.createElement("canvas"),
  ctx = canvas.getContext("2d", { willReadFrequently: true });
let g,
  model,
  result = {},
  visible = false,
  heat = 0,
  busy = false,
  queued = null,
  search,
  lines = [],
  lastStatus = "";
let logging = !!cfg.diagnostics,
  scan = 0;
function logEvent(event, fields = {}) {
  if (!logging) return;
  try {
    Lens.diagnostic(JSON.stringify({ event, scan, ...fields }));
  } catch (_) {
    /* Diagnostics must never interrupt play. */
  }
}
let failureTitle = "",
  rejection = "";
function logRejected(im, found, obs, cells, reason) {
  const tracking = reason === "no matching legal move";
  failureTitle = tracking ? "Lost move tracking" : "Check position";
  if (!logging && !Lens.failure) return;
  try {
    cells = cells || glyphs(im, found, obs);
    const pieces = {},
      uncertain = [];
    const board = cells
      .map((x, i) => {
        if (!x) {
          if (obs[i][0] >= 0.09) uncertain.push(i);
          return ".";
        }
        const detail = { template: matchGlyph(x, bank) };
        detail.accepted = predictGlyph(x, detail);
        pieces[i] = detail;
        if (
          !detail.accepted ||
          (detail.template && detail.template !== detail.prediction)
        )
          uncertain.push(i);
        if (
          detail.accepted &&
          detail.confidence >= 0.95 &&
          detail.template &&
          (detail.template === detail.template.toUpperCase()) !==
            (detail.accepted === detail.accepted.toUpperCase())
        )
          return detail.accepted;
        return detail.template || detail.prediction || ".";
      })
      .join("");
    const flip = cfg.side
      ? cfg.side === 2
      : tracking && model
        ? model.flip
        : (confirmed?.flip ?? saved?.flip ?? orientation(board));
    const canonical = flip ? board.split("").reverse().join("") : board;
    let turn = cfg.turn ? (cfg.turn === 1 ? "w" : "b") : flip ? "b" : "w";
    if (!cfg.turn && !boardFen(canonical, turn)) {
      const other = turn === "w" ? "b" : "w";
      if (boardFen(canonical, other)) turn = other;
    }
    if (!tracking) {
      const i = uncertain[0],
        n = flip ? 63 - i : i;
      if (rejection === "unverified transition")
        failureTitle = "Move not verified";
      else if (reason.startsWith("Correction expired"))
        failureTitle = "Correction mismatch";
      else if (cfg.fen) failureTitle = "Custom board differs";
      else if (i !== undefined)
        failureTitle = "Uncertain on " + "abcdefgh"[n % 8] + (8 - (n >> 3));
      else if (rejection.includes("king") || rejection.includes("count"))
        failureTitle = "Check kings and turn";
      else if (rejection.includes("pawn")) failureTitle = "Pawn on back rank";
      else failureTitle = "Piece layout differs";
    }
    const report = {
      title: failureTitle,
      reason: tracking ? reason : rejection || reason,
      board,
      flip,
      turn,
      pieces,
      uncertain,
      ink: obs.map((row) => Math.round(row[0] * 1000)),
      grid: g,
      checkpoint: saved?.fen,
      scan,
    };
    logEvent("rejected", report);
    Lens.failure?.(JSON.stringify(report));
  } catch (_) {
    logEvent("diagnostic failure", { reason });
  }
}

// Corrections are single-use and tied to the failed screen's occupied squares.
// A weak outline manually marked as a piece needs a local override for tracking.
function applyCorrection(raw, im, found, obs) {
  const edit = JSON.parse(raw),
    next = new Chess();
  if (
    edit.expires < Date.now() ||
    !next.load(edit.fen) ||
    !boardFen(identities(next), next.turn()) ||
    edit.ink?.length !== 64
  )
    return false;
  const expected = layout(next),
    samples = edit.flip ? obs.slice().reverse() : obs;
  const overrides = {};
  for (let i = 0; i < 64; i++) {
    const before = edit.ink[edit.flip ? 63 - i : i] / 1000,
      now = samples[i][0];
    if (before < 0.17 !== now < 0.17 && Math.abs(before - now) > 0.085)
      return false;
    if (now < 0.17 !== (expected[i] === "-")) {
      if (now < 0.025 && expected[i] !== "-") return false;
      overrides[i] = expected[i];
    }
  }
  game.load(edit.fen);
  model = { flip: edit.flip, samples, expected, overrides };
  bank = templates(glyphs(im, found, obs), game, edit.flip);
  estimated = true;
  lastSaved = "";
  logEvent("manual correction", { fen: edit.fen, flip: edit.flip });
  position();
  return true;
}
function send(data) {
  Lens.show(JSON.stringify(data), generation);
}
function status(s) {
  logEvent("status", { status: s });
  if (s === "Check board") send({ status: s, reason: failureTitle });
  else if (lastStatus !== s || visible) send({ status: s });
  lastStatus = s;
  visible = false;
}
function publish(reset = false) {
  visible = true;
  send({ ...g, flip: model.flip, ...result, reset, estimated });
}
const cache = new Map();
let activeWorkers = 1;
function budget() {
  const saving = cfg.saver === 1 || heat >= 1;
  const hot = heat >= 2;
  const limit = cfg.perCore
    ? 100
    : (cfg.percent ?? [50, 25, 100][cfg.cpu || 0]);
  return {
    cpu: Math.min(limit, hot ? 20 : saving ? 30 : 100),
    depth: Math.min(
      cfg.plies ?? [14, 10, 18][cfg.depth || 0],
      hot ? 8 : saving ? 10 : 24,
    ),
    count: Math.min(
      cfg.lines ?? [5, 3, 1][cfg.candidates || 0],
      hot ? 1 : saving ? 3 : 5,
    ),
    time: Math.min(
      cfg.millis ?? [600, 1500, 3000][cfg.time || 0],
      hot ? 240 : saving ? 400 : 5000,
    ),
    workers: saving ? 1 : cfg.workers || 1,
  };
}
function thermal(level) {
  if (level === heat) return;
  const resume = heat >= 3 && level < 3;
  heat = level;
  if (resume) {
    g = null;
    status("Find board");
    return;
  }
  if (level >= 3) {
    cancel();
    g = null;
    status("Cooling");
    return;
  }
  if (!model || !visible) return;
  if (level >= 3 || result.status === "Cooling" || busy) position();
}
function cancel() {
  queued = null;
  if (busy && !search.cancelled) {
    search.cancelled = true;
    Lens.command("stop");
  }
}
function position() {
  logEvent("position", { fen: game.fen(), estimated, flip: model.flip });
  remember();
  cancel();
  // On the opponent's turn the search only feeds the score bar. Skip it when
  // the bar is hidden, and otherwise compute a single line.
  const mine = game.turn() === (model.flip ? "b" : "w"),
    limits = mine ? budget() : { ...budget(), count: 1 },
    fen = game.fen();
  const key = JSON.stringify([fen, model.flip, limits, !!cfg.bar]);
  if (game.game_over()) {
    result = {
      status: game.in_checkmate() ? "Checkmate" : "Draw",
      label: game.in_checkmate() ? "#" : "0",
      score: game.in_checkmate() ? (game.turn() === "w" ? -50 : 50) : 0,
    };
  } else if (!mine && cfg.bar === 1)
    result = { moves: [], stats: [], status: "Waiting" };
  else if (cache.has(key)) result = cache.get(key);
  else if (heat >= 3) result = { status: "Cooling" };
  else {
    result = { status: "Thinking" };
    queued = { fen, turn: game.turn(), limits, key };
  }
  publish(true);
  run();
}
function run() {
  if (!queued || busy) return;
  busy = true;
  search = queued;
  queued = null;
  lines = [];
  const { count, cpu, time, depth } = search.limits;
  if (activeWorkers !== search.limits.workers) {
    activeWorkers = search.limits.workers;
    Lens.command("setoption name Threads value " + activeWorkers);
  }
  Lens.command("setoption name MultiPV value " + count);
  Lens.command("setoption name CpuBudget value " + cpu);
  logEvent("engine search", { fen: search.fen, limits: search.limits });
  Lens.command("position fen " + search.fen);
  Lens.command("go movetime " + time + " depth " + depth);
}
function engineMessage(data, id = cfg.engineId) {
  if (id !== cfg.engineId) return;
  if (data === "failed") return status("Engine error");
  if (data === "uciok") {
    // The bundled engine starts with 8 MiB. Reapplying Hash reallocates it.
    Lens.command("isready");
  } else if (data === "readyok") {
    engineReady = true;
    resumeCapture();
  } else {
    for (const line of data.split("\n")) info({ data: line });
  }
}
function variation(line, fen) {
  const board = new Chess(fen),
    san = [];
  for (const uci of line.pv) {
    const move = board.move({
      from: uci.slice(0, 2),
      to: uci.slice(2, 4),
      promotion: uci[4],
    });
    if (!move) break;
    san.push(move.san);
  }
  return { ...line, san, pv: undefined };
}
function info(e) {
  let msg = e.data;
  let m = msg.match(
    /multipv (\d+) score (cp|mate) (-?\d+).*? pv ([a-h][1-8][a-h][1-8][qrbn]?)/,
  );
  if (m) {
    let n = Number(m[3]) * (search.turn === "w" ? 1 : -1);
    let score = m[2] === "mate" ? Math.sign(n) * 50 : n / 100;
    let label =
      m[2] === "mate" ? "#" + n : (score > 0 ? "+" : "") + score.toFixed(1);
    const fields = msg.split(/\s+/);
    const value = (key) => Number(fields[fields.indexOf(key) + 1]) || 0;
    lines[Number(m[1]) - 1] = {
      move: m[4],
      score,
      label,
      depth: value("depth"),
      nodes: value("nodes"),
      nps: value("nps"),
      pv: fields.slice(fields.indexOf("pv") + 1).slice(0, 4),
    };
  }
  if (msg.startsWith("bestmove")) {
    busy = false;
    if (!search.cancelled && model && game.fen() === search.fen) {
      let first = lines[0] || {};
      let moves = [
        ...new Set([
          msg.split(" ")[1],
          ...lines.filter(Boolean).map((l) => l.move),
        ]),
      ]
        .filter((x) => /^[a-h][1-8]/.test(x))
        .slice(0, search.limits.count);
      const mine = game.turn() === (model.flip ? "b" : "w");
      const stats = mine
        ? moves.map((move) => {
            const line = lines.find((l) => l?.move === move);
            return line ? variation(line, search.fen) : null;
          })
        : [];
      result = {
        moves: mine ? moves : [],
        stats,
        score: first.score,
        label: first.label,
        status: "Waiting",
      };
      logEvent("engine result", {
        fen: search.fen,
        moves,
        stats,
        score: first.score,
      });
      if (moves.length && Number.isFinite(first.score)) {
        cache.set(search.key, result);
        if (cache.size > 96) cache.delete(cache.keys().next().value);
      }
      if (visible) publish();
    }
    run();
  }
}
// Only exact revisits can restore a past turn and rights. Keep this session
// history in memory and never use it as a new source of glyph templates.
const recent = new Map();
let confirmed = null;
let saved = null,
  bank = {},
  estimated = false,
  lastSaved = "";
try {
  const previous = JSON.parse(cfg.checkpoint || "null");
  if (
    !cfg.forget &&
    previous &&
    previous.source === (cfg.fen || "") &&
    previous.bank &&
    previous.fen &&
    (!previous.estimated ||
      (previous.guard === 1 && previous.turnCfg === (cfg.turn || 0)))
  ) {
    saved = previous;
    bank = previous.bank;
  }
} catch (e) {
  console.warn("Unreadable checkpoint");
}
function remember() {
  if (!model) return;
  const fen = game.fen(),
    key = fen + " " + model.flip + " " + estimated;
  if (lastSaved === key) return;
  lastSaved = key;
  const next = {
    guard: 1,
    fen,
    flip: model.flip,
    source: cfg.fen || "",
    estimated,
    turnCfg: cfg.turn || 0,
    bank,
  };
  const pieces = identities(game);
  recent.delete(pieces);
  recent.set(pieces, { fen, flip: model.flip, estimated });
  if (recent.size > 32) recent.delete(recent.keys().next().value);
  confirmed = next;
  saved = next;
  if (!cfg.forget) Lens.remember(JSON.stringify(next), generation);
}
function acquire(im, found, obs, trackingOnly = false) {
  rejection = "";
  const cells = glyphs(im, found, obs);
  function accept(fen, flip, guess = false, reuse = false) {
    const next = new Chess();
    if (!next.load(fen)) return false;
    const candidate = fit(obs, layout(next), flip ? 2 : 1);
    if (!candidate || classify(obs, candidate) !== layout(next)) {
      rejection = candidate ? "occupancy mismatch" : "fit failed";
      logEvent("candidate rejected", {
        fen,
        flip,
        reason: candidate ? "occupancy mismatch" : "fit failed",
      });
      return false;
    }
    if (fen !== game.fen()) game.load(fen);
    model = candidate;
    estimated = guess;
    if (!reuse) {
      bank = templates(cells, game, flip);
      lastSaved = "";
    }
    position();
    return true;
  }
  const anchor = confirmed || saved;
  function continueFromAnchor() {
    if (!anchor || (cfg.side && anchor.flip !== (cfg.side === 2))) return false;
    const ordered = anchor.flip ? cells.slice().reverse() : cells;
    const readings = ordered.map((x, i) => {
      if (!x) return null;
      const d = {
        template: checkedTemplate(x, bank, obs[anchor.flip ? 63 - i : i]),
      };
      if (!d.template) d.accepted = predictGlyph(x, d);
      return d;
    });
    const details = {};
    const fen = verifiedContinuation(anchor.fen, readings, details);
    if (!fen) return false;
    return accept(
      fen,
      anchor.flip,
      anchor.estimated || !!details.burst,
      Object.keys(bank).length > 0,
    );
  }
  // A burst can skip several plies in a single settled frame. Try the
  // existing board crop before falling back to full-screen discovery.
  if (trackingOnly) return continueFromAnchor();
  // Prefer the exact game state, retaining castling, en passant, clocks and turn.
  if (saved) {
    const previous = new Chess();
    if (previous.load(saved.fen)) {
      const order = cfg.side ? [cfg.side === 2] : [saved.flip, !saved.flip];
      for (const flip of order) {
        const expected = identities(previous);
        const screen = flip ? cells.slice().reverse() : cells;
        if (
          screen.every((x, i) =>
            x
              ? checkedTemplate(x, bank, obs[flip ? 63 - i : i]) === expected[i]
              : expected[i] === ".",
          )
        ) {
          if (accept(saved.fen, flip, saved.estimated, true)) return true;
        }
      }
    }
  }
  // Known starting positions supply the training labels even on unfamiliar themes.
  const initial = new Chess();
  if (cfg.fen) initial.load(cfg.fen);
  const candidate = fit(obs, layout(initial), cfg.side);
  if (candidate) {
    const seen = classify(obs, candidate);
    if (layout(initial) === seen || (!cfg.fen && successor(initial, seen))) {
      if (accept(initial.fen(), candidate.flip)) return true;
    }
  }
  // Keep the established orientation through retries and temporary loss
  // of the grid. A verified opening or explicit side change still wins.
  if (continueFromAnchor()) return true;
  // A rejected checkpoint must not veto a valid independent reading.
  // Keep explicit FEN constraints on both paths.
  if (recover(bank)) return true;
  if (Object.keys(bank).length && recover({})) return true;
  logRejected(im, found, obs, cells, "no verified position");
  return false;

  function recover(templatesForRead) {
    const recognized = identify(cells, templatesForRead, obs);
    logEvent("piece read", {
      templates: Object.keys(templatesForRead).length,
      recognized,
      reason: recognized ? undefined : "uncertain piece",
    });
    if (!recognized) {
      rejection = "uncertain piece";
      return false;
    }
    const normal = recognized,
      reverse = recognized.split("").reverse().join("");
    if (saved) {
      for (const flip of cfg.side
        ? [cfg.side === 2]
        : [saved.flip, !saved.flip]) {
        const prev = new Chess(saved.fen);
        const pieces = flip ? reverse : normal;
        if (identities(prev) !== pieces) {
          const seen = pieces.replace(/./g, (c) =>
            c === "." ? "-" : c === c.toUpperCase() ? "w" : "b",
          );
          if (
            !successor(prev, seen, (next) => identities(next) === pieces) ||
            identities(prev) !== pieces
          )
            continue;
        }
        if (accept(prev.fen(), flip, saved.estimated)) return true;
      }
    }
    // A temporary drag, animation or premove is not a new starting position.
    // A nearby placement must be a legal continuation or an exact revisit.
    // An explicit correction can always start a new line.
    if (anchor) {
      const pieces = anchor.flip ? reverse : normal;
      const prior = recent.get(pieces);
      if (
        prior &&
        prior.flip === anchor.flip &&
        accept(
          prior.fen,
          prior.flip,
          prior.estimated,
          Object.keys(bank).length > 0,
        )
      )
        return true;
      if (difference(identities(new Chess(anchor.fen)), pieces) <= 6) {
        rejection = "unverified transition";
        logEvent("candidate rejected", {
          reason: rejection,
          from: anchor.fen,
          pieces,
        });
        return false;
      }
    }
    if (cfg.fen) {
      rejection = "custom position mismatch";
      logEvent("custom position mismatch");
      return false;
    }
    const flip = cfg.side
      ? cfg.side === 2
      : (confirmed?.flip ?? saved?.flip ?? orientation(normal));
    const pieces = flip ? reverse : normal;
    const turn = cfg.turn ? (cfg.turn === 1 ? "w" : "b") : flip ? "b" : "w";
    const validate = (side) =>
      boardFen(pieces, side, (reason) => {
        rejection = reason;
        logEvent("illegal position", { pieces, side, flip, reason });
        return null;
      });
    let fen = validate(turn);
    if (!fen && !cfg.turn) fen = validate(turn === "w" ? "b" : "w");
    return !!fen && accept(fen, flip, true);
  }
}

function processImage(im, x = 0, y = 0, cropped = false) {
  if (heat >= 3) return;
  scan++;
  logEvent("scan", {
    width: im.width,
    height: im.height,
    x,
    y,
    cropped,
    heat,
    side: cfg.side,
    turn: cfg.turn,
    tracking: !!model,
  });
  const previous = g;
  const found = grid(
    im,
    cropped && g ? { x: g.x - x, y: g.y - y, s: g.s } : null,
    cropped,
  );
  g = found ? { x: found.x + x, y: found.y + y, s: found.s } : null;
  if (!g) {
    cancel();
    return status("Find board");
  }
  const obs = observe(im, found);
  confirmFaintPieces(im, found, obs, bank, !cropped || !model);
  const correction = Lens.correction?.();
  if (correction) {
    if (applyCorrection(correction, im, found, obs)) return;
    cancel();
    model = null;
    rejection = "Correction expired or visible position changed";
    logRejected(im, found, obs, null, rejection);
    failureTitle = "Correction mismatch";
    return status("Check board");
  }
  if (logging)
    logEvent("grid", {
      grid: g,
      inkDarkLight: obs.map((row) => row.map((v) => Math.round(v * 1000))),
    });

  if (
    previous &&
    (previous.x !== g.x || previous.y !== g.y || previous.s !== g.s)
  )
    visible = false;
  if (!cropped || !model) {
    if (!acquire(im, found, obs)) {
      cancel();
      model = null;
      status("Check board");
    }
    return;
  }
  const seen = classify(obs, model);
  const current = model.flip ? obs.slice().reverse() : obs;
  if (logging)
    logEvent("tracking", {
      fen: game.fen(),
      flip: model.flip,
      expected: layout(game),
      seen,
    });
  if (layout(game) === seen) {
    if (!visible) position();
    return;
  }
  // Verify the landing piece only for ambiguous two-square exchanges.
  // Ordinary tracking still uses the inexpensive color map.
  const exchange = (next, square, recapture) => {
    const from =
      (8 - Number(recapture.from[1])) * 8 + recapture.from.charCodeAt(0) - 97;
    if (
      transferredPiece(model.previous || model.samples, current, from, square)
    )
      return true;
    const x = glyph(im, found, model.flip ? 63 - square : square);
    const piece = matchGlyph(x, bank) || predictGlyph(x);
    return piece === identities(next)[square];
  };
  if (successor(game, seen, exchange)) {
    model.previous = current;
    position();
  } else {
    if (acquire(im, found, obs, true)) return;
    cancel();
    logRejected(im, found, obs, null, "no matching legal move");
    status("Check board");
    g = null;
  }
}
function frame(jpeg, x, y, cropped, epoch, enabled) {
  if (epoch !== generation) return;
  logging = !!enabled;
  const img = new Image();
  img.onerror = () => {
    logEvent("decode failed");
    Lens.region(0, 0, 0, epoch);
  };
  img.onload = () => {
    if (epoch !== generation) return;
    try {
      if (canvas.width !== img.width) canvas.width = img.width;
      if (canvas.height !== img.height) canvas.height = img.height;
      ctx.drawImage(img, 0, 0);
      processImage(
        ctx.getImageData(0, 0, img.width, img.height),
        x,
        y,
        cropped,
      );
    } catch (e) {
      logEvent("vision exception", { type: e.name });
      status("Vision error");
      console.error(e);
    } finally {
      Lens.region(g?.x || 0, g?.y || 0, g?.s || 0, epoch);
    }
  };
  img.src = "data:image/jpeg;base64," + jpeg;
}
function start() {
  logEvent("session", {
    version: "1.8.14",
    checkpoint: !!saved,
    custom: !!cfg.fen,
    side: cfg.side,
    turn: cfg.turn,
  });
  heat = Lens.temperature();
  if (cfg.engineError) return status("Engine error");
  if (cfg.fen) game.load(cfg.fen);
  Lens.command("uci");
}
let generation = Lens.generation(),
  engineReady = false;
function resumeCapture() {
  if (cfg.engineError) return status("Engine error");
  if (!engineReady) return;
  if (cfg.fen) {
    const initial = new Chess();
    if (
      !initial.load(cfg.fen) ||
      !identities(initial).includes("K") ||
      !identities(initial).includes("k")
    )
      return status("Invalid FEN");
  }
  status(heat >= 3 ? "Cooling" : "Find board");
  Lens.done(generation);
}
function boardResize(epoch) {
  generation = epoch;
  cancel();
  g = null;
  lastStatus = "";
  resumeCapture();
}

// Settings are saved on input. Apply one coherent snapshot on leaving the
// settings activity, before accepting a frame from the new generation.
function applySettings(epoch) {
  generation = epoch;
  cancel();
  const old = cfg;
  cfg = JSON.parse(Lens.config());
  logging = !!cfg.diagnostics;
  heat = Lens.temperature();
  lastStatus = "";
  visible = false;
  model = g = null;
  result = {};
  const resetBoard =
    (cfg.fen || "") !== (old.fen || "") ||
    (cfg.side || 0) !== (old.side || 0) ||
    (cfg.turn || 0) !== (old.turn || 0) ||
    cfg.forgetRevision !== old.forgetRevision;
  if (resetBoard) {
    saved = confirmed = null;
    recent.clear();
    bank = {};
    estimated = false;
    lastSaved = "";
    game.reset();
    if (cfg.fen) game.load(cfg.fen);
  }
  if (!!cfg.forget !== !!old.forget) lastSaved = "";
  // A new worker process has its own UCI state. Stale callbacks are tagged
  // with the previous engine ID and cannot finish the new search.
  if (cfg.engineId !== old.engineId || old.engineError) {
    busy = engineReady = false;
    search = null;
    lines = [];
    activeWorkers = 1;
    cache.clear();
    if (!cfg.engineError) Lens.command("uci");
  }
  resumeCapture();
}
start();
function rescan() {
  logEvent("manual retry", { lastStatus });
  // Explicitly retry a failed read without the suspect checkpoint. Keep
  // persistent data until a new position is actually confirmed.
  if (lastStatus === "Check board") {
    saved = null;
    bank = {};
  }
  lastSaved = "";
  if (cfg.fen) game.load(cfg.fen);
  else game.reset();
  model = null;
  g = null;
  cancel();
  Lens.retryScan(generation);
  status("Find board");
}
