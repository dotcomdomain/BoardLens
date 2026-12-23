"""Closed-loop board tests. Only fixed computer/analysis pages, no accounts."""

import argparse, base64, io, json, os, select, subprocess, time, traceback
from pathlib import Path
from contextlib import ExitStack
import numpy as np
from PIL import Image
import chess, chess.engine
from playwright.sync_api import sync_playwright

URL = {
    "demo": "https://chessboardjs.com/examples/5001",
    "lichess": "https://lichess.org/analysis",
    "spark": "https://www.sparkchess.com/",
}
ROOT = Path(__file__).resolve().parents[2]
os.chdir(ROOT)


def read(pipe):
    if not select.select([pipe], [], [], 15)[0]:
        raise TimeoutError("BoardLens timed out")
    line = pipe.readline()
    if not line:
        raise RuntimeError("BoardLens process exited")
    return line


def send(proc, data):
    proc.stdin.write(data + "\n")
    proc.stdin.flush()
    return read(proc.stdout)


def decode(layer, rect):
    # Recover direction from the wider arrowhead using just the painted layer.
    arr = np.asarray(layer)
    y, x = np.where((arr[:, :, 3] > 185) & (arr[:, :, 1] > 220) & (arr[:, :, 0] < 85))
    if len(x) < 12:
        raise ValueError("Missing green arrow")
    pts = np.column_stack((x + 0.5, y + 0.5))
    axis = np.linalg.eigh(np.cov(pts.T))[1][:, -1]
    perp = axis[::-1] * [1, -1]
    along = pts @ axis
    side = pts @ perp
    ends = [along.argmin(), along.argmax()]
    widths = [np.ptp(side[abs(along - along[i]) < rect["width"] * 0.049]) for i in ends]
    if widths[0] > widths[1]:
        ends.reverse()

    def square(i):
        col, row = np.floor(
            (pts[i] - [rect["x"], rect["y"]]) * 8 / rect["width"]
        ).astype(int)
        if not (0 <= col < 8 and 0 <= row < 8):
            raise ValueError("Off-board arrow")
        return chess.square_name(chess.square(col, 7 - row))

    return "".join(map(square, ends))


def center(rect, name):
    n = chess.parse_square(name)
    s = rect["width"] / 8
    return (
        rect["x"] + (chess.square_file(n) + 0.5) * s,
        rect["y"] + (7.5 - chess.square_rank(n)) * s,
    )


def drag(page, rect, move):
    a, b = center(rect, move[:2]), center(rect, move[2:4])
    page.mouse.move(*a)
    page.mouse.down()
    page.mouse.move(*b, steps=12)
    page.mouse.up()


def spark_position(page):
    # Only use the visible pieces for independent scoring and bot reply detection.
    rows = page.locator("#boardPiecesContainer [data-square]:visible").evaluate_all(
        "es=>es.map(e=>[e.dataset.square,e.className])"
    )
    return {
        square: (cls[1].lower() if cls[0] == "b" else cls[1].upper())
        for square, cls in rows
        if len(cls) > 1 and cls[0] in "wb"
    }


def placement(board):
    return {chess.square_name(k): p.symbol() for k, p in board.piece_map().items()}


def load_spark(page):
    for text in ("Practice", "Cody"):
        page.get_by_text(text, exact=True).first.click(timeout=20000)
        page.wait_for_timeout(950)
    page.wait_for_timeout(2300)
    now = page.get_by_text("Not Now", exact=True).first
    if now.is_visible():
        now.click()
        page.wait_for_timeout(1200)
    for text in ("Board Style", "Diagram"):
        page.get_by_text(text, exact=True).first.click(timeout=10000)
        page.wait_for_timeout(900)
    page.wait_for_timeout(2600)
    assert spark_position(page) == placement(chess.Board()), spark_position(page)
    page.mouse.move(5, 5)
    page.locator("#boardHighContainer").scroll_into_view_if_needed()
    page.wait_for_timeout(900)
    return page.locator("#boardHighContainer").bounding_box()


def play_spark(page, rect, uci, ref):
    assert page.get_by_text("Cody", exact=True).first.is_visible()
    assert spark_position(page) == placement(ref)
    for sq in [uci[:2], uci[2:4]]:
        page.mouse.click(*center(rect, sq))
        page.wait_for_timeout(250)
    ref.push_uci(uci)
    replies = {}
    for move in ref.legal_moves:
        ref.push(move)
        replies[frozenset(placement(ref).items())] = move
        ref.pop()
    for _ in range(40):
        page.wait_for_timeout(300)
        visible = spark_position(page)
        if ref.is_game_over() and visible == placement(ref):
            return
        move = replies.get(frozenset(visible.items()))
        if move:
            ref.push(move)
            page.wait_for_timeout(650)
            assert spark_position(page) == placement(ref)
            return
    raise RuntimeError("No verified Cody reply: " + str(visible))


def load(page, site):
    response = page.goto(URL[site], wait_until="domcontentloaded", timeout=45000)
    if not response or not response.ok:
        raise RuntimeError(
            f"Could not load {site}: {response.status if response else 'no response'}"
        )
    if site == "demo":
        board = page.locator('#myBoard [data-square="a8"]')
        board.wait_for(timeout=15000)
        page.wait_for_function(
            'document.querySelectorAll("#myBoard img").length===32 && [...document.querySelectorAll("#myBoard img")].every(e=>e.naturalWidth>0)',
            timeout=15000,
        )
        r = board.bounding_box()
        r["width"] *= 8
        r["height"] *= 8
    elif site == "lichess":
        board = page.locator("cg-board")
        page.locator("input.copyable").first.wait_for(state="attached")
        board.locator("piece").first.wait_for()
        r = board.bounding_box()
    else:
        r = load_spark(page)
    page.wait_for_timeout(700)
    return r


def visible_fen(page, site):
    if site == "demo":
        return page.evaluate("game.fen()")
    if site == "lichess":
        return page.locator("input.copyable").first.input_value()
    raise ValueError("This page has no FEN field")


def stable(board):
    return board.fen().split()[:4]


def promotion(page, piece):
    page.wait_for_timeout(300)
    choice = page.locator(
        "promotion-choice piece."
        + chess.piece_name(chess.Piece.from_symbol(piece).piece_type)
        + ", #promotion-choice piece."
        + chess.piece_name(chess.Piece.from_symbol(piece).piece_type)
    ).first
    if choice.is_visible():
        choice.click()


def play(page, site, rect, uci, bot, ref):
    if page.url.split("#")[0].split("?")[0] != URL[site]:
        raise RuntimeError("Unexpected navigation")
    if site == "spark":
        return play_spark(page, rect, uci, ref)
    drag(page, rect, uci)
    ref.push_uci(uci)
    if site == "lichess":
        if len(uci) == 5:
            promotion(page, uci[4])
        page.wait_for_timeout(400)
        assert stable(chess.Board(visible_fen(page, site))) == stable(
            ref
        ), "White move not applied"
        if not ref.is_game_over():
            reply = bot.play(ref, chess.engine.Limit(depth=5)).move
            drag(page, rect, reply.uci())
            ref.push(reply)
            if reply.promotion:
                promotion(page, chess.piece_symbol(reply.promotion))
    else:
        page.wait_for_function("game.turn()==='w' || game.game_over()", timeout=4000)
        history = page.evaluate(
            "game.history({verbose:true}).map(x=>x.from+x.to+(x.promotion||''))"
        )
        if history[: len(ref.move_stack)] != [m.uci() for m in ref.move_stack]:
            raise ValueError("Website rejected move")
        if len(history) > len(ref.move_stack):
            ref.push_uci(history[-1])
    page.wait_for_timeout(600)
    assert stable(chess.Board(visible_fen(page, site))) == stable(
        ref
    ), "Site and move record differ"


def spawn(stack, *args):
    proc = subprocess.Popen(
        args, stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True
    )

    def stop():
        proc.stdin.close()
        try:
            proc.wait(timeout=2)
        except subprocess.TimeoutExpired:
            proc.kill()
            proc.wait()

    stack.callback(stop)
    return proc


def run(browser, site, turns, folder, probe):
    folder.mkdir(exist_ok=True, parents=True)
    rows = []
    if (folder / "data.json").exists():
        raise FileExistsError("Use a new output directory to keep prior observations")
    with ExitStack() as stack:
        page = browser.new_page(
            viewport={
                "width": 1080 if site == "spark" else 640,
                "height": 1280 if site == "spark" else 960,
            }
        )
        stack.callback(page.close)
        worker = spawn(stack, "node", "tests/bots/session.js")
        assert json.loads(read(worker.stdout))["ready"]
        bot = None
        if site == "lichess":
            bot = chess.engine.SimpleEngine.popen_uci(
                str(ROOT / "out/lib/host/libstockfish.so")
            )
            stack.callback(bot.quit)
        ref = chess.Board()
        rect = load(page, site)
        for n in range(turns):
            if ref.is_game_over():
                break
            row = {"turn": n + 1, "expected": ref.fen(en_passant="fen"), "site": site}
            rows.append(row)
            if site == "spark":
                page.locator("#boardHighContainer").scroll_into_view_if_needed()
                rect = page.locator("#boardHighContainer").bounding_box()
            shot = page.screenshot(type="jpeg", quality=90)
            (folder / f"frame-{n:03}.jpg").write_bytes(shot)
            im = Image.open(io.BytesIO(shot)).convert("RGBA")
            path = folder / "screen.rgba"
            path.write_bytes(im.tobytes())
            t = time.monotonic()
            for attempt in range(2):
                state = json.loads(
                    send(
                        worker,
                        json.dumps(
                            dict(
                                path=str(path),
                                width=im.width,
                                height=im.height,
                                reacquire=bool(attempt),
                            )
                        ),
                    )
                )
                row.setdefault("reads", []).append(state)
                if state.get("moves"):
                    break
            (folder / "data.json").write_text(json.dumps(rows, indent=2))
            row["ms"] = round(1000 * (time.monotonic() - t))
            if (
                not state.get("moves")
                or stable(chess.Board(state["fen"])) != stable(ref)
                or state["flip"]
            ):
                im.save(folder / "rejected.png")
                raise ValueError("Recognition failed or wrong position")
            raw = send(
                probe,
                " ".join(
                    map(
                        str,
                        [
                            im.width,
                            im.height,
                            state["moves"][0],
                            state["x"],
                            state["y"],
                            state["s"],
                            str(state["flip"]).lower(),
                        ],
                    )
                ),
            )
            arrow = Image.open(io.BytesIO(base64.b64decode(raw))).convert("RGBA")
            if n == 0:
                Image.alpha_composite(im, arrow).save(folder / "first.png")
            move = decode(arrow, rect)
            row["decoded"] = move
            if move != state["moves"][0][:4]:
                raise ValueError("Rendered arrow disagrees with engine")
            if len(state["moves"][0]) > 4:
                # The demo site only supports auto-queen. Lichess has a piece picker.
                move += state["moves"][0][4]
                if site == "spark" or (site == "demo" and move[4] != "q"):
                    raise ValueError("Unsupported promotion picker")
            ref.parse_uci(move)
            (folder / "data.json").write_text(json.dumps(rows, indent=2))
            play(page, site, rect, move, bot, ref)
            row["played"] = True
            row["after"] = ref.fen(en_passant="fen")
            print(site, n + 1, move, row["ms"], flush=True)
            (folder / "data.json").write_text(json.dumps(rows, indent=2))
        print(site, "finished", ref.result(), flush=True)
        (folder / "screen.rgba").unlink(missing_ok=True)
    return rows


def main():
    if not __debug__:
        raise RuntimeError("Run without -O so board checks stay enabled")
    p = argparse.ArgumentParser()
    p.add_argument("sites", nargs="+", choices=list(URL))
    p.add_argument("--turns", type=int, default=12)
    p.add_argument("--out", default="out/bots/" + time.strftime("%Y%m%d-%H%M%S"))
    args = p.parse_args()
    error = False
    with sync_playwright() as pw, ExitStack() as stack:
        browser = pw.chromium.launch(
            executable_path=os.environ.get("CHROMIUM", "/usr/bin/chromium")
        )
        stack.callback(browser.close)
        probe = spawn(
            stack,
            "java",
            "-Djava.awt.headless=true",
            "-cp",
            "out/harness",
            "org.boardlens.app.ArrowProbe",
        )
        for site in args.sites:
            try:
                run(browser, site, args.turns, Path(args.out) / site, probe)
            except Exception:
                traceback.print_exc()
                error = True
    raise SystemExit(int(error))


if __name__ == "__main__":
    main()
