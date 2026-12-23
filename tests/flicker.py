"""Synthetic regression board after 14...a5, with the overlay composited."""
from io import BytesIO
from math import hypot
from pathlib import Path
import cairosvg
from PIL import Image, ImageDraw

position = 'r...kn.r.R..pp.p..p.b...p..pP......P..p.q.NB....P.PQN..P....K..R'
assert len(position) == 64
size = 78
for flip in (0, 1):
    def point(square):
        i = (8-int(square[1]))*8 + ord(square[0])-97
        i = 63-i if flip else i
        return ((i%8+.5)*size, (i//8+.5)*size)

    def arrow(board, move, color):
        layer = Image.new("RGBA",board.size)
        draw = ImageDraw.Draw(layer)
        x,y = point(move[:2])
        a,b = point(move[2:])
        length = hypot(a-x,b-y)
        u,v = (a-x)/length,(b-y)/length
        pts = [(x+r*u-t*size*v,y+r*v+t*size*u) for r,t in [
            (.17*size,-.061),(length-.34*size,-.061),(length-.34*size,-.19),
            (length,0),(length-.34*size,.19),(length-.34*size,.061),(.17*size,.061)]]
        draw.line(pts+[pts[0]],'#10302a',width=4)
        draw.polygon(pts,color)
        board.paste(layer,mask=layer.getchannel('A').point(lambda v:int(v*.75)))

    for case in ['base','rook','queen','three','moved']:
        board = Image.new('RGBA',(624,624))
        pieces = list(position)
        if case == 'moved':
            pieces[9],pieces[41] = '.', 'R'
        for i,piece in enumerate(pieces):
            n=63-i if flip else i
            x,y=n%8,n//8
            board.paste(['#e3eaca','#a2aea1'][(x+y)%2],(x*size,y*size,(x+1)*size,(y+1)*size))
            if piece!='.':
                path='/tmp/pieces/cburnett'+('w' if piece.isupper() else 'b')+piece.upper()+'.svg'
                pic=Image.open(BytesIO(cairosvg.svg2png(url=path,output_width=size,output_height=size))).convert('RGBA')
                board.paste(pic,(x*size,y*size),pic)
        if case=='three':
            arrow(board,'e1g1','#9172ff')
            arrow(board,'d2h6','#ffb931')
        if case!='base':
            arrow(board,'d2h6' if case=='queen' else 'b7b3','#00e9ad')
        Path('/tmp/boardlens-'+str(flip)+case).write_bytes(board.resize((623,623)).tobytes())
