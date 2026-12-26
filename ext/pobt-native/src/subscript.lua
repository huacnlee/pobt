-- pobt: what a sub script of Path of Building runs in, before it: its own thread and Lua state, which may outlive the
-- POB that started it. `root` is that POB's folder, whole; `stopped()` whether that POB is gone; `funcs` the names of
-- the functions it asks that POB for.
--
-- POB's update check (UpdateCheck.lua) takes "." for a folder it has no answer about, and by then the process's
-- working directory may be the other game's: it would download its update there. So the folder is known from the start,
-- a relative path is in it, and with its POB gone a sub script ends at its next step.

local root, stopped, funcs = ...

local function going()
	if stopped() then
		error("stopped with its Path of Building", 0)
	end
end

local function at(path)
	if type(path) ~= "string" or path == "" or path:find("^[/\\]") or path:find("^%a:") then
		return path
	end
	return root .. "/" .. path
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
	return open(at(path), ...)
end
function os.remove(path)
	going()
	return remove(at(path))
end
function os.rename(from, to)
	going()
	return rename(at(from), at(to))
end

package.path = root .. "/lua/?.lua;" .. root .. "/lua/?/init.lua;" .. package.path
-- POB's native modules, on Windows (elsewhere POBT has its own: modules.lua)
if package.config:sub(1, 1) == "\\" then
	package.cpath = root:gsub("/", "\\") .. "\\?.dll;" .. package.cpath
end
