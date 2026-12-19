-- The build's loadouts ("loadouts.<op>"): its versions for the stages of a character's life (campaign, early maps,
-- endgame…), each a passive tree with the skill set, item set and configuration of the same name, as Path of
-- Building's loadout drop-down has them (Build.lua SyncLoadouts / GetLoadoutByName / SetActiveLoadout, NewLoadout,
-- CopyLoadout, RenameLoadout, DeleteLoadout). `s` is service.lua's shared table. A change is followed by the screens'
-- recalculation (session.ts `change`).
return function(s)
	local ops = { }

	-- POB's loadout of `name`, nil without one: with one item, skill or configuration set POB answers any name with
	-- those, so only a tree of the name says the loadout is there
	local function find(b, name)
		local l = b:GetLoadoutByName(tostring(name))
		return l and l.specId and l or nil
	end

	local function build()
		local b = s.build()
		assert(b.SyncLoadouts and b.GetLoadoutByName, "this Path of Building has no loadouts")
		return b
	end

	-- POB's loadouts in its order: `{ name, title, sets }`, `name` POB's (its link in braces kept: what POB finds it
	-- by), `title` without the link; `sets`, how many of the tree, skills, items and configuration it has of its own.
	local function list(b)
		b:SyncLoadouts(true)
		local out = { }
		for _, entry in ipairs(b.controls.buildLoadouts.list or { }) do
			if entry ~= "No Loadouts" and not entry:find("^%^7%^7") then
				local l = find(b, entry)
				if l then
					out[#out + 1] = {
						name = entry,
						title = (entry:gsub("%s*{[^}]*}$", "")),
						specId = l.specId,
						itemSetId = l.itemSetId,
						skillSetId = l.skillSetId,
						configSetId = l.configSetId,
					}
				end
			end
		end
		return out
	end

	-- The loadout in use: the one whose tree, skills, items and configuration are those active.
	local function activeOf(b, loadouts)
		for _, l in ipairs(loadouts) do
			if l.specId == b.treeTab.activeSpec
				and (not l.itemSetId or l.itemSetId == b.itemsTab.activeItemSetId)
				and (not l.skillSetId or l.skillSetId == b.skillsTab.activeSkillSetId)
				and (not l.configSetId or l.configSetId == b.configTab.activeConfigSetId) then
				return l.name
			end
		end
		return nil
	end

	-- `{ available, loadouts, active }`; `available` false on a POB without loadouts.
	function ops.read()
		local b = s.build()
		if not (b.SyncLoadouts and b.GetLoadoutByName and b.treeTab and b.itemsTab and b.skillsTab and b.configTab) then
			return { available = false, loadouts = { } }
		end
		local loadouts = list(b)
		return { available = true, loadouts = loadouts, active = activeOf(b, loadouts) or s.json.null }
	end

	-- `{ name }`: uses that loadout (its tree, skills, items and configuration).
	function ops.switch(a)
		local b = build()
		local l = assert(find(b, a.name), "no such loadout")
		b:SetActiveLoadout(l)
		b.buildFlag = true
		return { }
	end

	-- `{ name, copy? }`: a new loadout named `name`, a copy of loadout `copy` (its tree, skills, items and
	-- configuration) or empty; it is then in use.
	function ops.new(a)
		local b = build()
		local name = tostring(a.name or ""):gsub("^%s+", ""):gsub("%s+$", "")
		assert(name ~= "", "a loadout needs a name")
		assert(not find(b, name), "a loadout of that name is there already")
		if a.copy and a.copy ~= s.json.null then
			b:CopyLoadout(tostring(a.copy), name)
		else
			b:NewLoadout(name)
		end
		b:SyncLoadouts()
		b.buildFlag = true
		return { }
	end

	-- `{ name, to }`: renames a loadout (its tree, skill set, item set and configuration, as POB does).
	function ops.rename(a)
		local b = build()
		local to = tostring(a.to or ""):gsub("^%s+", ""):gsub("%s+$", "")
		assert(to ~= "", "a loadout needs a name")
		assert(find(b, a.name), "no such loadout")
		b:RenameLoadout(tostring(a.name), to)
		b:SyncLoadouts()
		return { }
	end

	-- `{ name }`: deletes a loadout and what is its own; the first other one is then in use. The last one stays.
	function ops.delete(a)
		local b = build()
		local loadouts = list(b)
		assert(#loadouts > 1, "the build's last loadout stays")
		local nextName
		for _, l in ipairs(loadouts) do
			if l.name ~= a.name then
				nextName = l.name
				break
			end
		end
		b:DeleteLoadout(tostring(a.name), nextName)
		b:SyncLoadouts()
		b.buildFlag = true
		return { }
	end

	return ops
end
