/* eslint-disable import/no-absolute-path */
/* global game */
/**
 * The Athlete's Luck bonus and training die, and the Half-Elf's charisma die,
 * go to the system's `rollAbilityCheck` as per-roll modifiers. They used to be
 * written into `CONFIG.DCC` and the actor's action die around the call, which
 * the system's ability checks do not read.
 */
import { expect, test, vi } from 'vitest'
import '/systems/dcc/module/__mocks__/foundry.js'

import XCCActorSheetAthlete from '../xcc-actor-sheet-athlete.js'

function rollFor (ability, { luckMod = 2, shiftKey = false } = {}) {
  const sheet = {
    actor: {
      rollAbilityCheck: vi.fn(),
      system: { abilities: { lck: { mod: luckMod } }, class: { trainingDie: 'd5' } }
    }
  }
  const target = { parentElement: { dataset: { ability } }, htmlFor: `system.abilities.${ability}.value` }
  XCCActorSheetAthlete.rollAbilityCheck.call(sheet, { shiftKey }, target)
  return sheet.actor.rollAbilityCheck.mock.calls[0][1]
}

test('athlete Strength check carries the Luck modifier and, on SHIFT, the training die', () => {
  const luck = { label: game.i18n.localize('DCC.AbilityLck'), value: 2 }
  expect(rollFor('str').modifiers).toEqual([luck])
  expect(rollFor('str', { shiftKey: true }).modifiers).toEqual([
    luck,
    { label: game.i18n.localize('XCC.Athlete.TrainingDie'), dice: '1d5' }
  ])
})

test('no modifiers without a positive Luck modifier, or on other abilities', () => {
  expect(rollFor('agl', { luckMod: -1 }).modifiers).toBeUndefined()
  expect(rollFor('per').modifiers).toBeUndefined()
})
