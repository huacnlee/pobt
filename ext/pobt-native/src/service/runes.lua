-- Runes and soul cores of the equipped items, each measured on the whole build ("runes.<op>"): what else would fit each
-- socket and what it would change, before one is put in (the rune it replaces is destroyed). Path of Exile 2 only. `s` is
-- service.lua's shared table.
--
-- What fits is POB's (ItemsTab:GetValidRunesForItem), and each try is POB's whole calculation of the build with a copy of
-- the item in the item's place, its runes changed as the Items tab's own rune selectors change them (UpdateRunes,
-- BuildAndParseRaw). The search is a coroutine run a step a request; the build, its output and its revision stay as they
-- were until `apply`, which saves the changed item as the Items tab's "Save" does, one undoable change.
--
-- Each rune is tried in each socket (sockets of the same rune are the same), then, in an item of several sockets, the best
-- of them together. An option keeps the build's budget (budget.lua: attributes, reservations, resistances), the runes'
-- level and "Limited to", and costs no more than a tenth of the damage or effective hit pool when the other is looked
-- for. It leaves alone what the game does not let one change: a bound rune, and in a corrupted or sanctified item every
-- rune not made for one (`canSocketInCorruptedSanctified`).
--
-- Ported from Path of Assistant (backend/app/rune_advice.py, pob_engine/headless.lua, MIT, Copyright (c) 2026 Arif Taha
-- Bülbül).
return function(s)
	local ops = { }

	local NONE = "None"
	-- A gain (percent) smaller than this is not worth a rune; two within SAME of each other are the same.
	local LEAST, SAME = 0.5, 0.05
	-- The most (percent) damage may cost of the effective hit pool, or the other way round.
	local LOSS = 10
	-- The options shown of an item, and those waiting for a condition.
	local SHOWN, WAITING = 5, 3
	-- How many runes are combined in an item, by the sockets that may change.
	local SHORTLIST = { 0, 8, 6, 5 }

	local function tab()
		return assert(s.build().itemsTab, "Path of Building has no Items tab open")
	end

	-- The search running.
	local job

	local TIERS = { Lesser = 1, Greater = 3, Perfect = 4 }
	-- A rune's kind and its tier in it: "Greater Iron Rune" → "Iron Rune", 3.
	local function tierOf(name)
		local word, rest = name:match("^(%a+) (.+)$")
		if word and TIERS[word] then
			return rest, TIERS[word]
		end
		return name, 2
	end

	-- What the runes `name` count to the same limit as ("Limited to": its own name, or a group's).
	local function limitOf(name)
		local _, mod = next(data.itemMods.Runes[name] or { })
		if mod and mod.limit then
			return mod.limitId or name, mod.limit
		end
	end

	-- The slots of the item set in use as POB calculates them: not the jewel sockets, nor the other weapon set's.
	local function activeSlots(t)
		local list = { }
		for _, slot in ipairs(t.orderedSlots) do
			if not slot.nodeId and not slot.inactive and slot:IsShown() then
				list[#list + 1] = slot
			end
		end
		return list
	end

	-- How many runes of each limit the character wears, by limit; but for the item in slot `but`.
	local function worn(t, but)
		local counts = { }
		local function add(name)
			local key = name and name ~= NONE and limitOf(name)
			if key then
				counts[key] = (counts[key] or 0) + 1
			end
		end
		for _, slot in ipairs(activeSlots(t)) do
			local item = t.items[slot.selItemId]
			if item and slot.slotName ~= but then
				for i = 1, item.itemSocketCount or 0 do
					add(item.runes[i])
				end
			end
		end
		local env = s.build().calcsTab.mainEnv
		if t.runeSlots and env and env.modDB:Flag(nil, "SocketRunesOnCharacter") then
			for _, slot in pairs(t.runeSlots) do
				local rune = slot:GetSelValue()
				add(rune and rune.name)
			end
		end
		return counts
	end

	-- Whether `runes` in slot `slot` keep every limit, or go no further over one than the item does now.
	local function withinLimits(t, slot, runes, now)
		local others = worn(t, slot)
		local function count(list)
			local n = { }
			for _, name in ipairs(list) do
				local key = name ~= NONE and limitOf(name)
				if key then
					n[key] = (n[key] or 0) + 1
				end
			end
			return n
		end
		local was, is = count(now), count(runes)
		for _, name in ipairs(runes) do
			local key, limit = limitOf(name)
			if name ~= NONE and key and is[key] > (was[key] or 0) and is[key] + (others[key] or 0) > limit then
				return false
			end
		end
		return true
	end

	-- An item with sockets as the search sees it: its runes, which sockets may change, the runes that may go in; `reason` when
	-- none may: "bound", "corrupted" (nothing made for a corrupted item fits), "unknown" (a rune POB does not know).
	local function read(t, slot)
		local item = t.items[slot.selItemId]
		if not item or not item.base or (item.itemSocketCount or 0) == 0 then
			return nil
		end
		local valid = t:GetValidRunesForItem(item)
		local locked = item.corrupted or item.sanctified or false
		local entry = {
			slot = slot.slotName, label = slot.label, id = item.id, item = item, locked = locked,
			runes = { }, free = { }, bound = { }, options = { }, byName = { },
		}
		for _, rune in ipairs(valid) do
			local mods = data.itemMods.Runes[rune.name]
			if rune.name ~= NONE and mods then
				entry.byName[rune.name] = rune
				local fits = not rune.isSocketBound and (rune.req or 1) <= s.build().characterLevel
				if fits and locked then
					for _, mod in pairs(mods) do
						fits = fits and mod.canSocketInCorruptedSanctified
					end
				end
				if fits then
					entry.options[#entry.options + 1] = rune
				end
			end
		end
		for i = 1, item.itemSocketCount do
			local name = item.runes[i] or NONE
			entry.runes[i] = name
			if name ~= NONE and not data.itemMods.Runes[name] then
				entry.reason = "unknown"
			end
			entry.bound[i] = t:IsSocketBoundRune(item, name, valid)
			if not entry.bound[i] then
				entry.free[#entry.free + 1] = i
			end
		end
		if not entry.reason and #entry.free == 0 then
			entry.reason = "bound"
		elseif not entry.reason and #entry.options == 0 then
			entry.reason = locked and "corrupted" or "nothing"
		end
		return entry
	end

	-- The item of `entry` with `runes` in its sockets.
	local function copyOf(entry, runes)
		local raw = entry.item:BuildRaw()
		local copy
		-- POB's classes are made with new("Class"):Class(...) in newer POBs, and new("Class", ...) in older ones
		if rawget(common.classes.Item or { }, "Item") then
			copy = new("Item"):Item(raw)
		else
			copy = new("Item", raw)
		end
		assert(copy.base and copy.itemSocketCount == #runes, "the item could not be copied")
		copy.id = entry.id
		for i, name in ipairs(runes) do
			copy.runes[i] = name
		end
		copy:UpdateRunes()
		copy:BuildAndParseRaw()
		return copy
	end

	local STATS = { "Life", "Mana", "EnergyShield", "Ward", "Armour", "Evasion", "FireResist", "ColdResist", "LightningResist", "ChaosResist",
		"Str", "Dex", "Int", "SpiritUnreserved" }

	-- The damage compared: the Full DPS of a build that has one, else the main skill's Combined DPS (its minion's when it
	-- deals none). A skill POB shows by its average hit has its ailments in the Combined Total Damage only.
	local function damage(out, average)
		if (out.FullDPS or 0) > 0 then
			return out.FullDPS
		elseif average and (out.CombinedAvg or 0) > 0 then
			return out.CombinedAvg
		end
		local own = out.CombinedDPS or 0
		return own ~= 0 and own or (out.Minion and out.Minion.CombinedDPS) or 0
	end

	-- What the search keeps of an output, taken at once.
	local function measure(out, average)
		local r = { dps = damage(out, average), ehp = out.TotalEHP or 0, budget = s.budget.of(out), stats = { } }
		for _, stat in ipairs(STATS) do
			r.stats[stat] = type(out[stat]) == "number" and out[stat] or 0
		end
		return r
	end

	local function percent(now, was)
		return was ~= 0 and (now / was - 1) * 100 or 0
	end

	local function gainOf(goal, r, base)
		local dps, ehp = percent(r.dps, base.dps), percent(r.ehp, base.ehp)
		return goal == "dps" and dps or goal == "ehp" and ehp or (dps + ehp) / 2
	end

	local function wipe()
		if wipeTable and GlobalCache and GlobalCache.cachedData and GlobalCache.cachedData.CALCULATOR then
			wipeTable(GlobalCache.cachedData.CALCULATOR)
		end
	end

	-- The build with `runes` in the item of `entry` (its own when nil).
	local function calculate(j, entry, runes)
		local items = j.items
		local copy = runes and copyOf(entry, runes)
		wipe()
		local original = copy and items[entry.id]
		if copy then
			items[entry.id] = copy
		end
		local ok, out = pcall(j.calc, { }, true)
		if copy then
			items[entry.id] = original
		end
		if not ok then
			error(out, 0)
		end
		return measure(out, j.average)
	end

	local function tick(j)
		j.done = j.done + 1
		coroutine.yield()
	end

	-- What `runes` in `entry` give, each set of runes calculated once; false when POB cannot calculate it.
	local function try(j, entry, runes)
		local key = { unpack(runes) }
		table.sort(key)
		key = table.concat(key, "|")
		local r = entry.tried[key]
		if r == nil then
			local ok, res = pcall(calculate, j, entry, runes)
			r = ok and res or false
			entry.tried[key] = r
			tick(j)
		end
		return r
	end

	local function with(runes, socket, name)
		local out = { unpack(runes) }
		out[socket] = name
		return out
	end

	-- Puts `names` in the item's sockets that may change, those it holds already staying where they are.
	local function arrange(entry, names)
		local out, left = { unpack(entry.runes) }, { unpack(names) }
		local open = { }
		for _, i in ipairs(entry.free) do
			local at
			for k, name in ipairs(left) do
				if name == entry.runes[i] then
					at = k
					break
				end
			end
			if at then
				table.remove(left, at)
			else
				open[#open + 1] = i
			end
		end
		for k, i in ipairs(open) do
			out[i] = left[k]
		end
		return out
	end

	-- The effect lines of rune `name` in the item of `entry`.
	local function linesOf(entry, name)
		local rune = entry.byName[name]
		return rune and rune.lines or { }
	end

	-- What rune `name` in the item of `entry` waits for that the configuration has off (conditions.lua), nil for nothing.
	local function missingOf(entry, name)
		local known = entry.missing[name]
		if known == nil then
			local env = s.build().calcsTab.mainEnv
			local rune, mods = entry.byName[name], { }
			for _, line in ipairs(rune and rune.modLines or { }) do
				if not line.bonded then
					for _, mod in ipairs(modLib.parseMod(line.line) or { }) do
						mods[#mods + 1] = mod
					end
				end
			end
			known = s.conditions.missing(env, mods, function(side, var)
				local db = side == "enemy" and env.enemyDB or env.modDB
				return db:GetCondition(var)
			end) or false
			entry.missing[name] = known
		end
		return known or nil
	end

	-- `runes` in `entry` and the build as it is, both with `missing` switched on.
	local function tryWith(j, entry, runes, missing)
		local key = table.concat(missing.names, "|")
		local ok, r, base = pcall(s.conditions.with, missing, function()
			local base = j.bases[key] or calculate(j)
			return calculate(j, entry, runes), base
		end)
		tick(j)
		if not ok then
			return nil
		end
		j.bases[key] = base
		return r, base
	end

	local function changesOf(entry, runes)
		local list = { }
		for i, name in ipairs(runes) do
			if name ~= entry.runes[i] then
				list[#list + 1] = {
					socket = i, from = entry.runes[i] ~= NONE and entry.runes[i] or nil, to = name, lines = linesOf(entry, name),
				}
			end
		end
		return list
	end

	-- POB's own names of the stats.
	local function labelOf(stat)
		for _, d in ipairs(s.build().displayStats or { }) do
			if d.stat == stat and d.label then
				return d.label
			end
		end
		return stat
	end

	local function report(j, entry, runes, r)
		local out = {
			runes = runes, changes = changesOf(entry, runes),
			dps = percent(r.dps, j.base.dps), ehp = percent(r.ehp, j.base.ehp), gain = gainOf(j.cfg.goal, r, j.base), stats = { },
			destroys = 0,
		}
		for _, c in ipairs(out.changes) do
			out.destroys = out.destroys + (c.from and 1 or 0)
		end
		for _, stat in ipairs(STATS) do
			local delta = r.stats[stat] - j.base.stats[stat]
			if math.abs(delta) >= 0.5 then
				out.stats[#out.stats + 1] = { stat = stat, label = labelOf(stat), delta = delta }
			end
		end
		return out
	end

	-- Whether `r` keeps the build's floors; a reason when not: budget.lua's, or "ehp" / "dps" for a loss of the one that is not
	-- looked for greater than LOSS.
	local function keeps(j, r)
		local ok, why = s.budget.keeps(r.budget, j.base.budget, { resists = j.cfg.resists })
		if not ok then
			return false, why
		elseif percent(r.ehp, j.base.ehp) < -LOSS then
			return false, "ehp"
		elseif percent(r.dps, j.base.dps) < -LOSS then
			return false, "dps"
		end
		return true
	end

	-- The lowest tiers of the runes `runes` puts in that give as much: `{ runes, swaps }`, nil when none do.
	local function cheaper(j, entry, runes, r)
		local want = gainOf(j.cfg.goal, r, j.base)
		local function asGood(got)
			return keeps(j, got) and gainOf(j.cfg.goal, got, j.base) >= want - SAME
				and percent(got.dps, r.dps) >= -SAME and percent(got.ehp, r.ehp) >= -SAME
		end
		local best, swaps, seen = runes, { }, { }
		for _, change in ipairs(changesOf(entry, runes)) do
			if not seen[change.to] then
				seen[change.to] = true
				local kind, tier = tierOf(change.to)
				local lower = { }
				for _, rune in ipairs(entry.options) do
					local k, at = tierOf(rune.name)
					if k == kind and at < tier then
						lower[#lower + 1] = { name = rune.name, tier = at }
					end
				end
				table.sort(lower, function(a, b) return a.tier < b.tier end)
				for _, l in ipairs(lower) do
					local set = { unpack(best) }
					for i, name in ipairs(set) do
						if name == change.to and entry.runes[i] ~= name then
							set[i] = l.name
						end
					end
					local got = withinLimits(j.tab, entry.slot, set, entry.runes) and try(j, entry, set)
					if got and asGood(got) then
						best = set
						swaps[#swaps + 1] = { from = change.to, to = l.name }
						break
					end
				end
			end
		end
		return #swaps > 0 and { runes = best, swaps = swaps } or nil
	end

	-- Each set of `n` of `names`, repeats allowed, given to `f`.
	local function combinations(names, n, f, from, picked)
		picked = picked or { }
		if #picked == n then
			return f(picked)
		end
		for i = from or 1, #names do
			picked[#picked + 1] = names[i]
			combinations(names, n, f, i, picked)
			picked[#picked] = nil
		end
	end

	local function search(j, entry)
		local cfg, base = j.cfg, j.base
		entry.tried, entry.missing = { }, { }
		-- the sockets worth trying apart: one for each rune in them, the empty one first
		local sockets, seen = { }, { }
		for _, i in ipairs(entry.free) do
			local name = entry.runes[i]
			if not seen[name] then
				seen[name] = true
				table.insert(sockets, name == NONE and 1 or #sockets + 1, i)
			end
		end
		j.total = j.total + 1 + #sockets * #entry.options

		-- a copy of the item POB calculates otherwise than the item itself would show its difference as the runes'
		local same = try(j, entry, { unpack(entry.runes) })
		if not same or math.abs(percent(same.dps, base.dps)) > 1e-4 or math.abs(percent(same.ehp, base.ehp)) > 1e-4 then
			entry.reason = "copy"
			return
		end

		-- each rune in each socket
		local singles = { }
		for _, socket in ipairs(sockets) do
			for _, rune in ipairs(entry.options) do
				if rune.name ~= entry.runes[socket] then
					local runes = with(entry.runes, socket, rune.name)
					local r = withinLimits(j.tab, entry.slot, runes, entry.runes) and try(j, entry, runes)
					if r then
						singles[#singles + 1] = { name = rune.name, socket = socket, runes = runes, r = r, gain = gainOf(cfg.goal, r, base) }
					end
				end
			end
		end
		-- of a kind the highest tier first when they gain the same: `cheaper` then names the lower ones
		table.sort(singles, function(a, b)
			if math.abs(a.gain - b.gain) > 1e-9 then
				return a.gain > b.gain
			end
			local _, x = tierOf(a.name)
			local _, y = tierOf(b.name)
			return x ~= y and x > y or x == y and a.name < b.name
		end)

		-- the best of them together
		local found = { }
		for _, x in ipairs(singles) do
			found[#found + 1] = x
		end
		local free = #entry.free
		if free > 1 then
			local names, kinds = { }, { }
			for _, x in ipairs(singles) do
				local kind = tierOf(x.name)
				if not kinds[kind] and x.gain >= LEAST and #names < (SHORTLIST[free] or 4) then
					kinds[kind] = true
					names[#names + 1] = x.name
				end
			end
			if #names > 0 then
				for _, i in ipairs(entry.free) do
					local name = entry.runes[i]
					if name ~= NONE and not isValueInArray(names, name) then
						names[#names + 1] = name
					end
				end
				local sets = { }
				combinations(names, free, function(picked)
					local runes = arrange(entry, picked)
					if withinLimits(j.tab, entry.slot, runes, entry.runes) then
						sets[#sets + 1] = runes
					end
				end)
				j.total = j.total + #sets
				for _, runes in ipairs(sets) do
					local changes = changesOf(entry, runes)
					if #changes > 1 then
						local r = try(j, entry, runes)
						if r then
							found[#found + 1] = { runes = runes, r = r, gain = gainOf(cfg.goal, r, base), set = true }
						end
					end
				end
			end
		end
		table.sort(found, function(a, b)
			return a.gain > b.gain
		end)

		-- the best few: single runes once a kind (its highest gain; the lower tiers beside it), and the best three sets
		local out, kinds, sets = { }, { }, 0
		for _, x in ipairs(found) do
			if x.gain < LEAST or #out >= SHOWN then
				break
			end
			local ok, why = keeps(j, x.r)
			if not ok then
				if not entry.refused then
					entry.refused = { reason = why, option = report(j, entry, x.runes, x.r) }
				end
			elseif x.set then
				if sets < 3 then
					sets = sets + 1
					out[#out + 1] = report(j, entry, x.runes, x.r)
					out[#out].cheaper = cheaper(j, entry, x.runes, x.r)
				end
			else
				local kind = tierOf(x.name)
				if not kinds[kind] then
					kinds[kind] = true
					local o = report(j, entry, x.runes, x.r)
					o.cheaper = cheaper(j, entry, x.runes, x.r)
					out[#out + 1] = o
				end
			end
		end
		-- what destroys nothing first, each kind by its gain
		table.sort(out, function(a, b)
			if (a.destroys == 0) ~= (b.destroys == 0) then
				return a.destroys == 0
			end
			return a.gain > b.gain
		end)
		entry.found = out

		-- the runes whose number is not their worth: they wait for what the configuration has off
		entry.waiting = { }
		local waits, asked = { }, { }
		local socket = sockets[1]
		for _, x in ipairs(singles) do
			local kind, tier = tierOf(x.name)
			local missing = x.socket == socket and missingOf(entry, x.name)
			if missing and (not asked[kind] or tier > asked[kind].tier) then
				asked[kind] = { x = x, tier = tier, missing = missing }
			end
		end
		for _, w in pairs(asked) do
			j.total = j.total + 1
			local r, on = tryWith(j, entry, w.x.runes, w.missing)
			local met = r and gainOf(cfg.goal, r, on)
			if met and met >= LEAST and met - w.x.gain >= LEAST and keeps(j, w.x.r) then
				local o = report(j, entry, w.x.runes, w.x.r)
				o.conditions, o.met = w.missing.names, met
				waits[#waits + 1] = o
			end
		end
		table.sort(waits, function(a, b)
			return a.met > b.met
		end)
		for i = 1, math.min(WAITING, #waits) do
			entry.waiting[i] = waits[i]
		end

		-- and the runes in the item now that do, so taking one out costs more than it shows
		entry.kept = { }
		for _, i in ipairs(sockets) do
			local name = entry.runes[i]
			local missing = name ~= NONE and missingOf(entry, name)
			if missing then
				j.total = j.total + 1
				local r, on = tryWith(j, entry, with(entry.runes, i, NONE), missing)
				local now = try(j, entry, with(entry.runes, i, NONE))
				if r and now then
					local met, share = -gainOf(cfg.goal, r, on), -gainOf(cfg.goal, now, base)
					if met - share >= LEAST then
						entry.kept[#entry.kept + 1] = { name = name, conditions = missing.names, share = share, met = met }
					end
				end
			end
		end
	end

	local function present(entry)
		local empty = 0
		for _, name in ipairs(entry.runes) do
			empty = empty + (name == NONE and 1 or 0)
		end
		return {
			slot = entry.slot, label = entry.label, id = entry.id, empty = empty,
			name = entry.item.name, title = entry.item.title, base = entry.item.baseName, rarity = entry.item.rarity,
			corrupted = entry.locked, runes = entry.runes, bound = entry.bound, reason = entry.reason,
			options = entry.found or { }, waiting = entry.waiting or { }, kept = entry.kept or { }, refused = entry.refused,
		}
	end

	-- The equipped items with sockets: `{ supported, items }`, each item's runes and, when none of them may change, why.
	function ops.read()
		local t = tab()
		if not t.GetValidRunesForItem or not data.itemMods.Runes then
			return { supported = false, items = { } }
		end
		local items = { }
		for _, slot in ipairs(activeSlots(t)) do
			local entry = read(t, slot)
			if entry then
				items[#items + 1] = present(entry)
			end
		end
		return { supported = true, items = items }
	end

	-- Starts the search of `{ goal?, slot?, resists? }`: what is ranked by ("dps", "ehp", "both": the mean of the two), one slot
	-- only, and whether no resistance may go down (true). `step` runs it.
	function ops.start(a)
		local b, t = s.build(), tab()
		assert(t.GetValidRunesForItem and data.itemMods.Runes, "this Path of Building has no runes")
		local env = b.calcsTab.mainEnv
		local skill = env and env.player and env.player.mainSkill
		local entries = { }
		for _, slot in ipairs(activeSlots(t)) do
			if not a.slot or a.slot == slot.slotName then
				entries[#entries + 1] = read(t, slot)
			end
		end
		local j = {
			cfg = { goal = (a.goal == "ehp" or a.goal == "both") and a.goal or "dps", resists = a.resists ~= false },
			revision = b.outputRevision, tab = t, items = t.items, set = t.activeItemSetId, entries = entries,
			bases = { }, average = skill and s.skillFlags(skill).showAverage, done = 0, total = 1,
		}
		j.co = coroutine.create(function()
			j.calc = b.calcsTab.calcs.getMiscCalculator(b)
			j.base = calculate(j)
			tick(j)
			for _, entry in ipairs(entries) do
				j.at = entry.slot
				if not entry.reason then
					search(j, entry)
				end
			end
		end)
		job = j
		return { items = #entries }
	end

	-- Goes on with the search for about `budget` ms (150): `{ progress: { done, total, slot } }` while it runs, `{ done, dps,
	-- ehp, items }` when it is done (the items with an empty socket first, then by their best gain), `{ stale }` when the build
	-- changed meanwhile.
	function ops.step(a)
		local b = s.build()
		local j = assert(job, "no runes are being searched")
		if b.outputRevision ~= j.revision or b.itemsTab ~= j.tab or b.itemsTab.items ~= j.items or b.itemsTab.activeItemSetId ~= j.set then
			job = nil
			return { stale = true }
		end
		-- a calculation notes the limits it finds passed on the build's own warnings (CalcSetup)
		local env = b.calcsTab.mainEnv
		local warnings = env and env.itemWarnings
		if warnings then
			env.itemWarnings = copyTable(warnings)
		end
		local deadline = GetTime() + (tonumber(a.budget) or 150)
		local ok, err = pcall(s.awayFromTree, "ITEMS", function()
			repeat
				local okStep, why = coroutine.resume(j.co)
				if not okStep then
					error(why, 0)
				end
			until coroutine.status(j.co) == "dead" or GetTime() >= deadline
		end)
		if warnings then
			env.itemWarnings = warnings
		end
		wipe()
		if not ok then
			job = nil
			error(err, 0)
		end
		if coroutine.status(j.co) ~= "dead" then
			return { progress = { done = j.done, total = math.max(j.total, j.done), slot = j.at } }
		end
		job = nil
		local items = { }
		for i, entry in ipairs(j.entries) do
			items[i] = present(entry)
			items[i].order = i
		end
		local function best(item)
			local gain = 0
			for _, o in ipairs(item.options) do
				gain = math.max(gain, o.gain)
			end
			return gain
		end
		table.sort(items, function(x, y)
			local ex, ey = x.empty > 0 and not x.reason, y.empty > 0 and not y.reason
			if ex ~= ey then
				return ex
			end
			local bx, by = best(x), best(y)
			if bx ~= by then
				return bx > by
			end
			return x.order < y.order
		end)
		return { done = true, goal = j.cfg.goal, dps = j.base.dps, ehp = j.base.ehp, items = items }
	end

	-- Drops the search running.
	function ops.stop()
		job = nil
		return { }
	end

	-- Puts `runes` in the item of slot `slot`, one name a socket ("None": empty), as one change; `now` is what the item held when
	-- they were chosen.
	function ops.apply(a)
		local t = tab()
		local slot = assert(t.slots[a.slot], "no such slot")
		local entry = assert(read(t, slot), "no item with sockets there")
		local runes = a.runes or { }
		assert(#runes == #entry.runes, "one rune for each socket")
		local allowed = { }
		for _, rune in ipairs(entry.options) do
			allowed[rune.name] = true
		end
		for i, name in ipairs(runes) do
			assert(not a.now or a.now[i] == entry.runes[i], "the item's runes have changed: search again")
			if name ~= entry.runes[i] then
				assert(not entry.bound[i], "a bound rune cannot be replaced")
				assert(allowed[name], "this rune does not fit there")
			end
		end
		assert(withinLimits(t, entry.slot, runes, entry.runes), "more of a rune than the character may wear")
		-- the state Undo goes back to is the last one taken: the first was taken as the build loaded, before the tree's
		-- sockets had their jewels
		if t.undo and t.undo[1] then
			t.undo[1] = t:CreateUndoState()
		end
		t:AddItem(copyOf(entry, runes), true)
		t:PopulateSlots()
		t:AddUndoState()
		t.build.buildFlag = true
		return { id = entry.id }
	end

	return ops
end
