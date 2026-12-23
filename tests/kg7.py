"""Reconstruction of 23...Kg7 with green highlights, ivory pieces and low contrast."""
from io import BytesIO
from pathlib import Path
import cairosvg
from PIL import Image, ImageOps

position = '.....r..' '..pR.pkp' 'ppP.r...' '...Nbp..' '....p...' 'P.......' '.P...PPP' '.K.....R'
opening = 'rnbqkbnr'+'p'*8+'.'*32+'P'*8+'RNBQKBNR'
before = '.....r..' '..pR.pkp' 'ppPr....' '...Nbp..' '....p...' 'P.......' '.P...PPP' '.KR.....'
after =  '.....r..' '..p..pkp' 'ppPb....' '...N.p..' '....p...' 'P.......' '.P...PPP' '.KR.....'
for flip in (0,1):
    for name,pieces in [('opening',opening),('kg7',position),('rd6',before),('bxd6',after)]:
        board = Image.new('RGB',(623,1280),'#262221')
        for i,p in enumerate(pieces):
            j=63-i if flip else i
            x,y=j%8,j//8
            a,b=round(x*623/8),393+round(y*623/8)
            color=['#e5ebd5','#a4afa7'][(x+y)%2]
            if name=='kg7' and i in (6,14):color=['#74b681','#589869'][i//8]
            if name=='bxd6' and i in (19,28):color=['#599866','#459461'][i==28]
            if name=='rd6' and i in (19,20):color='#599866'
            board.paste(color,(a,b,a+78,b+78))
            if p=='.':continue
            path='/tmp/pieces/cburnett'+('w' if p.isupper() else 'b')+p.upper()+'.svg'
            pic=Image.open(BytesIO(cairosvg.svg2png(url=path,output_width=78,output_height=78))).convert('RGBA')
            ink=ImageOps.colorize(pic.convert('L'),'#27251e' if p.isupper() else '#113429','#f4ecd8' if p.isupper() else '#709582')
            board.paste(ink,(a,b),pic.getchannel('A'))
        stream=BytesIO()
        board.save(stream,'JPEG',quality=88)
        Path('/tmp/'+name+str(flip)).write_bytes(Image.open(stream).convert('RGBA').tobytes())
