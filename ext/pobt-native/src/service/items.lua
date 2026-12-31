-- The items page's operations ("items.<op>"), on the build POB holds. `s` is service.lua's shared table: s.build(),
-- s.control(c), s.act(c, value), s.at(path), s.json.
--
-- Everything is POB's Items tab (Classes/ItemsTab.lua, ItemSlotControl.lua): its item sets, its slot drop-downs and
-- flask check boxes (changed through s.act, so POB's own handlers run), its item list, and its item tooltip
-- (ItemsTab:AddItemTooltip, stat comparisons included), read line by line with POB's colour codes.
return function(s)
	local ops = { }

	local function tab()
		return assert(s.build().itemsTab, "Path of Building has no Items tab open")
	end

	-- ItemsTab:Draw fills the set drop-down's list each frame; with no window, do as it does before reading or acting.
	local function fillSetSelect(t)
		local list = { }
		for index, itemSetId in ipairs(t.itemSetOrderList) do
			list[#list + 1] = t.itemSets[itemSetId].title or "Default"
			if itemSetId == t.activeItemSetId then
				t.controls.setSelect.selIndex = index
			end
		end
		t.controls.setSelect:SetList(list)
	end

	local function itemInfo(item)
		return {
			id = item.id,
			name = item.name or item.title or "",
			title = item.title,
			base = item.baseName,
			rarity = item.rarity,
			type = item.type,
		}
	end

	-- PoE2: what is set in `item`'s sockets, one after another: each one's name and what it gives in this item (POB's
	-- `Item:UpdateRunes`: by the item's kind, its own type, or as a type of soul core the item takes); what it gives only
	-- when bonded apart. Nil for an item with none.
	local function augmentsOf(item)
		local mods = data.itemMods and data.itemMods.Runes
		if not mods or not item.runes or not item.GetSocketedAugmentTypes then
			return nil
		end
		local kind, own = item:GetSocketedAugmentTypes()
		local list = { }
		for i = 1, item.itemSocketCount or 0 do
			local name = item.runes[i]
			local rune = type(name) == "string" and name ~= "None" and mods[name]
			if rune then
				local out = { name = name, lines = { }, bonded = { } }
				local function take(mod)
					for _, line in ipairs(mod or { }) do
						out.lines[#out.lines + 1] = line
					end
					for _, line in ipairs(mod and mod.bonded or { }) do
						out.bonded[#out.bonded + 1] = line
					end
				end
				take(rune[kind])
				if own ~= kind then
					take(rune[own])
				end
				for other in pairs(item.socketedSoulCoreTypes or { }) do
					if other ~= kind and other ~= own and rune[other] and rune[other].type == "SoulCore" then
						take(rune[other])
					end
				end
				list[#list + 1] = out
			end
		end
		return list[1] and list or nil
	end

	-- A new item from its text. PoE1's older POB reads it in new() itself, today's in :Item().
	local function makeItem(raw)
		if common.classes.Item and rawget(common.classes.Item, "Item") then
			return new("Item"):Item(raw)
		end
		return new("Item", raw)
	end

	-- What POB does after each change of the slots or the items: their drop-downs again, one undo state, a calculation.
	local function changed(t)
		t:PopulateSlots()
		t:AddUndoState()
		t.build.buildFlag = true
	end

	local function fitsSlot(t, item, slotName)
		local ok, fits = pcall(t.IsItemValidForSlot, t, item, slotName)
		return ok and fits and true or false
	end

	-- The slots shown that take `item`.
	local function fitting(t, item)
		local fits = { }
		for _, slot in ipairs(t.orderedSlots) do
			if slot:IsShown() and fitsSlot(t, item, slot.slotName) then
				fits[#fits + 1] = { name = slot.slotName, label = slot.label }
			end
		end
		return fits
	end

	-- A tooltip as POB fills it, read as lines: `{ text, size }`, or `{ sep = true }` for a rule. POB wraps lines to the
	-- tooltip's width as it adds them; the screens wrap for themselves (and translate whole lines), so the width POB
	-- sets is ignored here.
	local function tooltipLines(fill)
		local tip = s.tooltip()
		local view = setmetatable({ }, {
			__index = tip,
			__newindex = function(_, k, v)
				if k ~= "maxWidth" then
					tip[k] = v
				end
			end,
		})
		fill(view)
		local lines = { }
		for _, line in ipairs(tip.lines) do
			if line.text then
				lines[#lines + 1] = { text = line.text, size = line.size }
			else
				lines[#lines + 1] = { sep = true }
			end
		end
		return lines
	end

	-- The slots POB shows for the active set, in its order: weapons of the weapon set in use, abyssal sockets of what
	-- has them, the slots the tree or ascendancy adds, and the tree's allocated jewel sockets.
	local function slotList(t)
		t:UpdateSockets()
		local slots = { }
		for _, slot in ipairs(t.orderedSlots) do
			if slot:IsShown() then
				local c = s.control(slot)
				slots[#slots + 1] = {
					name = slot.slotName,
					label = slot.label,
					itemId = slot.selItemId or 0,
					flask = slot.controls.activate ~= nil,
					active = slot.active and true or false,
					jewel = slot.nodeId ~= nil,
					parent = slot.parentSlot and slot.parentSlot.slotName or nil,
					-- the drop-down's items: their names (POB's colour codes) and the item ids behind them, "None" first
					choices = c.items,
					ids = slot.items,
					sel = c.sel,
					enabled = c.enabled,
				}
			end
		end
		return slots
	end

	-- The weapon set in use: PoE2's POB from 0.25 numbers it (`weaponSet`, 1 to 3), older ones flag the second.
	local function weaponSetOf(t)
		local set = t.activeItemSet
		return set and (tonumber(set.weaponSet) or set.useSecondWeaponSet and 2) or 1
	end
	s.weaponSetOf = weaponSetOf

	-- What is set in the sockets of `item`, worn in `slotName`. PoE1: each socket's colour, whether it is linked with the
	-- one before it, and the gem POB's socket groups of that slot put there (POB keeps a group's slot, not its sockets:
	-- a group goes into the links that hold most of it, a gem into a socket of its colour first). PoE2: each socket's
	-- rune. Nil for an item without sockets.
	local GEM_COLOR = { "R", "G", "B" }
	function s.socketsOf(b, slotName, item)
		if not item then
			return nil
		end
		local sockets = item.sockets or { }
		if not (sockets[1] and sockets[1].color) then
			local out = { }
			for i = 1, item.itemSocketCount or 0 do
				local rune = item.runes and item.runes[i]
				rune = type(rune) == "table" and rune.name or rune
				out[i] = { rune = type(rune) == "string" and rune ~= "None" and rune or nil }
				out[i].index = i
			end
			return out[1] and out or nil
		end
		local out = { }
		for i, socket in ipairs(sockets) do
			local before = sockets[i - 1]
			out[i] = { index = i, color = socket.color, linked = before and before.group == socket.group and socket.color ~= "A" and before.color ~= "A" or nil }
		end
		local function free(i, link)
			return not out[i].gem and sockets[i].color ~= "A" and (link == nil or sockets[i].group == link)
		end
		for g, group in ipairs(b.skillsTab and b.skillsTab.socketGroupList or { }) do
			if group.slot == slotName and not group.source then
				local room, best = { }, nil
				for i, socket in ipairs(sockets) do
					if free(i) then
						room[socket.group] = (room[socket.group] or 0) + 1
						if not best or math.min(room[socket.group], #group.gemList) > math.min(room[best], #group.gemList) then
							best = socket.group
						end
					end
				end
				local later = { }
				local function place(gem, j, i)
					local effect = gem.grantedEffect or (gem.gemData and gem.gemData.grantedEffect)
					out[i].gem = { name = (gem.gemData and gem.gemData.name) or (effect and effect.name) or gem.nameSpec or "", art = gem.gemData and gem.gemData.gameId or nil,
						group = g, index = j, off = (gem.enabled == false or not group.enabled) or nil }
				end
				for j, gem in ipairs(group.gemList) do
					local effect = gem.grantedEffect or (gem.gemData and gem.gemData.grantedEffect)
					local color = effect and GEM_COLOR[effect.color]
					local at
					for i, socket in ipairs(sockets) do
						if not at and best and free(i, best) and (socket.color == color or socket.color == "W" or not color) then
							at = i
						end
					end
					if at then
						place(gem, j, at)
					else
						later[#later + 1] = { gem, j }
					end
				end
				for _, left in ipairs(later) do
					local at
					for i in ipairs(sockets) do
						if not at and best and free(i, best) then
							at = i
						end
					end
					for i in ipairs(sockets) do
						if not at and free(i) then
							at = i
						end
					end
					if at then
						place(left[1], left[2], at)
					end
				end
			end
		end
		return out
	end

	-- How many weapon sets the build can use: PoE2's POB from 0.25 gives a third with "Gain an additional Weapon Set",
	-- or while weapons are in it (a build imported with them, the modifier not yet on its gear).
	local function weaponSetCount(t)
		local count = t.GetWeaponSetCount and t:GetWeaponSetCount() or 2
		if count < 3 and t.controls.weaponSwap3 then
			for _, name in ipairs({ "Weapon 1 Set 3", "Weapon 2 Set 3" }) do
				local slot = t.slots[name]
				if slot and t.items[slot.selItemId or 0] then
					return 3
				end
			end
		end
		return count
	end
	s.weaponSetCount = weaponSetCount

	-- The slot EquipItemInSet would fill with `item` in the active set, if POB has that slot (jewels have none: they go
	-- in a socket of the tree).
	local function primarySlot(t, item)
		if not item.base then
			return nil
		end
		local ok, name = pcall(item.GetPrimarySlot, item)
		if not ok or not name or not t.slots[name] then
			return nil
		end
		local set = weaponSetOf(t)
		if t.slots[name].weaponSet == 1 and set > 1 then
			name = weaponSetSlotName and weaponSetSlotName(name, set) or name .. " Swap"
		end
		return t.slots[name] and name or nil
	end

	-- The Items tab as the page shows it: sets, slots, every item of the build.
	function ops.read()
		local t = tab()
		fillSetSelect(t)
		local items = { }
		for _, id in ipairs(t.itemOrderList) do
			local item = t.items[id]
			if item then
				local info = itemInfo(item)
				-- the slot POB's "equip" puts it in (EquipItemInSet: its primary slot, the swap one in the second weapon set)
				info.equipSlot = primarySlot(t, item)
				-- where it is in use in any item set: `used`, and the other set's name when it is not in this one
				local slot, set = t:GetEquippedSlotForItem(item)
				info.used = slot ~= nil
				info.usedIn = set and (set.title or "Default") or nil
				info.level = item.requirements and item.requirements.level or nil
				info.corrupted = item.corrupted and true or nil
				items[#items + 1] = info
			end
		end
		local slots = slotList(t)
		for _, slot in ipairs(slots) do
			slot.sockets = s.socketsOf(t.build, slot.name, t.items[slot.itemId or 0])
		end
		return {
			sets = s.control(t.controls.setSelect),
			-- the weapon set in use (POB's "Weapon Set: I / II / III" buttons), and how many there are
			weaponSet = weaponSetOf(t),
			weaponSets = weaponSetCount(t),
			slots = slots,
			items = items,
		}
	end

	-- Picks the active item set by its 1-based place in POB's list, through POB's drop-down.
	function ops.setActiveSet(a)
		local t = tab()
		fillSetSelect(t)
		s.act(t.controls.setSelect, a.index)
		return { }
	end

	-- Uses weapon set `{ set }` (1 to 3), through POB's "Weapon Set: I / II / III" buttons (their handlers also move
	-- the main skill to a skill of that set).
	function ops.setWeaponSet(a)
		local t = tab()
		local set = tonumber(a.set) or 1
		assert(set >= 1 and set <= weaponSetCount(t), "the build has no weapon set " .. tostring(a.set))
		local button = assert(t.controls["weaponSwap" .. set], "Path of Building has no weapon set " .. set)
		button.onClick()
		return { }
	end

	-- Equips item `{ id }` as POB does when it is double-clicked in the item list (ItemsTab:EquipItemInSet, in the
	-- active set).
	function ops.equipItem(a)
		local t = tab()
		local item = assert(t.items[tonumber(a.id)], "no such item")
		assert(primarySlot(t, item), "Path of Building has no slot to equip this item in")
		t:EquipItemInSet(item, t.activeItemSetId)
		return { }
	end

	-- The stat comparisons POB adds while `fill` fills a tooltip (Build:AddStatComparesToTooltip), apart from its lines:
	-- each `{ header, rows }`, `header` POB's lines above them ("Equipping this item in … will give you:", "(replacing
	-- …)"), a row `{ value, label, pc, good }` (CompareStatList's: the signed difference as POB formats it, the stat's
	-- label, the change in percent where POB gives one, whether it is better) or `{ group }` (a minion's and the
	-- player's headings). The tooltip's lines come back without them.
	local function splitCompares(fill)
		local b = s.build()
		local compares = { }
		local own = rawget(b, "AddStatComparesToTooltip")
		local add = b.AddStatComparesToTooltip
		local pos, neg = colorCodes.POSITIVE, colorCodes.NEGATIVE
		b.AddStatComparesToTooltip = function(self, tooltip, baseOutput, compareOutput, header, nodeCount)
			local texts = { }
			local probe = {
				AddLine = function(_, _, text)
					texts[#texts + 1] = text or ""
				end,
				AddSeparator = function() end,
			}
			local count = add(self, probe, baseOutput, compareOutput, header, nodeCount)
			local block = { header = { }, rows = { } }
			for _, text in ipairs(texts) do
				local good
				if text:sub(1, #pos) == pos then
					good = true
				elseif text:sub(1, #neg) == neg then
					good = false
				end
				if good == nil then
					for part in (text .. "\n"):gmatch("([^\n]*)\n") do
						-- the headings within a block (a minion's stats, then the player's) after its first rows
						if #block.rows > 0 then
							block.rows[#block.rows + 1] = { group = part }
						elseif part ~= "" then
							block.header[#block.header + 1] = part
						end
					end
				else
					local body = text:sub(#(good and pos or neg) + 1):gsub(" %^8%[.*$", "")
					local value, rest = body:match("^(%S+)%s+(.*)$")
					local label, pc = (rest or body):match("^(.-) %(([%+%-][%d%.,]+%%)%)$")
					block.rows[#block.rows + 1] = { value = value or body, label = label or rest or "", pc = pc, good = good }
				end
			end
			if #block.rows > 0 then
				compares[#compares + 1] = block
			end
			return count
		end
		local ok, lines = pcall(tooltipLines, fill)
		b.AddStatComparesToTooltip = own
		if not ok then
			error(lines, 0)
		end
		return lines, compares
	end

	-- The art of an item tooltip's header (POB's Assets/itemsheader<kind>left|middle|right.png) for `rarity` (or "GEM",
	-- a gem's), as files
	-- the screens load (the host's ImgUri): `{ left, middle, right }`, nil where POB has none.
	local headerArt = { }
	local function header(rarity)
		local kind = ({ NORMAL = "white", MAGIC = "magic", RARE = "rare", UNIQUE = "unique", RELIC = "foil", GEM = "gem" })[rarity] or "white"
		if headerArt[kind] == nil then
			local uriOf = __sg and __sg.ImgUri
			local art = { }
			for _, part in ipairs({ "left", "middle", "right" }) do
				local h = NewImageHandle()
				h:Load("Assets/itemsheader" .. kind .. part .. ".png")
				local uri, w, hgt
				if uriOf and h.id then
					uri, w, hgt = uriOf(h.id, 0)
				end
				if not uri then
					art = false
					break
				end
				art[part] = { uri = uri, w = w, h = hgt }
			end
			headerArt[kind] = art
		end
		return headerArt[kind] or nil
	end

	-- The header art of `{ kind }`: an item's rarity, or "GEM" (header's).
	function ops.header(a)
		return { header = header(tostring(a.kind or ""):upper()) }
	end

	-- POB's tooltip of item `{ id }`; with `slot`, its comparison is against that slot as POB's slot drop-down shows it.
	-- The comparisons come apart (`compares`, splitCompares), with the header art of the item's rarity.
	function ops.tooltip(a)
		local t = tab()
		local item = assert(t.items[tonumber(a.id)], "no such item")
		local slot = a.slot and t.slots[a.slot] or nil
		local lines, compares = splitCompares(function(tip)
			t:AddItemTooltip(tip, item, slot)
		end)
		-- `item`: what its picture is found by
		return { lines = lines, compares = compares, header = header(item.rarity), item = itemInfo(item), augments = augmentsOf(item) }
	end

	-- What POB makes of pasted item text (ItemsTab's paste: CreateDisplayItemFromRaw, normalised): its tooltip, with
	-- what equipping it would give, and the slots it fits; `{ error }` when POB reads no item.
	function ops.parse(a)
		local t = tab()
		t:CreateDisplayItemFromRaw(tostring(a.text or ""):gsub("\r\n", "\n"), true)
		local item = t.displayItem
		if not item or not item.base then
			t:SetDisplayItem()
			return { error = "Path of Building does not recognise this item" }
		end
		return {
			item = itemInfo(item),
			fits = fitting(t, item),
			lines = tooltipLines(function(tip)
				t:AddItemTooltip(tip, item)
			end),
		}
	end

	-- Adds the item `parse` read to the build, as POB's "Save" does (AddDisplayItem: equipped in a free slot it fits);
	-- with `slot`, equipped there instead, as dropping it on that slot does (ItemSlotControl:ReceiveDrag); with
	-- `equip` false, only added.
	function ops.add(a)
		local t = tab()
		local item = assert(t.displayItem, "no item to add")
		local slot = a.slot and t.slots[a.slot] or nil
		if slot and t:IsItemValidForSlot(item, slot.slotName) then
			t:AddDisplayItem(true)
			slot:SetSelItemId(item.id)
			changed(t)
		else
			t:AddDisplayItem(a.equip == false)
		end
		return { id = item.id }
	end

	-- Drops the item `parse` read.
	function ops.cancel()
		tab():SetDisplayItem()
		return { }
	end

	-- Crafting and custom items: POB's own popups (ItemsTab:CraftItem, EditDisplayItemText), opened by the Items tab's
	-- buttons and driven through their controls, so POB makes the item; it becomes POB's display item, which "Save"
	-- (AddDisplayItem) puts in the build.

	-- The popup POB has open: its title and its controls in the order POB lays them out (top to bottom, left to
	-- right), each named: lists, edit boxes, check boxes as s.control reads them, and buttons ({ kind = "button", label,
	-- enabled }), with POB's label beside each; nil when none is open.
	--
	-- A list POB makes in its frames (the notables an item can be anointed with, its item databases) is made here by
	-- `makeList`, a slice a request: ordered by a stat, POB calculates the build once for each entry.
	local function makeList(c, before)
		local revision = c.itemsTab.build.outputRevision
		if c.listBuildFlag or c.listOutputRevision ~= revision then
			c.listBuildFlag = false
			c.listOutputRevision = revision
			c.list = { }
			c.listBuilder = coroutine.create(c.ListBuilder)
		end
		if not c.listBuilder then
			return true
		end
		local start = GetTime()
		if before then
			before()
		end
		repeat
			local ok, err = s.awayFromTree("ITEMS", function()
				return coroutine.resume(c.listBuilder, c)
			end)
			if not ok then
				c.listBuilder = nil
				error(err, 0)
			end
			if coroutine.status(c.listBuilder) == "dead" then
				c.listBuilder = nil
				return true
			end
		until GetTime() - start > 250
		return false
	end

	-- How far such a list is ("Sorting... (40%)": 40).
	local function madePercent(c)
		return tonumber(tostring(c.defaultText or ""):match("(%d+)%%")) or 0
	end

	-- A slider: its value from 0 to 1, and how many equal parts it has (an affix's tiers).
	local function isSlider(c)
		return c.SetVal ~= nil and c.knobSize ~= nil
	end
	local function sliderInfo(c)
		return { kind = "slider", value = c.val or 0, parts = c.divCount or 1, enabled = true }
	end

	local ROWS = 200
	local function popupInfo()
		local popup = main.popups[1]
		if not popup then
			return nil
		end
		local controls = { }
		for name, c in pairs(popup.controls) do
			if type(name) == "string" and not name:match("Label$") then
				local shown = not c.IsShown or c:IsShown()
				local info
				if c.onClick then
					local label = type(c.label) == "function" and c.label() or c.label
					local enabled = c.enabled == nil or (type(c.enabled) == "function" and c.enabled()) or c.enabled == true
					info = { kind = "button", label = label, enabled = enabled and true or false }
				elseif c.ListBuilder then
					-- a list of its own with a search (the notables of an anoint): its first rows, as POB orders them
					local done = makeList(c)
					info = { kind = "rows", items = { }, total = #c.list, sel = c.selValue and c.selIndex or nil, search = c.controls.search and c.controls.search.buf }
					info.sorting = not done and madePercent(c) or nil
					for i = 1, math.min(ROWS, #c.list) do
						info.items[i] = c:GetRowValue(1, i, c.list[i]) or ""
					end
					if c.controls.sort then
						info.sorts = s.control(c.controls.sort).items
						info.sort = c.controls.sort.selIndex
					end
				elseif isSlider(c) then
					info = sliderInfo(c)
					local label = popup.controls[(name:gsub("Slider", "Label"))]
					info.label = label and s.control(label).label or nil
				else
					info = s.control(c)
					if info and info.kind == "other" then
						info = nil
					end
				end
				if info then
					info.name = name
					info.shown = shown and true or false
					-- POB's label beside it ("Rarity:" for "rarity"), and whether POB has a tooltip for it (the item it
					-- would make)
					local label = popup.controls[name .. "Label"]
					info.caption = label and (type(label.label) == "function" and label.label() or label.label) or nil
					info.tip = c.tooltipFunc ~= nil
					-- where POB draws it, for the order of the fields
					local ok, x, y = pcall(c.GetPos, c)
					info.x, info.y = ok and x or 0, ok and y or 0
					controls[#controls + 1] = info
				end
			end
		end
		table.sort(controls, function(a, b)
			if a.y ~= b.y then
				return a.y < b.y
			end
			return a.x < b.x
		end)
		return { title = popup.title, controls = controls }
	end

	local function popupControl(name)
		local popup = assert(main.popups[1], "Path of Building has no window open")
		return assert(popup.controls[name], "no such control in Path of Building's window")
	end

	-- The display item (what is being crafted, pasted or edited), POB's tooltip of it, and the open popup.
	function ops.display()
		local t = tab()
		local item = t.displayItem
		local out = { popup = popupInfo() or s.json.null }
		if item and item.base then
			out.item = itemInfo(item)
			out.inBuild = (item.id and t.items[item.id]) and true or false
			out.lines = tooltipLines(function(tip)
				t:AddItemTooltip(tip, item)
			end)
		end
		return out
	end

	-- POB's "Craft item..." (a base of a type, at a rarity) and "Create custom..." (an item from its text); "edit"
	-- opens the display item's text, as POB's "Edit..." does.
	function ops.open(a)
		local t = tab()
		-- one window at a time, as POB shows them
		while main.popups[1] do
			main:ClosePopup()
		end
		if a.what == "craft" then
			t:CraftItem()
		elseif a.what == "edit" then
			assert(t.displayItem, "no item to edit")
			t:EditDisplayItemText()
		else
			t:SetDisplayItem()
			t:EditDisplayItemText()
		end
		return popupInfo()
	end

	-- Sets a control of the open popup (a list's 1-based index, an edit box's text), as the user would.
	-- A list of rows takes the row chosen (`value`), its search's text (`search`) or its order (`sort`).
	function ops.popupSet(a)
		local c = popupControl(a.name)
		if c.ListBuilder then
			if a.search then
				c.controls.search:SetText(tostring(a.search), true)
			elseif a.sort then
				s.act(c.controls.sort, a.sort)
			else
				c.selIndex = tonumber(a.value)
				c.selValue = c.list[c.selIndex]
			end
		elseif isSlider(c) then
			c:SetVal(tonumber(a.value) or 0)
		else
			s.act(c, a.value)
		end
		return popupInfo() or s.json.null
	end

	-- The open popup again, while a list of it is being made (`sorting`).
	function ops.popup()
		return popupInfo() or s.json.null
	end

	-- Presses a button of the open popup ("save", "cancel"), when POB enables it.
	function ops.popupPress(a)
		local c = popupControl(a.name)
		local enabled = c.enabled == nil or (type(c.enabled) == "function" and c.enabled()) or c.enabled == true
		assert(enabled, "Path of Building does not allow that yet")
		c.onClick()
		return { popup = popupInfo() or s.json.null }
	end

	-- POB's tooltip of the open popup's control `name`: a list's entry `index` (the craft window's base, as POB shows
	-- the item it would make), or a button's (the text window's "Create": the item, or why it is not one).
	function ops.popupTip(a)
		local c = popupControl(a.name)
		assert(c.tooltipFunc, "no tooltip")
		return { lines = tooltipLines(function(tip)
			if a.index then
				local index = tonumber(a.index)
				c.tooltipFunc(tip, "HOVER", index, c.list[index])
			else
				c.tooltipFunc(tip)
			end
		end) }
	end

	-- Closes the open popup without its action (POB's "Cancel").
	function ops.popupClose()
		if main.popups[1] then
			main:ClosePopup()
		end
		return { }
	end

	-- Puts the display item in the build, as POB's "Save" / "Add to build" does (AddDisplayItem, equipped in a free
	-- slot it fits).
	function ops.saveDisplay()
		local t = tab()
		assert(t.displayItem, "no item to save")
		local item = t.displayItem
		t:AddDisplayItem()
		return { id = item.id }
	end

	-- Moving items between slots, and keeping the build's list.

	-- Puts item `{ id }` in slot `to`, as dropping it there does (ItemSlotControl:ReceiveDrag). `from`: the slot it was
	-- dragged out of, which takes what was in `to` when it can (a swap), else is left empty. `copy`: a copy of the item
	-- is made for `to`, and `from` stays as it is.
	function ops.move(a)
		local t = tab()
		local item = assert(t.items[tonumber(a.id)], "no such item")
		local to = assert(t.slots[a.to], "no such slot")
		assert(fitsSlot(t, item, a.to), "Path of Building does not take this item in that slot")
		local displaced = to.selItemId or 0
		if a.copy then
			item = makeItem(item:BuildRaw())
			t:AddItem(item, true)
		end
		to:SetSelItemId(item.id)
		local from = not a.copy and a.from and a.from ~= a.to and t.slots[a.from]
		if from then
			local other = t.items[displaced]
			from:SetSelItemId(other and fitsSlot(t, other, a.from) and displaced or 0)
		end
		changed(t)
		return { id = item.id }
	end

	-- Takes off what is in `slot`; the item stays in the build.
	function ops.unequip(a)
		local t = tab()
		assert(t.slots[a.slot], "no such slot"):SetSelItemId(0)
		changed(t)
		return { }
	end

	-- A copy of item `{ id }`, after it in the list, not equipped (POB's copy and paste of a list's item).
	function ops.duplicate(a)
		local t = tab()
		local item = assert(t.items[tonumber(a.id)], "no such item")
		local index
		for i, id in ipairs(t.itemOrderList) do
			if id == item.id then
				index = i + 1
			end
		end
		local copy = makeItem(item:BuildRaw())
		t:AddItem(copy, true, index)
		changed(t)
		return { id = copy.id }
	end

	-- Deletes item `{ id }` from the build, out of every set and tree that has it (ItemsTab:DeleteItem).
	function ops.delete(a)
		local t = tab()
		t:DeleteItem(assert(t.items[tonumber(a.id)], "no such item"))
		t.build.buildFlag = true
		return { }
	end

	-- POB's "Del Unused": every item no set or tree uses; how many went.
	function ops.deleteUnused()
		local t = tab()
		local before = #t.itemOrderList
		t.controls.itemList.controls.deleteUnused.onClick()
		return { count = before - #t.itemOrderList }
	end

	-- POB's "Sort": by slot, the equipped first.
	function ops.sortItems()
		tab():SortItemList()
		return { }
	end

	-- The item sets, through POB's own service of them (ItemSetService): what its "Manage Item Sets" window does.
	-- `{ what = "new" | "copy" | "rename" | "delete", index (1-based), title }`; a new set and a copy become the active one.
	function ops.manageSet(a)
		local t = tab()
		local sets = new("ItemSetService"):ItemSetService(t)
		local index = tonumber(a.index)
		local id = index and t.itemSetOrderList[index]
		if a.what == "new" then
			sets:NewItemSet(a.title)
			return { }
		end
		assert(id, "no such item set")
		if a.what == "copy" then
			sets:CopyItemSet(id, a.title)
		elseif a.what == "rename" then
			sets:RenameItemSet(id, a.title)
		elseif a.what == "delete" then
			assert(#t.itemSetOrderList > 1, "a build keeps at least one item set")
			sets:DeleteItemSet(id, index)
		else
			error("no such change of an item set")
		end
		return { }
	end

	-- POB's item databases: every unique, and the templates of rare items. The lists, their filters, search and order
	-- are POB's own (ItemDBControl), an item known here by a number of its own.
	local dbItems, dbNumbers = { }, setmetatable({ }, { __mode = "k" })
	local function dbNumber(item)
		if not dbNumbers[item] then
			dbItems[#dbItems + 1] = item
			dbNumbers[item] = #dbItems
		end
		return dbNumbers[item]
	end
	local function dbItem(a)
		return assert(dbItems[tonumber(a.id)], "no such item")
	end
	local function dbInfo(item)
		local info = itemInfo(item)
		info.id = dbNumber(item)
		info.level = item.requirements and item.requirements.level or nil
		return info
	end
	local function finite(v)
		return type(v) == "number" and v == v and v < math.huge and v > -math.huge
	end

	-- What POB's drop-downs of a database offer.
	function ops.dbFilters(a)
		local ctl = tab().controls[a.kind == "RARE" and "rareDB" or "uniqueDB"]
		-- (reading the list has POB read the whole database first)
		if ctl.db.list and not ctl.leaguesAndTypesLoaded then
			ctl:LoadLeaguesAndTypes()
		end
		local out = { }
		for _, name in ipairs({ "slot", "type", "league", "requirement", "obtainable", "searchMode" }) do
			local c = ctl.controls[name]
			out[name] = c and s.control(c).items or nil
		end
		if ctl.controls.sort then
			out.sort = { }
			for i, v in ipairs(ctl.controls.sort.list) do
				out.sort[i] = { label = v.label, mode = v.sortMode }
			end
		end
		return out
	end

	-- The items of database `kind` ("UNIQUE", "RARE") through its filters: `search`, `searchMode`, `slot`, `type`,
	-- `league`, `requirement`, `obtainable` (1-based places in POB's drop-downs), `sort` (POB's sort mode), and `fits`, a
	-- slot of the build that must take the item. Answers `count` of them from `from`, and their `total`. Ordered by what
	-- each does for the build, POB calculates the build with each: `{ sorting = percent }` until done, to be asked again;
	-- `gain` is then the stat with the item less the stat now.
	function ops.db(a)
		local t = tab()
		local ctl = t.controls[a.kind == "RARE" and "rareDB" or "uniqueDB"]
		if ctl.db.list and not ctl.leaguesAndTypesLoaded then
			ctl:LoadLeaguesAndTypes()
		end
		local key = { a.search or "", a.sort or "NAME", a.fits or "" }
		local filters = { "searchMode", "slot", "type", "league", "requirement", "obtainable" }
		for _, name in ipairs(filters) do
			key[#key + 1] = tostring(a[name] or 1)
		end
		key = table.concat(key, "\n")
		if ctl.__pobtKey ~= key then
			ctl.__pobtKey = key
			ctl.controls.search.buf = tostring(a.search or "")
			for _, name in ipairs(filters) do
				local c = ctl.controls[name]
				if c then
					c.selIndex = math.max(1, math.min(#c.list, tonumber(a[name]) or 1))
				end
			end
			if ctl.controls.sort then
				ctl:SetSortMode(a.sort or "NAME")
			end
			ctl.listBuildFlag = true
		end
		-- the slot's own rule, in POB's filter while the list is first gone through
		local matches = ctl.DoesItemMatchFilters
		local ok, done = pcall(makeList, ctl, a.fits and function()
			ctl.DoesItemMatchFilters = function(self, item)
				return fitsSlot(t, item, a.fits) and matches(self, item)
			end
		end)
		ctl.DoesItemMatchFilters = nil
		assert(ok, done)
		if not done then
			return { sorting = madePercent(ctl) }
		end
		local detail = ctl.sortDetail
		local now
		if detail and detail.stat then
			if not ctl.__pobtNow or ctl.__pobtNow.revision ~= t.build.outputRevision or ctl.__pobtNow.stat ~= detail.stat then
				local base = s.awayFromTree("ITEMS", function()
					return t.build.calcsTab:GetMiscCalculator(t.build)({ }, detail.stat == "FullDPS")
				end)
				local read, value = pcall(data.powerStatList.GetFromOutput, base, detail)
				ctl.__pobtNow = { revision = t.build.outputRevision, stat = detail.stat, value = read and value or nil }
			end
			now = ctl.__pobtNow.value
		end
		local from, count = tonumber(a.from) or 0, tonumber(a.count) or 100
		local rows = { }
		for i = from + 1, math.min(#ctl.list, from + count) do
			local item = ctl.list[i]
			local info = dbInfo(item)
			if finite(now) and finite(item.measuredPower) then
				info.gain = item.measuredPower - now
			end
			local fits = { }
			for _, slot in ipairs(fitting(t, item)) do
				fits[#fits + 1] = slot.name
			end
			info.fits = fits
			rows[#rows + 1] = info
		end
		return { total = #ctl.list, rows = rows }
	end

	-- POB's tooltip of a database's item `{ id }`, what equipping it would give apart (as `tooltip`).
	function ops.dbTooltip(a)
		local t = tab()
		local item = dbItem(a)
		local lines, compares = splitCompares(function(tip)
			t:AddItemTooltip(tip, item, a.slot and t.slots[a.slot] or nil, true)
		end)
		return { lines = lines, compares = compares, header = header(item.rarity), item = dbInfo(item) }
	end

	-- Adds a database's item `{ id }` to the build, as dragging it out of POB's list does; `slot`: equipped there;
	-- `equip`: in the first empty slot it fits, else where POB's "equip" puts it.
	function ops.dbAdd(a)
		local t = tab()
		local item = makeItem(dbItem(a).raw)
		item:NormaliseQuality()
		local slot = a.slot and t.slots[a.slot] or nil
		assert(not slot or fitsSlot(t, item, a.slot), "Path of Building does not take this item in that slot")
		t:AddItem(item, slot ~= nil or not a.equip)
		if t.AddForbiddenJewelCounterpart then
			t:AddForbiddenJewelCounterpart(item)
		end
		if slot then
			slot:SetSelItemId(item.id)
		elseif a.equip and not t:GetEquippedSlotForItem(item) then
			local name = primarySlot(t, item)
			if name then
				t.slots[name]:SetSelItemId(item.id)
			end
		end
		changed(t)
		return { id = item.id }
	end

	-- Editing. POB edits its display item, a copy of the build's item, with its Items tab's controls; nothing changes in
	-- the build until it is saved (`saveDisplay`, `add`), one step of its history. The page shows those controls, by
	-- POB's names of them, and sets them through POB's own handlers.

	-- the drop-downs, boxes and sliders, in the order the page has them
	local FIELDS = {
		"displayItemVersion", "displayItemBaseVariant", "displayItemVariant", "displayItemAltVariant", "displayItemAltVariant2",
		"displayItemAltVariant3", "displayItemAltVariant4", "displayItemAltVariant5", "displayItemQualityEdit", "displayItemCatalyst",
		"displayItemCatalystQualityEdit", "displayItemInfluence", "displayItemInfluence2",
	}
	-- the buttons that open one of POB's windows on the item
	local BUTTONS = {
		"displayItemEnchant", "displayItemEnchant2", "displayItemAnoint", "displayItemAnoint2", "displayItemAnoint3", "displayItemAnoint4",
		"displayItemCorrupt", "displayItemAddImplicit", "displayItemAddCustom", "displayItemAddCrucible",
	}

	-- The item being edited, and every control of it; null with none.
	local function editor(t)
		local item = t.displayItem
		if not item or not item.base then
			return s.json.null
		end
		local c = t.controls
		local out = { item = itemInfo(item), inBuild = item.id and t.items[item.id] and true or false, fields = { }, affixes = { }, sockets = { }, runes = { },
			ranges = { }, custom = { }, buttons = { }, crafted = item.crafted and true or false, level = item.itemLevel, corrupted = item.corrupted and true or false }

		local function field(name)
			local info = c[name] and s.control(c[name])
			if info and info.shown then
				if isSlider(c[name]) then
					info = sliderInfo(c[name])
				end
				info.name = name
				out.fields[#out.fields + 1] = info
			end
		end
		for _, name in ipairs(FIELDS) do
			field(name)
		end
		if item.crafted and item.clusterJewel then
			field("displayItemClusterJewelSkill")
			field("displayItemClusterJewelNodeCount")
		end

		if item.crafted then
			if not item.clusterJewel and c.craftingSorting then
				out.sorting = s.control(c.craftingSorting)
			end
			for i = 1, item.affixLimit or 0 do
				local drop = c["displayItemAffix" .. i]
				if drop and drop.outputTable then
					local row = { name = "displayItemAffix" .. i, suffix = drop.outputTable == "suffixes", items = s.control(drop).items, sel = drop.selIndex, rolls = { } }
					local slider = drop.slider
					if slider and slider.shown == true then
						row.slider = sliderInfo(slider)
						row.slider.name = "displayItemAffixRange" .. i
						-- what POB's hint of the slider says: the modifier as it rolls, then its tier and range
						local ok, lines = pcall(tooltipLines, function(tip)
							slider.tooltipFunc(tip, slider.val)
						end)
						row.lines = ok and lines or nil
						for k = 2, drop.rollCount or 1 do
							local roll = drop.rollSliders and drop.rollSliders[k]
							if roll then
								row.rolls[#row.rolls + 1] = { name = "displayItemAffixRoll" .. i .. "_" .. k, value = roll.val or 0 }
							end
						end
					end
					out.affixes[#out.affixes + 1] = row
				end
			end
		end

		-- PoE1's sockets: a colour each, linked to the next or not
		if (item.selectableSocketCount or 0) > 0 and c.displayItemSocket1 then
			for i, socket in ipairs(item.sockets) do
				local drop = c["displayItemSocket" .. i]
				if drop and socket.color ~= "A" and i <= item.selectableSocketCount then
					local info = s.control(drop)
					local after = item.sockets[i + 1]
					out.sockets[#out.sockets + 1] = { name = "displayItemSocket" .. i, color = socket.color, sel = info.sel, colors = #info.items,
						link = after and after.color ~= "A" and i < item.selectableSocketCount and "displayItemLink" .. i or nil, linked = after and after.group == socket.group or false }
				end
			end
			out.addSocket = s.control(c.displayItemAddSocket).shown
		end

		-- PoE2's sockets and what is in each
		local augment = c.displayItemSocketRune and s.control(c.displayItemSocketRune).shown
		if augment then
			out.socketCount = item.itemSocketCount or 0
			out.jewelSockets = c.displayItemSocketJewelEdit and (item.jewelSocketCount or 0) or nil
			for i = 1, math.min(6, out.socketCount) do
				local drop = c["displayItemRune" .. i]
				if drop and drop.list then
					out.runes[#out.runes + 1] = { name = "displayItemRune" .. i, sel = drop.selIndex }
					if not out.runeChoices then
						out.runeChoices = { }
						for k, rune in ipairs(drop.list) do
							out.runeChoices[k] = { name = rune.name, lines = rune.lines }
						end
					end
				end
			end
		end

		-- the modifiers with a range that no affix above sets: implicits, a unique's
		for i, line in ipairs(item.rangeLineList or { }) do
			if c["displayItemStackedRangeSlider" .. i] then
				local ok, text = pcall(itemLib.applyRange, line.line, line.range or 0.5, line.valueScalar or 1)
				out.ranges[#out.ranges + 1] = {
					name = line.showSlider ~= false and "displayItemStackedRangeSlider" .. i or nil,
					line = ok and text or line.line,
					value = line.range or 0.5,
					change = line.modId and line.newModId and "displayItemStackedMutatedCheckbox" .. i or nil,
					changed = line.mutated and true or false,
				}
			end
		end
		for i = 1, item.customCount or 0 do
			local label = c["displayItemCustomModifier" .. i]
			if label then
				out.custom[i] = { name = "displayItemCustomModifierRemove" .. i, line = s.control(label).label or "" }
			end
		end
		for _, name in ipairs(BUTTONS) do
			local info = c[name] and s.control(c[name])
			if info and info.shown then
				out.buttons[#out.buttons + 1] = { name = name, label = info.label }
			end
		end

		out.fits = fitting(t, item)
		out.lines, out.compares = splitCompares(function(tip)
			t:AddItemTooltip(tip, item)
		end)
		out.header = header(item.rarity)
		return out
	end

	-- Starts editing item `{ id }` of the build, as double-clicking it in POB's list does: a copy of it.
	function ops.edit(a)
		local t = tab()
		local item = assert(t.items[tonumber(a.id)], "no such item")
		local copy = makeItem(item:BuildRaw())
		copy.id = item.id
		t:SetDisplayItem(copy)
		return editor(t)
	end

	-- Starts a new item from a database's item `{ id }`, as double-clicking it there does.
	function ops.dbEdit(a)
		local t = tab()
		t:CreateDisplayItemFromRaw(dbItem(a).raw, true)
		return editor(t)
	end

	function ops.editor()
		return editor(tab())
	end

	-- Sets control `name` of the item being edited: a list's 1-based index, a box's text, a check, a slider's place from
	-- 0 to 1. "itemLevel" and "corrupted" are lines of the item itself.
	function ops.editSet(a)
		local t = tab()
		local item = assert(t.displayItem, "no item is being edited")
		if a.name == "itemLevel" or a.name == "corrupted" then
			if a.name == "itemLevel" then
				item.itemLevel = tonumber(a.value)
			else
				item.corrupted = a.value and true or nil
			end
			-- the item read again from its text, as after POB's own changes of it
			local copy = makeItem(item:BuildRaw())
			copy.id = item.id
			t:SetDisplayItem(copy)
			return editor(t)
		end
		assert(a.name == "craftingSorting" or tostring(a.name):match("^displayItem"), "no such control")
		local c = assert(t.controls[a.name], "no such control")
		if isSlider(c) then
			c:SetVal(tonumber(a.value) or 0)
		else
			s.act(c, a.value)
		end
		return editor(t)
	end

	-- Presses button `name` of the item being edited: `{ popup }`, POB's window it opened if it did, and the item then.
	function ops.editPress(a)
		local t = tab()
		assert(t.displayItem, "no item is being edited")
		assert(tostring(a.name):match("^displayItem"), "no such control")
		local c = assert(t.controls[a.name], "no such control")
		while main.popups[1] do
			main:ClosePopup()
		end
		c.onClick()
		return { popup = popupInfo() or s.json.null, editor = editor(t) }
	end

	return ops
end
