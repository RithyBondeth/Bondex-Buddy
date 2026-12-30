import { describe, expect, it, vi } from 'vitest';
import { PetActionController } from './pet-actions';
import { ABILITY_MS, TRICK_MS } from '../../website/shared/abilities';

describe('stationary pet interaction controller', () => {
  it('detects approach perks, smooth gaze tracking, and petting bliss without clicking', () => {
    const onBliss = vi.fn();
    const ctrl = new PetActionController(onBliss);

    // Approach from nearby triggers a greeting perk and smooth gaze toward cursor.
    ctrl.setPointer({ x: 0.75, y: -0.25, inside: false, near: true }, 5000);
    const approached = ctrl.step(5016, {
      companion: 'moon',
      mood: 'Idle',
      elapsedMs: 1000,
      roaming: false,
      reduced: false,
    });
    expect(approached.perkAge).toBe(16);
    expect(approached.gazeX).toBeGreaterThan(0);
    expect(approached.proximity).toBeGreaterThan(0);

    // Gentle back-and-forth rubbing over the pet builds petting bliss and fires onBliss.
    let t = 5100;
    for (let i = 0; i < 8; i++) {
      const x = i % 2 === 0 ? -0.35 : 0.35;
      t += 110;
      ctrl.setPointer({ x, y: 0, inside: true, near: true }, t);
      ctrl.step(t, {
        companion: 'moon',
        mood: 'Idle',
        elapsedMs: 1000,
        roaming: false,
        reduced: false,
      });
    }
    const petted = ctrl.step(t + 16, {
      companion: 'moon',
      mood: 'Idle',
      elapsedMs: 1000,
      roaming: false,
      reduced: false,
    });
    expect(onBliss).toHaveBeenCalledTimes(1);
    expect(petted.petting).toBeGreaterThan(0.5);
    expect(petted.happy).toBeGreaterThan(0.3);
    expect(petted.blissAge).toBeLessThan(1200);
  });

  it('triggers fast-swipe reflex and drag-release landing squash', () => {
    const ctrl = new PetActionController();
    ctrl.setPointer({ x: -0.8, y: 0, inside: true, near: true }, 4000);
    ctrl.setPointer({ x: 0.8, y: 0, inside: true, near: true }, 4025);
    const startled = ctrl.step(4040, {
      companion: 'spider-man',
      mood: 'Idle',
      elapsedMs: 500,
      roaming: false,
      reduced: false,
    });
    expect(startled.startleAge).toBeLessThan(100);
    expect(startled.lift).toBeGreaterThan(0);

    ctrl.setDragging(true, 6000, 8);
    const held = ctrl.step(6080, {
      companion: 'spider-man',
      mood: 'Idle',
      elapsedMs: 500,
      roaming: false,
      reduced: false,
    });
    expect(held.dragging).toBe(true);
    expect(held.dragTilt).toBeGreaterThan(0);

    ctrl.setDragging(false, 6200);
    const landed = ctrl.step(6260, {
      companion: 'spider-man',
      mood: 'Idle',
      elapsedMs: 500,
      roaming: false,
      reduced: false,
    });
    expect(landed.dragging).toBe(false);
    expect(landed.landingAge).toBe(60);
    expect(landed.squish).toBeLessThan(1);
  });

  it('plays manual tricks, manual abilities, and autonomous idle routines cleanly', () => {
    const ctrl = new PetActionController();
    ctrl.triggerTrick(1000);
    const trick = ctrl.step(1400, {
      companion: 'iron-man',
      mood: 'Working',
      elapsedMs: 100,
      roaming: false,
      reduced: false,
    });
    expect(trick.trickT).toBeCloseTo(400 / TRICK_MS, 3);
    expect(trick.abilityT).toBeNull();
    expect(trick.statusLabel).toBe('Hover scan');

    // Manual ability overrides an ongoing trick cleanly.
    ctrl.triggerAbility(1500);
    const ability = ctrl.step(1900, {
      companion: 'iron-man',
      mood: 'Working',
      elapsedMs: 100,
      roaming: false,
      reduced: false,
    });
    expect(ability.abilityT).toBeCloseTo(400 / ABILITY_MS, 3);
    expect(ability.trickT).toBeNull();
    expect(ability.statusLabel).toBe('Repulsor flight');

    // Autonomous stationary tricks and abilities fire while parked in Idle.
    const fresh = new PetActionController();
    const autoTrick = fresh.step(100, {
      companion: 'blue-jelly',
      mood: 'Idle',
      elapsedMs: 6200,
      roaming: false,
      reduced: false,
    });
    expect(autoTrick.trickT).not.toBeNull();
    const autoAbility = fresh.step(200, {
      companion: 'blue-jelly',
      mood: 'Idle',
      elapsedMs: 18600,
      roaming: false,
      reduced: false,
    });
    expect(autoAbility.abilityT).not.toBeNull();
  });

  it('stays completely still and neutral under reduced motion', () => {
    const ctrl = new PetActionController();
    ctrl.setPointer({ x: 1, y: 1, inside: true, near: true }, 1000);
    ctrl.triggerAbility(1000);
    ctrl.triggerHeadPat(1000);
    const frame = ctrl.step(1100, {
      companion: 'ember',
      mood: 'Idle',
      elapsedMs: 18600,
      roaming: false,
      reduced: true,
    });
    expect(frame.gazeX).toBe(0);
    expect(frame.petting).toBe(0);
    expect(frame.squish).toBe(1);
    expect(frame.lift).toBe(0);
    expect(frame.abilityT).toBeNull();
    expect(frame.trickT).toBeNull();
  });
});
