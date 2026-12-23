import io,sys,cairosvg
from PIL import Image
for theme in ['cburnett','merida','chessnut','pirouetti','alpha']:
 for flip in [False,True]:
  for phase in range(3):
   b=list('rnbqkbnr'+'p'*8+' '*32+'P'*8+'RNBQKBNR')
   if phase>=1:b[52],b[36]=' ','P'
   if phase>=2:b[12],b[28]=' ','p'
   s=74 if flip else 80
   im=Image.new('RGB',(640,1250),'#242429')
   for i,p in enumerate(b[::-1] if flip else b):
    x,y=i%8,i//8
    u,v=320-4*s+x*s,301+y*s
    color=['#f0d9b5','#b58863'][(x+y)%2]
    if phase and (63-i if flip else i) in ([36,52] if phase==1 else [12,28]):color='#c5cc51'
    im.paste(color,(u,v,u+s,v+s))
    if p!=' ':
     name=theme+('w' if p.isupper() else 'b')+p.upper()
     pic=Image.open(io.BytesIO(cairosvg.svg2png(url=sys.argv[1]+'/'+name+'.svg',output_width=s,output_height=s))).convert('RGBA')
     im.paste(pic,(u,v),pic)
   buf=io.BytesIO()
   im.save(buf,'JPEG',quality=90)
   open('/tmp/'+theme+str(int(flip))+str(phase),'wb').write(Image.open(buf).convert('RGBA').tobytes())
