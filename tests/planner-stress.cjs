// Offline model of a couple's planning session. Inputs and DOM are stubs, app event handlers and in-memory store are real.
const fs=require('node:fs'),assert=require('node:assert/strict');
const html=fs.readFileSync(process.argv[2]||'index.html','utf8');
const source=html.split('<script>').pop().split('</script>')[0];
const count=Number(process.argv[3])||100000;
const nothing=()=>{},nodes={},events={};
function field(id){
 return nodes[id]??=( {id,value:'',focus:nothing,classList:{toggle:nothing,contains:()=>false,add:nothing,remove:nothing},style:{setProperty:nothing},insertAdjacentHTML:nothing,parentNode:{insertBefore:nothing},after:nothing,querySelectorAll:()=>[],addEventListener:nothing,removeAttribute:nothing,setAttribute:nothing,closest:()=>null,contains:()=>false});
}
const doc={getElementById:field,documentElement:field('html'),querySelectorAll:()=>[],querySelector:s=>s.includes('team-c-')?null:field(s),addEventListener:(k,f)=>(events[k]??=[]).push(f)};
const location={protocol:'file:',hostname:'',hash:'',href:''};
const win={matchMedia:()=>({matches:false,addEventListener:nothing}),location,document:doc,addEventListener:nothing};
const boot=source.slice(source.indexOf("'use strict'"),source.lastIndexOf('\nrender();'));
// Execute the trusted, local app with no DOM repaint or persistence timer.
const app=Function('setInterval','window','document','location','localStorage',boot+
  '\nrender=function(){};scheduleFlush=function(){};Store.ready=true;Store.mode="local";return {get:()=>state,reset:()=>{Store.base=defaultBody();Store.queue={};rebuild();},doGuestAdd,guestRows,guestStats,doQuoteAdd,quoteRows,findMatches,addTeamTask,finishTask,buildTasks,counts};')(nothing,win,doc,location,{getItem:()=>null,setItem:nothing});
const listener=(k,txt)=>{const f=events[k].find(x=>x.toString().includes(txt));assert.ok(f,txt);return f;};
const type=listener('input','input[data-btotal]'),change=listener('change','select[data-gf]'),undo=listener('click','#undoLast');
function act(fn,selector,value,attrs={}){fn({target:{value:String(value),matches:s=>s===selector,getAttribute:k=>attrs[k],setAttribute:nothing,removeAttribute:nothing}});}
const start=Date.now();
for(let i=0;i<count;i++){
 app.reset();
 const group=i%2?'groom':'bride',n=(i%8)+1,guest='하객'+i,won=(500+i%9500)*10000,gift=(i%98+1)*5;
 const values={gName:guest,gCount:n,gSide:group,gGroup:'친구',qName:'홀'+i,qArea:'도시',qHall:(i%1000)*10000+'원',qHeads:50+i%451,qExtra:i%300,qUnit:(50000+i%95000)+'원',teamTitle:'할 일'+i,teamRole:['groom','both','bride'][i%3],teamDate:'2027-03-'+String(1+i%31).padStart(2,'0')};
 for(const k in values)field(k).value=String(values[k]);
 app.doGuestAdd();
 const g=app.guestRows()[0];
 assert.equal(g.name,guest);assert.equal(g.side,group);assert.equal(g.count,n);
 const attrib={'data-id':g.id,'data-gf':'attend'};
 act(change,'select[data-gf]','yes',attrib);assert.equal(app.guestStats(app.guestRows()).yes,n);
 attrib['data-gf']='gift';act(type,'input[data-gf]',gift,attrib);assert.equal(app.guestStats(app.guestRows()).gift,gift);
 act(type,'input[data-btotal]',i%2?won.toLocaleString('ko-KR')+'원':String(won/10000)+'만원');assert.equal(app.get().budget.total,won/10000);
 act(type,'input[data-btotal]',['-15','1.2','3명','12,34'][i%4]);assert.equal(app.get().budget.total,won/10000);
 app.doQuoteAdd();const q=app.quoteRows()[0];
 assert.equal(Math.round(q.total*10000),values.qHeads*(50000+i%95000)+((i%1000)+values.qExtra)*10000);
 app.addTeamTask();const id=Object.keys(app.get().custom)[0];assert.equal(app.get().custom[id].owner,values.teamRole);
 app.finishTask(id);assert.equal(app.get().custom[id].done,true);
 undo({target:{closest:()=>({id:'undoLast',hasAttribute:()=>false})}});assert.equal(app.get().custom[id].done,false);
 const name=i%2?guest:values.teamTitle,hits=app.findMatches(name);
 assert.ok(hits.some(x=>x.name===name&&x.item.id===(i%2?g.id:id)));
}
console.log(JSON.stringify({sessions:count,actionsPerSession:10,actions:count*10,failures:0,ms:Date.now()-start,sha256:require('node:crypto').createHash('sha256').update(html).digest('hex')}));

