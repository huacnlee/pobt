-- The tree's node power on a pool of Paths of Building ("pool.<op>"; host/pool.rs): the same calculation as POB's
-- calcsTab:PowerBuilder (service/power.lua), cut into chunks of nodes that the pool's workers, each a POB of its own
-- holding the build's XML, and this service calculate side by side. `s` is service.lua's shared table.
--
-- A chunk is calculated by POB's own PowerBuilder, on a build where every node not in it has no `modKey` for the
-- while (PowerBuilder passes over such a node as over one with no stats), so each number is POB's. PowerBuilder
-- calculates once per cache key and gives that to every node of the same key, so nodes sharing a key (or a mastery's
-- effects sharing one with others) go into the same chunk. A worker takes the build's paths from the service (which of
-- two equally short paths POB took can differ in a POB that loaded the build anew), and calculates in the build's
-- view as it is there (service.lua awayFromTree). The answers are put together as PowerBuilder leaves them: every
-- node's power wiped by a PowerBuilder over no node, then each chunk's nodes' power, and the most of each stat over
-- all chunks.
return function(s)
	local ops = { }

	-- A value as Lua source that reads back the same: a number to its last bit (%.17g), infinities and NaN too.
	local function serialize(v, out, depth)
		local t = type(v)
		if t == "number" then
			if v ~= v then
				out[#out + 1] = "(0/0)"
			elseif v == math.huge then
				out[#out + 1] = "(1/0)"
			elseif v == -math.huge then
				out[#out + 1] = "(-1/0)"
			else
				out[#out + 1] = string.format("%.17g", v)
			end
		elseif t == "string" then
			out[#out + 1] = string.format("%q", v)
		elseif t == "boolean" then
			out[#out + 1] = tostring(v)
		elseif t == "table" and depth < 6 then
			out[#out + 1] = "{"
			for k, x in pairs(v) do
				local kt, xt = type(k), type(x)
				if (kt == "number" or kt == "string") and (xt == "number" or xt == "string" or xt == "boolean" or xt == "table") then
					out[#out + 1] = "["
					serialize(k, out, depth + 1)
					out[#out + 1] = "]="
					serialize(x, out, depth + 1)
					out[#out + 1] = ","
				end
			end
			out[#out + 1] = "}"
		else
			out[#out + 1] = "nil"
		end
	end

	local function source(v)
		local out = { "return " }
		serialize(v, out, 0)
		return table.concat(out)
	end

	local function ids(list)
		local out = { }
		for i, node in ipairs(list or { }) do
			out[i] = node.id
		end
		return out
	end

	-- Every node's `modKey` but `keep`'s (by id) and the cluster nodes' but `keepCluster`'s (by name) made "": a
	-- function puts them back.
	local function blank(b, keep, keepCluster)
		local saved = { }
		for id, node in pairs(b.spec.nodes) do
			if not keep[id] and node.modKey ~= "" then
				saved[node] = node.modKey
				node.modKey = ""
			end
		end
		for name, node in pairs(b.spec.tree.clusterNodeMap or { }) do
			if not keepCluster[name] and node.modKey ~= "" then
				saved[node] = node.modKey
				node.modKey = ""
			end
		end
		return function()
			for node, key in pairs(saved) do
				node.modKey = key
			end
		end
	end

	-- Runs PowerBuilder to its end on the nodes `keep` (and cluster nodes `keepCluster`); `pause`, if given, is called
	-- each time it yields (the nodes' keys put back meanwhile).
	local function build(b, keep, keepCluster, pause)
		local calcs = b.calcsTab
		local co = coroutine.create(calcs.PowerBuilder)
		local callback = b.powerBuilderProgressCallback
		while true do
			local restore = blank(b, keep, keepCluster)
			b.powerBuilderProgressCallback = nil
			local ok, err = coroutine.resume(co, calcs)
			b.powerBuilderProgressCallback = callback
			restore()
			if not ok then
				error(err, 0)
			end
			if coroutine.status(co) == "dead" then
				return
			end
			if pause then
				pause()
				callback = b.powerBuilderProgressCallback
			end
		end
	end

	-- One chunk (`{ stat, depth, view, nodes = { { id, path, depends, dist } }, clusters }`) calculated on build `b`;
	-- `worker`: this is a worker's POB, which takes the stat, the view and the paths from the chunk. Answers each
	-- node's power by id, each cluster node's by name, and the most of each stat.
	local function work(b, a, worker, pause)
		local calcs = b.calcsTab
		local keep, keepCluster = { }, { }
		for _, n in ipairs(a.nodes or { }) do
			keep[n.id] = n
		end
		for _, name in ipairs(a.clusters or { }) do
			keepCluster[name] = true
		end
		local put = { }
		if worker then
			calcs.powerStat = assert(data.powerStatList[a.stat], "no such stat")
			calcs.nodePowerMaxDepth = tonumber(a.depth)
			calcs.powerMax = nil
			local view = b.viewMode
			b.viewMode = a.view
			put[#put + 1] = function()
				b.viewMode = view
			end
			put[#put + 1] = s.powerSplitKeys(b)
			local function nodes(list)
				if list == nil or list == s.json.null then
					return nil
				end
				local out = { }
				for i, id in ipairs(list) do
					out[i] = b.spec.nodes[id]
				end
				return out
			end
			for id, n in pairs(keep) do
				local node = b.spec.nodes[id]
				if node then
					local path, depends, dist = node.path, node.depends, node.pathDist
					node.path, node.depends, node.pathDist = nodes(n.path), nodes(n.depends), tonumber(n.dist)
					put[#put + 1] = function()
						node.path, node.depends, node.pathDist = path, depends, dist
					end
				end
			end
		end
		local ok, err = pcall(build, b, keep, keepCluster, pause)
		for i = #put, 1, -1 do
			put[i]()
		end
		if not ok then
			error(err, 0)
		end
		local out = { nodes = { }, clusters = { }, max = { } }
		for id in pairs(keep) do
			local node = b.spec.nodes[id]
			out.nodes[id] = node and node.power or { }
		end
		local clusters = b.spec.tree.clusterNodeMap or { }
		for name in pairs(keepCluster) do
			out.clusters[name] = clusters[name] and clusters[name].power or { }
		end
		for k, v in pairs(calcs.powerMax or { }) do
			if type(v) == "number" then
				out.max[k] = v
			end
		end
		return out
	end

	-- Where two values (of `source`) differ, as a path ("" at the top); nil when they are the same, NaN as NaN.
	local function differs(x, y, path)
		if type(x) == "table" and type(y) == "table" then
			for k, v in pairs(x) do
				local at = differs(v, y[k], path .. "." .. tostring(k))
				if at then
					return at
				end
			end
			for k in pairs(y) do
				if x[k] == nil then
					return path .. "." .. tostring(k)
				end
			end
			return nil
		end
		if x == y or (x ~= x and y ~= y) then
			return nil
		end
		return path
	end

	-- The base the build's calculator measures every node against (CalcsTab's miscCalculator), as Lua source: its
	-- numbers, texts and flags, and its minion's (what POB's power stats read). Its tables of POB's objects (the skill
	-- an attribute requirement comes from, with its mod lists) are left out: their order is the order a POB's tables
	-- happened to take, and differs between two POBs that calculate the same.
	local function base(b)
		local _, calcBase = b.calcsTab:GetMiscCalculator()
		local function scalars(t)
			local out = { }
			for k, v in pairs(type(t) == "table" and t or { }) do
				if type(v) ~= "table" then
					out[k] = v
				end
			end
			return out
		end
		local out = scalars(calcBase)
		out.Minion = calcBase and calcBase.Minion and scalars(calcBase.Minion) or nil
		return source(out)
	end

	-- Whether this worker's build calculates as the service's: its calculator's base the same as `base` (the
	-- service's). A build can calculate otherwise than the same build opened from its XML: PoE2's POB sets the level of
	-- a build levelled automatically after a passive is allocated, with no new calculation, so the base is of the level
	-- before. The service then calculates every chunk itself, as POB would.
	function ops.check(a)
		local mine = assert(loadstring(base(s.build())))()
		local theirs = assert(loadstring(a.base))()
		local at = differs(theirs, mine, "")
		return { same = at == nil, at = at or s.json.null }
	end

	-- A worker's chunk: its answer as Lua source (numbers to the bit).
	function ops.work(a)
		return source(work(s.build(), a, true))
	end

	-- How many workers a calculation uses (0: none): `{ size }`; `size` given sets it for the rest of the run.
	function ops.size(a)
		if a.size ~= nil then
			__pobt_pool("setSize", tonumber(a.size) or 0)
		end
		return { size = __pobt_pool and __pobt_pool("size") or 0 }
	end

	-- The chunks of build `b`'s calculation, as `pool.work`'s arguments; split keys in place (power.lua's step).
	-- Nodes, mastery effects and cluster nodes sharing a cache key of PowerBuilder's are one group, and a group goes
	-- whole into a chunk; a chunk is about `per` calculations.
	local function plan(b, stat, workers)
		local calcs = b.calcsTab
		local depth = calcs.nodePowerMaxDepth
		local tree = b.spec.tree
		-- groups by union-find over the keys
		local parent = { }
		local function find(k)
			while parent[k] ~= k do
				parent[k] = parent[parent[k]]
				k = parent[k]
			end
			return k
		end
		local function key(k)
			if parent[k] == nil then
				parent[k] = k
			end
			return find(k)
		end
		local units = { }
		local function unit(u, keys)
			local root = key(keys[1])
			for i = 2, #keys do
				local other = key(keys[i])
				if other ~= root then
					parent[other] = root
				end
			end
			u.key = keys[1]
			units[#units + 1] = u
		end
		local function within(dist)
			return not depth or (dist or 1000) <= depth
		end
		for id, node in pairs(b.spec.nodes) do
			if node.modKey ~= "" then
				local u = { node = { id = id, path = node.path and ids(node.path) or s.json.null, depends = node.depends and ids(node.depends) or s.json.null, dist = node.pathDist } }
				if node.type == "Mastery" and node.allMasteryOptions then
					local keys, effects = { "M:" .. id }, 0
					for _, me in ipairs(node.masteryEffects or { }) do
						local effect = tree.masteryEffects and tree.masteryEffects[me.effect]
						if effect then
							-- as PowerBuilder's buildMasteryEffectNode keys it
							local en = { id = node.id, type = node.type, name = node.name, sd = { } }
							for i, sd in ipairs(effect.sd or { }) do
								en.sd[i] = sd
							end
							tree:ProcessStats(en)
							if en.modKey ~= "" then
								keys[#keys + 1] = "A:" .. en.modKey
								effects = effects + 1
							end
						end
					end
					u.weight = within(node.pathDist) and effects * 2 or 0.02
					unit(u, keys)
				elseif node.alloc then
					u.weight = within(node.pathDist) and 2 or 0.02
					unit(u, { "R:" .. node.modKey })
				else
					u.weight = within(node.pathDist) and ((node.pathDist or 1000) > 1 and 2 or 1) or 0.02
					unit(u, { "A:" .. node.modKey })
				end
			end
		end
		for name, node in pairs(tree.clusterNodeMap or { }) do
			if node.modKey ~= "" then
				unit({ cluster = name, weight = 1 }, { "A:" .. node.modKey })
			end
		end
		local groups, byRoot = { }, { }
		for _, u in ipairs(units) do
			local root = find(u.key)
			local g = byRoot[root]
			if not g then
				g = { weight = 0, units = { } }
				byRoot[root] = g
				groups[#groups + 1] = g
			end
			g.units[#g.units + 1] = u
			g.weight = g.weight + u.weight
		end
		-- heaviest first, so the last chunks taken are small
		table.sort(groups, function(x, y) return x.weight > y.weight end)
		local total = 0
		for _, g in ipairs(groups) do
			total = total + g.weight
		end
		local per = math.max(4, math.min(24, total / ((workers + 1) * 4)))
		local chunks, chunk = { }, nil
		for _, g in ipairs(groups) do
			if not chunk or chunk.weight >= per then
				chunk = { weight = 0, args = { stat = stat, depth = depth or s.json.null, view = b.viewMode, nodes = { }, clusters = { } } }
				chunks[#chunks + 1] = chunk
			end
			chunk.weight = chunk.weight + g.weight
			for _, u in ipairs(g.units) do
				if u.cluster then
					chunk.args.clusters[#chunk.args.clusters + 1] = u.cluster
				else
					chunk.args.nodes[#chunk.args.nodes + 1] = u.node
				end
			end
		end
		local out = { }
		for i, c in ipairs(chunks) do
			out[i] = s.json.encode(c.args)
		end
		return out
	end

	-- Puts the chunks' answers on build `b` as PowerBuilder leaves its nodes.
	local function merge(b, answers)
		local calcs = b.calcsTab
		-- every node's power wiped (and each mastery's effects made a table) as PowerBuilder does, the most at 0
		build(b, { }, { })
		calcs.pathPowerQueue = nil
		local max = calcs.powerMax
		local clusters = b.spec.tree.clusterNodeMap or { }
		local function put(power, from)
			wipeTable(power)
			for k, v in pairs(from) do
				power[k] = v
			end
		end
		for _, answer in ipairs(answers) do
			for id, power in pairs(answer.nodes) do
				local node = b.spec.nodes[id]
				if node then
					put(node.power, power)
				end
			end
			for name, power in pairs(answer.clusters) do
				local node = clusters[name]
				if node then
					node.power = node.power or { }
					put(node.power, power)
				end
			end
			for k, v in pairs(answer.max) do
				max[k] = math.max(max[k] or 0, v)
			end
		end
	end

	-- The calculation of power.lua's `start` on the pool, as a coroutine power.lua's `step` resumes as it would
	-- PowerBuilder's; nil when there is no pool (none wanted, or a stat not of POB's list), for PowerBuilder itself.
	local function builder(b)
		local size = __pobt_pool and __pobt_pool("size") or 0
		local calcs = b.calcsTab
		local stat
		for i, entry in ipairs(data.powerStatList) do
			if entry == calcs.powerStat then
				stat = i
			end
		end
		if size < 1 or not stat or not calcs.mainEnv then
			return nil
		end
		return coroutine.create(function()
			local chunks = plan(b, stat, size)
			local xml = assert(b:SaveDB("code"), "Path of Building could not save the build")
			__pobt_pool("submit", xml, chunks, base(b))
			local total, left = #chunks, #chunks
			local answers = { }
			local function progress()
				if b.powerBuilderProgressCallback then
					b.powerBuilderProgressCallback(math.floor((total - left) / math.max(total, 1) * 100))
				end
			end
			while true do
				-- this service takes a chunk too while there is one (all of them, if no worker could start)
				local text = __pobt_pool("take")
				if text then
					-- a copy: the next PowerBuilder here wipes the nodes' power
					answers[#answers + 1] = assert(loadstring(source(work(b, s.json.decode(text), false, function()
						progress()
						coroutine.yield()
					end))))()
					__pobt_pool("done")
				end
				local got, open = __pobt_pool("poll", text and 0 or 20)
				for _, a in ipairs(got) do
					answers[#answers + 1] = assert(loadstring(a))()
				end
				left = open
				if left == 0 then
					break
				end
				progress()
				coroutine.yield()
			end
			merge(b, answers)
		end)
	end

	-- Tests (tests/power_pool.rs): every node's power and the most of each stat as they are now (`snapshot`), and
	-- how they differ from it (`compare`): the values differing in any bit, and by more than 1e-6.
	local snapshot
	local function current(b)
		local out = { nodes = { }, clusters = { }, max = b.calcsTab.powerMax or { } }
		for id, node in pairs(b.spec.nodes) do
			out.nodes[id] = node.power
		end
		for name, node in pairs(b.spec.tree.clusterNodeMap or { }) do
			out.clusters[name] = node.power
		end
		return assert(loadstring(source(out)))()
	end

	function ops.snapshot()
		snapshot = current(s.build())
		return { }
	end

	function ops.compare()
		local now = current(s.build())
		local compared, differ, mismatch, examples = 0, 0, 0, { }
		local function cmp(path, x, y)
			if type(x) == "table" or type(y) == "table" then
				x = type(x) == "table" and x or { }
				y = type(y) == "table" and y or { }
				for k, v in pairs(x) do
					cmp(path .. "." .. tostring(k), v, y[k])
				end
				for k, v in pairs(y) do
					if x[k] == nil then
						cmp(path .. "." .. tostring(k), nil, v)
					end
				end
				return
			end
			compared = compared + 1
			if x == y or (x ~= x and y ~= y) then
				return
			end
			differ = differ + 1
			local nx, ny = tonumber(x), tonumber(y)
			if not (type(x) == "number" and type(y) == "number" and math.abs(nx - ny) <= 1e-6) then
				mismatch = mismatch + 1
				if #examples < 12 then
					examples[#examples + 1] = path .. ": " .. tostring(x) .. " / " .. tostring(y)
				end
			end
		end
		cmp("", snapshot, now)
		return { compared = compared, differ = differ, mismatch = mismatch, examples = examples }
	end

	-- The pool's work dropped (power.lua's `stop`): the workers take no more of its chunks.
	local function cancel()
		if __pobt_pool then
			__pobt_pool("cancel")
		end
	end

	s.pool = { builder = builder, cancel = cancel }

	return ops
end
