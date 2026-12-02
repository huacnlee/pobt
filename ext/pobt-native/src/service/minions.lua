-- Spectres and other minions by what each adds to the build ("minions.<op>"), from Path of Building's minion data and calculations. `s` is service.lua's shared table.
--
-- A skill with a choice of minion (Raise Spectre, PoE2's spectres and companions, any skill with a minion list) takes
-- the minion its gem names (`srcInstance.skillMinion`, set by the sidebar's minion drop-down) from its list: the
-- build's spectre library (`build.spectreList`, PoE2's `beastList` for companions) or the skill's own. A minion is
-- tried by putting it in that list, if it is not there yet, and choosing it for the skill, then POB's calculator
-- (calcs.getMiscCalculator) runs with the skill as the main one; the build is put back as it was. Applying it is the
-- spectre library's Save and the minion drop-down's choice, as POB does them (Build.lua OpenSpectreLibrary,
-- controls.mainSkillMinion).
--
-- A search is split by the page into requests of a few minions each (`evaluate`), so POB never stops for long.
return function(s)
	local ops = { }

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

	local function wipeCalculator()
		if wipeTable and GlobalCache and GlobalCache.cachedData and GlobalCache.cachedData.CALCULATOR then
			wipeTable(GlobalCache.cachedData.CALCULATOR)
		end
	end

	-- The value the gem selector sorts by (GemSelectControl:DPSBuilder): a minion skill's is its minion's Combined DPS.
	local function valueOf(out, field)
		return (field == "FullDPS" and out[field] ~= nil and out[field]) or (out.Minion and out.Minion.CombinedDPS) or (out[field] ~= nil and out[field]) or 0
	end

	-- Which of the build's lists a skill's minions come from: "spectre" (build.spectreList), "beast" (PoE2's
	-- companions, build.beastList), or nil for the skill's own list (CalcActiveSkill's "Create minion").
	local function libraryOf(skill)
		local b = s.build()
		local effect = skill.activeEffect.grantedEffect
		if not effect.minionList then
			return nil
		end
		if effect.name:match("^Companion") and b.beastList then
			return "beast"
		elseif not effect.minionList[1] or effect.name:match("^Spectre") then
			return "spectre"
		end
		return nil
	end

	local function libraryList(kind)
		local b = s.build()
		return kind == "beast" and b.beastList or b.spectreList
	end

	local function contains(list, v)
		for i, x in ipairs(list) do
			if x == v then
				return i
			end
		end
	end

	-- The skills that take a choice of minion: `{ group, skill, name, label, library, minion, main }`.
	local function minionSkills()
		local b = s.build()
		local out = { }
		for i, group in ipairs(b.skillsTab.socketGroupList) do
			for j, skill in ipairs(group.displaySkillList or { }) do
				local effect = skill.activeEffect and skill.activeEffect.grantedEffect
				if effect and not effect.minionHasItemSet and not (skill.skillFlags and skill.skillFlags.disable)
					and (effect.minionList or (skill.minionList and skill.minionList[1])) then
					local src = skill.activeEffect.srcInstance
					out[#out + 1] = {
						group = i,
						skill = j,
						name = effect.name,
						label = group.displayLabel or group.label or "",
						library = libraryOf(skill) or s.json.null,
						minion = (src and src.skillMinion) or (skill.minion and skill.minion.type) or s.json.null,
						main = i == b.mainSocketGroup and (group.mainActiveSkill or 1) == j or nil,
					}
				end
			end
		end
		return out
	end

	local function skillOf(a)
		local b = s.build()
		local group = assert(b.skillsTab.socketGroupList[a.group], "no such socket group")
		local skill = assert(group.displaySkillList and group.displaySkillList[a.skill or 1], "no such skill")
		return group, skill
	end

	local function minionRow(id, kind)
		local b = s.build()
		local m = b.data.minions[id]
		if not m then
			return nil
		end
		local flags = m.extraFlags or { }
		return {
			id = id,
			name = m.name,
			category = m.monsterCategory or "",
			recommended = (kind == "beast" and flags.recommendedBeast or flags.recommendedSpectre) and true or false,
			corpse = m.itemisedCorpse and true or false,
			inBuild = kind and contains(libraryList(kind), id) and true or false,
		}
	end

	-- The skills with a choice of minion (`{ skills }`), and with `{ group, skill }` the minions it can take (`{ minions,
	-- library, current }`): every spectre POB knows for a spectre skill (PoE2's beasts for a companion), sorted by name.
	function ops.list(a)
		local out = { skills = minionSkills() }
		if a.group then
			local _, skill = skillOf(a)
			local kind = libraryOf(skill)
			local b = s.build()
			local ids = { }
			if kind then
				for id in pairs(b.data.spectres or { }) do
					local m = b.data.minions[id]
					if m and (kind ~= "beast" or m.monsterCategory == "Beast") then
						ids[#ids + 1] = id
					end
				end
			else
				for _, id in ipairs(skill.minionList or { }) do
					ids[#ids + 1] = id
				end
			end
			local minions = { }
			for _, id in ipairs(ids) do
				minions[#minions + 1] = minionRow(id, kind)
			end
			table.sort(minions, function(x, y)
				if x.name == y.name then
					return x.id < y.id
				end
				return x.name < y.name
			end)
			local src = skill.activeEffect.srcInstance
			out.library = kind or s.json.null
			out.minions = minions
			out.current = (src and src.skillMinion) or (skill.minion and skill.minion.type) or s.json.null
			local fields = { }
			for _, v in ipairs(b.skillsTab.controls.sortGemsByDPSFieldControl.list or { }) do
				if type(v) == "table" and v.type then
					fields[#fields + 1] = { type = v.type, label = v.label }
				end
			end
			out.fields = fields
			out.field = b.skillsTab.sortGemsByDPSField or "CombinedDPS"
		end
		return out
	end

	-- Runs `f` with the skill as the main one, the build's own choice afterwards.
	local function asMain(a, f)
		local b = s.build()
		local group = skillOf(a)
		local savedGroup, savedSkill = b.mainSocketGroup, group.mainActiveSkill
		b.mainSocketGroup = a.group
		group.mainActiveSkill = a.skill or 1
		local ok, res, more = pcall(f)
		b.mainSocketGroup = savedGroup
		group.mainActiveSkill = savedSkill
		if not ok then
			wipeCalculator()
			error(res, 0)
		end
		return res, more
	end

	local kept
	local function calculator(a)
		local b = s.build()
		local key = table.concat({ tostring(b.outputRevision), a.group, a.skill or 1 }, "|")
		-- (each build POB opens has its own Calcs tab, its revisions counted from 1 again)
		if kept and kept.calcsTab == b.calcsTab and kept.key == key then
			return kept.calcFunc, kept.base
		end
		local calcFunc, base = asMain(a, function()
			return b.calcsTab.calcs.getMiscCalculator(b)
		end)
		wipeCalculator()
		kept = { calcsTab = b.calcsTab, key = key, calcFunc = calcFunc, base = base }
		return calcFunc, base
	end

	-- POB's output with minion `id` chosen for the skill (added to the library first when it is not there), the build
	-- as it was afterwards.
	local function outputWith(a, id, calcFunc, useFullDPS)
		local _, skill = skillOf(a)
		local kind = libraryOf(skill)
		local list = kind and libraryList(kind)
		local added = list and not contains(list, id)
		local src = skill.activeEffect.srcInstance
		local savedMinion, savedMinionSkill = src.skillMinion, src.skillMinionSkill
		if added then
			list[#list + 1] = id
		end
		src.skillMinion = id
		if id ~= savedMinion then
			src.skillMinionSkill = nil
		end
		-- the Full DPS roll-up reuses POB's cached skills: none may be of another minion
		wipeCalculator()
		local ok, out = pcall(calcFunc, nil, useFullDPS)
		src.skillMinion, src.skillMinionSkill = savedMinion, savedMinionSkill
		if added then
			table.remove(list, contains(list, id))
		end
		if not ok then
			error(out, 0)
		end
		return out
	end

	local function stat(out, key)
		local m = out.Minion
		return m and type(m[key]) == "number" and m[key] or 0
	end

	-- Tries minions `{ group, skill, ids, field? }` for the skill: `{ base, baseText, results }`, each result `{ id,
	-- value, text, delta, deltaText, pct, life, lifeText, es, esText, speed, speedText }` (the minion's own numbers).
	function ops.evaluate(a)
		local b = s.build()
		local field = a.field or b.skillsTab.sortGemsByDPSField or "CombinedDPS"
		local useFullDPS = field == "FullDPS"
		local calcFunc, base = calculator(a)
		local baseValue = valueOf(base, field)
		local results = asMain(a, function()
			local out = { }
			for _, id in ipairs(a.ids or { }) do
				if b.data.minions[id] then
					local output = outputWith(a, id, calcFunc, useFullDPS)
					local value = valueOf(output, field)
					out[#out + 1] = {
						id = id,
						value = value,
						text = num(value),
						delta = value - baseValue,
						deltaText = (value >= baseValue and "+" or "") .. num(value - baseValue),
						pct = pct(value, baseValue),
						life = stat(output, "Life"),
						lifeText = num(stat(output, "Life"), 0),
						es = stat(output, "EnergyShield"),
						esText = num(stat(output, "EnergyShield"), 0),
						speed = stat(output, "Speed"),
						speedText = num(stat(output, "Speed"), 2),
					}
				end
			end
			return out
		end)
		wipeCalculator()
		return { base = baseValue, baseText = num(baseValue), results = results }
	end

	local function linesOf(tip)
		local lines = { }
		for _, line in ipairs(tip.lines) do
			if line.text then
				lines[#lines + 1] = { text = line.text, size = line.size }
			else
				lines[#lines + 1] = { sep = true }
			end
		end
		return lines
	end

	-- POB's tooltip of minion `{ id }` (MinionListControl:AddValueTooltip, as the spectre library shows it), and with `{
	-- group, skill }` what choosing it for that skill would change (Build:AddStatComparesToTooltip).
	function ops.compare(a)
		local b = s.build()
		assert(b.data.minions[a.id], "no such minion")
		local tip = s.tooltip()
		local class = common.classes.MinionListControl
		if class and class.AddValueTooltip then
			pcall(class.AddValueTooltip, { data = b.data }, tip, 1, a.id)
		else
			tip:AddLine(20, "^7" .. b.data.minions[a.id].name)
		end
		if a.group then
			local calcFunc, base = calculator(a)
			local output = asMain(a, function()
				return outputWith(a, a.id, calcFunc, (b.skillsTab.sortGemsByDPSField or "") == "FullDPS")
			end)
			wipeCalculator()
			tip:AddSeparator(10)
			b:AddStatComparesToTooltip(tip, base, output, "^7Selecting this minion will give you:")
		end
		return { lines = linesOf(tip) }
	end

	-- Chooses minion `{ group, skill, id }` for the skill: added to the build's library as its Save does, then chosen as
	-- the sidebar's minion drop-down does.
	function ops.apply(a)
		local b = s.build()
		local _, skill = skillOf(a)
		assert(b.data.minions[a.id], "no such minion")
		local kind = libraryOf(skill)
		if kind then
			local list = copyTable(libraryList(kind))
			if not contains(list, a.id) then
				list[#list + 1] = a.id
			end
			if kind == "beast" then
				b.beastList = list
			else
				b.spectreList = list
			end
		else
			assert(contains(skill.minionList or { }, a.id), "this skill cannot have that minion")
		end
		local src = skill.activeEffect.srcInstance
		if src.skillMinion ~= a.id then
			src.skillMinionSkill = nil
		end
		src.skillMinion = a.id
		b.modFlag = true
		b.buildFlag = true
		return { }
	end

	-- Takes minion `{ library, id }` out of the build's library ("spectre" or "beast"), as its Remove and Save do.
	function ops.remove(a)
		local b = s.build()
		local list = copyTable(libraryList(a.library))
		local i = contains(list, a.id)
		if i then
			table.remove(list, i)
			if a.library == "beast" then
				b.beastList = list
			else
				b.spectreList = list
			end
			b.modFlag = true
			b.buildFlag = true
		end
		return { }
	end

	return ops
end
