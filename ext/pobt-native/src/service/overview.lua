-- The build at a glance ("overview.<op>"): its headline numbers, what it warns about (a second weapon set unused, an unallocated jewel socket...), and ways to share it. `s` is service.lua's shared table.
--
-- Every number is POB's: its output (calcsTab.mainOutput), formatted by its own sidebar's formatter (buildMode:FormatStat
-- with the stat's entry of POB's display stats, Modules/BuildDisplayStats.lua). Sharing is POB's Import/Export tab:
-- its build code, its list of sites to upload to (buildSites.websiteList) and its upload (buildSites.UploadBuild).
return function(s)
	local ops = { }

	-- Whether the main skill's flags show a stat, as the sidebar tests them (Modules/Build.lua matchFlags): the attack
	-- rate and the cast rate are one stat under two names.
	local function fits(data, flags)
		local function list(v)
			return type(v) == "string" and { v } or v or { }
		end
		for _, flag in ipairs(list(data.flag)) do
			if not flags[flag] then
				return false
			end
		end
		for _, flag in ipairs(list(data.notFlag)) do
			if flags[flag] then
				return false
			end
		end
		return true
	end

	local function mainFlags(b)
		local env = b.calcsTab and b.calcsTab.mainEnv
		local skill = env and env.player and env.player.mainSkill
		return skill and s.skillFlags(skill) or { }
	end

	-- The first of POB's display stats for `stat` that its sidebar would show now (its condition met, or not zero), as
	-- the sidebar draws it: `{ stat, label, value }`, the value in POB's colour codes; nil when POB would not show it.
	local function shown(b, output, stat)
		local flags = mainFlags(b)
		for _, data in ipairs(b.displayStats or { }) do
			if data.stat == stat and not data.childStat and not data.hideStat and fits(data, flags) then
				local v = output[stat]
				if type(v) == "number" and ((data.condFunc and data.condFunc(v, output)) or (not data.condFunc and v ~= 0)) then
					local overCap = data.overCapStat and output[data.overCapStat] or nil
					if data.overCapStatCondFunc and not data.overCapStatCondFunc(v, output) then
						overCap = nil
					end
					local value = b:FormatStat(data, v, overCap)
					if data.suffix and (not data.suffixCondFunc or data.suffixCondFunc(v, output)) then
						local suffix = data.suffix
						if type(suffix) == "function" then
							suffix = suffix(v, output)
						end
						if suffix then
							value = value .. " ^7(" .. suffix .. ")"
						end
					end
					return { stat = stat, label = data.label, value = value, color = data.color }
				end
			end
		end
	end

	-- The main skill's DPS: the first of these POB's sidebar shows (it shows one total per skill). A skill it counts by
	-- the use (a slow slam, a trap, a trigger) has no DPS there but the damage of one: the last three.
	local MAIN_DPS = { "CombinedDPS", "WithImpaleDPS", "WithPoisonDPS", "WithIgniteDPS", "WithBleedDPS", "WithDotDPS", "TotalDPS", "TotalDot", "CombinedAvg", "AverageDamage", "AverageHit" }
	local DEFENCE = { "TotalEHP", "Life", "EnergyShield", "Mana", "Spirit" }
	-- the columns under the headline: how it hits, and what keeps it alive besides its pools
	local OFFENCE = { "Speed", "CritChance", "CritMultiplier", "HitChance" }
	local GUARD = { "Armour", "Evasion", "Ward", "LifeRegenRecovery", "ManaRegenRecovery" }
	local RESISTS = { "FireResist", "ColdResist", "LightningResist", "ChaosResist" }

	local DAMAGE = { "Physical", "Fire", "Cold", "Lightning", "Chaos" }

	-- The largest hit of each damage type the build survives, POB's own `<type>MaximumHitTaken`: `{ type, value, n }`,
	-- or `{ type, immune }`. The sidebar leaves some out (one line for the elements when they are alike).
	local function maxHits(b, output)
		local list = { }
		for _, kind in ipairs(DAMAGE) do
			local v = output[kind .. "MaximumHitTaken"]
			if type(v) == "number" and v == v then
				if v == math.huge then
					list[#list + 1] = { type = kind, immune = true }
				else
					list[#list + 1] = { type = kind, value = b:FormatStat({ fmt = "d" }, v), n = v }
				end
			end
		end
		return list
	end

	local iconOf

	local function socketGroupName(group)
		return group and (group.displayLabel or group.label) or ""
	end

	-- Whether a slot of the Items tab holds an item.
	local function holds(t, name)
		local slot = t.slots[name]
		return slot and (slot.selItemId or 0) ~= 0 and t.items[slot.selItemId] ~= nil
	end

	-- Every number of the sidebar's POB would show now, once each, for the user to choose the Overview's from.
	local function every(b, output)
		local list, seen = { }, { }
		for _, data in ipairs(b.displayStats or { }) do
			if data.stat and data.label and not seen[data.stat] then
				seen[data.stat] = true
				list[#list + 1] = shown(b, output, data.stat)
			end
		end
		return list
	end

	-- The build as the Overview shows it: `{ mainSkill, headline, defence, resists, gear, skills, keystones,
	-- hints }`. A hint is `{ kind, ... }`: "weaponSet" (`set`, the set to switch to), "jewelSockets" (`count`),
	-- "resist" (`label`, `value`, `max`), "points" (POB's points line), "noSupports" (`skill`).
	function ops.read()
		local b = s.build()
		local output = b.calcsTab and b.calcsTab.mainOutput or { }
		local env = b.calcsTab and b.calcsTab.mainEnv
		local player = env and env.player
		local mainSkill = player and player.mainSkill
		local t = b.itemsTab
		local hints = { }

		-- headline numbers
		local headline = { }
		headline[#headline + 1] = shown(b, output, "FullDPS")
		for _, stat in ipairs(MAIN_DPS) do
			local v = shown(b, output, stat)
			if v then
				headline[#headline + 1] = v
				break
			end
		end
		local defence = { }
		for _, stat in ipairs(DEFENCE) do
			defence[#defence + 1] = shown(b, output, stat)
		end
		local function column(stats)
			local list = { }
			for _, stat in ipairs(stats) do
				list[#list + 1] = shown(b, output, stat)
			end
			return list
		end
		local resists = { }
		for _, stat in ipairs(RESISTS) do
			local v = shown(b, output, stat)
			if v then
				resists[#resists + 1] = v
				-- as numbers, for the gem that fills towards the cap
				v.n, v.cap = output[stat], output[stat .. "Max"]
				-- an elemental resistance under its cap (POB's own cap, `<stat>Max`)
				local max = output[stat .. "Max"]
				if stat ~= "ChaosResist" and type(max) == "number" and type(output[stat]) == "number" and output[stat] < max then
					local data
					for _, d in ipairs(b.displayStats) do
						if d.stat == stat then
							data = d
							break
						end
					end
					hints[#hints + 1] = { kind = "resist", stat = stat, label = v.label, value = v.value, max = b:FormatStat(data, max) }
				end
			end
		end

		-- the main skill: its socket group and its active skill
		local mainGroup = b.skillsTab and b.skillsTab.socketGroupList[b.mainSocketGroup]
		local skillName = mainSkill and mainSkill.activeEffect and mainSkill.activeEffect.grantedEffect and mainSkill.activeEffect.grantedEffect.name or ""

		-- gear: the slots POB shows for the set in use, jewels and flasks too
		local gear = { }
		local emptySockets = 0
		if t then
			t:UpdateSockets()
			for _, slot in ipairs(t.orderedSlots) do
				if slot:IsShown() then
					local item = t.items[slot.selItemId or 0]
					if slot.nodeId and not slot.inactive and not item then
						emptySockets = emptySockets + 1
					end
					if item then
						gear[#gear + 1] = {
							slot = slot.slotName,
							label = slot.label,
							id = item.id,
							name = item.name or item.title or "",
							title = item.title,
							base = item.baseName,
							rarity = item.rarity,
							jewel = slot.nodeId ~= nil,
							sockets = s.socketsOf(b, slot.slotName, item),
							flask = slot.controls and slot.controls.activate ~= nil,
						}
					end
				end
			end

			-- a weapon set unused holding weapons while the one in use holds none of its own (or set 1 is in use)
			local inUse = s.weaponSetOf(t)
			local function setHolds(set)
				local function slot(name)
					return weaponSetSlotName and weaponSetSlotName(name, set) or set == 2 and name .. " Swap" or name
				end
				return holds(t, slot("Weapon 1")) or holds(t, slot("Weapon 2"))
			end
			if inUse == 1 or not setHolds(inUse) then
				for set = 1, s.weaponSetCount(t) do
					if set ~= inUse and setHolds(set) and (set > 1 or inUse > 1) then
						hints[#hints + 1] = { kind = "weaponSet", set = set, from = inUse }
						break
					end
				end
			end
		end
		if emptySockets > 0 then
			hints[#hints + 1] = { kind = "jewelSockets", count = emptySockets }
		end

		-- passive points not spent, by POB's own points line ("118 / 123   8 / 8")
		local points = b.controls.pointDisplay and b.controls.pointDisplay.str or ""
		-- the passives first and the ascendancy's last: PoE2's POB puts each weapon set's points between them
		local counts = { }
		for u, m in points:gsub("%^x%x%x%x%x%x%x", ""):gsub("%^%d", ""):gmatch("(%d+)%s*/%s*(%d+)") do
			counts[#counts + 1] = { u, m }
		end
		local used, max = unpack(counts[1] or { })
		local ascUsed, ascMax = unpack(#counts > 1 and counts[#counts] or { })
		if used and ascUsed and (tonumber(used) < tonumber(max) or tonumber(ascUsed) < tonumber(ascMax)) then
			hints[#hints + 1] = { kind = "points", points = points }
		end

		-- a main skill supported by nothing (its effect list: the skill, then each support that applies, from gems or items)
		if mainSkill and mainSkill.effectList and #mainSkill.effectList <= 1 and skillName ~= "" and not s.skillFlags(mainSkill).disable then
			hints[#hints + 1] = { kind = "noSupports", skill = skillName }
		end

		-- skills: the socket groups, the main one marked
		local skills = { }
		for i, group in ipairs(b.skillsTab and b.skillsTab.socketGroupList or { }) do
			local supports = 0
			-- the group's first active skill gem, whose picture the list shows (its base item's id finds a
			-- transfigured gem's)
			local gemName, gemArt, gemSkill
			-- its other gems in their sockets' order, active ones and supports, for the line beside its name
			local with = { }
			for _, gem in ipairs(group.gemList or { }) do
				local effect = gem.gemData and gem.gemData.grantedEffect or gem.grantedEffect
				if effect and effect.support and gem.enabled ~= false then
					supports = supports + 1
				end
				if effect and (effect.support or gemName) then
					with[#with + 1] = {
						name = (gem.gemData and gem.gemData.name) or effect.name,
						art = gem.gemData and gem.gemData.gameId or nil,
						skill = gem.gemData and effect.id or nil,
						off = gem.enabled == false or nil,
					}
				end
				if effect and not effect.support and not gemName then
					gemName = (gem.gemData and gem.gemData.name) or effect.name
					gemArt = gem.gemData and gem.gemData.gameId or nil
					gemSkill = effect.id
				end
			end
			skills[#skills + 1] = {
				index = i,
				-- the user's own name of it, else its first gem's: the others are pictures
				name = group.label and group.label:match("%S") and group.label or gemName or socketGroupName(group),
				enabled = group.enabled and true or false,
				main = i == b.mainSocketGroup,
				fullDPS = group.includeInFullDPS and true or false,
				supports = supports,
				gems = with,
				gem = gemName,
				gemArt = gemArt,
				-- the skill it grants (POB's id), for the gem's card
				skill = gemSkill,
			}
		end

		-- keystones, the ascendancy's notables and the tree's allocated, in the tree's order of ids
		local keystones, ascendancy, notables = { }, { }, { }
		local ids = { }
		for id, node in pairs(b.spec and b.spec.allocNodes or { }) do
			if node.type == "Keystone" or node.type == "Notable" then
				ids[#ids + 1] = id
			end
		end
		table.sort(ids)
		for _, id in ipairs(ids) do
			local node = b.spec.allocNodes[id]
			local to = node.type == "Keystone" and keystones or node.ascendancyName and ascendancy or notables
			to[#to + 1] = { id = id, name = node.dn or node.name or "", art = iconOf(b.spec.tree, node) }
		end

		return {
			mainSkill = { group = socketGroupName(mainGroup), skill = skillName },
			headline = headline,
			defence = defence,
			resists = resists,
			offence = column(OFFENCE),
			guard = column(GUARD),
			weaponSet = t and s.weaponSetOf(t) or 1,
			weaponSets = t and s.weaponSetCount(t) or 2,
			gear = gear,
			skills = skills,
			keystones = keystones,
			ascendancy = ascendancy,
			notables = notables,
			maxHits = maxHits(b, output),
			stats = every(b, output),
			hints = hints,
			points = points,
		}
	end

	-- The illustrations of classes and ascendancies, POB's own files: PoE2's a layer of a texture array each (`ddsCoords`),
	-- PoE1's a picture of the class behind its start and an ascendancy's emblem.

	local handles = { }
	local function handle(file)
		if handles[file] == nil then
			local h = NewImageHandle()
			h:Load(file, "CLAMP")
			handles[file] = h
		end
		return handles[file]
	end

	-- The texture arrays read, by their handle: a build has dozens of icons in one.
	local atlases = setmetatable({ }, { __mode = "k" })

	-- An image (`layer`, 0-based, of a texture array) as a file the screens load: its URI, its size, and the part of it
	-- that is the picture; nil where the host has none.
	local function file(h, layer)
		if not h or not h.id or not __sg then
			return
		end
		if layer then
			-- the pages the tree draws from
			local a = atlases[h]
			if not a then
				local json = __sg.ImgAtlas and __sg.ImgAtlas(h.id)
				a = json and s.json.decode(json)
				atlases[h] = a or nil
			end
			local c = a and a.cells[layer + 1]
			local p = c and a.pages[c[1]]
			if p then
				return { uri = p.uri, w = p.w, h = p.h, part = { c[2], c[3], c[4], c[5] } }
			end
		end
		if __sg.ImgUri then
			local uri, w, hgt = __sg.ImgUri(h.id, layer or 0)
			if uri and (w or 0) > 0 then
				return { uri = uri, w = w, h = hgt, part = { 0, 0, w, hgt } }
			end
		end
	end

	-- The picture `name` of `tree` ("ClassesTitan", "BackgroundStr"): file's table, nil where the tree has none.
	local function pictureOf(tree, name)
		if not name then
			return
		end
		for sheet, names in pairs(tree.ddsCoords or { }) do
			local at = names[name]
			if at then
				-- a layer (1-based), or a part of one: { x, y, w, h, layer }
				local part = type(at) == "table" and at
				local f = file(handle("TreeData/" .. tree.treeVersion .. "/" .. sheet), (part and part[5] or at) - 1)
				if f and part then
					f.part = { f.part[1] + part[1], f.part[2] + part[2], part[3], part[4] }
				end
				return f
			end
		end
		local asset = tree.assets[name] or tree.spriteMap and tree.spriteMap[name]
		local f = asset and asset.handle and file(asset.handle)
		if f and type(asset[1]) == "number" then
			f.part = { asset[1] * f.w, asset[2] * f.h, (asset[3] - asset[1]) * f.w, (asset[4] - asset[2]) * f.h }
		end
		return f
	end

	-- An allocated passive's icon as `file` gives a picture; nil where the host has none. PoE1's are parts of a sheet, as
	-- fractions of it (`node.sprites`); PoE2's layers of a texture array named by the icon (`ddsCoords`).
	local icons = { }
	function iconOf(tree, node)
		local key = tostring(tree and tree.treeVersion) .. "|" .. tostring(node.icon) .. "|" .. tostring(node.type)
		if icons[key] == nil then
			local ok, art = pcall(function()
				local sprite = node.sprites and node.type and node.sprites[node.type:lower() .. "Active"]
				if sprite and sprite.handle and type(sprite[1]) == "number" then
					local f = file(sprite.handle)
					if f then
						f.part = { sprite[1] * f.w, sprite[2] * f.h, (sprite[3] - sprite[1]) * f.w, (sprite[4] - sprite[2]) * f.h }
						return f
					end
				end
				return pictureOf(tree, node.icon)
			end)
			icons[key] = ok and art or false
		end
		return icons[key] or nil
	end

	-- PoE1's class pictures, by class id (PassiveTreeView:Draw's; the Scion has none)
	local FIGURES = { "BackgroundStr", "BackgroundDex", "BackgroundInt", "BackgroundStrDex", "BackgroundStrInt", "BackgroundDexInt" }

	-- The illustration of the build's ascendancy, or of its class before it has one: `{ art }`, `art` `{ kind, uri, w,
	-- h, part }` (`part` `{ x, y, w, h }`, in pixels), no `art` where POB has no picture. `kind`: "scene" (PoE2's, a round
	-- painting), "emblem" (a PoE1 ascendancy's, the character at its foot) or "figure" (a PoE1 class's, tall).
	function ops.portrait()
		local spec = s.build().spec
		local tree = spec and spec.tree
		if not tree then
			return { }
		end
		local function answer(kind, name)
			local art = pictureOf(tree, name)
			if art then
				art.kind = kind
				return { art = art }
			end
		end
		if tree.ddsMap then
			local class = tree.classes[spec.curClassId]
			local asc = class and class.classes and class.classes[spec.curAscendClassId]
			return asc and asc.background and answer("scene", asc.background.image)
				or class and class.background and answer("scene", class.background.image)
				or { }
		end
		local asc = (spec.curAscendClassId or 0) > 0 and spec.curAscendClassBaseName or nil
		return asc and answer("emblem", "Classes" .. asc) or answer("figure", FIGURES[spec.curClassId]) or { }
	end

	-- The pictures of classes and ascendancies by their English names (`{ names }`), for a list of builds: `{ art }`, by
	-- name, portrait's `art`; a name POB has no picture of is not in it. From the newest tree, which POB holds before any
	-- build is open.
	function ops.classArt(a)
		local tree = main and main.tree and main.tree[latestTreeVersion]
		local art = { }
		if not tree then
			return { art = art }
		end
		local poe2 = tree.ddsMap ~= nil
		local wanted = { }
		for _, name in ipairs(a.names or { }) do
			wanted[name] = true
		end
		local function add(name, kind, picture)
			if name and wanted[name] and not art[name] and picture then
				local ok, f = pcall(pictureOf, tree, picture)
				if ok and f then
					f.kind = kind
					art[name] = f
				end
			end
		end
		for id, class in pairs(tree.classes) do
			if type(class) == "table" then
				add(class.name, poe2 and "scene" or "figure", poe2 and class.background and class.background.image or not poe2 and FIGURES[id])
				for _, asc in pairs(class.classes or { }) do
					if type(asc) == "table" then
						add(asc.name, poe2 and "scene" or "emblem", poe2 and asc.background and asc.background.image or not poe2 and asc.name and "Classes" .. asc.name)
					end
				end
			end
		end
		return { art = art }
	end

	-- The character's level: `{ level }` sets it, through POB's own level box (its automatic mode off), `{ auto = true }`
	-- gives it back to POB, which then reads it off the passives allocated; with neither, only says how it is. Answers
	-- `{ level, auto }`. One step of the build's history: POB has no undo state for it.
	function ops.level(a)
		local b = s.build()
		local box, mode = b.controls.characterLevel, b.controls.levelScalingButton
		assert(box and mode, "this Path of Building has no level to set")
		local function put(level, auto)
			if level and b.characterLevel ~= level then
				s.act(box, level)
				-- the box shows what POB made of it (1 to 100)
				box:SetText(tostring(b.characterLevel))
			end
			-- the box turns automatic off, and the button turns it round
			if (b.characterLevelAutoMode and true or false) ~= auto then
				mode.onClick()
			end
		end
		local level, auto = tonumber(a.level), b.characterLevelAutoMode and true or false
		if level or a.auto ~= nil then
			local was = { b.characterLevel, auto }
			if level then
				put(math.max(1, math.min(100, math.floor(level))), false)
			else
				put(nil, a.auto and true or false)
			end
			local now = { b.characterLevel, b.characterLevelAutoMode and true or false }
			if was[1] ~= now[1] or was[2] ~= now[2] then
				s.history.record(function()
					put(was[1], was[2])
				end, function()
					put(now[1], now[2])
				end)
			end
		end
		return { level = b.characterLevel, auto = b.characterLevelAutoMode and true or false }
	end

	-- Sharing, as POB's Import/Export tab does it.

	-- The sites POB's Share button uploads to (ImportTab: those of buildSites.websiteList with postUrl, postFields and
	-- codeOut), and the one last chosen there.
	local function exportSites()
		local list = { }
		for _, site in ipairs(buildSites and buildSites.websiteList or { }) do
			if site.postUrl and site.postFields and site.codeOut then
				list[#list + 1] = site
			end
		end
		return list
	end

	function ops.shareSites()
		local sites = { }
		for i, site in ipairs(exportSites()) do
			sites[i] = { id = site.id, label = site.label }
		end
		return { sites = sites, last = main.lastExportWebsite or s.json.null }
	end

	-- The upload under way or last finished: `{ state = "idle"|"uploading"|"done"|"failed", site, link, error }`.
	local share = { state = "idle" }

	-- Uploads the build to site `{ id }` as POB's Share button does: it publishes the build there. Answers at once;
	-- `shareStatus` follows it.
	function ops.share(a)
		assert(share.state ~= "uploading", "a build is already being shared")
		local site
		for _, v in ipairs(exportSites()) do
			if v.id == a.id then
				site = v
			end
		end
		assert(site, "Path of Building cannot share to " .. tostring(a.id))
		local code = common.base64.encode(Deflate(s.build():SaveDB("code"))):gsub("+", "-"):gsub("/", "_")
		local id = buildSites.UploadBuild(code, site)
		assert(id, "Path of Building could not start the upload")
		main.lastExportWebsite = site.id
		share = { state = "uploading", site = site.label }
		launch:RegisterSubScript(id, function(pasteLink, errMsg)
			if errMsg or not pasteLink then
				share = { state = "failed", site = site.label, error = tostring(errMsg or "") }
			else
				share = { state = "done", site = site.label, link = site.codeOut .. pasteLink }
			end
		end)
		return share
	end

	-- The upload's state. What POB's sub scripts finished is answered before each request (host/service.rs), as its
	-- window's frames would: asking again follows the upload.
	function ops.shareStatus()
		return share
	end

	-- PoE2's in-game build planner (POB's Modules/BuildExportPoE2, its Import/Export tab's "Export to in-game build
	-- planner"): the build as the planner loads it, written straight to the folder the game reads
	-- (Documents/My Games/Path of Exile 2/BuildPlanner), with no dialog, so the game shows its passives, jewels, skills
	-- and items as the build is tuned. `{ write }`: writes the build's tree, skill set and item set in use, named after
	-- the build (POB's file name: "<name> [<tree version>].build"); `{ preview }`: the file's text, written nowhere;
	-- with neither, only says where it would go. `{ available = false }` on a POB without it (PoE1's).
	function ops.planner(a)
		local ok, export = pcall(require, "Modules.BuildExportPoE2")
		if not ok or type(export) ~= "table" or not export.WriteFile then
			return { available = false }
		end
		local b = s.build()
		local spec = b.spec
		local name = (b.buildName and b.buildName ~= "") and b.buildName or "Unnamed"
		local path = export.BuildPath(name, spec and spec.treeVersion)
		local out = { available = true, path = path, folder = export.DefaultDir(), name = name }
		local meta = { name = name, useGeneratedItemText = true }
		local selection = {
			specIndex = b.treeTab and b.treeTab.activeSpec,
			skillSetId = b.skillsTab and b.skillsTab.activeSkillSetId,
			itemSetId = b.itemsTab and b.itemsTab.activeItemSetId,
		}
		-- POB's exporter, in memory first: it stops on a gem this POB no longer knows (a build's from before the tree it
		-- is on), and then those gems are named (`unknown`, for the user to replace on the Skills page) and nothing is
		-- written
		local ok, text = pcall(export.Export, b, meta, selection)
		if not ok or not text then
			local set = b.skillsTab and b.skillsTab.skillSets and b.skillsTab.skillSets[selection.skillSetId]
			local unknown, seen = { }, { }
			for _, group in ipairs(set and set.socketGroupList or { }) do
				for _, gem in ipairs(group.enabled ~= false and group.gemList or { }) do
					if gem.enabled ~= false and (not gem.gemData or not gem.gemData.grantedEffect) and (gem.nameSpec or "") ~= "" and not seen[gem.nameSpec] then
						seen[gem.nameSpec] = true
						unknown[#unknown + 1] = gem.nameSpec
					end
				end
			end
			assert(#unknown > 0, tostring(text))
			out.unknown = unknown
			return out
		end
		if a and a.preview then
			-- the file's text, written nowhere (tests)
			out.text = text
		elseif a and a.write then
			-- as BuildExportPoE2.WriteFile writes it
			local dir = path:match("^(.*[/\\])")
			if dir then
				MakeDir(dir)
			end
			local file = assert(io.open(path, "w"), "could not open the build planner's file for writing")
			file:write(text)
			file:close()
			out.written = true
		end
		return out
	end

	return ops
end
