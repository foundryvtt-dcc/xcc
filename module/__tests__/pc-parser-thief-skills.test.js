/* eslint-disable import/no-absolute-path */
/**
 * Purple Sorcerer prints "Skill: TOTAL (MOD)" with MOD already in TOTAL. The
 * skill roll adds the ability modifier and check penalty itself, so the import
 * has to leave them out or they count twice.
 */
import { expect, test } from 'vitest'
import '/systems/dcc/module/__mocks__/foundry.js'

import parsePCs from '../xcc-pc-parser.js'

test('imported thief skills leave out what the skill roll adds itself', () => {
  // Table bonuses +3 sneak, +1 hide, +3 climb, +0 poison. Printed totals
  // add Agility +2, check penalty -1 and a +1 augur.
  const [pc] = parsePCs(`Neutral Thief (1st level)
Agility: 16 (+2)
AC: (14) (Leather (+2) Check penalty (-1) Fumble die (d8))
Lucky sign: Born under the loom (Skill checks) (+1)
Thief Skills:
Sneak Silently: 5 (2)
Hide In Shadows: 3 (2)
Climb Sheer Surfaces: 5 (2)
Handle Poison: 1 (1)`)

  expect(pc['skills.sneakSilently.value']).toBe('3')
  expect(pc['skills.climbSheerSurfaces.value']).toBe('3')
  expect(pc['skills.handlePoison.value']).toBe('0')
  // The roll doesn't add the check penalty to hiding, so it stays in
  expect(pc['skills.hideInShadows.value']).toBe('0')
  // DCC's halfling skill: the roll adds only the augur
  expect(pc['skills.sneakAndHide.value']).toBe('4')
})
