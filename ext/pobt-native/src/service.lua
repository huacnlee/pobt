-- POBT's build screens served by the official Path of Building, with no window (host/service.rs). Each request is an
-- operation on the build POB holds; changes go through POB's own controls (a drop-down's selection, an edit box's
-- text, a check box), so whatever POB does on them, now and in every update, happens. Answers are JSON.
--
-- An operation returns its answer (a table), or `nil, frames` to have POB run that many frames first (opening a build,
-- recalculating) and be called again as `__after`.
local dkjson = require("dkjson")
-- The metatable of a table that is an object in JSON even when it is empty
local OBJECT = { __jsontype = "object" }

local ops = { }
local after

local function build()
	return main.modes["BUILD"]
end

-- A check box, by its class: one never set has no `state` yet (nil reads as unchecked).
local function isCheck(c)
	return c.changeFunc ~= nil and (c._className == "CheckBoxControl" or c.state ~= nil)
end

-- A control as the screens show it: what it is, whether POB shows and enables it, and its value.
local function control(c)
	if not c then
		return nil
	end
	local function call(f, ...)
		if type(f) == "function" then
			local ok, v = pcall(f, c, ...)
			return ok and v
		end
	end
	local out = {
		shown = c.IsShown == nil or call(c.IsShown) and true or false,
		enabled = c.IsEnabled == nil or call(c.IsEnabled) and true or false,
		label = type(c.label) == "string" and c.label or (type(c.label) == "function" and call(c.label)) or nil,
	}
	if c.SetSel and c.list then
		out.kind = "list"
		out.sel = c.selIndex
		out.items = { }
		for i, v in ipairs(c.list) do
			out.items[i] = type(v) == "table" and (v.label or v.val and tostring(v.val)) or tostring(v)
		end
	elseif c.buf ~= nil and c.SetText then
		out.kind = "edit"
		out.text = c.buf
		out.placeholder = c.placeholder
	elseif isCheck(c) then
		out.kind = "check"
		out.checked = c.state and true or false
	else
		out.kind = "other"
	end
	return out
end

-- Acts on a control as the user would: `value` is the 1-based index for a list, the text for an edit box, a boolean
-- for a check box. POB's own handler runs.
local function act(c, value)
	assert(c, "no such control")
	if c.SetSel and c.list then
		c:SetSel(tonumber(value))
	elseif c.buf ~= nil and c.SetText then
		c:SetText(tostring(value), true)
	elseif isCheck(c) then
		c.state = value and true or false
		c.changeFunc(c.state)
	else
		error("that control takes no value")
	end
end

-- The control at `path` from the build (`{"controls","mainSocketGroup"}`, `{"configTab","varControls","enemyLevel"}`).
local function at(path)
	local v = build()
	for _, k in ipairs(path) do
		assert(type(v) == "table", "no such control")
		v = v[k]
	end
	return v
end

-- A new Tooltip for POB to fill: PoE1's POB constructs it with :Tooltip(), PoE2's in new() itself. Its lines come
-- whole: the screens wrap them for themselves (and translate whole lines), so the width POB gives a tooltip as it fills
-- it (a gem's 600, GemTooltip) does not wrap them first, which would break a line twice.
local function tooltip()
	local tip = new("Tooltip")
	if rawget(common.classes.Tooltip, "Tooltip") then
		tip:Tooltip()
	end
	local addLine = tip.AddLine
	tip.AddLine = function(self, ...)
		self.maxWidth = nil
		return addLine(self, ...)
	end
	return tip
end

-- A skill's flags (attack, hit, its weapons, a minion's, disabled, …): PoE1's POB keeps them on the skill
-- (`skillFlags`), PoE2's on its active effect's stat set (`statSet.skillFlags`; the Calcs tab's own, `statSetCalcs`).
local function skillFlags(skill)
	if not skill then
		return { }
	end
	if skill.skillFlags then
		return skill.skillFlags
	end
	local effect = skill.activeEffect
	local set = effect and (effect.statSet or effect.statSetCalcs)
	return set and set.skillFlags or { }
end

-- Runs `f` with the build in view `view` ("CALCS", "SKILLS", …) in place of the tree: PoE1's misc calculator (Calcs.lua)
-- adds a Full DPS pass to every calculation while the tree is shown, even one asking for none, which no stat but Full
-- DPS reads (PoE2's has no such rule). The build's own view afterwards, as it is saved in the build's file.
local function awayFromTree(view, f)
	local b = build()
	if not b or b.viewMode ~= "TREE" then
		return f()
	end
	b.viewMode = view
	local res = { pcall(f) }
	if b.viewMode == view then
		b.viewMode = "TREE"
	end
	if not res[1] then
		error(res[2], 0)
	end
	return unpack(res, 2, table.maxn(res))
end

-- Nothing here is ever shown: the tree's view lays out and draws every node in each frame POB runs while the tree is
-- its build's view, for no one. Its other work is input, which no one gives, and the heat map's power, which
-- service/power.lua runs itself. (Marked `__pobt` so prelude.lua's tree canvas leaves it alone.)
local function quietTree()
	local classes = common and common.classes
	if classes and not classes.PassiveTreeView and type(LoadModule) == "function" then
		pcall(LoadModule, "Classes/PassiveTreeView")
	end
	local view = classes and classes.PassiveTreeView
	if view and not rawget(view, "__pobtQuiet") then
		view.Draw = function() end
		rawset(view, "__pobt", true)
		rawset(view, "__pobtQuiet", true)
	end
end
quietTree()

-- POB reads its item databases (every unique, the rares' templates) a slice of some 20 ms in each frame of its window,
-- from the first. The frames here are those a request asks for, so opening a build and each change waited for a slice
-- more. They are taken out of the frames: read while no request is waiting (`__pobt_idle`, host/service.rs), or up to
-- the database wanted as soon as anything reads one. Until one is read its fields are left out of it, so whatever
-- looks for them, now and in every update of POB's, has it read first.
local loadItems = main and main.onFrameFuncs and main.onFrameFuncs.LoadItems
-- each database not read yet: what was taken out of it
local unread = { }

local function showItems()
	for db, fields in pairs(unread) do
		setmetatable(db, nil)
		for k, v in pairs(fields) do
			db[k] = v
		end
		unread[db] = nil
	end
end

local itemsSlice
local function hideItems()
	for _, name in ipairs({ "uniqueDB", "rareDB", "visceraDB" }) do
		local db = main[name]
		if type(db) == "table" and db.loading then
			local fields = { }
			for k, v in pairs(db) do
				fields[k] = v
			end
			for k in pairs(fields) do
				db[k] = nil
			end
			unread[db] = fields
			setmetatable(db, { __index = function(self, k)
				if fields[k] == nil then
					return nil
				end
				while unread[self] do
					itemsSlice()
				end
				return rawget(self, k)
			end })
		end
	end
end

-- POB's next slice; whether there are more. POB takes it off its frames' functions at the end: off a list of its own
-- here, as one of the frames' may be what asked.
function itemsSlice()
	showItems()
	if not loadItems then
		return false
	end
	local frames = main.onFrameFuncs
	local own = { LoadItems = loadItems }
	main.onFrameFuncs = own
	local ok, err = pcall(loadItems)
	main.onFrameFuncs = frames
	loadItems = ok and own.LoadItems or nil
	if not ok then
		ConPrintf("%s", "reading the item databases: " .. tostring(err))
	end
	if loadItems then
		hideItems()
	end
	return loadItems ~= nil
end

if loadItems then
	main.onFrameFuncs.LoadItems = nil
	-- the lists of them in the items tab, which would read them to draw what no one sees
	if not common.classes.ItemDBControl then
		pcall(LoadModule, "Classes/ItemDBControl")
	end
	if common.classes.ItemDBControl then
		common.classes.ItemDBControl.Draw = function() end
	end
	hideItems()
end

__pobt_idle = itemsSlice

-- The build's history, for Undo and Redo across the whole build. Here each request is one step: the parts whose undo
-- state it added (UndoHandler:AddUndoState: the items, skills, configuration and calcs tabs, each passive tree spec),
-- and what a module did that no part undoes (history.record: a tree spec added). A new change clears what Redo had.
--
-- POB undoes one part at a time, each from states of its own, and a change of one part changes others with no undo
-- state of theirs: an item taken off takes its granted skills out of the skills tab, and so another main skill, and a
-- cluster jewel's passives off the tree. So a step holds how the whole build was before it (`before`: each part's own
-- undo state, and the sets in use), and is undone to that, its consequences too. POB opens a build by making its tabs
-- again, their histories empty, so this one starts again with each build opened (Init).
local history = { undo = { }, redo = { } }
-- the request running, while it runs: its changes
local step
-- the last request that ran, whose second half (`__after`) may come
local last
-- the last step made, until POB has calculated it: what POB changes in its frames meanwhile is of it
local settling
-- an Undo or Redo running: the undo states the parts add of themselves then are not changes
local replaying = false
local KEPT = 100

local function noteChange(change)
	if step then
		history.redo = { }
		step.changes[#step.changes + 1] = change
	elseif settling then
		settling.changes[#settling.changes + 1] = change
	end
end

-- Hooks POB's UndoHandler (once, and in the classes that already took its functions: POB copies an inherited function
-- into a class the first time it is looked up there, Modules/Common.lua).
local function hookUndo()
	local classes = common and common.classes
	local base = classes and classes.UndoHandler
	if not base or rawget(base, "__pobtHistory") then
		return
	end
	local add, reset = base.AddUndoState, base.ResetUndo
	local function onAdd(self, noClearRedo)
		add(self, noClearRedo)
		-- POB's own Undo and Redo add the state they restored again (noClearRedo): not a change
		if not replaying and not noClearRedo then
			noteChange({ part = self })
		end
	end
	-- a part's history started again (a tree spec made anew): the steps that undo it would undo something else
	local function onReset(self)
		reset(self)
		for _, list in ipairs({ history.undo, history.redo }) do
			for i = #list, 1, -1 do
				for _, c in ipairs(list[i].changes) do
					if c.part == self then
						table.remove(list, i)
						break
					end
				end
			end
		end
	end
	for _, class in pairs(classes) do
		if rawget(class, "AddUndoState") == add then
			rawset(class, "AddUndoState", onAdd)
		end
		if rawget(class, "ResetUndo") == reset then
			rawset(class, "ResetUndo", onReset)
		end
	end
	base.AddUndoState, base.ResetUndo = onAdd, onReset
	rawset(base, "__pobtHistory", true)
end

-- The parts of a build that have an undo state.
local function parts(b)
	local list = { b.itemsTab, b.skillsTab, b.configTab, b.calcsTab }
	for _, spec in ipairs(b.treeTab.specList) do
		list[#list + 1] = spec
	end
	return list
end

-- A part's undo state, whole: POB's of a tree leaves its second ascendancy (a bloodline) out, reading a field no tree
-- has, so undoing any passive took the ascendancy away.
local function stateOf(part)
	local state = part:CreateUndoState()
	if state.hashList and state.secondaryAscendClassId == nil then
		state.secondaryAscendClassId = part.curSecondaryAscendClassId
	end
	return state
end

-- How the build is now: each part's undo state, and what is chosen that those states leave out. Taken again when the
-- build has been calculated since (POB changes parts as it calculates, and takes the first states while the build is
-- still being read, the items before the tree and its jewel sockets); else as it was.
local present
local function whole()
	local b = build()
	if main.mode ~= "BUILD" or not b or not b.treeTab or not b.calcsTab or not b.calcsTab.mainOutput then
		return nil
	end
	if not present or present.build ~= b.treeTab or present.revision ~= b.outputRevision or settling then
		present = { build = b.treeTab, revision = b.outputRevision, states = { } }
		for _, part in ipairs(parts(b)) do
			present.states[part] = stateOf(part)
		end
	end
	local now = { }
	for k, v in pairs(present) do
		now[k] = v
	end
	now.spec, now.configSet = b.spec, b.configTab.activeConfigSetId
	now.main, now.calcs = b.mainSocketGroup, b.calcsTab.input.skill_number
	return now
end

local function indexOf(list, value)
	for i, v in ipairs(list) do
		if v == value then
			return i
		end
	end
end

-- Puts a part back to its undo state. POB makes the state's tables the part's own, to be changed in place, so the state
-- is taken again for the next time.
local function restore(part, state)
	-- a tree keeps the passives of its cluster jewels to allocate them again whenever the jewels are laid out: those of
	-- the state alone, not of the tree as it was
	if state.hashList and part.allocSubgraphNodes and part.allocExtendedNodes then
		part.allocSubgraphNodes, part.allocExtendedNodes = { }, { }
	end
	part:RestoreUndoState(state)
	local again = stateOf(part)
	for k in pairs(state) do
		state[k] = nil
	end
	for k, v in pairs(again) do
		state[k] = v
	end
end

-- Whether two undo states of a tree allocate the same passives, for the same weapon sets.
local function sameNodes(a, b)
	local set, n = { }, 0
	for _, id in ipairs(a.hashList) do
		set[id] = a.weaponSets and a.weaponSets[id] or 0
		n = n + 1
	end
	for _, id in ipairs(b.hashList) do
		if set[id] ~= (b.weaponSets and b.weaponSets[id] or 0) then
			return false
		end
		n = n - 1
	end
	return n == 0
end

-- Undoes a step (`back`: its changes in reverse, to how the build was before it) or does it again (in order, to how it
-- was after it), the build to calculate again.
local function replay(s, back)
	replaying = true
	local ok, err = pcall(function()
		local b, to = build(), back and s.before or s.after
		-- the tree and the configuration set the step was made in: its states are of those
		if to then
			local spec = indexOf(b.treeTab.specList, to.spec)
			if spec and b.spec ~= to.spec then
				b.treeTab:SetActiveSpec(spec)
			end
			if b.configTab.activeConfigSetId ~= to.configSet and b.configTab.configSets[to.configSet] then
				b.configTab:SetActiveConfigSet(to.configSet)
			end
		end
		local done = { }
		local first, final, by = 1, #s.changes, 1
		if back then
			first, final, by = #s.changes, 1, -1
		end
		for i = first, final, by do
			local c = s.changes[i]
			if not c.part then
				(back and c.undo or c.redo)()
			elseif to and to.states[c.part] and not done[c.part] then
				done[c.part] = true
				restore(c.part, to.states[c.part])
			end
		end
		if not to then
			return
		end
		-- what follows of the step: the passives of a cluster jewel, the skills the items grant and the main skill
		local spec = indexOf(b.treeTab.specList, to.spec) and to.states[to.spec]
		if spec and b.spec == to.spec and not sameNodes(spec, stateOf(b.spec)) then
			restore(b.spec, spec)
		end
		if not done[b.skillsTab] then
			restore(b.skillsTab, to.states[b.skillsTab])
		end
		b.mainSocketGroup, b.calcsTab.input.skill_number = to.main, to.calcs
		-- a main skill chosen since the step is no part of it
		if back and s.settled and #b.skillsTab.socketGroupList == s.after.groups then
			if s.after.main ~= s.settled.main then
				b.mainSocketGroup = s.after.main
			end
			if s.after.calcs ~= s.settled.calcs then
				b.calcsTab.input.skill_number = s.after.calcs
			end
		end
	end)
	replaying = false
	present, last, settling = nil, nil, nil
	local b = build()
	b.buildFlag = true
	b.modFlag = true
	assert(ok, err)
end

-- What Undo and Redo would do: how many steps each has, and the operation each next one was.
local function historyState()
	local u, r = history.undo[#history.undo], history.redo[#history.redo]
	return { undo = #history.undo, redo = #history.redo, undoOp = u and u.op or dkjson.null, redoOp = r and r.op or dkjson.null }
end

-- What `ops` modules share.
local service = { build = build, control = control, act = act, at = at, json = dkjson, tooltip = tooltip, skillFlags = skillFlags,
	awayFromTree = awayFromTree,
	-- `record(undo, redo)`: a change no part of POB undoes, as functions putting it back and doing it again, one more
	-- change of the request running.
	history = { record = function(undo, redo)
		if not replaying then
			noteChange({ undo = undo, redo = redo })
		end
	end } }

-- Undoes the last step of the build's history (POB's parts' own Undo); answers what the history holds then.
function ops.undo()
	local s = table.remove(history.undo)
	if s then
		s.after = whole()
		if s.after then
			s.after.groups = #build().skillsTab.socketGroupList
		end
		replay(s, true)
		history.redo[#history.redo + 1] = s
	end
	return historyState()
end

-- Redoes the last step undone.
function ops.redo()
	local s = table.remove(history.redo)
	if s then
		replay(s, false)
		s.settled = nil
		history.undo[#history.undo + 1] = s
	end
	return historyState()
end

-- What Undo and Redo would do.
function ops.history()
	return historyState()
end

function ops.init()
	return { version = launch.versionNumber or "" }
end

-- Path of Building's own update, as its window's "Check for Update" and "Update Ready" buttons: POB checks at start and
-- every 12 hours in its frames (Launch.lua), and downloads an update into its Update folder; POBT applies it
-- (`host::service::apply_update`). Each check's answer is kept here, as POB's window clears it once shown.
local update = { }
local onSubFinished = launch.OnSubFinished
function launch:OnSubFinished(id, ...)
	if self.subScripts[id] and self.subScripts[id].type == "UPDATE" then
		local available, err = ...
		update = { available = available, error = err, at = os.time() }
	end
	return onSubFinished(self, id, ...)
end

-- The version of the update downloaded, by the manifest it brings; "" when it does not say.
local function nextVersion()
	local file = io.open("Update/manifest.xml", "r")
	if not file then
		return ""
	end
	local text = file:read("*a")
	file:close()
	return text:match('<Version[^>]-number="([^"]+)"') or ""
end

-- `{ version, next (the version downloaded, or ""), available ("normal" or "basic" when one is ready, else ""), checking, progress, error, checked }`.
function ops.pobUpdate()
	local available = update.available or launch.updateAvailable
	local ready = available and available ~= "none"
	return {
		next = ready and nextVersion() or "",
		version = launch.versionNumber or "",
		available = ready and available or "",
		checking = launch.updateCheckRunning and true or false,
		progress = launch.updateCheckRunning and launch.updateProgress or "",
		error = update.error or "",
		checked = update.at or 0,
		dev = launch.devMode and true or false,
	}
end

-- Checks for an update now, as POB's "Check for Update" button.
function ops.pobUpdateCheck()
	if not launch.devMode then
		update = { }
		launch:CheckForUpdate(false)
	end
	return ops.pobUpdate()
end

-- After opening a build. POB refusing one (a PoE1 build in PoE2's) shows its error and goes back to its build list:
-- its message is the answer (the first since the build was asked for: what failed then fails more), and its prompt is
-- dismissed so the next error shows too. A popup it left open (its conversion's, for a build of another game version)
-- is closed: no one can press it here.
--
-- POB makes every build in its one build object, and a build it could not finish making is left half made there (a
-- tree tab with no tree), which the next build's Init reads before it makes its own (ConfigTab's SyncLoadouts reads
-- `treeTab`): every build after it would fail to open. So the next one is made in a new build object, as POB's Main
-- makes it, from its build list.
local function opened()
	local b = build()
	if main.mode == "BUILD" and b and b.calcsTab and b.calcsTab.mainOutput then
		return
	end
	local why = __pobt_lastError
	__pobt_lastError = nil
	launch.promptMsg = nil
	local converting = main.popups and main.popups[1] and b and main.mode == "BUILD" and not b.targetVersion
	while main.popups and main.popups[1] do
		main:ClosePopup()
	end
	local fresh = LoadModule("Modules/Build")
	-- its revisions go on from the last build's (continueRevisions)
	fresh.outputRevision = b and b.outputRevision
	main.modes["BUILD"] = fresh
	if main.mode == "BUILD" then
		main:SetMode("LIST")
	end
	if converting then
		why = why or "the build is of another game version than this Path of Building's; open it in Path of Building to convert it"
	end
	error("Path of Building did not open the build" .. (why and ": " .. why:gsub("%^%x", "") or ""), 0)
end


-- POB's builds folder, as its build list shows it (Modules/BuildListHelpers.lua): the folder `subPath` ("" for the
-- top, "Folder/Sub/" below), or every match of `filter` in all folders; sorted by `sort` (NAME, CLASS, EDITED, LEVEL;
-- POB's own choice when none). The same files Path of Building opens and saves.
local helpers = require("Modules.BuildListHelpers")
function ops.builds(a)
	local subPath = a.subPath or ""
	local list
	if helpers.FilterList then
		list = helpers.FilterList(helpers.ScanFolder(""), subPath, a.filter or "")
	else
		-- PoE2's POB scans one folder at a time, its filter matching file names in it
		list = helpers.ScanFolder(subPath, a.filter or "")
	end
	local sort = a.sort or main.buildSortMode or "NAME"
	helpers.SortList(list, sort)
	local out = { }
	for i, e in ipairs(list) do
		out[i] = {
			folder = e.folderName,
			name = e.buildName,
			subPath = e.subPath,
			path = e.fullFileName,
			modified = e.modified,
			level = e.level,
			className = e.className,
			ascendClassName = e.ascendClassName,
		}
	end
	return { buildPath = main.buildPath, subPath = subPath, sort = sort, list = out }
end

-- A new folder `name` in the builds folder `subPath`, as POB's "New Folder" makes it (Main.lua OpenNewFolderPopup: a
-- name without \/:*?"<>| or control characters).
function ops.newFolder(a)
	local name = tostring(a.name or ""):gsub("^%s+", ""):gsub("%s+$", "")
	assert(name ~= "" and not name:match("[\\/:%*%?\"<>|%c]"), "a folder name cannot have \\ / : * ? \" < > |")
	local ok, msg = MakeDir(main.buildPath .. (a.subPath or "") .. name)
	assert(ok, "could not create " .. name .. ": " .. tostring(msg))
	return { subPath = (a.subPath or "") .. name .. "/" }
end

-- A build or folder of the builds folder, by its path (from `builds`): never anything outside it.
local function entryPath(path)
	path = tostring(path or "")
	assert(path ~= "" and path:sub(1, #main.buildPath) == main.buildPath and not path:find("..", 1, true), "not in the builds folder")
	return path
end

-- The builds closed by opening another (oldest first), each as it was: its XML with every unsaved change, and who it
-- was (`summary`). Whoever opened the next one (the editor, an AI agent over MCP), the editor keeps them open beside it
-- (`closed`) and opens one again as it was (`open` with its `path`).
local closed = { }
local function keep()
	local b = build()
	if main.mode ~= "BUILD" or not b or not b.calcsTab or not b.calcsTab.mainOutput then
		return
	end
	local ok, xml = pcall(b.SaveDB, b, "code")
	if ok and xml then
		closed[#closed + 1] = { xml = xml, summary = ops.summary() }
	end
end

-- The builds closed since the last call (forgotten here), and the one open now (null: none, as after POB refused one).
function ops.closed()
	local list = closed
	closed = { }
	local b = build()
	local open = main.mode == "BUILD" and b and b.calcsTab and b.calcsTab.mainOutput
	return { builds = list, now = open and ops.summary() or dkjson.null }
end

-- Closes the build, unsaved changes lost, as POB's Back to its build list does (with nothing asked: the screens ask).
function ops.close()
	if main.mode == "BUILD" then
		main:SetMode("LIST")
		after = function()
			return { }
		end
		return nil, 1
	end
	return { }
end

-- Closes the build kept as it is (`closed`), to be opened again: before an update of Path of Building goes in.
function ops.leave()
	keep()
	return ops.close()
end

-- Opens a build: `{ xml }`, or `{ code }` (a build code), named `name`. With `path` (a file of the builds folder, whose
-- name `name` is), it is that file's build as it was kept (`closed`): saving writes it back, and it is unsaved unless
-- `unsaved` is false.
function ops.open(a)
	local xml = a.xml
	if not xml or xml == "" then
		local code = tostring(a.code or ""):gsub("%s", "")
		xml = Inflate(common.base64.decode(code:gsub("-", "+"):gsub("_", "/")))
		assert(xml and xml ~= "", "this is not a Path of Building build code")
	end
	local path = a.path and a.path ~= dkjson.null and a.path ~= "" and entryPath(a.path) or false
	-- A build given as code or XML (no file of it) of another game version than POB's (poe.ninja's characters, an old
	-- code) is opened converted, as POB's conversion popup's Convert does: here no one can press it, and its Convert
	-- reads the build again from its file, which a pasted build has none of. A file keeps POB's own way (its popup,
	-- closed by `opened` with what it says): converting it would change it on its next save.
	local version = not path and xml:match("<Build%s[^>]-targetVersion=\"([^\"]*)\"") or nil
	local convert = not path and (version or legacyTargetVersion) ~= liveTargetVersion
	keep()
	__pobt_lastError = nil
	main:SetMode("BUILD", path, a.name or "POBT", xml, convert)
	after = function()
		opened()
		if a.unsaved == false then
			local b = build()
			b:ResetModFlags()
			b.unsaved = false
		end
		return ops.summary()
	end
	return nil, 3
end

-- The AI report kept beside the build file `path` (ai.rs saved_path): `<name>.ai.json` for `<name>.xml`.
local function aiReport(path)
	return (path:gsub("%.xml$", "")) .. ".ai.json"
end

-- Renames a build or a folder (`{ path, subPath, folder, name }`) as POB's build list does, or copies it under that
-- name (`copy`): a folder with all it holds. Answers its new path.
function ops.renameEntry(a)
	local path = entryPath(a.path)
	local name = tostring(a.name or ""):gsub("^%s+", ""):gsub("%s+$", "")
	assert(name ~= "" and not name:match("[\\/:%*%?\"<>|%c]"), "a name cannot have \\ / : * ? \" < > |")
	local target = main.buildPath .. (a.subPath or "") .. name .. (a.folder and "" or ".xml")
	-- a new name only differing in case is the same file on Windows: renaming to it is fine, copying is not
	local existing = (a.copy or target:lower() ~= path:lower()) and io.open(target, "r")
	if existing then
		existing:close()
		error("there is already one named " .. name, 0)
	end
	local ok, msg
	if a.folder and a.copy then
		-- as Main.lua's CopyFolder, with its errors answered instead of shown
		local function copyFolder(src, dst)
			local made, why = MakeDir(dst)
			if not made then
				return nil, why
			end
			for _, dirs in ipairs({ true, false }) do
				local handle = NewFileSearch(src .. "/*", dirs)
				while handle do
					local fileName = handle:GetFileName()
					local done, err
					if dirs then
						done, err = copyFolder(src .. "/" .. fileName, dst .. "/" .. fileName)
					else
						done, err = copyFile(src .. "/" .. fileName, dst .. "/" .. fileName)
					end
					if not done then
						return nil, err
					end
					if not handle:NextFile() then
						break
					end
				end
			end
			return true
		end
		ok, msg = copyFolder(path, target)
	elseif a.copy then
		ok, msg = copyFile(path, target)
	else
		ok, msg = os.rename(path, target)
	end
	assert(ok, tostring(msg))
	-- a build's AI report beside it (ai.rs) goes with it
	local report = not a.folder and aiReport(path)
	local kept = report and io.open(report, "r")
	if kept then
		kept:close()
		if a.copy then
			copyFile(report, aiReport(target))
		else
			os.rename(report, aiReport(target))
		end
	end
	return { path = target }
end

-- Deletes a build, or a folder with all it holds (`{ path, folder }`); the screens ask first, as POB does.
function ops.deleteEntry(a)
	local path = entryPath(a.path)
	local ok, msg
	if a.folder then
		ok, msg = RemoveDir(path, true)
	else
		ok, msg = os.remove(path)
		if ok then
			os.remove(aiReport(path))
		end
	end
	assert(ok, tostring(msg))
	return { }
end

-- Every folder of the builds folder, by its sub path ("Act/", "Act/Sub/"), folders before their own: where a build or
-- a folder can be moved to.
function ops.folders()
	local out = { }
	local function scan(sub)
		local handle = NewFileSearch(main.buildPath .. sub .. "*", true)
		local names = { }
		while handle do
			names[#names + 1] = handle:GetFileName()
			if not handle:NextFile() then
				break
			end
		end
		table.sort(names, function(a, b) return a:lower() < b:lower() end)
		for _, name in ipairs(names) do
			out[#out + 1] = sub .. name .. "/"
			scan(sub .. name .. "/")
		end
	end
	scan("")
	return { folders = out }
end

-- Moves a build or a folder (`{ path, folder }`) into the folder `to` ("" the top) under its own name, as dragging it
-- onto a folder or cutting and pasting it in POB's build list does; a build's AI report goes with it. Answers its new
-- path.
function ops.moveEntry(a)
	local path = entryPath(a.path)
	local to = tostring(a.to or "")
	assert(not to:find("..", 1, true), "not in the builds folder")
	local name = path:match("[^/\\]+$")
	local target = main.buildPath .. to .. name
	if target:lower() == path:lower() then
		return { path = target }
	end
	-- never into itself, or a folder inside it
	assert(not a.folder or (target .. "/"):lower():sub(1, #path + 1) ~= (path .. "/"):lower(), "a folder cannot go into itself")
	local existing = io.open(target, "r")
	if existing then
		existing:close()
		error("there is already one named " .. name .. " there", 0)
	end
	local ok, msg = os.rename(path, target)
	assert(ok, tostring(msg))
	local report = not a.folder and io.open(aiReport(path), "r")
	if report then
		report:close()
		os.rename(aiReport(path), aiReport(target))
	end
	return { path = target }
end

-- Tests only: points POB at another builds folder, so tests never touch the user's.
function ops.__buildPath(a)
	main.buildPath = a.path
	return { }
end

-- Opens the build file `path` (from `builds`) as POB's build list does, so saving writes it back.
function ops.openFile(a)
	keep()
	__pobt_lastError = nil
	main:SetMode("BUILD", a.path, a.name)
	after = function()
		opened()
		return ops.summary()
	end
	return nil, 3
end

-- A new, empty build, as POB's "New" does.
function ops.new()
	keep()
	main:SetMode("BUILD", false, "Unnamed build")
	after = function()
		return ops.summary()
	end
	return nil, 3
end

-- Saves the build to its file; one never saved (or `{ name, subPath }` given: Save As) goes to `subPath..name..".xml"`
-- in the builds folder. Answers where it went.
function ops.save(a)
	local b = build()
	if a.name and a.name ~= "" then
		local file = main.buildPath .. (a.subPath or "") .. a.name .. ".xml"
		local existing = file ~= b.dbFileName and io.open(file, "r")
		if existing then
			existing:close()
			if not a.overwrite then
				return { exists = file }
			end
		end
		b.dbFileName = file
		b.buildName = a.name
		b.dbFileSubPath = a.subPath or ""
	end
	if not b.dbFileName then
		return { needsName = true }
	end
	assert(not b:SaveDBFile(), "Path of Building could not save the build to " .. b.dbFileName)
	return { path = b.dbFileName, unsaved = b.unsaved and true or false }
end

-- Where a build site's link downloads from, by POB's own list of sites (Modules/BuildSiteTools.lua); null when POB
-- knows no such site.
function ops.link(a)
	local url = tostring(a.url or ""):gsub("^%s+", ""):gsub("%s+$", "")
	for _, site in ipairs(buildSites and buildSites.websiteList or { }) do
		if site.matchURL and url:match(site.matchURL) and site.downloadURL then
			local id = url:match(site.regexURL)
			if id then
				return "https://" .. site.downloadURL:gsub("%%1", (id:gsub("%%", "%%%%")))
			end
		end
	end
	return dkjson.null
end

-- The build code of the build, as POB's Import/Export tab gives it.
function ops.export()
	local xml = assert(build():SaveDB("code"), "Path of Building could not save the build")
	return { code = (common.base64.encode(Deflate(xml)):gsub("+", "-"):gsub("/", "_")), xml = xml }
end

-- Who the build is: class, ascendancy, level, points.
function ops.summary()
	local b = build()
	local spec = b.spec
	local used, ascUsed = 0, 0
	if spec then
		used, ascUsed = spec:CountAllocNodes()
	end
	return {
		name = b.buildName,
		path = b.dbFileName or dkjson.null,
		className = spec and spec.curClassName or "",
		ascendClassName = spec and spec.curAscendClassName or "",
		level = b.characterLevel,
		pointsUsed = used,
		ascUsed = ascUsed,
		-- POB's points line as it draws it ("^7118 / 123   ^78 / 8"), and what it explains it with
		points = b.controls.pointDisplay and b.controls.pointDisplay.str or "",
		pointsReq = b.controls.pointDisplay and b.controls.pointDisplay.req or "",
		unsaved = b.unsaved and true or false,
		revision = b.outputRevision,
	}
end

-- The sidebar, exactly as POB fills it: the main skill controls, the stat list (`{ left, right }` lines in POB's
-- colour codes; a line with neither is a gap; `detail` where it has a breakdown) and the warnings.
function ops.sidebar()
	local b = build()
	local c = b.controls
	local lines = { }
	for _, line in ipairs(c.statBox.list or { }) do
		-- `detail`: POB breaks the stat down when the line is hovered (calcs.stat)
		-- a gap has none of them: an object still, where dkjson writes an empty table as `[]` (nshs reads no `[]` as one)
		lines[#lines + 1] = setmetatable({ left = line[1], right = line[2], center = line.align == "CENTER_X" or nil,
			detail = (b.GetSidebarBreakdown and (line.breakdown or line.modNames)) and true or nil }, OBJECT)
	end
	local warnings = { }
	for _, w in ipairs(c.warnings.lines or { }) do
		warnings[#warnings + 1] = w
	end
	return {
		summary = ops.summary(),
		mainSocketGroup = control(c.mainSocketGroup),
		mainSkill = control(c.mainSkill),
		mainSkillPart = control(c.mainSkillPart),
		mainSkillStageCount = control(c.mainSkillStageCount),
		mainSkillMineCount = control(c.mainSkillMineCount),
		mainSkillMinion = control(c.mainSkillMinion),
		mainSkillMinionSkill = control(c.mainSkillMinionSkill),
		lines = lines,
		warnings = warnings,
	}
end

-- Answers once POB has calculated the build as it is now. One frame is not always enough: POB calculates first in a
-- frame, and what its tabs then change (a tree put back, the sockets of its jewels) waits for the next.
local function calculated(left)
	after = function()
		if build().buildFlag and left > 0 then
			return calculated(left - 1)
		end
		return { revision = build().outputRevision }
	end
	return nil, 1
end

-- Acts on a control (`{ path, value }`), then lets POB recalculate.
function ops.act(a)
	act(at(a.path), a.value)
	return calculated(10)
end

-- Reads a control (`{ path }`).
function ops.control(a)
	return control(at(a.path)) or dkjson.null
end

-- Runs POB's frames, for a change made some other way to settle (`buildFlag`).
function ops.settle()
	return calculated(10)
end

-- Every operation's name, sorted: what an AI agent may call (mcp.rs `pob_call`).
function ops.operations()
	local out = { }
	for name in pairs(ops) do
		if name:sub(1, 2) ~= "__" then
			out[#out + 1] = name
		end
	end
	table.sort(out)
	return out
end

-- The modules of the pages (service/*.lua), each a table of operations named `<page>.<op>`.
function __pobt_register(name, module)
	for op, f in pairs(module(service)) do
		ops[name .. "." .. op] = f
	end
end

-- POB opens every build in the same build object, its calculations counted from 1 again (Build.lua's Init): here they
-- go on from the last build's, so a revision (what the screens and the pages' modules know "the build as calculated"
-- by) is never another build's.
local function continueRevisions()
	local mode = main and main.modes and main.modes["BUILD"]
	if not mode or rawget(mode, "__pobtInit") then
		return
	end
	local init = mode.Init
	mode.__pobtInit = init
	mode.Init = function(self, ...)
		-- another build (or the same opened again): its tabs, and their histories, are new
		history = { undo = { }, redo = { } }
		present, last, settling = nil, nil, nil
		local before = self.outputRevision or 0
		init(self, ...)
		-- a build POB refused (unreadable, or of another game version) leaves Init before it counts
		self.outputRevision = (self.outputRevision or 0) + before
	end
end

return function(op, args)
	continueRevisions()
	quietTree()
	hookUndo()
	local f
	if op == "__after" then
		f, after = after, nil
		assert(f, "nothing to resume")
	else
		f = ops[op]
		assert(f, "Path of Building has no operation " .. op)
	end
	local a = args ~= "" and dkjson.decode(args) or { }
	-- each request one step of the history: the changes it makes (none for most), with those of its second half
	-- (`__after`) and of the frames in between
	local mine
	if op == "__after" and last then
		mine = last
	else
		local now = whole()
		if settling then
			settling.settled = now
			if not build().buildFlag then
				settling = nil
			end
		end
		mine = { op = op, changes = { }, before = now }
	end
	step = mine
	local ok, res, frames = xpcall(function()
		return f(a)
	end, debug.traceback)
	step = nil
	-- (an Undo or Redo is no step: it leaves none to add to)
	last = op ~= "undo" and op ~= "redo" and mine or nil
	if #mine.changes > 0 then
		settling = mine
	end
	if #mine.changes > 0 and history.undo[#history.undo] ~= mine then
		history.undo[#history.undo + 1] = mine
		if #history.undo > KEPT then
			table.remove(history.undo, 1)
		end
	end
	if not ok then
		return dkjson.encode({ err = tostring(res) })
	end
	if res == nil and frames then
		return nil, frames
	end
	return dkjson.encode({ ok = res == nil and dkjson.null or res }, { exception = function(reason, value)
		return dkjson.null
	end })
end
