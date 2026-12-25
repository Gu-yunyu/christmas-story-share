"""Bake the dust lanes and the two layers of translucent light over the lake."""
from pathlib import Path
import numpy as np
import cv2
from PIL import Image

out=Path(__file__).resolve().parents[1]/'public'/'winter'
out.mkdir(exist_ok=True)
rng=np.random.default_rng(244)
w,h=2400,1200
y,x=np.mgrid[0:h,0:w].astype('float32')
y/=h
x/=w

def noise(nx,ny):
    return cv2.resize(rng.standard_normal((ny,nx),dtype='float32'),(w,h),interpolation=cv2.INTER_CUBIC)

def fbm(n=4,m=3,falloff=.69):
    return sum(noise(n*2**i,m*2**i)*falloff**i for i in range(9))

def write(name,a):
    Image.fromarray(np.clip(a,0,255).astype('uint8')).save(out/(name+'.webp'),quality=92)

def col(a,rgb):
    return a[:,:,None]*np.array(rgb,dtype='float32')

v=fbm()
n=fbm(6,4)
depth=fbm(10,6)
d=y-.56+x*.97-.049*v-.031*n
g=np.exp(-9*(y-.86)**2)
center=np.exp(-((x-.5)**2/.046+(y-.51)**2/.071))
background=col(1+.20*v,[7,15,41])+col(y,[22,31,49])+col(g,[92,59,66])
background+=col((1-center*.8)*np.maximum(0,n+.5)*.55,[6,6,17])+col(y**5,[51,17,27])
clouds=np.exp(-17*d**2)*np.maximum(.3,1+.28*v+.15*n-.15*depth)**2
clouds+=np.exp(-136*d**2)*np.maximum(0,.5+.25*n+.22*depth)**2
clouds*=1-.83*center
dust=np.exp(-550*(d+.027*depth)**2)*np.maximum(0,1+.19*v)
background+=col(clouds*(1-.66*np.minimum(1,dust)),[15,17,32])
background+=col(np.exp(-30*d**2)*np.maximum(0,n*.42+v*.5-.4),[19,7,9])
background+=col(rng.standard_normal((h,w),dtype='float32'),[1.55,1.55,1.9])
background-=col(center,[14,18,24])
for i in range(32500):
    u=rng.random()
    t=rng.standard_normal()*.064+.54-.97*u
    if 0<t<1:
        px,py=int(w*u),int(h*t)
        background[py,px]+=rng.uniform(.12,1)*np.array([92,79,91])
write('sky',background)

a=np.zeros_like(background)
for j,(u,c,amount) in enumerate([(.0,(175,51,132),.56),(.13,(105,76,203),.36),(.19,(84,137,204),.25)]):
    f=x+.08*(y-.36)*np.sin(x*7)+.014*np.sin(x*40+y*2)
    base=.142+.102*np.cos(10.7*f+.73+u*2)+.063*np.sin(15*f+1.6+u*4)+.031*np.sin(27*f+u*7)+.013*np.sin(46*f+u)+u*.52
    dist=base-y+.14
    rays=np.interp(f,np.linspace(-.3,1.3,690),rng.random(690))
    amp=(.6+np.sin(18*f)*.2+np.sin(f*63)*.09+.54*rays)*(1.0-.94*np.exp(-45*(x-.49)**2))
    curtain=(np.exp(-np.maximum(dist,0)*9)*np.exp(65*np.minimum(dist,0))+.35*np.exp(-900*dist**2))*amp
    a+=col(curtain*amount*1.63,c)
write('aurora',a)
vapor=np.maximum(0,fbm(4,15,.6)+.2)*np.exp(-17*(y-.69)**2)
write('vapor',col(vapor,[11,8,12]))
