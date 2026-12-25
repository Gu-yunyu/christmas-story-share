"""Hand-built winter valley matte painter. Run from anywhere with Python, Pillow, NumPy, OpenCV."""
from pathlib import Path
import math as m
import random as r
from math import sin,cos,pi
import numpy as np
from PIL import Image,ImageDraw,ImageFilter
import cv2
OUT=Path(__file__).resolve().parents[1]/'public'/'valley'
OUT.mkdir(parents=True,exist_ok=True)
S=2
W,H=1920*S,1080*S
water=734
U=r.uniform
C=r.choice
def layer():
    global im,draw
    im=Image.new('RGBA',(W,H))
    draw=ImageDraw.Draw(im)
def seed(s):
    r.seed(s)
    np.random.seed(s)
def adjust(color,v):
    return tuple(max(0,min(255,int(c*v))) for c in color[:3])
def mix(a,b,p):
    return tuple(int(x*(1-p)+y*p) for x,y in zip(a,b))
def poly(p,c):
    draw.polygon([(round(x*S),round(y*S)) for x,y in p],fill=c)
def oval(x,y,w,h,c):
    draw.ellipse(((x-w)*S,(y-h)*S,(x+w)*S,(y+h)*S),c)
def line(p,c,w=1):
    draw.line([(round(x*S),round(y*S)) for x,y in p],fill=c,width=max(1,round(w*S)))
def seg(x,y,X,Y,c,w=1):
    line([(x,y),(X,Y)],c,w)
def rect(x,y,w,h,c):
    draw.rectangle((x*S,y*S,(x+w)*S,(y+h)*S),c)
def terrain(pixels,amplitude=1):
    return np.random.normal(0,amplitude,pixels).astype(np.float32)
def fbm(w,h,sz,amp=.55,anis=1,d=8):
    v=np.zeros((h,w),np.float32)
    for i in range(d):
        s=sz/2**i
        v+=cv2.resize(terrain((max(2,int(h/s/anis)),max(2,int(w/s)))),(w,h),interpolation=cv2.INTER_CUBIC)*amp**i
        if s<1.5:break
    return v
# The crest runs through explicit peaks. Each successive cross-section is projected
# onto the previous one. Small caps accumulate on leeward shoulders and ledges.
def range_map(keys,distance):
    global im,draw
    h=350*S
    xx=np.arange(W)
    crest=np.interp(xx,np.array(keys)[:,0]*S,np.array(keys)[:,1])
    crest+=fbm(W,2,32*S,.52)[0]*5
    rows,cols=np.mgrid[:h,:W].astype('f')
    t=rows/S
    nx=cols+fbm(W,h,110*S,.54,2)*14*S+fbm(W,h,12*S,.61)*1.1*S
    nx-=cv2.GaussianBlur(np.gradient(crest.astype('f'))[None,:],(71,1),20)*t*S*.32
    nx=np.clip(nx,0,W-1)
    y=(crest[nx.astype(int)]+t+(nx-cols)*.16/S+fbm(W,h,40*S,.65,1.6)*4.8+fbm(W,h,6*S,.55)*1.2).astype('f')
    lat,lon=np.gradient(cv2.GaussianBlur(y,(5,5),1)*S)
    light=np.clip((lon*(.5-cols/W)*1.65+lat*.36)/np.sqrt(1+lat*lat+lon*lon)*1.5+.32,0,1)
    floe=fbm(W,h,34*S,.54,2)*.105+fbm(W,h,3*S,.64)*.066
    snow=np.clip((.54+np.minimum(lat,2)*.18-np.abs(lon)*.21-t*.0039+floe-(y-490)*.0015)*3,0,1)
    result=np.empty((h,W,4),np.uint8)
    result[:]=0
    mist=np.clip((y-500)/170,0,1)
    for k in range(3):
        rock=(23,31,68)[k]+(47,56,85)[k]*light
        ice=(68,85,137)[k]+(125,105,90)[k]*light**1.8
        v=rock*(1-snow)+snow*ice+np.clip((34-t)/34,0,1)**3*light*(44,16,14)[k]
        v+=floe*25
        v=v*(1-distance)+(143,126,167)[k]*distance
        v=v*(1-mist*.74)+mist*.74*(93,93,147)[k]
        result[:,:,k]=np.clip(v,0,255)
    result[:,:,3]=255
    # Rasterize contiguously without holes
    y=np.clip((y-270)*S,0,h*1.4)
    for i in range(h-2,-1,-1):
        y[i,:]=np.minimum(y[i+1,:],y[i,:])
    rr=np.empty((450*S,W),np.float32)
    for j in range(W):
        rr[:,j]=np.interp(np.arange(450*S),y[:,j],np.arange(h),left=-5)
    plane=cv2.remap(result,np.broadcast_to(xx.astype('f'),rr.shape),rr,cv2.INTER_LINEAR)
    im.alpha_composite(Image.fromarray(plane),(0,270*S))
def hills(keys,c,noise=3,depth=140):
    y=np.interp(np.arange(W),np.array(keys)[:,0]*S,np.array(keys)[:,1])+fbm(W,2,80,.55)[0]*noise
    poly([(0,760),*[(i/S,a) for i,a in enumerate(y)],(1920,760)],c)
    for i in range(0,W,2):
        x=i/S
        size=U(2,depth)
        color=adjust(c,U(.93,1.09))
        poly([(x,y[i]-size),(x-size*.21,y[i]+2),(x+size*.23,y[i]+2)],color)
        for j in range(3):
            seg(x,y[i]-size*U(.25,.8),x+U(-1,1)*size*.3,y[i],color,.5)
def mountains():
    global im,draw
    layer()
    seed(31)
    range_map([(0,560),(350,472),(425,495),(528,485),(603,506),(655,492),(719,520),(802,531),(890,583),(948,563),(998,573),(1071,545),(1112,553),(1184,503),(1280,512),(1350,470),(1610,480),(1920,515)],.39)
    range_map([(0,450),(42,438),(92,461),(139,446),(185,481),(226,432),(244,436),(301,370),(329,393),(344,398),(365,428),(391,400),(456,488),(487,466),(538,522),(586,480),(617,512),(634,496),(670,522),(716,564),(742,555),(795,609),(915,647),(984,635),(1100,612),(1196,541),(1249,561),(1350,456),(1380,484),(1404,457),(1488,381),(1544,443),(1578,418),(1626,477),(1650,463),(1690,485),(1830,421),(1920,430)],.08)
    hills([(0,503),(226,543),(400,568),(620,603),(786,637),(942,669),(1111,639),(1339,605),(1446,565),(1700,530),(1920,474)],(67,71,121),4,14)
    hills([(0,522),(200,601),(585,625),(920,703),(1215,649),(1319,644),(1610,564),(1920,543)],(41,55,99),5,23)
    hills([(0,615),(400,628),(725,680),(880,706),(1031,707),(1231,675),(1601,599),(1920,559)],(27,38,78),5,28)
    # Distant bands of low-lying blue fog
    a=np.array(im)
    f=fbm(W,200*S,S*60,.58,.33)*.09+np.linspace(0,.45,S*200)[:,None]
    b=a[518*S:718*S,:,:3]
    b[:]=np.clip(b*(1-f[...,None])+f[...,None]*[141,130,172],0,255)
    im=Image.fromarray(a)
    draw=ImageDraw.Draw(im)
    hills([(0,644),(300,686),(670,704),(838,727),(1020,724),(1130,716),(1442,673),(1920,634)],(38,47,84),4,30)
    im=im.crop((0,0,W,water*S))
    im.save(OUT/'alps.webp',quality=92)
def glow(x,y,w,h,c,fall=3):
    # Light spilling onto snowy branches and reflected in the mist.
    x0=max(0,int((x-w)*S))
    y0=max(0,int((y-h)*S))
    x1=min(W,int((x+w)*S)+1)
    y1=min(H,int((y+h)*S)+1)
    if x1<=x0 or y1<=y0:return
    xx=(np.arange(x0,x1)-x*S)/(w*S)
    yy=(np.arange(y0,y1)-y*S)/(h*S)
    factor=np.maximum(0,1-(xx**2+yy[:,None]**2)**.5)**fall
    for k in range(3):
        lights[y0:y1,x0:x1,k]+=factor*c[k]*.64
def finish(name,grain=2):
    global im
    a=np.asarray(im)
    b=np.array(a)
    b[:,:,:3]=np.clip(a[:,:,:3]+lights+terrain((H,W,1),grain),0,255)
    b[:,:,3]=np.maximum(a[:,:,3],np.minimum(lights[:,:,0]*2,235))
    im=Image.fromarray(b)

def winter_pine(x,y,H,fog=0,ornaments=0):
    # Each tier silhouettes the branches behind it. Bent fronds carry broken snow.
    h=abs(H)
    width=h*U(.15,.26)
    trunk=mix((17,15,29),(82,98,143),fog)
    seg(x,y,x,y-h,trunk,max(.6,.033*h))
    n=max(12,int(min(46,h*.42)))
    slope=U(-.048,.048)
    for i in range(n):
        p=1-i/n
        ax=x+slope*(1-p)*h
        ay=y-h+h*.81*p
        length=width*(.042+p**.87)*U(.64,1.15)
        down=length*U(.16,.52)+h*.037
        for sign in (-1,1):
            t=length*sign*U(.8,1.14)
            if h<42:
                color=mix(C([(9,21,46),(21,33,60),(33,43,73)]),(66,78,120),fog)
                poly([(ax,ay-h*.06),(ax+t,ay+down),(ax,ay+down*.8)],color)
                if r.random()<.5:seg(ax,ay,ax+t,ay+down*.87,adjust(color,1.65),.65)
                continue
            color=mix(C([(8,16,35),(13,24,48),(15,28,51),(18,31,56),(24,37,67)]),(60,74,110),fog)
            snow=mix(C([(59,79,120),(73,95,143),(96,111,154),(90,108,151),(102,119,166)]),(112,123,161),fog)
            if ornaments:
                color=adjust(color,.78)
            seg(ax,ay,ax+t,ay+down,color,h*.009)
            count=max(4,int(abs(t)*.46))
            snowcap=r.random()<.7
            for j in range(count):
                v=j/count
                bx=ax+t*v
                by=ay+down*(v**.75)+U(-.008,.008)*h
                thick=h*U(.008,.024)*(1-v*.56)
                dx=sign*thick*U(.6,1.6)
                col=adjust(color,U(.7,1.16))
                poly([(bx,by-thick*1.2),(bx+dx,by+thick*1.8),(bx-dx,by+thick)],col)
                if h>=80:
                    for g in range(5):
                        seg(bx,by,bx+U(-.7,2)*dx,by+U(-1.6,2.7)*thick,adjust(col,U(.8,1.58)),h*.0028)
                if snowcap and r.random()<.76:
                    z=U(.5,1)
                    oval(bx,by-thick*.6,thick*.95,thick*z,adjust(snow,.73))
                    oval(bx,by-thick*.95,thick*.91,thick*z*.8,adjust(snow,U(.91,1.16)))
            if ornaments and r.random()<.68:
                bx,by=ax+t*U(.75,1),ay+down
                bulb(bx,by,h*.0075*ornaments)
    seg(ax,ay,ax,y-h*.995,adjust(trunk,1.6),h*.004)
    if ornaments:
        xp=x+slope*h
        for a in range(5):
            ang=a*2*pi/5
            seg(xp,y-h,xp+sin(ang)*h*.036,y-h-cos(ang)*h*.036,(255,212,122),h*.012)
        glow(xp,y-h,h*.12,h*.12,(235,140,54))
def bulb(x,y,sz=1,red=False):
    oval(x,y,sz,sz,(255,146,98) if red else (255,242,184))
    glow(x,y,sz*7.5,sz*6.7,(199,73,29) if red else (246,142,40))
def fairy(a,b,sz,drop=0):
    x,y=a
    u,v=b
    seg(x,y,u,v,(35,27,40),sz*.85)
    n=max(1,round(m.hypot(x-u,y-v)/(6*sz)))
    for i in range(n+1):
        t=i/n
        bulb(x+t*(u-x),y+t*(v-y)+sin(t*pi)*drop,sz*U(.7,1.1),i%5==2)




def window(x,y,s,tall=1):
    dark=(40,21,28)
    rect(x-s*.66,y-s*.12,s*1.32,s*(tall+.22),dark)
    c=C([(255,162,53),(252,124,41),(255,191,86),(255,212,112)])
    rect(x-s*.5,y,s,s*tall,c)
    rect(x-s*.39,y+s*.12,s*.78,s*(tall-.23),mix(c,(255,250,190),.62))
    seg(x,y,x,y+s*tall,dark,s*.08)
    seg(x-s*.5,y+s*tall*.43,x+s*.5,y+s*tall*.43,dark,s*.08)
    seg(x-s*.76,y+s*tall*1.06,x+s*.76,y+s*tall*1.06,(177,164,170),s*.13)
    glow(x,y+s*.6,s*2.8,s*2.8,(217,76,21))
def cabin(x,y,s,sign=1,tall=1):
    # Timber chalet, front gable and deep snowy roof.
    wood=C([(76,36,34),(90,58,50),(49,26,32),(87,42,27)])
    snow=C([(104,131,179),(131,144,184),(117,136,172)])
    tie=(29,19,31)
    e=y-s*tall
    a=x-sign*s*.67
    b=x+sign*s*.67
    end=b+sign*s*1.14
    top=e-s*.76
    poly([(a,y),(a,e),(x,top),(b,e),(b,y)],wood)
    poly([(b,e),(end,e-s*.12),(end,y),(b,y)],adjust(wood,.63))
    for i in range(int((y-e)/s*21)):
        yy=y-i*s/21
        seg(a,yy,b,yy,adjust(wood,U(.46,.92)),s*.018)
        seg(b,yy,end,yy-s*.1,adjust(wood,U(.27,.68)),s*.02)
    for u in (a,b,end):
        seg(u,e,u,y,tie,s*.08)
    seg(a,e,b,e,tie,s*.08)
    for t in (.22,.56,.85):
        window(b+(end-b)*t,y-s*(.58+t*.07),s*.147,1.6)
        if tall>1.14:window(b+(end-b)*t,y-s*(1+t*.07),s*.147,1.4)
    for t in (-.37,.37):
        window(x+t*s,y-s*.59,s*.21,1.56)
        if tall>1.14:window(x+t*s,y-s*1.06,s*.21)
    rect(x-s*.118,y-s*.54,s*.236,s*.54,tie)
    window(x,y-s*.475,s*.107,1.5)
    window(x,e-s*.35,s*.22,1.2)
    roof=[(x,top),(x+sign*1.19*s,top-.09*s),(end+.17*s*sign,e+.03*s),(b+.15*s*sign,e+.12*s)]
    poly(roof,tie)
    poly([(u,v-s*.075) for u,v in roof],snow)
    for i in range(80):
        t=U(.015,.94)
        u,v=roof[0]
        X,Y=roof[-1]
        u=u+(X-u)*t
        v=v+(Y-v)*t-s*.075
        dx=U(0,.69)
        seg(u+s*sign*dx,v-.075*s*dx,u+s*sign*(dx+.41),v-.075*s*(dx+.41),adjust(snow,U(.85,1.07)),s*.02)
    for t in (-1,1):
        u=x+t*s*.82
        seg(x,top,u,e+s*.12,tie,s*.15)
        seg(x,top-s*.09,u,e+s*.03,(161,172,198),s*.09)
        if s>23:fairy((x,top+s*.04),(u,e+s*.19),s*.017)
    for k in range(36):
        u,v=roof[3]
        X,Y=roof[2]
        t=k/36
        oval(u+(X-u)*t,v+(Y-v)*t-s*.07,s*.03,s*U(.021,.047),adjust(snow,U(.9,1.08)))
    if s>23:fairy(roof[-1],roof[-2],s*.018)
    if s>31:
        rect(x+.74*sign*s-s*.085,top-s*.219,s*.17,.39*s,wood)
        rect(x+.74*sign*s-s*.11,top-s*.25,s*.22,s*.057,tie)
        oval(x+.74*sign*s,top-s*.25,s*.12,s*.042,snow)
    glow(x,y,s*1.45,s*.28,(209,81,19))
def bell(x,y,s):
    e=y-3*s
    c=(78,67,72)
    rect(x-.45*s,e,.9*s,s*3,c)
    rect(x+.32*s,e,.18*s,s*3,(43,32,48))
    for k in (0,.68,1.59):
        rect(x-.52*s,e+k*s,s*1.08,s*.08,(28,32,56))
        rect(x-.52*s,e+k*s,s*1.08,s*.025,(156,148,168))
    for u in (-.26,0,.26):
        window(x+u*s,e+s*.22,s*.126,2.5)
        oval(x+u*s,e+s*.22,s*.062,s*.094,(239,160,85))
    oval(x,e+s*1.17,s*.335,s*.335,(29,20,34))
    oval(x,e+s*1.17,s*.29,s*.29,(255,210,126))
    for k in range(12):
        a=k*pi/6
        seg(x+s*.248*sin(a),e+s*(1.17-.248*cos(a)),x+s*.282*sin(a),e+s*(1.17-.282*cos(a)),(32,26,31),s*.02)
    line([(x-s*.126,e+s*1.05),(x,e+s*1.17),(x+s*.063,e+s*.95)],(31,26,33),s*.032)
    glow(x,e+s*1.17,s*1.09,s*1.09,(147,63,21))
    tip=e-s*1.96
    for d in (-1,1):
        poly([(x+d*s*.636,e),(x+d*s*.318,e-s*.57),(x,tip),(x,e-s*.24)],(83,101,153) if d==1 else (29,39,80))
        line([(x+d*s*.63,e),(x+d*s*.32,e-s*.57),(x,tip)],(144,161,195),s*.052)
    seg(x,tip,x,tip-s*.33,(31,25,48),s*.028)
    seg(x-s*.12,tip-s*.22,x+s*.12,tip-s*.22,(255,182,99),s*.021)
    bulb(x,tip-s*.22,1.2)
def lamp(x,y,h):
    c=(16,18,36)
    a=y-.84*h
    for size,z in ((.027,.86),(.05,.21),(.079,.08),(.11,.04)):
        seg(x,y,x,y-h*z,c,size*h)
    for d in (-1,1):
        line([(x,y-.7*h),(x+d*.06*h,y-.736*h),(x+d*.05*h,y-.75*h),(x+d*.02*h,y-.75*h)],c,h*.012)
    poly([(x-.052*h,a),(x+.052*h,a),(x+.077*h,a-h*.141),(x-.077*h,a-h*.141)],(255,222,146))
    poly([(x-.1*h,a-.142*h),(x+.1*h,a-.142*h),(x,a-.224*h)],c)
    seg(x,a-h*.252,x,a-h*.2,c,h*.02)
    for d in (-1,1):
        seg(x+d*.044*h,a,x+d*.071*h,a-h*.146,c,h*.015)
        seg(x,a-h*.223,x+d*.1*h,a-h*.142,(147,164,201),h*.018)
    glow(x,a-h*.081,h*.38,h*.41,(230,137,33),2)
    glow(x,a-h*.081,h*.79,h*.66,(126,64,15))
    glow(x,y,h*.85,h*.17,(193,103,32),2)
def present(x,y,s,c):
    gold=(222,157,87)
    rect(x,y-s*.84,s,s*.84,c)
    rect(x+s*.77,y-s*.84,s*.23,s*.84,adjust(c,.56))
    rect(x-s*.03,y-s*.91,s*1.06,s*.16,adjust(c,1.3))
    rect(x+s*.32,y-s*.91,s*.14,s*.91,gold)
    for d in (-1,1):
        oval(x+s*(.4+d*.14),y-.989*s,s*.138,s*.093,gold)
        oval(x+s*(.4+d*.14),y-.989*s,s*.085,s*.048,adjust(c,.5))
def bank(points,c):
    y=np.interp(np.arange(W),np.array(points)[:,0]*S,np.array(points)[:,1])+fbm(W,2,42,.55)[0]*1.85
    poly([(0,1080),*[(i/S,a) for i,a in enumerate(y)],(1920,1080)],c)
    for j in range(55):
        line([(i/S,y[i]+j*.68) for i in range(0,W,4)],adjust(c,U(.96,1.05)*(1.25-j*.009)),1)
    for i in range(1400):
        x=r.randrange(W)
        oval(x/S,y[x]+U(0,150),U(1,13),U(.3,1.7),adjust(c,U(.67,1.15)))
def stage():
    global lights
    layer()
    lights=np.zeros((H,W,3),'f')
def town():
    seed(37)
    stage()
    for i in range(185):
        x=U(0,1920)
        y=U(684,718)-abs(x-960)*.029
        if abs(x-960)>250:
            if i%4==0:cabin(x,y,U(7,15),C([-1,1]))
            else:winter_pine(x,y,U(18,56),.45)
    for i in range(490):
        x=U(0,1920)
        if abs(x-960)>241:
            bulb(x,U(674,721)-abs(x-960)*.022,U(.4,1.12))
    bank([(0,679),(289,686),(511,695),(759,716),(1051,729),(1274,702),(1581,685),(1920,657)],(103,119,154))
    for x in range(0,1920,38):
        if abs(x-960)>236:
            y=720-abs(x-960)*.04
            winter_pine(x+U(-12,12),y+5,U(42,109),.24)
            if r.random()<.62:cabin(x,y+10,U(19,32),C([1,-1]),C([1,1.22]))
    bell(401,702,36)
    bank([(0,675),(516,706),(730,720),(1020,729),(1176,717),(1571,704),(1920,689)],(85,106,146))
    for x,y,s,d,ht in [(102,713,58,1,1),(229,716,46,1,1.22),(346,708,34,-1,1.35),(413,716,25,1,1),(503,718,34,-1,1.28),(547,719,23,1,1),(683,723,19,-1,1.16),(1225,721,19,1,1.16),(1310,720,27,-1,1.3),(1433,715,36,-1,1),(1560,716,52,-1,1.17),(1661,711,48,1,1.13),(1810,713,61,-1,1.2)]:
        cabin(x,y,s,d,ht)
    for x,s in [(26,155),(162,116),(268,82),(281,66),(535,74),(719,54),(1163,54),(1230,83),(1644,103),(1815,151),(1892,185),(194,94),(310,73),(376,57),(460,43),(603,77),(633,43),(714,39),(1203,44),(1341,62),(1464,112),(1571,39),(1598,82),(1761,131),(1881,111)]:
        winter_pine(x,722,s,.04,1.6 if x in (194,603,1341,1598) else 0)
    for x in (157,241,356,442,516,588,687,1279,1398,1492,1540,1618,1820):
        lamp(x,724,U(24,32))
    bank([(0,718),(312,721),(640,723),(934,730),(1328,724),(1676,721),(1920,719)],(67,83,122))
    finish('town', 1.2)
    im.crop((0,490*S,W,734*S)).save(OUT/'town.webp',quality=95)
def near():
    seed(19)
    stage()
    bank([(0,876),(170,917),(309,985),(445,1028),(642,1091),(977,1151),(1330,1084),(1573,992),(1728,935),(1920,898)],(48,68,109))
    for x in (16,71,128,176,182,236,289,1599,1670,1735,1760,1810,1893):
        winter_pine(x,908+min(x,1920-x)*.36,U(86,179))
    winter_pine(119,983,318)
    winter_pine(1796,976,244,0,1.11)
    winter_pine(1662,1005,127)
    bank([(0,952),(114,968),(313,1014),(523,1066),(741,1122),(1048,1180),(1394,1109),(1602,1027),(1769,959),(1920,956)],(61,84,128))
    lamp(249,1040,167)
    lamp(1607,1056,114)
    for x,y,s,c in [(1732,1003,45,(143,32,44)),(1771,1015,35,(58,109,107)),(1681,1021,39,(163,68,86)),(1722,1025,27,(105,40,57))]:
        present(x,y,s,c)
    winter_pine(35,1088,682)
    winter_pine(1896,1098,594)
    for j in range(140):
        x=C([U(0,210),U(1751,1920)])
        y=U(1018,1110)
        winter_pine(x,y,U(12,62),.05)
    finish('shore')
    im.crop((0,330*S,W,H)).save(OUT/'shore.webp',quality=92)
if __name__=='__main__':
    mountains()
    town()
    near()


