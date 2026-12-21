/*
 * Run with node tests/settlement-stress.cjs index.html
 * No browser, storage, server or network. Tests the specified app's
 * actual readBill -> billSummary -> billTotals and mealResult functions.
 * The small form adapter only models already-valid numeric input fields.
 */
'use strict';
const fs=require('node:fs'), vm=require('node:vm'), {createHash}=require('node:crypto');
const html=fs.readFileSync(process.argv[2]||'index.html','utf8').replace(/\r\n/g,'\n');
const hash=createHash('sha256').update(html).digest('hex');
function extract(name,isVar=false) {
  const marker = isVar?'var '+name:'function '+name+'(';
  const start=html.indexOf('\n'+marker)+1;
  if(!start)throw Error('No declaration found for '+name);
  for(let end=html.indexOf('\n',start);end!==-1&&end-start<50000;end=html.indexOf('\n',end+1)){
    const src=html.slice(start,end);
    if(!src.trimEnd().endsWith(isVar?';':'}'))continue;
    try {new vm.Script(src); return src;}catch{}
  }
  throw Error('Could not read '+name);
}
const vars=['billFields','BUDGET_CATS','BUDGET_ITEMS','G_GROUPS','LINE_WHO'];
const fns=['studioInput','readBill','billSummary','wonText','billTotals','num','guestStats','guestRows','guaranteeHeads','mealBase','mealResult','isObj','parseYMD','payFields','budgetRows','budgetLines'];
const result=vm.createContext({}, {codeGeneration:{strings:false,wasm:false}});
const api=vm.runInContext([
  "'use strict';",
  ...vars.map(x=>extract(x,true)),
  ...fns.map(x=>extract(x)),
  `const nodes=Object.create(null);
   const document={getElementById(id){return nodes[id]??=( {validity:{valid:true},innerHTML:'',textContent:''} );}};
   const saveBtn={disabled:true},studio={querySelector(){return saveBtn;}};
   function dis(){return '';}
   let state={};
   const billInputs=billFields.map(([field])=>[field,studioInput('bill-'+field)]);
   const output=document.getElementById('bill-result');
   function runBill(data){
     for(let j=0;j<billInputs.length;j++){
       const [field,input]=billInputs[j],n=data[field];
       input.value=n==null?'':String(n);
       input.valueAsNumber=n==null?NaN:n;
     }
     output.innerHTML=''; saveBtn.disabled=true;
     const actual=readBill();
     if(!actual||saveBtn.disabled||!output.innerHTML)throw Error('Valid input was rejected: '+output.textContent);
     return {display:output.innerHTML,totals:billTotals(actual)};
   }
   function runMeal(data,v){
     state=data;
     for(const key of ['heads','unit','rate','extra'])studioInput(key).value=String(v[key]);
     const out=document.getElementById('meal-result');out.innerHTML='';
     mealResult();
     return {display:out.innerHTML,guests:guestStats(guestRows())};
   }
   ({runBill,runMeal})`
].join('\n'),result);
const c={guarantee:{under:0,equal:0,above:0}, balance:{overpaid:0,settled:0,remaining:0},invoice:{omitted:0,match:0,lower:0,higher:0},child:{none:0,free:0,paid:0},meal:{below:0,equal:0,above:0,halfRound:0}};
const minimums=[0,50,60,70,80,90,100,120,130,150,170,180,200,220,230,250,270,300,350,400];
const fields=['charged','food','total','balance','diff'];
let seed=20261221;
const pick=n=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return Math.floor(seed*n/4294967296);};
let errors=0,tests=0,meals=0;const examples=[];
const fail=(v,r,a)=>{errors++;if(examples.length<3)examples.push({v,expected:r,actual:a});};
const amount=n=>Math.abs(n).toLocaleString('ko-KR')+'원';
// Independent ledger uses BigInt amounts, a separate guarantee shortfall
// entry and a positive receivable. None of the application's outputs feed it.
function ledger(v){
 const missing=v.minimum>v.adult?v.minimum-v.adult:0;
 const tickets=BigInt(v.price)*BigInt(v.adult)+BigInt(v.childPrice)*BigInt(v.child);
 const shortfall=BigInt(missing)*BigInt(v.price);
 const food=tickets+shortfall;
 const fixed=BigInt(v.other)+BigInt(v.rent)+BigInt(v.fees);
 const balance=fixed-BigInt(v.paid)+food;
 const payable=balance>0n?balance:0n;
 return {charged:v.adult+missing,food:Number(food),total:Number(fixed+food),balance:Number(balance),diff:v.invoice===null?null:Number(BigInt(v.invoice)-payable)};
}
const started=Date.now();
for(const minimum of minimums)for(let offset=-40;offset<60;offset++)for(let child=0;child<20;child++)for(let price=50000;price<=170000;price+=5000){
  // (minimum, adult, child, price) is unique by construction:
  // 20 guarantee levels x 100 adult counts x 20 child counts x 25 adult rates.
  const adult=minimum===0?offset+75:minimum+offset;
  const childPrice=child===0?null:[0,15000,25000,35000,Math.floor(price/2)][pick(5)];
  const v={minimum,adult,child,price,childPrice:childPrice??0,
    rent:pick(61)*100000,fees:pick(71)*50000,other:pick(31)*20000,paid:0,invoice:null};
  const base=ledger(v).total;
  v.paid=[0,100000,500000,1000000,2000000,Math.floor(base/20000)*10000,base,base+10000*(1+pick(50))][pick(8)];
  const due=base>v.paid?base-v.paid:0;
  v.invoice=[null,due,due,due+5000*(1+pick(10)),Math.max(0,due-5000*(1+pick(10)))][pick(5)];
  const expected=ledger(v);
  if(child===0)v.childPrice=null;  // optional field when no child attends
  const a=api.runBill(v);
  tests++;
  c.guarantee[adult<minimum?'under':adult===minimum?'equal':'above']++;
  c.balance[expected.balance<0?'overpaid':expected.balance===0?'settled':'remaining']++;
  c.invoice[expected.diff===null?'omitted':expected.diff===0?'match':expected.diff<0?'lower':'higher']++;
  c.child[!child?'none':!childPrice?'free':'paid']++;
  const b=expected.balance,d=expected.diff;
  if(fields.some(k=>a.totals[k]!==expected[k]) ||
     !a.display.includes((b<0?'초과 납부액 ':'결제할 잔액 ')+amount(b)) ||
     (d===null ? a.display.includes('bill-diff') : !a.display.includes(d===0?'청구 잔액과 일치해요.':amount(d)+(d>0?' 더 많아요.':' 더 적어요.')))){
    fail(v,expected,a);
  }
  // One rotating case per 100-scenario block also exercises the actual integrated guest list,
  // budget and meal renderer, including companions and deleted/gift-only rows.
  if((tests-1)%100===Math.floor((tests-1)/100)%100){
    const rate=meals%5===0?50:pick(101), extra=pick(11), guests={};
    let yes=0,no=0,unknown=0;
    for(let j=0,N=15+pick(125);j<N;j++){
      const count=pick(4)+1,attend=['yes','yes','no',''][pick(4)];
      const deleted=j===1||pick(100)<2,giftOnly=j===2||pick(100)<9;
      guests['g'+j]={name:'Guest'+j,side:pick(2)?'bride':'groom',count,attend,deleted,giftOnly,group:'친구'};
      if(deleted||giftOnly)continue;
      if(attend==='yes')yes+=count;else if(attend==='no')no+=count;else unknown+=count;
    }
    const people=yes+Math.floor((unknown*rate+50)/100)+extra;
    if(unknown*rate%100===50)c.meal.halfRound++;
    const heads=meals%4===0?people:minimum;
    const pay=people<heads?heads:people, cost=pay*price,delta=cost-minimum*price;
    const vMeal={heads,unit:price,rate,extra};
    const aMeal=api.runMeal({guests,budget:{items:{b02:{heads:minimum,unit:price}}}},vMeal);
    const display=aMeal.display.replace(/<[^>]+>/g,' ').replace(/\s+/g,' ');
    const g=aMeal.guests;
    if(g.yes!==yes||g.no!==no||g.unknown!==unknown||g.people!==yes+no+unknown||
       !display.includes('예상 참석 '+people+'명')||!display.includes('결제 기준 '+pay+'명')||
       !display.includes(' '+amount(cost)+' ')||!display.trim().endsWith(' '+(delta<0?'-':delta>0?'+':'')+amount(delta))){
      fail(vMeal,{yes,no,unknown,people,pay,cost,delta},aMeal);
    }
    c.meal[people<heads?'below':people>heads?'above':'equal']++;
    meals++;
  }
}
console.log(JSON.stringify({sha256:hash,seed:20261221,settlementCases:tests,mealSubchecks:meals,discrepancies:errors,counters:c,examples,ms:Date.now()-started},null,2));
if(errors||tests!==1000000||meals!==10000)process.exitCode=1;
