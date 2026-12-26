-- pobt: the SimpleGraphic API for Path of Building, over the natives in
-- the global __sg table. Argument checks that raise errors live here, as
-- the natives never raise.

local sg = __sg
local unpack = unpack or table.unpack
local select, type, error, tostring = select, type, error, tostring

local function pack(...)
	return { n = select("#", ...), ... }
end

package.path = package.path .. ";lua/?.lua;lua/?/init.lua"

-- The script and its arguments, as SimpleGraphic passes them.
arg = { [0] = "Launch.lua" }

local scriptPath, runtimePath, userPath = sg.Paths()
local workDir = scriptPath

-- Callbacks

local callbacks = { }
local mainObject

function SetCallback(name, func)
	callbacks[name] = func
end

function GetCallback(name)
	return callbacks[name]
end

function SetMainObject(object)
	mainObject = object
end

function __pobt_call(name, ...)
	local cb = callbacks[name]
	if cb then
		return cb(...)
	end
	if mainObject and mainObject[name] then
		return mainObject[name](mainObject, ...)
	end
end

-- Image handles

local imgMeta = { }
imgMeta.__index = imgMeta

local function checkHandle(h, method)
	if getmetatable(h) ~= imgMeta then
		error("imgHandle:" .. method .. "() must be used on an image handle", 3)
	end
end

function NewImageHandle()
	return setmetatable({ }, imgMeta)
end

local function resolve(fileName)
	if fileName:match("^%a:[/\\]") or fileName:match("^[/\\]") then
		return fileName
	end
	return fileName
end

function imgMeta:Load(fileName, ...)
	checkHandle(self, "Load")
	if type(fileName) ~= "string" then
		error("imgHandle:Load() argument 1: expected string, got " .. type(fileName), 2)
	end
	self.id, self.width, self.height, self.layers = sg.ImgLoad(resolve(fileName))
end

local function setFromArt(self, id, w, h)
	self.id, self.width, self.height, self.layers = id, w, h, 1
end

function imgMeta:LoadArtRectangle(art, x1, y1, x2, y2)
	checkHandle(self, "LoadArtRectangle")
	if art and art.id then
		local id, w, h = sg.ArtRect(art.id, x1, y1, x2, y2)
		if id then setFromArt(self, id, w, h) end
	end
end

function imgMeta:LoadArtArcBand(art, xC, yC, rMin, rMax)
	checkHandle(self, "LoadArtArcBand")
	if art and art.id then
		local id, w, h = sg.ArtArc(art.id, xC, yC, rMin, rMax)
		if id then setFromArt(self, id, w, h) end
	end
end

function imgMeta:Unload()
	self.id = nil
end

function imgMeta:IsValid()
	return self.id ~= nil
end

function imgMeta:IsLoading()
	if not self.id then
		error("imgHandle:IsLoading(): image handle has no image loaded", 2)
	end
	return false
end

function imgMeta:SetLoadingPriority(pri)
end

function imgMeta:ImageSize()
	if not self.id then
		error("imgHandle:ImageSize(): image handle has no image loaded", 2)
	end
	return self.width, self.height
end

local artMeta = { }
artMeta.__index = artMeta

function NewArtHandle(fileName)
	local id, w, h = sg.ArtLoad(fileName)
	if not id then
		return nil
	end
	return setmetatable({ id = id, width = w, height = h }, artMeta)
end

function artMeta:Size()
	return self.width, self.height
end

-- Rendering

function RenderInit(...)
end

GetScreenSize = sg.GetScreenSize

function GetScreenScale()
	return 1
end

local dpiOverride = 0
function SetDPIScaleOverridePercent(percent)
	dpiOverride = percent
end
function GetDPIScaleOverridePercent()
	return dpiOverride
end

SetClearColor = sg.SetClearColor
GetDrawLayer = sg.GetDrawLayer
GetDrawColor = sg.GetDrawColor
StripEscapes = sg.StripEscapes

function SetDrawLayer(layer, subLayer)
	if layer == nil and subLayer == nil then
		error("SetDrawLayer(): must provide subLayer if layer is nil", 2)
	end
	sg.SetDrawLayer(layer, subLayer)
end

function SetViewport(x, y, width, height)
	if x then
		sg.SetViewport(x, y, width, height)
	else
		sg.SetViewport()
	end
end

function SetDrawColor(r, g, b, a)
	if type(r) == "string" then
		sg.SetDrawColor(r)
	else
		if type(r) ~= "number" or type(g) ~= "number" or type(b) ~= "number" then
			error("Usage: SetDrawColor(red, green, blue[, alpha]) or SetDrawColor(escapeStr)", 2)
		end
		sg.SetDrawColor(r, g, b, a)
	end
end

local function imageId(h, fn)
	if h == nil then
		return false
	end
	if getmetatable(h) ~= imgMeta then
		error(fn .. "() argument 1: expected image handle or nil, got " .. type(h), 3)
	end
	if not h.id then
		error(fn .. "(): image handle has no image loaded", 3)
	end
	return h.id
end

local drawImage, drawImageQuad = sg.DrawImage, sg.DrawImageQuad

function DrawImage(h, ...)
	return drawImage(imageId(h, "DrawImage"), ...)
end

function DrawImageQuad(h, ...)
	return drawImageQuad(imageId(h, "DrawImageQuad"), ...)
end

local drawString, drawStringWidth, drawStringCursorIndex = sg.DrawString, sg.DrawStringWidth, sg.DrawStringCursorIndex

function DrawString(left, top, align, height, font, text)
	if text == nil then
		error("Usage: DrawString(left, top, align, height, font, text)", 2)
	end
	return drawString(left, top, align or "LEFT", height, font, tostring(text))
end

function DrawStringWidth(height, font, text)
	return drawStringWidth(height, font, tostring(text))
end

function DrawStringCursorIndex(height, font, text, cursorX, cursorY)
	return drawStringCursorIndex(height, font, tostring(text), cursorX, cursorY)
end

function GetAsyncCount()
	return 0
end

-- Texture objects (POB2 uses them to stack textures offline only)
Texture = { }

-- Files

local searchMeta = { }
searchMeta.__index = searchMeta

function NewFileSearch(spec, findDirectories)
	local list = sg.FileSearch(spec, findDirectories and true or false)
	if #list == 0 then
		return nil
	end
	return setmetatable({ list = list, i = 1 }, searchMeta)
end

function searchMeta:NextFile()
	self.i = self.i + 1
	return self.list[self.i] ~= nil or nil
end

function searchMeta:GetFileName()
	return self.list[self.i].name
end

function searchMeta:GetFileSize()
	return self.list[self.i].size
end

function searchMeta:GetFileModifiedTime()
	return self.list[self.i].modified
end

function GetCloudProvider(path)
	return nil
end

-- General

SetWindowTitle = sg.SetWindowTitle
GetCursorPos = sg.GetCursorPos
IsKeyDown = sg.IsKeyDown
Copy = sg.Copy
Paste = sg.Paste
Deflate = sg.Deflate
Inflate = sg.Inflate
GetTime = sg.GetTime
MakeDir = sg.MakeDir
RemoveDir = sg.RemoveDir
LaunchSubScript = sg.LaunchSubScript
AbortSubScript = sg.AbortSubScript
IsSubScriptRunning = sg.IsSubScriptRunning
SpawnProcess = sg.SpawnProcess
Restart = sg.Restart
Exit = sg.Exit
os.exit = sg.Exit

function SetCursorPos(x, y) end
function ShowCursor(doShow) end
function SetProfiling(isEnabled) end
function TakeScreenshot() end
function SetForeground() end

function OpenURL(url)
	sg.OpenURL(url)
end

function GetScriptPath()
	return scriptPath, scriptPath
end

function GetRuntimePath()
	return runtimePath, runtimePath
end

function GetUserPath()
	return userPath, userPath
end

function SetWorkDir(path)
	workDir = path
end

function GetWorkDir()
	return workDir
end

-- Modules

local function traceback(err)
	return debug.traceback(tostring(err), 2)
end

local function moduleFile(name)
	if not name:match("%.[^/\\]+$") then
		name = name .. ".lua"
	end
	return name
end

function LoadModule(name, ...)
	local file = moduleFile(name)
	sg.Step()
	local chunk, err = loadfile(file)
	if not chunk then
		error("LoadModule() error loading '" .. file .. "':\n" .. tostring(err), 2)
	end
	return chunk(...)
end

function PLoadModule(name, ...)
	local file = moduleFile(name)
	sg.Step()
	local chunk, err = loadfile(file)
	if not chunk then
		return err
	end
	local r = pack(xpcall(chunk, traceback, ...))
	if not r[1] then
		return r[2]
	end
	return nil, unpack(r, 2, r.n)
end

function PCall(func, ...)
	local r = pack(xpcall(func, traceback, ...))
	if not r[1] then
		return r[2]
	end
	return nil, unpack(r, 2, r.n)
end

-- Console

local log = sg.Log

function ConPrintf(fmt, ...)
	log(string.format(fmt, ...))
end

function ConPrintTable(tbl, noRecurse)
	local seen = { }
	local function dump(t, indent)
		for k, v in pairs(t) do
			if type(v) == "table" and not noRecurse and not seen[v] then
				seen[v] = true
				log(indent .. tostring(k) .. " = {")
				dump(v, indent .. "  ")
				log(indent .. "}")
			else
				log(indent .. tostring(k) .. " = " .. tostring(v))
			end
		end
	end
	dump(tbl, "")
end

function ConExecute(cmd) end
function ConClear() end

function print(...)
	local parts = { }
	for i = 1, select("#", ...) do
		parts[i] = tostring((select(i, ...)))
	end
	log(table.concat(parts, " "))
end

-- Text in edit boxes is what the user typed: never translate it. Their labels ("Level", "Search") and
-- placeholders are POB's: translated before the box draws.
function __pobt_hookClasses()
	local classes = common and common.classes
	if not classes then
		return
	end
	__pobt_hookEdit(classes)
	__pobt_hookGemSelect(classes)
	__pobt_hookTree(classes)
	__pobt_hookItem(classes)
end

-- A rare's name that names nothing: what tools write for a rare they had no name of ("Item"), POB's own new item's
-- ("New Item"), or its base again. POB shows it as the item's name, over its base ("物品 / 钴蓝珠宝"); the item is
-- left with no name, as POB keeps a magic or normal one, so it is called by its base alone everywhere: its tooltip,
-- its name in a list.
local placeholderTitles = { ["Item"] = true, ["New Item"] = true }
function __pobt_hookItem(classes)
	-- POB defines a class the first time one is made (getClass): this one is defined now, to be hooked before any
	if not classes.Item and type(LoadModule) == "function" then
		pcall(LoadModule, "Classes/Item")
	end
	local item = classes.Item
	if not item or rawget(item, "__pobt") or type(item.ParseRaw) ~= "function" then
		return
	end
	local parse = item.ParseRaw
	item.ParseRaw = function(self, ...)
		self.__pobtTitle = nil
		local r = parse(self, ...)
		local title, base = self.title, self.baseName
		if self.rarity == "RARE" and title and base and (placeholderTitles[title] or title == base) then
			self.title, self.__pobtTitle = nil, title
			self.name = (self.namePrefix or "") .. base:gsub(" %(.+%)", "") .. (self.nameSuffix or "")
		end
		return r
	end
	-- A rare's text names it on two lines, its name then its base: one left with no name writes the one it was read
	-- with, which reads back as the same item (left out once more).
	local build = item.BuildRaw
	item.BuildRaw = function(self, ...)
		if self.rarity ~= "RARE" or self.title or not self.baseName then
			return build(self, ...)
		end
		self.title = self.__pobtTitle or self.baseName
		local ok, raw = pcall(build, self, ...)
		self.title = nil
		if not ok then
			error(raw, 0)
		end
		return raw
	end
	-- What the item gives is told by its id and name, and so are the skills it grants, whose settings the build keeps by
	-- that: always the name it was read with, or the settings are lost when the item is read again (each save).
	local mods = item.BuildModList
	if type(mods) == "function" then
		item.BuildModList = function(self, ...)
			local title, name = self.__pobtTitle, self.name
			if not title or self.title then
				return mods(self, ...)
			end
			self.name = title .. ", " .. self.baseName:gsub(" %(.+%)", "")
			local ok, err = pcall(mods, self, ...)
			self.name = name
			if not ok then
				error(err, 0)
			end
		end
	end
	-- What an item's sockets give is scaled by the item's own "increased effect of Socketed Augment Items". POB writes
	-- those lines scaled, and reads them back by the runes named beside them; without those (an imported belt's) it
	-- scales the line written once more, so each save, copy or undo of the build made them larger. Such an item is
	-- written with its lines as they were read.
	local scale = item.ApplySocketedRuneDisplayScalars
	if type(scale) == "function" then
		local write = item.BuildRaw
		item.BuildRaw = function(self, ...)
			local named = #(self.runes or { }) > 0
			for _, name in ipairs(self.runes or { }) do
				named = named and (name == "None" or data.itemMods.Runes[name] ~= nil)
			end
			if named or not (self.runeModLines and self.runeModLines[1]) then
				return write(self, ...)
			end
			self.ApplySocketedRuneDisplayScalars = function()
				for _, line in ipairs(self.runeModLines) do
					line.displayValueScalar = nil
				end
			end
			local ok, raw = pcall(write, self, ...)
			self.ApplySocketedRuneDisplayScalars = nil
			scale(self)
			if not ok then
				error(raw, 0)
			end
			return raw
		end
	end
	rawset(item, "__pobt", true)
end

-- The classic tree on a canvas of its own: what the tree tab's PassiveTreeView draws goes between sg.TreeBegin and
-- sg.TreeEnd, which take it into the tree's coordinates, with how POB placed it (scale = min(w, h) / tree.size * zoom,
-- offset = zoomX + viewPort.x + viewPort.width / 2). The UI pans and zooms it natively, and hands the change back with
-- __pobt_treePan and __pobt_treeZoom; __pobt_treeSeq numbers the last it handed back, which TreeEnd reports. The
-- jewels' rings stand still (GetTime is 0 while the tree draws), so the tree draws the same while nothing changes.
__pobt_treeSeq = 0
local treeShown

local function mouseOverControl(host)
	if type(host) ~= "table" or type(host.GetMouseOverControl) ~= "function" then
		return false
	end
	local ok, over = pcall(host.GetMouseOverControl, host)
	return ok and over ~= nil
end

local function clampTree(view, viewPort)
	local c = view.zoom * 2 / 3
	view.zoomX = math.min(math.max(view.zoomX, -viewPort.width * c), viewPort.width * c)
	view.zoomY = math.min(math.max(view.zoomY, -viewPort.height * c), viewPort.height * c)
end

function __pobt_hookTree(classes)
	local view = classes.PassiveTreeView
	if not view or rawget(view, "__pobt") or type(view.Draw) ~= "function" then
		return
	end
	local draw = view.Draw
	view.Draw = function(self, build, viewPort, ...)
		local treeTab = type(build) == "table" and build.treeTab
		local tree = treeTab and treeTab.viewer == self and type(viewPort) == "table" and build.spec and build.spec.tree
		if not tree or type(tree.size) ~= "number" or tree.size <= 0 then
			return draw(self, build, viewPort, ...)
		end
		local base = math.min(viewPort.width, viewPort.height) / tree.size
		local bg = tree.assets and (tree.assets.Background2 or tree.assets.Background1)
		sg.TreeBegin(base, bg and bg.handle and bg.handle.id or -1)
		local getTime = GetTime
		GetTime = function() return 0 end
		local r = pack(pcall(draw, self, build, viewPort, ...))
		GetTime = getTime
		treeShown = { view = self, viewPort = viewPort }
		local zoom, zoomX, zoomY = self.zoom or 1, self.zoomX or 0, self.zoomY or 0
		local free = not (main and main.popups and main.popups[1]) and not mouseOverControl(treeTab) and not mouseOverControl(build)
		sg.TreeEnd(base * zoom, zoomX + viewPort.x + viewPort.width / 2, zoomY + viewPort.y + viewPort.height / 2,
			viewPort.x, viewPort.y, viewPort.width, viewPort.height, self.zoomLevel or 0, zoomX, zoomY, __pobt_treeSeq, free)
		if not r[1] then
			error(r[2], 0)
		end
		return unpack(r, 2, r.n)
	end
	view.__pobt = true
end

-- A drag the UI made natively: the tree's pan by dx, dy, clamped as POB clamps it; no drag of POB's own goes on.
function __pobt_treePan(dx, dy, seq)
	__pobt_treeSeq = seq or __pobt_treeSeq
	local shown = treeShown
	if not shown then
		return
	end
	local view = shown.view
	view.zoomX = (view.zoomX or 0) + dx
	view.zoomY = (view.zoomY or 0) + dy
	clampTree(view, shown.viewPort)
	view.dragX, view.dragY, view.dragging = nil, nil, false
end

-- The wheel the UI turned natively: the tree's zoom to level, about the point x, y, as POB's wheel zooms it.
function __pobt_treeZoom(level, x, y, seq)
	__pobt_treeSeq = seq or __pobt_treeSeq
	local shown = treeShown
	if not shown then
		return
	end
	local view = shown.view
	local getCursorPos = GetCursorPos
	GetCursorPos = function() return x, y end
	local ok, err = pcall(view.Zoom, view, level - view.zoomLevel, shown.viewPort)
	GetCursorPos = getCursorPos
	if not ok then
		error(err, 0)
	end
	clampTree(view, shown.viewPort)
end

function __pobt_hookEdit(classes)
	if not classes.EditControl or rawget(classes.EditControl, "__pobt") or type(classes.EditControl.Draw) ~= "function" then
		return
	end
	local edit = classes.EditControl
	local draw = edit.Draw
	edit.Draw = function(self, ...)
		local prompt, placeholder = self.prompt, self.placeholder
		if type(prompt) == "string" then
			self.prompt = sg.Translate(prompt)
		end
		if type(placeholder) == "string" then
			self.placeholder = sg.Translate(placeholder)
		end
		-- A gem's name, which POB keeps in English, shown translated until the box is focused to edit it.
		local buf = self.buf
		-- A gem box draws through its parent proxy (self.EditControl:Draw), which reads the parent's class name.
		local object = rawget(self, "_object") or self
		local gem = object._className == "GemSelectControl" and not self.hasFocus and type(buf) == "string"
		if gem then
			self.buf = sg.Translate(buf)
		end
		sg.SetRawText(true)
		-- The focused box from its caret on: where text typed with an input method goes, and its candidates show.
		if self.hasFocus and self.GetPos and self.GetSize then
			local x, y = self:GetPos()
			local w, h = self:GetSize()
			local textHeight = self.lineHeight or (h - 4)
			local caretX = x + 2
			if self.prompt then
				caretX = caretX + DrawStringWidth(textHeight, self.font, self.prompt) + textHeight / 2
			end
			local pre = type(self.buf) == "string" and self.buf:sub(1, (self.caret or 1) - 1):match("[^\n]*$") or ""
			local scroll = self.controls and self.controls.scrollBarH and self.controls.scrollBarH.offset or 0
			caretX = math.min(math.max(caretX + DrawStringWidth(textHeight, self.font, pre) - scroll, x), x + w - 1)
			sg.SetTextInput(caretX, y, x + w - caretX, h)
		end
		local r = pack(pcall(draw, self, ...))
		sg.SetRawText(false)
		self.prompt, self.placeholder = prompt, placeholder
		if gem then
			self.buf = buf
		end
		if not r[1] then
			error(r[2], 0)
		end
		return unpack(r, 2, r.n)
	end
	-- POB deletes a byte at a time: Backspace and Delete take the whole of a character UTF-8 writes in several.
	local keyDown = edit.OnKeyDown
	edit.OnKeyDown = function(self, key, ...)
		local buf, caret = self.buf, self.caret
		if (key == "BACK" or key == "DELETE") and type(buf) == "string" and caret
			and not (self.sel and self.sel ~= caret) and not IsKeyDown("CTRL") then
			if key == "BACK" and caret > 1 then
				local start = caret - 1
				while start > 1 and buf:byte(start) >= 0x80 and buf:byte(start) < 0xC0 do
					start = start - 1
				end
				if start < caret - 1 then
					self.sel = start
				end
			elseif key == "DELETE" and caret <= #buf then
				local stop = caret + 1
				while stop <= #buf and buf:byte(stop) >= 0x80 and buf:byte(stop) < 0xC0 do
					stop = stop + 1
				end
				if stop > caret + 1 then
					self.sel = stop
				end
			end
		end
		return keyDown(self, key, ...)
	end
	-- A box that takes letters takes only English ones (POB's default filter, a gem box's): it takes the
	-- characters of other scripts too, to name things and search gems by their translated names. Boxes for
	-- numbers keep their filters.
	local function lettersAndScripts(self, f, ...)
		local filter = self.filterPattern
		if type(filter) == "string" and filter:sub(1, 2) == "[^" and (filter:find("%%a") or filter:find("%%w")) then
			self.filterPattern = "[^\128-\255" .. filter:sub(3)
		end
		local r = pack(pcall(f, self, ...))
		self.filterPattern = filter
		if not r[1] then
			error(r[2], 0)
		end
		return unpack(r, 2, r.n)
	end
	local insert, replaceSel = edit.Insert, edit.ReplaceSel
	edit.Insert = function(self, ...)
		return lettersAndScripts(self, insert, ...)
	end
	edit.ReplaceSel = function(self, ...)
		return lettersAndScripts(self, replaceSel, ...)
	end
	edit.__pobt = true
end

function __pobt_hookGemSelect(classes)
	-- A search in another script matches the gems' translated names: they stand in for the English while POB
	-- builds its list.
	local gemSelect = classes.GemSelectControl
	-- A class reads what its parents have (POB's newClass copies it in): the edit box's mark is not the gem box's.
	if gemSelect and type(gemSelect.BuildList) == "function" and not rawget(gemSelect, "__pobt") then
		local buildList = gemSelect.BuildList
		gemSelect.BuildList = function(self, buf, ...)
			if type(buf) ~= "string" or not buf:find("[\128-\255]") or type(self.gems) ~= "table" then
				return buildList(self, buf, ...)
			end
			local names = { }
			for _, gem in pairs(self.gems) do
				if type(gem) == "table" and type(gem.name) == "string" and names[gem] == nil then
					names[gem] = gem.name
					gem.name = sg.Translate(gem.name)
				end
			end
			local r = pack(pcall(buildList, self, buf, ...))
			for gem, name in pairs(names) do
				gem.name = name
			end
			if not r[1] then
				error(r[2], 0)
			end
			return unpack(r, 2, r.n)
		end
		-- Trying a gem in a slot calculates the build with it there, which writes on the slot's gem what the tried one
		-- would have chosen (a minion, the first of its list). POB puts back only which gem it is and its level, so the
		-- minion chosen for the gem was lost as POB sorted its drop-down's list: all the slot's gem was is put back here.
		local try = gemSelect.CalcOutputWithThisGem
		if type(try) == "function" then
			gemSelect.CalcOutputWithThisGem = function(self, ...)
				local group = self.skillsTab.displayGroup
				local gem = not self.imbuedSelect and group and group.gemList[self.index]
				if not gem then
					return try(self, ...)
				end
				local was = { }
				for k, v in pairs(gem) do
					was[k] = v
				end
				local output, tried = try(self, ...)
				for k in pairs(gem) do
					if was[k] == nil then
						gem[k] = nil
					end
				end
				for k, v in pairs(was) do
					gem[k] = v
				end
				return output, tried
			end
		end
		gemSelect.__pobt = true
	end
end

-- POB's error popups also go to the log.
function __pobt_hookLaunch()
	if not launch or launch.__pobt then
		return
	end
	local show = launch.ShowErrMsg
	if type(show) == "function" then
		-- the first error since the service cleared it (service.lua): what goes wrong after it is mostly its doing
		launch.ShowErrMsg = function(self, fmt, ...)
			local msg = string.format(fmt, ...)
			__pobt_lastError = __pobt_lastError or msg
			log("POB error: " .. msg)
			return show(self, fmt, ...)
		end
	end
	local apply = launch.ApplyUpdate
	if type(apply) == "function" then
		-- an update that is not this POB's (another game's) never goes in
		launch.ApplyUpdate = function(self, mode)
			local why = sg.CheckUpdate()
			if why then
				self.updateAvailable = nil
				return self:ShowErrMsg("%s", why)
			end
			return apply(self, mode)
		end
	end
	launch.__pobt = true
end

-- POB's sanitiseText (Modules/Common.lua), which every item's text goes through, makes each byte over 127 a "?": the
-- Chinese of a Tencent rare's name ("劲风 束灵"), made of words no dictionary has, would be "??????". POBT draws
-- Chinese, so POB's keeps the characters of Chinese, Japanese and Korean (U+2E80 to U+9FFF, U+AC00 to U+D7AF,
-- U+F900 to U+FAFF, U+FF00 to U+FFEF) as they are, and does the rest as it does. It is wrapped as POB defines it.
local function keepCJK(sanitise)
	return function(text)
		if type(text) ~= "string" or not text:find("[\226-\239]") then
			return sanitise(text)
		end
		local kept = { }
		local marked = text:gsub("[\226-\239][\128-\191][\128-\191]", function(ch)
			local b1, b2, b3 = ch:byte(1, 3)
			local cp = (b1 - 224) * 4096 + (b2 - 128) * 64 + (b3 - 128)
			if (cp >= 0x2E80 and cp <= 0x9FFF) or (cp >= 0xAC00 and cp <= 0xD7AF) or (cp >= 0xF900 and cp <= 0xFAFF) or (cp >= 0xFF00 and cp <= 0xFFEF) then
				kept[#kept + 1] = ch
				return "\1" .. #kept .. "\2"
			end
		end)
		local out = sanitise(marked)
		return type(out) == "string" and (out:gsub("\1(%d+)\2", function(i) return kept[tonumber(i)] end)) or out
	end
end
setmetatable(_G, {
	__newindex = function(t, k, v)
		if k == "sanitiseText" and type(v) == "function" then
			v = keepCJK(v)
		end
		rawset(t, k, v)
	end,
})
