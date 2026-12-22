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
			co = coroutine.create(calcs.PowerBuilder),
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

	return ops
end
