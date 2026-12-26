-- Which passives to refund and what to take instead ("respec.<op>"): up to N points of the tree refunded and spent again,
-- for more damage, more effective HP, or the same build with points to spare. `s` is service.lua's shared table.
--
-- A bounded greedy search: passives that cost the goal nothing are refunded and their points spent; then the weakest are
-- traded for better ones while a trade helps; then the cheapest few are refunded at once and all spent. Path of Building
-- calculates every candidate (its addNodes and removeNodes overrides: the build is never changed), and the plan answered
-- is calculated once more on a copy of the tree with it allocated: only those numbers are shown. It is the best plan
-- found, not a proven best.
--
-- What a plan holds to: the build's budget (budget.lua: attribute requirements, reservations, costs, capped resistances)
-- unless `floors` is off; with the goal "dps" at most 2% less effective HP, with "ehp" at most 2% less damage, with
-- "no_loss" neither less; the same with each other weapon set the build uses (PoE2), which the shared passives serve too.
-- It leaves alone the class start, ascendancies, keystones, masteries, cluster jewels' passives, sockets holding jewels,
-- passives a jewel or item grants, tattoos, passives of several kinds, those POB cannot calculate, and, unless
-- `refundWaiting`, those that wait for a condition the configuration has off (conditions.lua): POB shows less than they
-- give. The refunds come first, the outermost first, then the passives taken, each joining the tree: as the game takes them.
--
-- PoE2's weapon sets follow PassiveSpec:CanPathThroughAllocMode: a passive of the main tree needs a path of the main tree,
-- one of a weapon set may use its own set's too. Only the main tree's and the main skill's set's are changed, and a point
-- goes back where it came from.
--
-- Ported from Path of Assistant (backend/app/passive_respec.py and its headless.lua, MIT, Copyright (c) 2026 Arif Taha
-- Bülbül).
return function(s)
	local ops = { }

	local MAX_POINTS = 20
	-- how long the search may calculate, in seconds
	local SECONDS = 30
	-- how many passives a round tries: ones not measured yet, and the best of those measured before
	local FIRST_CANDIDATES, NEW_CANDIDATES, KNOWN_CANDIDATES = 350, 30, 70
	local SWAP_SIDE, CHECKS_PER_STEP, FALLBACK_PLANS = 10, 8, 5
	-- "no loss" allows for rounding only; the other goals' other number may fall this much (percent)
	local NO_LOSS, OTHER_FLOOR = -0.001, -2
	local TIE_BREAK, MIN_GAIN = 0.05, 0.1

	-- raised when the search is out of time: the best of what was finished is answered
	local OUT = { }

	-- The search running.
	local job

	local function pct(before, after)
		before, after = before or 0, after or 0
		return before > 0 and (after / before - 1) * 100 or 0
	end

	local function finite(v)
		return type(v) == "number" and v == v and v < math.huge and v > -math.huge and v or nil
	end

	-- Whether two outputs hold the same numbers, a minion's too.
	local sameNumbers
	function sameNumbers(x, y)
		for k, v in pairs(x) do
			if finite(v) and math.abs((finite(y[k]) or 0) - v) > 1e-6 then
				return false
			end
		end
		return not x.Minion or (y.Minion ~= nil and sameNumbers(x.Minion, y.Minion))
	end

	local function isCluster(sp, node)
		return not sp.tree.nodes[node.id] or node.expansionJewel ~= nil
	end

	-- A passive with a line POB has no calculation for (shown red or grey in it).
	local function uncalculated(node)
		for i in ipairs(node.sd or { }) do
			local mod = node.mods and node.mods[i]
			if not mod or not mod.list or mod.extra or (#mod.list == 0 and not mod.combined) then
				return true
			end
		end
		return false
	end

	local function special(node)
		return node.type == "Mastery" or node.isFreeAllocate or node.isGrantedPassive or node.unlockConstraint
			or node.variantRequirement or node.isMultipleChoice or node.isMultipleChoiceOption or node.isMultipleChoiceVariant
			or node.isOnlyWeaponSet or #(node.intuitiveLeapLikesAffecting or { }) > 0
	end

	-- Whether an allocated passive is never refunded; "unknown" when it is for POB not calculating it.
	local function locked(sp, node, unlockers)
		local b = s.build()
		if node.type == "ClassStart" or node.type == "AscendClassStart" or node.ascendancyName or node.type == "Keystone"
			or special(node) or unlockers[node.id] or isCluster(sp, node) or (sp.hashOverrides[node.id] and not node.isAttribute) then
			return true
		end
		if node.type == "Socket" or node.containJewelSocket then
			local slot = b.itemsTab.sockets and b.itemsTab.sockets[node.id]
			if not slot or (slot.selItemId or 0) ~= 0 or (sp.jewels[node.id] or 0) ~= 0 then
				return true
			end
		end
		return uncalculated(node) and "unknown" or false
	end

	-- Whether an unallocated passive may be taken or walked through.
	local function takeable(sp, node)
		return not (node.type == "ClassStart" or node.type == "AscendClassStart" or node.type == "Keystone" or node.ascendancyName
			or special(node) or isCluster(sp, node) or (sp.hashOverrides[node.id] and not node.isAttribute))
	end

	-- The weapon sets besides `active` the build has passives or weapons for (PoE2).
	local function otherSets(b, active)
		local out, used = { }, { }
		if not active then
			return out
		end
		for _, node in pairs(b.spec.allocNodes) do
			used[node.allocMode or 0] = true
		end
		for _, slot in pairs(b.itemsTab.slots) do
			if slot.weaponSet and (slot.selItemId or 0) ~= 0 and not slot.nodeId then
				used[slot.weaponSet] = true
			end
		end
		local count = b.itemsTab.GetWeaponSetCount and b.itemsTab:GetWeaponSetCount() or 2
		for set in pairs(used) do
			if set > 0 and set ~= active and set <= count then
				out[#out + 1] = set
			end
		end
		table.sort(out)
		return out
	end

	-- A plan: `add` a list of `{ id, mode, attribute }` in the order picked, `remove` a set of ids and its size.
	local function planKey(plan)
		local list = { }
		for id in pairs(plan.remove) do
			list[#list + 1] = "-" .. id
		end
		for _, a in ipairs(plan.add) do
			list[#list + 1] = a.id .. ":" .. a.mode .. ":" .. (a.attribute or 0)
		end
		table.sort(list)
		return table.concat(list, " ")
	end
	local function newPlan(add, remove)
		local n = 0
		for _ in pairs(remove) do
			n = n + 1
		end
		local plan = { add = add, remove = remove, removed = n }
		plan.key = planKey(plan)
		return plan
	end
	local function withRemoved(plan, ids)
		local remove = { }
		for id in pairs(plan.remove) do
			remove[id] = true
		end
		for id in pairs(ids) do
			remove[id] = true
		end
		return newPlan(plan.add, remove)
	end

	-- The search, run as a coroutine that yields after each calculation.
	local function search(job)
		local b = s.build()
		local sp = b.spec
		local nodes = sp.nodes
		local env = b.calcsTab.mainEnv
		local miscCalc, calcBase = b.calcsTab:GetMiscCalculator()
		local useFullDPS = job.full
		local copy = s.passives.copier(sp)
		local active = sp.allocMode ~= nil and (env.weaponSet or 1) or nil
		local granted = env.grantedPassives or { }

		-- the numbers a plan is judged by, taken at once
		local function numbers(out)
			local minion = out.Minion
			local dps = job.dpsStat == "Minion" and minion and minion.CombinedDPS or out[job.dpsStat]
			return {
				dps = finite(dps) or 0,
				ehp = finite(out.TotalEHP) or 0,
				minionLife = minion and finite(minion.Life) or nil,
				budget = s.budget.of(out),
			}
		end
		local function rawCalc(override, set)
			override.weaponSet = set
			return miscCalc(override, useFullDPS, nil, false)
		end
		-- `free`: outside the search's time
		local function calc(override, set, free)
			if not free and (job.used + (GetTime() - job.resumed) > job.limit or job.evaluations >= job.most) then
				error(OUT, 0)
			end
			local ok, out = pcall(rawCalc, override, set)
			job.evaluations = job.evaluations + 1
			local res = ok and numbers(out) or false
			coroutine.yield()
			return res, ok and out or nil
		end
		local base = numbers(calcBase)

		-- what of the tree may change
		local allocated, starts, lock = { }, { }, { }
		local unlockers = { }
		for _, node in pairs(sp.allocNodes) do
			for _, id in ipairs(node.unlockConstraint and node.unlockConstraint.nodes or { }) do
				unlockers[id] = true
			end
			if node.variantRequirement and node.variantRequirement.nodeId then
				unlockers[node.variantRequirement.nodeId] = true
			end
		end
		local ids = { }
		for id in pairs(sp.allocNodes) do
			ids[#ids + 1] = id
		end
		table.sort(ids)
		for _, id in ipairs(ids) do
			local node = nodes[id]
			allocated[id] = node.allocMode or 0
			if node.type == "ClassStart" or node.type == "AscendClassStart" then
				starts[id] = true
			end
			lock[id] = locked(sp, node, unlockers)
			if lock[id] == "unknown" then
				job.unknown[#job.unknown + 1] = { id = id, name = node.dn or "" }
			end
		end
		local pools = { [0] = true }
		if active then
			pools[active] = true
		end

		-- a passive that gives more with what it waits for on: refunding it only looks free
		if not job.refundWaiting then
			for _, id in ipairs(ids) do
				local node = nodes[id]
				local missing = not lock[id] and pools[allocated[id]] and s.conditions.ofNode(node)
				if missing then
					local function worth()
						local with, without = numbers(rawCalc({ })), numbers(rawCalc({ removeNodes = { [node] = true } }))
						return with.dps - without.dps, with.ehp - without.ehp, (with.minionLife or 0) - (without.minionLife or 0)
					end
					local dps, ehp, life = worth()
					coroutine.yield()
					local ok, dps2, ehp2, life2 = pcall(s.conditions.with, missing, worth)
					coroutine.yield()
					if not ok or dps2 > dps + 1e-6 or ehp2 > ehp + 1e-6 or life2 > life + 1e-6 then
						lock[id] = "waiting"
						job.waiting[#job.waiting + 1] = { id = id, name = node.dn or "", conditions = missing.names }
					end
				end
			end
		end

		-- which of `taken` (id → weapon set) join a start: a mastery is no way through
		local function connected(taken)
			local out = { }
			local modes = { [0] = true }
			for _, mode in pairs(taken) do
				modes[mode] = true
			end
			for mode in pairs(modes) do
				local seen, queue, first = { }, { }, 1
				for id in pairs(starts) do
					if taken[id] then
						seen[id] = true
						queue[#queue + 1] = nodes[id]
					end
				end
				while queue[first] do
					local node = queue[first]
					first = first + 1
					if node.type ~= "Mastery" then
						for _, other in ipairs(node.linked or { }) do
							local m = taken[other.id]
							if not seen[other.id] and (m == 0 or m == mode) then
								seen[other.id] = true
								queue[#queue + 1] = other
							end
						end
					end
				end
				for id in pairs(seen) do
					if taken[id] == mode then
						out[id] = true
					end
				end
			end
			return out
		end
		-- passives only a jewel or an item keeps: never judged by their path
		local loose = { }
		do
			local joined = connected(allocated)
			for id in pairs(allocated) do
				loose[id] = not joined[id] or nil
			end
		end
		local function isConnected(taken)
			local joined = connected(taken)
			for id in pairs(taken) do
				if not joined[id] and not loose[id] then
					return false
				end
			end
			return true
		end
		local function takenOf(plan)
			local out = { }
			for id, mode in pairs(allocated) do
				if not plan.remove[id] then
					out[id] = mode
				end
			end
			for _, a in ipairs(plan.add) do
				out[a.id] = a.mode
			end
			return out
		end
		-- joined at the end, and in between, when all is refunded and nothing taken yet
		local function playable(plan)
			return isConnected(takenOf(newPlan({ }, plan.remove))) and isConnected(takenOf(plan))
		end

		-- each refundable passive with the ones that lose their way without it, a set of ids each, at most `limit`
		local function branches(plan, limit)
			local kept = takenOf(newPlan({ }, plan.remove))
			local out, seen = { }, { }
			for _, id in ipairs(ids) do
				if kept[id] and not loose[id] and pools[kept[id]] and not lock[id] then
					local branch, n = { [id] = true }, 1
					while n <= limit do
						local rest = { }
						for k, v in pairs(kept) do
							if not branch[k] then
								rest[k] = v
							end
						end
						local joined, cut = connected(rest), false
						for k in pairs(rest) do
							if not joined[k] and not loose[k] then
								branch[k], n, cut = true, n + 1, true
							end
						end
						if not cut then
							break
						end
					end
					local good = n <= limit
					for k in pairs(branch) do
						good = good and not lock[k] and pools[kept[k]]
					end
					if good and #plan.add > 0 then
						good = isConnected(takenOf(withRemoved(plan, branch)))
					end
					if good then
						local next = withRemoved(plan, branch)
						if not seen[next.key] then
							seen[next.key] = true
							out[#out + 1] = { plan = next, cost = n }
						end
					end
				end
			end
			return out
		end

		-- the shortest way to each passive within `limit` points for weapon set `mode`: `{ node, path }` (the nodes, from the
		-- tree out), the nearest first
		local function paths(plan, mode, limit)
			local taken = takenOf(plan)
			local queue, first, prev, dist = { }, 1, { }, { }
			local sources = { }
			for id, m in pairs(taken) do
				local node = nodes[id]
				if (m == 0 or m == mode) and not loose[id] and not node.ascendancyName and node.type ~= "AscendClassStart" and node.type ~= "Mastery" then
					sources[#sources + 1] = id
				end
			end
			table.sort(sources)
			for i, id in ipairs(sources) do
				queue[i] = nodes[id]
				dist[nodes[id]] = 0
			end
			local out = { }
			while queue[first] do
				local node = queue[first]
				first = first + 1
				if dist[node] > 0 then
					local path, at = { }, node
					while dist[at] > 0 do
						table.insert(path, 1, at)
						at = prev[at]
					end
					out[#out + 1] = { node = node, path = path }
				end
				if dist[node] < limit then
					for _, other in ipairs(node.linked or { }) do
						if not dist[other] and not taken[other.id] and not other.alloc and takeable(sp, other)
							and not (mode ~= 0 and s.passives.shared(other)) then
							dist[other], prev[other] = dist[node] + 1, node
							queue[#queue + 1] = other
						end
					end
				end
			end
			return out
		end

		-- the refunds from the outermost in, and the passives taken each joined to what is there when it is taken
		local function removeOrder(plan)
			local have, left, out = { }, { }, { }
			for id, mode in pairs(allocated) do
				have[id] = mode
			end
			for id in pairs(plan.remove) do
				left[#left + 1] = id
			end
			table.sort(left)
			while #left > 0 do
				local pick
				for i, id in ipairs(left) do
					local mode = have[id]
					have[id] = nil
					if isConnected(have) then
						pick = i
						break
					end
					have[id] = mode
				end
				assert(pick, "no order to refund these passives in")
				out[#out + 1] = table.remove(left, pick)
			end
			return out
		end
		local function addOrder(plan)
			local have, left, out = takenOf(newPlan({ }, plan.remove)), { }, { }
			for i, a in ipairs(plan.add) do
				left[i] = a
			end
			while #left > 0 do
				local pick
				for i, a in ipairs(left) do
					have[a.id] = a.mode
					if connected(have)[a.id] then
						pick = i
						break
					end
					have[a.id] = nil
				end
				assert(pick, "no order to take these passives in")
				out[#out + 1] = table.remove(left, pick)
			end
			return out
		end

		-- calculating, each plan once
		local empty = newPlan({ }, { })
		local known = { [0] = { [""] = base } }
		local function stats(plan, set)
			local of = known[set or 0] or { }
			known[set or 0] = of
			if of[plan.key] == nil then
				local add, remove = { }, { }
				for _, a in ipairs(plan.add) do
					add[copy(nodes[a.id], a.mode, a.attribute)] = true
				end
				for id in pairs(plan.remove) do
					remove[nodes[id]] = true
				end
				of[plan.key] = calc({ addNodes = add, removeNodes = remove }, set)
			end
			return of[plan.key]
		end

		local goal = job.goal
		local function value(st)
			local dps, ehp = pct(base.dps, st.dps), pct(base.ehp, st.ehp)
			if goal == "no_loss" then
				return dps + ehp
			end
			return goal == "dps" and dps + TIE_BREAK * ehp or goal == "ehp" and ehp + TIE_BREAK * dps
		end
		-- whether `st` keeps every limit against `was`; `other`: of a weapon set the plan is not made for
		local function allowed(st, was, other)
			if not st then
				return false
			end
			if job.floors and not s.budget.keeps(st.budget, was.budget, { resists = true }) then
				return false
			end
			local dpsFloor = goal ~= "no_loss" and (other or goal == "ehp") and OTHER_FLOOR or NO_LOSS
			local ehpFloor = goal ~= "no_loss" and (other or goal == "dps") and OTHER_FLOOR or NO_LOSS
			-- effective HP is the player's: minions that die sooner are a loss too
			if goal == "no_loss" and job.dpsStat == "Minion" and pct(was.minionLife, st.minionLife) < NO_LOSS then
				return false
			end
			return pct(was.dps, st.dps) >= dpsFloor and pct(was.ehp, st.ehp) >= ehpFloor
		end
		local others = otherSets(b, active)
		local function otherBase(set)
			return stats(empty, set) or error("weapon set " .. set .. " could not be calculated", 0)
		end
		local function allowedEverywhere(plan)
			if not allowed(stats(plan), base) then
				return false
			end
			for _, set in ipairs(others) do
				if not allowed(stats(plan, set), otherBase(set), true) then
					return false
				end
			end
			return true
		end

		-- the attribute passives of a path taken: what the plan so far lacks first, else what helps the goal most
		local attribute
		local function withAdded(plan, path, mode)
			local st = stats(plan) or base
			local choices = s.passives.attributesFor(sp, copy, path, st.budget.req, attribute)
			local add = { }
			for i, a in ipairs(plan.add) do
				add[i] = a
			end
			for _, node in ipairs(path) do
				add[#add + 1] = { id = node.id, mode = s.passives.shared(node) and 0 or mode, pool = mode, attribute = choices[node.id] }
			end
			return newPlan(add, plan.remove)
		end
		local function chooseAttribute()
			for _, p in ipairs(paths(empty, 0, job.points + 5)) do
				local choices = s.passives.choices(sp, p.node)
				if #choices > 0 then
					local best
					attribute = nil
					for _, c in ipairs(choices) do
						local st = stats(newPlan({ { id = p.node.id, mode = 0, pool = 0, attribute = c.index } }, { }))
						local v = st and value(st)
						if v and (not best or v > best + 1e-9) then
							best, attribute = v, c.index
						end
					end
					return
				end
			end
		end

		-- every plan that kept all limits on the way, should the last ones not hold up
		local accepted = { }

		-- the option of the most value gained per point (or in all) that keeps every limit
		local function best(current, options, minGain, strict, byTotal)
			local now = value(stats(current) or base)
			local ranked = { }
			for i, o in ipairs(options) do
				local st = stats(o.plan)
				if st and (not strict or allowed(st, base)) then
					local gain = value(st) - now
					if gain >= minGain then
						ranked[#ranked + 1] = { score = byTotal and gain or gain / math.max(o.cost, 1), plan = o.plan, at = i }
					end
				end
			end
			table.sort(ranked, function(x, y)
				if x.score ~= y.score then
					return x.score > y.score
				end
				return x.at < y.at
			end)
			if not strict then
				return ranked[1] and ranked[1].plan
			end
			for i = 1, math.min(CHECKS_PER_STEP, #ranked) do
				if allowedEverywhere(ranked[i].plan) then
					return ranked[i].plan
				end
			end
		end

		-- what each passive (with the way to it) gained when it was last measured
		local gains = { }
		local function gainKey(c)
			return c.node.id .. ":" .. c.mode
		end
		local function candidates(plan, points)
			local new, old = { }, { }
			for mode = 0, 3 do
				if (points[mode] or 0) > 0 then
					for _, c in ipairs(paths(plan, mode, points[mode])) do
						c.mode = mode
						if #(c.node.sd or { }) > 0 and not granted[c.node.id] and not (mode ~= 0 and s.passives.shared(c.node)) then
							local list = gains[gainKey(c)] and old or new
							list[#list + 1] = c
							c.at = #list
						end
					end
				end
			end
			table.sort(new, function(x, y)
				local a, c = x.node.type == "Notable", y.node.type == "Notable"
				if a ~= c then
					return a
				elseif #x.path ~= #y.path then
					return #x.path < #y.path
				end
				return x.at < y.at
			end)
			table.sort(old, function(x, y)
				local a, c = gains[gainKey(x)] / #x.path, gains[gainKey(y)] / #y.path
				if a ~= c then
					return a > c
				end
				return x.at < y.at
			end)
			local out = { }
			for i = 1, math.min(#new, next(gains) and NEW_CANDIDATES or FIRST_CANDIDATES) do
				out[#out + 1] = new[i]
			end
			for i = 1, math.min(#old, KNOWN_CANDIDATES) do
				out[#out + 1] = old[i]
			end
			return out
		end
		local function measure(plan, list)
			local options = { }
			local now = value(stats(plan) or base)
			for i, c in ipairs(list) do
				options[i] = { plan = withAdded(plan, c.path, c.mode), cost = #c.path }
				local st = stats(options[i].plan)
				gains[gainKey(c)] = st and value(st) - now or -math.huge
			end
			return options
		end

		-- the refunded points of each weapon set not spent again
		local function openPoints(plan)
			local out = { }
			for pool in pairs(pools) do
				out[pool] = 0
			end
			for id in pairs(plan.remove) do
				out[allocated[id]] = out[allocated[id]] + 1
			end
			for _, a in ipairs(plan.add) do
				out[a.pool] = out[a.pool] - 1
			end
			return out
		end
		local function spend(plan, loosely)
			while true do
				local points, any = openPoints(plan), false
				for _, n in pairs(points) do
					any = any or n > 0
				end
				if not any then
					return plan
				end
				local next = best(plan, measure(plan, candidates(plan, points)), MIN_GAIN, not loosely, false)
				if not next then
					return plan
				end
				plan = next
				if not loosely then
					accepted[#accepted + 1] = plan
				end
			end
		end
		local function freeRefunds(plan)
			while plan.removed < job.points do
				local options = branches(plan, job.points - plan.removed)
				for _, o in ipairs(options) do
					o.cost = 1
				end
				local next = best(plan, options, NO_LOSS, true, true)
				if not next then
					break
				end
				plan = next
				accepted[#accepted + 1] = plan
			end
			return plan
		end
		-- `plan` with more and more of the passives that cost the least per point refunded
		local function cheapestRefunds(plan)
			local out = { }
			while plan.removed < job.points do
				local now, most, pick = value(stats(plan) or base), nil, nil
				for _, o in ipairs(branches(plan, job.points - plan.removed)) do
					local st = stats(o.plan)
					local v = st and (value(st) - now) / o.cost
					if v and (not most or v > most) then
						most, pick = v, o.plan
					end
				end
				if not pick then
					break
				end
				plan = pick
				out[#out + 1] = plan
			end
			return out
		end
		-- weak passives traded for better ones while a trade helps
		local function swaps(plan)
			while plan.removed < job.points do
				local now = value(stats(plan) or base)
				local weakest = { }
				for i, o in ipairs(branches(plan, job.points - plan.removed)) do
					local st = stats(o.plan)
					if st then
						weakest[#weakest + 1] = { loss = (now - value(st)) / o.cost, plan = o.plan, at = i }
					end
				end
				table.sort(weakest, function(x, y)
					if x.loss ~= y.loss then
						return x.loss < y.loss
					end
					return x.at < y.at
				end)
				local sources, seen = { }, { }
				local function source(p)
					if not seen[p.key] then
						seen[p.key] = true
						sources[#sources + 1] = p
					end
				end
				for i = 1, math.min(SWAP_SIDE, #weakest) do
					source(weakest[i].plan)
				end
				for _, p in ipairs(cheapestRefunds(plan)) do
					source(p)
				end
				local options = { }
				for _, from in ipairs(sources) do
					local usable = { }
					for _, c in ipairs(candidates(from, openPoints(from))) do
						-- measured on the tree before the refund, so once for every source
						if isConnected(takenOf(withAdded(plan, c.path, c.mode))) then
							usable[#usable + 1] = c
						end
					end
					measure(plan, usable)
					for i, c in ipairs(usable) do
						c.at = i
					end
					table.sort(usable, function(x, y)
						local a, c = gains[gainKey(x)] / #x.path, gains[gainKey(y)] / #y.path
						if a ~= c then
							return a > c
						end
						return x.at < y.at
					end)
					for i = 1, math.min(SWAP_SIDE, #usable) do
						options[#options + 1] = { plan = withAdded(from, usable[i].path, usable[i].mode), cost = from.removed - plan.removed }
					end
				end
				local next = best(plan, options, MIN_GAIN, true, false)
				if not next then
					break
				end
				plan = next
				accepted[#accepted + 1] = plan
				plan = spend(plan)
			end
			return plan
		end
		-- a passive kept after all when the point its refund frees is spent on nothing
		local function withoutNeedless(plan)
			local changed = true
			while changed do
				changed = false
				local open, order = openPoints(plan), removeOrder(plan)
				for i = #order, 1, -1 do
					local id = order[i]
					if open[allocated[id]] > 0 then
						local remove = { }
						for k in pairs(plan.remove) do
							remove[k] = k ~= id or nil
						end
						local kept = newPlan(plan.add, remove)
						if playable(kept) and allowedEverywhere(kept) then
							plan, changed = kept, true
							break
						end
					end
				end
			end
			return plan
		end

		local finals = { }
		local ok, err = pcall(function()
			chooseAttribute()
			local plan = swaps(spend(freeRefunds(empty)))
			finals[1] = goal == "no_loss" and plan or withoutNeedless(plan)
			local cheap = cheapestRefunds(empty)
			for i = math.max(1, #cheap - 2), #cheap do
				plan = spend(cheap[i], true)
				if goal ~= "no_loss" then
					plan = withoutNeedless(plan)
				end
				if allowedEverywhere(plan) then
					finals[#finals + 1] = plan
				end
			end
		end)
		if not ok and err ~= OUT then
			error(err, 0)
		end
		job.complete = ok

		-- the best first; among equals the one that frees more points
		local list, seen = { }, { [""] = true }
		local function consider(plan)
			local st = known[0][plan.key]
			if not seen[plan.key] and st and (goal == "no_loss" or value(st) >= MIN_GAIN) then
				seen[plan.key] = true
				list[#list + 1] = { plan = plan, value = math.floor(value(st) * 1000 + 0.5), net = #plan.add - plan.removed, at = #list }
			end
		end
		for _, plan in ipairs(finals) do
			consider(plan)
		end
		for i = #accepted, 1, -1 do
			consider(accepted[i])
		end
		table.sort(list, function(x, y)
			if x.value ~= y.value then
				return x.value > y.value
			elseif x.net ~= y.net then
				return x.net < y.net
			end
			return x.at < y.at
		end)

		-- each tried on a copy of the tree until one holds there too
		for i = 1, math.min(FALLBACK_PLANS, #list) do
			local plan = list[i].plan
			local remove, add = removeOrder(plan), addOrder(plan)
			local spec = s.passives.copySpec(sp)
			if s.passives.change(spec, remove, add) then
				local st, out = calc({ spec = spec }, nil, true)
				local sets, good = { }, allowed(st, base)
				for _, set in ipairs(others) do
					if good then
						local was = known[set] and known[set][""] or calc({ }, set, true)
						local is = calc({ spec = spec }, set, true)
						good = was and allowed(is, was, true)
						sets[#sets + 1] = { set = set, before = was, after = is }
					end
				end
				if good then
					-- the refunds that change no number at all: often something else in the configuration is off
					local silent = { }
					for _, id in ipairs(remove) do
						local _, without = calc({ removeNodes = { [nodes[id]] = true } }, nil, true)
						silent[id] = without and sameNumbers(calcBase, without) or nil
					end
					job.result = { silent = silent, remove = remove, add = add, before = base, after = st, sets = sets, base = calcBase, output = out }
					break
				end
			end
		end
	end

	-- What a build's damage is read from: Full DPS when it has one, its minions' when the main skill deals none itself.
	local function dpsStat(out)
		if (out.FullDPS or 0) > 0 then
			return "FullDPS"
		elseif (out.CombinedDPS or 0) == 0 and out.Minion and (out.Minion.CombinedDPS or 0) > 0 then
			return "Minion"
		end
		return "CombinedDPS"
	end

	-- Starts looking for a respec of up to `points` (1 to 20) points for `goal`: "no_loss" (the same damage and effective HP,
	-- or more, with points to spare), "dps" or "ehp". `floors` false: the budget is not kept; `refundWaiting`: passives that
	-- wait for a condition may go too; `seconds`: how long it may calculate (30); `calculations`:
	-- how many it may make (any). `step` goes on with it. `{ noDamage }` when
	-- the goal needs damage and Path of Building shows none for the main skill.
	function ops.start(a)
		local b = s.build()
		local points = math.floor(tonumber(a.points) or 0)
		assert(points >= 1 and points <= MAX_POINTS, "respec 1 to " .. MAX_POINTS .. " points")
		assert(a.goal == "no_loss" or a.goal == "dps" or a.goal == "ehp", "no such goal")
		job = nil
		local base = b.calcsTab.mainOutput
		local stat = dpsStat(base)
		if a.goal ~= "ehp" and stat == "CombinedDPS" and (base.CombinedDPS or 0) == 0 then
			return { noDamage = true }
		end
		job = {
			revision = b.outputRevision,
			spec = b.spec,
			goal = a.goal,
			points = points,
			floors = a.floors ~= false,
			refundWaiting = a.refundWaiting and true or false,
			limit = math.max(1, math.min(300, tonumber(a.seconds) or SECONDS)) * 1000,
			most = tonumber(a.calculations) or math.huge,
			dpsStat = stat,
			full = stat == "FullDPS",
			used = 0,
			resumed = GetTime(),
			evaluations = 0,
			waiting = { },
			unknown = { },
		}
		local mine = job
		job.co = coroutine.create(function() search(mine) end)
		return { progress = 0 }
	end

	-- A sidebar number as POB formats it, and a change of it in percent.
	local function text(b, stat, v)
		local fmt = ".1f"
		for _, d in ipairs(b.displayStats or { }) do
			if d.stat == stat then
				fmt = d.fmt
				break
			end
		end
		return formatNumSep(string.format("%" .. fmt, v))
	end
	local function change(b, stat, was, is)
		return { before = was, after = is, beforeText = text(b, stat, was), afterText = text(b, stat, is), pct = pct(was, is) }
	end

	-- Resumes the search for about `budget` ms (250): `{ progress, evaluations }` while it runs. `done` with `plan` (none when
	-- nothing found helps): `remove` and `add`, each in the order the game takes them (`{ id, name, type, set, attribute }`; `silent` on a
	-- refund that changes none of POB's numbers),
	-- `free` the points left over, `dps` and `ehp` before and after, `sets` the same for the other weapon sets, `lines` all
	-- that changes as POB words it; `waiting` the passives kept for a condition the configuration has off (`conditions`),
	-- `unknown` those kept as POB does not calculate them, `complete` false when its time ran out. `{ stale }` when the build
	-- changed meanwhile (start again).
	function ops.step(a)
		local b = s.build()
		local mine = assert(job, "no respec is being looked for")
		if b.outputRevision ~= mine.revision or b.spec ~= mine.spec then
			job = nil
			return { stale = true }
		end
		local budget = tonumber(a.budget) or 250
		mine.resumed = GetTime()
		local function resume()
			local ok, err
			repeat
				ok, err = coroutine.resume(mine.co)
			until not ok or coroutine.status(mine.co) == "dead" or GetTime() - mine.resumed >= budget
			return ok, err
		end
		local done, ok, err
		if mine.full then
			done, ok, err = pcall(resume)
		else
			done, ok, err = pcall(s.awayFromTree, "CALCS", resume)
		end
		mine.used = mine.used + (GetTime() - mine.resumed)
		if not done then
			ok, err = false, ok
		end
		if not ok then
			job = nil
			error(err, 0)
		end
		if coroutine.status(mine.co) ~= "dead" then
			return { progress = math.min(99, 100 * math.max(mine.used / mine.limit, mine.evaluations / mine.most)), evaluations = mine.evaluations }
		end
		job = nil
		local res, plan = mine.result, nil
		if res then
			local sp = b.spec
			local remove, add = { }, { }
			for i, id in ipairs(res.remove) do
				local node = sp.nodes[id]
				remove[i] = { id = id, name = node.dn or "", type = node.type or "", set = node.allocMode or 0, silent = res.silent[id] or false }
			end
			for i, e in ipairs(res.add) do
				local node = sp.nodes[e.id]
				local option = e.attribute and sp.tree.nodes[e.id].options[e.attribute]
				add[i] = { id = e.id, name = option and option.dn or node.dn or "", type = node.type or "", set = e.mode, attribute = e.attribute }
			end
			local dps = mine.dpsStat == "Minion" and "CombinedDPS" or mine.dpsStat
			local sets = { }
			for i, st in ipairs(res.sets) do
				sets[i] = { set = st.set, dps = change(b, dps, st.before.dps, st.after.dps), ehp = change(b, "TotalEHP", st.before.ehp, st.after.ehp) }
			end
			local tip = s.tooltip()
			b:AddStatComparesToTooltip(tip, res.base, res.output, "")
			local lines = { }
			for _, line in ipairs(tip.lines) do
				if line.text and line.text ~= "" then
					lines[#lines + 1] = line.text
				end
			end
			plan = {
				remove = remove,
				add = add,
				free = #remove - #add,
				dps = change(b, dps, res.before.dps, res.after.dps),
				ehp = change(b, "TotalEHP", res.before.ehp, res.after.ehp),
				minion = mine.dpsStat == "Minion",
				full = mine.full,
				sets = sets,
				lines = lines,
			}
		end
		return {
			progress = 100,
			done = true,
			goal = mine.goal,
			points = mine.points,
			evaluations = mine.evaluations,
			complete = mine.complete and true or false,
			waiting = mine.waiting,
			unknown = mine.unknown,
			plan = plan,
		}
	end

	-- Drops the search running.
	function ops.stop()
		job = nil
		return { }
	end

	-- Refunds and allocates a plan as `step` gave it (`remove`: ids; `add`: `{ id, set, attribute }`), as one change, undone
	-- as one. Nothing is changed when it no longer fits the tree: `{ done = false }`.
	function ops.apply(a)
		local b = s.build()
		local sp = b.spec
		local remove, add = { }, { }
		for i, id in ipairs(a.remove or { }) do
			remove[i] = tonumber(id)
		end
		for i, e in ipairs(a.add or { }) do
			add[i] = { id = tonumber(e.id), mode = tonumber(e.set) or 0, attribute = tonumber(e.attribute) }
		end
		assert(#remove + #add > 0, "nothing to change")
		local before = sp:CreateUndoState()
		local ok, res = pcall(s.passives.change, sp, remove, add)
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
