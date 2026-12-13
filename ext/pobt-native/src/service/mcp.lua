-- What POBT's MCP server (mcp.rs) reads for an AI agent ("mcp.<op>"): the build POB holds, boiled down to what an
-- agent reasons with (numbers by POB's own keys, gems and nodes by name and id, items as their text), with none of
-- the screens' controls and tooltips. Changes go through the pages' own operations (skills.*, tree.*, ...), as the
-- screens make them. `s` is service.lua's shared table.
return function(s)
	local ops = { }

	local function lower(v)
		return tostring(v or ""):lower()
	end

	-- POB's computed numbers, `{ key = value }`: the player's (calcsTab.mainOutput), and its minion's under `minion`.
	-- `filter`: only keys containing it (any case).
	function ops.stats(a)
		local b = s.build()
		local filter = lower(a.filter)
		local function numbers(output)
			local out = { }
			for k, v in pairs(output or { }) do
				if (type(v) == "number" or type(v) == "boolean") and (filter == "" or k:lower():find(filter, 1, true)) then
					-- NaN and infinities have no JSON
					if type(v) ~= "number" or (v == v and v ~= math.huge and v ~= -math.huge) then
						out[k] = v
					end
				end
			end
			return out
		end
		local main = b.calcsTab and b.calcsTab.mainOutput
		assert(main, "Path of Building has no build calculated")
		local out = { player = numbers(main) }
		if main.Minion then
			out.minion = numbers(main.Minion)
		end
		return out
	end

	-- The active skill set's socket groups: each with its gems (1-based, as the skills.* operations number them), the
	-- skills it grants, and which is the main skill.
	function ops.skills()
		local b = s.build()
		local st = b.skillsTab
		local groups = { }
		for i, group in ipairs(st.socketGroupList) do
			local gems = { }
			for j, gem in ipairs(group.gemList) do
				local effect = gem.grantedEffect or (gem.gemData and gem.gemData.grantedEffect)
				gems[j] = {
					index = j,
					id = gem.gemData and gem.gemData.id or nil,
					-- the game's id of the gem (BaseItemTypes.Id); a transfigured gem's is its base gem's
					gameId = gem.gemData and gem.gemData.gameId or nil,
					name = (gem.gemData and gem.gemData.name) or (effect and effect.name) or gem.nameSpec or "",
					level = gem.level,
					quality = gem.quality,
					qualityId = gem.qualityId,
					enabled = gem.enabled and true or false,
					count = gem.count,
					support = effect and effect.support and true or false,
					error = gem.errMsg,
				}
			end
			local skills = { }
			for k, skill in ipairs(group.displaySkillList or { }) do
				skills[k] = skill.activeEffect and skill.activeEffect.grantedEffect and skill.activeEffect.grantedEffect.name or nil
			end
			local src = group.sourceItem or group.sourceNode
			groups[i] = {
				index = i,
				label = group.label or "",
				slot = group.slot,
				enabled = group.enabled and true or false,
				includeInFullDPS = group.includeInFullDPS and true or false,
				source = src and src.name or group.source,
				skills = skills,
				gems = gems,
			}
		end
		local sets = { }
		for i, id in ipairs(st.skillSetOrderList or { }) do
			sets[i] = st.skillSets[id] and st.skillSets[id].title or "Default"
		end
		return { main = b.mainSocketGroup, sets = sets, groups = groups }
	end

	-- An item's text as POB's Copy gives it (Item:BuildRaw), without what only POB's files need of it.
	local function itemText(item)
		local lines = { }
		for line in (item:BuildRaw() .. "\n"):gmatch("(.-)\n") do
			if not line:match("^Unique ID:") and not line:match("^%a+BasePercentile:") then
				lines[#lines + 1] = line
			end
		end
		return table.concat(lines, "\n")
	end

	-- The active item set: each slot POB shows, with the item in it as its text.
	function ops.items()
		local t = s.build().itemsTab
		t:UpdateSockets()
		local slots = { }
		for _, slot in ipairs(t.orderedSlots) do
			if slot:IsShown() then
				local item = slot.selItemId and slot.selItemId ~= 0 and t.items[slot.selItemId]
				slots[#slots + 1] = {
					slot = slot.slotName,
					active = slot.controls.activate and (slot.active and true or false) or nil,
					itemId = item and item.id or nil,
					item = item and itemText(item) or nil,
				}
			end
		end
		local sets = { }
		for i, id in ipairs(t.itemSetOrderList) do
			sets[i] = t.itemSets[id].title or "Default"
		end
		local unequipped = 0
		for _, id in ipairs(t.itemOrderList) do
			local equipped = false
			for _, slot in pairs(t.activeItemSet) do
				if type(slot) == "table" and slot.selItemId == id then
					equipped = true
				end
			end
			unequipped = unequipped + (equipped and 0 or 1)
		end
		return {
			sets = sets,
			activeSet = t.activeItemSetId,
			weaponSet = s.weaponSetOf(t),
			weaponSets = s.weaponSetCount(t),
			slots = slots,
			unequipped = unequipped,
		}
	end

	local function nodeInfo(b, node, full)
		local out = {
			id = node.id,
			name = node.dn or "",
			type = node.type,
			allocated = node.alloc and true or false,
			ascendancy = node.ascendancyName,
		}
		if full then
			local sd = { }
			for i, line in ipairs(node.sd or { }) do
				sd[i] = line
			end
			out.stats = sd
			if node.type == "Mastery" then
				local chosen = b.spec.masterySelections[node.id]
				local effects = { }
				for i, e in ipairs(node.masteryEffects or { }) do
					local effect = b.spec.tree.masteryEffects[e.effect]
					effects[i] = { id = e.effect, stats = effect and effect.sd or e.stats, chosen = chosen == e.effect or nil }
				end
				out.effects = effects
			end
			if not node.alloc and node.pathDist and node.pathDist < 1000 then
				out.pathDist = node.pathDist
			end
		end
		return out
	end

	-- The active spec: class, ascendancy, points, the specs, and the allocated nodes, the ones that matter (keystones,
	-- notables, masteries with their effect, jewel sockets, ascendancy nodes) by name and stats, the small ones
	-- counted.
	function ops.tree()
		local b = s.build()
		local spec = b.spec
		local used, ascUsed = spec:CountAllocNodes()
		local nodes, small = { }, 0
		for _, node in pairs(spec.allocNodes) do
			if node.type == "ClassStart" or node.type == "AscendClassStart" then
				-- nothing to tell
			elseif node.type == "Normal" and not node.ascendancyName then
				small = small + 1
			else
				nodes[#nodes + 1] = nodeInfo(b, node, true)
			end
		end
		table.sort(nodes, function(x, y)
			if x.type ~= y.type then
				return x.type < y.type
			end
			return x.name < y.name
		end)
		local specs = { }
		for i, name in ipairs(b.treeTab:GetSpecList()) do
			specs[i] = name
		end
		return {
			className = spec.curClassName,
			ascendClassName = spec.curAscendClassName,
			treeVersion = spec.treeVersion,
			pointsUsed = used,
			ascendancyPointsUsed = ascUsed,
			level = b.characterLevel,
			specs = specs,
			activeSpec = b.treeTab.activeSpec,
			nodes = nodes,
			smallNodes = small,
		}
	end

	-- Node `{ id }` of the active spec, as searchNodes gives it.
	function ops.node(a)
		local b = s.build()
		local node = assert(b.spec.nodes[tonumber(a.id)], "the tree has no node " .. tostring(a.id))
		return nodeInfo(b, node, true)
	end

	-- The tree's nodes whose name or stats contain `query` (any case), the nearest to the tree first: `{ id, name,
	-- type, allocated, pathDist, stats }`, at most `limit` (30). Another class's ascendancy is left out.
	function ops.searchNodes(a)
		local b = s.build()
		local spec = b.spec
		local query = lower(a.query)
		assert(query ~= "", "search for something")
		local limit = math.max(1, math.min(200, tonumber(a.limit) or 30))
		local found = { }
		for _, node in pairs(spec.nodes) do
			local own = not node.ascendancyName or node.ascendancyName == spec.curAscendClassName
			if own and node.type ~= "ClassStart" and node.type ~= "AscendClassStart" and not (a.unallocated and node.alloc) then
				local hit = lower(node.dn):find(query, 1, true)
				if not hit then
					for _, line in ipairs(node.sd or { }) do
						if lower(line):find(query, 1, true) then
							hit = true
							break
						end
					end
				end
				if not hit and node.type == "Mastery" then
					for _, e in ipairs(node.masteryEffects or { }) do
						local effect = spec.tree.masteryEffects[e.effect]
						for _, line in ipairs(effect and effect.sd or { }) do
							if lower(line):find(query, 1, true) then
								hit = true
							end
						end
					end
				end
				if hit then
					found[#found + 1] = node
				end
			end
		end
		local rank = { Keystone = 1, Notable = 2, Mastery = 3, Socket = 4, Normal = 5 }
		table.sort(found, function(x, y)
			local dx, dy = x.alloc and 0 or (x.pathDist or 1000), y.alloc and 0 or (y.pathDist or 1000)
			if dx ~= dy then
				return dx < dy
			end
			if (rank[x.type] or 9) ~= (rank[y.type] or 9) then
				return (rank[x.type] or 9) < (rank[y.type] or 9)
			end
			return (x.dn or "") < (y.dn or "")
		end)
		local out = { }
		for i = 1, math.min(limit, #found) do
			out[i] = nodeInfo(b, found[i], true)
		end
		return { total = #found, nodes = out }
	end

	-- The gem named `name` (any case; a support's name with or without " Support"), as the gem selectors know it:
	-- `{ id, name, support }`; with no such gem, an error naming the closest.
	function ops.findGem(a)
		local gems = s.build().data.gems
		local name = lower(a.name):gsub("^%s+", ""):gsub("%s+$", "")
		assert(name ~= "", "name a gem")
		local exact, partial = nil, { }
		for id, gem in pairs(gems) do
			local n = lower(gem.name)
			if n == name or n == name .. " support" or lower(gem.baseTypeName) == name then
				-- a gem's own over its Vaal or Transfigured forms, which name it too
				if not exact or #gem.name < #exact.name then
					exact = gem
				end
			elseif n:find(name, 1, true) and #partial < 10 then
				partial[#partial + 1] = gem.name
			end
		end
		if not exact then
			table.sort(partial)
			error("Path of Building has no gem named " .. tostring(a.name) .. (#partial > 0 and (" (did you mean: " .. table.concat(partial, ", ") .. "?)") or ""), 0)
		end
		local effect = exact.grantedEffect
		return { id = exact.id, name = exact.name, support = effect and effect.support and true or false }
	end

	return ops
end
