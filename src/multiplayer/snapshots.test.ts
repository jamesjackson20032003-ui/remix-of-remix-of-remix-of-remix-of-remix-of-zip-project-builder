import { describe, expect, it } from 'vitest';
import type { GameState } from '@/game/state';
import { SnapshotReader, SnapshotWriter, playerLabel } from './snapshots';
import { decode, encode } from './codec';

const game = () => ({ owner: new Int16Array(1000), tick: 0, empires: [{ id: 0, name: 'France' }] }) as unknown as GameState;
describe('authoritative multiplayer snapshots', () => {
  it('sends only changed unit fields and keeps routes out of movement deltas', () => {
    const s = { tick: 0, tokens: { divisions: [{ id: 1, cell: 4, route: { cells: [4, 5, 6], cursor: 0 } }] } } as unknown as GameState;
    const writer = new SnapshotWriter(), reader = new SnapshotReader();
    reader.apply(decode(encode(writer.next(s))));
    const unit = s.tokens?.divisions[0]; if (!unit?.route) throw new Error('Missing unit');
    unit.cell = 5; unit.route.cursor = 1;
    const delta = decode<ReturnType<SnapshotWriter['next']>>(encode(writer.next(s)));
    const data = delta.state['tokens'] as Record<string, unknown>;
    const divisions = data['divisions'] as { entries: Record<string, Record<string, unknown>> };
    expect(divisions.entries['0']).toEqual({ cell: 5, route: { cursor: 1 } });
    expect(reader.apply(delta)?.['tokens']).toEqual(s.tokens);
    expect(writer.next(s).state['tokens']).toBeUndefined();
  });
  it('preserves removals, replacement routes, new units and full recovery over the wire', () => {
    const s = { tokens: { divisions: [{ id: 1, route: { cells: [1, 2, 3], cursor: 0 } }, { id: 2 }] } } as unknown as GameState;
    const writer = new SnapshotWriter(), reader = new SnapshotReader();
    const apply = (full = false) => reader.apply(decode(encode(writer.next(s, full))));
    apply();
    const tokens = s.tokens; if (!tokens) throw new Error('Missing units');
    tokens.divisions.shift();
    expect(apply()?.['tokens']).toEqual(tokens);
    const unit = tokens.divisions[0]; if (!unit) throw new Error('Missing unit');
    unit.route = { cells: [7, 8], cursor: 0, goal: 8, tick: 1 };
    tokens.divisions.push({ ...unit, id: 3 });
    expect(apply()?.['tokens']).toEqual(tokens);
    delete unit.route;
    expect(apply()?.['tokens']).toEqual(tokens);
    unit.route = { cells: [9], cursor: 0, goal: 9, tick: 2 };
    apply();
    unit.route = undefined;
    const cleared = apply()?.['tokens'] as typeof tokens;
    expect(cleared.divisions[0]?.route).toBeUndefined();
    expect(apply(true)?.['tokens']).toEqual(tokens);
  });
  it('more than halves compressed movement traffic for a large routed army', () => {
    const divisions = Array.from({ length: 500 }, (_, id) => ({
      id, cell: id * 101, strength: 1000, readiness: 1,
      route: { cells: Array.from({ length: 100 }, (_, step) => id * 101 + step), cursor: 0 },
    }));
    const s = { tick: 0, tokens: { divisions } } as unknown as GameState;
    const writer = new SnapshotWriter(); writer.next(s);
    for (const d of divisions) { d.cell++; d.route.cursor++; }
    const delta = writer.next(s);
    const oldShape = { ...delta, state: { tick: 0, tokens: { divisions } } };
    expect(encode(delta).length).toBeLessThan(encode(oldShape).length / 2);
  });
  it('sends only changed grid cells and keeps authoritative country names', () => {
    const s = game(), writer = new SnapshotWriter(), reader = new SnapshotReader();
    reader.apply(writer.next(s));
    s.owner[23] = 7; s.tick = 1; s.empires[0] = { ...s.empires[0], name: 'Host realm' } as GameState['empires'][number];
    const delta = writer.next(s), result = reader.apply(delta);
    expect(delta.state['owner']).toBeUndefined();
    expect(delta.patches['owner']?.indices).toEqual(new Uint32Array([23]));
    expect((result?.['owner'] as Int16Array)[23]).toBe(7);
    expect(result?.['empires']).toEqual(s.empires);
  });
  it('rejects missing or stale frames and recovers from a full snapshot', () => {
    const s = game(), writer = new SnapshotWriter(), reader = new SnapshotReader();
    const first = writer.next(s); reader.apply(first);
    s.owner[0] = 3; writer.next(s);
    s.owner[1] = 4;
    expect(reader.apply(writer.next(s))).toBeNull();
    const recovered = reader.apply(writer.next(s, true));
    expect((recovered?.['owner'] as Int16Array).slice(0, 2)).toEqual(new Int16Array([3, 4]));
    expect(reader.apply(first)).toBeNull();
  });
  it('leaves unchanged grids out of deltas', () => {
    const s = game(), writer = new SnapshotWriter(); writer.next(s);
    const delta = writer.next(s);
    expect(delta.state['owner']).toBeUndefined(); expect(delta.patches).toEqual({});
  });
  it('patches nested simulation grids without resending them to every guest', () => {
    const s = game(), writer = new SnapshotWriter(), reader = new SnapshotReader();
    s.flow = { border: new Int32Array(1000), count: 0, target: null } as GameState['flow'];
    reader.apply(writer.next(s));
    s.flow.border[42] = 19; s.flow.count = 1;
    const packet = writer.next(s), state = reader.apply(packet);
    expect((packet.state['flow'] as Record<string, unknown>)['border']).toBeUndefined();
    expect(packet.patches['flow.border']?.indices).toEqual(new Uint32Array([42]));
    expect((state?.['flow'] as GameState['flow']).border[42]).toBe(19);
    expect((state?.['flow'] as GameState['flow']).count).toBe(1);
  });
  it('resolves human ownership by stable country ID without changing AI names', () => {
    const players = [{ country_id: 2, name: 'Bob' }];
    expect(playerLabel('France', 2, players)).toBe('France · Bob');
    expect(playerLabel('England', 0, players)).toBe('England');
  });
  it('snaps a lagging reader forward on a lightweight keyframe without terrain', () => {
    const s = game(), writer = new SnapshotWriter(), reader = new SnapshotReader();
    reader.apply(writer.next(s));
    s.tick = 10; s.owner[5] = 2; writer.next(s);
    s.tick = 20; s.owner[6] = 3; writer.next(s);
    s.tick = 30; s.owner[7] = 4;
    const keyframe = writer.next(s, true);
    expect(keyframe.base).toBe(0);
    expect(keyframe.terrain).toBeUndefined();
    const snapped = reader.apply(keyframe);
    expect(snapped?.['tick']).toBe(30);
    expect((snapped?.['owner'] as Int16Array).slice(5, 8)).toEqual(new Int16Array([2, 3, 4]));
  });
});
describe('solo population snapshots', () => {
  it('patches live population grids only when explicitly enabled', () => {
    const s = game();
    s.demography = { biome: new Uint8Array(1000), people: new Float64Array(1000), baseline: new Float64Array(1000), revision: 0 };
    const writer = new SnapshotWriter(true), reader = new SnapshotReader();
    reader.apply(writer.next(s));
    s.demography.people[42] = 125;
    s.demography.revision = 1;
    const delta = writer.next(s), result = reader.apply(delta);
    expect(delta.patches['demography.people']?.indices).toEqual(new Uint32Array([42]));
    expect((result?.['demography'] as GameState['demography'])?.people[42]).toBe(125);
    s.demography.people[44] = 150;
    const skipped = writer.next(s, false, false);
    expect(skipped.state['demography']).toBeUndefined();
    reader.apply(skipped);
    const batched = writer.next(s, false, true);
    expect(batched.patches['demography.people']?.indices).toEqual(new Uint32Array([44]));
    const network = new SnapshotWriter(); network.next(s);
    s.demography.people[43] = 250;
    expect(network.next(s).state['demography']).toBeUndefined();
  });
});
describe('fast grid comparison', () => {
  it('refreshes cached views after a grid replacement and preserves earlier patch buffers', () => {
    const s = game(), writer = new SnapshotWriter();
    writer.next(s);
    s.owner[3] = 7;
    const first = writer.next(s);
    s.owner = s.owner.slice(); s.owner[4] = 9;
    const second = writer.next(s);
    expect(Array.from(first.patches['owner']?.indices ?? [])).toEqual([3]);
    expect(Array.from(first.patches['owner']?.values ?? [])).toEqual([7]);
    expect(Array.from(second.patches['owner']?.indices ?? [])).toEqual([4]);
    expect(Array.from(second.patches['owner']?.values ?? [])).toEqual([9]);
  });
  const kinds = [Uint8Array, Int16Array, Int32Array, Float32Array, Float64Array] as const;
  for (const Kind of kinds) it(`finds exactly the changed cells in a ${Kind.name}, including odd lengths`, () => {
    const s = { grid: new Kind(1003), tick: 0 } as unknown as GameState, grid = (s as unknown as { grid: InstanceType<typeof Kind> }).grid;
    const writer = new SnapshotWriter(), reader = new SnapshotReader();
    reader.apply(writer.next(s));
    for (const i of [0, 1, 2, 5, 500, 1001, 1002]) grid[i] = i + 0.5;
    const delta = writer.next(s);
    expect(Array.from(delta.patches['grid']?.indices ?? [])).toEqual(Kind === Float32Array || Kind === Float64Array ? [0, 1, 2, 5, 500, 1001, 1002] : [1, 2, 5, 500, 1001, 1002]);
    const mirror = reader.apply(delta)?.['grid'] as InstanceType<typeof Kind>;
    expect(Array.from(mirror)).toEqual(Array.from(grid));
    // Nothing changed since: the next update carries no grid data at all.
    const quiet = writer.next(s);
    expect(quiet.patches['grid']).toBeUndefined();
    expect(quiet.state['grid']).toBeUndefined();
  });
  it('sends the whole grid once most of it changed, and the mirror still matches', () => {
    const s = { grid: new Int16Array(1000), tick: 0 } as unknown as GameState, grid = (s as unknown as { grid: Int16Array }).grid;
    const writer = new SnapshotWriter(), reader = new SnapshotReader();
    reader.apply(writer.next(s));
    grid.fill(7);
    const delta = writer.next(s);
    expect(delta.patches['grid']).toBeUndefined();
    expect(Array.from(reader.apply(delta)?.['grid'] as Int16Array)).toEqual(Array.from(grid));
    grid[10] = 9;
    expect(Array.from(writer.next(s).patches['grid']?.indices ?? [])).toEqual([10]);
  });
});
