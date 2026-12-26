-- pobt: what a sub script of Path of Building runs in, before it and after folder.lua: its own thread and Lua state,
-- which may outlive the POB that started it. `root` is that POB's folder, whole; `stopped()` whether that POB is gone;
-- `funcs` the names of the functions it asks that POB for.
--
-- POB's update check (UpdateCheck.lua) takes "." for a folder it has no answer about. So the folder is known from the
-- start, and with its POB gone a sub script ends at its next step.

local root, stopped, funcs = ...

local function going()
	if stopped() then
		error("stopped with its Path of Building", 0)
	end
end

for _, name in ipairs({ "GetScriptPath", "GetRuntimePath" }) do
	_G[name] = function()
		return root, root
	end
end

for name in funcs:gmatch("[%w_]+") do
	local ask = _G[name]
	if name ~= "GetScriptPath" and name ~= "GetRuntimePath" then
		_G[name] = function(...)
			going()
			local out = { n = 0 }
			local function keep(...)
				out = { n = select("#", ...), ... }
			end
			keep(ask(...))
			-- no answer: it went meanwhile
			going()
			return unpack(out, 1, out.n)
		end
	end
end

local open, remove, rename = io.open, os.remove, os.rename
function io.open(path, ...)
	going()
	return open(path, ...)
end
function os.remove(path)
	going()
	return remove(path)
end
function os.rename(from, to)
	going()
	return rename(from, to)
end

package.path = "lua/?.lua;lua/?/init.lua;" .. package.path
