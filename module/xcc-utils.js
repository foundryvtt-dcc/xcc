/* eslint-disable import/no-absolute-path */
import { ensurePlus } from '/systems/dcc/module/utilities.js'

/**
 * Normalize a roll-formula fragment so it can be concatenated onto another.
 *
 * DCC bakes the sign into each term's formula rather than inserting operators
 * between them, so a fragment has to carry its own. Coerced through String
 * because an `add` change can write a Number into the field.
 *
 * @param {*} formula  A formula fragment, e.g. '1d3', '+2', 2
 * @returns {string}   '' for an empty value, otherwise signed, e.g. '+1d3'
 */
export const signedFormula = function (formula) {
  const trimmed = String(formula ?? '').trim()
  if (!trimmed) return ''
  return '+-'.includes(trimmed[0]) ? trimmed : `+${trimmed}`
}

/**
 * The Fame modifier from Table 6-1: a flat bonus up to 60 Fame, then steps up
 * the action die instead.
 *
 * @param {number} fame
 * @returns {{mod: number, dieSteps: number}}
 */
export const getFameModifier = function (fame) {
  if (fame >= 81) return { mod: 0, dieSteps: 2 }
  if (fame >= 61) return { mod: 0, dieSteps: 1 }
  if (fame >= 41) return { mod: 2, dieSteps: 0 }
  if (fame >= 21) return { mod: 1, dieSteps: 0 }
  return { mod: 0, dieSteps: 0 }
}

/**
 * Add the class's extra spell-check modifier to a running bonus. A plain
 * integer is summed in; anything else ('+1+2', '+1d4', '@ab') is kept whole as
 * a formula fragment. `parseInt` alone read '+1+2' as 1 and '+1d4' as 1.
 *
 * @param {number|string} mod  The bonus so far
 * @param {*} otherMod         The `spellCheckOtherMod` value
 * @returns {number|string}    A number, or a formula string when `otherMod` isn't a plain integer
 */
export const addSpellCheckOtherMod = function (mod, otherMod) {
  const text = String(otherMod ?? '').trim()
  if (!text) return mod
  if (/^[+-]?\d+$/.test(text)) return parseInt(mod) + parseInt(text)
  return signedFormula(text) + ensurePlus(mod)
}

export const calculateSpellCheckBonus = function (actor) {
  const blasterDie = actor.system.class?.blasterDie ? ensurePlus(actor.system.class.blasterDie) : ''
  let mod = actor.system.abilities[actor.system.class.spellCheckAbility]?.mod || 0
  if (!actor.system.class?.blasterDie) mod = parseInt(mod) + parseInt(actor.system.details.level.value)
  if (actor.system.details.sheetClass === 'sp-elf-trickster') {
    mod = parseInt(mod) + parseInt(actor.system.abilities.lck.mod)
  }
  mod = addSpellCheckOtherMod(mod, actor.system.class.spellCheckOtherMod)
  return blasterDie + ensurePlus(mod)
}

/**
 * Build a crit or fumble roll that includes the DCC system's Active Effect
 * adjustment, the way its own `_rollCritical` / `_rollFumble` do: a labeled
 * term of its own, so chat shows where it comes from.
 *
 * @param {string} dieLabel    Label for the die term
 * @param {string} baseFormula Die and Luck, e.g. '1d8+1'
 * @param {number} adjustment  Amount to add to the roll; 0 leaves it unchanged
 * @param {string} label       Label for the adjustment
 * @returns {{formula: string, terms: Object[]}} The formula for inline rolls, and the terms for `DCCRoll.createRoll`
 */
const adjustedRoll = function (dieLabel, baseFormula, adjustment, label) {
  // Give a die with no count ('d4', the grapple crit die's default) an explicit
  // one: the system's compound terms only recognize dice written that way
  baseFormula = baseFormula.replace(/^d/, '1d')
  const terms = [{ type: 'Compound', dieLabel, formula: baseFormula }]
  if (!adjustment) return { formula: baseFormula, terms }
  const modifier = ensurePlus(adjustment)
  terms.push({ type: 'Modifier', label, formula: modifier, flavor: label })
  return { formula: `${baseFormula}${modifier}[${label}]`, terms }
}

/** A crit roll with `system.attributes.critical.otherMod` added (e.g. Warrior's Arm). */
export const buildCritRoll = function (actor, baseFormula) {
  const adjustment = parseInt(actor.system.attributes.critical?.otherMod) || 0
  return adjustedRoll(game.i18n.localize('DCC.Critical'), baseFormula, adjustment, game.i18n.localize('DCC.CritAdjustment'))
}

/**
 * A fumble roll with `system.attributes.fumble.otherMod` applied (e.g. The
 * Broken Star). The key has Luck's sign, positive is better, so it's subtracted.
 */
export const buildFumbleRoll = function (actor, baseFormula) {
  const adjustment = parseInt(actor.system.attributes.fumble?.otherMod) || 0
  return adjustedRoll(game.i18n.localize('DCC.Fumble'), baseFormula, -adjustment, game.i18n.localize('DCC.FumbleAdjustment'))
}
