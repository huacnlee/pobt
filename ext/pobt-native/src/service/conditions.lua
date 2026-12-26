-- What waits for something the configuration has off ("conditions.<op>"): a support or passive whose modifiers need a
-- condition ("Is the enemy Bleeding?") Path of Building's Config tab has unticked counts for nothing there, though it does in
-- play. `s` is service.lua's shared table; `s.conditions` is what the other modules read.
--
-- Such modifiers are found by their tags (a Condition, the enemy's ActorCondition, a Multiplier at 0, rage under its maximum)
-- against what the Config tab can switch on (Modules/ConfigOptions: each option's ifCond, ifEnemyCond and ifMult, and the
-- conditions a check box sets when applied). They are then calculated once more with those on: the configuration's
-- modifier lists are swapped for copies for the calculation and put back at once, POB's caches too, so the build, its
-- output and its revision stay as they were.
--
-- Ported from Path of Assistant (backend/app/pob_engine/headless.lua, MIT, Copyright (c) 2026 Arif Taha Bülbül).
return function(s)
	local ops = { }
	local C = { }
	s.conditions = C

	-- A share (percent) smaller than this is no difference.
	local LEAST = 0.5

	-- POB's classes are made with new("Class"):Class(...) in newer POBs, and new("Class", ...) in older ones.
	local function modList()
		if rawget(common.classes.ModList or { }, "ModList") then
			return new("ModList"):ModList()
		end
		return new("ModList")
	end

	local function plain(text)
		return (tostring(text or ""):gsub("%^x%x%x%x%x%x%x", ""):gsub("%^%d", ""):gsub(":%s*$", ""))
	end

	-- What the Config tab can switch on: `self`, `enemy` (conditions) and `mult` (multipliers), each name → POB's label of the
	-- option, or true when several options or none name it.
	local known
	local function switches()
		if known then
			return known
		end
		local out = { self = { }, enemy = { }, mult = { } }
		local function note(into, names, label)
			for _, name in ipairs(type(names) == "table" and names or { names }) do
				into[name] = into[name] or label or true
			end
		end
		-- takes what an applied option sets
		local function recorder(into)
			return function(label)
				return {
					AddMod = function() end,
					ReplaceMod = function() end,
					NewMod = function(_, name, _, value)
						local var = value == true and type(name) == "string" and name:match("^Condition:(.+)$")
						-- the option that sets it names it best
						if var and (into[var] == nil or into[var] == true) then
							into[var] = label
						end
					end,
				}
			end
		end
		local selfMods, enemyMods = recorder(out.self), recorder(out.enemy)
		local options = LoadModule("Modules/ConfigOptions")
		for _, option in ipairs(options) do
			if option.type == "check" and option.apply then
				local label = plain(option.label or option.var)
				-- an option that needs more of the build than the two lists sets no plain condition
				pcall(option.apply, true, selfMods(label), enemyMods(label))
			end
		end
		for _, option in ipairs(options) do
			local label = option.label and plain(option.label) or nil
			note(out.self, option.ifCond)
			note(out.enemy, option.ifEnemyCond)
			note(out.mult, option.ifMult, label)
		end
		known = out
		return out
	end

	-- The name of a condition or multiplier POB has no label for: its own, its words apart ("HitRecently" → "Hit Recently").
	local function nameOf(side, var)
		local label = switches()[side][var]
		if type(label) == "string" and label ~= "" then
			return label
		end
		return (var:gsub("(%l)(%u)", "%1 %2"))
	end

	-- `{ now, max }` when the build's rage is under its maximum: POB caps the configuration's number at the maximum, so more
	-- maximum rage changes nothing there.
	local function rageShort(env)
		local out = env.player.output or { }
		local now, max = out.Rage or 0, out.MaximumRage or 0
		return now < max and { now = now, max = max } or nil
	end

	local function waitsForRage(mod, rage)
		if mod.name == "MaximumRage" or (rage.now == 0 and mod.name == "RageEffect") then
			return true
		end
		for _, tag in ipairs(mod) do
			if not tag.neg and not tag.actor then
				for _, var in ipairs(tag.varList or { tag.var }) do
					if tag.type == "Condition" and var == "HaveMaximumRage" then
						return true
					end
					if rage.now == 0 and tag.type == "Multiplier" and (var == "Rage" or var == "RageEffect") then
						return true
					end
				end
			end
		end
		return false
	end

	-- What the modifiers `mods` wait for in `env` that the Config tab can switch on, nil for nothing: `{ names, self, enemy }`,
	-- POB's labels and the modifiers that switch it on. `isOn(side, var)` says whether a condition ("self", "enemy") is on.
	function C.missing(env, mods, isOn)
		local can, rage = switches(), rageShort(env)
		local out, seen = { names = { }, self = { }, enemy = { } }, { }
		local function found(side, var)
			local label = nameOf(side, var)
			if not seen["name" .. label] then
				seen["name" .. label] = true
				out.names[#out.names + 1] = label
			end
		end
		local function check(side, var)
			if var and can[side][var] and not seen[side .. var] and not isOn(side, var) then
				seen[side .. var] = true
				table.insert(out[side], modLib.createMod("Condition:" .. var, "FLAG", true, "Config"))
				found(side, var)
			end
		end
		for _, mod in ipairs(mods or { }) do
			if rage and not seen.rage and waitsForRage(mod, rage) then
				seen.rage = true
				table.insert(out.self, modLib.createMod("Multiplier:RageStack", "BASE", rage.max, "Config"))
				out.names[#out.names + 1] = "Rage"
			end
			for _, tag in ipairs(mod) do
				local enemy = tag.type == "ActorCondition" and tag.actor == "enemy"
				if (enemy or tag.type == "Condition") and not tag.neg then
					for _, var in ipairs(tag.varList or { tag.var }) do
						check(enemy and "enemy" or "self", var)
					end
				elseif tag.type == "Multiplier" and not tag.actor then
					for _, var in ipairs(tag.varList or { tag.var }) do
						if can.mult[var] and not seen["mult" .. var] and env.modDB:GetMultiplier(var) == 0 then
							seen["mult" .. var] = true
							table.insert(out.self, modLib.createMod("Multiplier:" .. var, "BASE", 1, "Config"))
							found("mult", var)
						end
					end
				end
			end
		end
		return (#out.self + #out.enemy > 0) and out or nil
	end

	-- Runs `f` with POB's caches empty and its own put back after.
	local function freshCache(f)
		local kept = GlobalCache.cachedData
		GlobalCache.cachedData = { MAIN = { }, CALCS = { }, CALCULATOR = { } }
		local res = { pcall(f) }
		GlobalCache.cachedData = kept
		if not res[1] then
			error(res[2], 0)
		end
		return unpack(res, 2, table.maxn(res))
	end

	-- Runs `f` with what `missing` names switched on in the configuration. A calculator made outside `f` reads the
	-- configuration again at each call, so it may be called in `f`; what it compares with must be calculated in `f` too.
	-- `f` must not yield.
	function C.with(missing, f)
		local config = s.build().configTab
		local mine, enemy = config.modList, config.enemyModList
		local function restore()
			config.modList, config.enemyModList = mine, enemy
		end
		local res = { pcall(function()
			local a, b = modList(), modList()
			a:AddList(mine)
			b:AddList(enemy)
			for _, mod in ipairs(missing.self) do
				a:AddMod(mod)
			end
			for _, mod in ipairs(missing.enemy) do
				b:AddMod(mod)
			end
			config.modList, config.enemyModList = a, b
			return freshCache(f)
		end) }
		restore()
		if not res[1] then
			error(res[2], 0)
		end
		return unpack(res, 2, table.maxn(res))
	end

	-- What passive `node` (allocated or not) waits for, as `missing` gives it; nil for nothing.
	function C.ofNode(node)
		local env = s.build().calcsTab.mainEnv
		if not env or not node.modList then
			return nil
		end
		return C.missing(env, node.modList, function(side, var)
			local db = side == "enemy" and env.enemyDB or env.modDB
			return db:GetCondition(var)
		end)
	end

	-- The effect lines of support `gemData` POB has no calculation for, and whether they are all it does (its worth is then
	-- unknown, not none); nil when it calculates them all. A support whose calculated stats have no line of their own is not
	-- judged: its lines may describe those.
	function C.notCalculated(gemData)
		local lines, calculated, silent = { }, false, false
		local list = gemData.grantedEffectList or { gemData.grantedEffect }
		for _, effect in ipairs(list) do
			-- PoE2's effects hold their stats in stat sets, PoE1's themselves
			for _, set in ipairs(effect.support and (effect.statSets or { effect }) or { }) do
				local ok, described, stats = pcall(function()
					local values = calcLib.buildSkillInstanceStats({ level = 1, quality = 0 }, effect, set, false)
					for stat in pairs(values) do
						local map = set.statMap[stat]
						if map and #map > 0 then
							silent = true
						end
					end
					return data.describeStats(values, set.statDescriptionScope)
				end)
				for _, line in ipairs(ok and described or { }) do
					local stat = type(stats) == "table" and stats[line]
					if stat and not set.statMap[stat] then
						lines[#lines + 1] = plain(line):gsub("\n", " ")
					else
						calculated = true
					end
				end
			end
		end
		if #lines == 0 or (silent and not calculated) then
			return nil
		end
		return lines, not calculated
	end

	local function share(with, without)
		return without ~= 0 and (with / without - 1) * 100 or nil
	end

	-- The enabled supports of socket group `index` whose number is not their worth: `{ slot, id, name, reason, ... }` each.
	-- `reason` "condition": it waits for `conditions` (POB's labels); `share` is what it adds now and `met` what it adds with
	-- them on, percent. "unknown": POB calculates nothing of it (`lines`). `value(output)` reads what is compared, the skill's
	-- damage (damage.lua) by default; `only` judges that gem of the group alone; `full` has the
	-- outputs' Full DPS calculated.
	function C.ofSupports(index, value, only, full)
		local b = s.build()
		local calcs = b.calcsTab.calcs
		local group = assert(b.skillsTab.socketGroupList[index], "no such socket group")
		local list, saved = { }, b.mainSocketGroup
		if group.enabled == false or group.slotEnabled == false then
			return list
		end
		local gems = group.gemList
		b.mainSocketGroup = index
		local ok, err = pcall(s.awayFromTree, "SKILLS", function()
			freshCache(function()
				local env = calcs.initEnv(b, "CALCULATOR")
				calcs.perform(env)
				local skill = env.player.mainSkill
				if not skill or not skill.baseSkillModList then
					return
				end
				local stat = not value and s.damage.pick(env.player.output, s.damage.average(skill))
				local function read(out)
					if value then
						return value(out)
					end
					return s.damage.of(out, stat)
				end
				local cfg = skill.skillCfg or { }
				local function isOn(side, var)
					if side == "enemy" then
						return env.enemyDB:GetCondition(var)
					end
					return skill.skillModList:GetCondition(var, cfg) or (cfg.skillCond and cfg.skillCond[var])
				end
				-- the skill with the support in `slot` and without it
				local function both(slot)
					local calc, with = calcs.getMiscCalculator(b)
					local a = read(full and calc(nil, true) or with)
					local others = { }
					for j, gem in ipairs(gems) do
						if j ~= slot then
							others[#others + 1] = gem
						end
					end
					group.gemList = others
					local done, out = pcall(calc, nil, full or false)
					local w = done and read(out)
					group.gemList = gems
					if not done then
						error(out, 0)
					end
					return a, w
				end
				for slot, gem in ipairs(gems) do
					local gemData = gem.gemData
					local effect = gemData and gemData.grantedEffect
					if gem.enabled and effect and effect.support and (not only or only == slot) then
						local entry = { slot = slot, id = gemData.id, name = gemData.name }
						local lines, all = C.notCalculated(gemData)
						local mods = { }
						for _, mod in ipairs(skill.baseSkillModList) do
							if mod.source == "Skill:" .. effect.id then
								mods[#mods + 1] = mod
							end
						end
						local missing = C.missing(env, mods, isOn)
						if missing then
							local now = share(freshCache(function() return both(slot) end))
							local met = share(C.with(missing, function() return both(slot) end))
							if now and met and met - now >= LEAST then
								entry.reason, entry.conditions, entry.share, entry.met = "condition", missing.names, now, met
							end
						end
						if not entry.reason and all then
							entry.reason, entry.lines = "unknown", lines
						end
						if entry.reason then
							list[#list + 1] = entry
						end
					end
				end
			end)
		end)
		group.gemList = gems
		b.mainSocketGroup = saved
		if not ok then
			error(err, 0)
		end
		return list
	end

	-- The supports of group `{ group }` Path of Building's number undervalues: `{ supports }` (`ofSupports`).
	function ops.supports(a)
		return { supports = C.ofSupports(tonumber(a.group)) }
	end

	return ops
end
