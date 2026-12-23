/* eslint-disable import/no-absolute-path */
/* global game, foundry, ChatMessage, Hooks */
/**
 * A deed needs a 3+ on the deed die and a hit (#27). The brawler and athlete
 * sheets build their own attack cards and used to look at the deed die alone.
 */
import { beforeEach, expect, test, vi } from 'vitest'
import '/systems/dcc/module/__mocks__/foundry.js'

import XCCActorSheetAthlete from '../xcc-actor-sheet-athlete.js'
import XCCActorSheetBrawler from '../xcc-actor-sheet-brawler.js'

let attackRoll

beforeEach(() => {
  game.i18n.localize = (key) => key
  game.settings.get = vi.fn(() => false)
  game.dcc = {
    DCCRoll: { createRoll: vi.fn(async () => attackRoll), cleanFormula: () => '' },
    DiceChain: { calculateCritAdjustment: () => 0 },
    FleetingLuck: { updateFlags: vi.fn() }
  }
  foundry.applications.ux.TextEditor.enrichHTML = vi.fn(async (text) => text)
  foundry.applications.handlebars = { renderTemplate: vi.fn(async () => '') }
  Hooks.callAll = vi.fn()
  ChatMessage.getSpeaker = () => ({})
  ChatMessage.applyMode = vi.fn()
  ChatMessage.create = vi.fn()
})

/** Roll the attack through the sheet's action and return the card's data. */
async function rollCard (Sheet, action, { natural, faces, deed = 4, total = natural + deed, ac }) {
  attackRoll = {
    total,
    formula: `1d${faces}+1d5`,
    terms: [],
    options: {},
    dice: [{ total: natural, faces, options: {} }, { total: deed, faces: 5, formula: '1d5', options: {} }],
    evaluate: vi.fn(),
    render: async () => ''
  }
  const target = { actor: { system: { attributes: { ac: { value: ac } } } } }
  game.user = { id: 'u1', targets: { first: () => (ac === undefined ? undefined : target) } }

  const sheet = Object.create(Sheet.prototype)
  Object.defineProperty(sheet, 'actor', {
    value: {
      id: 'a1',
      itemTypes: { armor: [] },
      getRollData: () => ({}),
      system: {
        abilities: { str: { mod: '+0' }, lck: { mod: '+0' } },
        attributes: { actionDice: { value: '1d20' }, critical: { die: '1d8', table: 'III' }, fumble: { die: '1d4' } },
        class: { trainingDie: '1d5', unarmedDamage: '1d3', grappleCritDie: '1d8' },
        details: { attackBonus: '+1d5' }
      }
    }
  })
  const element = {
    classList: { contains: () => false },
    dataset: { itemId: 'xcc.brawler.unarmedRegular' },
    closest: () => element
  }
  await Sheet.DEFAULT_OPTIONS.actions[action].call(sheet, { preventDefault: vi.fn(), currentTarget: element, target: element }, element)
  const { deedRollSuccess, deedNeedsHitNote } = ChatMessage.create.mock.calls[0][0].system
  return { deedRollSuccess, deedNeedsHitNote }
}

const brawler = (roll) => rollCard(XCCActorSheetBrawler, 'rollUnarmedAttack', { faces: 16, ...roll })
const athlete = (roll) => rollCard(XCCActorSheetAthlete, 'rollGrapple', { faces: 20, ...roll })

const FAILED = { deedRollSuccess: false, deedNeedsHitNote: '' }
const SUCCEEDED = { deedRollSuccess: true, deedNeedsHitNote: '' }
const NEEDS_GRAPPLE = { deedRollSuccess: true, deedNeedsHitNote: 'XCC.Athlete.TechniqueNeedsGrappleNote' }

test.each([
  ['a miss is no deed', { natural: 8, ac: 13 }, FAILED],
  ['a hit is', { natural: 9, ac: 13 }, SUCCEEDED],
  ['a hit with a low deed die is not', { natural: 15, deed: 2, ac: 13 }, FAILED],
  ['a natural 1 always misses', { natural: 1, total: 20, ac: 13 }, FAILED],
  ['a natural max always hits', { natural: 16, ac: 30 }, SUCCEEDED],
  ['with no target the card notes that it needs a hit', { natural: 8 },
    { deedRollSuccess: true, deedNeedsHitNote: 'DCC.DeedNeedsHitNote' }]
])('brawler: %s', async (_name, roll, expected) => {
  expect(await brawler(roll)).toEqual(expected)
})

test.each([
  ['a grapple that misses the target\'s AC is no technique', { natural: 8, ac: 13 }, FAILED],
  ['a natural 1 is not either', { natural: 1 }, FAILED],
  ['one that reaches it still needs the grapple to succeed', { natural: 9, ac: 13 }, NEEDS_GRAPPLE],
  ['so does a natural max', { natural: 20, ac: 13 }, NEEDS_GRAPPLE],
  ['and one with no target', { natural: 8 }, NEEDS_GRAPPLE]
])('athlete: %s', async (_name, roll, expected) => {
  expect(await athlete(roll)).toEqual(expected)
})
