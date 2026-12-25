import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import engine from './gor.js';
const {audit,csv,header}=engine;
const read=name=>readFileSync(new URL(name,import.meta.url),'utf8').trim().replaceAll('\r','');
const demo=read('synthetic.csv'),ref=read('reference.csv');
const one=(s,t)=>audit(header+'\n'+s,t).rows[0];

test('standalone examples agree with checked-in data',()=>{
  for(const f of [demo,ref])assert.ok(read('index.html').includes(f));
});
test('NeqSim-Colab 622 four notations represent exactly the same stream',()=>{
  const result=audit(ref,0);
  assert.equal(result.review,0);
  for(const r of result.rows){
    assert.deepEqual([r.oil,r.water,r.liquid,r.expected,r.gor,r.glr],['550','450','1000','110000','200','110']);
    assert.equal(r.status,'match');
  }
});
test('both denominator mistakes have the correct sign and alternative gas rate',()=>{
  const [a,b]=audit(demo).rows;
  assert.equal(a.status,'other-basis');assert.equal(b.status,'other-basis');
  assert.equal(a.alternate,'200000');assert.equal(b.alternate,'60500');
  assert.equal(a.error,'90000');assert.equal(b.error,'-49500');
  assert.equal(a.errorPct,'81.818181818182');assert.equal(b.errorPct,'-45');
});
test('all five outcomes are distinguishable',()=>{
  const result=audit(demo);
  assert.equal(result.review,5);
  assert.deepEqual(result.rows.map(r=>r.status),['other-basis','other-basis','match','mismatch','ambiguous','missing']);
  assert.equal(result.rows[5].observed,null);assert.equal(result.rows[5].match,null);
  assert.equal(result.rows[5].expected,'112000');
});
test('four equivalent inputs at every whole water cut below 100%',()=>{
  for(let wc=0;wc<100;wc++){
    const oil=100-wc,gas=oil*100;
    for(const [base,rate] of [['OIL',oil],['LIQ',100]])for(const [type,value] of [['GOR',100],['GLR',oil]]){
      const r=one(['x','field',base,rate,wc,type,value,gas].join(','),0);
      assert.equal(r.oil,String(oil));assert.equal(r.water,String(wc));assert.equal(r.liquid,'100');
      assert.equal(r.gor,'100');assert.equal(r.glr,String(oil));assert.equal(r.expected,String(gas));
      assert.equal(r.status,wc===0?'ambiguous':'match');
    }
  }
});
test('no premature rounding when reconstructing a repeating liquid volume',()=>{
  const r=one('x,field,OIL,1,70,GLR,3,10',0);
  assert.equal(r.liquid,'3.333333333333');assert.equal(r.expected,'10');assert.equal(r.status,'match');
});
test('exact inclusive limits are relative to each prediction',()=>{
  const row='x,metric,LIQ,100,50,GOR,2,';
  assert.equal(one(row+'101',1).status,'match');assert.equal(one(row+'101.000001',1).status,'mismatch');
  assert.equal(one(row+'198',1).status,'other-basis');assert.equal(one(row+'197.999999',1).status,'mismatch');
  assert.equal(one(row+'130',40).status,'ambiguous');
});
test('zero predicted gas has no relative error or invented denominator',()=>{
  const r=one('x,metric,OIL,500,40,GOR,0,0');
  assert.equal(r.errorPct,null);assert.equal(r.status,'ambiguous');
  assert.equal(one('x,metric,OIL,500,40,GOR,0,0.001').status,'mismatch');
});
test('all-water liquid has no defined oil ratio',()=>{
  const r=one('x,metric,LIQ,10,100,GLR,2,20');
  assert.equal(r.oil,'0');assert.equal(r.gor,null);assert.equal(r.otherMatch,null);
  assert.equal(r.status,'match');
  for(const value of ['OIL,10,100,GLR','LIQ,10,100,GOR'])
    assert.throws(()=>one('x,metric,'+value+',2,20'),/100%/);
});
test('high water cut and small amounts retain nonzero values',()=>{
  const r=one('x,field,LIQ,0.000001,99.999999,GOR,0.000001,0',0);
  assert.equal(r.expected,'0.00000000000000000001');assert.equal(r.status,'mismatch');
  assert.equal(one('x,field,OIL,999999999999,99.999999,GLR,1,').liquid,'99999999999900000000');
});
test('TSV, BOM, CRLF and trailing unknown readings retain line references',()=>{
  const r=audit('\uFEFF'+demo.replaceAll(',','\t').replaceAll('\n','\r\n')+'\r\n');
  assert.deepEqual(r,audit(demo));assert.equal(r.rows.at(-1).row,7);
  const lines=csv(r).trim().split('\r\n').map(s=>s.split(','));
  assert.equal(lines.length,7);assert.ok(lines.every(row=>row.length===lines[0].length));
  assert.equal(lines.at(-1)[lines[0].indexOf('observed')],'');
});
test('reject invalid inputs and duplicate or misleading labels',()=>{
  const row='x,metric,LIQ,100,45,GOR,1,0';
  for(const [i,v] of [[0,'=x'],[1,'SI'],[2,'WATER'],[3,'0'],[4,'100.1'],[5,'gas'],[6,'-1'],[7,'1e6'],[7,'0.0000001']]){
    const fields=row.split(',');fields[i]=v;assert.throws(()=>one(fields.join(',')),/Row 2/);
  }
  for(const raw of [header,header+'\n'+row+'\n'+row,'x'.repeat(250001),demo.slice(0,-1),'a,b'])
    assert.throws(()=>audit(raw));
  for(const t of ['','101','-1','1e1'])assert.throws(()=>audit(demo,t));
});
test('CLI exits with clean, review and invalid statuses',()=>{
  const run=(...args)=>spawnSync(process.execPath,['gor.js',...args],{cwd:new URL('.',import.meta.url),encoding:'utf8'});
  const review=run('synthetic.csv');
  assert.equal(review.status,1);assert.deepEqual(JSON.parse(review.stdout),audit(demo));
  const ok=run('reference.csv','0','--csv');assert.equal(ok.status,0);
  assert.equal(ok.stdout.replaceAll('\r',''),csv(audit(ref,0)).replaceAll('\r',''));
  const bad=run('reference.csv','-2');assert.equal(bad.status,2);assert.equal(bad.stdout,'');
});

test('scale hints keep review outcomes intact and identify both possible denominators',()=>{
  const input=read('scale.csv');
  assert.ok(read('index.html').includes(input));
  const r=audit(input,0);
  assert.equal(r.review,4);
  assert.deepEqual(r.rows.map(x=>[x.gasTimes1000,x.gasDiv1000]),[['GOR',null],[null,'GOR'],['GLR',null],['both',null]]);
  assert.ok(r.rows.every(x=>x.status==='mismatch'));
  assert.equal(r.rows[0].observed,'150');
  assert.match(csv(r),/gasTimes1000,gasDiv1000/);
});
test('scale checks use the exact tolerance edge in either direction',()=>{
  const row=g=>one('x,metric,LIQ,100,50,GLR,10,'+g,1);
  assert.equal(row('1.01').gasTimes1000,'GLR');
  assert.equal(row('1.010001').gasTimes1000,null);
  assert.equal(row('495000').gasDiv1000,'GOR');
  assert.equal(row('494999.999999').gasDiv1000,null);
});
test('missing, zero, already matching or alternate matches never get a scale hint',()=>{
  for(const gas of ['',0,500,1000]){
    const r=one('x,field,OIL,50,50,GOR,10,'+gas,0);
    assert.deepEqual([r.gasTimes1000,r.gasDiv1000],[null,null]);
  }
  assert.equal(one('x,metric,LIQ,100,100,GLR,10,1',0).gasTimes1000,'GLR');
  assert.equal(one('x,metric,LIQ,100,0,GLR,0,1',0).gasDiv1000,null);
});
