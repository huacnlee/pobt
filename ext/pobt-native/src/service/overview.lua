-- The build at a glance ("overview.<op>"): its headline numbers, what it warns about (a second weapon set unused, an unallocated jewel socket...), and ways to share it. `s` is service.lua's shared table.
--
-- Every number is POB's: its output (calcsTab.mainOutput), formatted by its own sidebar's formatter (buildMode:FormatStat
-- with the stat's entry of POB's display stats, Modules/BuildDisplayStats.lua). Sharing is POB's Import/Export tab:
-- its build code, its list of sites to upload to (buildSites.websiteList) and its upload (buildSites.UploadBuild).
return function(s)
	local ops = { }

	-- The first of POB's display stats for `stat` that its sidebar would show now (its condition met, or not zero), as
	-- the sidebar draws it: `{ stat, label, value }`, the value in POB's colour codes; nil when POB would not show it.
	local function shown(b, output, stat)
		for _, data in ipairs(b.displayStats or { }) do
			if data.stat == stat and not data.childStat then
				local v = output[stat]
				if type(v) == "number" and ((data.condFunc and data.condFunc(v, output)) or (not data.condFunc and v ~= 0)) then
					local overCap = data.overCapStat and output[data.overCapStat] or nil
					if data.overCapStatCondFunc and not data.overCapStatCondFunc(v, output) then
						overCap = nil
					end
					local value = b:FormatStat(data, v, overCap)
					if data.suffix and data.suffixCondFunc and data.suffixCondFunc(v, output) then
						value = value .. " ^7(" .. data.suffix .. ")"
					end
					return { stat = stat, label = data.label, value = value, color = data.color }
				end
			end
		end
	end

	-- The main skill's DPS: the first of these POB's sidebar shows (it shows one total per skill).
	local MAIN_DPS = { "CombinedDPS", "WithImpaleDPS", "WithPoisonDPS", "WithIgniteDPS", "WithBleedDPS", "WithDotDPS", "TotalDPS", "TotalDot" }
	local DEFENCE = { "TotalEHP", "Life", "EnergyShield", "Mana", "Spirit" }
	local RESISTS = { "FireResist", "ColdResist", "LightningResist", "ChaosResist" }

	local function socketGroupName(group)
		return group and (group.displayLabel or group.label) or ""
	end

	-- Whether a slot of the Items tab holds an item.
	local function holds(t, name)
		local slot = t.slots[name]
		return slot and (slot.selItemId or 0) ~= 0 and t.items[slot.selItemId] ~= nil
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
		local resists = { }
		for _, stat in ipairs(RESISTS) do
			local v = shown(b, output, stat)
			if v then
				resists[#resists + 1] = v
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
		if mainSkill and mainSkill.effectList and #mainSkill.effectList <= 1 and skillName ~= "" and not (mainSkill.skillFlags and mainSkill.skillFlags.disable) then
			hints[#hints + 1] = { kind = "noSupports", skill = skillName }
		end

		-- skills: the socket groups, the main one marked
		local skills = { }
		for i, group in ipairs(b.skillsTab and b.skillsTab.socketGroupList or { }) do
			local supports = 0
			-- the group's first active skill gem, whose picture the list shows (its base item's id finds a
			-- transfigured gem's)
			local gemName, gemArt, gemSkill
			for _, gem in ipairs(group.gemList or { }) do
				local effect = gem.gemData and gem.gemData.grantedEffect or gem.grantedEffect
				if effect and effect.support and gem.enabled ~= false then
					supports = supports + 1
				end
				if effect and not effect.support and not gemName then
					gemName = (gem.gemData and gem.gemData.name) or effect.name
					gemArt = gem.gemData and gem.gemData.gameId or nil
					gemSkill = effect.id
				end
			end
			skills[#skills + 1] = {
				index = i,
				name = socketGroupName(group),
				enabled = group.enabled and true or false,
				main = i == b.mainSocketGroup,
				fullDPS = group.includeInFullDPS and true or false,
				supports = supports,
				gem = gemName,
				gemArt = gemArt,
				-- the skill it grants (POB's id), for the gem's card
				skill = gemSkill,
			}
		end

		-- keystones allocated, in the tree's order of ids
		local keystones = { }
		local ids = { }
		for id, node in pairs(b.spec and b.spec.allocNodes or { }) do
			if node.type == "Keystone" then
				ids[#ids + 1] = id
			end
		end
		table.sort(ids)
		for _, id in ipairs(ids) do
			local node = b.spec.allocNodes[id]
			keystones[#keystones + 1] = { id = id, name = node.dn or node.name or "" }
		end

		return {
			mainSkill = { group = socketGroupName(mainGroup), skill = skillName },
			headline = headline,
			defence = defence,
			resists = resists,
			gear = gear,
			skills = skills,
			keystones = keystones,
			hints = hints,
			points = points,
		}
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
