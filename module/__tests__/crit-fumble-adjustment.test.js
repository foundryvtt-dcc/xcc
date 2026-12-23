/* eslint-disable import/no-absolute-path */
/* global game, foundry, ChatMessage, Hooks */
/**
 * The half-elf, brawler and athlete sheets build their own crit and fumble
 * rolls, so they have to read the DCC system's adjustment keys themselves (#29).
 */
import { beforeEach, expect, test, vi } from 'vitest'
import '/systems/dcc/module/__mocks__/foundry.js'
import { RollsWeaponMixin } from '/systems/dcc/module/actor/rolls-weapon-mixin.mjs'

import XCCActorSheetAthlete from '../xcc-actor-sheet-athlete.js'
import XCCActorSheetBrawler from '../xcc-actor-sheet-brawler.js'
import XCCActorSheetHalfElf from '../xcc-actor-sheet-half-elf.js'

const CRIT = 'DCC.CritAdjustment'
const FUMBLE = 'DCC.FumbleAdjustment'

// The half-elf rolls its backstab through the system's real `rollToHit`
const SystemActor = RollsWeaponMixin(class {})

let automate, strictCrits, natural, faces, targetAC, agility, grappleCritDie, grappleCritRange, weapon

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
  strictCrits = true
  faces = 20
  agility = 10
  targetAC = undefined
  grappleCritDie = '1d8'
  grappleCritRange = 20
  weapon = { id: 'w1', name: 'Dagger', system: { actionDie: '1d20', toHit: '+0', damage: '1d4', critRange: 20, equipped: true, melee: true } }
  game.i18n.localize = (key) => key
  game.settings.get = vi.fn((_scope, key) => ({ automateDamageFumblesCrits: automate, strictCriticalHits: strictCrits })[key] ?? false)
  game.user = { id: 'u1', targets: { first: () => targetAC && { name: 'Goblin', actor: { uuid: 'Actor.goblin', system: { attributes: { ac: { value: targetAC } } } } } } }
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

const makeActor = (critMod, fumbleMod) => Object.assign(new SystemActor(), {
  id: 'a1',
  type: 'Player',
  itemTypes: { armor: [] },
  getRollData: () => ({}),
  getActionDice: () => [{ formula: '1d20' }],
  system: {
    abilities: { agl: { value: agility }, str: { mod: '+0' }, lck: { mod: '+1' } },
    attributes: {
      actionDice: { value: '1d20' },
      critical: { die: '1d10', table: 'III', otherMod: critMod },
      fumble: { die: '1d4', otherMod: fumbleMod }
    },
    class: { trainingDie: '', unarmedDamage: '1d3', grappleCritDie, grappleCritRange, backstab: '+0' },
    details: { attackBonus: '+0', critRange: 20 }
  }
})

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
    await XCCActorSheetHalfElf.rollDowngradedBackstab({ preventDefault: vi.fn() }, weapon, actor)
  }
}

/** The card's data and the terms of the crit or fumble roll, if one was made. */
async function attack (sheet, roll, { critMod = 0, fumbleMod = 0 } = {}) {
  natural = roll
  await attacks[sheet](makeActor(critMod, fumbleMod))
  const find = (dieLabel) => game.dcc.DCCRoll.createRoll.mock.calls.map(([terms]) => terms).find(terms => terms[0].dieLabel === dieLabel)
  const { system: card, flags } = ChatMessage.create.mock.calls[0][0]
  return { card, flags, critTerms: find('DCC.Critical'), fumbleTerms: find('DCC.Fumble') }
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

test('athlete: a crit die with no count, the field\'s default, gets an explicit one', async () => {
  grappleCritDie = 'd4'
  const { critTerms } = await attack('athlete', 20)
  expect(critTerms).toEqual([{ type: 'Compound', dieLabel: 'DCC.Critical', formula: '1d4+1' }])
})

test.each([
  ['a roll in the crit range that misses is no crit', { roll: 18, ac: 19 }, { isCrit: false, isNaturalCrit: false, critNeedsHit: false, note: '' }],
  ['one that hits is', { roll: 18, ac: 18 }, { isCrit: true, isNaturalCrit: true, critNeedsHit: false, note: '' }],
  ['a natural 20 always is', { roll: 20, ac: 30 }, { isCrit: true, isNaturalCrit: true, critNeedsHit: false, note: '' }],
  ['with no target the card notes that it needs a hit', { roll: 18 }, { isCrit: true, isNaturalCrit: false, critNeedsHit: true, note: 'DCC.CritNeedsHitNote' }]
])('athlete: %s', async (_name, { roll, ac }, expected) => {
  grappleCritRange = 18
  targetAC = ac
  const { card, flags, critTerms } = await attack('athlete', roll)
  expect({
    isCrit: flags['dcc.isCrit'],
    isNaturalCrit: flags['dcc.isNaturalCrit'],
    critNeedsHit: flags['dcc.critNeedsHit'],
    note: card.critNeedsHitNote
  }).toEqual(expected)
  expect(Boolean(critTerms)).toBe(expected.isCrit)
})

// `1d6` is the crit die stepped down, `1d10` the full one a roll in the crit range keeps.
test.each([
  ['a backstab that misses is no crit', { roll: 12, ac: 13 }, { isCrit: false, isNaturalCrit: false, critNeedsHit: false, note: '', formula: '' }],
  ['nor is a miss in the crit range', { roll: 18, ac: 19 }, { isCrit: false, isNaturalCrit: false, critNeedsHit: false, note: '', formula: '' }],
  ['one that hits is', { roll: 12, ac: 12 }, { isCrit: true, isNaturalCrit: false, critNeedsHit: false, note: '', formula: '1d6+1' }],
  ['a hit in the crit range is a natural crit', { roll: 18, ac: 18 }, { isCrit: true, isNaturalCrit: true, critNeedsHit: false, note: '', formula: '1d10+1' }],
  ['with no target the card notes that it needs a hit', { roll: 18 }, { isCrit: true, isNaturalCrit: false, critNeedsHit: true, note: 'DCC.CritNeedsHitNote', formula: '1d10+1' }]
])('half-elf: %s', async (_name, { roll, ac }, expected) => {
  weapon.system.critRange = 18
  targetAC = ac
  const { card, flags } = await attack('half-elf', roll)
  expect({
    isCrit: flags['dcc.isCrit'],
    isNaturalCrit: flags['dcc.isNaturalCrit'],
    critNeedsHit: flags['dcc.critNeedsHit'],
    note: card.critNeedsHitNote,
    formula: card.critRollFormula
  }).toEqual(expected)
})

// A card with no speaker actor names the user and awards its Mojo to nobody,
// or to whichever other crawler's token is selected.
test('half-elf: the backstab card speaks as the attacking actor', async () => {
  ChatMessage.getSpeaker = vi.fn(() => ({}))
  await attack('half-elf', 20)
  expect(ChatMessage.getSpeaker).toHaveBeenCalledWith({ actor: expect.objectContaining({ id: 'a1' }) })
})

// The system's Table 4-3 rules: which hand can crit, by Agility (#36)
test.each([
  ['a hand that can\'t crit doesn\'t', { hand: 'twoWeaponPrimary', agl: 15, roll: 14, ac: 10 }, { isCrit: false, hits: true }],
  ['nor does it with no target', { hand: 'twoWeaponSecondary', agl: 18, roll: 14 }, { isCrit: false, hits: undefined }],
  ['at Agility 16 the die\'s maximum must still beat the AC', { hand: 'twoWeaponPrimary', agl: 16, roll: 16, ac: 17 }, { isCrit: false, hits: false }],
  ['and crits when it does', { hand: 'twoWeaponPrimary', agl: 16, roll: 16, ac: 16 }, { isCrit: true, hits: true }]
])('half-elf two-weapon backstab: %s', async (_name, { hand, agl, roll, ac }, { isCrit, hits }) => {
  Object.assign(weapon.system, { [hand]: true, actionDie: '1d16' })
  faces = 16
  agility = agl
  targetAC = ac
  const { flags } = await attack('half-elf', roll)
  expect(flags['dcc.isCrit']).toBe(isCrit)
  expect(flags['dcc.hitsTarget']).toBe(hits)
})

// The crit range is relative to a d20, whatever the weapon's own die (#37)
test.each([
  ['a d16\'s maximum is a natural crit', { die: 16, roll: 16 }, true],
  ['strict crits scale the range up to a d24', { die: 24, roll: 23 }, false],
  ['without them the range keeps its number', { die: 24, roll: 20, strict: false }, true],
  ['and is capped at the die\'s maximum', { die: 16, roll: 15, range: 18, strict: false }, false]
])('half-elf crit range: %s', async (_name, { die, roll, range = 20, strict = true }, isNaturalCrit) => {
  Object.assign(weapon.system, { actionDie: `1d${die}`, critRange: range })
  faces = die
  strictCrits = strict
  targetAC = 10
  const { card, flags } = await attack('half-elf', roll)
  expect(flags['dcc.isNaturalCrit']).toBe(isNaturalCrit)
  expect(card.critRollFormula).toBe(isNaturalCrit ? '1d10+1' : '1d6+1')
})

// The system's cards read these to name the target and hide a miss's damage (#38)
test.each(['brawler', 'half-elf'])('%s: the card records whether the attack hit its target', async (sheet) => {
  targetAC = 12
  const target = { 'dcc.hasTarget': true, 'dcc.targetName': 'Goblin', 'dcc.targetUuid': 'Actor.goblin' }
  expect((await attack(sheet, 11)).flags).toMatchObject({ ...target, 'dcc.hitsTarget': false })
  ChatMessage.create.mockClear()
  expect((await attack(sheet, 12)).flags).toMatchObject({ ...target, 'dcc.hitsTarget': true })
  ChatMessage.create.mockClear()
  targetAC = undefined
  expect((await attack(sheet, 12)).flags).not.toHaveProperty(['dcc.hasTarget'])
})

test('half-elf: a backstab adds the armor check penalty and uses the backstab damage', async () => {
  Object.assign(weapon.system, { toHit: '+3', damage: '1d4+1', damageWeapon: '1d4', backstabDamage: '1d10' })
  const actor = makeActor(0, 0)
  actor.system.attributes.ac = { checkPenalty: '-2' }
  natural = 12
  await XCCActorSheetHalfElf.rollDowngradedBackstab({ preventDefault: vi.fn() }, weapon, actor)
  expect(game.dcc.DCCRoll.createRoll.mock.calls[0][0][1].formula).toBe('+3-2')
  expect(ChatMessage.create.mock.calls[0][0].system.damageRollFormula).toBe('1d10+1')
  expect(weapon.system).toMatchObject({ toHit: '+3', damage: '1d4+1' })
})

// The target still gets a check against a grapple, so only a miss is settled
test('athlete: a grapple that misses a known AC says so and has no damage', async () => {
  foundry.utils.escapeHTML = (text) => text
  targetAC = 12
  const miss = await attack('athlete', 11)
  expect(miss.flags).toMatchObject({ 'dcc.hasTarget': true, 'dcc.hitsTarget': false, 'dcc.targetName': 'Goblin' })
  expect(miss.card).toMatchObject({ damageInlineRoll: '', damageRollFormula: '' })
  expect(ChatMessage.create.mock.calls[0][0].content).toContain('DCC.AttackMisses Goblin.')

  for (const [roll, ac] of [[12, 12], [1, undefined]]) {
    ChatMessage.create.mockClear()
    targetAC = ac
    const { card, flags } = await attack('athlete', roll)
    expect(flags).not.toHaveProperty(['dcc.hasTarget'])
    expect(card.damageRollFormula).not.toBe('')
  }
})

test.each([
  ['brawler', 'xcc.brawler.unarmedattack'],
  ['athlete', 'xcc.athlete.grapple']
])('%s: the card heading names the attack', async (sheet, weapon) => {
  game.i18n.format = vi.fn((key) => key)
  await attack(sheet, 12)
  expect(game.i18n.format).toHaveBeenCalledWith('DCC.AttackRoll', { weapon })
})
