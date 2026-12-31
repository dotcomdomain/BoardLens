import io,sys,cairosvg
from PIL import Image
for theme in ['cburnett','merida','chessnut','pirouetti','alpha']:
 for flip in [False,True]:
  cases = [(False, phase) for phase in range(3)]
  if theme == 'cburnett':
   cases.extend([(False, 3), (False, 4), (False, 6)])
  # Thin white pawns nearly disappear against light green in the Black view.
  if flip and theme == 'pirouetti':
   cases.extend([(True, 0), (True, 1)])
  for green, phase in cases:
   b=list('rnbqkbnr'+'p'*8+' '*32+'P'*8+'RNBQKBNR')
   if phase>=1:b[52],b[36]=' ','P'
   if phase>=2:b[12],b[28]=' ','p'
   for src,dst in [(62,45),(1,18),(61,25),(8,16)][:max(0,phase-2)]:
    b[dst],b[src]=b[src],' '
   s=78 if green else 74 if flip else 80
   im=Image.new('RGB',(624,624) if green else (640,1250),'#242429')
   for i,p in enumerate(b[::-1] if flip else b):
    x,y=i%8,i//8
    u,v=320-4*s+x*s,301+y*s
    if green:u,v=x*s,y*s
    palette = ['#eeeed2','#769656','#f5f682','#b9ca43'] if green else ['#f0d9b5','#b58863','#c5cc51','#c5cc51']
    highlighted = phase and (63-i if flip else i) in [(52,36),(12,28),(62,45),(1,18),(61,25),(8,16)][phase-1]
    color = palette[(x+y)%2 + (2 if highlighted else 0)]
    im.paste(color,(u,v,u+s,v+s))
    if p!=' ':
     name=theme+('w' if p.isupper() else 'b')+p.upper()
     pic=Image.open(io.BytesIO(cairosvg.svg2png(url=sys.argv[1]+'/'+name+'.svg',output_width=s,output_height=s))).convert('RGBA')
     im.paste(pic,(u,v),pic)
   buf=io.BytesIO()
   im.save(buf,'JPEG',quality=90)
   open('/tmp/'+('bl-green-black' if green else theme+str(int(flip)))+str(phase),'wb').write(Image.open(buf).convert('RGBA').tobytes())
