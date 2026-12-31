-- The skills page's operations ("skills.<op>"), on the build POB holds. `s` is service.lua's shared table: s.build(),
-- s.control(c), s.act(c, value), s.at(path), s.json.
--
-- Everything goes through POB's own Skills tab (Classes/SkillsTab.lua, SkillListControl.lua, GemSelectControl.lua):
-- a group is shown with SetDisplayGroup, then the tab's controls for that group act as the user would use them, so
-- POB's handlers (ProcessSocketGroup, gem level rules, undo, buildFlag) run. Groups and gems are 1-based indexes.
local gemTooltip = require("Classes.GemTooltip")

return function(s)
	local ops = { }

	local function tab()
		return s.build().skillsTab
	end

	-- The tab's lines of a Tooltip that POB filled: `{ text, size }`, a separator as `{ sep = true }`.
	local function tooltipLines(fill)
		local tip = s.tooltip()
		local ok = pcall(fill, tip)
		local out = { }
		if ok then
			for _, line in ipairs(tip.lines) do
				if line.text then
					out[#out + 1] = { text = line.text, size = line.size }
				else
					out[#out + 1] = { sep = true }
				end
			end
		end
		return out
	end

	-- Shows group `i` in the tab's detail controls, as a click on it in the list does (SkillListControl:OnSelect).
	local function display(i)
		local st = tab()
		local group = st.socketGroupList[i]
		assert(group, "no such socket group")
		local list = st.controls.groupList
		list.selIndex = i
		list.selValue = group
		if st.displayGroup ~= group then
			st:SetDisplayGroup(group)
		else
			st:UpdateGemSlots()
		end
		return st, group
	end

	local function gemSlot(st, group, gem)
		st:UpdateGemSlots()
		local slot = st.gemSlots[gem]
		assert(slot and gem <= #group.gemList + 1, "no such gem")
		return slot
	end

	-- Whether POB lets gem `j` of the shown group be changed, taken out or (one past the last) added: its own "x" button
	-- says so. PoE1's POB keeps every gem of a group an item or a passive grants; PoE2's only the granted skill, its
	-- supports being the user's.
	local function changeable(st, group, j)
		st:UpdateGemSlots()
		local slot = st.gemSlots[j]
		if not slot or not slot.delete:IsShown() then
			return false
		end
		return j > #group.gemList or slot.delete:IsEnabled() and true or false
	end

	-- After gems or groups moved: what POB works out again for the groups by itself in its own handlers (PoE1's sockets
	-- matched by colour), one undo state, and a recalculation.
	local function changed(st)
		if st.UpdateSocketGroups then
			st:UpdateSocketGroups()
		end
		if st.RebuildImbuedSupportBySlot then
			st:RebuildImbuedSupportBySlot()
		end
		st:AddUndoState()
		st.build.buildFlag = true
	end

	local function grantedEffect(gem)
		return gem.grantedEffect or (gem.gemData and gem.gemData.grantedEffect)
	end

	-- A gem's attribute ("str", "dex", "int", or "white" for none), from its granted effect's colour (1, 2, 3), so the
	-- page draws it in the theme's gem colours.
	local ATTR = { "str", "dex", "int" }
	local function attrOf(effect)
		return effect and ATTR[effect.color] or "white"
	end

	-- Gem `j`'s row of controls in the tab, as POB shows them: its numbers are the edit boxes' own text.
	local function slotControls(st, j)
		local slot = st.gemSlots[j]
		return {
			level = s.control(slot.level),
			quality = s.control(slot.quality),
			enabled = s.control(slot.enabled),
			count = s.control(slot.count),
			-- PoE2's "Not Corrupted" / "Corrupted" / "Corrupted (+1)" list
			corrupt = s.control(slot.corruptLevel),
			enableGlobal1 = s.control(slot.enableGlobal1),
			enableGlobal2 = s.control(slot.enableGlobal2),
			delete = s.control(slot.delete),
		}
	end

	local function readGem(st, gem, j)
		local effect = grantedEffect(gem)
		return {
			controls = slotControls(st, j),
			id = gem.gemData and gem.gemData.id or nil,
			-- the gem's base item (a transfigured gem's is its base gem's), which leads to its picture
			art = gem.gemData and gem.gemData.gameId or nil,
			name = (gem.gemData and gem.gemData.name) or (gem.grantedEffect and gem.grantedEffect.name) or gem.nameSpec or "",
			color = gem.color or "^8",
			attr = attrOf(effect),
			known = gem.gemData ~= nil or gem.grantedEffect ~= nil,
			enabled = gem.enabled and true or false,
			support = effect and effect.support and true or false,
			tags = gem.gemData and gem.gemData.tagString or nil,
			-- the granted skill of an item's or a passive's group stays as it is
			fixed = not changeable(st, st.displayGroup, j),
			errMsg = gem.errMsg,
			tip = gem.gemData and tooltipLines(function(tip)
				gemTooltip.AddGemTooltip(tip, st.build, gem)
			end) or nil,
		}
	end

	local function sourceName(group)
		local src = group.sourceItem or group.sourceNode
		if src then
			return src.name
		elseif group.source == "Config" then
			return "Custom Modifiers"
		end
		return group.source
	end

	-- The skill sets, the active set's socket groups and the shown group's gems (with POB's tooltips).
	-- `{ group }` shows that group first.
	function ops.read(a)
		local b = s.build()
		local st = tab()
		local shown
		if a.group and st.socketGroupList[a.group] then
			display(a.group)
		end
		for i, group in ipairs(st.socketGroupList) do
			if group == st.displayGroup then
				shown = i
			end
		end
		if not shown and st.socketGroupList[1] then
			display(1)
			shown = 1
		end
		local sets = { }
		local activeSet = 1
		for index, id in ipairs(st.skillSetOrderList) do
			local set = st.skillSets[id]
			sets[index] = set and set.title or "Default"
			if id == st.activeSkillSetId then
				activeSet = index
			end
		end
		-- PoE2's weapon sets a group is used in (its "Set 1 / 2 / 3" boxes): the sets the build has, of those the group
		-- is not turned off in (`setN == false`); none on POB without weapon sets per group
		local setCount = st.controls.set1Enabled and (b.itemsTab.GetWeaponSetCount and b.itemsTab:GetWeaponSetCount() or 2)
		local function weaponSetsOf(group)
			if not setCount then
				return nil
			end
			local list = { }
			for set = 1, setCount do
				if group["set" .. set] ~= false then
					list[#list + 1] = set
				end
			end
			return list
		end
		local groups = { }
		for i, group in ipairs(st.socketGroupList) do
			-- the group's first active skill gem, whose picture the list shows
			local active, activeArt
			local activeAttr
			-- its supports in use, listed under it
			local supports = { }
			for _, gem in ipairs(group.gemList) do
				local effect = grantedEffect(gem)
				if effect and not effect.support and not active then
					active = (gem.gemData and gem.gemData.name) or effect.name
					activeArt = gem.gemData and gem.gemData.gameId or nil
					activeAttr = attrOf(effect)
				elseif effect and effect.support and gem.enabled ~= false then
					supports[#supports + 1] = { name = (gem.gemData and gem.gemData.name) or effect.name, art = gem.gemData and gem.gemData.gameId or nil, attr = attrOf(effect) }
				end
			end
			groups[i] = {
				label = group.label or "",
				displayLabel = group.displayLabel or "",
				enabled = group.enabled and true or false,
				slotEnabled = group.slotEnabled ~= false,
				includeInFullDPS = group.includeInFullDPS and true or false,
				slot = group.slot,
				source = group.source and sourceName(group) or nil,
				activeGem = active,
				activeArt = activeArt,
				activeAttr = activeAttr,
				supports = supports,
				count = #group.gemList,
				weaponSets = weaponSetsOf(group),
			}
		end
		-- PoE1: the item each group is socketed in, with its sockets and what is in them
		local worn = { }
		if not setCount and b.itemsTab then
			for _, group in ipairs(st.socketGroupList) do
				local slot = group.slot and not group.source and b.itemsTab.slots[group.slot]
				local item = slot and b.itemsTab.items[slot.selItemId or 0]
				if item and not worn[group.slot] then
					worn[group.slot] = { name = item.name or item.title or "", title = item.title, base = item.baseName, rarity = item.rarity, sockets = s.socketsOf(b, group.slot, item) }
				end
			end
		end
		local detail
		if shown then
			local group = st.socketGroupList[shown]
			local gems = { }
			st:UpdateGemSlots()
			for j, gem in ipairs(group.gemList) do
				gems[j] = readGem(st, gem, j)
			end
			-- whether one of its skills raises minions (the minion library is of use to it)
			local minion = false
			for _, skill in ipairs(group.displaySkillList or { }) do
				if skill.minion or s.skillFlags(skill).minion then
					minion = true
				end
			end
			local c = st.controls
			-- a group with no label: POB's SetText(nil) writes "nil" in the box
			local label = s.control(c.groupLabel)
			if label and group.label == nil then
				label.text = ""
			end
			detail = {
				index = shown,
				label = label,
				slot = s.control(c.groupSlot),
				enabled = s.control(c.groupEnabled),
				includeInFullDPS = s.control(c.includeInFullDPS),
				count = s.control(c.groupCount),
				sockets = s.control(c.socketsLabel),
				optimiseSockets = s.control(c.optimiseSockets),
				sourceNote = s.control(c.sourceNote),
				imbuedLabel = s.control(c.imbuedSupportLabel),
				imbued = s.control(c.imbuedSupport),
				imbuedClear = s.control(c.imbuedSupportClear),
				-- PoE2's "Set 1:", "Set 2:", "Set 3:" boxes (the third shown with a third weapon set)
				set1 = s.control(c.set1Enabled),
				set2 = s.control(c.set2Enabled),
				set3 = s.control(c.set3Enabled),
				gems = gems,
				canAdd = changeable(st, group, #group.gemList + 1),
				minion = minion,
			}
		end
		-- The tab's "Gem Options", each with the text of the label POB draws beside it
		local c = st.controls
		local function option(name, label)
			local out = s.control(c[name])
			if label and c[label] then
				out.label = s.control(c[label]).label
			end
			return out
		end
		return {
			options = {
				sortGemsByDPS = s.control(c.sortGemsByDPS),
				sortGemsByDPSField = option("sortGemsByDPSFieldControl"),
				defaultLevel = option("defaultLevel", "defaultLevelLabel"),
				defaultQuality = option("defaultQuality", "defaultQualityLabel"),
				showSupportGemTypes = option("showSupportGemTypes", "showSupportGemTypesLabel"),
				showLegacyGems = s.control(c.showLegacyGems),
			},
			sets = sets,
			activeSet = activeSet,
			main = b.mainSocketGroup,
			weaponSetCount = setCount or s.json.null,
			groups = groups,
			worn = worn,
			detail = detail or s.json.null,
		}
	end

	-- A gem selector of group `a.group`: the imbued support's (`a.imbued`), gem `a.gem`'s, or the empty one after the
	-- group's gems; its list built as when the user opens it (OnFocusGained), with POB's filters and order.
	local function selector(a)
		local st, group = display(a.group)
		local sel
		if a.imbued then
			sel = st.controls.imbuedSupport
		else
			local at = a.gem or #group.gemList + 1
			assert(changeable(st, group, at), "this gem cannot be changed")
			sel = gemSlot(st, group, at).nameSpec
		end
		sel.dropped = true
		sel:UpdateSortCache()
		sel:BuildList("")
		sel.dropped = false
		return sel, st, group
	end

	-- The gems a gem selector offers (`{ group, imbued?, gem? }`), in its order (gems that can support the group's skills
	-- first): `{ id, name, attr, support, canSupport, tags, level }` (`level`: the character level it asks for). POB's own filters (support gem types, legacy gems, character
	-- level) apply.
	function ops.gems(a)
		local sel = selector(a)
		local out = { }
		for _, key in ipairs(sel.list) do
			local gem = sel.gems[key]
			if gem then
				local effect = gem.grantedEffect
				out[#out + 1] = {
					id = gem.id,
					art = gem.gameId,
					name = gem.name,
					attr = attrOf(effect),
					support = effect.support and true or false,
					canSupport = sel.sortCache and sel.sortCache.canSupport[key] and true or false,
					tags = gem.tagString or "",
					level = effect.levels and effect.levels[1] and effect.levels[1].levelRequirement or 1,
				}
			end
		end
		return out
	end

	-- Chooses gem `id` in a gem selector (`{ group, id, imbued?, gem? }`), as a click on it in the selector's list does
	-- (GemSelectControl:OnKeyDown LEFTBUTTON).
	local function choose(a)
		local sel = selector(a)
		local found
		for index, key in ipairs(sel.list) do
			local gem = sel.gems[key]
			if gem and gem.id == a.id then
				found = index
			end
		end
		assert(found, "Path of Building does not offer this gem here")
		sel.initialBuf = sel.buf
		sel.selIndex = found
		sel:SetText(sel.gems[sel.list[found]].name)
		sel:UpdateGem(false, true)
		return { }
	end

	-- What a group's numbers are worked out from, kept while the build's calculation stays the same (each build POB opens
	-- has its own Calcs tab, its revisions counted from 1 again).
	local kept = { }
	local function keptFor(key)
		local b = s.build()
		if kept.calcsTab ~= b.calcsTab or kept.revision ~= b.outputRevision then
			kept = { calcsTab = b.calcsTab, revision = b.outputRevision, of = { } }
		end
		kept.of[key] = kept.of[key] or { }
		return kept.of[key]
	end

	-- Runs `f` with group `i` as the main skill, whose numbers POB calculates; the build's own afterwards. In the Skills
	-- view, as POB's gem selector calculates (service.lua awayFromTree).
	local function asMain(i, f)
		local b = s.build()
		local own = b.mainSocketGroup
		b.mainSocketGroup = i
		local ok, res = pcall(s.awayFromTree, "SKILLS", f)
		b.mainSocketGroup = own
		if wipeTable and GlobalCache and GlobalCache.cachedData and GlobalCache.cachedData.CALCULATOR then
			wipeTable(GlobalCache.cachedData.CALCULATOR)
		end
		if not ok then
			error(res, 0)
		end
		return res
	end

	-- The stats of POB's sidebar a skill is read by: the first of HEAD it shows is the skill's own number, then SHOWN.
	local HEAD = { "CombinedDPS", "WithImpaleDPS", "WithPoisonDPS", "WithIgniteDPS", "WithBleedDPS", "WithDotDPS", "TotalDPS", "TotalDot", "CombinedAvg", "AverageDamage", "AverageHit" }
	local SHOWN = { "AverageDamage", "AverageHit", "Speed", "HitSpeed", "PreEffectiveCritChance", "CritChance", "CritMultiplier", "HitChance", "Cooldown",
		"AreaOfEffectRadiusMetres", "ProjectileCount", "ManaCost", "SpiritReserved", "TotalDot" }

	-- Stat `stat` of `output` as POB's sidebar line writes it, or nil where the sidebar has none for this skill.
	local function statOf(list, flags, output, stat)
		local v = output[stat]
		if type(v) ~= "number" or v == 0 then
			return nil
		end
		for _, d in ipairs(list or { }) do
			if d.stat == stat and d.label and d.fmt and not d.childStat and not d.hideStat
				and (not d.flag or flags[d.flag]) and not (d.notFlag and flags[d.notFlag]) then
				local ok, shown = true, true
				if d.condFunc then
					ok, shown = pcall(d.condFunc, v, output)
				end
				if ok and shown then
					return { stat = stat, label = d.label, value = s.build():FormatStat(d, v) }
				end
			end
		end
	end

	-- A group's skill in numbers (`{ group }`), calculated as if it were the main skill: `{ head, stats }`, each
	-- `{ stat, label, value }` as POB's sidebar writes them; its minion's where it raises one. Nothing of the build
	-- changes.
	function ops.numbers(a)
		local b = s.build()
		assert(tab().socketGroupList[a.group], "no such socket group")
		local mine = keptFor("numbers|" .. a.group)
		if not mine.answer then
			local env = a.group == b.mainSocketGroup and b.calcsTab.mainEnv
			if not env then
				env = asMain(a.group, function()
					local calcs = b.calcsTab.calcs
					local e = calcs.initEnv(b, "CALCULATOR")
					calcs.perform(e)
					return e
				end)
			end
			local flags = s.skillFlags(env.player.mainSkill)
			local head
			local stats = { }
			local function read(list, output, withHead)
				if withHead then
					for _, stat in ipairs(HEAD) do
						head = head or statOf(list, flags, output, stat)
					end
				end
				for _, stat in ipairs(SHOWN) do
					local v = #stats < 7 and not (head and head.stat == stat) and statOf(list, flags, output, stat)
					if v then
						stats[#stats + 1] = v
					end
				end
			end
			local minion = env.minion and env.minion.output or env.player.output.Minion
			if minion then
				read(b.minionDisplayStats, minion, true)
			end
			read(b.displayStats, env.player.output, not head)
			mine.answer = { head = head or s.json.null, stats = stats }
		end
		return mine.answer
	end

	-- What each of gems `ids` would make of the group's skill (`{ group, gem?, ids }`), added to the group or in place of
	-- gem `gem`, by the value the tab sorts gems by, as POB's gem selector works it out for its list
	-- (GemSelectControl:CalcOutputWithThisGem). Answers `{ label, results = { { id, value, delta, deltaText, pct } } }`;
	-- a few gems a request, so POB never stops for long.
	function ops.tryGems(a)
		local st, group = display(a.group)
		local b = st.build
		local at = a.gem or #group.gemList + 1
		assert(changeable(st, group, at), "this gem cannot be changed")
		local sel = gemSlot(st, group, at).nameSpec
		local field = st.sortGemsByDPSField or "CombinedDPS"
		local full = field == "FullDPS"
		local function valueOf(out)
			return (full and out[field]) or (out.Minion and out.Minion.CombinedDPS) or out[field] or 0
		end
		local fast = { nodeAlloc = true, requirementsItems = true, requirementsGems = true, skipEHP = field ~= "TotalEHP", fullDPSOnly = full }
		local results = asMain(a.group, function()
			local mine = keptFor("calculator|" .. a.group)
			if not mine.calcFunc then
				mine.calcFunc, mine.base = b.calcsTab.calcs.getMiscCalculator(b)
			end
			local base = valueOf(mine.base)
			local out = { }
			for _, id in ipairs(a.ids or { }) do
				local gemData = b.data.gems[id]
				if gemData then
					local value = valueOf((sel:CalcOutputWithThisGem(mine.calcFunc, gemData, full, fast)))
					local delta = value - base
					out[#out + 1] = {
						id = id,
						value = value,
						delta = delta,
						deltaText = (delta >= 0 and "+" or "") .. formatNumSep(string.format("%.0f", delta)),
						pct = base ~= 0 and string.format("%+.1f%%", delta / math.abs(base) * 100) or "",
					}
				end
			end
			return out
		end)
		local label = st.controls.sortGemsByDPSFieldControl
		label = label and label.list and label.list[label.selIndex]
		return { label = type(label) == "table" and label.label or label or "", results = results }
	end

	-- What hovering a gem in a selector's list shows (`{ group, id, imbued?, gem? }`): POB's gem tooltip and what
	-- choosing it would change, as GemSelectControl:Draw builds it.
	local function choiceTip(a)
		local sel, st = selector(a)
		local gemData
		for _, key in ipairs(sel.list) do
			local gem = sel.gems[key]
			if gem and gem.id == a.id then
				gemData = gem
			end
		end
		assert(gemData, "Path of Building does not offer this gem here")
		return tooltipLines(function(tip)
			local gemInstance = {
				level = st:ProcessGemLevel(gemData, sel.imbuedSelect),
				quality = st.defaultGemQuality or 0,
				qualityId = "Default",
				count = 1,
				enabled = true,
				enableGlobal1 = true,
				enableGlobal2 = true,
				gemId = gemData.id,
				nameSpec = gemData.name,
				skillId = gemData.grantedEffectId,
				gemData = gemData,
			}
			gemTooltip.AddGemTooltip(tip, st.build, gemInstance)
			local calcFunc, calcBase = st.build.calcsTab:GetMiscCalculator(st.build)
			if calcFunc then
				local output = sel:CalcOutputWithThisGem(calcFunc, gemData, st.sortGemsByDPSField == "FullDPS")
				tip:AddSeparator(10)
				st.build:AddStatComparesToTooltip(tip, calcBase, output, "^7Selecting this gem will give you:")
			end
		end)
	end

	-- POB's tooltip (`{ lines }`) for `{ what, group?, gem?, id?, imbued? }`:
	-- "group": the socket group's (SkillsTab:AddSocketGroupTooltip, as the list shows on hover);
	-- "choice": gem `id` in a gem selector, with what choosing it would change;
	-- "quality", "enabled", "count", "delete": gem `gem`'s control's (quality at 20, the gem on or off, compared);
	-- "optimiseSockets", "imbuedClear": the group's button's.
	function ops.tip(a)
		if a.what == "choice" then
			return { lines = choiceTip(a) }
		end
		local st, group = display(a.group)
		local c
		if a.what == "group" then
			return { lines = tooltipLines(function(tip)
				st:AddSocketGroupTooltip(tip, group)
			end) }
		elseif a.what == "optimiseSockets" then
			c = st.controls.optimiseSockets
		elseif a.what == "imbuedClear" then
			c = st.controls.imbuedSupportClear
		else
			c = gemSlot(st, group, a.gem)[a.what]
		end
		assert(c, "no such control")
		return { lines = tooltipLines(function(tip)
			if c.tooltipFunc then
				c.tooltipFunc(tip)
			elseif c.tooltipText then
				tip:AddLine(14, type(c.tooltipText) == "function" and c.tooltipText() or c.tooltipText)
			end
		end) }
	end

	-- Shows a group in the tab (`{ group }`).
	function ops.select(a)
		display(a.group)
		return { }
	end

	-- The group's label edit box (`{ group, text }`).
	function ops.setLabel(a)
		local st = display(a.group)
		s.act(st.controls.groupLabel, a.text or "")
		return { }
	end

	-- The group's "Socketed in" drop-down (`{ group, index }`, 1-based in its list).
	function ops.setSlot(a)
		local st = display(a.group)
		s.act(st.controls.groupSlot, a.index)
		return { }
	end

	-- The group's "Enabled" and "Include in Full DPS" check boxes (`{ group, on }`).
	function ops.setEnabled(a)
		local st = display(a.group)
		s.act(st.controls.groupEnabled, a.on)
		return { }
	end

	-- PoE2's "Set N:" box of a group (`{ group, set, on }`): whether it is used in weapon set `set`. POB keeps one set
	-- on at least, and leaves a group an item grants to its item's set.
	function ops.setWeaponSet(a)
		local st = display(a.group)
		local box = assert(st.controls["set" .. tostring(a.set) .. "Enabled"], "Path of Building has no weapon set " .. tostring(a.set))
		s.act(box, a.on)
		return { }
	end

	function ops.setFullDPS(a)
		local st = display(a.group)
		s.act(st.controls.includeInFullDPS, a.on)
		return { }
	end

	-- Makes a group the main skill, as a right click on it in POB's list does (SkillListControl:OnHoverKeyUp).
	function ops.setMain(a)
		local st = display(a.group)
		st.build.mainSocketGroup = a.group
		st:AddUndoState()
		st.build.buildFlag = true
		return { }
	end

	-- A gem's level, quality and count edit boxes and its enabled check box (`{ group, gem, value }`).
	function ops.setGemLevel(a)
		local st, group = display(a.group)
		s.act(gemSlot(st, group, a.gem).level, a.value)
		return { }
	end

	function ops.setGemQuality(a)
		local st, group = display(a.group)
		s.act(gemSlot(st, group, a.gem).quality, a.value)
		return { }
	end

	function ops.setGemCount(a)
		local st, group = display(a.group)
		s.act(gemSlot(st, group, a.gem).count, a.value)
		return { }
	end

	function ops.setGemEnabled(a)
		local st, group = display(a.group)
		s.act(gemSlot(st, group, a.gem).enabled, a.value)
		return { }
	end

	-- A gem's "x" button (`{ group, gem }`).
	function ops.removeGem(a)
		local st, group = display(a.group)
		local slot = gemSlot(st, group, a.gem)
		assert(a.gem <= #group.gemList and changeable(st, group, a.gem), "this gem cannot be removed")
		slot.delete.onClick()
		return { }
	end

	-- PoE2's corruption of a gem (`{ group, gem, index }`, 1-based in POB's list).
	function ops.setGemCorrupt(a)
		local st, group = display(a.group)
		s.act(assert(gemSlot(st, group, a.gem).corruptLevel, "Path of Building has no gem corruption"), a.index)
		return { }
	end

	-- Moves gem `gem` of group `group` before gem `at` (none: after the last) of group `to`, its own or another; `to`
	-- none: a new group. One undo state.
	function ops.moveGem(a)
		local st, group = display(a.group)
		assert(a.gem <= #group.gemList and changeable(st, group, a.gem), "this gem cannot be moved")
		local target = group
		if a.new then
			target = { label = "", enabled = true, gemList = { } }
		elseif a.to and a.to ~= a.group then
			_, target = display(a.to)
			assert(changeable(st, target, #target.gemList + 1), "this group takes no gems")
		end
		local gem = group.gemList[a.gem]
		local at = math.min(a.at or #target.gemList + 1, #target.gemList + 1)
		if at <= #target.gemList then
			-- (the granted skill of an item's group stays first)
			display(a.to or a.group)
			if not changeable(st, target, at) then
				at = at + 1
			end
		end
		table.remove(group.gemList, a.gem)
		if target == group and at > a.gem then
			at = at - 1
		end
		table.insert(target.gemList, math.min(at, #target.gemList + 1), gem)
		if a.new then
			table.insert(st.socketGroupList, target)
		end
		st:SetDisplayGroup(target)
		st:SetDisplayGroup(group)
		changed(st)
		return { group = a.new and #st.socketGroupList or a.to or a.group }
	end

	-- Puts gem `{ group, id, gem? }` in the group: in the empty slot after its gems, or in place of gem `gem`.
	function ops.setGem(a)
		return choose({ group = a.group, id = a.id, gem = a.gem })
	end

	-- The group's imbued support (`{ group, id }`), and its "x" button (`{ group }`).
	function ops.setImbued(a)
		return choose({ group = a.group, id = a.id, imbued = true })
	end

	function ops.clearImbued(a)
		local st = display(a.group)
		assert(st.controls.imbuedSupportClear:IsEnabled(), "the imbued support cannot be changed here")
		st.controls.imbuedSupportClear.onClick()
		return { }
	end

	-- A gem's "Enable <skill>:" check boxes of a Vaal gem (`{ group, gem, which = 1 | 2, value }`).
	function ops.setGemGlobal(a)
		local st, group = display(a.group)
		s.act(gemSlot(st, group, a.gem)["enableGlobal" .. a.which], a.value)
		return { }
	end

	-- The "Count:" edit box of a group an item or a passive grants (`{ group, value }`).
	function ops.setGroupCount(a)
		local st = display(a.group)
		s.act(st.controls.groupCount, a.value)
		return { }
	end

	-- The "Optimise Sockets" button (`{ group }`): rebuilds the group's item's sockets to match its groups.
	function ops.optimiseSockets(a)
		local st = display(a.group)
		local button = st.controls.optimiseSockets
		assert(button:IsShown() and button:IsEnabled(), "the sockets cannot be optimised")
		button.onClick()
		return { }
	end

	-- The list's "New" button: a new, empty group, shown.
	function ops.newGroup()
		local st = tab()
		st.controls.groupList.controls.new.onClick()
		return { group = #st.socketGroupList }
	end

	-- The list's "Delete" button on group `{ group }`, confirming POB's question.
	function ops.deleteGroup(a)
		local st, group = display(a.group)
		assert(group.source == nil, "This socket group cannot be deleted as it is created by an equipped item.")
		-- POB names the group in its question; a group not calculated yet has no name
		group.displayLabel = group.displayLabel or group.label or ""
		local popups = #main.popups
		st.controls.groupList:OnSelDelete(a.group, group)
		if #main.popups > popups then
			local popup = main.popups[1]
			assert(popup.controls and popup.controls.confirm, "Path of Building asked something unexpected")
			popup.controls.confirm.onClick()
		end
		return { }
	end

	-- Moves group `from` to place `to` of the list, as a drag in POB's list does: the main skill and the Calcs tab's stay
	-- the groups they were (SkillListControl:OnOrderChange).
	function ops.moveGroup(a)
		local st = tab()
		local list = st.socketGroupList
		local group = assert(list[a.from], "no such socket group")
		local to = math.max(1, math.min(a.to, #list))
		if to ~= a.from then
			table.remove(list, a.from)
			table.insert(list, to, group)
			st.controls.groupList:OnOrderChange(a.from, to)
		end
		return { group = to }
	end

	-- A copy of group `{ group }` after it, not counted in Full DPS (it would count twice).
	function ops.duplicateGroup(a)
		local st, group = display(a.group)
		assert(group.source == nil, "this group is granted by an item or a passive")
		local list = st.socketGroupList
		local copy = copyTable(group, true)
		copy.gemList = { }
		for j, gem in ipairs(group.gemList) do
			copy.gemList[j] = copyTable(gem, true)
		end
		copy.includeInFullDPS = false
		local at = a.group + 1
		table.insert(list, at, copy)
		local b = st.build
		if b.mainSocketGroup >= at then
			b.mainSocketGroup = b.mainSocketGroup + 1
		end
		local calcs = b.calcsTab.input
		if (calcs.skill_number or 1) >= at then
			calcs.skill_number = calcs.skill_number + 1
		end
		st:SetDisplayGroup(copy)
		changed(st)
		return { group = at }
	end

	-- Group `{ group }` as the text POB's list copies (Ctrl+C there), which either program pastes: `{ text }`.
	function ops.copyGroup(a)
		local st = tab()
		local group = assert(st.socketGroupList[a.group], "no such socket group")
		local text
		local copy = Copy
		Copy = function(v)
			text = v
		end
		local ok, err = pcall(st.CopySocketGroup, st, group)
		Copy = copy
		if not ok then
			error(err, 0)
		end
		return { text = text or "" }
	end

	-- Adds the group written in `{ text }`, as POB's paste does.
	function ops.pasteGroup(a)
		local st = tab()
		local before = #st.socketGroupList
		local paste = Paste
		Paste = function()
			return a.text
		end
		local ok, err = pcall(st.PasteSocketGroup, st)
		Paste = paste
		if not ok then
			error(err, 0)
		end
		assert(#st.socketGroupList > before, "no socket group in the text")
		return { group = #st.socketGroupList }
	end

	-- One of the tab's "Gem Options" (`{ name, value }`).
	local OPTIONS = {
		sortGemsByDPS = true, sortGemsByDPSFieldControl = true, defaultLevel = true, defaultQuality = true,
		showSupportGemTypes = true, showLegacyGems = true,
	}
	function ops.setOption(a)
		assert(OPTIONS[a.name], "no such option")
		s.act(tab().controls[a.name], a.value)
		return { }
	end

	-- The "Skill set" drop-down (`{ index }`, 1-based), its list filled as the tab's Draw fills it.
	function ops.setSkillSet(a)
		local st = tab()
		local list = { }
		for index, id in ipairs(st.skillSetOrderList) do
			local set = st.skillSets[id]
			list[index] = set and set.title or "Default"
		end
		st.controls.setSelect:SetList(list)
		s.act(st.controls.setSelect, a.index)
		return { }
	end

	-- The skill sets, as POB's "Manage Skill Sets" list does it (Classes/SkillsSetService.lua): a new, empty one named
	-- `name`, a copy of set `index`, both then in use; a set's name; a set taken out (one stays). `index` is 1-based in
	-- the sets' order.
	local function sets()
		return new("SkillsSetService"):SkillsSetService(tab())
	end
	local function setId(index)
		return assert(tab().skillSetOrderList[index], "no such skill set")
	end
	local function named(name)
		name = tostring(name or ""):gsub("^%s+", ""):gsub("%s+$", "")
		assert(name ~= "", "a skill set needs a name")
		return name
	end

	function ops.newSkillSet(a)
		sets():NewSkillSet(named(a.name))
		return { }
	end

	function ops.copySkillSet(a)
		sets():CopySkillSet(setId(a.index), named(a.name))
		return { }
	end

	function ops.renameSkillSet(a)
		sets():RenameSkillSet(setId(a.index), named(a.name))
		return { }
	end

	function ops.deleteSkillSet(a)
		assert(#tab().skillSetOrderList > 1, "a build keeps one skill set")
		sets():DeleteSkillSet(setId(a.index), a.index)
		return { }
	end

	-- `{ skill }`: POB's tooltip of the gem granting skill `skill` (a breakdown's source): the build's own gem of it as
	-- socketed (its level and quality), else the gem at the level the Skills tab gives a new one.
	function ops.gemTip(a)
		local b = s.build()
		local st = tab()
		local gemTooltip = require("Classes.GemTooltip")
		local function grants(gemData)
			return gemData and gemData.grantedEffect and gemData.grantedEffect.id == a.skill
		end
		for _, group in ipairs(st.socketGroupList or { }) do
			for _, gem in ipairs(group.gemList or { }) do
				if grants(gem.gemData) then
					return { lines = tooltipLines(function(tip)
						gemTooltip.AddGemTooltip(tip, b, gem)
					end) }
				end
			end
		end
		local skill = b.data.skills[a.skill]
		local gemData = skill and b.data.gems[b.data.gemForSkill[skill] or ""]
		assert(gemData, "no gem grants that skill")
		return { lines = tooltipLines(function(tip)
			gemTooltip.AddGemTooltip(tip, b, {
				level = st:ProcessGemLevel(gemData),
				quality = st.defaultGemQuality or 0,
				qualityId = "Default",
				count = 1,
				enabled = true,
				gemId = gemData.id,
				nameSpec = gemData.name,
				skillId = gemData.grantedEffectId,
				gemData = gemData,
			})
		end) }
	end

	return ops
end
