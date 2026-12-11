// Run: node tests/unit.test.js  (extracts the pure logic from index.html and checks it)
const fs=require('fs'),path=require('path'),cp=require('child_process'),os=require('os');
const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
const js=html.match(/<script type="module">([\s\S]*?)<\/script>/)[1];
const tmp=path.join(os.tmpdir(),'sp_check.mjs');fs.writeFileSync(tmp,js);
cp.execFileSync(process.execPath,['--check',tmp]);
const blk=js.slice(js.indexOf('const KL='),js.indexOf('function quizType'));
const st=js.match(/function streak\(\)\{[\s\S]*?return n\}/)[0];
const code=`const esc=s=>String(s??''),DAY=864e5,day=t=>new Date(t).toLocaleDateString('en-CA');
const cfg=()=>({fx:false}),getL=()=>null;let S=[];const sessions=()=>S;
${blk}\n${st}
const bad=[];const eq=(a,b,m)=>{if(JSON.stringify(a)!==JSON.stringify(b))bad.push(m+': '+JSON.stringify(a)+' != '+JSON.stringify(b))};
eq(kind('accommodate','acommodate'),'double','double');eq(kind('knife','nife'),'silent','silent');eq(kind('separate','seperate'),'vowel','vowel');
eq(diff('colour','color')[2],['u'],'diff');eq(UKUS.colour,'color','uk pair');eq(homo('there'),['their',"they're"],'homophones');
let w={};sched(w,true);eq([w.iv,w.ez],[1,2.55],'sm2 first');sched(w,false);eq(w.iv,0,'sm2 wrong');
eq(PACKS.mis[1].length,40,'misspelled pack');eq(SENT.length,26,'sentence count');
SENT.forEach(([x,y])=>eq(rx(x).test(y),true,'sentence has word: '+x));
const d=n=>({d:Date.now()-n*DAY});
S=[d(0),d(1),d(2)];eq(streak(),3,'streak');S=[d(1),d(3),d(4)];eq(streak(),3,'streak freeze');S=[d(1),d(4)];eq(streak(),1,'streak break');
eq(syl('accommodate'),'ac-com-mo-da-te','syl');
{const r=wsGrid(['apple','banana','cherry'],12),dirs=[[0,1],[1,0],[1,1],[0,-1],[-1,0],[-1,-1],[1,-1],[-1,1]];
 r.placed.forEach(w=>{let f=false;for(let y=0;y<12;y++)for(let x=0;x<12;x++)for(const [dy,dx] of dirs)if([...w].every((c,k)=>(r.g[y+dy*k]||[])[x+dx*k]===c))f=true;eq(f,true,'wordsearch '+w)});eq(r.placed.length>=2,true,'wordsearch count')}
eq(Object.keys(PACKS).length>=10,true,'packs');eq(PACKS.days[1].length,7,'days');eq(PACKS.months[1].length,12,'months');
eq(DICT.length,12,'dict');eq(PACKS.dict[1].every(x=>x.includes(' ')),true,'dict sentences');
return bad;`;
const bad=new Function(code)();
{const keys=js.match(/const TXT=`([\s\S]*?)`;/)[1].trim().split('\n').map(l=>l.split('|')[0]);
 [...js.match(/function tip\(w,k\)\{([\s\S]*?)\n\}/)[1].matchAll(/'([^']+)'/g)].map(m=>m[1]).filter(x=>/[آ-ی]/.test(x)).forEach(x=>{if(!keys.includes(x))bad.push('tip not translated: '+x)})}
js.match(/const TXT=`([\s\S]*?)`;/)[1].trim().split('\n').forEach((l,i)=>{const p=l.split('|');if(p.length!==4||p.some(x=>x===''))bad.push('i18n line '+(i+1)+': '+l)});
if(bad.length){console.log('FAILED\n'+bad.join('\n'));process.exit(1)}console.log('All tests passed');
