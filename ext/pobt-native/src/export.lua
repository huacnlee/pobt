-- A character from an account, made a build by Path of Building's own import (its Import tab's), on a POB that POBT
-- runs with no window: `host::export` calls it a stage at a time, with a frame between, as POB changes mode in one.
local stage, a, b, c = ...
local dkjson = require("dkjson")

if stage == "new" then
	-- This POB is not the user's: it keeps their settings as they are.
	main.SaveSettings = function() end
	main:SetMode("BUILD", false, a)
	return
end

local build = main.modes["BUILD"]
assert(build and build.importTab, "Path of Building did not open a build")

-- The items POB leaves out as it imports, not knowing their bases (it only prints it), by the names the account gives.
local missing = { }
if stage == "import" then
	local importTab = build.importTab
	local importItem = importTab.ImportItem
	local current
	importTab.ImportItem = function(self, item, ...)
		current = item
		return importItem(self, item, ...)
	end
	local conPrintf = ConPrintf
	ConPrintf = function(text, ...)
		if current and tostring(text):find("Unrecognised base in imported item", 1, true) then
			local base = current.baseType ~= "" and current.baseType or current.typeLine
			table.insert(missing, tostring(current.pobtShown or base or current.name))
		end
		return conPrintf(text, ...)
	end
end

-- Path of Exile 2's character, from its API: the whole of it, which Path of Building 2's Import tab reads.
if stage == "import" and b == "" then
	local char = assert(dkjson.decode(a), "the character is not JSON")
	local tree = build.latestTree
	-- The API names an ascendancy by its id (as its list does, which the Import tab maps the same way).
	if tree.internalAscendNameMap and tree.internalAscendNameMap[char.class] then
		char.class = tree.internalAscendNameMap[char.class].ascendClass.name
	end
	char.league = char.league or ""
	char.level = char.level or 1
	-- Those a WeGame character's could not be named (`wegame.rs`).
	for _, name in ipairs(char.pobtMissing or { }) do
		table.insert(missing, name)
	end

	-- A WeGame character's items (`wegame.rs`), named by their art: of the bases that share it, the one with the
	-- highest level its requirement allows; a unique's base, as Path of Building 2 has it.
	local uniqueBases
	local function settle(item)
		local level = 0
		for _, req in ipairs(item.requirements or { }) do
			if req.name == "Level" then
				level = tonumber(tostring(req.values[1][1]):match("%d+")) or 0
			end
		end
		if item.pobtBases then
			local best, bestLevel
			for _, name in ipairs(item.pobtBases) do
				-- by its name; Path of Building 2 keyed them by it before 0.25
				local base = data.getItemBase and data.getItemBase(name) or build.data.itemBases[name]
				local req = base and base.req and base.req.level or 0
				if base and req <= math.max(level, 1) and (not bestLevel or req > bestLevel) then
					best, bestLevel = name, req
				end
			end
			if best then
				item.typeLine, item.baseType = best, best
			end
		end
		if item.pobtUniques then
			if not uniqueBases then
				uniqueBases = { }
				for _, list in pairs(data.uniques) do
					for _, raw in pairs(list) do
						local title, base = raw:match("^%s*([^\n]+)\n%s*([^\n]+)")
						if title and not uniqueBases[title] then
							uniqueBases[title] = base
						end
					end
				end
			end
			for _, name in ipairs(item.pobtUniques) do
				if uniqueBases[name] then
					item.name, item.typeLine, item.baseType = name, uniqueBases[name], uniqueBases[name]
					break
				end
			end
		end
		-- A rare's name has no English, and Path of Building keeps no Chinese in a build's file: its base's.
		if item.frameType == 2 and (item.name or ""):match("[\128-\255]") then
			item.name = item.typeLine
		end
		item.pobtBases, item.pobtUniques = nil, nil
		for _, socketed in ipairs(item.socketedItems or { }) do
			settle(socketed)
		end
	end
	for _, item in ipairs(char.equipment or { }) do
		settle(item)
	end
	for _, item in ipairs(char.jewels or { }) do
		settle(item)
	end

	char.equipment = char.equipment or { }
	char.jewels = char.jewels or { }
	char.skills = char.skills or { }
	local passives = char.passives or { }
	passives.hashes = passives.hashes or { }
	passives.specialisations = passives.specialisations or { }
	passives.skill_overrides = passives.skill_overrides or { }
	passives.quest_stats = passives.quest_stats or { }
	char.passives = passives
	build.importTab:ImportPassiveTreeAndJewels(char)
	build.importTab:ImportItemsAndSkills(char)
	return unpack(missing)
end

if stage == "import" then
	local char = assert(dkjson.decode(a), "the character is not JSON")
	local items = assert(dkjson.decode(b), "the items are not JSON")
	local passives = assert(dkjson.decode(c), "the passive tree is not JSON")
	local importTab = build.importTab
	local tree = build.latestTree

	-- Tencent names the class in Chinese: its ids name it as the tree does.
	local class = tree.classes[char.classId]
	if class and (not char.class or char.class:match("[\128-\255]") or not (tree.classNameMap[char.class] or tree.ascendNameMap[char.class])) then
		local ascend = class.classes[char.ascendancyClass or 0]
		char.class = (ascend and ascend.name ~= "None") and ascend.name or class.name
	end
	char.league = char.league or ""
	char.level = char.level or (items.character and items.character.level) or 1

	-- Support gems whose name the account gives without " Support".
	local function fixGems(list)
		for _, item in ipairs(list or { }) do
			for _, gem in ipairs(item.socketedItems or { }) do
				local name = gem.typeLine and sanitiseText(gem.typeLine):lower()
				if name and not build.data.gemForBaseName[name] and build.data.gemForBaseName[name .. " support"] then
					gem.typeLine = gem.typeLine .. " Support"
				end
			end
		end
	end
	fixGems(items.items)
	fixGems(passives.items)

	-- A tattoo POB does not know by its name (Tencent's words for it): the one with its stats, or none, the node left
	-- as the tree has it.
	local tattoos = build.spec.tree.tattoo and build.spec.tree.tattoo.nodes or { }
	for nodeId, override in pairs(passives.skill_overrides or { }) do
		if not tattoos[override.name] then
			local stats = table.concat(override.stats or { }, "\n")
			local found
			for name, node in pairs(tattoos) do
				if node.sd and table.concat(node.sd, "\n") == stats then
					found = name
					break
				end
			end
			if found then
				override.name = found
			else
				ConPrintf("Unknown tattoo in imported tree: %s", tostring(override.name))
				passives.skill_overrides[nodeId] = nil
			end
		end
	end
	passives.hashes = passives.hashes or { }
	passives.hashes_ex = passives.hashes_ex or { }
	-- As its Import tab does for an account's character.
	passives.bandit_choice = passives.bandit_choice or build.configTab.input.bandit
	passives.pantheon_major = passives.pantheon_major or build.configTab.input.pantheonMajorGod
	passives.pantheon_minor = passives.pantheon_minor or build.configTab.input.pantheonMinorGod
	local charData = copyTable(char)
	charData.passives = passives
	charData.jewels = passives.items
	importTab:ImportPassiveTreeAndJewels(charData, true)
	charData = copyTable(char)
	charData.equipment = items.items or { }
	charData.guardian = items.guardian
	importTab:ImportItemsAndSkills(charData, true, true, false)
	return unpack(missing)
end

if stage == "save" then
	local xml = assert(build:SaveDB("code"), "Path of Building could not save the build")
	local code = common.base64.encode(Deflate(xml)):gsub("+", "-"):gsub("/", "_")
	return code, xml, main.buildPath or ""
end
