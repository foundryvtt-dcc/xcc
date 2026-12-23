/* eslint-disable import/no-absolute-path */
/* global game, foundry, ChatMessage, Hooks */
/**
 * The half-elf, brawler and athlete sheets build their own crit and fumble
 * rolls, so they have to read the DCC system's adjustment keys themselves (#29).
 */
import { beforeEach, expect, test, vi } from 'vitest'
import '/systems/dcc/module/__mocks__/foundry.js'

import XCCActorSheetAthlete from '../xcc-actor-sheet-athlete.js'
import XCCActorSheetBrawler from '../xcc-actor-sheet-brawler.js'
import XCCActorSheetHalfElf from '../xcc-actor-sheet-half-elf.js'

const CRIT = 'DCC.CritAdjustment'
const FUMBLE = 'DCC.FumbleAdjustment'

let automate, natural, faces

const makeRoll = () => ({
  total: natural,
  formula: `1d${faces}`,
  terms: [],
  options: {},
  dice: [{ total: natural, faces, options: {} }],
  evaluate: vi.fn(),
  render: async () => '',
  toAnchor: () => ({ outerHTML: '' })
})

beforeEach(() => {
  automate = true
  game.i18n.localize = (key) => key
  game.settings.get = vi.fn((_scope, key) => key === 'automateDamageFumblesCrits' && automate)
  game.user = { id: 'u1', targets: { first: () => undefined } }
  game.tables = []
  game.packs = new Map()
  game.dcc = {
    DCCRoll: { createRoll: vi.fn(makeRoll), cleanFormula: () => '' },
    DiceChain: { calculateCritAdjustment: () => 0, bumpDie: () => '1d6' },
    FleetingLuck: { updateFlags: vi.fn() }
  }
  foundry.applications.ux.TextEditor.enrichHTML = vi.fn(async (text) => text)
  foundry.applications.handlebars = { renderTemplate: vi.fn(async () => '') }
  Hooks.call = vi.fn(() => true)
  Hooks.callAll = vi.fn()
  ChatMessage.getSpeaker = () => ({})
  ChatMessage.applyMode = vi.fn()
  ChatMessage.create = vi.fn()
})

const makeActor = (critMod, fumbleMod) => ({
  id: 'a1',
  itemTypes: { armor: [] },
  getRollData: () => ({}),
  getActionDice: () => [{ formula: '1d20' }],
  system: {
    abilities: { str: { mod: '+0' }, lck: { mod: '+1' } },
    attributes: {
      actionDice: { value: '1d20' },
      critical: { die: '1d10', table: 'III', otherMod: critMod },
      fumble: { die: '1d4', otherMod: fumbleMod }
    },
    class: { trainingDie: '', unarmedDamage: '1d3', grappleCritDie: '1d8', backstab: '+0' },
    details: { attackBonus: '+0', critRange: 20 }
  }
})

const weapon = { id: 'w1', name: 'Dagger', system: { actionDie: '1d20', toHit: '+0', damage: '1d4', critRange: 20, equipped: true, melee: true } }

const attacks = {
  brawler: async (actor) => {
    faces = 14
    const element = { classList: { contains: () => false }, dataset: { itemId: 'xcc.brawler.unarmed' }, closest: () => element }
    const sheet = Object.create(XCCActorSheetBrawler.prototype, { actor: { value: actor } })
    await XCCActorSheetBrawler.rollUnarmedAttack.call(sheet, { preventDefault: vi.fn(), currentTarget: element, target: element }, element)
  },
  athlete: async (actor) => {
    faces = 20
    const element = { classList: { contains: () => false }, dataset: {}, closest: () => element }
    const sheet = Object.create(XCCActorSheetAthlete.prototype, { actor: { value: actor } })
    await XCCActorSheetAthlete.rollGrappleAttack.call(sheet, { preventDefault: vi.fn(), currentTarget: element, target: element }, element)
  },
  'half-elf': async (actor) => {
    faces = 20
    await XCCActorSheetHalfElf.rollDowngradedBackstab({ preventDefault: vi.fn() }, weapon, actor)
  }
}

/** The card's data and the terms of the crit or fumble roll, if one was made. */
async function attack (sheet, roll, { critMod = 0, fumbleMod = 0 } = {}) {
  natural = roll
  await attacks[sheet](makeActor(critMod, fumbleMod))
  const find = (dieLabel) => game.dcc.DCCRoll.createRoll.mock.calls.map(([terms]) => terms).find(terms => terms[0].dieLabel === dieLabel)
  return { card: ChatMessage.create.mock.calls[0][0].system, critTerms: find('DCC.Critical'), fumbleTerms: find('DCC.Fumble') }
}

test.each([
  ['brawler', '1d10+1'],
  ['athlete', '1d8+1'],
  ['half-elf', '1d10+1']
])('%s: the crit adjustment is its own labeled term', async (sheet, formula) => {
  const { card, critTerms } = await attack(sheet, 20, { critMod: 2 })
  expect(critTerms).toEqual([
    { type: 'Compound', dieLabel: 'DCC.Critical', formula },
    { type: 'Modifier', label: CRIT, formula: '+2', flavor: CRIT }
  ])
  expect(card.critRollFormula).toBe(`${formula}+2[${CRIT}]`)
})

test.each(['brawler', 'half-elf'])('%s: the fumble adjustment is subtracted', async (sheet) => {
  const { card, fumbleTerms } = await attack(sheet, 1, { fumbleMod: 2 })
  expect(fumbleTerms).toEqual([
    { type: 'Compound', dieLabel: 'DCC.Fumble', formula: '1d4-1' },
    { type: 'Modifier', label: FUMBLE, formula: '-2', flavor: FUMBLE }
  ])
  expect(card.fumbleRollFormula).toBe(`1d4-1-2[${FUMBLE}]`)
})

test('half-elf: an ordinary backstab crit steps the die down, then adds the adjustment', async () => {
  const { card } = await attack('half-elf', 12, { critMod: 1 })
  expect(card.critRollFormula).toBe(`1d6+1+1[${CRIT}]`)
})

test('with automation off, the inline rolls include the adjustments', async () => {
  automate = false
  expect((await attack('half-elf', 20, { critMod: 1 })).card.critInlineRoll).toContain(`[[/r 1d10+1+1[${CRIT}] #`)
  ChatMessage.create.mockClear()
  expect((await attack('half-elf', 1, { fumbleMod: -1 })).card.fumbleInlineRoll).toContain(`[[/r 1d4-1+1[${FUMBLE}] #`)
})

test('with no adjustment the rolls are unchanged', async () => {
  const { card, critTerms } = await attack('half-elf', 20)
  expect(critTerms).toEqual([{ type: 'Compound', dieLabel: 'DCC.Critical', formula: '1d10+1' }])
  expect(card.critRollFormula).toBe('1d10+1')
})
