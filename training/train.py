"""Regenerate the compact glyph classifier. Run from the BoardLens root."""
import io, json, pathlib, urllib.request
import cairosvg
import numpy as np
from PIL import Image
from sklearn.neural_network import MLPClassifier

rng = np.random.default_rng(19)
themes = ['cburnett','merida','chessnut','fantasy','spatial','celtic','mpchess']
labels = "PNBRQKpnbrqk"
X, y = [], []
for theme in themes:
    print(theme,flush=True)
    for label,code in enumerate(labels):
        name = ('w' if code.isupper() else 'b') + code.upper()
        path = pathlib.Path('/tmp/pieces') / (theme+name+'.svg')
        path.parent.mkdir(exist_ok=True)
        if not path.exists():
            url = f'https://raw.githubusercontent.com/lichess-org/lila/master/public/piece/{theme}/{name}.svg'
            path.write_bytes(urllib.request.urlopen(url).read())
        png = cairosvg.svg2png(url=str(path),output_width=96,output_height=96)
        sprite = np.asarray(Image.open(io.BytesIO(png)).convert('RGBA'),float)
        for _ in range(150):
            scale = rng.uniform(.87,1.09)
            z = (np.arange(48)+.5)/48-.5
            ix,iy = [np.clip(((z/scale+.5+rng.uniform(-.027,.027))*96).astype(int),0,95) for _ in range(2)]
            pixels = sprite[iy[:,None],ix]
            alpha = pixels[:,:,3:]/255
            bg = np.clip(rng.uniform(90,243)+rng.normal(0,22,3),40,255)
            low = rng.uniform(0,62)
            high = rng.uniform(198,255)
            rgb = (low+pixels[:,:,:3]*(high-low)/255)*alpha + bg*(1-alpha)+rng.normal(0,5,(48,48,3))
            mask = np.clip((np.abs(rgb-bg).max(axis=2)-16)/46,0,1)
            data = np.stack([mask,mask*(rgb.mean(axis=2)/127.5-1)],axis=-1)
            X.append(data.reshape(16,3,16,3,2).mean(axis=(1,3)).flatten())
            y.append(label)
X=np.array(X,dtype=np.float32)
net=MLPClassifier(hidden_layer_sizes=(56,), random_state=19, batch_size=128, max_iter=65, alpha=.01)
net.fit(X,y)
print('Train accuracy',net.score(X,y))
layers=[]
for w,b in zip(net.coefs_,net.intercepts_):
    scale=float(np.max(abs(w)))/127
    layers.append([scale,np.round(w.T/scale).astype(int).flatten().tolist(),b.tolist()])
pathlib.Path("assets/weights.js").write_text('const glyphWeights='+json.dumps(layers,separators=(',',':'))+';\n')
