-- Support gems for a skill by what each adds ("gems.<op>"), as Path of Building's gem picker computes it (GemSelectControl:CalcOutputWithThisGem). `s` is service.lua's shared table.
--
-- The candidates are the supports POB's gem selector offers for the group (its own list and filters: support gem
-- types, legacy gems, character level) that can support one of the group's active skills
-- (calcLib.canGrantedEffectSupportActiveSkill, as the selector's sort cache decides it). Each is tried as the selector
-- tries a gem it is hovering: put in the group's empty slot ("add") or in place of one of its supports ("replace"),
-- at the level the tab's "Default gem level" gives it, then POB's calculator (calcs.getMiscCalculator) runs with the
-- group as the main skill, and the gem is taken out again. The value is the one the selector sorts by
-- (SkillsTab.sortGemsByDPSField, its minion's Combined DPS for a minion skill). Nothing of the build changes; applying
-- a choice is skills.setGem.
--
-- A search is split by the page into requests of a few gems each (`evaluate`), so POB never stops for long.
return function(s)
	local ops = { }

	-- A number as POB writes it (formatNumSep: its separators).
	local function num(v, places)
		local str = string.format("%." .. (places or 1) .. "f", v or 0)
		if places and places > 0 then
			str = str:gsub("0+$", ""):gsub("%.$", "")
		end
		local ok, out = pcall(formatNumSep, str)
		return ok and out or str
	end

	local function pct(v, base)
		if not base or base == 0 then
			return v == base and "0%" or ""
		end
		return string.format("%+.1f%%", (v - base) / math.abs(base) * 100)
	end

	local function tab()
		return s.build().skillsTab
	end

	-- Shows group `i` in the tab, as skills.lua does (the gem selectors work on the displayed group).
	local function display(i)
		local st = tab()
		local group = st.socketGroupList[i]
		assert(group, "no such socket group")
		local list = st.controls.groupList
		list.selIndex = i
		list.selValue = group
		if st.displayGroup ~= group then
			st:SetDisplayGroup(group)
		else
			st:UpdateGemSlots()
		end
		st:UpdateGemSlots()
		return st, group
	end

	local function grantedEffect(gem)
		return gem.grantedEffect or (gem.gemData and gem.gemData.grantedEffect)
	end

	local ATTR = { "str", "dex", "int" }
	local function attrOf(effect)
		return effect and ATTR[effect.color] or "white"
	end

	-- What kind of variant a gem is: an awakened support (PoE1), an exceptional one (PoE2), a transfigured gem.
	local function variantOf(gemData)
		local effect = gemData.grantedEffect
		if (gemData.tags and gemData.tags.awakened) or (effect and effect.plusVersionOf) then
			return "awakened"
		elseif gemData.tagString and gemData.tagString:match("Exceptional") then
			return "exceptional"
		elseif gemData.gameId and gemData.variantId and gemData.id ~= gemData.gameId and gemData.variantId:match("Alt[XYZ]$") then
			return "transfigured"
		end
		return nil
	end

	local function wipeCalculator()
		if wipeTable and GlobalCache and GlobalCache.cachedData and GlobalCache.cachedData.CALCULATOR then
			wipeTable(GlobalCache.cachedData.CALCULATOR)
		end
	end

	-- The value the gem selector sorts by (GemSelectControl:DPSBuilder).
	local function valueOf(out, field)
		return (field == "FullDPS" and out[field] ~= nil and out[field]) or (out.Minion and out.Minion.CombinedDPS) or (out[field] ~= nil and out[field]) or 0
	end

	local costsOf = s.budget.costs

	local function costChanges(base, out)
		local a, b = costsOf(base), costsOf(out)
		local list = { }
		for res in pairs(a) do
			b[res] = b[res] or 0
		end
		for res, v in pairs(b) do
			local was = a[res] or 0
			if v ~= was then
				list[#list + 1] = { resource = res, base = was, value = v, text = num(was, 1) .. " → " .. num(v, 1) }
			end
		end
		table.sort(list, function(x, y) return x.resource < y.resource end)
		return list
	end

	-- POB's calculator with group `group` as the main skill, kept while the build's calculation stays the same.
	local kept
	local function calculator(group)
		local b = s.build()
		local key = tostring(b.outputRevision) .. "|" .. group
		-- (each build POB opens has its own Calcs tab, its revisions counted from 1 again)
		if kept and kept.calcsTab == b.calcsTab and kept.key == key then
			return kept.calcFunc, kept.base
		end
		local saved = b.mainSocketGroup
		b.mainSocketGroup = group
		local ok, calcFunc, base = pcall(b.calcsTab.calcs.getMiscCalculator, b)
		b.mainSocketGroup = saved
		wipeCalculator()
		if not ok then
			error(calcFunc, 0)
		end
		kept = { calcsTab = b.calcsTab, key = key, calcFunc = calcFunc, base = base }
		return calcFunc, base
	end

	-- Runs `f` with group `group` as the main skill (the calculator reads it), the build's own afterwards; in the Skills
	-- view, where POB's gem selector calculates (no Full DPS pass unless the sort asks for it: service.lua awayFromTree).
	local function asMain(group, f)
		local b = s.build()
		local saved = b.mainSocketGroup
		b.mainSocketGroup = group
		local ok, res, more = pcall(s.awayFromTree, "SKILLS", f)
		b.mainSocketGroup = saved
		if not ok then
			wipeCalculator()
			error(res, 0)
		end
		return res, more
	end

	-- The gem selector of the group's slot `index` (the empty one after its gems for a new gem); `populate` lists its gems
	-- as when it opens (PopulateGemList), without the DPS sort POB starts then.
	local function selectorOf(st, group, index, populate)
		local slot = st.gemSlots[index]
		assert(slot and slot.nameSpec, "no such gem slot")
		local sel = slot.nameSpec
		sel.index = index
		if populate then
			sel:PopulateGemList()
		end
		return sel
	end

	-- The supports that can support the group's active skills (GemSelectControl:UpdateSortCache), POB's filters applied.
	local function candidatesOf(st, group, sel)
		local skills = { }
		for _, skill in ipairs(group.displaySkillList or { }) do
			skills[#skills + 1] = skill
		end
		if not skills[1] and group.slot then
			-- a group of supports for an item's skill in the same slot
			for _, other in ipairs(st.socketGroupList) do
				if other.source and other.slot == group.slot then
					for _, skill in ipairs(other.displaySkillList or { }) do
						skills[#skills + 1] = skill
					end
				end
			end
		end
		local present = { }
		for _, gem in ipairs(group.gemList) do
			if gem.gemData then
				present[gem.gemData.id] = true
			end
		end
		local out = { }
		for key, gemData in pairs(sel.gems) do
			local effect = gemData.grantedEffect
			if effect and effect.support and not present[gemData.id] and sel:FilterSupport(key, gemData) then
				for _, skill in ipairs(skills) do
					if calcLib.canGrantedEffectSupportActiveSkill(effect, skill) then
						out[#out + 1] = { key = key, gemData = gemData }
						break
					end
				end
			end
		end
		table.sort(out, function(a, b) return a.gemData.name < b.gemData.name end)
		return out
	end

	local function readCandidate(st, gemData)
		return {
			id = gemData.id,
			art = gemData.gameId,
			name = gemData.name,
			attr = attrOf(gemData.grantedEffect),
			variant = variantOf(gemData),
			level = st:ProcessGemLevel(gemData),
			tags = gemData.tagString or "",
		}
	end

	-- What a search of group `{ group }` works with: its active skills and supports (with their slots), the candidates
	-- (`{ id, name, attr, variant, level, tags }`), the quality a new gem gets, the values it can rank by (the tab's
	-- "Sort gems by" list) and the one the tab uses.
	function ops.candidates(a)
		local st, group = display(a.group)
		assert(group.source == nil, "this group's gems cannot be changed")
		local sel = selectorOf(st, group, #group.gemList + 1, true)
		local skills, supports = { }, { }
		for j, gem in ipairs(group.gemList) do
			local effect = grantedEffect(gem)
			local entry = {
				slot = j,
				id = gem.gemData and gem.gemData.id or nil,
				name = (gem.gemData and gem.gemData.name) or (effect and effect.name) or gem.nameSpec or "",
				attr = attrOf(effect),
				level = gem.level,
				quality = gem.quality,
				enabled = gem.enabled and true or false,
			}
			if effect and effect.support then
				supports[#supports + 1] = entry
			elseif effect then
				skills[#skills + 1] = entry
			end
		end
		local list = { }
		for _, c in ipairs(candidatesOf(st, group, sel)) do
			list[#list + 1] = readCandidate(st, c.gemData)
		end
		local fields = { }
		for _, v in ipairs(st.controls.sortGemsByDPSFieldControl.list or { }) do
			if type(v) == "table" and v.type then
				fields[#fields + 1] = { type = v.type, label = v.label }
			end
		end
		local _, base = calculator(a.group)
		local field = st.sortGemsByDPSField or "CombinedDPS"
		local value = valueOf(base, field)
		return {
			group = a.group,
			skills = skills,
			supports = supports,
			candidates = list,
			quality = st.defaultGemQuality or 0,
			fields = fields,
			field = field,
			base = value,
			baseText = num(value),
		}
	end

	local function result(base, out, field, extra)
		local value = valueOf(out, field)
		local baseValue = valueOf(base, field)
		extra.value = value
		extra.text = num(value)
		extra.delta = value - baseValue
		extra.deltaText = (value >= baseValue and "+" or "") .. num(value - baseValue)
		extra.pct = pct(value, baseValue)
		extra.costs = costChanges(base, out)
		return extra
	end

	-- What `out` changes from `base` in the stats POB's comparisons list (Build:AddStatComparesToTooltip: the sidebar's,
	-- those that go with the skill), each `{ stat, label, minion?, diff, percent?, better }`, `diff` in POB's unit (a share
	-- in percent points).
	local nowhere = { AddLine = function() end, AddSeparator = function() end }
	local function changesOf(base, out)
		local b = s.build()
		local env = b.calcsTab.mainEnv
		local list = { }
		local function add(stats, actor, was, now, minion)
			for _, d in ipairs(stats or { }) do
				local x, y = d.stat and was[d.stat] or 0, d.stat and now[d.stat] or 0
				if type(x) == "number" and type(y) == "number" and x ~= y and b:CompareStatList(nowhere, { d }, actor, was, now, "") > 0 then
					list[#list + 1] = {
						stat = d.stat,
						label = d.label,
						minion = minion,
						diff = (y - x) * ((d.pc or d.mod) and 100 or 1),
						percent = x ~= 0 and (y / x * 100 - 100) or nil,
						better = (y > x) ~= (d.lowerIsBetter and true or false),
					}
				end
			end
		end
		if env.minion and base.Minion and out.Minion then
			add(b.minionDisplayStats, env.minion, base.Minion, out.Minion, true)
		end
		add(b.displayStats, env.player, base, out)
		return list
	end

	-- A support that adds no more than this share adds nothing.
	local IDLE = 0.005

	-- Tries gems `{ group, ids, mode = "add" | "replace", field?, changes? }`: each added to the group, or in place of each of its
	-- supports in turn (the best kept, and every slot's value). Answers `{ base, baseText, results }`, each result
	-- `{ id, value, text, delta, deltaText, pct, costs, slot?, replaces?, slots?, level, quality, idle }`; `idle` when the
	-- support itself adds nothing to the group without it, which `waits` can say more of. With `changes`, each
	-- of `slots` also has what else it changes, its costs among it (`changes`: `changesOf`), and its Effective Hit Pool against
	-- the build's (`ehp`, percent).
	function ops.evaluate(a)
		local st, group = display(a.group)
		assert(group.source == nil, "this group's gems cannot be changed")
		local field = a.field or st.sortGemsByDPSField or "CombinedDPS"
		local useFullDPS = field == "FullDPS"
		local calcFunc, base = calculator(a.group)
		local gems = s.build().data.gems
		local supportSlots = { }
		for j, gem in ipairs(group.gemList) do
			local effect = grantedEffect(gem)
			if effect and effect.support then
				supportSlots[#supportSlots + 1] = j
			end
		end
		-- the group's value with nothing in slot `j`, worked out once
		local function without(j)
			local key = field .. "|" .. j
			kept.without = kept.without or { }
			if not kept.without[key] then
				local own, others = group.gemList, { }
				for i, gem in ipairs(own) do
					if i ~= j then
						others[#others + 1] = gem
					end
				end
				group.gemList = others
				local ok, output = pcall(calcFunc, nil, useFullDPS)
				group.gemList = own
				if not ok then
					error(output, 0)
				end
				kept.without[key] = valueOf(output, field)
			end
			return kept.without[key]
		end
		local function idle(value, before)
			return value <= before + math.abs(before) * IDLE
		end
		local results = asMain(a.group, function()
			local out = { }
			for _, id in ipairs(a.ids or { }) do
				local gemData = gems[id]
				if gemData then
					local level = st:ProcessGemLevel(gemData)
					if a.mode == "replace" then
						local best, slots = nil, { }
						for _, j in ipairs(supportSlots) do
							local sel = selectorOf(st, group, j)
							local output = sel:CalcOutputWithThisGem(calcFunc, gemData, useFullDPS)
							local old = group.gemList[j]
							local r = result(base, output, field, {
								id = id,
								slot = j,
								replaces = old.gemData and old.gemData.name or old.nameSpec,
								level = level,
								quality = old.quality or 0,
							})
							local at = { slot = j, value = r.value, text = r.text, pct = r.pct }
							if a.changes then
								at.changes = changesOf(base, output)
								local was, now = base.TotalEHP or 0, output.TotalEHP or 0
								at.ehp = was > 0 and (now / was * 100 - 100) or 0
							end
							slots[#slots + 1] = at
							if not best or r.value > best.value then
								best = r
							end
						end
						if best then
							best.slots = slots
							best.idle = idle(best.value, without(best.slot))
							out[#out + 1] = best
						end
					else
						local sel = selectorOf(st, group, #group.gemList + 1)
						-- as the selector hovering a gem: POB's quick pass for its sort loop
						local fast = { nodeAlloc = true, requirementsItems = true, requirementsGems = true, skipEHP = field ~= "TotalEHP", fullDPSOnly = useFullDPS }
						local output = sel:CalcOutputWithThisGem(calcFunc, gemData, useFullDPS, fast)
						local r = result(base, output, field, { id = id, level = level, quality = st.defaultGemQuality or 0 })
						r.idle = idle(r.value, valueOf(base, field))
						out[#out + 1] = r
					end
				end
			end
			return out
		end)
		wipeCalculator()
		local baseValue = valueOf(base, field)
		return { base = baseValue, baseText = num(baseValue), results = results }
	end

	-- POB's tooltip for gem `{ group, id, slot? }` (added, or in place of gem `slot`): the gem's own, then what it would
	-- change, as the gem selector shows it on hover (GemSelectControl:Draw, Build:AddStatComparesToTooltip).
	function ops.compare(a)
		local st, group = display(a.group)
		local gemData = assert(s.build().data.gems[a.id], "no such gem")
		local calcFunc, base = calculator(a.group)
		local sel = selectorOf(st, group, a.slot or #group.gemList + 1)
		local output = asMain(a.group, function()
			return sel:CalcOutputWithThisGem(calcFunc, gemData, (st.sortGemsByDPSField or "") == "FullDPS")
		end)
		wipeCalculator()
		local tip = s.tooltip()
		local old = a.slot and group.gemList[a.slot]
		local gemTooltip = require("Classes.GemTooltip")
		pcall(gemTooltip.AddGemTooltip, tip, st.build, {
			level = st:ProcessGemLevel(gemData),
			quality = old and old.quality or st.defaultGemQuality or 0,
			qualityId = old and old.qualityId or "Default",
			count = 1,
			enabled = true,
			enableGlobal1 = true,
			enableGlobal2 = true,
			gemId = gemData.id,
			nameSpec = gemData.name,
			skillId = gemData.grantedEffectId,
			gemData = gemData,
		})
		tip:AddSeparator(10)
		st.build:AddStatComparesToTooltip(tip, base, output, "^7Selecting this gem will give you:")
		local lines = { }
		for _, line in ipairs(tip.lines) do
			if line.text then
				lines[#lines + 1] = { text = line.text, size = line.size }
			else
				lines[#lines + 1] = { sep = true }
			end
		end
		return { lines = lines }
	end

	-- The whole link ("linkStart", "linkStep", "linkStop", "applyLink"): the best set of supports for every support slot
	-- of a group together, not one swap at a time. Coordinate descent over the slots, two passes: each slot in turn is
	-- tried with every candidate while the other slots hold the link found so far (the slot's candidate through
	-- GemSelectControl:CalcOutputWithThisGem, the others put in place as it puts a gem in: its gemData and the level
	-- ProcessGemLevel gives it, its own quality kept). The best few are calculated again in full (every requirement,
	-- EHP) and the best one that keeps the build's budget and gains enough is kept. Every full calculation is a whole
	-- link: the best few of them are the alternatives offered.
	--
	-- The budget is budget.lua's, costs up by at most `maxCostIncrease` percent (the descent and the conflicts are
	-- pob-redux's too, MIT, Copyright (c) 2026 Judd). Conflicts POB applies itself: the same support twice, an awakened
	-- gem with its plain one (plusVersionOf), supports of one family (PoE2's gemFamily), more of a lineage support than the
	-- build may socket (MaxLineageCount, counted across its groups as SkillsTab:UpdateGlobalGemCountAssignments does). A
	-- support that changes how the skill is used (a trigger, totem, trap, mine, brand, aura, reservation) only takes the
	-- place of such a support, and the other way round.
	--
	-- A support whose number is not its worth (`waitsOf`: it waits for something the configuration has off, or POB calculates
	-- nothing of it) would be the first to go: it is kept unless the page releases its slot.
	--
	-- Between two steps the build is as it was: the link is put in for each calculation and taken out at once, and the
	-- group is the main skill only while a step runs. A step whose build changed meanwhile answers `{ stale }`.
	local link

	local CONVERTS = { "Triggered", "SummonsTotem", "Trapped", "RemoteMined", "Mined", "Brand", "Aura", "HasReservation" }
	local function converts(gemData)
		local effect = gemData and gemData.grantedEffect
		if not (effect and type(effect.addSkillTypes) == "table" and type(SkillType) == "table") then
			return false
		end
		for _, st in ipairs(effect.addSkillTypes) do
			for _, name in ipairs(CONVERTS) do
				if SkillType[name] ~= nil and st == SkillType[name] then
					return true
				end
			end
		end
		return false
	end

	-- Whether two supports cannot both count in one group (CalcSetup's addBestSupport supersedes one of them).
	local function clash(a, b)
		local ea, eb = a.grantedEffect, b.grantedEffect
		if a.id == b.id or ea == eb or (ea and eb and ea.id == eb.id) then
			return true
		end
		if not (ea and eb) then
			return false
		end
		if (ea.plusVersionOf and ea.plusVersionOf == eb.id) or (eb.plusVersionOf and eb.plusVersionOf == ea.id) then
			return true
		end
		if type(ea.gemFamily) == "table" and type(eb.gemFamily) == "table" then
			for _, f1 in ipairs(ea.gemFamily) do
				for _, f2 in ipairs(eb.gemFamily) do
					if f1 == f2 then
						return true
					end
				end
			end
		end
		return false
	end

	local function isLineage(gemData)
		return gemData and gemData.grantedEffect and gemData.grantedEffect.isLineage and true or false
	end

	-- How many copies of each lineage support the build may socket (PoE2's MaxLineageCount, 1 at least).
	local function maxLineage()
		local env = s.build().calcsTab.mainEnv
		local ok, n = pcall(function()
			return env.modDB:Sum("BASE", nil, "MaxLineageCount")
		end)
		return (ok and tonumber(n) and n > 0) and n or 1
	end

	local budgetOf, keepsBudget = s.budget.of, s.budget.keeps

	local function gemEntry(st, gemData, gem)
		return {
			id = gemData and gemData.id or nil,
			art = gemData and gemData.gameId or nil,
			name = (gemData and gemData.name) or (gem and gem.nameSpec) or "",
			attr = attrOf(gemData and gemData.grantedEffect),
			variant = gemData and variantOf(gemData) or nil,
			lineage = isLineage(gemData) or nil,
			level = gem and gem.gemData == gemData and gem.level or (gemData and st:ProcessGemLevel(gemData)) or 0,
			quality = gem and gem.quality or 0,
		}
	end

	-- Runs `f` with the group's slots holding the gems of `chosen` (slot → gemData), each as CalcOutputWithThisGem puts a
	-- gem in, and the group's own gems back afterwards, whatever `f` does. Every gem is put back whole: POB's calculation
	-- writes on the gems it reads (CalcActiveSkill: the part of a skill a support grants, `skillPart`), which neither
	-- CalcOutputWithThisGem nor the build's own calculation would undo.
	local function withLink(st, group, chosen, f)
		local saved = { }
		local displayGemList = group.displayGemList
		for j, gem in ipairs(group.gemList) do
			local copy = { }
			for k, v in pairs(gem) do
				copy[k] = v
			end
			saved[j] = copy
		end
		for j, gemData in pairs(chosen) do
			local gem = group.gemList[j]
			if gem.gemData ~= gemData then
				gem.level = st:ProcessGemLevel(gemData)
				gem.gemData = gemData
				gem.displayEffect = nil
			end
		end
		local res = { pcall(f) }
		for j, copy in pairs(saved) do
			local gem = group.gemList[j]
			for k in pairs(gem) do
				if copy[k] == nil then
					gem[k] = nil
				end
			end
			for k, v in pairs(copy) do
				gem[k] = v
			end
		end
		group.displayGemList = displayGemList
		if not res[1] then
			error(res[2], 0)
		end
		return unpack(res, 2, table.maxn(res))
	end

	local function linkKey(slots, chosen)
		local parts = { }
		for _, j in ipairs(slots) do
			parts[#parts + 1] = chosen[j] and chosen[j].id or ""
		end
		return table.concat(parts, "|")
	end

	-- Runs `f` with `gemData` in the group's slot `slot`: in place of the gem there, or a new one after its gems.
	local function withGem(st, group, slot, gemData, f)
		if group.gemList[slot] then
			return withLink(st, group, { [slot] = gemData }, f)
		end
		return withLink(st, group, { }, function()
			group.gemList[slot] = {
				level = st:ProcessGemLevel(gemData),
				quality = st.defaultGemQuality or 0,
				count = 1,
				enabled = true,
				enableGlobal1 = true,
				enableGlobal2 = true,
				gemId = gemData.id,
				nameSpec = gemData.name,
				skillId = gemData.grantedEffectId,
				gemData = gemData,
				corrupted = st.defaultCorruptionState,
				corruptLevel = st.defaultCorruptionLevel,
			}
			local res = { pcall(f) }
			group.gemList[slot] = nil
			if not res[1] then
				error(res[2], 0)
			end
			return res[2]
		end)
	end

	-- Why the number of the support in slot `slot` (`gemData` put there, or its own) is not its worth, nil when it is:
	-- `{ reason: "condition", conditions, share, met }` or `{ reason: "unknown", lines }` (conditions.lua `ofSupports`).
	local function waitsOf(st, gi, slot, gemData, field)
		local group = st.socketGroupList[gi]
		local list = withGem(st, group, slot, gemData or group.gemList[slot].gemData, function()
			return s.conditions.ofSupports(gi, function(out) return valueOf(out, field) end, slot, field == "FullDPS")
		end)
		local w = list[1]
		return w and { reason = w.reason, conditions = w.conditions, share = w.share, met = w.met, lines = w.lines } or nil
	end

	-- Why supports of group `group` count for nothing: `items`, each `{ slot }` (the support there), `{ id }` (added to the
	-- group) or `{ id, slot }` (in place of the one there), for about `budget` ms (200) and one at least. Answers
	-- `{ checked, waits }`: how many of `items`, from the first, were looked at, and those that wait (`waitsOf`, with
	-- the item's `id` and `slot`). The caller asks again for the rest.
	function ops.waits(a)
		local st, group = display(a.group)
		local field = a.field or st.sortGemsByDPSField or "CombinedDPS"
		local gems = s.build().data.gems
		local deadline = GetTime() + (tonumber(a.budget) or 200)
		local checked, waits = 0, { }
		for _, item in ipairs(a.items or { }) do
			if checked > 0 and GetTime() >= deadline then
				break
			end
			checked = checked + 1
			local slot = tonumber(item.slot)
			local gemData = item.id and gems[item.id]
			local there = slot and group.gemList[slot]
			if gemData or (not item.id and there and there.gemData) then
				local w = waitsOf(st, a.group, slot or #group.gemList + 1, gemData, field)
				if w then
					w.id, w.slot = item.id, slot
					waits[#waits + 1] = w
				end
			end
		end
		return { checked = checked, waits = waits }
	end

	-- The search of one group (run in the job's coroutine; yields only with the build as it was).
	local function searchGroup(job, spec)
		local gi = spec.group
		job.current = gi
		coroutine.yield()
		local st, group = display(gi)
		assert(group.source == nil, "this group's gems cannot be changed")
		local cfg = job.cfg
		local field = cfg.field
		local useFullDPS = field == "FullDPS"
		local calcFunc, base = calculator(gi)
		local was = budgetOf(base)
		local baseValue = valueOf(base, field)
		local locked = { }
		for _, j in ipairs(spec.locked or { }) do
			locked[tonumber(j)] = true
		end
		local released = { }
		for _, j in ipairs(spec.release or { }) do
			released[tonumber(j)] = true
		end
		-- the supports whose number is not their worth
		local waits = { }
		for j, gem in ipairs(group.gemList) do
			local effect = gem.gemData and gem.gemData.grantedEffect
			if effect and effect.support and gem.enabled then
				waits[j] = waitsOf(st, gi, j, nil, field)
				coroutine.yield()
			end
		end
		local function isKept(j)
			return locked[j] or (waits[j] and not released[j]) or false
		end
		-- the slots searched: the group's supports POB knows, enabled and not kept
		local slots, original, chosen = { }, { }, { }
		for j, gem in ipairs(group.gemList) do
			local effect = gem.gemData and gem.gemData.grantedEffect
			if effect and effect.support then
				original[j] = gem.gemData
				if gem.enabled and not isKept(j) then
					slots[#slots + 1] = j
					chosen[j] = gem.gemData
				end
			end
		end
		job.links[gi] = { slots = slots, chosen = chosen }
		-- the candidates: the selector's, and the group's own supports (one may move to another slot)
		local sel = selectorOf(st, group, #group.gemList + 1, true)
		local cands, seen = { }, { }
		for _, c in ipairs(candidatesOf(st, group, sel)) do
			cands[#cands + 1] = c.gemData
			seen[c.gemData.id] = true
		end
		for _, j in ipairs(slots) do
			local gemData = original[j]
			if not seen[gemData.id] then
				cands[#cands + 1] = gemData
				seen[gemData.id] = true
			end
		end
		local report = {
			group = gi,
			label = group.displayLabel or group.label or "",
			base = baseValue,
			baseText = num(baseValue),
			baseEHP = base.TotalEHP or 0,
		}
		job.reports[#job.reports + 1] = report
		local share = #slots * #cands * cfg.passes
		local doneBefore = job.done
		job.total = job.total + share
		-- the lineage supports socketed elsewhere: every group's enabled gems but the slots searched
		local lineage = { }
		for g, other in ipairs(st.socketGroupList) do
			if other.enabled ~= false then
				for j, gem in ipairs(other.gemList) do
					local searched = job.links[g] and job.links[g].chosen[j] ~= nil
					if not searched and gem.enabled and isLineage(gem.gemData) then
						lineage[gem.gemData.name] = (lineage[gem.gemData.name] or 0) + 1
					end
				end
			end
		end
		local maxCopies = maxLineage()
		local function lineageCount(name, except)
			local n = lineage[name] or 0
			for g, l in pairs(job.links) do
				for j, gemData in pairs(l.chosen) do
					if not (g == gi and j == except) and gemData.name == name then
						n = n + 1
					end
				end
			end
			return n
		end
		local function allowed(gemData, i)
			if converts(gemData) ~= converts(original[i]) then
				return false
			end
			for j, gem in ipairs(group.gemList) do
				local other = chosen[j] or gem.gemData
				if j ~= i and gem.enabled and other and clash(gemData, other) then
					return false
				end
			end
			if isLineage(gemData) and lineageCount(gemData.name, i) + 1 > maxCopies then
				return false
			end
			return true
		end

		-- slot `i` holding `gemData`, the other slots the link's: POB's quick pass as the gem selector sorts with, or a
		-- full calculation (every requirement, EHP)
		local fast = { nodeAlloc = true, requirementsItems = true, requirementsGems = true, skipEHP = field ~= "TotalEHP", fullDPSOnly = useFullDPS }
		local slotSel = { }
		local function try(i, gemData, full)
			slotSel[i] = slotSel[i] or selectorOf(st, group, i)
			local others = { }
			for j, g in pairs(chosen) do
				if j ~= i then
					others[j] = g
				end
			end
			return withLink(st, group, others, function()
				local out = slotSel[i]:CalcOutputWithThisGem(calcFunc, gemData, useFullDPS, not full and fast or nil)
				return valueOf(out, field), budgetOf(out), full and { ehp = out.TotalEHP or 0, costs = costChanges(base, out) } or nil
			end)
		end

		local curValue, curInfo = baseValue, { ehp = base.TotalEHP or 0, costs = { } }
		local alternatives = { }
		-- a link with each of the group's own supports in its own slot (one moved to another slot is the same link)
		local function canonical(map)
			local out = { }
			for j, gemData in pairs(map) do
				out[j] = gemData
			end
			for _, j in ipairs(slots) do
				if out[j] ~= original[j] then
					for _, k in ipairs(slots) do
						if k ~= j and out[k] == original[j] then
							out[j], out[k] = out[k], out[j]
							break
						end
					end
				end
			end
			return out
		end
		local function keep(value, info)
			local canon = canonical(chosen)
			local key = linkKey(slots, canon)
			if key ~= linkKey(slots, original) and (not alternatives[key] or alternatives[key].value < value) then
				local gems = { }
				for _, j in ipairs(slots) do
					gems[#gems + 1] = { slot = j, id = canon[j].id }
				end
				alternatives[key] = { value = value, info = info, gems = gems }
			end
		end
		for pass = 1, cfg.passes do
			local changed = false
			for _, i in ipairs(slots) do
				job.progress = { group = gi, pass = pass, slot = i }
				local ranked = { }
				for _, gemData in ipairs(cands) do
					if gemData ~= chosen[i] and allowed(gemData, i) then
						local value, budget = try(i, gemData, false)
						if value > curValue and keepsBudget(budget, was, cfg) then
							ranked[#ranked + 1] = { gemData = gemData, value = value }
						end
					end
					job.done = job.done + 1
					coroutine.yield()
				end
				table.sort(ranked, function(a, b)
					if a.value ~= b.value then
						return a.value > b.value
					end
					return a.gemData.id < b.gemData.id
				end)
				local best
				for k = 1, math.min(cfg.top, #ranked) do
					local r = ranked[k]
					local value, budget, info = try(i, r.gemData, true)
					if keepsBudget(budget, was, cfg) then
						local old = chosen[i]
						chosen[i] = r.gemData
						keep(value, info)
						chosen[i] = old
						if value > curValue and (not best or value > best.value) then
							best = { gemData = r.gemData, value = value, info = info }
						end
					end
					coroutine.yield()
				end
				local gainPct = best and (curValue ~= 0 and (best.value - curValue) / math.abs(curValue) * 100 or math.huge)
				if best and gainPct >= cfg.minGain then
					chosen[i] = best.gemData
					curValue, curInfo = best.value, best.info
					changed = true
				end
			end
			if not changed then
				break
			end
		end
		-- the group's whole share of the progress, the passes left out too
		job.done = doneBefore + share

		-- what each change gains in the link found: the link calculated in full with that slot's own gem back
		chosen = canonical(chosen)
		job.links[gi].chosen = chosen
		local gains = { }
		for _, j in ipairs(slots) do
			if chosen[j] ~= original[j] then
				local value = try(j, original[j], true)
				gains[j] = { delta = curValue - value, deltaText = (curValue >= value and "+" or "") .. num(curValue - value), pct = pct(curValue, value) }
				coroutine.yield()
			end
		end

		local function summary(value, info)
			return {
				value = value,
				text = num(value),
				delta = value - baseValue,
				deltaText = (value >= baseValue and "+" or "") .. num(value - baseValue),
				pct = pct(value, baseValue),
				ehp = info.ehp,
				ehpText = num(info.ehp, 0),
				ehpDelta = info.ehp - report.baseEHP,
				ehpDeltaText = (info.ehp >= report.baseEHP and "+" or "") .. num(info.ehp - report.baseEHP, 0),
				costs = info.costs,
			}
		end
		report.slots = { }
		for j, gem in ipairs(group.gemList) do
			if original[j] then
				local to = chosen[j] or original[j]
				report.slots[#report.slots + 1] = {
					slot = j,
					locked = locked[j] or false,
					kept = isKept(j) and true or false,
					waits = waits[j],
					enabled = gem.enabled and true or false,
					from = gemEntry(st, original[j], gem),
					to = gemEntry(st, to, gem),
					changed = to ~= original[j],
					gain = to ~= original[j] and gains[j] or nil,
				}
			end
		end
		for k, v in pairs(summary(curValue, curInfo)) do
			report[k] = v
		end
		report.baseEHPText = num(report.baseEHP, 0)
		report.changed = linkKey(slots, chosen) ~= linkKey(slots, original)
		-- the best whole links calculated in full, the one found first
		local list = { }
		for key, alt in pairs(alternatives) do
			if alt.value > baseValue then
				list[#list + 1] = { key = key, alt = alt }
			end
		end
		local bestKey = linkKey(slots, chosen)
		table.sort(list, function(a, b)
			if (a.key == bestKey) ~= (b.key == bestKey) then
				return a.key == bestKey
			end
			if a.alt.value ~= b.alt.value then
				return a.alt.value > b.alt.value
			end
			return a.key < b.key
		end)
		report.alternatives = { }
		for k = 1, math.min(cfg.top, #list) do
			local alt = list[k].alt
			local entry = summary(alt.value, alt.info)
			entry.gems = { }
			for _, g in ipairs(alt.gems) do
				if g.id ~= original[g.slot].id then
					local gemData = s.build().data.gems[g.id]
					local e = gemEntry(st, gemData, group.gemList[g.slot])
					e.slot = g.slot
					e.replaces = original[g.slot].name
					entry.gems[#entry.gems + 1] = e
				end
			end
			report.alternatives[#report.alternatives + 1] = entry
		end
	end

	-- Starts the search of `{ group, locked?, release?, groups?, field?, minGain?, maxCostIncrease?, passes?, top? }`: group `group`
	-- (its support slots `locked`, 1-based, kept, and those whose number is not their worth but the ones in `release`), or
	-- each of `groups` (`{ group, locked?, release? }`) in turn, ranked by `field`
	-- (the tab's "Sort gems by" by default); a support kept only when it gains `minGain` percent (1); costs up by at most
	-- `maxCostIncrease` percent (none); `passes` over the slots (2); `top` full calculations a slot, and alternatives (5).
	-- `linkStep` runs it.
	function ops.linkStart(a)
		local b = s.build()
		local st = tab()
		local specs = { }
		if type(a.groups) == "table" and a.groups[1] then
			for _, g in ipairs(a.groups) do
				specs[#specs + 1] = type(g) == "table" and { group = tonumber(g.group), locked = g.locked, release = g.release } or { group = tonumber(g) }
			end
		else
			specs[1] = { group = tonumber(a.group), locked = a.locked, release = a.release }
		end
		for _, spec in ipairs(specs) do
			local group = st.socketGroupList[spec.group]
			assert(group, "no such socket group")
			assert(group.source == nil, "this group's gems cannot be changed")
		end
		local cfg = {
			field = a.field or st.sortGemsByDPSField or "CombinedDPS",
			minGain = tonumber(a.minGain) or 1,
			maxCostIncrease = tonumber(a.maxCostIncrease),
			passes = math.max(1, math.min(3, tonumber(a.passes) or 2)),
			top = math.max(1, math.min(8, tonumber(a.top) or 5)),
		}
		local job = {
			cfg = cfg,
			revision = b.outputRevision,
			groups = st.socketGroupList,
			current = specs[1].group,
			links = { },
			reports = { },
			done = 0,
			total = 0,
			started = GetTime(),
		}
		job.co = coroutine.create(function()
			for _, spec in ipairs(specs) do
				searchGroup(job, spec)
			end
		end)
		link = job
		return { field = cfg.field }
	end

	-- Goes on with the search for about `budget` ms (200): `{ progress: { done, total, group, pass, slot } }` while it
	-- runs, `{ done, field, groups }` when it is done (each group: its value before and after, EHP, cost changes, each
	-- support slot's gem before and after with what it gained, whether it was `kept` and what it `waits` for (`waitsOf`),
	-- and the best whole links), `{ stale }` when the build
	-- changed meanwhile.
	function ops.linkStep(a)
		local b = s.build()
		local job = assert(link, "no link is being optimised")
		if b.outputRevision ~= job.revision or tab().socketGroupList ~= job.groups then
			link = nil
			return { stale = true }
		end
		local budget = tonumber(a.budget) or 200
		local deadline = GetTime() + budget
		local ok, err = true, nil
		repeat
			local g = job.current
			local okStep, res = pcall(asMain, g, function()
				-- the gem selectors calculate with the group shown (another request may have shown another)
				display(g)
				local r, e = true, nil
				repeat
					r, e = coroutine.resume(job.co)
				until not r or coroutine.status(job.co) == "dead" or job.current ~= g or GetTime() >= deadline
				return { r, e }
			end)
			if not okStep then
				ok, err = false, res
			elseif not res[1] then
				ok, err = false, res[2]
			end
		until not ok or coroutine.status(job.co) == "dead" or GetTime() >= deadline
		wipeCalculator()
		if not ok then
			link = nil
			error(err, 0)
		end
		local progress = { done = job.done, total = math.max(job.total, job.done), group = job.progress and job.progress.group or job.current,
			pass = job.progress and job.progress.pass or 1, slot = job.progress and job.progress.slot or s.json.null }
		if coroutine.status(job.co) ~= "dead" then
			return { progress = progress }
		end
		link = nil
		return { done = true, field = job.cfg.field, groups = job.reports, ms = GetTime() - job.started }
	end

	-- Drops the search running.
	function ops.linkStop()
		link = nil
		return { }
	end

	-- Puts a found link in, as one change: `{ group, gems: [{ slot, id }] }`, or `{ links: [{ group, gems }] }` for several
	-- groups. Each gem is chosen in its slot's gem selector, as skills.setGem chooses one; one undo state for them all.
	function ops.applyLink(a)
		local links = type(a.links) == "table" and a.links[1] and a.links or { { group = a.group, gems = a.gems } }
		local st = tab()
		for _, l in ipairs(links) do
			local _, group = display(tonumber(l.group))
			assert(group.source == nil, "this group's gems cannot be changed")
			for _, g in ipairs(l.gems or { }) do
				local slot = tonumber(g.slot)
				assert(group.gemList[slot], "no such gem")
				st:UpdateGemSlots()
				local sel = st.gemSlots[slot].nameSpec
				sel.dropped = true
				sel:UpdateSortCache()
				sel:BuildList("")
				sel.dropped = false
				local found
				for index, key in ipairs(sel.list) do
					local gem = sel.gems[key]
					if gem and gem.id == g.id then
						found = index
					end
				end
				assert(found, "Path of Building does not offer this gem here")
				sel.initialBuf = sel.buf
				sel.selIndex = found
				sel:SetText(sel.gems[sel.list[found]].name)
				sel:UpdateGem(false, false)
			end
		end
		st:AddUndoState()
		st.build.buildFlag = true
		return { }
	end

	return ops
end
