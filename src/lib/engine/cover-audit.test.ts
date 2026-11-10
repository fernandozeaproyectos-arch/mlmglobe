import { expect,it } from 'vitest';
import { simpleBackground } from './cover-audit';
it('flags a solid fill and a smooth linear gradient',()=>{
 const data=new Uint8Array(160*120*3).fill(90);expect(simpleBackground(data,160,120,3)).toBe(true);
 for(let y=0;y<120;y++)for(let x=0;x<160;x++)for(let c=0;c<3;c++)data[(y*160+x)*3+c]=20+y;
 expect(simpleBackground(data,160,120,3)).toBe(true);
});
it('does not flag textured image detail as a flat background',()=>{
 const data=Uint8Array.from({length:160*120*3},(_,i)=>(i*71+Math.floor(i/13)*97)%256);
 expect(simpleBackground(data,160,120,3)).toBe(false);
});
