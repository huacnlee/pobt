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
	-- `a` = `{ stage, links, nodes }`: the gems linked, by name, the skill pressed first; the passives the guide's way
	-- takes by this stage, by id, in order.

	-- The build's damage as it is now.
	function ops.damage()
		local b = s.build()
		local out = b.calcsTab.mainOutput
		local stat = s.damage.pick(out, s.damage.average(b.calcsTab.mainEnv.player.mainSkill))
		return { stat = stat, value = s.damage.of(out, stat) }
	end

	local function active(group)
		for _, gem in ipairs(group.gemList) do
			if gem.enabled ~= false and gem.gemData and not gem.gemData.grantedEffect.support then
				return gem.gemData.name
			end
		end
	end

	-- The character's own group with the guide's skill the main one, if it has it: whether it does.
	function ops.mine(a)
		local b = s.build()
		local skill = a.links[1] and a.links[1][1]
		for i, group in ipairs(b.skillsTab.socketGroupList) do
			if group.enabled ~= false and active(group) == skill then
				b.mainSocketGroup = i
				b.buildFlag = true
				return true
			end
		end
		return false
	end

	-- The guide's links in place of the character's gems, each gem at the highest level the character can use; one it
	-- cannot use yet is left out.
	function ops.skills(a)
		local b = s.build()
		local tab, level = b.skillsTab, b.characterLevel or 1
		local main = tab.socketGroupList[b.mainSocketGroup]
		local list = { }
		for i, names in ipairs(a.links) do
			local group = { label = "", enabled = true, gemList = { }, slot = i == 1 and main and main.slot or nil }
			for _, set in ipairs({ "set1", "set2" }) do
				group[set] = main and main[set]
			end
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

	-- The guide's passives in place of the character's, in the guide's order, as long as the points the character has
	-- taken or could have by its level last. How many of them it took.
	function ops.tree(a)
		local b = s.build()
		local spec = b.spec
		local used = spec:CountAllocNodes()
		local points = math.max(used, (b.characterLevel or 1) - 1)
		local ascended, rewards = { }, { }
		for id, node in pairs(spec.allocNodes) do
			if node.ascendancyName then
				ascended[#ascended + 1] = id
			elseif node.isQuestReward then
				rewards[#rewards + 1] = id
			end
		end
		spec:ResetNodes()
		for _, ids in ipairs({ ascended, rewards }) do
			for _, id in ipairs(ids) do
				local node = spec.nodes[id]
				if node and not node.alloc then
					spec:AllocNode(node)
				end
			end
		end
		spec:BuildAllDependsAndPaths()
		local reached = 0
		for _, id in ipairs(a.nodes) do
			local node = spec.nodes[id]
			if node and not node.alloc and node.path then
				if spec:CountAllocNodes() + #node.path > points then
					break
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
