"""Round trip each direction, arrow length, knight jump and orientation."""

from run import spawn, send, decode, ExitStack, io, Image, base64, chess

with ExitStack() as stack:
    probe = spawn(
        stack,
        "java",
        "-Djava.awt.headless=true",
        "-cp",
        "out/harness",
        "org.boardlens.app.ArrowProbe",
    )
    count = 0
    for size in [25, 49, 80]:
        side = size * 8
        for start in ["a1", "a8", "h1", "h8", "d4"]:
            s = chess.parse_square(start)
            for target in chess.SQUARES:
                dx = abs(chess.square_file(target) - chess.square_file(s))
                dy = abs(chess.square_rank(target) - chess.square_rank(s))
                if not (dx + dy and (dx == dy or dx * dy in (0, 2))):
                    continue
                flip = count % 2 == 1
                raw = send(
                    probe,
                    f"{side} {side} {start}{chess.square_name(target)} 0 0 {size} {str(flip).lower()}",
                )
                layer = Image.open(io.BytesIO(base64.b64decode(raw))).convert("RGBA")
                got = decode(layer, {"width": side, "x": 0, "y": 0})
                expected = "".join(
                    chess.square_name(63 - i if flip else i) for i in (s, target)
                )
                assert got == expected, (got, expected, size)
                count += 1
print(count, "rendered arrows correctly decoded")
