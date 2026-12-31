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
					-- what tells them apart: whose tree it is, how far it goes and of which version
					local spec = b.treeTab and b.treeTab.specList[l.specId]
					out[#out + 1] = {
						className = spec and spec.curClassName or nil,
						ascendClassName = spec and spec.curAscendClassName or nil,
						points = spec and spec:CountAllocNodes() or nil,
						version = spec and spec.treeVersion and spec.treeVersion:gsub("_ruthless.*", ""):gsub("_alternate.*", ""):gsub("_", ".") or nil,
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

	-- Another build (`{ code }` a build code, or `{ xml }`) brought into this one, as a version of it: its passive tree
	-- in use, its skill set and item set in use (its items added, renumbered after this build's, its tree's jewels
	-- following them), and its configuration only with `config` (else the version keeps the configuration in use).
	-- `mode` "add": a new version named `name`, then in use; "replace": in place of the version in use (its names kept).
	-- Answers `{ xml }`, the build with it, for the editor to open in place of the one open (the same file, unsaved).
	function ops.import(a)
		local b = build()
		local X = common.xml
		local text = a.xml
		if not text or text == "" or text == s.json.null then
			local code = tostring(a.code or ""):gsub("%s", "")
			text = Inflate(common.base64.decode(code:gsub("-", "+"):gsub("_", "/")))
		end
		assert(text and text:find("<PathOfBuilding"), "this is not a Path of Building build code")
		local them = assert(X.ParseXML(text), "this build cannot be read")[1]
		local mine = assert(X.ParseXML(assert(b:SaveDB("code"))), "this build cannot be read")[1]

		local function child(node, elem)
			for _, c in ipairs(node or { }) do
				if type(c) == "table" and c.elem == elem then
					return c
				end
			end
		end
		local function children(node, elem)
			local out = { }
			for _, c in ipairs(node or { }) do
				if type(c) == "table" and c.elem == elem then
					out[#out + 1] = c
				end
			end
			return out
		end
		local function copy(node)
			if type(node) ~= "table" then
				return node
			end
			local out = { elem = node.elem, attrib = { } }
			for k, v in pairs(node.attrib or { }) do
				out.attrib[k] = v
			end
			for i, c in ipairs(node) do
				out[i] = copy(c)
			end
			return out
		end
		-- a section's set in use (`setElem` with id = the section's `activeAttr`), or the section itself where its build
		-- is from before sets (its entries straight under it)
		local function activeSet(section, setElem, activeAttr)
			local sets = children(section, setElem)
			if #sets == 0 then
				return section, true
			end
			local id = section.attrib[activeAttr]
			for _, set in ipairs(sets) do
				if set.attrib.id == id then
					return set
				end
			end
			return sets[1]
		end
		local function contentOf(set)
			local out = { }
			for _, c in ipairs(set) do
				if type(c) == "table" and not (c.elem == "SkillSet" or c.elem == "ItemSet" or c.elem == "ConfigSet" or c.elem == "Item") then
					out[#out + 1] = copy(c)
				end
			end
			return out
		end
		local function maxId(nodes)
			local m = 0
			for _, n in ipairs(nodes) do
				m = math.max(m, tonumber(n.attrib.id) or 0)
			end
			return m
		end

		local mTree, tTree = assert(child(mine, "Tree")), assert(child(them, "Tree"), "the build has no passive tree")
		local mSkills, tSkills = assert(child(mine, "Skills")), child(them, "Skills")
		local mItems, tItems = assert(child(mine, "Items")), child(them, "Items")
		local mConfig, tConfig = assert(child(mine, "Config")), child(them, "Config")

		-- their items, renumbered after ours
		local offset = maxId(children(mItems, "Item"))
		local function shift(id)
			local n = tonumber(id)
			return (n and n > 0) and tostring(n + offset) or id
		end
		for _, item in ipairs(children(tItems, "Item")) do
			local c = copy(item)
			c.attrib.id = shift(c.attrib.id)
			table.insert(mItems, c)
		end

		-- their tree in use, its jewels' items renumbered
		local tSpecs = children(tTree, "Spec")
		local spec = copy(assert(tSpecs[tonumber(tTree.attrib.activeSpec) or 1] or tSpecs[1], "the build has no passive tree"))
		for _, socks in ipairs(children(spec, "Sockets")) do
			for _, sock in ipairs(children(socks, "Socket")) do
				sock.attrib.itemId = shift(sock.attrib.itemId)
			end
		end
		local tSkillSet = tSkills and activeSet(tSkills, "SkillSet", "activeSkillSet")
		local tItemSet = tItems and activeSet(tItems, "ItemSet", "activeItemSet")
		local tConfigSet = tConfig and activeSet(tConfig, "ConfigSet", "activeConfigSet")
		local function itemSetContent()
			local out = contentOf(tItemSet or { })
			for _, c in ipairs(out) do
				if c.elem == "Slot" then
					c.attrib.itemId = shift(c.attrib.itemId)
				end
			end
			return out
		end
		local function fill(set, content)
			for i = #set, 1, -1 do
				table.remove(set, i)
			end
			for _, c in ipairs(content) do
				set[#set + 1] = c
			end
		end
		-- this build's set in use of a section (made into sets where it was from before them)
		local function mineSet(section, setElem, activeAttr)
			local set, bare = activeSet(section, setElem, activeAttr)
			if bare then
				set = { elem = setElem, attrib = { id = "1", title = "Default" } }
				fill(set, contentOf(section))
				for i = #section, 1, -1 do
					if type(section[i]) == "table" and section[i].elem ~= "Item" then
						table.remove(section, i)
					end
				end
				section[#section + 1] = set
				section.attrib[activeAttr] = "1"
			end
			return set
		end
		local mSkillSet = mineSet(mSkills, "SkillSet", "activeSkillSet")
		local mItemSet = mineSet(mItems, "ItemSet", "activeItemSet")
		local mConfigSet = mineSet(mConfig, "ConfigSet", "activeConfigSet")

		if a.mode == "replace" then
			local mSpecs = children(mTree, "Spec")
			local at = tonumber(mTree.attrib.activeSpec) or 1
			local old = mSpecs[at] or mSpecs[1]
			spec.attrib.title = old.attrib.title
			for i, c in ipairs(mTree) do
				if c == old then
					mTree[i] = spec
				end
			end
			fill(mSkillSet, contentOf(tSkillSet or { }))
			fill(mItemSet, itemSetContent())
			if a.config and tConfigSet then
				fill(mConfigSet, contentOf(tConfigSet))
			end
			-- the character's level with it: an update of the build
			local mBuild, tBuild = child(mine, "Build"), child(them, "Build")
			if mBuild and tBuild and tBuild.attrib.level then
				mBuild.attrib.level = tBuild.attrib.level
			end
		else
			local name = tostring(a.name or ""):gsub("^%s+", ""):gsub("%s+$", "")
			assert(name ~= "", "a version needs a name")
			assert(not find(b, name), "a version of that name is there already")
			spec.attrib.title = name
			table.insert(mTree, spec)
			mTree.attrib.activeSpec = tostring(#children(mTree, "Spec"))
			local function add(section, elem, activeAttr, content)
				local id = tostring(maxId(children(section, elem)) + 1)
				local set = { elem = elem, attrib = { id = id, title = name } }
				fill(set, content)
				section[#section + 1] = set
				section.attrib[activeAttr] = id
				return set
			end
			local is = add(mItems, "ItemSet", "activeItemSet", itemSetContent())
			is.attrib.weaponSet = tItemSet and tItemSet.attrib and tItemSet.attrib.weaponSet or nil
			add(mSkills, "SkillSet", "activeSkillSet", contentOf(tSkillSet or { }))
			add(mConfig, "ConfigSet", "activeConfigSet", contentOf((a.config and tConfigSet) or mConfigSet))
		end
		return { xml = assert(X.ComposeXML(mine)) }
	end

	return ops
end
