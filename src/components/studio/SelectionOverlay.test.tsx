import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { SelectionOverlay } from './SelectionOverlay';
import type { CustomMapData } from '@/game/customMap';

afterEach(() => { cleanup(); vi.restoreAllMocks(); });
const map = (): CustomMapData => ({version:1,id:'test',name:'Test',updated:1,w:30,h:30,cells:new Int16Array(900).fill(0),countries:[{name:'A',color:'#ff0000',aggression:.5}],startDate:'2026-01-01',winShare:.7});
const pointer = (el: Element, type: string, x: number, y: number) => fireEvent(el,new MouseEvent(type,{bubbles:true,button:0,clientX:x,clientY:y}));
function setup() {
  vi.spyOn(HTMLCanvasElement.prototype,'getContext').mockReturnValue({clearRect:vi.fn(),fillRect:vi.fn()} as unknown as CanvasRenderingContext2D);
  let navigating = false;
  const commit=vi.fn(), hint=vi.fn();
  render(<SelectionOverlay map={map()} tool="select" view={{x:0,y:0,k:1}} isNavigating={()=>navigating} onCommit={commit} onHint={hint}/>);
  return {surface:screen.getByLabelText('Map selection surface'),commit,hint,navigate:()=>{navigating=true;},stop:()=>{navigating=false;}};
}
it('does not create a marquee while navigation owns the gesture',()=>{
  const s=setup();s.navigate();pointer(s.surface,'pointerdown',4,4);pointer(s.surface,'pointermove',15,15);pointer(s.surface,'pointerup',15,15);
  expect(screen.queryByRole('button',{name:'Apply selection'})).not.toBeInTheDocument();expect(s.hint).not.toHaveBeenCalled();
});
it('abandons an unfinished marquee when a second finger starts navigation',()=>{
  const s=setup();pointer(s.surface,'pointerdown',4,4);pointer(s.surface,'pointermove',10,10);s.navigate();pointer(s.surface,'pointerdown',15,15);s.stop();pointer(s.surface,'pointerup',15,15);
  expect(screen.queryByRole('button',{name:'Apply selection'})).not.toBeInTheDocument();expect(s.hint).not.toHaveBeenCalled();
});
it('keeps an existing selection through navigation and applies its original transform',()=>{
  const s=setup();pointer(s.surface,'pointerdown',4,4);pointer(s.surface,'pointerup',10,10);
  s.navigate();pointer(s.surface,'pointerdown',15,15);pointer(s.surface,'pointermove',20,20);s.stop();pointer(s.surface,'pointerup',20,20);
  fireEvent.click(screen.getByRole('button',{name:'Apply selection'}));
  expect(s.commit).toHaveBeenCalledTimes(1);expect(s.commit.mock.calls[0]?.[1]).toMatchObject({x:7.5,y:7.5,width:7,height:7,angle:0});
});