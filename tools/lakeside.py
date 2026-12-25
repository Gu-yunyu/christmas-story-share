"""Build the lakeside mesh material atlas. Reuses the original window and branch brushwork."""
from math import pi, sin, cos
from pathlib import Path

import numpy as np
from PIL import Image
import valley as v

tile = 384
atlas = Image.new('RGBA', (tile*4, tile*4))
v.seed(8821)
v.S = 2
v.W = v.H = tile
S = tile / v.S
wood = (71,34,33)
frame = (32,21,34)
snow = (148,164,194)
gold = (230,161,84)

def timber(t, height=192):
    v.rect(0,0,S,height,t)
    for i in range(0,height,9):
        v.rect(0,i,S,8,v.adjust(t,v.U(.84,1.11)))
        v.seg(0,i,S,i,v.adjust(t,.58),1.4)
        for j in range(8):
            x=v.U(0,S)
            y=i+v.U(1,8)
            v.seg(x,y,x+v.U(3,50),y,v.adjust(t,v.U(.56,1.31)),.65)
    for x in [1,S-4]:
        v.rect(x,0,4,height,frame)
    v.rect(0,0,S,8,frame)
    v.rect(0,179,S,13,(40,28,47))
    for j in range(49):
        v.oval(5*j,190,8,v.U(3,7),v.adjust(snow,v.U(.55,.74)))

def facade(i):
    timber([wood,(76,43,40),(66,34,34),(68,36,26)][i])
    for x in [36,156]:
        v.window(x,96,27,2)
    if i<2:
        v.rect(70,90,52,97,(33,17,23))
        v.rect(75,94,42,87,(98,52,33))
        v.window(96,100,23,1.43)
        v.bulb(108,148,1.6)
        v.rect(68,181,56,4,snow)
        v.seg(68,87,124,87,frame,6)
        v.seg(72,84,120,84,snow,3)
        for x in [65,127]:
            v.bulb(x,113,3.1)
            v.glow(x,113,21,22,(198,98,42))
    else:
        v.window(96,96,27,2)
    for x in ([36,96,156] if i%2 else [60,132]):
        v.window(x,26,21,1.78)
    if i%2:
        v.rect(0,70,S,8,frame)
        for x in range(2,192,7):
            v.seg(x,50,x,71,frame,2.5)
        v.rect(0,50,S,3,frame)
        v.rect(0,48,S,2,snow)
        v.fairy((0,51),(190,51),1.85,7)
    v.fairy((0,7),(191,7),2.6,4)

def tip():
    timber((66,30,31))
    v.window(96,94,32,1.8)
    v.rect(0,174,S,18,frame)
    for end in [0,192]:
        v.seg(96,0,end,192,frame,13)
        v.fairy((96,4),(end,189),2.7)

def roof():
    y,x = np.mgrid[0:tile,0:tile]
    texture=v.fbm(tile,tile,44,.62,.24,6)
    brightness=(texture*.039+.94+.09*np.cos(y*.007)-.07*np.cos(x*.014))
    rgb=np.clip(np.array(snow)*brightness[:,:,None],0,255).astype('uint8')
    v.im.paste(Image.fromarray(rgb))
    for i in range(35):
        v.oval(i*6,189,6,v.U(1.4,5),v.adjust(snow,v.U(.97,1.22)))

def clock():
    timber((72,57,63))
    v.oval(96,96,78,78,frame)
    v.oval(96,96,68,68,(255,217,145))
    for i in range(12):
        a=i*pi/6
        v.seg(96+sin(a)*54,96+cos(a)*54,96+sin(a)*68,96+cos(a)*68,frame,4)
    v.line([(56,67),(96,96),(103,46)],frame,7)
    v.oval(96,96,7,7,frame)
    v.glow(96,96,142,142,(162,62,4))

def belfry():
    timber((62,47,54))
    for x in [41,96,151]:
        v.oval(x,65,17,24,(247,178,79))
        v.window(x,65,29,2.94)

def engine():
    v.rect(0,100,192,76,frame)
    v.rect(2,20,72,145,(155,32,41))
    v.rect(0,11,77,16,frame)
    v.rect(0,7,77,5,snow)
    for x in [22,55]:
        v.window(x,33,18,2.65)
    v.rect(76,73,102,56,(31,32,52))
    v.rect(78,77,98,5,gold)
    for x in [84,112,173]:
        v.rect(x,72,3,58,gold)
    v.rect(130,22,19,49,frame)
    v.rect(126,20,27,13,(43,39,54))
    v.rect(126,20,27,3,gold)
    v.rect(2,133,188,11,(176,45,41))
    v.oval(183,89,7,13,(255,241,180))
    v.glow(183,89,60,82,(251,160,31))

def carriage():
    v.rect(0,30,S,142,(33,28,41))
    v.rect(2,30,S-4,116,(149,30,42))
    v.rect(2,30,S-4,8,frame)
    v.rect(2,26,S-4,5,snow)
    v.rect(3,119,S-6,4,gold)
    v.rect(3,138,S-6,5,gold)
    for x in range(18,186,31):
        v.rect(x-11,47,22,59,frame)
        v.rect(x-9,51,18,49,(254,185,92))
        v.rect(x-7,56,14,42,(255,229,144))
        v.glow(x,77,24,74,(252,112,32))

def paint(i):
    v.stage()
    if i<4:facade(i)
    if i==4:tip()
    if i==5:roof()
    if i==6:clock()
    if i==7:belfry()
    if i in [8,9,10]:
        v.winter_pine(96,189,178,.03,1.24 if i==8 else 0)
        if i!=8:
            # Keep the crown pointed after alpha testing and mip filtering.
            center=96
            for y in range(15,36):
                s=y-13
                k=4 if y%4==1 else 2
                shade=(93,127,172) if k==4 else (28,53,88)
                v.seg(center,y,center-s*.24,y+k,shade,1.25)
                v.seg(center,y,center+s*.26,y+k,shade,1.15)
    if i==11:
        for x in range(2,192,5):
            h=v.U(31,183)
            c=v.C([(42,53,89),(51,64,108),(54,68,99),(44,54,97)])
            crest=198-h
            v.poly([(x-h*.16,199),(x,crest),(x+h*.16,199)],c)
            for k in range(3,24):
                y=crest+k*h/23
                wide=(y-crest)*v.U(.12,.21)
                paper=v.adjust(c,v.U(.89,1.18))
                v.poly([(x-wide,y),(x,y-h*.18),(x+wide,y)],paper)
                if v.r.random()>.56:
                    v.seg(x,y-h*.082,x+wide,y,v.adjust(c,1.4),v.U(.6,1.7))
        for j in range(9):v.winter_pine(v.U(0,192),198,v.U(40,101),.53)
    if i==12:engine()
    if i==13:carriage()
    if i==14:v.lamp(96,190,167)
    if i==15:v.rect(0,0,S,S,(255,255,255))
    if i in (8,14):
        # Halos are separate, additive meshes and must not leave black rims.
        alpha=v.im.getchannel('A')
        v.finish('',1.2)
        v.im.putalpha(alpha)
    else:v.finish('',1.2)
    if i in (9,10):
        # Wispy, tapered crowns break up the horizon at panorama scale.
        y,x=np.mgrid[:tile,:tile]
        a=np.asarray(v.im).copy()
        slope=.035 if i==9 else -.024
        spread=(y/384)**.84*.25+.011+.012*np.sin(y*.21)
        taper=abs((x/384-.5)+(1-y/384)*slope)
        a[:,:,3]=np.minimum(a[:,:,3],np.clip((spread-taper)*13000,0,255))
        v.im=Image.fromarray(a)
    atlas.paste(v.im,((i%4)*tile,(i//4)*tile))

for i in range(16):paint(i)
out=Path(__file__).resolve().parents[1]/'src/winter/lakeside'
out.mkdir(exist_ok=True)
atlas.save(out/'village.webp',quality=95,method=5)

