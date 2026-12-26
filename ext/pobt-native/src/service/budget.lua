-- What a change must not break (`s.budget`): what a search over supports, passives or runes reads of an output, and whether
-- another output keeps it. `s` is service.lua's shared table; there are no operations of its own.
--
-- The budget is pob-redux's (its passesBudget, MIT, Copyright (c) 2026 Judd): no attribute requirement further from met, no
-- reserved pool (mana, life, spirit) further below zero, no cost POB would warn the pool cannot pay (calcs.buildOutput's
-- rule) that it did not warn of before, and, when asked, costs up by at most a share and no resistance lower.
return function(s)
	local B = { }
	s.budget = B

	-- The skill's costs POB calculated (`<resource>Cost` of each resource it `HasCost` for).
	function B.costs(out)
		local list = { }
		for k, v in pairs(out) do
			local res = type(k) == "string" and k:match("^(.+)HasCost$")
			if res and v and type(out[res .. "Cost"]) == "number" then
				list[res] = out[res .. "Cost"]
			end
		end
		return list
	end

	local POOLS = { Mana = "ManaUnreserved", Life = "LifeUnreserved", Rage = "Rage", ES = "EnergyShield" }
	-- What the budget reads of an output, taken at once (an accelerated calculation's output is reused by the next).
	function B.of(out)
		local b = { req = { }, pools = { }, resists = { }, costs = B.costs(out), warn = { } }
		for _, attr in ipairs({ "Str", "Dex", "Int" }) do
			b.req[attr] = math.max(0, (out["Req" .. attr] or 0) - (out[attr] or 0))
		end
		for _, pool in ipairs({ "Mana", "Life", "Spirit" }) do
			b.pools[pool] = out[pool .. "Unreserved"]
		end
		for _, elem in ipairs({ "Fire", "Cold", "Lightning", "Chaos" }) do
			-- capped: what is over the cap may go; chaos resistance is nothing to Chaos Inoculation
			if not (elem == "Chaos" and out.ChaosInoculation) then
				b.resists[elem] = out[elem .. "Resist"]
			end
		end
		for res, cost in pairs(b.costs) do
			local pool = POOLS[res]
			if pool and type(out[pool]) == "number" and out[pool] < cost then
				b.warn[res] = true
			end
		end
		return b
	end

	-- Whether `now` keeps the budget of `was` (the build's own), both `B.of`'s; a reason when not ("attributes",
	-- "reservation", "cost", "resistances"). `cfg`: `maxCostIncrease` (percent), `resists` (no resistance lower).
	function B.keeps(now, was, cfg)
		cfg = cfg or { }
		for attr, short in pairs(now.req) do
			if short > (was.req[attr] or 0) + 1e-6 then
				return false, "attributes"
			end
		end
		for pool, v in pairs(now.pools) do
			if type(v) == "number" and v < 0 and v < (was.pools[pool] or 0) - 1e-6 then
				return false, "reservation"
			end
		end
		for res in pairs(now.warn) do
			if not was.warn[res] then
				return false, "cost"
			end
		end
		if cfg.maxCostIncrease then
			for res, cost in pairs(now.costs) do
				local before = was.costs[res] or 0
				if before > 0 and (cost - before) / before * 100 > cfg.maxCostIncrease + 1e-6 then
					return false, "cost"
				end
			end
		end
		if cfg.resists then
			for elem, v in pairs(was.resists) do
				-- one `now` has not is chaos resistance under Chaos Inoculation
				local after = now.resists[elem]
				if type(v) == "number" and type(after) == "number" and after < v - 1e-6 then
					return false, "resistances"
				end
			end
		end
		return true
	end

	return { }
end
