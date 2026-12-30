-- pobt web: Path of Building started, and an operation of the service run, as host/service.rs does.

local web = __web

local function run(code, name, ...)
	local chunk, err = load(code, "@" .. name)
	if not chunk then
		error(err, 0)
	end
	return chunk(...)
end

-- modules.lua: the stand-ins of POB's native modules. The page has no network of POB's (its update check, its
-- downloads) and no zip of a tree's art.
function __web_modules(code)
	run(code, "pobt/modules.lua", { Http = function() return nil, "no network" end, ZipRead = function() end })
	return ""
end

local lastError

local function frame()
	__pobt_call("OnFrame")
	if launch.promptMsg and launch.promptMsg ~= lastError then
		lastError = launch.promptMsg
	end
end

function __web_launch()
	dofile("Launch.lua")
	__pobt_hookLaunch()
	launch.CheckForUpdate = function() end
	__pobt_call("OnInit")
	local why = __pobt_lastError
	__pobt_lastError = nil
	if not launch.main or (why and (why:find("^Error loading main script") or why:find("^In 'Init'"))) then
		error("Path of Building did not start: " .. tostring(why or "its main script made nothing"), 0)
	end
	launch.promptMsg = nil
	__pobt_hookClasses()
	return ""
end

function __web_service(code)
	__pobt_service = run(code, "pobt/service.lua")
	return ""
end

function __web_register(name, code)
	__pobt_register(name, run(code, "pobt/service/" .. name .. ".lua"))
	return ""
end

function __web_request(op, args)
	for _ = 1, 32 do
		local answer, frames = __pobt_service(op, args)
		if answer then
			return answer
		elseif type(frames) ~= "number" then
			error("service.lua: " .. op .. " answered nothing", 0)
		end
		for _ = 1, math.max(1, frames) do
			frame()
		end
		op, args = "__after", ""
	end
	error("service.lua: " .. op .. " did not settle", 0)
end
