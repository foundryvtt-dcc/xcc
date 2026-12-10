/* eslint-disable import/no-absolute-path */
/**
 * The class part of a save is the imported save minus the ability modifier.
 * The modifier comes from the system's clamped lookup: a bare table read gave
 * no modifier for a score past the table's end, and the class bonus came out
 * as NaN.
 */
import { expect, test } from 'vitest'
import '/systems/dcc/module/__mocks__/foundry.js'

import parsePCs from '../xcc-pc-parser.js'

test('a save class bonus is a number for an ability score above 24', () => {
  const [pc] = parsePCs(JSON.stringify({ agilityScore: '25', saveReflex: '7', staminaScore: '13', saveFort: '2' }))
  expect(pc['saves.ref.classBonus']).toBe(1)
  expect(pc['saves.frt.classBonus']).toBe(1)
})
