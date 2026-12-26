-- What an item copied in the game would do for the build open, were it worn ("pricetry.<op>"), for the price check's window.
-- `s` is service.lua's shared table. The item is read as POB's paste reads it (its anointment taken over from the item
-- worn, as POB does) and tried by POB's calculator in each slot it fits, where the one that gains the most is answered;
-- the build, its displayed item and its revision stay as they are.
return function(s)
	local ops = { }

	-- POB's classes are made with new("Class"):Class(...) in newer POBs, and new("Class", ...) in older ones.
	local function newItem(raw)
		if rawget(common.classes.Item or { }, "Item") then
			return new("Item"):Item(raw)
		end
		return new("Item", raw)
	end

	-- Flasks and charms count only while used, and a jewel that changes the tree (a cluster's, a timeless one, one that
	-- allocates around it) needs a tree of its own: not judged here.
	local function judged(item)
		local base = item.type
		if base == "Flask" or base == "Charm" or base == "Tincture" or item.base.subType == "Charm" then
			return false
		end
		local jewel = item.jewelData
		return not (item.clusterJewel or jewel and (jewel.conqueredBy or jewel.intuitiveLeapLike or jewel.impossibleEscapeKeystone))
	end

	-- Whether the build uses slot `slot` now: its weapon set, its socket allocated.
	local function used(b, t, slot)
		if slot.inactive or slot.IsShown and not slot:IsShown() then
			return false
		elseif slot.nodeId then
			return b.spec.allocNodes[slot.nodeId] ~= nil
		end
		if slot.slotName:find("^Weapon %d") then
			local set = s.weaponSetOf(t)
			local swap = slot.slotName:match(" Swap%s?(%d*)")
			return (swap and (tonumber(swap) or 2) or 1) == set
		end
		return true
	end

	local LISTS = { "enchantModLines", "scourgeModLines", "runeModLines", "implicitModLines", "explicitModLines", "crucibleModLines" }

	local function share(now, was)
		return type(now) == "number" and type(was) == "number" and was > 0 and (now / was - 1) * 100 or nil
	end

	-- The item of `text` (English, as the game copies it or as POB writes it): `{ slot, label, dps, ehp, unread }`, the
	-- changes in percent (absent where the build has none now), `unread` the mods POB does not count. `{ }` when POB reads
	-- no item in it, or the build cannot wear it.
	function ops.worn(a)
		local b = s.build()
		local t = b.itemsTab
		if not t or not b.calcsTab or not b.calcsTab.mainOutput then
			return { }
		end
		local item = newItem(tostring(a.text or ""):gsub("\r\n", "\n"))
		if not item.base or not judged(item) or (item.requirements and item.requirements.level or 0) > (b.characterLevel or 1) then
			return { }
		end
		if t.CopyAnointsAndAugments then
			t:CopyAnointsAndAugments(item, main.migrateAugments, false)
		elseif t.CopyAnointsAndEldritchImplicits then
			t:CopyAnointsAndEldritchImplicits(item, main.migrateEldritchImplicits, false)
		end
		item:BuildModList()
		local unread = 0
		for _, list in ipairs(LISTS) do
			for _, line in ipairs(item[list] or { }) do
				if line.extra then
					unread = unread + 1
				end
			end
		end
		local slots = { }
		for _, slot in ipairs(t.orderedSlots) do
			if used(b, t, slot) and t:IsItemValidForSlot(item, slot.slotName) then
				slots[#slots + 1] = slot
			end
		end
		if #slots == 0 then
			return { }
		end
		local best
		s.awayFromTree("ITEMS", function()
			-- POB's caches put aside, nothing switched on
			s.conditions.with({ self = { }, enemy = { } }, function()
				local calc, base = b.calcsTab.calcs.getMiscCalculator(b)
				local full = (base.FullDPS or 0) > 0
				local function read(out)
					local dps = full and out.FullDPS or out.CombinedDPS or 0
					if not full and dps == 0 and out.Minion then
						dps = out.Minion.CombinedDPS or 0
					end
					return dps, out.TotalEHP
				end
				local dps, ehp = read(base)
				for _, slot in ipairs(slots) do
					local d, e = read(calc({ repSlotName = slot.slotName, repItem = item }, full))
					local r = { slot = slot.slotName, label = slot.label or slot.slotName, dps = share(d, dps), ehp = share(e, ehp), unread = unread }
					local score = (r.dps or 0) + (r.ehp or 0)
					if not best or score > best.score then
						best = r
						best.score = score
					end
				end
			end)
		end)
		best.score = nil
		return best
	end

	return ops
end
