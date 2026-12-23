"""Render the same midgame at a different scale with compression and last-move highlights."""
import io
from pathlib import Path
import cairosvg
from PIL import Image

pieces='r...kn.r.R..pp.p..p.b...p..pP......P..p.q.NB....P.PQN..P....K..R'
for theme in ['cburnett','merida','chessnut','pirouetti','alpha']:
    for flip in [0,1]:
        board=Image.new('RGB',(640,1250),'#181818')
        for i,p in enumerate(pieces):
            n=63-i if flip else i
            x,y=n%8,n//8
            a,b=20+x*75,324+y*75
            color=['#ecefd2','#789854'][(x+y)%2]
            if i in [8,24]:color='#b7c646'
            board.paste(color,(a,b,a+75,b+75))
            if p=='.':continue
            name=theme+('w' if p.isupper() else 'b')+p.upper()
            png=cairosvg.svg2png(url='/tmp/pieces/'+name+'.svg',output_width=75,output_height=75)
            pic=Image.open(io.BytesIO(png)).convert('RGBA')
            board.paste(pic,(a,b),pic)
        stream=io.BytesIO()
        board.save(stream,'JPEG',quality=90)
        Path('/tmp/mid-'+theme+str(flip)).write_bytes(Image.open(stream).convert('RGBA').tobytes())
base=Image.frombytes('RGBA',(623,623),Path('/tmp/boardlens-0base').read_bytes())
Path('/tmp/mid-crop').write_bytes(base.resize((640,640)).tobytes())
