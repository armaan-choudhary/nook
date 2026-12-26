// Build the blank collectible frames from Nook's shipped sprite packs.
const sharp = require('sharp')
const root = 'public/art/', dest = root+'keepsakes/'
const cream='fff3cf', gold='ffce68', ink='362049', red='be3148'
let W,H,buf,seed=2026
function start(w,h){W=w;H=h;buf=Buffer.alloc(w*h*4)}
function random(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
function dot(x,y,c){
 if(x<0||x>=W||y<0||y>=H)return
 buf.writeUInt32BE(c?parseInt(c+'ff',16):0,(y*W+x)*4)
}
function rect(x,y,w,h,c){for(let i=x;i<x+w;i++)for(let j=y;j<y+h;j++)dot(i,j,c)}
function edge(x,y,w,h,c){rect(x,y,w,1,c);rect(x,y+h-1,w,1,c);rect(x,y,1,h,c);rect(x+w-1,y,1,h,c)}
function star(x,y,r=2,c=gold){rect(x-r,y,r*2+1,1,c);rect(x,y-r,1,r*2+1,c);dot(x,y,'ffffff')}
function paper(x,y,w,h){
 rect(x,y,w,h,cream)
 for(let i=0;i<w*h/13;i++)dot(x+Math.floor(random()*w),y+Math.floor(random()*h),random()<.6?'fae9bd':'fff9e2')
}
function raw(){return sharp(buf,{raw:{width:W,height:H,channels:4}})}
async function draw(path,x,y,w,h=w,crop){
 let file=sharp(root+path)
 if(crop)file=file.extract(crop)
 const input=await file.resize(w,h,{fit:'fill',kernel:'lanczos3'}).png().toBuffer()
 buf=await raw().composite([{input,left:x,top:y}]).raw().toBuffer()
}
function prop(name,x,y,s){return draw('nook/runtime/scenery/'+name+'.png',x,y,s)}
function trim(name,x,y,s){return draw('nook-ui/runtime/trims/'+name+'.png',x,y,s)}
function save(name){return raw().webp({lossless:true}).toFile(dest+name+'.webp')}
function snow(count,top,bottom){
 for(let i=0;i<count;i++){
  const x=12+Math.floor(random()*(W-24)), y=top+Math.floor(random()*(bottom-top))
  if(y<65 && x>23 && x<157)continue
  if(i%13===0)star(x,y,1,'fff5da')
  else dot(x,y,i%3?'dbd6ff':'ffffff')
 }
}
async function build(){
 start(180,222)
 paper(0,0,W,H)
 for(let x=0;x<W;x++)for(let y=0;y<H;y++){
  const d=Math.min(x,y,W-1-x,H-1-y)
  if(d<3 && Math.abs((x<3||x>=W-3?y:x)%9-4)<3-d)dot(x,y,null)
  if(d>=5&&d<8&&((x+y)%14)<11)dot(x,y,((x+y)%28)<14?red:'476299')
 }
 await draw('keepsakes/invitation.webp',10,10,160,202,{left:64,top:202,width:412,height:660})
 edge(9,9,162,204,ink)
 snow(110,12,186)
 for(const [x,y] of [[22,38],[158,38],[38,76],[143,85],[26,117],[157,113]])star(x,y,3)
 await save('postcard')
 start(180,222)
 await prop('mailbox',10,148,48)
 await prop('cardinal',25,139,17)
 await prop('lantern',130,158,38)
 await save('postcard-front')
 start(180,216)
 paper(3,8,174,206)
 rect(3,213,174,2,'dca876')
 await draw('keepsakes/portrait.webp',10,15,160,160,{left:0,top:224,width:540,height:540})
 edge(9,14,162,162,ink)
 snow(135,16,167)
 for(const [x,y] of [[28,45],[53,30],[136,58],[150,86],[24,94]])star(x,y,2)
 await save('print')
 start(180,216)
 for(let x=55;x<125;x++)for(let j=0;j<16;j++){
  if((x===55||x===124)&&j%2)continue
  dot(x,j+Math.floor((124-x)/10),((x%8<4)+(j%8<4))===2?'bb3546':(x%8<4||j%8<4)?'df5251':'ff9980')
 }
 await save("tape")
 await prop('tabby-sitting',127,134,39)
 await prop('holly',0,148,40)
 star(23,195,3,red);star(157,195,3,red)
 await save('print-front')
 start(180,216);paper(3,8,174,206);rect(10,15,160,160,"fffaf1");edge(9,14,162,162,ink);await save("insert")
 start(180,228)
 for(let y=100;y<228;y++){
  const inset=Math.max(0,Math.floor(90-(y-100)*1.3))
  rect(inset,y,180-inset*2,1,'771638')
 }
 rect(10,4,160,196,ink);paper(11,1,158,198)
 edge(14,4,152,190,'ddad74')
 for(let y=46;y<=166;y+=12)rect(22,y,136,1,'e8d5b1')
 for(let y=150;y<228;y++)for(let x=0;x<180;x++){
  const d=Math.min(x,179-x),k=y-150-Math.floor(d*.58)
  if(k>=0)dot(x,y,k<2?'791337':k<4?'ff8572':k<6?'a01832':'de3146')
  const m=y-224+Math.floor(d*.52)
  if(m>=0)dot(x,y,m<2?'92152d':m<4?'ff8f64':'f04248')
  if(x<2||x>177||y>225)dot(x,y,'801736')
 }
 await trim('seal',72,175,36)
 await trim('holly',2,0,32)
 for(let x=126;x<161;x+=4){rect(x,8,2,32,'efc68a')}
 rect(126,10,34,28,'fffaf0');edge(128,11,30,26,red)
 await save('stationery')
 start(270,144)
 rect(0,0,W,H,'24103f')
 for(let y=2;y<142;y++)for(let x=2;x<268;x++){
  dot(x,y,x>200?'441c68':y<100?'301056':'391361')
 }
 for(const d of [2,3,6])edge(d,d,W-2*d,H-2*d,d===3?'d48943':gold)
 rect(10,90,186,43,"300e58")
 await draw('keepsakes/ticket.webp',46,91,116,41,{left:154,top:631,width:232,height:82})
 for(let y=5;y<140;y+=6)rect(200,y,1,3,gold)
 for(let x=0;x<W;x++)for(let y=0;y<H;y++){
  const r=Math.min(Math.hypot(x-200,Math.min(y,H-1-y)),Math.hypot(Math.min(x,W-1-x),y-72))
  if(r<12)dot(x,y,r<9?null:gold)
  if(Math.min(x,W-1-x)+Math.min(y,H-1-y)<8)dot(x,y,null)
 }
 for(const x of [24,181]){star(x,23,3);star(x,111,3)}
 await trim('holly',3,1,30);await trim('holly',168,1,30)
 await draw('nook-ui/runtime/icons/santa.png',214,13,36)
 for(let x=212;x<=252;x+=4)rect(x,100,2,1,gold)
 await save('express')
}
build()
