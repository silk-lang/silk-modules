// Adapt already parsed fixture metrics to the Silk TrueType writer. Convert
// the canonical decimal spelling of each JS number to a reduced fraction
// before scaling, so unrepresentable designs never silently round.
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
const metrics=['ascent','descent','lineGap','xHeight','capHeight','subscriptOffset','superscriptOffset'];
const baselines=['alphabetic','ideographic','central','mathematical'];
function fraction(value) {
  if (!Number.isFinite(value)) throw new Error('Expected finite fixture font metric');
  const [digits,exp=0]=String(value).split('e');
  const scale=(digits.split('.')[1]?.length??0)-Number(exp);
  const n=BigInt(digits.replace('.',''))*10n**BigInt(Math.max(-scale,0));
  const d=10n**BigInt(Math.max(scale,0));
  let a=n<0n?-n:n,b=d;
  while (b) [a,b]=[b,a%b];
  return {n:n/a,d:d/a};
}
function design(font) {
  const values={};
  for (const field of ['fontSize',...metrics]) values[field]=fraction(font[field]);
  for (const field of baselines) values['baselines.'+field]=fraction(font.baselines?.[field]);
  if (font.fontSize===0 && Object.values(values).every(v=>!v.n)) return null;
  if (font.fontSize<=0 || font.baselines.alphabetic!==font.ascent) throw new Error('Invalid horizontal font profile');
  const size=values.fontSize;
  const units=metrics.map(field=>{
    const v=values[field];
    const n=15360n*v.n*size.d,d=v.d*size.n;
    if (n%d || n/d < -32768n || n/d > 32767n) throw new Error('Unrepresentable font metric '+field);
    return Number(n/d);
  });
  const canonical={};
  for (const key of Object.keys(values).sort()) {
    const {n,d}=values[key];
    canonical[key]=d===1n?String(n):n+'/'+d;
  }
  const profile=JSON.stringify({generator:'silk-original-ascii-1',metrics:canonical,unitsPerEm:15360});
  const family='SilkFixture_'+createHash('sha256').update(profile).digest('hex').slice(0,24);
  return {family,units};
}
export function fixtureFonts(cli) {
  const cache=new Map();
  return font=>{
    const request=design(font);
    if (!request) return null;
    const {family}=request;
    if (!cache.has(family)) {
      const p=spawnSync(cli,['--fixture-font'],{input:JSON.stringify(request)});
      if (p.error) throw p.error;
      if (p.status!==0) throw new Error('Failed to build '+family+' '+p.stderr);
      cache.set(family,{family,dataUrl:'data:font/ttf;base64,'+p.stdout.toString('base64')});
    }
    return cache.get(family);
  };
}
