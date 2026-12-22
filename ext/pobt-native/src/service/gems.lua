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

	-- The skill's costs POB calculated (`<resource>Cost` of each resource it `HasCost` for).
	local function costsOf(out)
		local list = { }
		for k, v in pairs(out) do
			local res = type(k) == "string" and k:match("^(.+)HasCost$")
			if res and v and type(out[res .. "Cost"]) == "number" then
				list[res] = out[res .. "Cost"]
			end
		end
		return list
	end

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

	-- Tries gems `{ group, ids, mode = "add" | "replace", field? }`: each added to the group, or in place of each of its
	-- supports in turn (the best kept, and every slot's value). Answers `{ base, baseText, results }`, each result
	-- `{ id, value, text, delta, deltaText, pct, costs, slot?, replaces?, slots?, level, quality }`.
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
							slots[#slots + 1] = { slot = j, value = r.value, text = r.text, pct = r.pct }
							if not best or r.value > best.value then
								best = r
							end
						end
						if best then
							best.slots = slots
							out[#out + 1] = best
						end
					else
						local sel = selectorOf(st, group, #group.gemList + 1)
						-- as the selector hovering a gem: POB's quick pass for its sort loop
						local fast = { nodeAlloc = true, requirementsItems = true, requirementsGems = true, skipEHP = field ~= "TotalEHP", fullDPSOnly = useFullDPS }
						local output = sel:CalcOutputWithThisGem(calcFunc, gemData, useFullDPS, fast)
						out[#out + 1] = result(base, output, field, { id = id, level = level, quality = st.defaultGemQuality or 0 })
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

	return ops
end
