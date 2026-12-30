-- pobt web: what the natives of the app (host.rs) and LuaJIT give Path of Building, on the page: files that are the
-- page's (engine.mjs), and SimpleGraphic's functions with nothing drawn. Run before prelude.lua, which makes POB's API of
-- __sg.

local web = __web
local FOLDER = "/pob"
local USER = "/user"

local function at(path)
	return path:find("^[/\\]") and path or FOLDER .. "/" .. path
end

-- Files, whole in memory: read when opened, written when flushed or closed.

local file = { }
file.__index = file

local function readFormat(f, format)
	local data, pos = f.data, f.pos
	if type(format) == "number" then
		if pos > #data then
			return format == 0 and "" or nil
		end
		f.pos = pos + format
		return data:sub(pos, pos + format - 1)
	end
	format = tostring(format):gsub("^%*", ""):sub(1, 1)
	if format == "a" then
		f.pos = #data + 1
		return data:sub(pos)
	end
	if pos > #data then
		return nil
	end
	if format == "l" or format == "L" then
		local stop = data:find("\n", pos, true) or #data + 1
		f.pos = stop + 1
		-- a file opened as text has its line ends as Windows reads them
		local line = data:sub(pos, format == "L" and stop or stop - 1)
		return f.text and (line:gsub("\r$", "")) or line
	elseif format == "n" then
		local _, stop, number = data:find("^%s*([-+]?[%w%.]+)", pos)
		f.pos = stop and stop + 1 or pos
		return number and tonumber(number)
	end
	error("bad argument #1 to 'read' (invalid format)", 3)
end

function file:read(...)
	if self.closed then
		error("attempt to use a closed file", 2)
	end
	local n = select("#", ...)
	if n == 0 then
		return readFormat(self, "l")
	end
	local out = { }
	for i = 1, n do
		out[i] = readFormat(self, (select(i, ...)))
		if out[i] == nil then
			break
		end
	end
	return unpack(out, 1, n)
end

function file:lines(format)
	return function()
		return readFormat(self, format or "l")
	end
end

function file:write(...)
	for i = 1, select("#", ...) do
		self.out[#self.out + 1] = tostring((select(i, ...)))
	end
	return self
end

function file:seek(whence, offset)
	local base = whence == "set" and 0 or whence == "end" and #self.data or self.pos - 1
	self.pos = base + (offset or 0) + 1
	return self.pos - 1
end

function file:flush()
	if self.out and #self.out > 0 then
		self.data = self.data .. table.concat(self.out)
		self.out = { }
		web.Write(self.path, self.data)
	end
	return true
end

function file:setvbuf()
	return true
end

function file:close()
	self:flush()
	self.closed = true
	self.data = ""
	return true
end

function io.open(path, mode)
	mode = mode or "r"
	path = at(path)
	local kind = mode:sub(1, 1)
	local data = kind ~= "w" and web.Read(path) or nil
	if kind == "r" and not data then
		return nil, path .. ": No such file or directory", 2
	end
	local f = setmetatable({ path = path, data = data or "", pos = 1, text = not mode:find("b") }, file)
	if kind ~= "r" or mode:find("+", 1, true) then
		f.out = { }
	end
	if kind == "w" and not web.Write(path, "") then
		return nil, path .. ": Permission denied", 13
	end
	return f
end

function io.lines(path, format)
	local f, err = io.open(path)
	if not f then
		error(err, 2)
	end
	return f:lines(format)
end

function io.type(f)
	return getmetatable(f) == file and (f.closed and "closed file" or "file") or nil
end

io.stdout = setmetatable({ path = "/dev/stdout", data = "", pos = 1, out = { } }, { __index = file })
function io.stdout:write(...)
	web.Log(table.concat({ ... }))
	return self
end
io.stderr = io.stdout
function io.write(...)
	return io.stdout:write(...)
end
function io.read()
	return nil
end

function os.remove(path)
	if web.Remove(at(path)) then
		return true
	end
	return nil, path .. ": No such file or directory", 2
end

function os.rename(from, to)
	if web.Rename(at(from), at(to)) then
		return true
	end
	return nil, from .. ": No such file or directory", 2
end

function loadfile(name)
	return web.Compile(at(name), name)
end

function dofile(name)
	local chunk, err = loadfile(name)
	if not chunk then
		error(err, 2)
	end
	return chunk()
end

package.path = "?.lua"
package.cpath = ""
package.loaders[2] = function(name)
	local tried = { }
	for template in package.path:gmatch("[^;]+") do
		local path = template:gsub("%?", (name:gsub("%.", "/"):gsub("%%", "%%%%")))
		local chunk, err = loadfile(path)
		if chunk then
			return chunk
		elseif not tostring(err):find("^cannot open") then
			error("error loading module '" .. name .. "' from file '" .. path .. "':\n\t" .. err, 0)
		end
		tried[#tried + 1] = "\n\tno file '" .. path .. "'"
	end
	return table.concat(tried)
end
package.loaders[3], package.loaders[4] = nil, nil

-- LuaJIT's, and Lua 5.1's

jit = { version = "", version_num = 0, os = "Other", arch = "wasm32", on = function() end, off = function() end,
	flush = function() end, status = function() return false end, opt = { start = function() end } }
package.loaded["jit"], package.loaded["jit.opt"] = jit, jit.opt
package.preload["ffi"] = nil

local function environment(f)
	local i = 1
	while true do
		local name = debug.getupvalue(f, i)
		if name == "_ENV" then
			return i
		elseif not name then
			return nil
		end
		i = i + 1
	end
end

function setfenv(f, env)
	f = type(f) == "number" and debug.getinfo(f + 1, "f").func or f
	local i = environment(f)
	if i then
		debug.upvaluejoin(f, i, function() return env end, 1)
	end
	return f
end

function getfenv(f)
	f = type(f) == "number" and debug.getinfo(f == 0 and 1 or f + 1, "f").func or f
	local i = type(f) == "function" and environment(f)
	return i and select(2, debug.getupvalue(f, i)) or _G
end

-- SimpleGraphic

local layer, color = 0, { 1, 1, 1, 1 }
local function nothing() end

local function escapes(text)
	return (text:gsub("%^x%x%x%x%x%x%x", ""):gsub("%^%d", ""))
end

local function width(height, font, text)
	local widest = 0
	for line in (escapes(text) .. "\n"):gmatch("(.-)\n") do
		widest = math.max(widest, #line)
	end
	return math.ceil(widest * height * (font == "FIXED" and 0.6 or 0.5))
end

local function files(spec, dirs)
	local out = { }
	for name, size, modified in web.List(at(spec), dirs):gmatch("([^\t\n]+)\t(%d+)\t(%d+)\n") do
		out[#out + 1] = { name = name, size = tonumber(size), modified = tonumber(modified) }
	end
	return out
end

-- The pictures of the passive tree, made ahead (pack.mjs): the host's images.rs answers by their file.

local pictures, ids = { files = { }, pages = { } }, { }

-- `code`: a chunk returning `{ files = { [path] = { w, h, layers, page, atlas } }, pages = { [page] = { smaller¡­ } } }`;
-- `base`: the address the pages are at.
function __web_art(code, base)
	pictures = assert(load(code, "@pobt/art"))()
	pictures.base = base
	return ""
end

local function picture(path)
	path = path:gsub("\\", "/"):gsub("^" .. FOLDER .. "/", "")
	local file = pictures.files[path]
	if file then
		ids[#ids + 1] = file
		return #ids, file.w, file.h, file.layers
	elseif pictures.base and path:find("^TreeData/") then
		ids[#ids + 1] = false
		return #ids, 0, 0, 1
	end
	-- a picture of POB's own screens: nothing asks for it
	ids[#ids + 1] = false
	return #ids, 1, 1, 1
end

local function pictureUri(id, index)
	local file = ids[id]
	if file and index == 0 then
		return pictures.base .. file.page, file.w, file.h
	end
end

local function atlas(id)
	local file = ids[id]
	return file and file.atlas and (file.atlas:gsub('"uri":"', '"uri":"' .. pictures.base))
end

local function smaller(json)
	return (json:gsub('%["([^"]*)",%d+,%d+%]', function(uri)
		uri = uri:gsub("\\/", "/")
		local own = pictures.pages[uri:sub(#pictures.base + 1)] or { }
		local out = { }
		for i, page in ipairs(own) do
			out[i] = '"' .. pictures.base .. page .. '"'
		end
		return "[" .. table.concat(out, ",") .. "]"
	end))
end

__sg = setmetatable({
	Paths = function() return FOLDER, FOLDER, USER end,
	Log = function(text) web.Log(tostring(text)) end,
	GetTime = web.GetTime,
	Deflate = web.Deflate,
	Inflate = web.Inflate,
	MakeDir = function(path) return web.MakeDir(at(path)) end,
	RemoveDir = function(path) return web.Remove(at(path)) end,
	FileSearch = files,
	GetScreenSize = function() return 1920, 1080 end,
	GetCursorPos = function() return 0, 0 end,
	IsKeyDown = function() return false end,
	SetDrawLayer = function(_, sub) layer = sub or 0 end,
	GetDrawLayer = function() return layer end,
	SetDrawColor = function(r, g, b, a) if g then color = { r, g, b, a or 1 } end end,
	GetDrawColor = function() return unpack(color) end,
	StripEscapes = escapes,
	DrawStringWidth = width,
	DrawStringCursorIndex = function() return 1 end,
	Translate = function(text) return text end,
	ImgLoad = picture,
	ImgUri = pictureUri,
	ImgAtlas = atlas,
	ImgSmaller = smaller,
	IsSubScriptRunning = function() return false end,
}, { __index = function() return nothing end })
