-- pobt: Path of Building names its files from its own folder ("Data/Skills/other.lua"), and a process has one working
-- directory for every Path of Building it runs (both games' at once: the build editor's, the classic one, an export).
-- So each Lua state opens them in the folder it is of, whatever the working directory is. Paths from a drive or the
-- root stay as given. Run before anything of POB's: `root` is its folder, `compile(path, name)` the chunk of a file or nil
-- and why not (host.rs: the file's text is never a string of Lua's, tens of megabytes of them until they are collected).

local root, compile = ...
local separator = package.config:sub(1, 1)

local function at(path)
	if type(path) ~= "string" or path == "" or path:find("^[/\\]") or path:find("^%a:") then
		return path
	end
	return root .. "/" .. path
end

local open, lines, remove, rename = io.open, io.lines, os.remove, os.rename

function io.open(path, ...)
	return open(at(path), ...)
end

function io.lines(path, ...)
	if path == nil then
		return lines()
	end
	return lines(at(path), ...)
end

function os.remove(path)
	return remove(at(path))
end

function os.rename(from, to)
	return rename(at(from), at(to))
end

-- A chunk keeps the name POB gave it: errors say "Data/Skills/other.lua:46", not where the user's folder is.
local loadfileLua = loadfile
function loadfile(name)
	if name == nil then
		return loadfileLua()
	end
	return compile(at(name), name)
end

local loadfile = loadfile
local dofileLua = dofile
function dofile(name)
	if name == nil then
		return dofileLua()
	end
	local chunk, err = loadfile(name)
	if not chunk then
		error(err, 2)
	end
	return chunk()
end

-- `require`'s search for Lua files by `package.path`, as Lua's own, through the above.
package.loaders[2] = function(name)
	local file = name:gsub("%.", separator):gsub("%%", "%%%%")
	local tried = { }
	for template in package.path:gmatch("[^;]+") do
		local path = template:gsub("%?", file)
		local found = open(at(path), "rb")
		if found then
			found:close()
			local chunk, err = loadfile(path)
			if not chunk then
				error("error loading module '" .. name .. "' from file '" .. path .. "':\n\t" .. err, 0)
			end
			return chunk
		end
		tried[#tried + 1] = "\n\tno file '" .. path .. "'"
	end
	return table.concat(tried)
end

-- POB's native modules (lcurl, lua-utf8…): the system is given their whole path, in its own separators. It is UTF-8,
-- whatever the system's code page: POB's lua51.dll makes it wide itself (LoadLibraryW), as it does a file's (_wfopen).
package.cpath = package.cpath:gsub("[^;]+", function(template)
	return (at(template:gsub("^%.[/\\]", "")):gsub("[/\\]", separator))
end)
