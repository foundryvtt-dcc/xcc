/* eslint-disable import/no-absolute-path */
import XCCActorSheet from './xcc-actor-sheet.js'
import { ensurePlus, getCritTableResult, getFumbleTableResult } from '/systems/dcc/module/utilities.js'
import { applyAutomatedCardDamage } from '/systems/dcc/module/auto-apply-damage.mjs'
import { globals } from './settings.js'
import { buildCritRoll, buildFumbleRoll } from './xcc-utils.js'

class XCCActorSheetBrawler extends XCCActorSheet {
  static DEFAULT_OPTIONS = {
    position: {
      height: 670
    },
    actions: {
      rollUnarmedAttack: this.rollUnarmedAttack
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
    brawler: {
      id: 'brawler',
      template: globals.templatesPath + 'actor-partial-brawler.html'
    }
  }

  /** @inheritDoc */
  static CLASS_TABS = {
    sheet: {
      tabs: [
        { id: 'character', group: 'sheet', label: 'DCC.Character' },
        { id: 'equipment', group: 'sheet', label: 'DCC.Equipment' },
        { id: 'brawler', group: 'sheet', label: 'XCC.Brawler.ActorSheetBrawler' }
      ]
    }
  }

  static addHooksAndHelpers () {
    Handlebars.registerHelper('getBrawlerToHit', function (actor) {
      return actor.sheet.getBrawlerToHit()
    })

    Handlebars.registerHelper('getBrawlerDamage', function (actor) {
      return actor.sheet.getBrawlerDamage()
    })

    Handlebars.registerHelper('positiveOrZero', function (value) {
      // If the value starts with '-', return '+0', otherwise return the original value
      const stringValue = String(value)
      return stringValue.startsWith('-') ? '+0' : stringValue
    })

    Hooks.on('renderChatMessageHTML', (message, html) => XCCActorSheetBrawler.addDoubleOnesFumbleButton(message, html))
  }

  /**
   * Under an unarmed (two d16 attacks) attack that rolled a natural 1, offer
   * the fumble as a button: it only counts if both attacks rolled a 1, which
   * the judge has to call.
   */
  static addDoubleOnesFumbleButton (message, html) {
    const formula = message.getFlag(globals.id, 'doubleOnesFumble')
    if (!formula || !message.isContentVisible) return
    const actor = ChatMessage.getSpeakerActor(message.speaker)
    if (!actor?.canUserModify(game.user, 'update')) return

    const rolled = message.getFlag(globals.id, 'doubleOnesFumbleRolled') && !game.user.isGM
    html.querySelector('.message-content')?.insertAdjacentHTML('beforeend',
      `<div class="xcc-double-ones-fumble">
        <button type="button" data-action="xccRollDoubleOnesFumble"${rolled ? ' disabled' : ''}>${game.i18n.localize('XCC.Brawler.RollFumbleQuestion')}</button>
        <span>${game.i18n.localize('XCC.Brawler.OnlyDoubleOnes')}</span>
      </div>`)
    html.querySelector('[data-action="xccRollDoubleOnesFumble"]')?.addEventListener('click', async (event) => {
      event.preventDefault()
      const roll = await game.dcc.DCCRoll.createRoll(buildFumbleRoll(actor, formula).terms)
      await roll.evaluate()
      // DCC looks the result up on the fumble table from this flavor
      await roll.toMessage({
        speaker: message.speaker,
        flavor: `${game.i18n.localize('DCC.Fumble')} (Table 4-2: Fumbles)`,
        flags: { 'dcc.RollType': 'Fumble' }
      })
      if (message.isAuthor || game.user.isGM) await message.setFlag(globals.id, 'doubleOnesFumbleRolled', true)
    })
  }

  /** @inheritDoc */
  async _prepareContext (options) {
    // Update class link before default prepareContext to ensure it is correct
    if (this.actor.system.details.sheetClass !== 'brawler') {
      await this.actor.update({
        'system.class.classLink': await foundry.applications.ux.TextEditor.enrichHTML(game.i18n.localize('XCC.Brawler.ClassLink'), { relativeTo: this.actor })
      })
    }

    const context = await super._prepareContext(options)

    if (this.actor.system.details.sheetClass !== 'brawler') {
      await this.actor.update({
        'system.class.localizationPath': 'XCC.Brawler',
        'system.class.className': 'brawler',
        'system.details.sheetClass': 'brawler',
        'system.details.critRange': 20,
        'system.class.disapproval': 1,
        'system.config.attackBonusMode': 'autoPerAttack',
        'system.config.addClassLevelToInitiative': false,
        'system.config.showSpells': false
      })
    }

    return context
  }

  getBrawlerToHit () {
    const lck = String(this.actor.system.abilities.lck.mod)[0] === '-' ? '' : this.actor.system.abilities.lck.mod || ''
    const str = this.actor.system.abilities.str.mod || ''
    const ab = this.actor.system.details.attackBonus || ''
    return ab + ensurePlus(str + lck)
  }

  getBrawlerDamage () {
    const lck = String(this.actor.system.abilities.lck.mod)[0] === '-' ? '' : this.actor.system.abilities.lck.mod || ''
    const str = this.actor.system.abilities.str.mod || ''
    const die = this.actor.system.class.unarmedDamage || ''
    const ab = this.actor.system.details.attackBonus || ''
    return die + ensurePlus(ab) + ensurePlus(str + lck)
  }

  /**
   * Check if the actor is wearing armor that is too heavy for brawler abilities
   * @returns {boolean} True if equipped armor has check penalty <= -4
   */
  isArmorTooHeavy () {
    for (const armorItem of this.actor.itemTypes.armor) {
      if (armorItem.system.equipped && parseInt(armorItem.system.checkPenalty) <= -4) {
        return true
      }
    }
    return false
  }

  static async rollUnarmedAttack (event, target) {
    event.preventDefault()
    const options = XCCActorSheet.fillRollOptions(event)
    const type = XCCActorSheet.findDataset(target, 'itemId')

    const automateDamageFumblesCrits = game.settings.get('dcc', 'automateDamageFumblesCrits')
    const rollMode = game.settings.get('core', 'messageMode')
    // Accumulate all rolls for sending to the chat message
    const rolls = []
    // Attack roll
    options.targets = game.user.targets
    let critRange = 20
    let die = 'd14'
    if (type === 'xcc.brawler.unarmedRegular') {
      die = 'd16'
      critRange = 16
    }
    const toHit = this.getBrawlerToHit()
    /* If we don't have a valid formula, bail out here */
    if (!Roll.validate(toHit)) {
      console.error('Unarmed attack formula is invalid: ' + toHit)
      return {
        rolled: false,
        formula: toHit
      }
    }
    // Collate terms for the roll
    const terms = [
      {
        type: 'Die',
        label: game.i18n.localize('DCC.ActionDie'),
        formula: die,
        presets: [{ label: die, formula: die }]
      },
      {
        type: 'Compound',
        dieLabel: game.i18n.localize('DCC.DeedDie'),
        modifierLabel: game.i18n.localize('DCC.ToHit'),
        formula: toHit
      }
    ]

    /* Roll the Attack */
    const rollOptions = Object.assign(
      {
        title: game.i18n.localize('DCC.ToHit')
      },
      options
    )
    const attackRoll = await game.dcc.DCCRoll.createRoll(terms, Object.assign({ critical: critRange }, this.actor.getRollData()), rollOptions)
    await attackRoll.evaluate()

    // Adjust crit range if the die size was adjusted
    critRange += parseInt(game.dcc.DiceChain.calculateCritAdjustment(die, attackRoll.formula))

    const actionDieRollResult = attackRoll.dice[0].total
    attackRoll.dice[0].options.dcc = {
      upperThreshold: critRange
    }
    let deedDieRoll
    let deedDieRollResult = ''
    let deedDieFormula = ''
    if (attackRoll.dice.length > 1) {
      attackRoll.dice[1].options.dcc = {
        lowerThreshold: 2,
        upperThreshold: 3
      }
      // Create a proper Roll object for the deed die
      deedDieFormula = attackRoll.dice[1].formula
      deedDieRoll = Roll.fromTerms([attackRoll.dice[1]])
      deedDieRoll._total = attackRoll.dice[1].total
      deedDieRoll._evaluated = true
      deedDieRollResult = attackRoll.dice[1].total
    }
    /* Check for crit or fumble */
    // Fighting unarmed (two d16 attacks) only fumbles on double 1s, which a
    // single attack can't know about - so that option never fumbles on its own
    const fumble = (actionDieRollResult === 1) && type !== 'xcc.brawler.unarmedRegular'
    const naturalCrit = (actionDieRollResult >= critRange)
    const crit = (naturalCrit) && !this.isArmorTooHeavy()

    const attackRollResult = {
      actionDieRollResult,
      deedDieFormula,
      deedDieRollResult,
      deedDieRoll,
      crit,
      formula: game.dcc.DCCRoll.cleanFormula(attackRoll.terms),
      fumble,
      hitsAc: attackRoll.total,
      naturalCrit,
      roll: attackRoll,
      rolled: true,
      weaponDamageFormula: ensurePlus(this.getBrawlerDamage())
    }

    if (attackRollResult.naturalCrit) {
      options.naturalCrit = true
    }
    foundry.utils.mergeObject(attackRollResult.roll.options, { 'dcc.isAttackRoll': true, 'dcc.isUnarmedRoll': true })
    const attackRollHTML = await attackRollResult.roll.render()
    rolls.push(attackRollResult.roll)

    // Damage roll
    let damageRollFormula = attackRollResult.weaponDamageFormula
    if (attackRollResult.deedDieRollResult) {
      const rawDeedFormula = this.actor.system.details.attackBonus // e.g. "d4"
      const deedBonusStringComponent = ensurePlus(rawDeedFormula) // e.g. "+d4", this is what's in the damage formula from warrior bonus
      const deedNumericResult = attackRollResult.deedDieRollResult.toString() // e.g. "4"
      // Determine sign from how deed was added to formula, then append numeric result
      const replacementDeedValueString = (deedBonusStringComponent.startsWith('-') ? '-' : '+') + deedNumericResult // e.g. "+4"
      damageRollFormula = damageRollFormula.replace(deedBonusStringComponent, replacementDeedValueString)
    }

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

    // Deed roll result
    const { deedRollSuccess, deedNeedsHit } = XCCActorSheet.judgeDeed(attackRoll, options.targets)
    const deedNeedsHitNote = deedNeedsHit ? game.i18n.localize('DCC.DeedNeedsHitNote') : ''

    // Crit roll
    let critRollFormula = ''
    let critInlineRoll = ''
    let critPrompt = game.i18n.localize('DCC.RollCritical')
    let critRoll
    let critTableName = this.actor.system.attributes.critical?.table || ''
    let critText = ''
    const luckMod = ensurePlus(this.actor.system.abilities.lck.mod)
    if (attackRollResult.crit) {
      const { formula, terms: critTerms } = buildCritRoll(this.actor, `${this.actor.system.attributes.critical?.die || 'd4'}${luckMod}`)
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
        const critRollAnchor = critRoll.toAnchor({ classes: ['inline-dsn-hidden'], dataset: { damage: critRoll.total } }).outerHTML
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
    const inverseLuckMod = ensurePlus((parseInt(this.actor.system.abilities.lck.mod) * -1).toString())
    if (attackRollResult.fumble) {
      const { formula, terms: fumbleTerms } = buildFumbleRoll(this.actor, `${this.actor.system.attributes.fumble.die}${inverseLuckMod}`)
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
        const fumbleRollAnchor = fumbleRoll.toAnchor({ classes: ['inline-dsn-hidden'], dataset: { damage: fumbleRoll.total } }).outerHTML
        fumbleInlineRoll = await foundry.applications.ux.TextEditor.enrichHTML(`${fumbleRollAnchor} ${onPrep} ${fumbleTableName} ${fumbleText}`)
      }
    }

    const flags = {
      'dcc.isToHit': true,
      'dcc.automated': automateDamageFumblesCrits,
      'dcc.isBackstab': false,
      'dcc.isFumble': attackRollResult.fumble,
      'dcc.isCrit': attackRollResult.crit,
      'dcc.isNaturalCrit': attackRollResult.naturalCrit,
      'dcc.isMelee': true,
      'dcc.isUnarmed': true,
      ...XCCActorSheet.targetFlags(options.targets, XCCActorSheet.judgeHit(attackRoll, options.targets))
    }
    // A natural 1 fighting unarmed is only a fumble if the other attack rolls
    // a 1 too - offer the fumble roll as a button instead (see the hook below)
    if (actionDieRollResult === 1 && type === 'xcc.brawler.unarmedRegular') {
      flags[`${globals.id}.doubleOnesFumble`] = `${this.actor.system.attributes.fumble.die}${inverseLuckMod}`
    }
    game.dcc.FleetingLuck.updateFlags(flags, attackRollResult.roll)

    // Speaker object for the chat cards
    const speaker = ChatMessage.getSpeaker({ actor: this.actor })

    const messageData = {
      user: game.user.id,
      speaker,
      flavor: game.i18n.format('DCC.AttackRoll', { weapon: game.i18n.localize('XCC.Brawler.UnarmedAttack').toLowerCase() }),
      flags,
      rolls,
      system: {
        actorId: this.actor.id,
        attackRollHTML,
        damageInlineRoll,
        damagePrompt,
        damageRoll,
        damageRollFormula,
        critInlineRoll,
        critPrompt,
        critRoll,
        critRollFormula,
        critTableName,
        deedDieFormula,
        deedDieRoll,
        deedDieRollResult,
        deedRollSuccess,
        deedNeedsHitNote,
        fumbleInlineRoll,
        fumblePrompt,
        fumbleRoll,
        fumbleRollFormula,
        fumbleTableName,
        hitsAc: attackRollResult.hitsAc,
        targets: game.user.targets,
        weaponId: type,
        weaponName: game.i18n.localize('XCC.Brawler.UnarmedAttack').toLowerCase()
      }
    }
    await Hooks.callAll('dcc.rollWeaponAttack', rolls, messageData)

    messageData.content = await foundry.applications.handlebars.renderTemplate('systems/dcc/templates/chat-card-attack-result.html', { message: messageData })
    // Output the results
    ChatMessage.applyMode(messageData, rollMode)
    applyAutomatedCardDamage(await ChatMessage.create(messageData))
  }

  _onRender (context, options) {
    if (game.settings.get(globals.id, 'includeUnarmedInWeapons')) {
      // Add the Grapple item to the equipment section
      this.parts.equipment.querySelector('.weapon-list-header').outerHTML +=
        `<li class="grid-col-span-9 weapon grid-col-gap-5" data-item-id="xcc.brawler.unarmedRegular">
              <input type="checkbox" data-dtype="Boolean" checked="" disabled="" class="disabled">
              <img class="icon-filter" src="` + globals.imagesPath + 'game-icons-net/rock.svg" title="' + game.i18n.localize('XCC.Brawler.UnarmedRegularShort') + '" alt="' + game.i18n.localize('XCC.Brawler.UnarmedRegularShort') + `" width="22" height="22">
              <div class="attack-buttons">
                  <div class="rollable two-attack-button icon-filter" data-action="rollUnarmedAttack" data-drag="false" title="Roll" draggable="false">&nbsp;</div>
              </div>
              <input class="weapon-name" type="text" value="` + game.i18n.localize('XCC.Brawler.UnarmedRegularShort') + `" readonly="">
              <input class="disabled" type="text" value="` + this.getBrawlerToHit() + `" readonly="">
              <input class="weapon-damage disabled" type="text" value="` + this.getBrawlerDamage() + `" readonly="">
              <input class="weapon-notes disabled" type="text" value="` + game.i18n.localize('XCC.Brawler.UnarmedRegularNote') + `" readonly="">
              <div class="disabled">-</div>
          </li>
          <li class="grid-col-span-9 weapon grid-col-gap-5" data-item-id="xcc.brawler.unarmedFree">
              <input type="checkbox" data-dtype="Boolean" checked="" disabled="" class="disabled">
              <img class="icon-filter" src="` + globals.imagesPath + 'game-icons-net/rock.svg" title="' + game.i18n.localize('XCC.Brawler.UnarmedFreeShort') + '" alt="' + game.i18n.localize('XCC.Brawler.UnarmedFreeShort') + `" width="22" height="22">
              <div class="attack-buttons">
                  <div class="rollable free-attack-button icon-filter" data-action="rollUnarmedAttack" data-drag="false" title="Roll" draggable="false">&nbsp;</div>
              </div>
              <input class="weapon-name" type="text" value="` + game.i18n.localize('XCC.Brawler.UnarmedFreeShort') + `" readonly="">
              <input class="disabled" type="text" value="` + this.getBrawlerToHit() + `" readonly="">
              <input class="weapon-damage disabled" type="text" value="` + this.getBrawlerDamage() + `" readonly="">
              <input class="weapon-notes disabled" type="text" value="` + game.i18n.localize('XCC.Brawler.UnarmedFreeNote') + `" readonly="">
              <div class="disabled">-</div>
          </li>`
    }
    super._onRender(context, options)
  }
}
export default XCCActorSheetBrawler
