-- The mods an item base can roll, for the stash and vendor search's regex ("regex.<op>", src/regex/core): Path of
-- Building's own item bases (data.itemBaseLists, its Craft item window's types and bases) and affixes
-- (data.itemMods, by the base's type as Item:ParseRaw picks them), a mod counted when its spawn weight on the base is
-- above 0 (Item:GetModSpawnWeight), as POB's crafting lists do. Path of Exile's combined table also holds Delve,
-- Synthesis, Mercenary and other mods normal crafting cannot roll: only its Explicit table's are taken. Nothing of the
-- build is read or changed. `s` is service.lua's shared table.
return function(s)
	local ops = { }

	-- A list JSON writes as an array even when empty (dkjson's `__jsontype`).
	local function array(t)
		return setmetatable(t, { __jsontype = "array" })
	end

	-- The entry of the Craft item window's base named `name`, of type `t` when given (Path of Exile 2's POB keeps its
	-- bases by id, and a name may be more than one base: the first of the type is taken, as its window lists them).
	local function entryOf(name, t)
		for _, tn in ipairs(t and { t } or data.itemBaseTypeList or { }) do
			for _, e in ipairs(data.itemBaseLists[tn] or { }) do
				if e.name == name then
					return e
				end
			end
		end
	end

	-- An item of base `entry`, as POB reads one: today's POBs construct it with :Item(raw), older ones in new() itself;
	-- given its base when the name is more than one (Item:SetBase, Path of Exile 2's).
	local function itemOf(entry)
		local raw = "Rarity: RARE\nRegex\n" .. entry.name
		local item
		if rawget(common.classes.Item, "Item") then
			item = new("Item"):Item(raw)
		else
			item = new("Item", raw)
		end
		if item.base ~= entry.base and item.SetBase then
			item:SetBase(entry.base)
		end
		return item
	end

	-- The types of the Craft item window, each with its bases' names in POB's order.
	function ops.bases()
		local types = { }
		for _, t in ipairs(data.itemBaseTypeList or { }) do
			local names = { }
			for _, e in ipairs(data.itemBaseLists[t] or { }) do
				names[#names + 1] = e.name
			end
			if #names > 0 then
				types[#types + 1] = { type = t, bases = names }
			end
		end
		table.sort(types, function(a, b)
			return a.type < b.type
		end)
		return { types = array(types) }
	end

	-- The mods base `a.base` (of type `a.type`, when given) can roll, as families: a prefix's or suffix's group of the same stats, its tiers best first
	-- (`{ id, affix, level, lines }`, POB's lines with their value ranges, "+(40-49) to maximum Life"); its implicits'
	-- lines too.
	function ops.pool(a)
		local entry = entryOf(a.base, a.type)
		assert(entry, "Path of Building has no base " .. tostring(a.base))
		local base = entry.base
		local item = itemOf(entry)
		local affixes = item.affixes or { }
		local onlyExplicit = affixes == data.itemMods.Item and data.itemMods.Explicit
		local byKey, order = { }, { }
		for modId, mod in pairs(affixes) do
			if (mod.type == "Prefix" or mod.type == "Suffix") and #mod > 0
				and (not onlyExplicit or onlyExplicit[modId])
				and not (item.CheckIfModIsDelve and item:CheckIfModIsDelve(mod))
				and item:GetModSpawnWeight(mod) > 0 then
				local orderKey = { }
				for i, v in ipairs(mod.statOrder or { }) do
					orderKey[i] = tostring(v)
				end
				local key = mod.type .. ":" .. (mod.group or modId) .. ":" .. table.concat(orderKey, ",")
				local fam = byKey[key]
				if not fam then
					fam = { id = key, kind = mod.type:lower(), group = mod.group or modId, sort = (mod.statOrder or { })[1] or 1e9, tiers = array({ }), seen = { } }
					byKey[key] = fam
					order[#order + 1] = fam
				end
				local lines = { }
				for i, line in ipairs(mod) do
					lines[i] = line
				end
				local sig = table.concat(lines, "\n")
				if not fam.seen[sig] then
					fam.seen[sig] = true
					fam.tiers[#fam.tiers + 1] = { id = modId, affix = mod.affix or "", level = mod.level or 1, lines = lines }
				end
			end
		end
		table.sort(order, function(x, y)
			if x.kind ~= y.kind then
				return x.kind == "prefix"
			end
			if x.sort ~= y.sort then
				return x.sort < y.sort
			end
			return x.id < y.id
		end)
		for _, fam in ipairs(order) do
			fam.seen, fam.sort = nil, nil
			table.sort(fam.tiers, function(x, y)
				if x.level ~= y.level then
					return x.level > y.level
				end
				return x.id < y.id
			end)
		end
		local implicits = array({ })
		for line in tostring(base.implicit or ""):gmatch("[^\n]+") do
			implicits[#implicits + 1] = line
		end
		return { base = a.base, type = base.type .. (base.subType and (": " .. base.subType) or ""), implicits = implicits, families = array(order) }
	end

	return ops
end
