/* eslint-disable import/no-absolute-path */
import XCCActorSheet from './xcc-actor-sheet.js'
import {
  ensurePlus,
  getCritTableResult,
  getFumbleTableResult
} from '/systems/dcc/module/utilities.js'
import { applyAutomatedCardDamage } from '/systems/dcc/module/auto-apply-damage.mjs'
import { globals } from './settings.js'
import DiceChain from '/systems/dcc/module/dice-chain.js'
import { buildCritRoll, buildFumbleRoll, signedFormula } from './xcc-utils.js'

class XCCActorSheetHalfElf extends XCCActorSheet {
  /** @inheritDoc */
  static DEFAULT_OPTIONS = {
    position: {
      height: 670
    },
    actions: {
      rollSavingThrow: this.rollSavingThrow,
      rollAbilityCheck: this.rollAbilityCheck,
      rollWeaponAttack: this.rollWeaponAttack,
      rollGrandstandingCheck: this.rollGrandstandingCheck
    }
  }

  /** @inheritDoc */
  static CLASS_PARTS = {
    character: {
      id: 'character',
      template: 'systems/dcc/templates/actor-partial-pc-common.html'
    },
    equipment: {
      id: 'equipment',
      template: 'systems/dcc/templates/actor-partial-pc-equipment.html'
    },
    halfelf: {
      id: 'half-elf',
      template: globals.templatesPath + 'actor-partial-half-elf.html'
    },
    wizardSpells: {
      id: 'wizardSpells',
      template: globals.templatesPath + 'actor-partial-spells.html'
    }
  }

  /** @inheritDoc */
  static CLASS_TABS = {
    sheet: {
      tabs: [
        { id: 'character', group: 'sheet', label: 'DCC.Character' },
        { id: 'equipment', group: 'sheet', label: 'DCC.Equipment' },
        { id: 'half-elf', group: 'sheet', label: 'XCC.HalfElf.ActorSheetHalfElf' },
        { id: 'wizardSpells', group: 'sheet', label: 'DCC.WizardSpells' }
      ]
    }
  }

  static addHooksAndHelpers () {
    Hooks.on('renderChatMessageHTML', (message, html, data) => {
      if (message.speakerActor?.system?.details?.sheetClass !== 'half-elf') return
      if ((message.system?.skillId || '') === 'acrobatics') {
        // Dodge message
        const reflex = data.speakerActor?.system?.saves.ref.value || 0
        let enemies = game.i18n.localize('XCC.Specialist.Acrobat.DodgeFailure')
        if ((message.rolls[0]?.total || 0) >= 20) {
          enemies = game.i18n.localize('XCC.Specialist.Acrobat.DodgeAll')
        } else if ((message.rolls[0]?.total || 0) >= 15) {
          enemies = game.i18n.localize('XCC.Specialist.Acrobat.DodgeMultiple')
        } else if ((message.rolls[0]?.total || 0) >= 10) {
          enemies = game.i18n.localize('XCC.Specialist.Acrobat.DodgeSingle')
        }
        // Withdraw message
        let withdraw = game.i18n.localize('XCC.Specialist.Acrobat.WithdrawFailure')
        if ((message.rolls[0]?.total || 0) >= 20) {
          withdraw = game.i18n.localize('XCC.Specialist.Acrobat.WithdrawMultiple')
        } else if ((message.rolls[0]?.total || 0) >= 15) {
          withdraw = game.i18n.localize('XCC.Specialist.Acrobat.WithdrawSingle')
        }
        // Fall damage mitigation
        let fall = '0'
        if ((message.rolls[0]?.total || 0) >= 30) {
          fall = '5d6'
        } else if ((message.rolls[0]?.total || 0) >= 25) {
          fall = '4d6'
        } else if ((message.rolls[0]?.total || 0) >= 20) {
          fall = '3d6'
        } else if ((message.rolls[0]?.total || 0) >= 15) {
          fall = '2d6'
        } else if ((message.rolls[0]?.total || 0) >= 10) {
          fall = '1d6'
        }
        html.innerHTML += '<div class=\'message-content\'><br/>' + game.i18n.format('XCC.Specialist.Acrobat.AcrobaticsMessage', {
          enemies,
          reflex,
          withdraw,
          fall
        }) + '</div>'
      } else if ((message.system?.skillId || '') === 'poleVault') {
        // Pole vault message
        let height = 0
        let dc = 0
        if ((message.rolls[0]?.total || 0) >= 25) {
          height = 20
          dc = 25
        } else if ((message.rolls[0]?.total || 0) >= 20) {
          height = 15
          dc = 20
        } else if ((message.rolls[0]?.total || 0) >= 15) {
          height = 10
          dc = 15
        } else if ((message.rolls[0]?.total || 0) >= 10) {
          height = 5
          dc = 10
        }
        html.innerHTML += '<div class=\'message-content\'><br/>' + game.i18n.format('XCC.Specialist.Acrobat.PoleVaultMessage', {
          height,
          dc
        }) + '</div>'
      } else if ((message.system?.skillId || '') === 'tightropeWalk') {
        // Tightrope walk message
        html.innerHTML += '<div class=\'message-content tightrope\'><br/>' + game.i18n.format('XCC.Specialist.Acrobat.TightRopeMessage') + '</div>'
      }
    })
  }

  setSpecialistSkills () {
    // XCC uses int for forge document skill
    if (this.actor.system.skills.forgeDocument) {
      this.actor.system.skills.forgeDocument.ability = 'int'
    }
    // Half-Elf: Acrobatics
    if (this.actor.system.skills.acrobatics) {
      this.actor.system.skills.acrobatics.ability = 'agl'
      this.actor.system.skills.acrobatics.config = { applyCheckPenalty: true }
      this.actor.system.skills.acrobatics.label = 'DCC.system.skills.acrobatics.value'
    }
    // Half-Elf: Backstab
    if (this.actor.system.skills.backstab) {
      this.actor.system.skills.backstab.config = { applyCheckPenalty: true }
    }
    // Half-Elf: Hide in shadows
    if (this.actor.system.skills.hideInShadows) {
      this.actor.system.skills.hideInShadows.config = { applyCheckPenalty: true }
    }
  }

  calculateSaveBonus () {
    if (this.actor.system.abilities.lck.max >= 18) {
      return '+3'
    } else if (this.actor.system.abilities.lck.max >= 16) {
      return '+2'
    } else if (this.actor.system.abilities.lck.max >= 13) {
      return '+1'
    } else return '+0'
  }

  /** @override */
  async _prepareContext (options) {
    // Update class link before default prepareContext to ensure it is correct
    if (this.actor.system.details.sheetClass !== 'half-elf') {
      await this.actor.update({
        'system.class.classLink': await foundry.applications.ux.TextEditor.enrichHTML(game.i18n.localize('XCC.HalfElf.ClassLink')),
        'system.class.saveBonus': this.calculateSaveBonus()
      })
    }

    const context = await super._prepareContext(options)

    if (this.actor.system.details.sheetClass !== 'half-elf') {
      await this.actor.update({
        'system.class.localizationPath': 'XCC.HalfElf',
        'system.class.className': 'xcc.halfelf',
        'system.details.sheetClass': 'half-elf',
        'system.details.critRange': 20,
        'system.class.disapproval': 1,
        'system.config.attackBonusMode': 'autoPerAttack',
        'system.config.addClassLevelToInitiative': false,
        'system.class.spellCheckAbility': 'per',
        'system.config.showSpells': true,
        'system.config.showBackstab': true,
        'system.class.blasterDie': ''
      })
    }
    this.setSpecialistSkills()

    return context
  }

  /**
   * Roll a backstab through the DCC system's own `rollToHit`, so its hit, crit
   * range and two-weapon rules apply. The armor check penalty is added to the
   * to-hit, and the backstab damage takes the place of the weapon's own.
   *
   * @param {Item} weapon
   * @param {Object} options   Roll options, with the user's `targets`
   * @param {Actor} actor
   * @returns {Promise<Object|null|undefined>}  As the system's `rollToHit`; empty when the roll is cancelled
   */
  static async rollDowngradedToHit (weapon, options, actor) {
    const checkPenalty = ensurePlus(actor.system.attributes?.ac?.checkPenalty || '0')

    let damage = weapon.system.damage
    if (weapon.system.backstabDamage) {
      // Replace the weapon damage component, or all of it if there isn't one
      damage = weapon.system.damageWeapon?.trim()
        ? damage.replace(weapon.system.damageWeapon, weapon.system.backstabDamage)
        : weapon.system.backstabDamage
    }

    // Layered over the real weapon, which must not change
    const system = Object.create(weapon.system, {
      toHit: { value: `${weapon.system.toHit ?? ''}${checkPenalty}`, enumerable: true },
      damage: { value: damage, enumerable: true }
    })
    const backstabWeapon = Object.create(weapon, { system: { value: system, enumerable: true } })
    return actor.rollToHit(backstabWeapon, Object.assign(options, { backstab: true }))
  }

  static async rollWeaponAttack (event, target) {
    const itemId = XCCActorSheet.findDataset(target, 'itemId')
    const weapon = this.actor.items.find(i => i.id === itemId)
    if (weapon) {
      // Half-Elf applies armor penalty to backstab attacks and reduces the crit die by 2
      if (target.classList.contains('backstab-button')) {
        await XCCActorSheetHalfElf.rollDowngradedBackstab(event, weapon, this.actor)
      } else {
        // Call the original roll weapon attack action
        await XCCActorSheet.rollStandardWeaponAttack.call(this, event, target)
      }
    } else { console.warn(`Weapon not found: ${itemId} `) }
  }

  static async rollDowngradedBackstab (event, weapon, actor) {
    event.preventDefault()
    const options = XCCActorSheet.fillRollOptions(event)

    const automateDamageFumblesCrits = game.settings.get('dcc', 'automateDamageFumblesCrits')
    const rollMode = game.settings.get('core', 'messageMode')

    // If weapon is not found, give up and show a warning
    if (!weapon) {
      return ui.notifications.warn(game.i18n.format('DCC.WeaponNotFound', { id: weapon.id }))
    }

    // Warn if weapon is not equipped
    if (!weapon.system?.equipped && game.settings.get('dcc', 'checkWeaponEquipment')) return ui.notifications.warn(game.i18n.localize('DCC.WeaponWarningUnequipped'))

    // Accumulate all rolls for sending to the chat message
    const rolls = []

    // Attack roll
    options.targets = game.user.targets // Add targets set to options
    const attackRollResult = await XCCActorSheetHalfElf.rollDowngradedToHit(weapon, options, actor)

    if (!attackRollResult?.rolled) return // <-- if the attack roll is cancelled or its formula is invalid, return

    if (attackRollResult.naturalCrit) {
      options.naturalCrit = true
    }
    foundry.utils.mergeObject(attackRollResult.roll.options, { 'dcc.isAttackRoll': true })
    const attackRollHTML = await attackRollResult.roll.render()
    rolls.push(attackRollResult.roll)

    // Damage roll
    let damageRollFormula = attackRollResult.weaponDamageFormula
    let damageRoll, damageInlineRoll, damagePrompt
    if (automateDamageFumblesCrits) {
      const flavorMatch = damageRollFormula.match(/\[(.*)]/)
      let flavor = ''
      if (flavorMatch) {
        flavor = flavorMatch[1]
        damageRollFormula = damageRollFormula.replace(/\[.*]/, '')
      }
      damageRoll = game.dcc.DCCRoll.createRoll([
        {
          type: 'Compound',
          dieLabel: game.i18n.localize('DCC.Damage'),
          flavor,
          formula: damageRollFormula
        }
      ])
      await damageRoll.evaluate()
      foundry.utils.mergeObject(damageRoll.options, { 'dcc.isDamageRoll': true })
      if (damageRoll.total < 1) {
        damageRoll._total = 1
      }
      rolls.push(damageRoll)
      damageInlineRoll = damageRoll.toAnchor({
        classes: ['damage-applyable', 'inline-dsn-hidden'],
        dataset: { damage: damageRoll.total }
      }).outerHTML
      damagePrompt = game.i18n.localize('DCC.Damage')
    } else {
      if (damageRollFormula.includes('-')) {
        damageRollFormula = `max(${damageRollFormula}, 1)`
      }
      damageInlineRoll = await foundry.applications.ux.TextEditor.enrichHTML(`[[/r ${damageRollFormula} # Damage]]`)
      damagePrompt = game.i18n.localize('DCC.RollDamage')
    }

    // Crit roll
    let critRollFormula = ''
    let critInlineRoll = ''
    let critPrompt = game.i18n.localize('DCC.RollCritical')
    let critRoll
    let critTableName = weapon.system?.critTable || actor.system.attributes.critical?.table || ''
    let critText = ''
    const luckMod = ensurePlus(actor.system.abilities.lck.mod)
    if (attackRollResult.crit) {
      let critDie = `${weapon.system?.critDie || actor.system.attributes.critical?.die || '1d10'}`
      // Backstab criticals are reduced by 2 die steps unless the roll is in the crit range
      if (attackRollResult.libResult.critSource === 'backstab-auto') { critDie = game.dcc.DiceChain.bumpDie(critDie, -2) }
      const { formula, terms: critTerms } = buildCritRoll(actor, `${critDie}${luckMod}`)
      critRollFormula = formula
      const criticalText = game.i18n.localize('DCC.Critical')
      const critTableText = game.i18n.localize('DCC.CritTable')
      critInlineRoll = await foundry.applications.ux.TextEditor.enrichHTML(`[[/r ${critRollFormula} # ${criticalText} (${critTableText} ${critTableName})]] (${critTableText} ${critTableName})`)
      if (automateDamageFumblesCrits) {
        critPrompt = game.i18n.localize('DCC.Critical')
        critRoll = game.dcc.DCCRoll.createRoll(critTerms)
        await critRoll.evaluate()
        foundry.utils.mergeObject(critRoll.options, { 'dcc.isCritRoll': true })
        rolls.push(critRoll)
        const critResult = await getCritTableResult(critRoll, `Crit Table ${critTableName}`)
        if (critResult) {
          critTableName = critResult?.parent?.link.replace(/\{.*}/, `{${critTableName}}`)
          critText = await foundry.applications.ux.TextEditor.enrichHTML(critResult.description)
          critText = `: <br>${critText}`
        }
        const critResultPrompt = game.i18n.localize('DCC.CritResult')
        const critRollAnchor = critRoll.toAnchor({
          classes: ['inline-dsn-hidden'],
          dataset: { damage: critRoll.total }
        }).outerHTML
        critInlineRoll = await foundry.applications.ux.TextEditor.enrichHTML(`${critResultPrompt} ${critRollAnchor} (${critTableText} ${critTableName})${critText}`)
      }
    }

    // Fumble roll
    let fumbleRollFormula = ''
    let fumbleInlineRoll = ''
    let fumblePrompt = ''
    let fumbleTableName = 'Table 4-2: Fumbles'
    let fumbleText = ''
    let fumbleRoll
    const inverseLuckMod = ensurePlus((parseInt(actor.system.abilities.lck.mod) * -1).toString())
    if (attackRollResult.fumble) {
      const { formula, terms: fumbleTerms } = buildFumbleRoll(actor, `${actor.system.attributes.fumble.die}${inverseLuckMod}`)
      fumbleRollFormula = formula
      fumbleInlineRoll = await foundry.applications.ux.TextEditor.enrichHTML(`[[/r ${fumbleRollFormula} # Fumble (${fumbleTableName})]] (${fumbleTableName})`)
      fumblePrompt = game.i18n.localize('DCC.RollFumble')
      if (automateDamageFumblesCrits) {
        fumblePrompt = game.i18n.localize('DCC.Fumble')
        fumbleRoll = game.dcc.DCCRoll.createRoll(fumbleTerms)
        await fumbleRoll.evaluate()
        foundry.utils.mergeObject(fumbleRoll.options, { 'dcc.isFumbleRoll': true })
        rolls.push(fumbleRoll)
        const fumbleResult = await getFumbleTableResult(fumbleRoll)
        if (fumbleResult) {
          fumbleTableName = `${fumbleResult?.parent?.link}:<br>`.replace('Fumble Table ', '').replace('Crit/', '')
          fumbleText = await foundry.applications.ux.TextEditor.enrichHTML(fumbleResult.description)
        }
        const onPrep = game.i18n.localize('DCC.on')
        const fumbleRollAnchor = fumbleRoll.toAnchor({
          classes: ['inline-dsn-hidden'],
          dataset: { damage: fumbleRoll.total }
        }).outerHTML
        fumbleInlineRoll = await foundry.applications.ux.TextEditor.enrichHTML(`${fumbleRollAnchor} ${onPrep} ${fumbleTableName} ${fumbleText}`)
      }
    }

    const flags = {
      'dcc.isToHit': true,
      'dcc.automated': automateDamageFumblesCrits,
      'dcc.isBackstab': true,
      'dcc.isFumble': attackRollResult.fumble,
      'dcc.isCrit': attackRollResult.crit,
      'dcc.isNaturalCrit': attackRollResult.naturalCrit,
      'dcc.critNeedsHit': attackRollResult.critNeedsHit,
      'dcc.isMelee': weapon.system?.melee,
      ...XCCActorSheet.targetFlags(options.targets, attackRollResult.hitsTarget)
    }
    if (weapon.system?.subdual) flags['dcc.subdual'] = true
    game.dcc.FleetingLuck.updateFlags(flags, attackRollResult.roll)

    // Speaker object for the chat cards
    const speaker = ChatMessage.getSpeaker({ actor })

    const messageData = {
      user: game.user.id,
      speaker,
      flavor: game.i18n.format('DCC.BackstabRoll', { weapon: weapon.name }),
      flags,
      rolls,
      system: {
        actorId: actor.id,
        attackRollHTML,
        damageInlineRoll,
        damagePrompt,
        damageRoll,
        damageRollFormula,
        critInlineRoll,
        critNeedsHitNote: attackRollResult.critNeedsHit ? game.i18n.localize('DCC.CritNeedsHitNote') : '',
        critPrompt,
        critRoll,
        critRollFormula,
        critTableName,
        critDieOverride: weapon.system?.config?.critDieOverride,
        critTableOverride: weapon.system?.config?.critTableOverride,
        fumbleInlineRoll,
        fumblePrompt,
        fumbleRoll,
        fumbleRollFormula,
        fumbleTableName,
        hitsAc: attackRollResult.hitsAc,
        targets: game.user.targets,
        weaponId: weapon.id,
        weaponName: weapon.name
      }
    }
    // Allow modules to modify the chat message data before the message is created
    await Hooks.callAll('dcc.rollWeaponAttack', rolls, messageData)

    messageData.content = await foundry.applications.handlebars.renderTemplate('systems/dcc/templates/chat-card-attack-result.html', { message: messageData })

    // Output the results
    ChatMessage.applyMode(messageData, rollMode)
    applyAutomatedCardDamage(await ChatMessage.create(messageData))
  }

  static async rollSavingThrow (event, target) {
    event.preventDefault()

    // Get roll options from the DCC system (handles CTRL-click dialog)
    const options = XCCActorSheet.fillRollOptions(event)

    const save = target.parentElement.dataset.save
    if (this.actor.system.class.saveBonus <= 0) { await this.actor.rollSavingThrow(save, options) } else {
      const oldRef = this.actor.system.saves.ref.value
      const oldFrt = this.actor.system.saves.frt.value
      const oldWil = this.actor.system.saves.wil.value
      if (!this.actor.system.saves.ref.override) { this.actor.system.saves.ref.value += this.actor.system.class.saveBonus }
      if (!this.actor.system.saves.frt.override) { this.actor.system.saves.frt.value += this.actor.system.class.saveBonus }
      if (!this.actor.system.saves.wil.override) { this.actor.system.saves.wil.value += this.actor.system.class.saveBonus }
      await this.actor.rollSavingThrow(save, options)
      this.actor.system.saves.ref.value = oldRef
      this.actor.system.saves.frt.value = oldFrt
      this.actor.system.saves.wil.value = oldWil
    }
  }

  // Define action for rolling grandstanding check.
  static async rollGrandstandingCheck (event, target) {
    event.preventDefault()
    if (XCCActorSheet.hasGrandstanded(this.actor)) { return }

    // Get roll options from the DCC system (handles CTRL-click dialog)
    const options = XCCActorSheet.fillRollOptions(event)

    // Get fame modifier
    const fame = this.actor.system?.rewards?.fame || 0
    let fameMod = 0
    let fameDie = (this.actor.system.details.sheetClass === 'sp-crypt-raider') ? '1d16' : '1d20'
    if (fame >= 81) {
      fameDie = DiceChain.bumpDie(fameDie, 2)
    } else if (fame >= 61) {
      fameDie = DiceChain.bumpDie(fameDie, 1)
    } else if (fame >= 41) {
      fameMod = 2
    } else if (fame >= 21) {
      fameMod = 1
    }

    // Active Effect contributions - see the rewards schema in xcc.js
    const dieSteps = this.actor.system.rewards?.grandstandingDieSteps || 0
    if (dieSteps) fameDie = DiceChain.bumpDie(fameDie, dieSteps)
    const effectMod = signedFormula(this.actor.system.rewards?.grandstandingMod)

    // Create terms for the DCC roll system. The crowd DC stays last - it is
    // peeled back off the assembled roll below.
    const terms = [
      {
        type: 'Die',
        label: game.i18n.localize('DCC.ActionDie'),
        formula: fameDie
      },
      {
        type: 'Die',
        label: game.i18n.localize('DCC.system.class.charismaDie'),
        formula: this.actor.system.class.charismaDie || '1d2'
      },
      {
        type: 'Modifier',
        label: game.i18n.localize('DCC.Modifier'),
        formula: ensurePlus(this.actor.system.abilities.per.mod + this.actor.system.details.level.value + fameMod)
      }
    ]
    if (effectMod) {
      terms.push({
        type: 'Compound',
        dieLabel: game.i18n.localize('DCC.Bonus'),
        modifierLabel: game.i18n.localize('DCC.Bonus'),
        formula: effectMod
      })
    }
    // Default crowd DC, from the world setting. parseInt guards an emptied
    // number input, which comes back null rather than the registered default.
    const crowdDCDefault = parseInt(game.settings.get(globals.id, 'grandstandingCrowdDC')) || 0
    terms.push({
      type: 'Modifier',
      label: game.i18n.localize('XCC.GrandstandingCrowd'),
      formula: ensurePlus(crowdDCDefault)
    })

    // Roll options for the DCC roll system
    const rollOptions = Object.assign(
      {
        title: game.i18n.localize('XCC.Grandstanding')
      },
      options
    )

    // Create and evaluate the roll using DCC system
    const roll = await game.dcc.DCCRoll.createRoll(terms, this.actor.getRollData(), rollOptions)
    // Read the crowd DC off the end rather than by index: a Compound bonus
    // term expands to a variable number of Roll terms.
    const crowdDC = parseInt(roll.terms.at(-2).operator + roll.terms.at(-1).number)
    roll.terms = roll.terms.slice(0, -2)
    await roll.evaluate()

    return XCCActorSheet.finishGrandstanding(this.actor, roll, crowdDC)
  }

  static rollAbilityCheck (event, target) {
    const ability = target.parentElement.dataset.ability
    const options = XCCActorSheet.fillRollOptions(event)

    // Luck checks are roll under unless the user explicitly clicks the modifier
    const rollUnder = (ability === 'lck') && (target.htmlFor !== 'system.abilities.lck.mod')
    Object.assign(options, {
      rollUnder
    })

    // Make a default ability check for non-perception checks
    if (ability !== 'per') return this.actor.rollAbilityCheck(ability, options)

    // Add the charisma die as a per-roll modifier
    const charismaDie = XCCActorSheet.classDieModifier(
      game.i18n.localize('DCC.system.class.charismaDie'), this.actor.system.class?.charismaDie)
    if (charismaDie) options.modifiers = [charismaDie]

    return this.actor.rollAbilityCheck(ability, options)
  }

  _onRender (context, options) {
    if (this.actor.system.class.saveBonus && this.actor.system.class.saveBonus > 0) {
      let element
      if (!this.actor.system.saves.ref.override) {
        element = this.parts.character.firstElementChild.querySelector('input[id="system.saves.ref.value"]')
        element.value = ensurePlus(parseInt(this.actor.system.saves.ref.value) + parseInt(this.actor.system.class.saveBonus))
      }
      if (!this.actor.system.saves.frt.override) {
        element = this.parts.character.firstElementChild.querySelector('input[id="system.saves.frt.value"]')
        element.value = ensurePlus(parseInt(this.actor.system.saves.frt.value) + parseInt(this.actor.system.class.saveBonus))
      }
      if (!this.actor.system.saves.wil.override) {
        element = this.parts.character.firstElementChild.querySelector('input[id="system.saves.wil.value"]')
        element.value = ensurePlus(parseInt(this.actor.system.saves.wil.value) + parseInt(this.actor.system.class.saveBonus))
      }
    }
    super._onRender(context, options)
  }
}

export default XCCActorSheetHalfElf
