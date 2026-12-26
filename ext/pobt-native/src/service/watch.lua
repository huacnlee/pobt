-- The character being played, read for the campaign page's checks ("watch.<op>"; src/leveling/core/watch.ts judges).
-- `s` is service.lua's shared table. It runs on a Path of Building in a process of its own (host/watch.rs), never on the
-- build open in the editor: `prepare` sets the configuration to where the character is.
--
-- Everything answered is Path of Building's: its output, its configuration's lists, its game data. No judgement here.
return function(s)
	local ops = { }

	local ELEMENTS = { "Fire", "Cold", "Lightning", "Chaos" }
	local TYPES = { "Physical", "Fire", "Cold", "Lightning", "Chaos" }

	local function num(v)
		return type(v) == "number" and v == v and math.abs(v) ~= math.huge and v or nil
	end

	-- POB's resistance penalties, as its configuration lists them: `{ { from, value } }`, `from` the act (1 first) that
	-- has it. A list that starts with none names the act whose end brings each ("Act 5 (-30%)", Path of Exile 1's); the
	-- other names the act itself. The last is the campaign's end's.
	-- Second, whether the list is Path of Exile 1's, whose penalty lowers chaos resistance too (its CalcSetup's).
	local function penalties(b)
		local control = b.configTab.varControls.resistancePenalty
		local out = { }
		if not control then
			return out
		end
		local after = control.list[1].label == "None"
		for i, entry in ipairs(control.list) do
			local act = tonumber(tostring(entry.label):match("Act (%d+)"))
			out[i] = { from = act and act + (after and 1 or 0) or i, value = entry.val }
		end
		return out, after
	end

	-- Allocates the passives of the quest rewards the character says it has (Path of Exile 2's `quest_stats`: a line each)
	-- and its import did not: as many of the same line as it has.
	local function takeRewards(b, lines)
		local left = { }
		for _, line in ipairs(lines) do
			line = line:gsub("%[([^%]|]+)%]", "%1"):gsub("%[[^%]|]+|([^%]]+)%]", "%1"):lower()
			left[line] = (left[line] or 0) + 1
		end
		local function take(stats)
			if not stats or #stats == 0 then
				return false
			end
			for _, line in ipairs(stats) do
				if (left[line:lower()] or 0) == 0 then
					return false
				end
			end
			for _, line in ipairs(stats) do
				left[line:lower()] = left[line:lower()] - 1
			end
			return true
		end
		local open = { }
		for id, node in pairs(b.spec.nodes) do
			if node.isQuestReward then
				if b.spec.allocNodes[id] then
					take(node.sd)
				else
					open[#open + 1] = node
				end
			end
		end
		table.sort(open, function(x, y) return x.id < y.id end)
		for _, node in ipairs(open) do
			if node.isMultipleChoiceVariant then
				for _, option in ipairs(node.options or { }) do
					if take(option.stats) then
						b.spec:SwitchVariantNode(node.id, option.effectId)
						b.spec:AllocNode(b.spec.nodes[node.id])
						break
					end
				end
			elseif take(node.sd) then
				b.spec:AllocNode(node)
			end
		end
	end

	-- Sets the build to where the character is: `{ act, areaLevel, quests }`, `quests` the rewards it says it has, `act` its number (one more than the
	-- last act's: the campaign is done; none: POB's own guess stays). The enemy is POB's standard boss of the area's level. It is calculated in
	-- the frames after.
	function ops.prepare(a)
		local b = s.build()
		local controls = b.configTab.varControls
		if type(a.quests) == "table" then
			takeRewards(b, a.quests)
		end
		if type(a.act) == "number" then
			local sel
			for i, p in ipairs(penalties(b)) do
				if p.from <= a.act then
					sel = i
				end
			end
			if sel then
				controls.resistancePenalty:SetSel(sel)
			end
		end
		for i, entry in ipairs(controls.enemyIsBoss.list) do
			if entry.val == "Boss" then
				controls.enemyIsBoss:SetSel(i)
			end
		end
		if type(a.areaLevel) == "number" then
			controls.enemyLevel:SetText(tostring(math.floor(a.areaLevel)), true)
		end
		b.buildFlag = true
		return { }
	end

	-- The highest level of `effect` a character of `level` can use, up to the level its gem reaches by itself.
	local function levelFor(gem, effect, level)
		local best
		for i, data in pairs(effect.levels or { }) do
			if type(i) == "number" and i <= (gem.gemData.naturalMaxLevel or 20) and (data.levelRequirement or 0) <= level and (not best or i > best) then
				best = i
			end
		end
		return best
	end

	local function groups(b, level)
		local out = { }
		for i, group in ipairs(b.skillsTab.socketGroupList) do
			if group.enabled ~= false and not group.source then
				local gems = { }
				for _, gem in ipairs(group.gemList) do
					local effect = gem.gemData and gem.gemData.grantedEffect
					if effect and gem.enabled ~= false then
						local data = effect.levels and effect.levels[gem.level]
						gems[#gems + 1] = {
							name = gem.gemData.name,
							id = gem.gemData.gameId,
							support = effect.support and true or false,
							level = gem.level,
							req = data and data.levelRequirement or 0,
							could = levelFor(gem, effect, level),
						}
					end
				end
				if #gems > 0 then
					out[#out + 1] = { main = i == b.mainSocketGroup, gems = gems }
				end
			end
		end
		return out
	end

	-- The items worn (no jewels): what each is, how old it is, and the level the best base of its kind the character could
	-- wear asks for.
	local function items(b, level)
		local out = { }
		for _, slot in ipairs(b.itemsTab.orderedSlots) do
			local item = b.itemsTab.items[slot.selItemId or 0]
			if item and not slot.nodeId and item.base and (not slot.IsShown or slot:IsShown()) then
				local best = 0
				for _, base in pairs(b.data.itemBases) do
					local req = base.req and base.req.level or 0
					if base.type == item.base.type and base.subType == item.base.subType and not base.hidden and req <= level and req > best then
						best = req
					end
				end
				out[#out + 1] = {
					slot = slot.slotName,
					name = item.title or item.name or "",
					base = item.baseName or "",
					type = item.base.type,
					sub = item.base.subType,
					weapon = item.base.weapon ~= nil,
					flask = item.base.flask ~= nil,
					unique = item.rarity == "UNIQUE" or item.rarity == "RELIC",
					ilvl = item.itemLevel,
					baseLevel = item.base.req and item.base.req.level or 0,
					bestLevel = best,
				}
			end
		end
		return out
	end

	-- Whether something the character has works only while its accuracy is above its life (a passive's or an item's mod,
	-- by POB's condition).
	local function needsAccuracy(modDB)
		for _, mod in ipairs(modDB.mods.Damage or { }) do
			for _, tag in ipairs(mod) do
				if tag.type == "Condition" and tag.var == "MainHandAccRatingHigherThanMaxLife" and not tag.neg then
					return true
				end
			end
		end
		return false
	end

	-- The snapshot.
	function ops.read()
		local b = s.build()
		local out = b.calcsTab.mainOutput
		local level = b.characterLevel or 1
		local env = b.calcsTab.mainEnv
		local skill = env.player.mainSkill
		local flags = s.skillFlags(skill)

		local resists = { }
		for _, elem in ipairs(ELEMENTS) do
			local stat = elem .. "Resist"
			resists[#resists + 1] = { type = elem, value = num(out[stat]), total = num(out[stat .. "Total"]), max = (num(out[stat]) or 0) + (num(out["Missing" .. stat]) or 0) }
		end
		-- a hit of the enemy configured, and the largest the character lives through, of each type
		local hits = { }
		for _, t in ipairs(TYPES) do
			local hit, most = num(out[t .. "EnemyDamage"]), out[t .. "MaximumHitTaken"]
			if hit and hit > 0 and type(most) == "number" and most == most then
				hits[#hits + 1] = { type = t, hit = hit, most = most < math.huge and most or nil }
			end
		end

		local stat = s.damage.pick(out, s.damage.average(skill))
		local used, ascUsed = b.spec:CountAllocNodes()
		-- a point of each weapon set is one point: only the most used set's count (POB's EstimatePlayerProgress)
		local sets = { select(5, b.spec:CountAllocNodes()) }
		local all, most = 0, 0
		for _, n in ipairs(sets) do
			all, most = all + n, math.max(most, n)
		end
		local names = { }
		-- the permanent rewards of Path of Exile 2's quests, which its tree has as passives: what each allocated one gives
		local rewards = { taken = { }, open = { } }
		for id, node in pairs(b.spec.nodes) do
			if node.isQuestReward then
				local list = b.spec.allocNodes[id] and rewards.taken or rewards.open
				for _, line in ipairs(node.sd or { }) do
					list[#list + 1] = line
				end
			end
		end
		table.sort(rewards.taken)
		table.sort(rewards.open)
		for _, node in pairs(b.spec.allocNodes) do
			if node.type == "Notable" or node.type == "Keystone" then
				names[#names + 1] = node.dn or node.name
			end
		end
		table.sort(names)

		local list, lowersChaos = penalties(b)
		local penalty = b.configTab.input.resistancePenalty
		local current = b.configTab.varControls.resistancePenalty
		if penalty == nil and current then
			penalty = current.list[current.selIndex].val
		end
		return {
			level = level,
			class = b.spec.curClassName,
			ascendancy = b.spec.curAscendClassId ~= 0 and b.spec.curAscendClassName or nil,
			penalty = penalty,
			penalties = list,
			penaltyChaos = lowersChaos,
			enemyLevel = env.enemyLevel,
			resists = resists,
			hits = hits,
			life = num(out.Life) or 0,
			energyShield = num(out.EnergyShield) or 0,
			mana = num(out.ManaUnreserved),
			manaCost = num(out.ManaCost),
			suppress = num(out.SpellSuppressionChance),
			accuracy = out.MainHand and num(out.MainHand.Accuracy),
			needsAccuracy = needsAccuracy(env.player.modDB),
			ehp = num(out.TotalEHP),
			damage = { stat = stat, value = s.damage.of(out, stat) },
			skill = skill and skill.activeEffect and { name = skill.activeEffect.grantedEffect.name, attack = flags.attack and true or false, disabled = flags.disable and true or false } or nil,
			monsterLife = b.data.monsterLifeTable,
			groups = groups(b, level),
			items = items(b, level),
			passives = { used = used - (all - most), ascendancy = ascUsed, names = names },
			rewards = rewards,
		}
	end

	-- What the character would deal with the guide's skills: each step changes the build, POB calculates it in the frames
	-- after, `damage` reads it. The items stay the character's own: a guide says what to look for, not what they roll.
	-- Of the guide's stage `{ stage, mains, way }`: `mains`, its main skills, each `{ use, gem, links }`, the gems linked
	-- while it is the one, its own first, by name; `way`, the passives by id, in order, a mastery as `{ id, effect }`.

	-- The main group of the character, and the slot of it, before the guide's steps; the guide's gems left out by `fit`.
	local ownMain, ownSlot
	local out = { }

	-- Makes the skill of the gem `name` the main one; whether the build has it. One used by hand first, where another gem
	-- of it is triggered.
	local function select(b, name)
		local triggered
		for i, group in ipairs(b.skillsTab.socketGroupList) do
			if group.enabled ~= false then
				for n, skill in ipairs(group.displaySkillList or { }) do
					local gem = skill.activeEffect.srcInstance
					if gem and gem.enabled ~= false and gem.gemData and gem.gemData.name == name then
						if not skill.skillTypes[SkillType.Triggered] then
							b.mainSocketGroup, group.mainActiveSkill = i, n
							b.buildFlag = true
							return true
						end
						triggered = triggered or { i, group, n }
					end
				end
			end
		end
		if triggered then
			b.mainSocketGroup, triggered[2].mainActiveSkill = triggered[1], triggered[3]
			b.buildFlag = true
		end
		return triggered ~= nil
	end

	-- Whether POB says the skill of the gem `name` costs more than the character has.
	local function unpayable(b, name)
		local main = b.calcsTab.mainOutput
		for _, list in ipairs({ "ManaCostWarningList", "LifeCostWarningList", "ESCostWarningList" }) do
			for _, skill in ipairs(main[list] or { }) do
				if skill == name then
					return true
				end
			end
		end
		return false
	end

	-- The damage of the skill of the gem `a.gem`, chosen before; of the guide's (`a.guide`), 0 when the character could
	-- not use it, and the gems left out.
	function ops.damage(a)
		local b = s.build()
		local main = b.calcsTab.mainOutput
		local stat = s.damage.pick(main, s.damage.average(b.calcsTab.mainEnv.player.mainSkill))
		local value = s.damage.of(main, stat)
		if a.guide and (not a.has or unpayable(b, a.gem)) then
			value = 0
		end
		return { stat = stat, value = value, left = a.guide and out or nil }
	end

	-- The character's own group of the guide's skill `a.gem` the main one, else its own main skill: whether it has it.
	function ops.mine(a)
		local b = s.build()
		if not ownMain then
			ownMain = b.mainSocketGroup
			local group = b.skillsTab.socketGroupList[ownMain]
			ownSlot = group and { slot = group.slot, set1 = group.set1, set2 = group.set2 } or { }
		end
		if select(b, a.gem) then
			return true
		end
		b.mainSocketGroup = ownMain
		b.buildFlag = true
		return false
	end

	-- The links of a main skill of the guide's in place of the character's gems, each gem at the highest level the character can use; one it
	-- cannot use yet is left out.
	function ops.skills(a)
		local b = s.build()
		local tab, level = b.skillsTab, b.characterLevel or 1
		out = { }
		local list = { }
		for i, names in ipairs(a.links) do
			local group = { label = "", enabled = true, gemList = { }, slot = i == 1 and ownSlot.slot or nil, set1 = ownSlot.set1, set2 = ownSlot.set2 }
			for _, name in ipairs(names) do
				group.gemList[#group.gemList + 1] = { nameSpec = name, level = 1, quality = 0, enabled = true, count = 1, enableGlobal1 = true, enableGlobal2 = true }
			end
			tab:ProcessSocketGroup(group)
			local gems = { }
			for _, gem in ipairs(group.gemList) do
				local best = gem.gemData and levelFor(gem, gem.gemData.grantedEffect, level)
				if best then
					gem.level = best
					gems[#gems + 1] = gem
				end
			end
			group.gemList = gems
			tab:ProcessSocketGroup(group)
			if #gems > 0 then
				list[#list + 1] = group
			end
		end
		wipeTable(tab.socketGroupList)
		for i, group in ipairs(list) do
			tab.socketGroupList[i] = group
		end
		b.mainSocketGroup = 1
		b.buildFlag = true
		return #list
	end

	-- Takes `gem` from the guide's gems.
	local function leaveOut(b, gem)
		local list = b.skillsTab.socketGroupList
		for i, group in ipairs(list) do
			for n, x in ipairs(group.gemList) do
				if x == gem then
					table.remove(group.gemList, n)
					out[#out + 1] = gem.gemData.name
					if #group.gemList == 0 then
						table.remove(list, i)
						b.mainSocketGroup = 1
					else
						b.skillsTab:ProcessSocketGroup(group)
					end
					b.buildFlag = true
					return
				end
			end
		end
	end

	-- Of the guide's gems, what the character could not use as POB calculated them: a gem whose attributes are not met is
	-- lowered to the level they allow, left out at none; then, while a pool is reserved past its end or the cost of the main
	-- skill `a.gem` is not left of it, the last of the guide's that reserves it. Whether anything changed: POB is to calculate again.
	function ops.fit(a)
		local b = s.build()
		local env = b.calcsTab.calcsEnv
		local changed = false
		local mine = { }
		for _, group in ipairs(b.skillsTab.socketGroupList) do
			for _, gem in ipairs(group.gemList) do
				mine[gem] = group
			end
		end
		for color, attr in ipairs({ "Str", "Dex", "Int" }) do
			-- a row for each of POB's requirements that has the attribute, in order; red, with its colour, when not met
			local rows = env.player.breakdown["Req" .. attr]
			local n = 0
			for _, source in ipairs((env.player.output["Req" .. attr] or 0) > 0 and rows and env.requirementsTable or { }) do
				if source[attr] and source[attr] > 0 then
					n = n + 1
					local row = rows.rowList[n]
					local gem = source.sourceGem
					if row and type(row.req) == "string" then
						if gem and mine[gem] then
							local has, times = env.player.output[attr] or 0, row.reqNum / source[attr]
							local group = mine[gem]
							local before = gem.level
							while gem.level > 1 and (gem["req" .. attr] or 0) * times > has do
								gem.level = gem.level - 1
								b.skillsTab:ProcessSocketGroup(group)
							end
							if (gem["req" .. attr] or 0) * times > has then
								leaveOut(b, gem)
								mine[gem] = nil
								changed = true
							elseif gem.level < before then
								b.buildFlag = true
								changed = true
							end
						elseif source.source == "Support Gems" then
							-- the supports of a colour together: the last goes
							local last
							for _, group in ipairs(b.skillsTab.socketGroupList) do
								for _, x in ipairs(group.gemList) do
									if x.supportEffect and x.supportEffect.grantedEffect.color == color then
										last = x
									end
								end
							end
							if last then
								leaveOut(b, last)
								changed = true
							end
						end
					end
				end
			end
		end
		if changed then
			return true
		end
		local main = b.calcsTab.mainEnv.player
		local short = unpayable(b, a.gem)
		for _, pool in ipairs({ "Mana", "Spirit", "Life" }) do
			local left = main.output[pool .. "Unreserved"]
			if left and (left < 0 or (pool ~= "Spirit" and short)) then
				local last
				for _, skill in ipairs(main.activeSkillList) do
					local gem = skill.activeEffect.srcInstance
					if gem and mine[gem] and ((skill.skillData[pool .. "ReservedBase"] or 0) > 0 or (skill.skillData[pool .. "ReservedPercent"] or 0) > 0) then
						last = gem
					end
				end
				if last then
					leaveOut(b, last)
					return true
				end
			end
		end
		return false
	end

	-- The guide's skill `a.gem` the main one: whether it is among those left.
	function ops.main(a)
		return select(s.build(), a.gem)
	end

	-- The guide's passives in place of the character's, in the guide's order, as long as the points the character has
	-- taken or could have by its level last. How many of them it took.
	function ops.tree(a)
		local b = s.build()
		local spec = b.spec
		local used = spec:CountAllocNodes()
		local points = math.max(used, (b.characterLevel or 1) - 1)
		-- the ascendancy and the quests' rewards stay, with what was chosen of each
		for id, node in pairs(spec.nodes) do
			if node.type ~= "ClassStart" and node.type ~= "AscendClassStart" and not node.ascendancyName and not node.isQuestReward then
				node.alloc = false
				spec.allocNodes[id] = nil
				spec.masterySelections[id] = nil
			end
		end
		spec:BuildAllDependsAndPaths()
		local reached = 0
		for _, step in ipairs(a.way) do
			local id, effect = step, nil
			if type(step) == "table" then
				id, effect = step[1], step[2]
			end
			local node = spec.nodes[id]
			if node and not node.alloc and node.path then
				if spec:CountAllocNodes() + #node.path > points then
					break
				end
				if effect then
					spec.masterySelections[id] = effect
				end
				spec:AllocNode(node)
				reached = reached + 1
			end
		end
		b.buildFlag = true
		return reached
	end

	return ops
end
