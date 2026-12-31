-- The party page's operations ("party.<op>"), on the build POB holds: what other players' builds give this one, through
-- Path of Building's own Party tab (Classes/PartyTab.lua). `s` is service.lua's shared table.
--
-- POB does all of it: a supporting build exported with "Export Support" carries its auras, curses, warcries, links and
-- what it does to enemies as text; the tab's Import reads the kinds its list names, its Clear empties them, and its
-- Disable and Rebuild take the effects off and put them on again. Those buttons' own functions run here.
return function(s)
	local ops = { }

	-- The kinds of effect, in the page's order: `id` is what the tab's list calls it (its Import and Clear act on the one
	-- chosen there), `node` the name of its text in a build, `box` the edit box that holds it.
	local KINDS = {
		{ id = "Aura", node = "Aura", box = "editAuras" },
		{ id = "Curse", node = "Curse", box = "editCurses" },
		{ id = "Warcry Skills", node = "Warcry Skills", box = "editWarcries" },
		{ id = "Link Skills", node = "Link Skills", box = "editLinks" },
		{ id = "EnemyConditions", node = "EnemyConditions", box = "enemyCond" },
		{ id = "EnemyMods", node = "EnemyMods", box = "enemyMods" },
		{ id = "Party Member Stats", node = "PartyMemberStats", box = "editPartyMemberStats" },
	}

	-- The Party tab, or nil on a POB without it (or whose tab is not the one this module knows).
	local function find()
		local t = s.build().partyTab
		local c = t and t.controls
		if not c or not (c.importCodeGo and c.importCodeDestination and c.appendNotReplace and c.clear and c.removeEffects and c.rebuild) then
			return
		end
		for _, kind in ipairs(KINDS) do
			if not c[kind.box] then
				return
			end
		end
		return t
	end

	local function tab()
		return assert(find(), "this Path of Building has no Party tab")
	end

	-- What one kind's text holds, by name: `{ { name, effect } }`, `effect` its percentage where it has one. The text is
	-- POB's (PartyTab:exportBuffs): a buff's name, its effect, its modifiers, then "---".
	local function names(id, text)
		local out = { }
		if id == "EnemyConditions" or id == "Party Member Stats" then
			for line in text:gmatch("[^\n]+") do
				out[#out + 1] = { name = (line:gsub("^Condition:", "")) }
			end
			return out
		end
		if id == "EnemyMods" then
			for line in text:gmatch("[^\n]+") do
				if not line:find("|", 1, true) then
					out[#out + 1] = { name = line }
				end
			end
			return out
		end
		local mode = "name"
		for line in text:gmatch("[^\n]+") do
			if line == "---" then
				mode = "name"
			elseif line:match("^%-%-%-") then
				-- the curse limit's heading: its number is the next line
				mode = "limit"
			elseif mode == "limit" then
				mode = "name"
			elseif mode == "name" then
				out[#out + 1] = { name = (line:gsub("_Debuff", "")) }
				mode = (line == "extraAura" or line == "otherEffects") and "mods" or "effect"
			elseif mode == "effect" then
				out[#out].effect = tonumber(line)
				mode = "mods"
			end
		end
		return out
	end

	local function kindsOf(textOf)
		local list = { }
		for i, kind in ipairs(KINDS) do
			local text = textOf(kind) or ""
			list[i] = { id = kind.id, entries = names(kind.id, text), text = text }
		end
		return list
	end

	-- What the party gives this build now: `{ available, applied, exporting, kinds }`. `applied`: its effects are on;
	-- `exporting`: this build's own code carries its support for others (the Import/Export tab's "Export Support").
	function ops.read()
		local t = find()
		if not t then
			return { available = false, applied = false, exporting = false, kinds = { } }
		end
		return {
			available = true,
			applied = not t.__pobtOff,
			exporting = t.enableExportBuffs and true or false,
			kinds = kindsOf(function(kind)
				return t.controls[kind.box].buf
			end),
		}
	end

	-- The build given (`{ code }` or `{ xml }`) as XML, and its Party node's exported texts by name. Fails, in words for
	-- the user, for what is no build of this game's or one without support exported.
	local function supportOf(a)
		local text = a.xml
		if not text or text == "" or text == s.json.null then
			local code = tostring(a.code or ""):gsub("%s", "")
			text = Inflate(common.base64.decode((code:gsub("-", "+"):gsub("_", "/"))))
		end
		assert(text and text:find("<PathOfBuilding"), "this is not a Path of Building build code")
		local parsed = common.xml.ParseXML(text)
		local root = assert(parsed and parsed[1], "this build cannot be read")
		-- the other game's build has the other root; POB's import would open an error window for it
		-- (told by the tree's data, as saving the build to see its root would mark its parts as saved)
		local tree = s.build().spec and s.build().spec.tree
		local mine = tree and tree.ddsMap and "PathOfBuilding2" or "PathOfBuilding"
		assert(root.elem == mine, "this build is the other game's")
		local texts, any = { }, false
		for _, node in ipairs(root) do
			if type(node) == "table" and node.elem == "Party" then
				for _, c in ipairs(node) do
					if type(c) == "table" and c.elem == "ExportedBuffs" and c.attrib and c.attrib.name and type(c[1]) == "string" then
						texts[c.attrib.name] = c[1]
						any = true
					end
				end
				break
			end
		end
		return text, texts, any
	end

	-- What a build would give, changing nothing: `{ support, kinds }`; `support` false for one exported without it.
	function ops.inspect(a)
		local _, texts, any = supportOf(a)
		return { support = any, kinds = kindsOf(function(kind)
			return texts[kind.node]
		end) }
	end

	-- The tab as it is, to go back to: POB keeps no undo states of it.
	local function snapshot(t)
		local kept = { off = t.__pobtOff, texts = { } }
		for _, kind in ipairs(KINDS) do
			kept.texts[kind.box] = t.controls[kind.box].buf or ""
		end
		return kept
	end

	local function apply(t, off)
		t.__pobtOff = off or nil
		local button = off and t.controls.removeEffects or t.controls.rebuild
		button.onClick()
		t.modFlag = true
	end

	local function restore(t, kept)
		for box, text in pairs(kept.texts) do
			t.controls[box]:SetText(text)
		end
		apply(t, kept.off)
	end

	-- Runs `f` as one step of the build's history.
	local function change(f)
		local t = tab()
		local before = snapshot(t)
		f(t)
		t.modFlag = true
		s.build().buildFlag = true
		local after = snapshot(t)
		s.history.record(function()
			restore(t, before)
		end, function()
			restore(t, after)
		end)
		return ops.read()
	end

	-- Runs `f` for each kind of `ids` with the tab's list on it, its choice put back afterwards.
	local function each(t, ids, f)
		local list = t.controls.importCodeDestination
		local was = list.selIndex
		local ok, err = pcall(function()
			for _, kind in ipairs(KINDS) do
				for _, id in ipairs(ids) do
					if id == kind.id then
						list:SelByValue(id)
						f(kind)
					end
				end
			end
		end)
		list.selIndex = was
		assert(ok, err)
	end

	-- Takes the kinds `kinds` from the build given, in place of what the tab has of them, or beside it (`append`).
	function ops.import(a)
		local text, _, any = supportOf(a)
		assert(any, "this build carries no support: it must be exported with Export Support on")
		return change(function(t)
			local append = t.controls.appendNotReplace
			local was = append.state
			append.state = a.append and true or false
			t.importCodeSite, t.importCodeFetching = nil, nil
			t.importCodeXML, t.importCodeValid = text, true
			local ok, err = pcall(each, t, a.kinds or { }, function()
				t.controls.importCodeGo.onClick()
			end)
			append.state = was
			t.importCodeXML, t.importCodeValid = nil, false
			assert(ok, err)
			-- every kind read again together: POB reads the enemy's two apart, and effects taken off stay off otherwise
			apply(t, false)
		end)
	end

	-- Empties the kinds `kinds` (all of them when not given).
	function ops.clear(a)
		return change(function(t)
			local ids = a.kinds
			if type(ids) ~= "table" then
				ids = { }
				for i, kind in ipairs(KINDS) do
					ids[i] = kind.id
				end
			end
			each(t, ids, function()
				t.controls.clear.onClick()
			end)
			apply(t, t.__pobtOff)
		end)
	end

	-- Takes the party's effects off this build, what was imported kept, or puts them on again (`on`).
	function ops.apply(a)
		return change(function(t)
			apply(t, not a.on)
		end)
	end

	-- Whether this build's own code carries its support, for others to import (the Import/Export tab's "Export Support").
	function ops.export(a)
		local import = s.build().importTab
		s.act(assert(import and import.controls and import.controls.enablePartyExportBuffs, "this Path of Building cannot export support"), a.on and true or false)
		s.build().modFlag = true
		return ops.read()
	end

	return ops
end
