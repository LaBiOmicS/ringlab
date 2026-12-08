import { describe, expect, it } from 'vitest';
import { ALL_NAME_PREFIXES, detectModel } from './ring-models';

describe('detectModel', () => {
  it.each([
    ['R02_4101', 'R02'],
    ['R03_ABCD', 'R03'],
    ['R06_0001', 'R06'],
    ['R08_5703', 'R08'],
    ['R09_2384', 'R09'],
    ['R10_1A2B', 'R10'],
    ['R11C_FFFF', 'R11'],
    ['R11_0A0B', 'R11'],
    ['R12_9999', 'R12'],
    ['COLMI Ring 2 Pro', 'RING2PRO'],
  ])('identifica %s como %s', (name, id) => {
    expect(detectModel(name)?.id).toBe(id);
  });

  it.each(['R10M_FCF4', 'R10M FCF4', 'R99', 'SMART_RING', '', 'Fone XYZ'])(
    'não identifica %j como Colmi QRing',
    (name) => {
      expect(detectModel(name)).toBeNull();
    },
  );

  it('aceita nome nulo', () => {
    expect(detectModel(undefined)).toBeNull();
    expect(detectModel(null)).toBeNull();
  });

  it('o filtro do seletor não deixa passar o R10M', () => {
    expect(ALL_NAME_PREFIXES.some((p) => 'R10M_FCF4'.startsWith(p))).toBe(false);
  });
});
