-- What a build's damage is read from (`s.damage`), for all that compares outputs: one stat, chosen once of the build as it
-- is (`pick`) and read from every output compared with it (`of`). Chosen again for each output, a change that takes the
-- damage of one stat away would be judged by another. `s` is service.lua's shared table; there are no operations of its
-- own.
--
-- What POB's own lists sort by (the gem selector's field, the Trader's weights) is theirs, not this.
return function(s)
	local D = { }
	s.damage = D

	-- Whether POB shows `skill` (the build's main skill by default) by its average hit, not by its rate. Such a skill's
	-- Combined DPS leaves out its bleeding, ignite and poison, which only its Combined Total Damage has.
	function D.average(skill)
		if not skill then
			local env = s.build().calcsTab.mainEnv
			skill = env and env.player and env.player.mainSkill
		end
		return skill and s.skillFlags(skill).showAverage and true or false
	end

	-- The stat of `out`, a skill's shown by its average hit when `average`: Full DPS when the build has one, "Minion" (its
	-- Combined DPS) when the skill deals none itself, Combined Total Damage ("CombinedAvg") or Combined DPS.
	function D.pick(out, average)
		if (out.FullDPS or 0) > 0 then
			return "FullDPS"
		end
		if (out.CombinedDPS or 0) == 0 and (out.CombinedAvg or 0) == 0 and type(out.Minion) == "table" and (out.Minion.CombinedDPS or 0) > 0 then
			return "Minion"
		end
		return average and out.CombinedAvg and "CombinedAvg" or "CombinedDPS"
	end

	-- `stat` of `out`, 0 when it has none (or no number of it: a division by nothing).
	function D.of(out, stat)
		local v
		if stat == "Minion" then
			v = type(out.Minion) == "table" and out.Minion.CombinedDPS
		else
			v = out[stat]
		end
		return type(v) == "number" and v == v and math.abs(v) ~= math.huge and v or 0
	end

	-- The stat POB formats a number of `stat` as.
	function D.shown(stat)
		return stat == "Minion" and "CombinedDPS" or stat
	end

	return { }
end
