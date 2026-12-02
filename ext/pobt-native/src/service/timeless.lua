-- Timeless jewels ("timeless.<op>"): what one does in a socket and where to find the best, by Path of Building's own search (TreeTab:FindTimelessJewel, data.readLUT). Path of Exile 1 only. `s` is service.lua's shared table.
--
-- Everything is POB's "Find a Timeless Jewel" window (TreeTab:FindTimelessJewel), opened with no window and driven
-- through what it reads: the build's `timelessData` (jewel type, conqueror, socket, the desired and fallback node
-- lists, the filters), its controls (protected nodes, fallback weights, the trade options) and its buttons. Its Search
-- runs POB's weighted search over every seed of one socket; "All sockets" is that search socket after socket, one a
-- request, so the screens show progress and can stop between sockets, merged and ranked as POB's multi-socket search
-- ranks them. A result's jewel is the one POB's result list makes (TimelessJewelListControl:GetJewelItem); placing it
-- is that list's double click; its trade link is the window's "Open Trade URL", caught before it opens. What a jewel
-- does is POB's own tree with the jewel in the socket (PassiveSpec:BuildAllDependsAndPaths conquers the nodes in its
-- radius through data.readLUT) and POB's calculator on it; the open build is never changed by any of it but by Place,
-- and the build's own saved timeless settings are put back after each use of the window.
return function(s)
	local ops = { }
	local json = s.json

	-- The jewels of the original timeless jewel tool (POB also lists Abyss jewels, which conquer other nodes).
	local TYPES = 6

	local function construct(class, ...)
		if not common.classes[class] then
			LoadModule("Classes/" .. class)
		end
		if rawget(common.classes[class], class) then
			local obj = new(class)
			obj[class](obj, ...)
			return obj
		end
		return new(class, ...)
	end

	local function ready()
		local b = s.build()
		assert(main.mode == "BUILD" and b and b.treeTab and b.calcsTab and b.calcsTab.mainOutput, "no build is open")
		assert(b.treeTab.FindTimelessJewel and data.readLUT, "this Path of Building has no timeless jewel data")
		return b
	end

	local function closeAll()
		while main.popups[1] do
			main:ClosePopup()
		end
	end

	-- Opens POB's window on the build with `timelessData` set by `set`, runs `use(controls, td)`, and closes it; the
	-- build's own timeless settings, its modified flag and the window's league lists are put back as they were. The
	-- window fetches a realm's leagues when it has none: an empty list stands in while it is open, so driving it never
	-- asks the trade site.
	local function withWindow(b, set, use)
		local tt = b.treeTab
		local saved = copyTable(b.timelessData)
		local modFlag = b.modFlag
		local leagues = { }
		tt.tradeLeaguesList = tt.tradeLeaguesList or { }
		for _, realm in ipairs({ "pc", "sony", "xbox" }) do
			if tt.tradeLeaguesList[realm] == nil or #tt.tradeLeaguesList[realm] == 0 then
				leagues[realm] = true
				tt.tradeLeaguesList[realm] = { "Standard" }
			end
		end
		closeAll()
		local ok, res = xpcall(function()
			local td = b.timelessData
			set(td)
			tt:FindTimelessJewel()
			local popup = assert(main.popups[1], "Path of Building opened no timeless jewel window")
			return use(popup.controls, td)
		end, debug.traceback)
		closeAll()
		b.timelessData = saved
		b.modFlag = modFlag
		for realm in pairs(leagues) do
			tt.tradeLeaguesList[realm] = nil
		end
		if not ok then
			error(res, 0)
		end
		return res
	end

	local function typeId(a)
		local id = math.floor(tonumber(a.type) or 1)
		assert(id >= 1 and id <= TYPES, "no such timeless jewel")
		return id
	end

	-- The window's choices as `timelessData` keeps them (it rebuilds the full entries from the ids).
	local function setChoices(td, a)
		td.jewelType = { id = typeId(a) }
		td.conquerorType = { id = math.floor(tonumber(a.conqueror) or 1) }
		td.jewelSocket = { id = math.floor(tonumber(a.socket) or -1) }
		td.devotionVariant1 = math.floor(tonumber(a.devotion1) or 1)
		td.devotionVariant2 = math.floor(tonumber(a.devotion2) or 1)
	end

	local function plainList(list, skip)
		local out = { }
		for _, v in ipairs(list or { }) do
			if not (skip and skip(v)) then
				out[#out + 1] = { id = v.id, label = v.label }
			end
		end
		return out
	end

	-- POB's jewel sockets of the window (the socket list: nearest keystone and node id, "# " before allocated ones),
	-- with where each is on the tree.
	local function socketsOf(controls)
		local out = { }
		local nodes = s.build().spec.tree.nodes
		for _, v in ipairs(controls.socketSelect.list) do
			if v.id ~= -1 then
				out[#out + 1] = {
					id = v.id,
					label = (v.label:gsub("^# ", "")),
					keystone = v.keystone,
					allocated = v.label:sub(1, 2) == "# ",
					x = nodes[v.id] and nodes[v.id].x or 0,
					y = nodes[v.id] and nodes[v.id].y or 0,
				}
			end
		end
		return out
	end

	-- The nodes the search can look for, as the window's "Search for Node" lists them: notables and additions first
	-- (POB pads a notable's name before its stats), then the small nodes; "Total …" adds up an attribute's nodes.
	local function modsOf(controls, type)
		local out = { }
		for _, v in ipairs(controls.nodeSelect.list) do
			if v.id then
				local lines = v.descriptions or { }
				out[#out + 1] = {
					id = v.id,
					name = v.label:match("^(.-)%s%s%s+") or v.label,
					lines = lines,
					total = v.totalMod or nil,
					-- the secondary weight counts only for Glorious Vanity's nodes of two stats (TreeTab: singleStat)
					two = type == 1 and #lines > 1 or nil,
				}
			end
		end
		return out
	end

	local function seedRange(type)
		local mult = type == 5 and 20 or 1
		return data.timelessJewelSeedMin[type] * mult, data.timelessJewelSeedMax[type] * mult, mult
	end

	-- What the tool can be set to for jewel `{ type }` (the build's last choice when none): POB's jewel types,
	-- conquerors, devotion modifiers, sockets, the nodes to search for, the seed range, the fallback weight modes and
	-- trade options; and the build's own timeless settings, as its window would open with them.
	function ops.options(a)
		local b = ready()
		local td = b.timelessData
		local savedType = td.jewelType and td.jewelType.id
		local type = a.type and typeId(a) or ((savedType and savedType <= TYPES) and savedType or 1)
		return withWindow(b, function(t)
			if t.jewelType.id ~= type then
				t.jewelType = { id = type }
				t.conquerorType = { }
				t.searchList, t.searchListFallback = "", ""
			end
		end, function(c, t)
			local min, max, step = seedRange(type)
			return {
				type = type,
				types = plainList(c.jewelSelect.list, function(v) return v.id > TYPES end),
				conquerors = plainList(c.conquerorSelect.list),
				devotions = plainList(c.devotionSelect1.list),
				devotion = type == 4,
				sockets = socketsOf(c),
				mods = modsOf(c, type),
				seed = { min = min, max = max, step = step },
				fallbackModes = (function()
					local out = { }
					for i, v in ipairs(c.fallbackWeightsList.list) do
						out[i] = v.label
					end
					return out
				end)(),
				tradeTypes = c.tradeTypeSelection.list,
				realms = c.realmSelection.list,
				saved = {
					conqueror = t.conquerorType.id,
					socket = t.jewelSocket.id,
					devotion1 = t.devotionVariant1,
					devotion2 = t.devotionVariant2,
					searchList = t.searchList or "",
					searchListFallback = t.searchListFallback or "",
					filter = t.socketFilter and true or false,
					distance = t.socketFilterDistance or 0,
					fallbackMode = c.fallbackWeightsList.selIndex,
					tradeType = c.tradeTypeSelection.selIndex,
					realm = c.realmSelection.selIndex,
				},
			}
		end)
	end

	-- The window's "Generate" of fallback weights for jewel `{ type, mode }` (the 1-based "Fallback Weight Mode"): POB
	-- weighs each node by what it adds to the build's stat. Answers the fallback list, as POB writes it.
	function ops.generate(a)
		local b = ready()
		return withWindow(b, function(t)
			setChoices(t, a)
			t.searchList, t.searchListFallback = "", ""
		end, function(c, t)
			c.fallbackWeightsList:SetSel(math.floor(tonumber(a.mode) or 1))
			c.fallbackWeightsButton.onClick()
			return { text = t.searchListFallback or "" }
		end)
	end

	-- The jewel of a result, as POB's result list makes it, with the choices it was made from.
	local listClass
	local function listOf(b, shared, results)
		if not listClass then
			if not common.classes.TimelessJewelListControl then
				LoadModule("Classes/TimelessJewelListControl")
			end
			listClass = common.classes.TimelessJewelListControl
		end
		return setmetatable({ build = b, sharedList = shared, list = results }, { __index = listClass })
	end

	-- The shared choices of POB's result list for `a`, from the window's own lists.
	local function sharedOf(b, a)
		return withWindow(b, function(t)
			setChoices(t, a)
		end, function(c, t)
			local socket
			for _, v in ipairs(c.socketSelect.list) do
				if v.id == t.jewelSocket.id then
					socket = { id = v.id, label = (v.label:gsub("^# ", "")), keystone = v.keystone }
				end
			end
			return {
				type = t.jewelType,
				conqueror = t.conquerorType,
				devotionVariant1 = c.devotionSelect1.list[t.devotionVariant1] or c.devotionSelect1.list[1],
				devotionVariant2 = c.devotionSelect2.list[t.devotionVariant2] or c.devotionSelect2.list[1],
				socket = socket,
			}
		end)
	end

	local function checkSeed(type, seed)
		local min, max, step = seedRange(type)
		assert(seed and seed >= min and seed <= max and seed % step == 0,
			string.format("the seed of %s is from %d to %d%s", data.timelessJewelTypes[type], min, max, step > 1 and string.format(", a multiple of %d", step) or ""))
	end

	-- `{ type, conqueror, seed, socket, devotion1, devotion2 }` as POB's result: its jewel, its socket.
	local function single(b, a)
		local type = typeId(a)
		local seed = math.floor(tonumber(a.seed) or 0)
		checkSeed(type, seed)
		local socketId = math.floor(tonumber(a.socket) or -1)
		local node = b.spec.tree.nodes[socketId]
		assert(node and node.isJewelSocket, "no such jewel socket")
		local shared = sharedOf(b, a)
		assert(shared.socket, "no such jewel socket")
		local result = { label = tostring(seed), seed = seed, total = 0, socketId = socketId, socketLabel = shared.socket.label }
		local list = listOf(b, shared, { result })
		return list, result, socketId
	end

	-- A tooltip as POB fills it, read as lines of text (rules dropped).
	local function lines(fill)
		local tip = s.tooltip()
		fill(tip)
		local out = { }
		for _, line in ipairs(tip.lines) do
			if line.text then
				out[#out + 1] = line.text
			end
		end
		return out
	end

	-- The open build's tree with `item` in socket `socketId` (allocated there if it is not), as a passive spec of the
	-- build that the calculator takes (as compare.lua lends a tree); `done` puts everything back.
	local function specWith(b, item, socketId)
		local t = b.itemsTab
		local id = -1
		while t.items[id] do
			id = id - 1
		end
		item.id = id
		t.items[id] = item
		local viewer = b.treeTab and b.treeTab.viewer
		local search = viewer and viewer.searchStrCached
		local showConvert = b.treeTab and b.treeTab.showConvert
		local state = b.spec:CreateUndoState()
		local allocated = b.spec.allocNodes[socketId] ~= nil
		if not allocated then
			table.insert(state.hashList, socketId)
		end
		local spec = construct("PassiveSpec", b, b.spec.treeVersion)
		for nodeId, itemId in pairs(b.spec.jewels) do
			spec.jewels[nodeId] = itemId
		end
		spec.jewels[socketId] = id
		spec:RestoreUndoState(state)
		spec:BuildClusterJewelGraphs()
		local function done()
			t.items[id] = nil
			if viewer then
				viewer.searchStrCached = search
			end
			if b.treeTab then
				b.treeTab.showConvert = showConvert
			end
			if b.spec.SetWindowTitleWithBuildClass then
				pcall(b.spec.SetWindowTitleWithBuildClass, b.spec)
			end
		end
		return spec, allocated, done
	end

	local KINDS = { Notable = "notable", Keystone = "keystone", Normal = "small" }

	-- What jewel `{ type, conqueror, seed, socket, devotion1, devotion2 }` does: every node in its radius as POB's tree
	-- has it with the jewel there (`nodes`: its name, kind, whether the build has it, what it becomes and its stats), the
	-- stats it adds counted (`counts`, of all nodes and of the allocated ones), the jewel's own text, and what the build
	-- gains, POB's comparison as its tooltips word it (`changes`), the socket allocated for it when it is not.
	function ops.preview(a)
		local b = ready()
		local list, result, socketId = single(b, a)
		local item = list:GetJewelItem(result)
		local tree = b.spec.tree
		local spec, allocated, done = specWith(b, item, socketId)
		local ok, res = xpcall(function()
			local nodes, counts, byLine = { }, { }, { }
			for nodeId in pairs(tree.nodes[socketId].nodesInRadius[3] or { }) do
				local base, now = tree.nodes[nodeId], spec.nodes[nodeId]
				local kind = base and KINDS[base.type]
				if kind and now and not base.ascendancyName then
					local had = { }
					for _, line in ipairs(base.sd or { }) do
						had[line] = true
					end
					local sd = { }
					for _, line in ipairs(now.sd or { }) do
						sd[#sd + 1] = line
					end
					local has = b.spec.allocNodes[nodeId] ~= nil
					local changed = now.dn ~= base.dn or table.concat(sd, "\n") ~= table.concat(base.sd or { }, "\n")
					nodes[#nodes + 1] = {
						id = nodeId,
						name = base.dn,
						kind = kind,
						allocated = has,
						becomes = now.dn ~= base.dn and now.dn or nil,
						lines = sd,
						changed = changed,
					}
					if changed then
						for _, line in ipairs(sd) do
							local text = line:gsub("^%s+", ""):gsub("%s+$", "")
							if text ~= "" and (now.dn ~= base.dn or not had[line]) then
								local c = byLine[text]
								if not c then
									c = { line = text, count = 0, allocated = 0 }
									byLine[text] = c
									counts[#counts + 1] = c
								end
								c.count = c.count + 1
								c.allocated = c.allocated + (has and 1 or 0)
							end
						end
					end
				end
			end
			local order = { keystone = 1, notable = 2, small = 3 }
			table.sort(nodes, function(x, y)
				if order[x.kind] ~= order[y.kind] then
					return order[x.kind] < order[y.kind]
				end
				if x.allocated ~= y.allocated then
					return x.allocated
				end
				return x.name < y.name
			end)
			table.sort(counts, function(x, y)
				if x.allocated ~= y.allocated then
					return x.allocated > y.allocated
				end
				if x.count ~= y.count then
					return x.count > y.count
				end
				return x.line < y.line
			end)
			local calcFunc, calcBase = b.calcsTab:GetMiscCalculator()
			local output = calcFunc({ spec = spec })
			local slot = b.itemsTab.sockets[socketId]
			local current = slot and slot.selItemId and b.itemsTab.items[slot.selItemId]
			local header = string.format("^7Equipping this item in %s will give you:%s", slot and slot.label or tostring(socketId),
				current and b.spec.allocNodes[socketId] and "\n(replacing " .. colorCodes[current.rarity] .. current.name .. "^7)" or "")
			local changes = lines(function(tip)
				if b:AddStatComparesToTooltip(tip, calcBase, output, header) == 0 then
					tip:AddLine(14, header)
					tip:AddLine(14, "^7No changes.")
				end
			end)
			return {
				seed = result.seed,
				socket = { id = socketId, label = result.socketLabel, allocated = allocated },
				item = item:BuildRaw(),
				name = item.name,
				nodes = nodes,
				counts = counts,
				changes = changes,
			}
		end, debug.traceback)
		done()
		if not ok then
			error(res, 0)
		end
		return res
	end

	-- Puts jewel `{ type, conqueror, seed, socket, devotion1, devotion2 }` in the build as a double click on POB's result
	-- does with "Socket Jewel" on: added to the items and socketed when the socket is allocated, with an undo step. Then
	-- POB recalculates (`settle`). Answers whether it went in the socket.
	function ops.place(a)
		local b = ready()
		local list, result, socketId = single(b, a)
		local socketAllocate = b.timelessData.socketAllocate
		b.timelessData.socketAllocate = true
		local ok, err = pcall(list.OnSelClick, list, 1, result, true)
		b.timelessData.socketAllocate = socketAllocate
		if not ok then
			error(err, 0)
		end
		local slot = b.itemsTab.sockets[socketId]
		local id = slot and slot.selItemId
		local socketed = b.spec.allocNodes[socketId] ~= nil and id and b.itemsTab.items[id] and b.itemsTab.items[id].baseName == "Timeless Jewel" or false
		return { socketed = socketed and true or false }
	end

	-- The weighted search, socket by socket. One search at a time: a new one replaces it.
	local job
	local jobs = 0

	-- `rows` (`[{ id, w1, w2, min }]`, min a number or "required") as the window's node lists write them.
	local function listText(rows)
		local out = { }
		for _, r in ipairs(type(rows) == "table" and rows or { }) do
			if r.id then
				local function num(v)
					if v == "required" then
						return "required"
					end
					return tostring(tonumber(v) or 0)
				end
				out[#out + 1] = table.concat({ tostring(r.id), num(r.w1), num(r.w2), num(r.min) }, ", ")
			end
		end
		return table.concat(out, "\n")
	end

	-- Starts a search: `{ type, conqueror, socket (-1: all), devotion1, devotion2, rows, fallback (rows), filter,
	-- distance, minTotal, protect (notable names) }`, as POB's window takes them. Answers `{ job, total }` (sockets to
	-- search); `searchStep` searches the next.
	function ops.searchStart(a)
		local b = ready()
		local args = {
			type = typeId(a),
			conqueror = a.conqueror,
			socket = tonumber(a.socket) or -1,
			devotion1 = a.devotion1,
			devotion2 = a.devotion2,
			searchList = listText(a.rows),
			searchListFallback = listText(a.fallback),
			filter = a.filter and true or nil,
			distance = math.max(0, math.min(10, math.floor(tonumber(a.distance) or 0))),
			minTotal = tonumber(a.minTotal),
			protect = type(a.protect) == "table" and a.protect or { },
		}
		assert(args.searchList ~= "" or args.searchListFallback ~= "", "choose the nodes to search for first")
		local sockets = withWindow(b, function(t)
			setChoices(t, args)
		end, function(c)
			return socketsOf(c)
		end)
		local todo = { }
		for _, sock in ipairs(sockets) do
			if args.socket == -1 or sock.id == args.socket then
				todo[#todo + 1] = sock
			end
		end
		assert(#todo > 0, "no such jewel socket")
		jobs = jobs + 1
		job = { id = jobs, args = args, sockets = todo, next = 1, results = { }, shared = nil, started = os.clock() }
		return { job = job.id, total = #todo }
	end

	local function resultOut(r, shared)
		local nodes = { }
		for legionId, desired in pairs(shared.desiredNodes or { }) do
			if r[legionId] then
				nodes[#nodes + 1] = { id = legionId, name = desired.displayName, order = desired.desiredIdx, targets = r[legionId].targetNodeNames or { } }
			end
		end
		table.sort(nodes, function(x, y) return x.order < y.order end)
		return { seed = r.seed, total = r.total, socket = r.socketId, socketLabel = r.socketLabel, nodes = nodes }
	end

	local function sortResults(list)
		table.sort(list, function(x, y)
			if x.total == y.total then
				if (x.socketLabel or "") == (y.socketLabel or "") then
					return x.seed < y.seed
				end
				return (x.socketLabel or "") < (y.socketLabel or "")
			end
			return x.total > y.total
		end)
	end

	local function current(a)
		assert(job and (a.job == nil or tonumber(a.job) == job.id), "that search was stopped")
		return job
	end

	-- Searches the next socket of search `{ job }` with POB's own Search. Answers `{ done, total, finished, count }`.
	function ops.searchStep(a)
		local b = ready()
		local j = current(a)
		local sock = j.sockets[j.next]
		if sock then
			local args = j.args
			withWindow(b, function(t)
				setChoices(t, args)
				t.jewelSocket = { id = sock.id }
				t.searchList = args.searchList
				t.searchListFallback = args.searchListFallback
				t.socketFilter = args.filter
				t.socketFilterDistance = args.distance
				t.totalMinimumWeight = args.minTotal
			end, function(c, t)
				local protect = { }
				for _, name in ipairs(args.protect) do
					protect[name] = true
				end
				local i = 1
				while c["protectAllocatedBox" .. i] do
					local box = c["protectAllocatedBox" .. i]
					if protect[box.label] then
						box.state = true
						box.changeFunc(true)
					end
					i = i + 1
				end
				c.searchButton.onClick()
				local shared = t.sharedResults
				if shared.type then
					j.shared = j.shared or {
						type = shared.type,
						conqueror = shared.conqueror,
						devotionVariant1 = shared.devotionVariant1,
						devotionVariant2 = shared.devotionVariant2,
						socket = #j.sockets == 1 and shared.socket or nil,
						multiSocket = #j.sockets > 1 or nil,
					}
					j.shared.desiredNodes = shared.desiredNodes or j.shared.desiredNodes
				end
				for _, r in ipairs(t.searchResults or { }) do
					r.socketId = sock.id
					r.socketLabel = sock.label
					j.results[#j.results + 1] = r
				end
			end)
			j.next = j.next + 1
		end
		local finished = j.next > #j.sockets
		if finished and not j.sorted then
			sortResults(j.results)
			j.sorted = true
		end
		return {
			job = j.id,
			done = j.next - 1,
			total = #j.sockets,
			socket = sock and sock.label or nil,
			finished = finished,
			count = #j.results,
			seconds = os.clock() - j.started,
		}
	end

	-- Results `{ job, offset, limit }` of a finished search, ranked as POB ranks them: each seed and socket, its
	-- combined weight and, for each node searched for, the nodes of the socket that become it.
	function ops.results(a)
		local j = current(a)
		assert(j.sorted, "the search is not finished")
		local offset = math.max(0, math.floor(tonumber(a.offset) or 0))
		local limit = math.max(1, math.min(500, math.floor(tonumber(a.limit) or 100)))
		local out = { }
		for i = offset + 1, math.min(#j.results, offset + limit) do
			out[#out + 1] = resultOut(j.results[i], j.shared or { })
			out[#out].index = i
		end
		return { job = j.id, count = #j.results, results = out }
	end

	-- Drops the search (a search is stopped by not asking for its next socket).
	function ops.cancel()
		job = nil
		return { }
	end

	-- The trade search of results `start`…`finish` (1-based, inclusive; POB's batch from `start` when no `finish`) of
	-- search `{ job }`, made by the window's "Open Trade URL" with `realm` (its index: PC, Sony, Xbox), `league`,
	-- `tradeType` (its index) and `more` ("Search Maximum Amount"). `host` (`https://pathofexile.tw/`: Garena's,
	-- Tencent's, Kakao's site) moves it to that site, its query as `?q=` (the query is stat ids and a status, the same on
	-- every site); `site` "tencent" is Tencent's without a host. Answers `{ url, start, finish }`, the rows POB put in it. With `seed` (and `type`,
	-- `conqueror`, `socket`, `devotion1`, `devotion2`) instead of `job`: that one jewel.
	function ops.trade(a)
		local b = ready()
		local j
		if a.seed then
			local list, result = single(b, a)
			j = { args = a, results = { result }, shared = list.sharedList, sorted = true }
		else
			j = current(a)
		end
		assert(j.sorted and #j.results > 0, "no results to search the market for")
		local league = tostring(a.league or ""):gsub("^%s+", ""):gsub("%s+$", "")
		assert(league ~= "", "no league")
		local url
		local range = withWindow(b, function(t)
			setChoices(t, j.args)
			t.searchResults = j.results
			t.sharedResults = j.shared
		end, function(c)
			-- another site than the official one is PC's realm
			local other = a.host or a.site == "tencent"
			c.realmSelection:SetSel(other and 1 or math.floor(tonumber(a.realm) or 1))
			c.tradeTypeSelection:SetSel(math.floor(tonumber(a.tradeType) or 1))
			c.searchTradeLeagueSelect:SetList({ league })
			c.searchTradeLeagueSelect:SetSel(1)
			c.searchMore.state = a.more and true or false
			local list = c.searchResults
			list.selIndex = math.max(1, math.min(#j.results, math.floor(tonumber(a.start) or 1)))
			list.highlightIndex = a.finish and math.max(list.selIndex, math.min(#j.results, math.floor(tonumber(a.finish)))) or nil
			c.searchTradeButton.lastSearch = nil
			local openURL, copy = OpenURL, Copy
			OpenURL = function(u)
				url = u
			end
			Copy = function() end
			local ok, err = pcall(c.searchTradeButton.onClick)
			OpenURL, Copy = openURL, copy
			if not ok then
				error(err, 0)
			end
			return { start = list.selIndex, finish = math.min(#j.results, list.highlightIndex or list.selIndex) }
		end)
		assert(url, "Path of Building made no trade search")
		local host = a.host or (a.site == "tencent" and "https://poe.game.qq.com/") or nil
		if host and host ~= "https://www.pathofexile.com/" then
			local helpers = require("Classes.TradeHelpers")
			local query = assert(helpers.B64GzipDecode(url:match("([^/]+)$")), "Path of Building made no trade search")
			local encodedLeague = league:gsub("[^%w%-%.%_%~]", function(c)
				return string.format("%%%02X", string.byte(c))
			end)
			url = host .. "trade/search/" .. encodedLeague .. "?q=" .. urlEncode(json.encode({ query = json.decode(query) }))
		end
		range.url = url
		return range
	end

	return ops
end
