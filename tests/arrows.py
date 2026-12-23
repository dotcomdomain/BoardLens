from PIL import Image,ImageDraw
from math import hypot
import io
for f in [0,1]:
 for n in range(3):
  im=Image.frombytes('RGBA',(640,1250),open('/tmp/cburnett'+str(f)+str(n),'rb').read())
  arr=Image.new('RGBA',im.size)
  draw=ImageDraw.Draw(arr)
  s=74 if f else 80
  for move,color in zip(['e2e4','g1f3','d2d4'],['#00e9ad','#ffb931','#9172ff']):
   def point(i):return (ord(move[i])-97.5-3)*s+320,(8.5-int(move[i+1]))*s+301
   x,y=point(0);a,b=point(2)
   length=hypot(a-x,b-y)
   u=(a-x)/length;v=(b-y)/length
   pts=[(x+r*u-t*s*v,y+r*v+t*s*u) for r,t in [(.17*s,-.061),(length-.34*s,-.061),(length-.34*s,-.19),(length,0),(length-.34*s,.19),(length-.34*s,.061),(.17*s,.061)]]
   draw.line(pts+[pts[0]],'#10302a',width=4)
   draw.polygon(pts,color)
  im.paste(arr,mask=arr.getchannel('A').point(lambda v:int(v*.75)))
  buf=io.BytesIO();im.convert('RGB').save(buf,'JPEG',quality=90)
  open('/tmp/arrows'+str(f)+str(n),'wb').write(Image.open(buf).convert('RGBA').tobytes())
