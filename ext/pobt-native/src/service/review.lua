-- The build's review ("review.<op>"): what is wrong with the open build, worst first, each with what to do about it.
-- `s` is service.lua's shared table.
--
-- Every judgement here stands on what Path of Building has worked out: its output (calcsTab.mainOutput: resistances
-- and their caps, pools, costs, the charm limit), its sidebar's warnings (controls.warnings), its points line and the
-- level it says the points need (controls.pointDisplay), the main skill it calculates (its supports, whether it is
-- disabled and why), which supports its Skills tab marks inactive, and the keystones the calculation took. Little is
-- calculated again: the other skills when the main one deals no damage, and the main one without Barrage when it is used.
-- What is added is only where a number is too low for the level, the way a player reads it.
--
-- The rules were first worked out in pob-redux's build health check (bridge.lua's sanity_check and antiSynergies,
-- MIT, Copyright (c) 2026 Judd); this is POBT's own code over POB's data. The two that calculate are Path of Assistant's
-- (backend/app/pob_engine/headless.lua, MIT, Copyright (c) 2026 Arif Taha Bülbül).
return function(s)
	local ops = { }

	local RANK = { high = 3, medium = 2, low = 1 }

	-- POB's colour codes taken out of `text`.
	local function plain(text)
		return (tostring(text or ""):gsub("%^x%x%x%x%x%x%x", ""):gsub("%^%d", ""))
	end

	-- `v` as POB's sidebar formats stat `stat` (its entry in the display stats), colour codes left out.
	local function formatted(b, stat, v)
		for _, data in ipairs(b.displayStats or { }) do
			if data.stat == stat and not data.childStat then
				return plain(b:FormatStat(data, v))
			end
		end
		return tostring(math.floor(v + 0.5))
	end

	-- The label POB's sidebar gives stat `stat`.
	local function label(b, stat)
		for _, data in ipairs(b.displayStats or { }) do
			if data.stat == stat and data.label then
				return data.label
			end
		end
		return stat
	end

	local function num(v)
		return type(v) == "number" and v or 0
	end

	-- The item in slot `name`, when the slot is shown and holds one.
	local function itemIn(t, name)
		local slot = t and t.slots[name]
		if slot and not slot.inactive and (not slot.IsShown or slot:IsShown()) and (slot.selItemId or 0) ~= 0 then
			return t.items[slot.selItemId]
		end
	end

	-- One level of severity lower: what the campaign excuses.
	local function softer(severity)
		return severity == "high" and "medium" or "low"
	end

	-- The damage of the skill `output` is of: its own, or its minion's.
	local function damageOf(output)
		for _, out in ipairs({ output, type(output.Minion) == "table" and output.Minion or nil }) do
			for _, stat in ipairs({ "CombinedDPS", "TotalDPS", "TotalDot" }) do
				if num(out[stat]) > 0 then
					return out[stat]
				end
			end
		end
		return 0
	end

	-- `f(b)`'s answer, kept while the build's calculation stays the same, calculated with POB's caches put aside; nil when
	-- POB fails at it (a finding less, not a review that fails).
	local kept = { }
	local function measured(what, f)
		local b = s.build()
		local k = kept[what]
		if not k or k.calcsTab ~= b.calcsTab or k.revision ~= b.outputRevision then
			local ok, res = pcall(s.conditions.with, { self = { }, enemy = { } }, function() return f(b) end)
			k = { calcsTab = b.calcsTab, revision = b.outputRevision, res = ok and res or nil }
			kept[what] = k
		end
		return k.res
	end

	-- The socket group whose skill deals the most damage, the main one aside: `{ group, name, dps }`, nil when none deals
	-- any. An attack POB adds itself (a weapon's basic attack) counts only once it has supports.
	local function strongest(b)
		local calcs, saved, best = b.calcsTab.calcs, b.mainSocketGroup, nil
		for index, group in ipairs(b.skillsTab.socketGroupList) do
			if index ~= saved and group.enabled ~= false and group.slotEnabled ~= false and (group.source ~= "Default Attack" or #group.gemList > 1) then
				b.mainSocketGroup = index
				local ok, dps, name = pcall(function()
					local env = calcs.initEnv(b, "CALCULATOR")
					calcs.perform(env)
					local skill = env.player.mainSkill
					if not skill or s.skillFlags(skill).disable then
						return 0
					end
					return damageOf(env.player.output), skill.activeEffect.grantedEffect.name
				end)
				b.mainSocketGroup = saved
				if ok and dps > (best and best.dps or 0) then
					best = { group = index, name = name, dps = dps }
				end
			end
		end
		return best
	end

	-- `stat` with every Barrage off; nil without one, or with one in the main skill's own group, where another skill could
	-- become the main one.
	local function withoutBarrage(b, stat)
		local gems = { }
		for index, group in ipairs(b.skillsTab.socketGroupList) do
			for _, gem in ipairs(group.enabled ~= false and group.slotEnabled ~= false and group.gemList or { }) do
				if gem.enabled and gem.skillId == "BarragePlayer" then
					if index == b.mainSocketGroup then
						return nil
					end
					gems[#gems + 1] = gem
				end
			end
		end
		if #gems == 0 then
			return nil
		end
		for _, gem in ipairs(gems) do
			gem.enabled = false
		end
		local ok, _, out = pcall(b.calcsTab.calcs.getMiscCalculator, b)
		for _, gem in ipairs(gems) do
			gem.enabled = true
		end
		return ok and num(out[stat]) or nil
	end

	-- The review: `{ findings = { { id, severity, area, message, fix, code, fixCode, args } }, level, endgame }`, worst
	-- first. `message` and `fix` are English in POB's terms (for agents and the log); the screens say them in their
	-- language by `code` and `fixCode` (the kind of finding and of fix) and `args` (its names and numbers, POB's own
	-- text where POB said it; a list of names, or of `{ name, level }`). `id` stays the same while the finding stays, so
	-- a build can keep the ones its user chose to ignore. One a click can fix has `action`, the operation that does:
	-- `{ op, args }`.
	function ops.read()
		local b = s.build()
		local output = b.calcsTab and b.calcsTab.mainOutput or { }
		local env = b.calcsTab and b.calcsTab.mainEnv
		local player = env and env.player
		local modDB = player and player.modDB
		local mainSkill = player and player.mainSkill
		local t = b.itemsTab
		local level = b.characterLevel or 1
		-- PoE2's POB has charm slots, PoE1's has none: what differs between the games follows from that
		local poe2 = t and t.slots["Charm 1"] ~= nil or false
		-- Still in the campaign: POB's estimate of where the build is from its points (Build.lua's
		-- EstimatePlayerProgress: an act, or "Endgame"), at a level the campaign usually ends after
		local endgame = b.Act == nil or b.Act == "Endgame" or level >= (poe2 and 65 or 70)
		local keystones = env and env.keystonesAdded or { }
		local ci = (modDB and modDB:Flag(nil, "ChaosInoculation")) or output.ChaosInoculation or false
		local findings = { }

		-- `fixCode`: the kind of fix, when it is not the finding's own (one of the other game's, or of a kind of POB's
		-- warnings)
		local function add(id, severity, area, code, args, message, fix, fixCode)
			findings[#findings + 1] = { id = id, severity = severity, area = area, code = code, args = args or { }, message = message, fix = fix,
				fixCode = fixCode or code }
		end
		-- the kind of fix for PoE2, where it differs from PoE1's
		local function forGame(code)
			return poe2 and code .. "Poe2" or code
		end

		-- Resistances under their cap: what POB says is missing (`Missing<element>Resist`, the cap less the
		-- resistance). Still in the campaign, POB's penalty is the endgame's unless the configuration says otherwise,
		-- so a gap there counts for less.
		for _, elem in ipairs({ "Fire", "Cold", "Lightning" }) do
			local stat = elem .. "Resist"
			local v, gap = output[stat], output["Missing" .. stat]
			if type(v) == "number" and type(gap) == "number" and gap > 0 then
				local max = v + gap
				local severity = gap > 25 and "high" or "medium"
				if not endgame then
					severity = softer(severity)
				end
				local name = label(b, stat)
				add("resist:" .. stat, severity, "resistances", "resist",
					{ name, formatted(b, stat, v), formatted(b, stat, max) },
					string.format("%s is %s, under its cap of %s", name, formatted(b, stat, v), formatted(b, stat, max)),
					poe2 and "Add resistance on rings, amulet, belt, boots and gloves, or a rune in an armour's socket, until it reaches its cap."
						or "Add resistance suffixes on rings, amulet, belt, boots, gloves and helmet, or a resistance flask, until it reaches its cap.", forGame("resist"))
			end
		end
		-- Chaos resistance below zero, unless Chaos Inoculation makes the build immune.
		if not ci and type(output.ChaosResist) == "number" and output.ChaosResist < 0 then
			add("resist:ChaosResist", "low", "resistances", "chaosResist",
				{ label(b, "ChaosResist"), formatted(b, "ChaosResist", output.ChaosResist) },
				string.format("%s is %s", label(b, "ChaosResist"), formatted(b, "ChaosResist", output.ChaosResist)),
				poe2 and "Chaos damage takes twice as much energy shield. Add chaos resistance on rings, amulet or belt."
					or "Chaos damage goes past energy shield to life. Add chaos resistance on rings, amulet, belt or an Amethyst Flask.", forGame("chaosResist"))
		end

		-- Passive points against the level: POB says which level the points need ("Required Level: 92"); a level set
		-- by hand under it cannot have them, a level well over it has points left. When POB sets the level from the
		-- points itself (its auto mode) the two always agree.
		local required = tonumber(((b.controls.pointDisplay and b.controls.pointDisplay.req) or ""):match("Required Level:%s*(%d+)"))
		if required and not b.characterLevelAutoMode then
			if required > level then
				add("points:over", "high", "passives", "pointsOver", { required, level },
					string.format("The passives allocated need level %d, but the build is level %d", required, level),
					"Raise the character level, or refund passives until the points fit the level.")
			elseif level - required >= 2 and required < 100 then
				local left = level - required
				add("points:unspent", left >= 5 and "medium" or "low", "passives", "pointsUnspent", { left, level },
					string.format("About %d passive points are left to spend at level %d", left, level),
					"Allocate them on the Tree page: Node power shows which passives add the most.")
			end
		end

		-- Ascendancy points against the level: the labyrinths (PoE1) and trials (PoE2) a character of that level has
		-- usually done.
		local spec = b.spec
		if spec then
			local _, ascUsed = spec:CountAllocNodes()
			ascUsed = ascUsed or 0
			local expected
			if poe2 then
				expected = level >= 75 and 8 or level >= 60 and 6 or level >= 38 and 4 or level >= 22 and 2 or 0
			else
				expected = level >= 75 and 8 or level >= 68 and 6 or level >= 55 and 4 or level >= 33 and 2 or 0
			end
			local ascended = (spec.curAscendClassId or 0) ~= 0 and spec.curAscendClassName ~= "None"
			if expected > 0 and not ascended then
				add("asc:none", "medium", "ascendancy", "ascNone", { level },
					string.format("No ascendancy chosen at level %d", level),
					poe2 and "Choose the ascendancy on the Tree page: the Trials of Ascendancy give its points from Act 2."
						or "Choose the ascendancy on the Tree page: the Labyrinth gives its points from Act 3.", forGame("ascNone"))
			elseif ascended and ascUsed < expected then
				add("asc:under", "medium", "ascendancy", "ascUnder", { ascUsed, expected, level },
					string.format("%d ascendancy points allocated; level %d usually has %d", ascUsed, level, expected),
					"Allocate the ascendancy points on the Tree page.")
			elseif ascUsed > expected and ascUsed > 0 then
				add("asc:over", "low", "ascendancy", "ascOver", { ascUsed, expected, level },
					string.format("%d ascendancy points allocated; level %d usually has %d", ascUsed, level, expected),
					poe2 and "Fine for a plan; to play it at this level, refund the points the trials have not given yet."
						or "Fine for a plan; to play it at this level, refund the points the labyrinths have not given yet.", forGame("ascOver"))
			end
		end

		-- The main skill: disabled (POB's reason), or supported by fewer gems than the level allows.
		local mainGroup = b.skillsTab and b.skillsTab.socketGroupList[b.mainSocketGroup]
		local skillName = mainSkill and mainSkill.activeEffect and mainSkill.activeEffect.grantedEffect and mainSkill.activeEffect.grantedEffect.name or ""
		local flags = s.skillFlags(mainSkill)
		-- no skill in use at all: what is shown is a bare weapon's attack
		local anySkill = false
		for _, group in ipairs(b.skillsTab and b.skillsTab.socketGroupList or { }) do
			if group.enabled ~= false and group.slotEnabled ~= false and #(group.displaySkillList or { }) > 0 then
				anySkill = true
				break
			end
		end
		if not anySkill then
			add("main:none", "high", "main skill", "skillNone", { },
				"No skill gem is in use: the damage shown is a plain weapon attack's",
				"Add a skill gem on the Skills page, or enable a socket group.")
		end
		if skillName ~= "" and flags.disable then
			local reason = plain(mainSkill.disableReason or "")
			add("main:disabled", "high", "main skill", "mainDisabled", { skillName, reason },
				string.format("Path of Building disables the main skill %s: %s", skillName, reason),
				"Equip what the skill needs, or choose another main skill.")
		elseif skillName ~= "" and mainGroup and not mainGroup.source then
			local damage = damageOf(output) > 0
			local supports = math.max(#(mainSkill.effectList or { }) - 1, 0)
			local expected
			if poe2 then
				expected = level >= 65 and 4 or level >= 45 and 3 or level >= 8 and 2 or 0
			else
				expected = level >= 85 and 5 or level >= 68 and 4 or level >= 30 and 3 or level >= 8 and 2 or 0
			end
			if damage and supports < expected then
				local short = expected - supports
				local severity = short >= 2 and "high" or (expected >= 5 and "low" or "medium")
				add("main:supports", severity, "supports", "supportsFew", { skillName, supports, expected, level },
					string.format("The main skill %s has %d supports; level %d can usually link %d", skillName, supports, level, expected),
					poe2 and "Add support gems to its sockets (a Jeweller's Orb adds a socket); the Skills page ranks the supports."
						or "Link it in more sockets (a 5- or 6-link body armour or two-handed weapon); the Skills page ranks the supports.", forGame("supportsFew"))
			end
		end

		-- A main skill that deals no damage (an aura, a banner) while another does: every number shown, and every search by
		-- damage, is about nothing. Not said of a build whose Full DPS has damage, nor of one no skill of which deals any.
		if skillName ~= "" and not flags.disable and damageOf(output) == 0 and num(output.FullDPS) == 0 then
			local other = measured("strongest", strongest)
			if other then
				add("main:noDamage", "high", "main skill", "mainNoDamage", { skillName, other.name, formatted(b, "CombinedDPS", other.dps) },
					string.format("The main skill %s deals no damage; %s does (%s DPS)", skillName, other.name, formatted(b, "CombinedDPS", other.dps)),
					string.format("Make %s the main skill: the DPS, and what POBT ranks by it, are the main skill's.", other.name))
				findings[#findings].action = { op = "skills.setMain", args = { group = other.group } }
			end
		end

		-- Barrage: POB counts its repeats in every use of the skill, in play only the uses it empowers have them.
		if poe2 and skillName ~= "" and not flags.disable then
			local stat = num(output.FullDPS) > 0 and "FullDPS" or "CombinedDPS"
			local with = num(output[stat])
			local without = with > 0 and measured("barrage", function() return withoutBarrage(b, stat) end)
			if without and without < with * 0.99 then
				add("main:barrage", "low", "main skill", "barrage", { label(b, stat), formatted(b, stat, with), formatted(b, stat, without) },
					string.format("%s %s counts Barrage's repeats in every use; without Barrage it is %s", label(b, stat), formatted(b, stat, with), formatted(b, stat, without)),
					"Only the uses Barrage empowers repeat. Turn Barrage off on the Skills page to see and compare the others.")
			end
		end

		-- Supports that do nothing: those POB's Skills tab lists as inactive, "Cannot apply to any of the active
		-- skills" or "Superseded" (a stronger copy of it applies), in enabled groups.
		for gi, group in ipairs(b.skillsTab and b.skillsTab.socketGroupList or { }) do
			if group.enabled ~= false and group.slotEnabled ~= false and #(group.displaySkillList or { }) > 0 then
				local name = group.displayLabel or group.label or ""
				for _, gem in ipairs(group.gemList or { }) do
					local effect = gem.gemData and gem.gemData.grantedEffect or gem.grantedEffect
					if effect and effect.support and gem.enabled ~= false then
						local shown = gem.displayEffect or gem
						local reason = shown.superseded and "Superseded"
							or (not shown.isSupporting or not next(shown.isSupporting)) and "Cannot apply to any of the active skills"
							or nil
						if reason then
							local gemName = (gem.gemData and gem.gemData.name) or effect.name or gem.nameSpec or ""
							add("support:" .. gi .. ":" .. gemName, gi == b.mainSocketGroup and "high" or "medium", "supports", "supportDead",
								{ gemName, name, reason },
								string.format("%s in %s does nothing: %s", gemName, name, reason),
								"Replace it with a support that applies; the Skills page ranks the supports.")
						end
					end
				end
			end
		end

		-- Gems and items the level cannot use yet, each kind as one finding: the gems by name and level, the items by
		-- name and the level they need.
		-- (the screens get each as `{ name, level }`, to say its name in their language)
		local function named(list)
			local out = { }
			for i, v in ipairs(list) do
				out[i] = string.format("%s (%d)", v.name, v.level)
			end
			return table.concat(out, ", ")
		end
		local gems, mainGem = { }, false
		for gi, group in ipairs(b.skillsTab and b.skillsTab.socketGroupList or { }) do
			if group.enabled ~= false and not group.source then
				for _, gem in ipairs(group.gemList or { }) do
					if gem.enabled ~= false and gem.gemData and (gem.reqLevel or 0) > level then
						gems[#gems + 1] = { name = gem.gemData.name or gem.nameSpec or "", level = gem.reqLevel }
						mainGem = mainGem or gi == b.mainSocketGroup
					end
				end
			end
		end
		if #gems > 0 then
			add("gemLevel", mainGem and "high" or "medium", "requirements", "gemLevel", { #gems, level, gems },
				string.format("Gems that need a higher level than %d: %s", level, named(gems)),
				"Lower the gems' levels on the Skills page, or raise the character level.")
		end
		local items = { }
		if t then
			for _, slot in ipairs(t.orderedSlots or { }) do
				local item = itemIn(t, slot.slotName)
				local req = item and item.requirements and item.requirements.level
				if type(req) == "number" and req > level then
					items[#items + 1] = { name = item.title or item.name or "", level = req }
				end
			end
		end
		if #items > 0 then
			add("itemLevel", "high", "requirements", "itemLevel", { #items, level, items },
				string.format("Items that need a higher level than %d: %s", level, named(items)),
				"Equip items of a lower level, or raise the character level.")
		end

		-- POB's own warnings (its sidebar's), each put where it belongs. A skill's cost the build cannot pay is
		-- worst when it is the main skill's.
		for _, raw in ipairs(b.controls.warnings and b.controls.warnings.lines or { }) do
			local line = plain(raw)
			local id = "pob:" .. line:gsub("%d+", "#")
			-- PoE2's Spirit: POB says it is negative, here with how much is reserved over what there is
			if line == "Your unreserved Spirit is negative" and num(output.SpiritUnreserved) < 0 then
				local total, over = num(output.Spirit), -num(output.SpiritUnreserved)
				add(id, "high", "cost", "spiritOver", { over, total + over, total },
					string.format("%d Spirit short: %d reserved of %d", over, total + over, total),
					"Turn off a persistent skill you do not use, reserve more efficiently, or get more Spirit (an amulet or body armour, the campaign's rewards).")
			elseif line:find("^You do not have enough ") then
				add(id, (skillName ~= "" and line:find(skillName, 1, true)) and "high" or "medium", "cost", "pob", { line }, line,
					"Free up the pool: reserve less (or more efficiently), add to the pool, or lower the skill's cost.", "pobCost")
			elseif line:find("requirement of ", 1, true) then
				add(id, "high", "requirements", "pob", { line }, line,
					"Add that attribute on gear or passives, or use what needs less of it.", "pobRequirements")
			elseif line:find("too many", 1, true) then
				add(id, "high", "passives", "pob", { line }, line, "Refund passives until Path of Building's points line fits.", "pobPassives")
			elseif line:find("available", 1, true) or line:find("exceeds in game limit", 1, true) then
				add(id, "low", "pob", "pob", { line }, line, "Path of Building shows this in its sidebar's warnings.", "pobNote")
			else
				add(id, "medium", "pob", "pob", { line }, line, "Path of Building shows this in its sidebar's warnings: fix it before trusting the numbers.")
			end
		end

		-- Gear: the slots most builds fill, boots without movement speed, flasks and charms not filled.
		if t and level >= 10 then
			local empty = { }
			for _, name in ipairs({ "Helmet", "Body Armour", "Gloves", "Boots", "Belt", "Amulet", "Ring 1", "Ring 2" }) do
				local slot = t.slots[name]
				if slot and (not slot.IsShown or slot:IsShown()) and not itemIn(t, name) then
					empty[#empty + 1] = slot.label or name
				end
			end
			if #empty > 0 then
				add("gear:empty", level >= 30 and "medium" or "low", "gear", "slotEmpty", { empty },
					"No item in " .. table.concat(empty, ", "),
					"Equip them on the Items page: even plain items add defences and room for resistances.")
			end
			local boots = itemIn(t, "Boots")
			if boots and level >= 15 then
				local speed = 0
				for _, mod in ipairs(boots.modList or (boots.slotModList and boots.slotModList[1]) or { }) do
					if mod.name == "MovementSpeed" and mod.type == "INC" and type(mod.value) == "number" then
						speed = speed + mod.value
					end
				end
				if speed <= 0 then
					local itemName = boots.title or boots.name or ""
					add("boots:speed", "medium", "gear", "bootsNoSpeed", { itemName },
						string.format("The boots (%s) have no movement speed", itemName),
						"Boots with increased movement speed make every map faster and help dodge.")
				end
			end
			local flasks, empty = 0, 0
			for i = 1, 5 do
				local slot = t.slots["Flask " .. i]
				if slot and (not slot.IsShown or slot:IsShown()) then
					flasks = flasks + 1
					if not itemIn(t, "Flask " .. i) then
						empty = empty + 1
					end
				end
			end
			if empty > 0 then
				add("flasks:empty", (not poe2 and empty >= 3) and "medium" or "low", "flasks", "flasksEmpty", { empty, flasks },
					string.format("%d of %d flask slots empty", empty, flasks),
					poe2 and "A life flask and a mana flask keep the character going between checkpoints."
						or "A life flask, utility flasks (resistance, armour or evasion) and a Quicksilver Flask cover most gaps.", forGame("flasksEmpty"))
			end
			if poe2 and level >= 15 then
				local limit, emptyCharms = num(output.CharmLimit), 0
				for i = 1, limit do
					if t.slots["Charm " .. i] and not itemIn(t, "Charm " .. i) then
						emptyCharms = emptyCharms + 1
					end
				end
				if emptyCharms > 0 then
					add("charms:empty", "medium", "flasks", "charmsEmpty", { emptyCharms, limit },
						string.format("%d of %d charm slots empty", emptyCharms, limit),
						"Charms work on their own: one against freeze, stun or ignite answers the ailment that kills most often.")
				end
			end
		end

		-- PoE1's pantheon: free defences the configuration takes into the calculation.
		local input = b.configTab and b.configTab.input or { }
		if not poe2 and b.configTab and b.configTab.varControls and b.configTab.varControls.pantheonMajorGod and level >= 50 then
			local major, minor = input.pantheonMajorGod, input.pantheonMinorGod
			if (major == nil or major == "None") and (minor == nil or minor == "None") then
				add("pantheon", "low", "pantheon", "pantheon", { level },
					string.format("No pantheon gods chosen at level %d", level),
					"Choose a major and a minor god on the Configuration page: the campaign unlocks them, and they are free defences.")
			end
		end

		-- The pools a hit lands on, for the level: life, energy shield and ward.
		if level >= 30 then
			local life, es = num(output.Life), num(output.EnergyShield)
			local pool = (ci and 0 or life) + es + num(output.Ward)
			local per = poe2 and 18 or 25
			if pool < level * per then
				add("pool:low", pool < level * per * 0.6 and "high" or "medium", "defence", "poolLow",
					{ formatted(b, "Life", life), formatted(b, "EnergyShield", es), level },
					string.format("Life %s and energy shield %s are low for level %d", formatted(b, "Life", life), formatted(b, "EnergyShield", es), level),
					"Add maximum life (or energy shield) on gear and passives before more damage.")
			end
		end

		-- Keystones that work against the rest of the build.
		if ci then
			local bypass = { }
			for _, dt in ipairs({ "Physical", "Lightning", "Cold", "Fire" }) do
				if num(output[dt .. "EnergyShieldBypass"]) > 0 then
					bypass[#bypass + 1] = dt
				end
			end
			if #bypass > 0 then
				add("ci:bypass", "high", "keystones", "ciBypass", { bypass },
					string.format("With Chaos Inoculation (1 life), %s damage partly bypasses energy shield", table.concat(bypass, ", ")),
					"A hit that goes past energy shield kills a character on 1 life: take off what makes damage bypass it, or leave Chaos Inoculation.")
			end
			for _, skill in ipairs(player.activeSkillList or { }) do
				local effect = skill.activeEffect and skill.activeEffect.grantedEffect
				if effect and effect.name and effect.name:find("^Righteous Fire") and not s.skillFlags(skill).disable then
					add("ci:rf", "high", "keystones", "ciLifeSkill", { effect.name },
						string.format("%s burns life, which Chaos Inoculation sets to 1", effect.name),
						"Leave Chaos Inoculation or drop the skill: it cannot run on 1 life.")
					break
				end
			end
		end
		if keystones["Hollow Palm Technique"] and t then
			local set = s.weaponSetOf and s.weaponSetOf(t) or 1
			local function slot(name)
				return weaponSetSlotName and weaponSetSlotName(name, set) or set == 2 and name .. " Swap" or name
			end
			if itemIn(t, slot("Weapon 1")) or itemIn(t, slot("Weapon 2")) then
				add("keystone:hollowPalm", "high", "keystones", "hollowPalm", { "Hollow Palm Technique" },
					"Hollow Palm Technique is allocated while a weapon or off hand is equipped",
					"Hollow Palm Technique works only with both hands empty: unequip them, or refund it.")
			end
		end
		if keystones["Ghost Dance"] and num(output.EnergyShield) > num(output.Evasion) and num(output.EnergyShield) > 100 then
			add("keystone:ghostDance", "medium", "keystones", "ghostDance", { "Ghost Dance", formatted(b, "EnergyShield", output.EnergyShield), formatted(b, "Evasion", num(output.Evasion)) },
				string.format("Ghost Dance cannot recover energy shield (%s) above evasion (%s)", formatted(b, "EnergyShield", output.EnergyShield), formatted(b, "Evasion", num(output.Evasion))),
				"Raise evasion to the energy shield, or leave Ghost Dance.")
		end

		-- worst first, in the order found within a severity
		for i, f in ipairs(findings) do
			f.order = i
		end
		table.sort(findings, function(a, b)
			if RANK[a.severity] ~= RANK[b.severity] then
				return RANK[a.severity] > RANK[b.severity]
			end
			return a.order < b.order
		end)
		for _, f in ipairs(findings) do
			f.order = nil
		end
		return { findings = findings, level = level, endgame = endgame }
	end

	return ops
end
