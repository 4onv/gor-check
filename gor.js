'use strict';
const GorCheck = (() => {
  const header='id,units,rate_basis,rate,water_pct,ratio_basis,ratio,gas';
  const scale=1000000n, hundred=100n*scale;
  const abs=n=>n<0n?-n:n;
  function read(value,name){
    const s=String(value).trim();
    if(!/^\d{1,12}(?:\.\d{1,6})?$/.test(s))
      throw Error(name+' needs a nonnegative plain decimal with up to 12 integer and 6 fractional digits.');
    const [whole,part='']=s.split('.');
    return BigInt(whole+part.padEnd(6,'0'));
  }
  // Round only for output, to 12 fractional digits. Preserve nonzero tiny readings.
  function fmt(n,d=scale){
    const sign=n<0n?'-':'';
    n=abs(n);
    if(n===0n)return '0';
    let digits=12,factor=10n**12n;
    while(n*factor<d){factor*=10n;digits++}
    const s=((n*factor+d/2n)/d).toString().padStart(digits+1,'0');
    return sign+s.slice(0,-digits)+('.'+s.slice(-digits)).replace(/0+$/,'').replace(/\.$/,'');
  }
  function audit(text,tolerance='1'){
    const pct=read(tolerance,'Tolerance');
    if(pct>hundred)throw Error('Tolerance cannot exceed 100%.');
    if(typeof text!=='string'||text.length>250000)throw Error('Use a table up to 250 kB.');
    const lines=text.replace(/^\uFEFF/,'').replace(/\r?\n$/,'').split(/\r?\n/);
    const sep=lines[0].includes('\t')?'\t':',';
    const fields=s=>s.split(sep).map(f=>f.trim());
    const h=fields(lines.shift());
    if(h.length!==8||h.join(',')!==header)throw Error('Expected header '+header);
    if(lines.length<1||lines.length>2000)throw Error('Supply 1 to 2,000 records.');
    const ids=new Map();
    const rows=lines.map((line,i)=>{
      const f=fields(line),row=i+2,where='Row '+row+' ';
      if(f.length!==8)throw Error(where+'needs eight fields. Keep the final separator if gas is unknown.');
      const [id,units,rateBasis,, ,ratioBasis]=f;
      if(!/^[A-Za-z0-9][A-Za-z0-9_. ()-]{0,47}$/.test(id))throw Error(where+'needs a plain record ID.');
      if(ids.has(id))throw Error(where+'duplicates the ID at row '+ids.get(id)+'.');
      ids.set(id,row);
      if(!['metric','field'].includes(units))throw Error(where+'units must be metric or field.');
      if(!['OIL','LIQ'].includes(rateBasis))throw Error(where+'rate_basis must be OIL or LIQ.');
      if(!['GOR','GLR'].includes(ratioBasis))throw Error(where+'ratio_basis must be GOR or GLR.');
      const rate=read(f[3],where+'rate'),water=read(f[4],where+'water_pct');
      const ratio=read(f[6],where+'ratio'),gas=f[7]===''?null:read(f[7],where+'gas');
      if(!rate)throw Error(where+'needs a positive oil or liquid rate.');
      if(water>hundred)throw Error(where+'water_pct must be in [0,100].');
      const dry=hundred-water;
      if(!dry&&(rateBasis==='OIL'||ratioBasis==='GOR'))throw Error(where+'at 100% water only LIQ and GLR are defined.');
      // Oil, water and liquid share the exact denominator d. Never divide an intermediate value.
      const divisor=rateBasis==='OIL'?dry:hundred;
      const d=scale*divisor,oil=rate*dry,liquid=rate*hundred;
      const isGOR=ratioBasis==='GOR',denom=isGOR?oil:liquid,other=isGOR?liquid:oil;
      const gasD=d*scale,expected=denom*ratio,alternate=other?other*ratio:null;
      const observed=gas===null?null:gas*d;
      const fits=n=>observed===null||n===null?null:abs(observed-n)*hundred<=n*pct;
      const match=fits(expected),otherMatch=fits(alternate);
      const status=match===null?'missing':match?(otherMatch?'ambiguous':'match'):otherMatch?'other-basis':'mismatch';
      // Test alternative units on the reported gas alone, without rounding or changing status.
      function scaleHint(multiplier,divisor){
        if(status!=='mismatch'||!observed||!expected)return null;
        const within=n=>n!==null&&abs(observed*multiplier-n*divisor)*hundred<=n*divisor*pct;
        const oilFits=within(isGOR?expected:alternate),liquidFits=within(isGOR?alternate:expected);
        return oilFits?(liquidFits?'both':'GOR'):liquidFits?'GLR':null;
      }
      return {row,id,units,rateBasis,rate:fmt(rate),waterPct:fmt(water),ratioBasis,ratio:fmt(ratio),
        oil:fmt(oil,d),water:fmt(liquid-oil,d),liquid:fmt(liquid,d),
        gor:oil?fmt(expected,oil*scale):null,glr:fmt(expected,liquid*scale),
        expected:fmt(expected,gasD),observed:gas===null?null:fmt(gas),
        alternate:alternate===null?null:fmt(alternate,gasD),
        error:observed===null?null:fmt(observed-expected,gasD),
        errorPct:observed===null||expected===0n?null:fmt(100n*(observed-expected),expected),
        match,otherMatch,status,gasTimes1000:scaleHint(1000n,1n),gasDiv1000:scaleHint(1n,1000n)};
    });
    return {schemaVersion:1,tolerancePct:fmt(pct),review:rows.filter(r=>r.status!=='match').length,rows};
  }
  function csv(report){
    const keys=Object.keys(report.rows[0]);
    return [['tolerancePct',...keys].join(','),...report.rows.map(r=>
      [report.tolerancePct,...keys.map(k=>r[k])].join(','))].join('\r\n')+'\r\n';
  }
  return {header,audit,csv};
})();
if(typeof module!=='undefined'&&module.exports){
  module.exports=GorCheck;
  if(require.main===module){
    try{
      const fs=require('node:fs'),args=process.argv.slice(2),csv=args.at(-1)==='--csv';
      if(csv)args.pop();
      if(args.length<1||args.length>2||args.some(a=>a.startsWith('--')))
        throw Error('Usage: node gor.js INPUT [TOLERANCE_PERCENT] [--csv]');
      const info=fs.statSync(args[0]);
      if(!info.isFile()||info.size>250000)throw Error('Use a regular file up to 250 kB.');
      const r=GorCheck.audit(fs.readFileSync(args[0],'utf8'),args[1]);
      process.stdout.write(csv?GorCheck.csv(r):JSON.stringify(r,null,2)+'\n');
      if(r.review)process.exitCode=1;
    }catch(e){console.error(e.message);process.exitCode=2}
  }
}
