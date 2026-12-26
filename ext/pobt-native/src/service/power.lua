-- The passive tree's nodes by what each is worth to the build ("power.<op>"): Path of Building's own power calculation (TreeTab's heat map, calcsTab:PowerBuilder), node power reports and specs compared. `s` is service.lua's shared table.
--
-- TreeTab's "Show Node Power" sets the calcs tab's power stat and depth (SetPowerCalc, nodePowerMaxDepthSelect), and
-- PassiveTreeView:Draw resumes calcsTab:PowerBuilder a step a frame (BuildPower), each step about 100 ms of POB's
-- calculations, until every node has its `node.power`; the heat map is then drawn in POB's colours and the report is
-- TreeTab:BuildPowerReportList's. Here the same coroutine is resumed by `power.step`, one request a step or two, so the
-- page shows its progress and POB answers the page's other requests in between. "Compare:" is TreeTab's compare check
-- box and list (SetCompareSpec), drawn as PassiveTreeView:GetCompareNodeColor colours it, with the spec list's own
-- tooltip ("Switching to this tree will give you:").
return function(s)
	local ops = { }

	-- The power calculation running: its coroutine, the build's revision it started on, its stat, its progress.
	local job

	local function treeTab()
		return assert(s.build().treeTab, "Path of Building has no tree open")
	end

	-- PowerBuilder calculates a node once per `modKey`, its stats, and gives that to every node of the same stats. Nodes of
	-- the same stats can count differently: inside a radius jewel's radius and outside it, a tattoo and the passive it
	-- replaces (Warrior's Tale boosts tattoos only), a notable and a small passive. PoE1's POB keys its cache on `modKey`
	-- alone, so they all showed the first one's score (PoE2's keys it as below). While it runs, each node's `modKey` is
	-- these too, then its own again; nothing else reads it then. Answers the function putting them back.
	local function splitKeys(b)
		local env = b.calcsTab and b.calcsTab.mainEnv
		local radii = env and env.radiusJewelList or { }
		local saved = { }
		for id, node in pairs(b.spec.nodes) do
			local key = node.modKey
			if type(key) == "string" and key ~= "" then
				local split = key .. "|" .. tostring(node.type) .. (node.isAttribute and "|attribute" or "")
					.. (node.ascendancyName and "|" .. node.ascendancyName or "") .. "|" .. tostring(node.allocMode or 0)
					.. (node.isTattoo and "|" .. tostring(node.overrideType) or "")
				for index, rad in ipairs(radii) do
					if rad.nodes and rad.nodes[id] then
						split = split .. "|" .. index
					end
				end
				saved[node] = key
				node.modKey = split
			end
		end
		return function()
			for node, key in pairs(saved) do
				node.modKey = key
			end
		end
	end

	-- the pool's workers split them the same (service/pool.lua)
	s.powerSplitKeys = splitKeys

	-- The stats a node's power can be of, as TreeTab's drop-down lists them (data.powerStatList without ignoreForNodes).
	local function statList()
		local tt = treeTab()
		if tt.powerStatList then
			return tt.powerStatList
		end
		local list = { }
		for _, stat in ipairs(data.powerStatList) do
			if not stat.ignoreForNodes then
				list[#list + 1] = stat
			end
		end
		return list
	end

	-- A tooltip as POB fills it, as lines `{ text, size }` or `{ sep = true }` (as tree.lua reads them).
	local function tooltipLines(fill)
		local tip = s.tooltip()
		fill(tip)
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

	-- A colour of SetDrawColor's (0 to 1 each, clamped as it clamps; NaN, of a power of 0 over a most of 0, as 0) as
	-- 0xRRGGBB.
	local function rgb(r, g, b)
		local function c(v)
			if v ~= v or v <= 0 then
				return 0
			end
			return math.floor(math.min(v, 1) * 255 + 0.5)
		end
		return c(r) * 65536 + c(g) * 256 + c(b)
	end

	-- The heat map, as PassiveTreeView:Draw colours the base art of every node neither allocated nor granted (nor a
	-- class or ascendancy start): `[id, 0xRRGGBB]` in pairs, POB's nodePowerTheme chosen in its options.
	local function heat(b, stat)
		local calcs = b.calcsTab
		local max = calcs.powerMax or { }
		local granted = calcs.mainEnv and calcs.mainEnv.grantedPassives or { }
		local theme = main.nodePowerTheme or "RED/BLUE"
		local out = { }
		for id, node in pairs(b.spec.nodes) do
			if not node.alloc and not granted[id] and node.type ~= "ClassStart" and node.type ~= "AscendClassStart" and node.power then
				local r, g, bl
				if stat and stat.stat then
					local col = (math.max(node.power.singleStat or 0, 0) / (max.singleStat or 0) * 1.5) ^ 0.5
					if theme == "RED/GREEN" then
						r, g, bl = 0, col, 0
					elseif theme == "GREEN/BLUE" then
						r, g, bl = 0, 0, col
					else
						r, g, bl = col, 0, 0
					end
				else
					local dpsCol = (math.max(node.power.offence or 0, 0) / (max.offence or 0) * 1.5) ^ 0.5
					local defCol = (math.max(node.power.defence or 0, 0) / (max.defence or 0) * 1.5) ^ 0.5
					if dpsCol ~= dpsCol then dpsCol = 0 end
					if defCol ~= defCol then defCol = 0 end
					local mixCol = (math.max(dpsCol - 0.5, 0) + math.max(defCol - 0.5, 0)) / 2
					if theme == "RED/GREEN" then
						r, g, bl = dpsCol, defCol, mixCol
					elseif theme == "GREEN/BLUE" then
						r, g, bl = mixCol, dpsCol, defCol
					else
						r, g, bl = dpsCol, mixCol, defCol
					end
				end
				out[#out + 1] = id
				out[#out + 1] = rgb(r, g, bl)
			end
		end
		return out
	end

	-- TreeTab:BuildPowerReportList's report, as its PowerReportListControl gets it: only what its filters can show (a
	-- node with power, or allocated). `name` is the node's name and `effect` a mastery effect's lines (POB joins them
	-- into its name with ": " and " / "), so each is translated; `pathDist` a number, "Cluster" or "Anoint" (1000).
	local function report(b, stat)
		if not (stat and stat.stat) then
			return s.json.null
		end
		local out = { }
		for _, e in ipairs(treeTab():BuildPowerReportList(stat)) do
			if e.allocated or e.power > 0 then
				local name, effect = e.name, s.json.null
				local node = e.id and b.spec.nodes[e.id]
				if e.type == "Mastery" and node and node.dn and name:sub(1, #node.dn + 2) == node.dn .. ": " then
					name = node.dn
					effect = { }
					for part in (e.name:sub(#node.dn + 3) .. " / "):gmatch("(.-) / ") do
						effect[#effect + 1] = part
					end
				end
				local sd = { }
				for i, line in ipairs(e.sd or { }) do
					sd[i] = line
				end
				out[#out + 1] = {
					id = e.id,
					type = e.type or "",
					name = name or "",
					effect = effect,
					power = e.power,
					powerStr = e.powerStr,
					pathPower = e.pathPower,
					pathPowerStr = e.pathPowerStr,
					pathDist = e.pathDist == 1000 and "Anoint" or e.pathDist,
					allocated = e.allocated and true or false,
					sd = sd,
				}
			end
		end
		return out
	end

	-- The spec list, as TreeTab:Draw fills its compare drop-down: each spec's name.
	local function specNames(tt)
		local out = { }
		for i, name in ipairs(tt:GetSpecList()) do
			out[i] = name
		end
		return out
	end

	-- The heat map's choices: TreeTab's stat list (`{ label, stat }`, `stat` null for "Offence/Defence"), the chosen one
	-- (1-based; the calcs tab's power stat, else the first), its depth list ("All", 5, 10, 15, "Custom") and the depth
	-- (null for all), the spec list and the tree compared (0: none); and whether a calculation runs.
	function ops.read()
		local b = s.build()
		local tt = treeTab()
		local stats, chosen = { }, 1
		for i, stat in ipairs(statList()) do
			stats[i] = { label = stat.label, stat = stat.stat or s.json.null }
			if b.calcsTab.powerStat == stat then
				chosen = i
			end
		end
		local depths = { }
		for i, v in ipairs(tt.controls.nodePowerMaxDepthSelect and tt.controls.nodePowerMaxDepthSelect.list or { "All", 5, 10, 15, "Custom" }) do
			depths[i] = tostring(v)
		end
		return {
			stats = stats,
			stat = chosen,
			depths = depths,
			depth = b.calcsTab.nodePowerMaxDepth or s.json.null,
			depthHint = tt.controls.nodePowerMaxDepthSelect and tt.controls.nodePowerMaxDepthSelect.tooltipText or "",
			specs = specNames(tt),
			activeSpec = tt.activeSpec,
			compare = tt.isComparing and tt.activeCompareSpec or 0,
			running = job ~= nil,
		}
	end

	-- Starts the power of every node for stat `stat` (1-based in `read`'s list) within `depth` points of the tree (null:
	-- all), as TreeTab:SetPowerCalc and the depth drop-down set it; `step` goes on with it.
	function ops.start(a)
		local b = s.build()
		local stat = assert(statList()[tonumber(a.stat) or 1], "no such stat")
		local calcs = b.calcsTab
		calcs.powerStat = stat
		calcs.nodePowerMaxDepth = tonumber(a.depth)
		-- BuildPower's restart, without its frames: POB's own resumes stay off while the heat map is not shown in POB
		calcs.powerBuildFlag = false
		calcs.powerMax = nil
		job = {
			-- on the pool's workers when there are any (service/pool.lua), the same calculation
			co = s.pool and s.pool.builder(b) or coroutine.create(calcs.PowerBuilder),
			revision = b.outputRevision,
			spec = b.spec,
			stat = stat,
			progress = 0,
		}
		return { progress = 0 }
	end

	-- Resumes the calculation `start` began for about `budget` ms (250): `{ progress }` (0 to 100) while it runs,
	-- `{ done, heat, report, stat }` when it is done; `{ stale }` when the build changed meanwhile (start again).
	function ops.step(a)
		local b = s.build()
		assert(job, "no node power is being calculated")
		if b.outputRevision ~= job.revision or b.spec ~= job.spec then
			job = nil
			return { stale = true }
		end
		local calcs = b.calcsTab
		-- PowerBuilder reports its progress to TreeTab's toast: here, to the answer
		local callback = b.powerBuilderProgressCallback
		b.powerBuilderProgressCallback = function(percent)
			job.progress = percent or job.progress
		end
		local budget = tonumber(a.budget) or 250
		local started = GetTime()
		local function resume()
			local ok, err
			repeat
				ok, err = coroutine.resume(job.co, calcs)
			until not ok or coroutine.status(job.co) == "dead" or GetTime() - started >= budget
			return ok, err
		end
		local restore = splitKeys(b)
		local done, ok, err
		if job.stat.stat == "FullDPS" then
			done, ok, err = pcall(resume)
		else
			done, ok, err = pcall(s.awayFromTree, "CALCS", resume)
		end
		restore()
		if not done then
			ok, err = false, ok
		end
		b.powerBuilderProgressCallback = callback
		if not ok then
			job = nil
			error(err, 0)
		end
		if coroutine.status(job.co) ~= "dead" then
			return { progress = job.progress }
		end
		local stat = job.stat
		job = nil
		return {
			done = true,
			stat = { label = stat.label, stat = stat.stat or s.json.null },
			heat = heat(b, stat),
			report = report(b, stat),
			-- the label PowerReportListControl:SetReport shows for a stat it has no report of
			unsupported = not stat.stat and ("^7\"" .. stat.label .. "\" not supported.  Select a specific stat from the dropdown.") or s.json.null,
		}
	end

	-- Drops the calculation running, as turning "Show Node Power" off leaves it.
	function ops.stop()
		job = nil
		if s.pool then
			s.pool.cancel()
		end
		return { }
	end

	-- Compares the tree with spec `index` (1-based; 0 stops), as TreeTab's "Compare:" check box and list do. Answers
	-- `{ compare, tint, lit, lines }`: PassiveTreeView:GetCompareNodeColor's colour of each node it colours (`[id,
	-- 0xRRGGBB]` in pairs), the nodes allocated only in the compared tree (drawn allocated), and the spec list's tooltip
	-- for it (its class, points and "Switching to this tree will give you:").
	function ops.compare(a)
		local b = s.build()
		local tt = treeTab()
		local index = tonumber(a.index) or 0
		if index < 1 or not tt.specList[index] then
			if tt.isComparing then
				s.act(tt.controls.compareCheck, false)
			end
			tt.viewer.compareSpec = nil
			return { compare = 0, tint = { }, lit = { }, lines = { } }
		end
		if not tt.isComparing then
			s.act(tt.controls.compareCheck, true)
		end
		tt:SetCompareSpec(index)
		-- as TreeTab:Draw hands it to its viewer
		local cmp = tt.specList[tt.activeCompareSpec]
		tt.viewer.compareSpec = cmp
		local tint, lit = { }, { }
		for id, node in pairs(b.spec.nodes) do
			local cNode = cmp.nodes[id]
			if cNode then
				local r, g, bl = tt.viewer:GetCompareNodeColor(node, cNode, b.spec, b, "default")
				if r ~= "default" then
					tint[#tint + 1] = id
					tint[#tint + 1] = rgb(r, g, bl)
				end
				if cNode.alloc and not node.alloc then
					lit[#lit + 1] = id
				end
			end
		end
		local lines = tooltipLines(function(tip)
			tt.controls.specSelect.tooltipFunc(tip, "HOVER", tt.activeCompareSpec, tt.specList[tt.activeCompareSpec])
		end)
		return { compare = tt.activeCompareSpec, tint = tint, lit = lit, lines = lines }
	end

	-- Planning N points ("power.plan*"): the passives worth taking with a budget of points for one stat, one pick at a
	-- time, each pick valued with the picks before it taken (they change each other's worth, and the paths to the
	-- others). A greedy knapsack, as pob-redux's `plan_points` (MIT) plans: a shortlist of the passives most worth their
	-- path within the budget, then in each round every one of them with its path, on top of the picks so far, by POB's
	-- misc calculator (CalcsTab:GetMiscCalculator, the path an `addNodes` override); the best gain per point is taken.
	-- The build is never changed: the picks are only in the overrides, and the paths to the others are found here, as
	-- PassiveSpec:BuildAllDependsAndPaths finds them, with the picks counted allocated. `planApply` allocates a plan.
	--
	-- A pick keeps the build's budget (budget.lua: attribute requirements, reservations, costs, capped resistances) unless
	-- `floors` is off; PoE2's attribute passives on a way are taken as the attribute a requirement lacks, else the one that raises the
	-- stat most. The whole plan is calculated once more at the end, on a copy of the tree with it allocated.
	local plan

	-- How many passives the rounds weigh; the most worth their path, then the most per point.
	local PLAN_SHORTLIST, PLAN_BY_TOTAL = 48, 32

	-- PassiveSpec:BuildAllDependsAndPaths's multi-source 0-1 BFS (PoE2's BuildNodePathsToRootNodes), with the nodes of
	-- `planned` (a set of nodes) allocated too. Allocating for the main tree: PoE2's weapon set passives are neither a
	-- start nor a way through. Answers each reachable node's distance and the node it is reached from.
	local function planPaths(sp, planned)
		local function taken(n)
			return planned[n] or (n.alloc and (n.allocMode or 0) == 0)
		end
		local function unlocked(n)
			if not n.unlockConstraint then
				return true
			end
			for _, id in ipairs(n.unlockConstraint.nodes) do
				local u = sp.nodes[id]
				if not (u and taken(u)) then
					return false
				end
			end
			return true
		end
		local dist, prev = { }, { }
		local q, first, last = { }, 1, 0
		for _, n in pairs(sp.nodes) do
			if taken(n) and (planned[n] or #(n.intuitiveLeapLikesAffecting or { }) == 0 or n.connectedToStart) then
				dist[n] = 0
				last = last + 1
				q[last] = n
			end
		end
		while first <= last do
			local n = q[first]
			first = first + 1
			if unlocked(n) and n.type ~= "Mastery" then
				local d = dist[n]
				for _, o in ipairs(n.linked or { }) do
					local w = taken(o) and 0 or 1
					local via = d + w
					if via < (dist[o] or math.huge) and o.type ~= "ClassStart" and o.type ~= "AscendClassStart"
						and not (o.alloc and (o.allocMode or 0) ~= 0)
						and (n.ascendancyName == o.ascendancyName or (d == 0 and not o.ascendancyName)) and unlocked(o) then
						dist[o] = via
						prev[o] = n
						if w == 0 then
							first = first - 1
							q[first] = o
						else
							last = last + 1
							q[last] = o
						end
					end
				end
			end
		end
		-- the nodes to allocate for `n`, from the tree out to `n`, and how many: as PowerBuilder counts it, a passive in
		-- the radius of an allocated Intuitive Leap-like jewel takes itself only
		return function(n)
			for _, leap in ipairs(n.intuitiveLeapLikesAffecting or { }) do
				if leap.alloc or planned[leap] then
					return { n }, 1
				end
			end
			if not dist[n] then
				return nil
			end
			local path = { }
			local at = n
			while at do
				if not taken(at) then
					table.insert(path, 1, at)
				end
				at = prev[at]
			end
			return path, #path
		end
	end

	-- A passive a plan may aim for: unallocated, with stats of its own, not an ascendancy's, a mastery (its effect is
	-- chosen), a jewel socket, a passive of several kinds (PoE2's), or a keystone unless asked.
	local function planTarget(sp, granted, n, keystones)
		local t = n.type
		local tree = sp.tree.nodes[n.id]
		return not n.alloc and not granted[n.id] and type(n.modKey) == "string" and n.modKey ~= ""
			and t ~= "ClassStart" and t ~= "AscendClassStart" and t ~= "Mastery" and t ~= "Socket"
			and (keystones or t ~= "Keystone") and not n.ascendancyName and not n.isMultipleChoiceOption
			and not (tree and tree.options and not n.isAttribute)
	end

	-- Allocates a plan's steps (each its node ids, from the tree out) in tree `sp`, for the main tree, attribute passives as
	-- `choices` (by id, as text; the rest as POB takes them). Whether every one was.
	local function planAllocate(sp, steps, choices)
		local mode = sp.allocMode
		if mode ~= nil then
			sp.allocMode = 0
		end
		local ok, res = pcall(function()
			local chosen = false
			for _, ids in ipairs(steps) do
				-- a path no longer joining the tree leaves its passives unallocated (BuildAllDependsAndPaths prunes them), which
				-- the check below finds
				local fresh, target = { }, nil
				for _, id in ipairs(ids) do
					target = assert(sp.nodes[tonumber(id)], "no such passive")
					if not target.alloc then
						fresh[#fresh + 1] = target
					end
				end
				if target and not target.alloc then
					sp:AllocNode(target, fresh)
					for _, n in ipairs(fresh) do
						local choice = n.alloc and n.isAttribute and tonumber(choices[tostring(n.id)])
						if choice then
							sp:SwitchAttributeNode(n.id, choice)
							chosen = true
						end
					end
				end
			end
			if chosen then
				sp:BuildAllDependsAndPaths()
			end
			for _, ids in ipairs(steps) do
				for _, id in ipairs(ids) do
					if not sp.nodes[tonumber(id)].alloc then
						return false
					end
				end
			end
			return true
		end)
		if mode ~= nil then
			sp.allocMode = mode
		end
		if not ok then
			error(res, 0)
		end
		return res
	end

	-- The plan's coroutine: `job.steps` grows a pick at a time, `job.progress` 0 to 100.
	local function planner(job)
		local b = s.build()
		local sp = b.spec
		local calcs = b.calcsTab
		local stat = job.stat
		local useFullDPS = stat.stat == "FullDPS"
		local miscCalc, calcBase = calcs:GetMiscCalculator()
		-- as PowerBuilder asks it (PoE2's calculator takes the last two: only Full DPS read, no EHP unless the stat needs it)
		local fast = useFullDPS and calcBase.FullDPS and { fullDPSOnly = true } or nil
		local skipEHP = not stat.requiresEHP
		local function calc(nodes)
			local out = miscCalc({ addNodes = nodes }, useFullDPS, fast, skipEHP)
			coroutine.yield()
			return out
		end
		local granted = calcs.mainEnv and calcs.mainEnv.grantedPassives or { }
		local budget = job.budget

		-- PoE2's attribute passives: `taken` is each planned one's choice
		local copy = s.passives.copier(sp)
		local taken = { }
		local function override(set, choices)
			local nodes = { }
			for n in pairs(set) do
				nodes[copy(n, 0, choices and choices[n.id] or taken[n.id])] = true
			end
			return nodes
		end
		local function union(set, path)
			local nodes = { }
			for n in pairs(set) do
				nodes[n] = true
			end
			for _, n in ipairs(path) do
				nodes[n] = true
			end
			return nodes
		end
		-- the attribute worth most for the stat on top of `planned`, found on one attribute passive: the one last chosen in
		-- the tree (Strength before one is) when none raises it
		local function bestAttribute(planned, now)
			local sample
			for _, n in pairs(sp.nodes) do
				if n.isAttribute and not n.alloc and not planned[n] and (not sample or n.id < sample.id) then
					sample = n
				end
			end
			local choices = sample and s.passives.choices(sp, sample) or { }
			if #choices == 0 then
				return nil
			end
			local best, most = nil, 0
			for _, c in ipairs(choices) do
				local gain = calcs:CalculatePowerStat(stat, calc(override(union(planned, { sample }), { [sample.id] = c.index })), now)
				if gain > most then
					best, most = c.index, gain
				end
				if not best and c.index == (sp.attributeIndex or 1) then
					best = c.index
				end
			end
			return best or choices[1].index
		end
		-- the calculation a pick is judged by: all of the output, its EHP too
		local function whole(nodes)
			local out = miscCalc({ addNodes = nodes }, useFullDPS, nil, false)
			coroutine.yield()
			return out
		end
		local was = s.budget.of(calcBase)
		local function ehpOf(out)
			local v = out.TotalEHP
			return type(v) == "number" and v == v and v < math.huge and v or 0
		end
		local baseEHP = ehpOf(calcBase)
		job.baseEHP = baseEHP

		-- the shortlist: each passive within the budget alone (one calculation per stats, as PowerBuilder caches), its
		-- path's worth taken as the sum of its passives'
		local pathOf = planPaths(sp, { })
		local reach, single, cache = { }, { }, { }
		local best0 = bestAttribute({ }, calcBase)
		for _, n in pairs(sp.nodes) do
			local path, d = pathOf(n)
			if path and d >= 1 and d <= budget and (n.isAttribute or type(n.modKey) == "string" and n.modKey ~= "") and not granted[n.id]
				and n.type ~= "Mastery" and n.type ~= "ClassStart" and n.type ~= "AscendClassStart" and not n.ascendancyName then
				reach[#reach + 1] = n
			end
		end
		for i, n in ipairs(reach) do
			local choices = best0 and #s.passives.choices(sp, n) > 0 and { [n.id] = best0 } or nil
			local key = choices and "attribute" or n.modKey
			if cache[key] == nil then
				cache[key] = calcs:CalculatePowerStat(stat, calc(override({ [n] = true }, choices)), calcBase)
			end
			single[n] = cache[key]
			job.progress = 30 * i / #reach
		end
		local list = { }
		for _, n in ipairs(reach) do
			if planTarget(sp, granted, n, job.keystones) then
				local path, d = pathOf(n)
				local worth = 0
				for _, p in ipairs(path) do
					worth = worth + (single[p] or 0)
				end
				if worth > 0 then
					list[#list + 1] = { node = n, worth = worth, perPoint = worth / d }
				end
			end
		end
		local candidates, chosen = { }, { }
		table.sort(list, function(x, y) return x.worth > y.worth end)
		for i = 1, math.min(PLAN_BY_TOTAL, #list) do
			candidates[#candidates + 1] = list[i].node
			chosen[list[i].node] = true
		end
		table.sort(list, function(x, y) return x.perPoint > y.perPoint end)
		for _, e in ipairs(list) do
			if #candidates >= PLAN_SHORTLIST then
				break
			end
			if not chosen[e.node] then
				candidates[#candidates + 1] = e.node
				chosen[e.node] = true
			end
		end
		job.progress = 30

		-- the rounds: each passive left with its path, on top of the picks so far; the best gain per point is taken
		local planned, current = { }, calcBase
		local remaining, total = budget, 0
		while remaining > 0 and #candidates > 0 do
			pathOf = planPaths(sp, planned)
			local attribute = #job.steps == 0 and best0 or best0 and bestAttribute(planned, current)
			local req = s.budget.of(current).req
			local left, picks = { }, { }
			for i, n in ipairs(candidates) do
				local path, d = pathOf(n)
				if not planned[n] and path then
					left[#left + 1] = n
					if d >= 1 and d <= remaining then
						local choices = s.passives.attributesFor(sp, copy, path, req, attribute)
						for id, c in pairs(taken) do
							choices[id] = c
						end
						local gain = calcs:CalculatePowerStat(stat, calc(override(union(planned, path), choices)), current)
						if gain > 0 then
							picks[#picks + 1] = { node = n, path = path, cost = d, gain = gain, choices = choices }
						end
					end
				end
				job.progress = 30 + 70 * (budget - remaining + i / #candidates) / budget
			end
			candidates = left
			table.sort(picks, function(x, y)
				local a, c = x.gain / x.cost, y.gain / y.cost
				if a ~= c then
					return a > c
				elseif x.gain ~= y.gain then
					return x.gain > y.gain
				end
				return x.node.id < y.node.id
			end)
			local best, blocked
			for _, pick in ipairs(picks) do
				local out = whole(override(union(planned, pick.path), pick.choices))
				local ok, reason = true, nil
				if job.floors then
					ok, reason = s.budget.keeps(s.budget.of(out), was, { resists = true })
				end
				local gain = calcs:CalculatePowerStat(stat, out, current)
				if ok and gain > 0 then
					best, pick.out, pick.gain = pick, out, gain
					break
				elseif not ok then
					blocked = blocked or { reason = reason, node = pick.node }
				end
			end
			if not best then
				-- passives left would raise the stat, and each breaks a floor
				job.blocked = blocked
				break
			end
			for _, p in ipairs(best.path) do
				planned[p] = true
				taken[p.id] = best.choices[p.id]
			end
			local ehp = ehpOf(best.out)
			job.steps[#job.steps + 1] = { node = best.node, path = best.path, cost = best.cost, gain = best.gain, total = total + best.gain,
				value = data.powerStatList.GetFromOutput(best.out, stat), choices = best.choices,
				ehp = ehp - ehpOf(current), ehpTotal = ehp - baseEHP }
			current = best.out
			remaining = remaining - best.cost
			total = total + best.gain
			job.progress = 30 + 70 * (budget - remaining) / budget
		end

		-- the whole plan once more, allocated in a copy of the tree
		if #job.steps > 0 then
			local spec = s.passives.copySpec(sp)
			local steps, choices = { }, { }
			for i, st in ipairs(job.steps) do
				steps[i] = { }
				for k, n in ipairs(st.path) do
					steps[i][k] = n.id
					choices[tostring(n.id)] = st.choices[n.id]
				end
			end
			if planAllocate(spec, steps, choices) then
				local out = miscCalc({ spec = spec }, useFullDPS, nil, false)
				local _, broken = s.budget.keeps(s.budget.of(out), was, { resists = true })
				job.final = {
					gain = calcs:CalculatePowerStat(stat, out, calcBase),
					value = data.powerStatList.GetFromOutput(out, stat),
					ehp = ehpOf(out) - baseEHP,
					broken = broken,
				}
			end
		end
		job.progress = 100
	end

	-- POB's numbers of the stat as TreeTab:BuildPowerReportList formats its power (the sidebar's format of the stat, in
	-- the colour of better or worse); `plain` without the colour.
	local function planFormat(b, stat)
		local ds = { fmt = ".1f" }
		for _, d in ipairs(b.displayStats or { }) do
			if d.stat == stat.stat then
				ds = d
				break
			end
		end
		local mult = (ds.pc or ds.mod) and 100 or 1
		return function(v, plain)
			v = v * mult
			local str = formatNumSep(string.format("%" .. ds.fmt, v))
			if plain then
				return str
			elseif (v > 0 and not ds.lowerIsBetter) or (v < 0 and ds.lowerIsBetter) then
				return colorCodes.POSITIVE .. str
			elseif (v < 0 and not ds.lowerIsBetter) or (v > 0 and ds.lowerIsBetter) then
				return colorCodes.NEGATIVE .. str
			end
			return str
		end
	end

	-- The plan so far, as the page shows it: each step's passive and the nodes it takes (from the tree out), its points,
	-- its gain and the gains so far, and the stat after it.
	local function planSteps(b, job)
		local fmt, ehp = planFormat(b, job.stat), planFormat(b, { stat = "TotalEHP" })
		local out = { }
		for i, st in ipairs(job.steps) do
			local nodes = { }
			for k, n in ipairs(st.path) do
				local choice = st.choices[n.id]
				local option = choice and b.spec.tree.nodes[n.id].options[choice]
				nodes[k] = { id = n.id, name = option and option.dn or n.dn or "", type = n.type or "", attribute = choice }
			end
			out[i] = {
				id = st.node.id,
				name = nodes[#nodes].name,
				type = st.node.type or "",
				nodes = nodes,
				cost = st.cost,
				gain = st.gain,
				gainStr = fmt(st.gain),
				total = st.total,
				totalStr = fmt(st.total),
				value = st.value,
				valueStr = fmt(st.value, true),
				ehp = st.ehp,
				ehpStr = ehp(st.ehp),
				ehpTotal = st.ehpTotal,
				ehpTotalStr = ehp(st.ehpTotal),
			}
		end
		return out
	end

	-- Starts planning `points` (1 to 100) points for stat `stat` (1-based in `read`'s list, a stat of its own: not
	-- "Offence/Defence"); keystones are passed over unless `keystones`, and what would break the build's budget unless
	-- `floors` is false. `planStep` goes on with it.
	function ops.planStart(a)
		local b = s.build()
		local stat = assert(statList()[tonumber(a.stat) or 0], "no such stat")
		assert(stat.stat and not stat.ignoreForNodes, "a plan needs a stat of its own")
		local points = math.floor(tonumber(a.points) or 0)
		assert(points >= 1 and points <= 100, "plan 1 to 100 points")
		local job = {
			revision = b.outputRevision,
			spec = b.spec,
			stat = stat,
			budget = points,
			keystones = a.keystones and true or false,
			floors = a.floors ~= false,
			steps = { },
			progress = 0,
		}
		job.co = coroutine.create(function() planner(job) end)
		plan = job
		return { progress = 0 }
	end

	-- Resumes the plan `planStart` began for about `budget` ms (250): `{ progress, steps }` while it runs, with `done`
	-- (and `spent`, `base`) when it is done, `blocked` (`{ reason, name }`: "attributes", "reservation", "cost" or
	-- "resistances", and the best passive it stopped) when a floor ended it before its points, and `final`, the whole plan
	-- as POB calculates its tree (`broken`: a floor it breaks after all); `{ stale }` when the build changed meanwhile (start again).
	function ops.planStep(a)
		local b = s.build()
		local job = assert(plan, "no plan is being made")
		if b.outputRevision ~= job.revision or b.spec ~= job.spec then
			plan = nil
			return { stale = true }
		end
		local budget = tonumber(a.budget) or 250
		local started = GetTime()
		local function resume()
			local ok, err
			repeat
				ok, err = coroutine.resume(job.co)
			until not ok or coroutine.status(job.co) == "dead" or GetTime() - started >= budget
			return ok, err
		end
		local restore = splitKeys(b)
		local done, ok, err
		if job.stat.stat == "FullDPS" then
			done, ok, err = pcall(resume)
		else
			done, ok, err = pcall(s.awayFromTree, "CALCS", resume)
		end
		restore()
		if not done then
			ok, err = false, ok
		end
		if not ok then
			plan = nil
			error(err, 0)
		end
		local finished = coroutine.status(job.co) == "dead"
		if finished then
			plan = nil
		end
		local spent = 0
		for _, st in ipairs(job.steps) do
			spent = spent + st.cost
		end
		local _, calcBase = b.calcsTab:GetMiscCalculator()
		local fmt, final = planFormat(b, job.stat), job.final
		return {
			progress = job.progress,
			done = finished,
			stat = { label = job.stat.label, stat = job.stat.stat },
			points = job.budget,
			spent = spent,
			base = planFormat(b, job.stat)(data.powerStatList.GetFromOutput(calcBase, job.stat), true),
			steps = planSteps(b, job),
			blocked = job.blocked and { reason = job.blocked.reason, id = job.blocked.node.id, name = job.blocked.node.dn or "" } or nil,
			final = final and {
				gain = final.gain,
				gainStr = fmt(final.gain),
				value = final.value,
				valueStr = fmt(final.value, true),
				ehp = final.ehp,
				ehpStr = planFormat(b, { stat = "TotalEHP" })(final.ehp),
				broken = final.broken,
			} or nil,
		}
	end

	-- Drops the plan being made.
	function ops.planStop()
		plan = nil
		return { }
	end

	-- Allocates a plan (`steps`: each step's node ids, as `planStep` gave them, from the tree out; `attributes`: its
	-- attribute passives' `attribute` by id) for the main tree,
	-- as allocating each step's last passive by its path would: one change, undone as one. Nothing is allocated when a
	-- step no longer joins the tree (the tree changed since): `{ done = false }`.
	function ops.planApply(a)
		local b = s.build()
		local sp = b.spec
		local steps = assert(type(a.steps) == "table" and a.steps, "no steps")
		local before = sp:CreateUndoState()
		local ok, res = pcall(planAllocate, sp, steps, type(a.attributes) == "table" and a.attributes or { })
		if not ok or not res then
			sp:RestoreUndoState(before)
			if not ok then
				error(res, 0)
			end
			return { done = false }
		end
		sp:AddUndoState()
		b.buildFlag = true
		return { done = true }
	end

	return ops
end
