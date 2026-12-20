-- The build's configuration sets as scenes to see it in ("configsets.<op>"): Path of Building's own config sets
-- (ConfigTab's set list and its Manage... popup, Classes/ConfigSetService.lua) and its own options
-- (Modules/ConfigOptions.lua) only. `s` is service.lua's shared table.
--
-- A preset is a list of POB option ids and values, each checked against ConfigOptions.lua when read (the option is
-- there, the value is one it takes), so a POB update that renames or drops an option drops it from the preset instead
-- of setting something POB does not know. A scene's numbers are POB's calculator (CalcsTab's misc calculator) on the
-- build with that set's options; the active set, its mod lists and placeholders are put back exactly after each.
local varList = require("Modules.ConfigOptions")

return function(s)
	local ops = { }

	local byVar = { }
	for _, varData in ipairs(varList) do
		if varData.var then
			byVar[varData.var] = varData
		end
	end

	-- The fights POBT offers to start a scene from: POB's options only, by id. `name` is POBT's (translated by the page).
	local PRESETS = {
		{ id = "dummy", values = {
			{ "enemyIsBoss", "None" },
			{ "conditionEnemyRareOrUnique", false },
			{ "conditionKilledRecently", false },
			{ "conditionEnemyShocked", false },
			{ "conditionEnemyChilled", false },
			{ "conditionEnemyIgnited", false },
			{ "conditionEnemyFrozen", false },
		} },
		{ id = "mapping", values = {
			{ "enemyIsBoss", "None" },
			{ "conditionEnemyRareOrUnique", false },
			{ "conditionKilledRecently", true },
		} },
		{ id = "boss", values = {
			{ "enemyIsBoss", "Boss" },
			{ "conditionEnemyRareOrUnique", true },
			{ "conditionKilledRecently", false },
		} },
		{ id = "pinnacle", values = {
			{ "enemyIsBoss", "Pinnacle" },
			{ "conditionEnemyRareOrUnique", true },
			{ "conditionKilledRecently", false },
		} },
		{ id = "pinnacleShocked", values = {
			{ "enemyIsBoss", "Pinnacle" },
			{ "conditionEnemyRareOrUnique", true },
			{ "conditionKilledRecently", false },
			{ "conditionEnemyShocked", true },
		} },
		{ id = "uber", values = {
			{ "enemyIsBoss", "Uber" },
			{ "conditionEnemyRareOrUnique", true },
			{ "conditionKilledRecently", false },
		} },
	}

	local function tab()
		local b = s.build()
		assert(main.mode == "BUILD" and b and b.configTab and b.calcsTab and b.calcsTab.mainOutput, "no build is open")
		return b.configTab, b
	end

	local NUMBER = { count = true, integer = true, countAllowZero = true, float = true }

	-- Option `var` taking `value`, by ConfigOptions.lua: its varData, or nil and why not.
	local function check(var, value)
		local varData = type(var) == "string" and byVar[var]
		if not varData then
			return nil, "unknown"
		end
		local t = varData.type
		if t == "check" then
			return type(value) == "boolean" and varData or nil, "value"
		elseif t == "list" then
			for _, v in ipairs(type(varData.list) == "table" and varData.list or { }) do
				if type(v) == "table" and v.val == value then
					return varData
				end
			end
			return nil, "value"
		elseif NUMBER[t] then
			return tonumber(value) and varData or nil, "value"
		elseif t == "text" then
			return type(value) == "string" and varData or nil, "value"
		end
		return nil, "unknown"
	end

	-- Sets option `var` to `value` on the active set through its control, as the user would (POB's handler, undo).
	local function setOption(t, varData, value)
		local c = assert(t.varControls[varData.var], "no control for " .. varData.var)
		if varData.type == "list" then
			for i, v in ipairs(c.list) do
				if type(v) == "table" and v.val == value then
					s.act(c, i)
					return
				end
			end
		elseif NUMBER[varData.type] then
			s.act(c, tostring(tonumber(value)))
		else
			s.act(c, value)
		end
	end

	-- The value a new set starts with (ConfigTab:CreateConfigSet).
	local function initial(varData)
		if varData.defaultIndex and type(varData.list) == "table" and varData.list[varData.defaultIndex] then
			return varData.list[varData.defaultIndex].val
		end
		return varData.defaultState
	end

	-- What a set changes from a new one: `{ var = value }`, in ConfigOptions.lua's order as `order`.
	local function changed(set)
		local out, order = { }, { }
		for _, varData in ipairs(varList) do
			local var = varData.var
			local v = var and varData.label and set.input[var]
			if v ~= nil and check(var, v) then
				local d = initial(varData)
				local same
				if d ~= nil then
					same = v == d
				else
					same = v == false or v == "" or (v == 0 and varData.type ~= "countAllowZero")
				end
				if not same then
					out[var] = v
					order[#order + 1] = var
				end
			end
		end
		return out, order
	end

	local function setId(t, index)
		local id = t.configSetOrderList[tonumber(index) or 0]
		assert(id and t.configSets[id], "no such config set")
		return id
	end

	-- POB's service behind its Manage... popup: PoE1's POB constructs it with :ConfigSetService(), PoE2's in new() itself.
	local function service(t)
		if not common.classes.ConfigSetService then
			LoadModule("Classes/ConfigSetService")
		end
		if rawget(common.classes.ConfigSetService, "ConfigSetService") then
			return new("ConfigSetService"):ConfigSetService(t)
		end
		return new("ConfigSetService", t)
	end

	local function title(name)
		name = tostring(name or ""):gsub("^%s+", ""):gsub("%s+$", "")
		return name ~= "" and name or nil
	end

	-- The presets as this POB takes them: each value checked; what it does not know is in `dropped`.
	local function presets()
		local out = { }
		for _, p in ipairs(PRESETS) do
			local values, dropped = { }, { }
			for _, pair in ipairs(p.values) do
				local varData = check(pair[1], pair[2])
				if varData then
					-- a list's value as POB's drop-down names it
					local text
					if varData.type == "list" then
						for _, v in ipairs(varData.list) do
							if v.val == pair[2] then
								text = v.label
							end
						end
					end
					values[#values + 1] = { var = pair[1], value = pair[2], label = varData.label, text = text }
				else
					dropped[#dropped + 1] = pair[1]
				end
			end
			out[#out + 1] = { id = p.id, values = values, dropped = dropped }
		end
		return out
	end

	-- POB saves numeric inputs in each ConfigSet. Leave legacy builds alone until
	-- the player creates a levelled copy, then remember the original level too.
	local function levelOf(input)
		local n = input.pobtCharacterLevel
		if type(n) == "number" and n >= 1 and n <= 100 and n == math.floor(n) then return n end
	end

	-- Gives every set without a level the build's current one. Once one set has a level, a set without would keep
	-- whichever level the set before it left.
	local function recordLevels(t, b)
		for _, set in pairs(t.configSets) do
			if not levelOf(set.input) then
				set.input.pobtCharacterLevel = b.characterLevel
				set.input.pobtAutoLevel = b.characterLevelAutoMode or nil
			end
		end
	end

	-- A new set, at the build's current level when the build's sets have levels.
	local function newSet(name)
		local t, b = tab()
		local levelled = false
		for _, set in pairs(t.configSets) do
			levelled = levelled or levelOf(set.input) ~= nil
		end
		service(t):NewConfigSet(name)
		if levelled then
			recordLevels(t, b)
		end
	end

	function s.restoreConfigLevel()
		local t, b = tab()
		local level = levelOf(t.input)
		if not level then return end
		s.act(b.controls.characterLevel, tostring(level))
		if t.input.pobtAutoLevel == true then
			b.characterLevelAutoMode = true
			b.controls.levelScalingButton.label = "Auto"
		end
	end

	-- The sets in POB's order: title, whether active, how many options it changes from a new set.
	function ops.read()
		local t = tab()
		local sets = { }
		for i, id in ipairs(t.configSetOrderList) do
			local set = t.configSets[id]
			local _, order = changed(set)
			sets[i] = { index = i, title = set.title or "Default", active = id == t.activeConfigSetId, changed = #order, level = levelOf(set.input) }
		end
		return { sets = sets, presets = presets() }
	end

	-- A new set named `title`, made active (POB's "New" in Manage...).
	function ops.new(a)
		newSet(title(a.title) or "New Config Set")
		return { }
	end

	-- A copy of set `index` named `title`, made active (POB's "Copy").
	function ops.copy(a)
		local t, b = tab()
		local id = setId(t, a.index)
		local name = title(a.title) or ((t.configSets[id].title or "Default") .. " (Copy)")
		if a.level ~= nil then
			assert(id == t.activeConfigSetId, "copy the active configuration first")
			local level = assert(levelOf({ pobtCharacterLevel = a.level }), "level must be 1-100")
			local original = t.input
			local copy = t:CopyConfigSet(id, name)
			original.pobtCharacterLevel = b.characterLevel
			original.pobtAutoLevel = b.characterLevelAutoMode or nil
			recordLevels(t, b)
			copy.input.pobtCharacterLevel, copy.input.pobtAutoLevel = level, nil
			t:SetActiveConfigSet(copy.id, false, true)
			t:AddUndoState()
			b:SyncLoadouts()
		else
			service(t):CopyConfigSet(id, name)
		end
		s.restoreConfigLevel()
		return { }
	end

	-- Renames set `index` (POB's "Rename").
	function ops.rename(a)
		local t = tab()
		service(t):RenameConfigSet(setId(t, a.index), assert(title(a.title), "a config set needs a name"))
		return { }
	end

	-- Deletes set `index` (POB's "Delete"; the last one stays). The screens ask first, as POB does.
	function ops.delete(a)
		local t = tab()
		assert(#t.configSetOrderList > 1, "the last config set cannot be deleted")
		local index = tonumber(a.index)
		service(t):DeleteConfigSet(setId(t, index), index)
		s.restoreConfigLevel()
		return { }
	end

	-- Applies `values` (`{ var = value }`, or a preset's id as `preset`) to a copy of the active set named `title`
	-- (`into = "active"`: to the active set itself), each through its option's control. Answers what was set and what
	-- this POB does not take.
	local function apply(t, values, a)
		if a.into ~= "active" then
			local id = t.activeConfigSetId
			service(t):CopyConfigSet(id, title(a.title) or ((t.configSets[id].title or "Default") .. " (Copy)"))
		end
		local applied, dropped = { }, { }
		for _, pair in ipairs(values) do
			local varData = check(pair[1], pair[2])
			if varData and t.varControls[pair[1]] then
				setOption(t, varData, pair[2])
				applied[#applied + 1] = pair[1]
			else
				dropped[#dropped + 1] = tostring(pair[1])
			end
		end
		return { applied = applied, dropped = dropped }
	end

	function ops.preset(a)
		local t = tab()
		for _, p in ipairs(PRESETS) do
			if p.id == a.preset then
				return apply(t, p.values, a)
			end
		end
		error("no such preset", 0)
	end

	-- A scene as JSON: set `index`'s title and the options it changes from a new set, POB's ids and values only.
	function ops.export(a)
		local t = tab()
		local set = t.configSets[setId(t, a.index)]
		local options, order = changed(set)
		return { title = set.title or "Default", options = options, order = order }
	end

	-- A scene from JSON (`{ title, options = { var = value } }`, as `export` gives it): a new set, from a new set's
	-- options, with each option this POB takes set through its control. Answers what was set and what was dropped.
	function ops.import(a)
		local t = tab()
		assert(type(a.options) == "table", "this is not a POBT config scene")
		local values = { }
		-- in ConfigOptions.lua's order, as POB's own handlers would see them set one after another
		for _, varData in ipairs(varList) do
			local v = varData.var and a.options[varData.var]
			if v ~= nil and v ~= s.json.null then
				values[#values + 1] = { varData.var, v }
			end
		end
		local dropped = { }
		for k in pairs(a.options) do
			if not byVar[k] then
				dropped[#dropped + 1] = tostring(k)
			end
		end
		newSet(title(a.title) or "Imported")
		local r = apply(t, values, { into = "active" })
		for _, k in ipairs(dropped) do
			r.dropped[#r.dropped + 1] = k
		end
		table.sort(r.dropped)
		return r
	end

	local MAX_HITS = { "PhysicalMaximumHitTaken", "FireMaximumHitTaken", "ColdMaximumHitTaken", "LightningMaximumHitTaken", "ChaosMaximumHitTaken" }

	-- The headline numbers of an output, POB's own (as compare.lua reads them): Full DPS when the build has one, else
	-- Combined DPS, else its minion's; the max hit is the smallest of POB's max hits by damage type.
	local function stats(out)
		local dps, stat = out.FullDPS or 0, "FullDPS"
		if dps == 0 then
			dps, stat = out.CombinedDPS or 0, "CombinedDPS"
		end
		if dps == 0 and type(out.Minion) == "table" then
			dps, stat = out.Minion.FullDPS or out.Minion.CombinedDPS or 0, "Minion"
		end
		local maxHit
		for _, k in ipairs(MAX_HITS) do
			local v = out[k]
			if type(v) == "number" and (not maxHit or v < maxHit) then
				maxHit = v
			end
		end
		local row = { dps = dps, dpsStat = stat, ehp = out.TotalEHP or 0, maxHit = maxHit or 0, life = out.Life or 0, es = out.EnergyShield or 0 }
		-- as POB writes them (formatNumSep: its separators)
		row.text = { }
		for _, k in ipairs({ "dps", "ehp", "maxHit", "life", "es" }) do
			row.text[k] = formatNumSep(tostring(round(row[k])))
		end
		return row
	end

	-- Every set's headline numbers: POB's calculator on the build with each set's options in turn, as if it were the
	-- active one (ConfigTab:BuildModList, which the calculation reads), then the active set exactly as it was: its id,
	-- input, placeholders, mod lists, enemy level, every set's placeholders and the option controls' placeholders, and
	-- whether POB was to recalculate. Nothing is redrawn and no undo state is added.
	function ops.compare()
		local t, b = tab()
		local keep = {
			id = t.activeConfigSetId, input = t.input, placeholder = t.placeholder,
			modList = t.modList, enemyModList = t.enemyModList, enemyLevel = t.enemyLevel,
			buildFlag = b.buildFlag, modFlag = t.modFlag, revision = b.outputRevision, level = b.characterLevel,
		}
		local placeholders = { }
		for id, set in pairs(t.configSets) do
			placeholders[id] = copyTable(set.placeholder)
		end
		local controls = { }
		for var, c in pairs(t.varControls) do
			controls[var] = c.placeholder
		end
		local function restore()
			b.characterLevel = keep.level
			t.activeConfigSetId, t.input, t.placeholder = keep.id, keep.input, keep.placeholder
			t.modList, t.enemyModList, t.enemyLevel = keep.modList, keep.enemyModList, keep.enemyLevel
			for id, set in pairs(t.configSets) do
				wipeTable(set.placeholder)
				for k, v in pairs(placeholders[id]) do
					set.placeholder[k] = v
				end
			end
			for var, c in pairs(t.varControls) do
				c.placeholder = controls[var]
			end
			b.buildFlag, t.modFlag = keep.buildFlag, keep.modFlag
			-- cached by skill, not by configuration: no later calculation may reuse a scene's
			wipeTable(GlobalCache.cachedData.CALCULATOR)
		end
		local out = { }
		local ok, err = pcall(function()
			for i, id in ipairs(t.configSetOrderList) do
				local set = t.configSets[id]
				b.characterLevel = levelOf(set.input) or keep.level
				t.activeConfigSetId, t.input, t.placeholder = id, set.input, set.placeholder
				t:BuildModList()
				wipeTable(GlobalCache.cachedData.CALCULATOR)
				local _, base = b.calcsTab.calcs.getMiscCalculator(b)
				local row = stats(base)
				row.level = levelOf(set.input)
				row.index, row.title, row.active = i, set.title or "Default", id == keep.id
				out[i] = row
			end
		end)
		restore()
		assert(ok, err)
		-- the build is as it was
		assert(t.activeConfigSetId == keep.id and t.input == keep.input and t.modList == keep.modList and b.outputRevision == keep.revision, "the build was not restored")
		return { sets = out }
	end

	return ops
end
