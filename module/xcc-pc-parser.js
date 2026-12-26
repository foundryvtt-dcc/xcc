/* global game, ui, CONFIG */
/* eslint-disable import/no-absolute-path */
import EntityImages from '/systems/dcc/module/entity-images.js'
import { abilityModifier, getFirstDie, getFirstMod } from '/systems/dcc/module/utilities.js'

/**
 *  Parses Player Stat Blocks (e.g. from Purple Sorcerer) into an Actor sheet
 *
 *  @param {string} pcString The player stat block to import
 *  @return {Array}          Array of player character objects to create
 **/
function parsePCs (pcString) {
  try {
    const pcObject = JSON.parse(pcString)
    return _parseJSONPCs(pcObject)
  } catch (e) {
    // console.error(e) // Debug only
    return _parseJSONPCs(_splitAndParsePlainPCsToJSON(pcString))
  }
}

/**
 *  Parses Purple Sorcerer JSON zero level character into a PC sheet
 *
 *  @param {Object} pcObject The JSON object to import
 *  @return {Array}          Array of character objects
 **/
function _parseJSONPCs (pcObject) {
  // A full 500 character JSON object has a 'characters' array at the root
  if (pcObject.characters) {
    return pcObject.characters.map(x => _parseJSONPCs(x)[0])
    // Otherwise we're looking at a JSON object representing a single character
  } else {
    const pc = {}
    if (pcObject.name) {
      pc.name = pcObject.name
    }
    pc['rewards.fame'] = pcObject?.rewards?.fame || 0
    pc['rewards.totalWealth'] = pcObject?.rewards?.totalWealth || 11
    pc['rewards.baseWealth'] = pcObject?.rewards?.baseWealth || 11
    pc['details.occupation.value'] = pcObject.occTitle ? pcObject.occTitle.trim() : ''
    pc['abilities.str.value'] = pcObject.strengthScore || 10
    pc['abilities.agl.value'] = pcObject.agilityScore || 10
    pc['abilities.sta.value'] = pcObject.staminaScore || 10
    pc['abilities.per.value'] = pcObject.personalityScore || 10
    pc['abilities.int.value'] = pcObject.intelligenceScore || 10
    pc['abilities.lck.value'] = pcObject.luckScore || 10
    pc['abilities.str.max'] = pc['abilities.str.value']
    pc['abilities.agl.max'] = pc['abilities.agl.value']
    pc['abilities.sta.max'] = pc['abilities.sta.value']
    pc['abilities.per.max'] = pc['abilities.per.value']
    pc['abilities.int.max'] = pc['abilities.int.value']
    pc['abilities.lck.max'] = pc['abilities.lck.value']
    pc['attributes.ac.value'] = pcObject.armorClass || 10
    if (pcObject.hitPoints) {
      pc['attributes.hp.value'] = pc['attributes.hp.max'] = Number(pcObject.hitPoints) || 0
    }
    let hitDice = '1d4'
    if (pcObject.className) {
      hitDice = CONFIG.DCC.hitDiePerClass[pcObject.className.toLowerCase()] || '1d4'
    }
    pc['attributes.hitDice.value'] = hitDice
    pc.items = []
    if (pcObject.weapons) {
      for (const weapon of pcObject.weapons) {
        // Split damage into component parts
        const damageWeapon = getFirstDie(weapon.attackDamage)
        const damageWeaponBonus = getFirstMod(weapon.name)
        const attackBonusWeapon = damageWeaponBonus

        pc.items.push({
          name: weapon.name,
          type: 'weapon',
          img: weapon.img,
          system: {
            attackBonusWeapon,
            toHit: weapon.attackMod || '+0',
            damage: weapon.attackDamage || '1d3',
            damageWeapon,
            damageWeaponBonus,
            melee: weapon.melee
          }
        })

        // If the weapon is a Dagger, or a Handaxe, then add (Ranged) version
        if (weapon.name === 'Dagger' || weapon.name === 'Handaxe') {
          pc.items.push({
            name: weapon.name + ' (Ranged)',
            type: 'weapon',
            img: EntityImages.imageForItem('weapon'),
            system: {
              toHit: weapon.attackMod || '+0',
              damage: weapon.attackDamage || (weapon.name === 'Handaxe' ? '1d6' : '1d4'),
              melee: false
            }
          })
        }
      }
    }

    if (pcObject.weapon && !pcObject.weapons) {
      pc.items.push({
        name: pcObject.weapon,
        type: 'weapon',
        img: EntityImages.imageForItem('weapon'),
        system: {
          toHit: pcObject.attackMod || '0',
          damage: pcObject.attackDamage || '1d3',
          melee: true // No way to know, but melee is most likely
        }
      })
      // If the weapon is a Dagger or ends with '(as dagger)', also add Dagger (Ranged)
      if (pcObject.weapon === 'Dagger' || pcObject.weapon === 'Handaxe') {
        pc.items.push({
          name: pcObject.weapon + ' (Ranged)',
          type: 'weapon',
          img: EntityImages.imageForItem('weapon'),
          system: {
            toHit: pcObject.attackMod || '+0',
            damage: pcObject.attackDamage || (pcObject.weapon === 'Handaxe' ? '1d6' : '1d4'),
            melee: false
          }
        })
      }
    }
    pc['attributes.speed.value'] = pcObject.speed || 30
    if (pcObject.initiative) {
      pc['attributes.init.value'] = pcObject.initiative
    }
    if (pcObject.saveReflex) {
      pc['saves.ref.value'] = pcObject.saveReflex
      pc['saves.ref.classBonus'] = pcObject.saveReflex
      if (pcObject.agilityScore) {
        const agilityMod = abilityModifier(pcObject.agilityScore)
        if (agilityMod !== 0) {
          pc['saves.ref.classBonus'] = parseInt(pcObject.saveReflex) + (agilityMod * -1)
        }
      }
    }
    if (pcObject.saveFort) {
      pc['saves.frt.value'] = pcObject.saveFort
      pc['saves.frt.classBonus'] = pcObject.saveFort
      if (pcObject.staminaScore) {
        const staminaMod = abilityModifier(pcObject.staminaScore)
        if (staminaMod !== 0) {
          pc['saves.frt.classBonus'] = parseInt(pcObject.saveFort) + (staminaMod * -1)
        }
      }
    }
    if (pcObject.saveWill) {
      pc['saves.wil.value'] = pcObject.saveWill
      pc['saves.wil.classBonus'] = pcObject.saveWill
      if (pcObject.personalityScore) {
        const personalityMod = abilityModifier(pcObject.personalityScore)
        if (personalityMod !== 0) {
          pc['saves.wil.classBonus'] = parseInt(pcObject.saveWill) + (personalityMod * -1)
        }
      }
    }

    // Attributes only in upper level exports
    // Alignment
    if (pcObject.alignment) {
      pc['details.alignment'] = pcObject.alignment
    }
    // Class
    if (pcObject.className) {
      pc['class.className'] = pcObject.className
    }
    // Level
    if (pcObject.level) {
      pc['details.level.value'] = pcObject.level
    }

    // Crit die and table
    if (pcObject.critDie) {
      pc['attributes.critical.die'] = pcObject.critDie
    }
    if (pcObject.critTable) {
      pc['attributes.critical.table'] = pcObject.critTable
    }
    // Spell Check
    if (pcObject.spellCheck) {
      pc['class.spellCheck'] = pcObject.spellCheck
    }
    // Action Die
    if (pcObject.actionDice) {
      pc['config.actionDice'] = pcObject.actionDice.replaceAll('+', ',')
    }
    // Attack Bonus
    if (pcObject.attackBonus) {
      pc['details.attackBonus'] = pcObject.attackBonus
    }
    // Armor
    if (pcObject.armorData) {
      pc['details.armorData'] = pcObject.armorData
      const armor = _parseArmor(pcObject.armorData)
      if (armor) {
        pc.items.push(armor)
      }
    }

    // Remaining character attributes go in notes until there is a better place
    let notes = ''
    // Equipment block
    if (pcObject.equipment || pcObject.equipment2 || pcObject.equipment3 || pcObject.tradeGood) {
      notes = notes + game.i18n.localize('DCC.Equipment') + ':<br/>'
      if (pcObject.equipment) {
        notes = notes + '  ' + pcObject.equipment + '<br/>'
        pc.items.push(_parseEquipmentItem(pcObject.equipment))
      }
      if (pcObject.equipment2) {
        notes = notes + '  ' + pcObject.equipment2 + '<br/>'
        pc.items.push(_parseEquipmentItem(pcObject.equipment2))
      }
      if (pcObject.equipment3) {
        notes = notes + '  ' + pcObject.equipment3 + '<br/>'
        pc.items.push(_parseEquipmentItem(pcObject.equipment3))
      }
      if (pcObject.tradeGood) {
        notes = notes + '  ' + pcObject.tradeGood + ' (' + game.i18n.localize('DCC.TradeGoods') + ')<br/>'
        if (pcObject.tradeGood.startsWith('Pack A & ')) {
          pcObject.tradeGood = pcObject.tradeGood.substring(9)
          addPackA(pc)
        } else if (pcObject.tradeGood.startsWith('Pack B & ')) {
          pcObject.tradeGood = pcObject.tradeGood.substring(9)
          addPackB(pc)
        } else if (pcObject.tradeGood.startsWith('Pack C & ')) {
          pcObject.tradeGood = pcObject.tradeGood.substring(9)
          addPackC(pc)
        } else if (pcObject.tradeGood.startsWith('Pack D & ')) {
          pcObject.tradeGood = pcObject.tradeGood.substring(9)
          addPackD(pc)
        } else if (pcObject.tradeGood.startsWith('Pack E & ')) {
          pcObject.tradeGood = pcObject.tradeGood.substring(9)
          addPackE(pc)
        }
        pc.items.push(_parseEquipmentItem(pcObject.tradeGood.capitalize()))
        notes = notes + '<br/>'
      }
    }
    // Other attributes if present
    if (pcObject.startingFunds) {
      notes = notes + game.i18n.localize('DCC.StartingFunds') + ': ' + pcObject.startingFunds + '<br/>'
      pc.items.push(_parseStartingFunds(pcObject.startingFunds))
    }
    if (pcObject.luckySign) {
      notes = notes + game.i18n.localize('DCC.BirthAugur') + ': ' + pcObject.luckySign + '<br/>'
      pc['details.birthAugur'] = pcObject.luckySign
    }
    if (pcObject.languages) {
      notes = notes + game.i18n.localize('DCC.Languages') + ': ' + pcObject.languages + '<br/>'
      pc['details.languages'] = pcObject.languages
    } else {
      pc['details.languages'] = 'English'
    }
    if (pcObject.racialTraits) {
      notes = notes + pcObject.racialTraits + '<br/>'
    }
    if (pcObject.spells) {
      notes = notes + '<br/>Spells:<br/>'
      for (const spell of pcObject.spells) {
        notes = notes + spell.level + ') ' + spell.name + '<br/>'
        pc.items.push({
          name: spell.name,
          img: EntityImages.imageForItem('spell'),
          type: 'spell',
          system: {
            level: spell.level,
            spellCheck: {
              die: '1d20',
              value: pcObject.spellCheck || '0'
            }
          }
        })
      }
    }
    if (pcObject.thiefSkills) {
      // Dump raw skills as notes
      notes = notes + '<br/>Skills:<br/>' + pcObject.thiefSkills.raw.replace(/\n/g, '<br/>')
      delete pcObject.thiefSkills.raw
      // Handle special case thief skills
      pc['class.backstab'] = pcObject.thiefSkills.backstab || '0'
      delete pcObject.thiefSkills.backstab
      pc['skills.castSpellFromScroll.die'] = `1${pcObject.thiefSkills.castSpellFromScroll || 'd10'}`
      delete pcObject.thiefSkills.castSpellFromScroll
      // Halflings use the sneakSilently and hideInShadowsSkills according to the generator
      pc['skills.sneakAndHide.value'] = pcObject.thiefSkills.sneakAndHide || pcObject.thiefSkills.sneakSilently || '0'
      delete pcObject.thiefSkills.sneakAndHide
      // Handle standard thief skills
      for (const skill in pcObject.thiefSkills) {
        pc[`skills.${skill}.value`] = pcObject.thiefSkills[skill] || '0'
      }
    }
    pc['details.notes.value'] = notes

    return [pc]
  }
}

/**
 * Splits a set of Purple Sorcerer plain text characters and parses each character
 *
 *  @param {String} pcString  The plain text characters to import
 *  @return {Object}          Object with character property that is an array of player character objects
 **/
function _splitAndParsePlainPCsToJSON (pcString) {
  pcString = pcString.replace(/[\n\r]+/g, '\n').replace(/[ \t]{2,}/g, ' ').replace(/^[ \t]+|[ \t]+$/g, '')

  const pcObjects = []

  // Match the start of either a zero level or an upper level stat block
  const matches = pcString.matchAll(/(0-level Occupation:\s+(.+)[;\n$]|(\w+)\s+(\w+)\s+\((\d+)\w+\s+level\)[\n$])/gm)

  let first = true
  let previousIndex = 0
  for (const match of matches) {
    const matchIndex = match.index
    // First iteration is the PSG header and not a character - skip it
    if (!first) {
      // Parse the previous character using the string up to the next section start
      const pcSection = pcString.substring(previousIndex, matchIndex)
      try {
        pcObjects.push(_parsePlainPCToJSON(pcSection))
      } catch (e) {
        ui.notifications.warn(game.i18n.localize('DCC.ParsePlayerWarning'))
        console.error(e)
      }
    }
    first = false

    previousIndex = matchIndex
  }

  // Parse the final character (if we found any)
  if (!first) {
    const pcSection = pcString.substring(previousIndex, pcString.length)
    try {
      pcObjects.push(_parsePlainPCToJSON(pcSection))
    } catch (e) {
      ui.notifications.warn(game.i18n.localize('DCC.ParsePlayerWarning'))
      console.error(e)
    }
  }

  return {
    characters: pcObjects
  }
}

/**
 * Parses Purple Sorcerer plain text character into a PC sheet
 *
 *  @param {String} pcString The plain text character to import
 *  @return {Array}          Player character object
 **/
function _parsePlainPCToJSON (pcString) {
  const pcObject = {}
  pcString = pcString.replace(/[\n\r]+/g, '\n').replace(/[ \t]{2,}/g, ' ').replace(/^[ \t]+|[ \t]+$/g, '')

  // Name is non-standard, but it's handy to be able to add it to the text before pasting
  pcObject.name = _firstMatch(pcString.match(/Name:\s+(.+)[;\n$]/))

  // Try parsing as a zero level first
  const occMatch = _firstMatch(pcString.match(/0-level Occupation:\s+(.+)[;\n$]/))
  pcObject.occTitle = occMatch ? occMatch.trim() : null

  pcObject.strengthScore = _firstMatch(pcString.match(/Strength:\s+(\d+)\s+\([+-]?\d+\)[;\n$]/))
  pcObject.agilityScore = _firstMatch(pcString.match(/Agility:\s+(\d+)\s+\([+-]?\d+\)[;\n$]/))
  pcObject.staminaScore = _firstMatch(pcString.match(/Stamina:\s+(\d+)\s+\([+-]?\d+\)[;\n$]/))
  pcObject.personalityScore = _firstMatch(pcString.match(/Personality:\s+(\d+)\s+\([+-]?\d+\)[;\n$]/))
  pcObject.intelligenceScore = _firstMatch(pcString.match(/Intelligence:\s+(\d+)\s+\([+-]?\d+\)[;\n$]/))
  pcObject.luckScore = _firstMatch(pcString.match(/Luck:\s+(\d+)\s+\([+-]?\d+\)[;\n$]/))

  pcObject.armorClass = _firstMatch(pcString.match(/AC:\s+(\d+)[;\n$]/))
  pcObject.hitPoints = _firstMatch(pcString.match(/HP:\s+(\d+)[;\n$]/))

  const weaponString = pcString.match(/Weapon:\s+(.*)[;\n$]/)
  const weapon = (weaponString && weaponString.length > 0) ? _parseWeapon(weaponString[1]) : null
  if (weapon) {
    pcObject.weapon = weapon.name
    pcObject.attackMod = weapon.system.toHit
    pcObject.attackDamage = weapon.system.damage
  }

  pcObject.speed = _firstMatch(pcString.match(/Speed:\s+(\d+)[;\n$]/))
  pcObject.initiative = _firstMatch(pcString.match(/Init:\s+([+-]?\d+)[;\n$]/))
  pcObject.saveReflex = _firstMatch(pcString.match(/Ref:\s+([+-]?\d+)[;\n$]/))
  pcObject.saveFort = _firstMatch(pcString.match(/Fort:\s+([+-]?\d+)[;\n$]/))
  pcObject.saveWill = _firstMatch(pcString.match(/Will:\s+([+-]?\d+)[;\n$]/))

  pcObject.equipment = null // _firstMatch(pcString.match(/Equipment:\s+(.*)[;\n$]/))
  pcObject.tradeGood = _firstMatch(pcString.match(/Trade good:\s+(.*)[;\n$]/))
  pcObject.startingFunds = _firstMatch(pcString.match(/Starting Funds:\s+(.*)[;\n$]/))
  pcObject.luckySign = _firstMatch(pcString.match(/Lucky sign:\s+(.*)[;\n$]/))
  pcObject.languages = _firstMatch(pcString.match(/Languages:\s+(.*)[;\n$]/))
  pcObject.racialTraits = _firstMatch(pcString.match(/Racial Traits:\s+(.*)[;\n$]/))

  // See if upper level fields are present
  if (!pcObject.occTitle) {
    const upperOccMatch = _firstMatch(pcString.match(/Occupation:\s+(.+)[;\n$]/))
    pcObject.occTitle = upperOccMatch ? upperOccMatch.trim() : null
    pcObject.armorClass = _firstMatch(pcString.match(/AC:\s+\((\d+)\)\*?/)) || pcObject.armorClass
    pcObject.armorData = _firstMatch(pcString.match(/AC:\s+\(\d+\)\*?\s+\((.*)\)/))
    pcObject.critDie = _firstMatch(pcString.match(/Crit Die\/Table:\s+(\d+d\d+)\/.*[;\n$]/))
    pcObject.critTable = _firstMatch(pcString.match(/Crit Die\/Table:\s+\d+d\d+\/(.*)[;\n$]/))
    pcObject.actionDice = _firstMatch(pcString.match(/Attack Dice:\s+((?:1d\d+\+?)+)[;\n$]/))
    pcObject.attackBonus = _firstMatch(pcString.match(/Base Attack Mod:\s+(.+)[;\n$]/))
    pcObject.spellCheck = _firstMatch(pcString.match(/Spells:\s+\(Spell Check:\s+d20([+-]\d+)\)/))

    const alignmentLevelClass = pcString.match(/(\w+)\s+(\w+)\s+\((\d+)\w+\s+level\)[\n$]/)
    if (alignmentLevelClass && alignmentLevelClass.length === 4) {
      pcObject.alignment = alignmentLevelClass[1][0].toLowerCase()
      pcObject.className = alignmentLevelClass[2]
      pcObject.level = alignmentLevelClass[3]
    }

    if (pcObject.spellCheck) {
      const spellsSection = _firstMatch(pcString.match(/Spells:\s+\(Spell Check:\s+d20[+-]\d+\)\n((?:.|\n)*)/))
      const spells = spellsSection.split('\n')
      pcObject.spells = []
      for (const spell of spells) {
        const levelName = spell.match(/(\d+)\)\s+(.*)$/)
        if (levelName) {
          pcObject.spells.push({
            level: levelName[1],
            name: levelName[2]
          })
        }
      }
    }

    const thiefSkills = _firstMatch(pcString.match(/Thief Skills:\n((?:.|\n)*)/))
    if (thiefSkills) {
      pcObject.thiefSkills = {
        raw: thiefSkills,
        backstab: _firstMatch(thiefSkills.match(/Backstab:\s+([+-]?\d+)\s+\([+-]?\d+\)/)),
        ..._parseThiefSkillValues(thiefSkills, pcObject),
        castSpellFromScroll: _firstMatch(thiefSkills.match(/Cast Spell From Scroll\s+\((d\d+)\)/))
      }
    }

    pcObject.weapons = []
    const weapon1String = pcString.match(/Occupation Weapon:[ \t]*([^\n].*?)(?:[;\n]|$)/)
    const weapon1 = (weapon1String && weapon1String.length > 0 && weapon1String[1].trim().length > 0) ? _parseWeapon(weapon1String[1].trim()) : null
    if (weapon1) {
      pcObject.weapons.push({
        name: weapon1.name,
        img: EntityImages.imageForItem('weapon'),
        attackMod: weapon1.system.toHit,
        attackDamage: weapon1.system.damage,
        melee: weapon1.system.melee
      })
    }
    const weapon2String = pcString.match(/Main Weapon:[ \t]*([^\n].*?)(?:[;\n]|$)/)
    const weapon2 = (weapon2String && weapon2String.length > 0 && weapon2String[1].trim().length > 0) ? _parseWeapon(weapon2String[1].trim()) : null
    if (weapon2) {
      pcObject.weapons.push({
        name: weapon2.name,
        img: EntityImages.imageForItem('weapon'),
        attackMod: weapon2.system.toHit,
        attackDamage: weapon2.system.damage,
        melee: weapon2.system.melee
      })
    }
    const weapon3String = pcString.match(/Secondary Weapon:[ \t]*([^\n].*?)(?:[;\n]|$)/)
    const weapon3 = (weapon3String && weapon3String.length > 0 && weapon3String[1].trim().length > 0) ? _parseWeapon(weapon3String[1].trim()) : null
    if (weapon3) {
      pcObject.weapons.push({
        name: weapon3.name,
        img: EntityImages.imageForItem('weapon'),
        attackMod: weapon3.system.toHit,
        attackDamage: weapon3.system.damage,
        melee: weapon3.system.melee
      })
    }
  }
  if (pcObject.occTitle) {
    const occLower = pcObject.occTitle.toLowerCase()
    // Set languages
    if (!pcObject.languages) pcObject.languages = 'English'
    if (pcObject.intelligenceScore > 7) {
      if (occLower.startsWith('halfling') && !pcObject.languages.includes('Halfling')) pcObject.languages += ', Halfling'
      else if ((occLower.startsWith('half-elf') || occLower.startsWith('elf')) && !pcObject.languages.includes('Elvish')) pcObject.languages += ', Elvish'
      else if (occLower.startsWith('gnome') && !pcObject.languages.includes('Gnomish')) pcObject.languages += ', Gnomish'
      else if (occLower.startsWith('dwarf') && !pcObject.languages.includes('Dwarven')) pcObject.languages += ', Dwarven'
      else if (occLower.startsWith('half-orc') && !pcObject.languages.includes('Orcish')) pcObject.languages += ', Orcish'
      else if (occLower.startsWith('nobility') && !pcObject.languages.includes('Latin')) pcObject.languages += ', Latin'
      if (pcObject.intelligenceScore > 17) pcObject.languages += ', +3 Languages (int)'
      else if (pcObject.intelligenceScore > 15) pcObject.languages += ', +2 Languages (int)'
      else if (pcObject.intelligenceScore > 12) pcObject.languages += ', +1 Language (int)'
    } else if (pcObject.intelligenceScore < 6) pcObject.languages = ' (can\'t read or write)'
    // Translator ignores int score and adds the language anyway
    if (occLower.startsWith('translator') && pcObject.intelligenceScore < 13) pcObject.languages += ', +1 Language (translator)'

    // Set base wealth according to occupation
    let baseWealth = 11
    if (occLower.includes('nobility')) {
      baseWealth = 25
    } else if (occLower.includes('er-do-well') || occLower.includes('slacker') || occLower.includes('drifter') || occLower.includes('college student') || occLower.includes('wayfarer')) {
      baseWealth = 1
    } else {
      baseWealth = 11
    }
    pcObject.rewards = {
      baseWealth,
      totalWealth: baseWealth,
      fame: 0
    }
  }

  return pcObject
}

/**
 * Return first match or null from a regex match result
 * @param {RegExpMatchArray} result result
 * @return {string} First matched group or null if no match
 */
function _firstMatch (result) {
  return (result && result.length > 0) ? result[1] : null
}

/**
 * Read the thief skills from a plain text stat block as sheet base values.
 *
 * Purple Sorcerer prints "Skill: TOTAL (MOD)", where TOTAL already includes MOD
 * (ability modifier, armor check penalty). The skill roll adds those itself, so
 * the base is TOTAL - MOD. Where the roll does not add one of them, it stays in
 * the base so the roll still matches the printed total.
 * @param {string} thiefSkills - The "Thief Skills:" section
 * @param {object} pcObject - The character parsed so far
 * @return {object} Base value (or null if not printed) by skill id
 */
function _parseThiefSkillValues (thiefSkills, pcObject) {
  const checkPenalty = parseInt(_parseArmor(pcObject.armorData || '')?.system.checkPenalty) || 0
  const agilityMod = pcObject.agilityScore ? abilityModifier(pcObject.agilityScore) : 0

  const baseValue = (label, notAddedByRoll = 0) => {
    const match = thiefSkills.match(new RegExp(`${label}:\\s+([+-]?\\d+)\\s+\\(([+-]?\\d+)\\)`))
    return match ? String(parseInt(match[1]) - parseInt(match[2]) + notAddedByRoll) : null
  }

  return {
    sneakSilently: baseValue('Sneak Silently'),
    // Halfling skill: rolls with neither an ability nor the check penalty
    sneakAndHide: baseValue('Sneak Silently', agilityMod + checkPenalty),
    // The roll adds the check penalty to sneaking and climbing, not to hiding
    // (only the Half-Elf sheet does, and the generator has no such class)
    hideInShadows: baseValue('Hide In Shadows', checkPenalty),
    pickPockets: baseValue('Pick Pocket'),
    climbSheerSurfaces: baseValue('Climb Sheer Surfaces'),
    pickLock: baseValue('Pick Lock'),
    findTrap: baseValue('Find Trap'),
    disableTrap: baseValue('Disable Trap'),
    forgeDocument: baseValue('Forge Document'),
    disguiseSelf: baseValue('Disguise Self'),
    readLanguages: baseValue('Read Languages'),
    handlePoison: baseValue('Handle Poison')
  }
}

function _parseWeapon (weaponString) {
  if (weaponString.length === 0) { return }
  const weaponData = weaponString.match(/^(.*)\s+(.+)\s+\((?:dmg\s+)?(.+)\)$/)
  if (weaponData && weaponData.length === 4) {
    // Check for melee/ranged BEFORE cleaning the name
    let melee = true
    if (weaponData[1].match(/ranged/)) {
      melee = false
    }

    // Extract dice notation from damage, handling deed replacement and additional text
    const damageText = weaponData[3].replace('deed', '@ab')
    let damage = damageText
    let specialNotes = ''

    // Match dice notation including @ab, but preserve descriptive text
    const diceMatch = damageText.match(/(\d*d\d+(?:[+-](?:\d+|@ab))*)(.*)/i)
    if (diceMatch) {
      damage = diceMatch[1]
      // If there's additional text after the dice notation, preserve it as special notes
      if (diceMatch[2] && diceMatch[2].trim().length > 0) {
        specialNotes = diceMatch[2].trim()
      }
    } else {
      // If no dice found, use the full text after deed replacement
      damage = damageText.split(' ')[0] // Take first word/expression only
      // Preserve any remaining text as special notes
      const remainingText = damageText.split(' ').slice(1).join(' ')
      if (remainingText.length > 0) {
        specialNotes = remainingText
      }
    }

    const name = weaponData[1].replace(/\s+melee/, '').replace(/\s+ranged/, '')
    const weapon = {
      name,
      img: EntityImages.imageForItem('weapon'),
      system: {
        toHit: weaponData[2],
        damage,
        melee
      }
    }

    // Add special notes to weapon description if present
    if (specialNotes.length > 0) {
      weapon.system.description = weapon.system.description || {}
      weapon.system.description.value = specialNotes
    }

    return weapon
  }

  return null
}

/**
 * Create an equipment item from a Purple Sorcerer equipment string.
 * Purple Sorcerer appends prices to equipment names (e.g. "Candle (1 cp)");
 * strip the trailing price parenthetical from the name and store it in the
 * item's currency value so the price survives import.
 * (Ported from the DCC system fix for foundryvtt-dcc/dcc#817.)
 * @param {string} equipmentString - The raw equipment or trade good text
 * @return {Object} Equipment item data
 */
function _parseEquipmentItem (equipmentString) {
  const item = {
    name: equipmentString,
    type: 'equipment',
    img: EntityImages.imageForItem('equipment')
  }
  const priceMatch = equipmentString.match(/^(.*?)\s*\((\d+)\s*(pp|ep|gp|sp|cp)\)\s*$/i)
  if (priceMatch) {
    item.name = priceMatch[1]
    item.system = { value: { [priceMatch[3].toLowerCase()]: priceMatch[2] } }
  }
  return item
}

function _parseArmor (armorString) {
  const armorFields = armorString.match(/(.*)\s+\(([+-]?\d+)\)\s+Check penalty\s+\(([+-]?\d+)\)\s+Fumble die\s+\((d\d+)\)/)

  if (armorFields && armorFields.length === 5) {
    return {
      name: armorFields[1],
      type: 'armor',
      img: EntityImages.imageForItem('armor'),
      system: {
        acBonus: armorFields[2],
        checkPenalty: armorFields[3],
        fumbleDie: '1' + armorFields[4]
      }
    }
  }

  return null
}

function _parseStartingFunds (startingFundsString) {
  const pp = _firstMatch(startingFundsString.match(/(\d+)\s+pp/)) || '0'
  const ep = _firstMatch(startingFundsString.match(/(\d+)\s+ep/)) || '0'
  const gp = _firstMatch(startingFundsString.match(/(\d+)\s+gp/)) || '0'
  const sp = _firstMatch(startingFundsString.match(/(\d+)\s+sp/)) || '0'
  const cp = _firstMatch(startingFundsString.match(/(\d+)\s+cp/)) || '0'
  return {
    name: 'Coins',
    type: 'treasure',
    img: EntityImages.imageForItem('treasure'),
    system: {
      value: {
        pp,
        ep,
        gp,
        sp,
        cp
      },
      isCoins: true
    }
  }
}

/**
 * Add Pack A items to character
 * @param {Object} pc - The player character object
 */
function addPackA (pc) {
  // Add Pack A items
  pc.items.push({
    name: 'Armored Jacket',
    type: 'armor',
    img: EntityImages.imageForItem('armor'),
    system: {
      acBonus: '+1',
      checkPenalty: '-1',
      fumbleDie: '1d6'
    }
  })

  pc.items.push({
    name: 'Backpack',
    type: 'equipment',
    img: EntityImages.imageForItem('equipment')
  })

  pc.items.push({
    name: 'Rope, 20’',
    type: 'equipment',
    img: EntityImages.imageForItem('equipment')
  })

  pc.items.push({
    name: 'Sports Bottle',
    type: 'equipment',
    img: EntityImages.imageForItem('equipment')
  })

  pc.items.push({
    name: 'Ration Bar',
    type: 'equipment',
    img: EntityImages.imageForItem('equipment')
  })

  pc.items.push({
    name: 'Flashlight, Combat',
    type: 'equipment',
    img: EntityImages.imageForItem('equipment')
  })
}

/**
 * Add Pack B items to character
 * @param {Object} pc - The player character object
 */
function addPackB (pc) {
  pc.items.push({
    name: 'Leather',
    type: 'armor',
    img: EntityImages.imageForItem('armor'),
    system: {
      acBonus: '+2',
      checkPenalty: '-1',
      fumbleDie: '1d8'
    }
  })

  pc.items.push({
    name: 'Backpack',
    type: 'equipment',
    img: EntityImages.imageForItem('equipment')
  })

  pc.items.push({
    name: 'Rope, 50’',
    type: 'equipment',
    img: EntityImages.imageForItem('equipment')
  })

  pc.items.push({
    name: 'Grappling Hook',
    type: 'equipment',
    img: EntityImages.imageForItem('equipment')
  })

  pc.items.push({
    name: 'Iron Rations, per day',
    type: 'equipment',
    img: EntityImages.imageForItem('equipment')
  })

  pc.items.push({
    name: 'Battery Lantern',
    type: 'equipment',
    img: EntityImages.imageForItem('equipment')
  })
}

/**
 * Add Pack C items to character
 * @param {Object} pc - The player character object
 */
function addPackC (pc) {
  pc.items.push({
    name: 'Leather',
    type: 'armor',
    img: EntityImages.imageForItem('armor'),
    system: {
      acBonus: '+2',
      checkPenalty: '-1',
      fumbleDie: '1d8'
    }
  })

  pc.items.push({
    name: 'Backpack',
    type: 'equipment',
    img: EntityImages.imageForItem('equipment')
  })

  pc.items.push({
    name: 'Crowbar',
    type: 'equipment',
    img: EntityImages.imageForItem('equipment')
  })

  pc.items.push({
    name: 'Expandable Pole, 10-foot',
    type: 'equipment',
    img: EntityImages.imageForItem('equipment')
  })

  pc.items.push({
    name: 'Flashlight, Combat',
    type: 'equipment',
    img: EntityImages.imageForItem('equipment')
  })
}

/**
 * Add Pack D items to character
 * @param {Object} pc - The player character object
 */
function addPackD (pc) {
  pc.items.push({
    name: 'Chainmail Shirt',
    type: 'armor',
    img: EntityImages.imageForItem('armor'),
    system: {
      acBonus: '+4',
      checkPenalty: '-2',
      fumbleDie: '1d10'
    }
  })

  pc.items.push({
    name: 'Shield',
    type: 'armor',
    img: EntityImages.imageForItem('armor'),
    system: {
      acBonus: '+1',
      checkPenalty: '-1',
      fumbleDie: '1d4'
    }
  })

  pc.items.push({
    name: 'Backpack',
    type: 'equipment',
    img: EntityImages.imageForItem('equipment')
  })

  pc.items.push({
    name: 'Iron Spikes, each',
    type: 'equipment',
    quantity: 3,
    img: EntityImages.imageForItem('equipment')
  })

  pc.items.push({
    name: 'Mallet',
    type: 'equipment',
    img: EntityImages.imageForItem('equipment')
  })

  pc.items.push({
    name: 'Handaxe',
    type: 'weapon',
    img: EntityImages.imageForItem('weapon'),
    system: {
      toHit: '+0',
      damage: '1d6',
      melee: true
    }
  })

  pc.items.push({
    name: 'Handaxe (Ranged)',
    type: 'weapon',
    img: EntityImages.imageForItem('weapon'),
    system: {
      toHit: '+0',
      damage: '1d6',
      melee: false
    }
  })
}

/**
 * Add Pack E items to character
 * @param {Object} pc - The player character object
 */
function addPackE (pc) {
  pc.items.push({
    name: 'Composite Sport, Light',
    type: 'armor',
    img: EntityImages.imageForItem('armor'),
    system: {
      acBonus: '+3',
      checkPenalty: '-2',
      fumbleDie: '1d10'
    }
  })

  pc.items.push({
    name: 'Backpack, Waterproof',
    type: 'equipment',
    img: EntityImages.imageForItem('equipment')
  })

  pc.items.push({
    name: 'Alchemist Charge',
    type: 'equipment',
    img: EntityImages.imageForItem('equipment')
  })

  pc.items.push({
    name: 'Smoke Bomb',
    type: 'equipment',
    img: EntityImages.imageForItem('equipment')
  })

  pc.items.push({
    name: 'Holy water, 1 vial',
    type: 'equipment',
    img: EntityImages.imageForItem('equipment')
  })

  pc.items.push({
    name: 'Holy Symbol, Silver',
    type: 'equipment',
    img: EntityImages.imageForItem('equipment')
  })

  pc.items.push({
    name: 'Bento box lunch',
    type: 'equipment',
    img: EntityImages.imageForItem('equipment')
  })

  pc.items.push({
    name: 'Mineral water, 1 bottle',
    type: 'equipment',
    img: EntityImages.imageForItem('equipment')
  })

  pc.items.push({
    name: 'Spellphone',
    type: 'equipment',
    img: EntityImages.imageForItem('equipment')
  })
}

export default parsePCs
