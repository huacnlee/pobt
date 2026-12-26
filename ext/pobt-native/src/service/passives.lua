-- What the point planner (power.lua) and the respec (respec.lua) share of the passive tree (`s.passives`): an attribute
-- passive's choices, a passive as it would be allocated, and a tree calculated on a copy of its spec. `s` is service.lua's
-- shared table; there are no operations of its own.
return function(s)
	local P = { }
	s.passives = P

	local ATTRIBUTES = { "Str", "Dex", "Int" }

	-- PoE2's attribute passives are one attribute of choice: the choices open to this tree, `{ index, name }`; none for any
	-- other passive (PoE1's are each one attribute).
	function P.choices(sp, node)
		local tree = sp.tree.nodes[node.id]
		local out = { }
		if not (node.isAttribute and sp.SwitchAttributeNode and tree and tree.options) then
			return out
		end
		for index, option in ipairs(tree.options) do
			local open = not option.unlockedBy
			for _, id in ipairs(option.unlockedBy or { }) do
				open = open or sp.allocNodes[id] ~= nil
			end
			if open then
				out[#out + 1] = { index = index, name = option.dn }
			end
		end
		return out
	end

	-- Passives as they would be allocated, for a calculator's addNodes: `copy(node, mode, choice)`, `mode` PoE2's weapon set
	-- (0: the main tree) and `choice` an attribute passive's. Path of Building reads both off the passive, so a copy stands
	-- in for it, the passive itself untouched; each is made once.
	function P.copier(sp)
		local made = { }
		return function(node, mode, choice)
			mode = mode or 0
			if mode == 0 and not choice then
				return node
			end
			local key = node.id .. ":" .. mode .. ":" .. (choice or 0)
			if not made[key] then
				local copy = setmetatable({ }, getmetatable(node))
				for k, v in pairs(node) do
					copy[k] = v
				end
				if choice then
					-- as SwitchAttributeNode makes it
					local tree = copyTableSafe(sp.tree.nodes[node.id], true, true)
					sp:ReplaceNode(tree, tree.options[choice])
					sp.tree:ProcessStats(tree)
					sp:ReplaceNode(copy, tree)
				end
				copy.allocMode = mode
				made[key] = copy
			end
			return made[key]
		end
	end

	-- The attributes the attribute passives of `path` are taken as, by id: those on the way an attribute requirement not met
	-- first (`req`, a budget's, the furthest from met first), else `best`, as the path's last is, taken for its own worth.
	-- `copy` is a copier.
	function P.attributesFor(sp, copy, path, req, best)
		local short, out = { }, { }
		for k, v in pairs(req or { }) do
			short[k] = v
		end
		for i, node in ipairs(path) do
			local choices = P.choices(sp, node)
			if #choices > 0 then
				local pick, filled
				for _, attr in ipairs(i < #path and ATTRIBUTES or { }) do
					if (short[attr] or 0) > 0 and (not filled or short[attr] > short[filled]) then
						for _, c in ipairs(choices) do
							if copy(node, 0, c.index).modList:Sum("BASE", nil, attr) > 0 then
								pick, filled = c.index, attr
								break
							end
						end
					end
				end
				if filled then
					short[filled] = short[filled] - copy(node, 0, pick).modList:Sum("BASE", nil, filled)
				end
				out[node.id] = pick or best or choices[1].index
			end
		end
		return out
	end

	-- A copy of tree `sp`, as TreeTab:CopyTree makes one, in no list of the build's: changed and calculated (a calculator's
	-- `spec` override) for a number that is POB's own of the changed tree, jewels' radii and all.
	function P.copySpec(sp)
		local b = s.build()
		local class = common.classes.PassiveSpec
		local copy
		if rawget(class, "PassiveSpec") then
			copy = new("PassiveSpec"):PassiveSpec(b, sp.treeVersion)
		else
			copy = new("PassiveSpec", b, sp.treeVersion)
		end
		copy.title = sp.title
		copy.jewels = copyTable(sp.jewels)
		copy:RestoreUndoState(sp:CreateUndoState())
		copy:BuildClusterJewelGraphs()
		return copy
	end

	-- Whether a passive is the whole tree's in PoE2 whichever weapon set it is taken for.
	function P.shared(node)
		return (node.type == "Keystone" or node.type == "Socket" or node.containJewelSocket) and true or false
	end

	-- Refunds `remove` (ids) and allocates `add` (`{ id, mode, attribute }`) in tree `sp`. Whether the tree is then what was
	-- asked: a passive not as expected, or one that lost its way (POB prunes it), is not.
	function P.change(sp, remove, add)
		local want = { }
		for id, node in pairs(sp.allocNodes) do
			want[id] = node.allocMode or 0
		end
		for _, id in ipairs(remove) do
			local node = sp.allocNodes[id]
			if not node then
				return false
			end
			want[id] = nil
			if node.isAttribute then
				sp.hashOverrides[id] = nil
			end
			sp:DeallocSingleNode(node)
		end
		for _, a in ipairs(add) do
			local node = sp.nodes[a.id]
			if not node or node.alloc then
				return false
			end
			node.alloc = true
			if sp.allocMode ~= nil then
				node.allocMode = P.shared(node) and 0 or a.mode or 0
			end
			sp.allocNodes[a.id] = node
			if a.attribute then
				sp:SwitchAttributeNode(a.id, a.attribute)
			end
			want[a.id] = a.mode or 0
		end
		sp:BuildAllDependsAndPaths()
		for id, mode in pairs(want) do
			local node = sp.allocNodes[id]
			if not node or (node.allocMode or 0) ~= mode then
				return false
			end
		end
		for id in pairs(sp.allocNodes) do
			if want[id] == nil then
				return false
			end
		end
		return true
	end

	return { }
end
