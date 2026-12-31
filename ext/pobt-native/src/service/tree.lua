-- The tree page's operations ("tree.<op>"), on the build POB holds. `s` is service.lua's shared table: s.build(),
-- s.control(c), s.act(c, value), s.at(path), s.json.
--
-- The tree's shape comes from POB's own tree (Classes/PassiveTree.lua placed every node and built its connectors);
-- allocating, deallocating, choosing an ascendancy or a mastery effect does what PassiveTreeView's left click and
-- TreeTab's mastery popup do; the search is PassiveTreeView's own matching; a node's tooltip is
-- PassiveTreeView:AddNodeTooltip's, stat differences included.
return function(s)
	local ops = { }
	local pi = math.pi

	local TYPES = { Normal = 1, Notable = 2, Keystone = 3, Mastery = 4, Socket = 5, ClassStart = 6, AscendClassStart = 7 }

	local function spec()
		return assert(s.build().spec, "no passive tree")
	end

	local function round(v, k)
		k = k or 1
		return math.floor(v * k + 0.5) / k
	end

	-- The nodes PassiveTreeView draws and points at: placed, with artwork, not a proxy.
	local function shown(node)
		return node.x and node.y and node.group and not node.isProxy and not node.group.isProxy
	end

	-- Nodes as columns (JSON for a few thousand nodes stays small): id, position, type, drawn radius, pointer radius
	-- (PassiveTreeView's `rsq`), ascendancy (index into `asc`) and name.
	local function nodeColumns(list, ascIndex)
		local out = { id = { }, x = { }, y = { }, t = { }, r = { }, hit = { }, asc = { }, name = { } }
		for _, node in ipairs(list) do
			local i = #out.id + 1
			out.id[i] = node.id
			out.x[i] = round(node.x)
			out.y[i] = round(node.y)
			out.t[i] = TYPES[node.type] or 1
			out.r[i] = round((node.size or 0) / 2)
			out.hit[i] = round(math.sqrt(node.rsq or 0))
			out.asc[i] = node.ascendancyName and ascIndex(node.ascendancyName) or 0
			out.name[i] = node.dn or ""
		end
		return out
	end

	-- A connector as PassiveTree:BuildConnector lays it: PoE2's connection with an `orbit` (its sign the side) an arc of
	-- that orbit's radius through both nodes, its centre off the line between them; an arc of the group's orbit when
	-- both nodes are on the same orbit of the same group (the shorter way round); else a straight line. `[a, b]`, or
	-- `[a, b, cx, cy, r, a0, sweep]` with the canvas angles (0 to the right, clockwise).
	local function edge(n1, n2, radii, orbit, scale)
		scale = scale or 1
		if orbit and orbit ~= 0 and radii[math.abs(orbit) + 1] and n1.x and n2.x then
			local r = radii[math.abs(orbit) + 1] * scale
			local dx, dy = n2.x - n1.x, n2.y - n1.y
			local dist = math.sqrt(dx * dx + dy * dy)
			if dist > 0 and dist < r * 2 then
				local perp = math.sqrt(r * r - dist * dist / 4) * (orbit > 0 and 1 or -1)
				local cx, cy = n1.x + dx / 2 + perp * (dy / dist), n1.y + dy / 2 - perp * (dx / dist)
				local a1, a2 = math.atan2(n1.y - cy, n1.x - cx), math.atan2(n2.y - cy, n2.x - cx)
				if a1 > a2 then
					a1, a2 = a2, a1
				end
				local arc = a2 - a1
				if arc >= pi then
					a1 = a2
					arc = pi * 2 - arc
				end
				return { n1.id, n2.id, round(cx), round(cy), r, round(a1, 10000), round(arc, 10000) }
			end
			return { n1.id, n2.id }
		end
		if n1.g == n2.g and n1.o == n2.o and n1.angle and n2.angle and n1.group and (radii[n1.o + 1] or 0) > 0 then
			if n1.angle > n2.angle then
				n1, n2 = n2, n1
			end
			local arc = n2.angle - n1.angle
			if arc >= pi then
				n1, n2 = n2, n1
				arc = pi * 2 - arc
			end
			return { n1.id, n2.id, round(n1.group.x * scale), round(n1.group.y * scale), radii[n1.o + 1] * scale, round(n1.angle - pi / 2, 10000), round(arc, 10000) }
		end
		return { n1.id, n2.id }
	end

	-- The orbit of PoE2's connection between `a` and `b` (the node's own `connections`, as PassiveTree builds its
	-- connectors from), with the node it starts from; nil where the tree has none (PoE1's).
	local function connection(n1, n2)
		for _, c in ipairs(n1.connections or { }) do
			if c.id == n2.id then
				return c.orbit, n1, n2
			end
		end
		for _, c in ipairs(n2.connections or { }) do
			if c.id == n1.id then
				return c.orbit, n2, n1
			end
		end
	end

	local function edges(connectors, nodes, radii, out, seen, scale)
		for _, c in pairs(connectors) do
			local a, b = c.nodeId1, c.nodeId2
			local key = math.min(a, b) .. ":" .. math.max(a, b)
			local n1, n2 = nodes[a], nodes[b]
			if not seen[key] and n1 and n2 and shown(n1) and shown(n2) then
				seen[key] = true
				local orbit, from, to = connection(n1, n2)
				if orbit then
					out[#out + 1] = edge(from, to, radii, orbit, scale)
				else
					out[#out + 1] = edge(n1, n2, radii, nil, scale)
				end
			end
		end
		return out
	end

	-- The ascendancies the tree knows: `{ id, name, class }`, and a function giving an id's 1-based index.
	local function ascendancies(tree)
		local list, index = { }, { }
		local function at(id)
			if not index[id] then
				local entry = tree.ascendNameMap and tree.ascendNameMap[id]
				list[#list + 1] = {
					id = id,
					name = entry and entry.ascendClass and entry.ascendClass.name or id,
					class = entry and entry.class and entry.class.name or "",
				}
				index[id] = #list
			end
			return index[id]
		end
		return list, at
	end

	-- The tree of the active spec, once per tree version: its nodes, connectors, classes and bounds. Cluster jewel
	-- nodes change with the build: `read` gives them.
	function ops.geometry()
		local sp = spec()
		local tree = sp.tree
		local asc, ascIndex = ascendancies(tree)
		local list = { }
		for _, node in pairs(tree.nodes) do
			-- the nodes of the spec (PassiveSpec leaves out a cluster socket's inner sockets, `expansionJewel.parent`)
			local live = sp.nodes[node.id]
			if live and shown(live) then
				list[#list + 1] = live
			end
		end
		table.sort(list, function(a, b)
			return a.id < b.id
		end)
		local classes = { }
		for id, class in pairs(tree.classes) do
			local start = class.startNodeId and tree.nodes[class.startNodeId]
			classes[#classes + 1] = { id = id, name = class.name, x = start and round(start.x or 0), y = start and round(start.y or 0) }
		end
		local x0, y0, x1, y1 = math.huge, math.huge, -math.huge, -math.huge
		for _, node in ipairs(list) do
			x0, y0 = math.min(x0, node.x), math.min(y0, node.y)
			x1, y1 = math.max(x1, node.x), math.max(y1, node.y)
		end
		return {
			key = tostring(sp.treeVersion),
			nodes = nodeColumns(list, ascIndex),
			edges = edges(tree.connectors, sp.nodes, tree.orbitRadii, { }, { }, tree.scaleImage),
			asc = asc,
			classes = classes,
			ring = tree.constants and tree.constants.PSSCentreInnerRadius or 130,
			-- PassiveTree's `size`: PassiveTreeView's scale is min(view width, height) / size × 1.2 ^ zoomLevel
			size = tree.size,
			-- PassiveTreeView:Zoom's highest zoomLevel: PoE2's POB zooms further in (to 20) than PoE1's (to 12)
			maxZoom = tree.ddsMap ~= nil and 20 or 12,
			bounds = { round(x0), round(y0), round(x1), round(y1) },
		}
	end

	-- The file each image handle of the tree was loaded from, as PassiveTree:LoadImage found it (POB's own files:
	-- TreeData/…), relative to POB's folder. With the host's `ImgUri` (the image a handle shows, converted to a file
	-- the screens load when POB's is not one), that is used instead.
	local function imageFiles(tree)
		local files = { }
		local function find(name)
			for _, p in ipairs({ "TreeData/" .. name, "TreeData/" .. tree.treeVersion .. "/" .. name }) do
				local f = io.open(p, "rb")
				if f then
					f:close()
					return p
				end
			end
		end
		for name, data in pairs(tree.assets) do
			if data.handle and not files[data.handle] then
				files[data.handle] = find(name .. ".png")
			end
		end
		local versionNum = treeVersions[tree.treeVersion] and treeVersions[tree.treeVersion].num or 0
		for spriteType, data in pairs(tree.skillSprites or { }) do
			local maxZoom
			if not tree.imageZoomLevels then
				maxZoom = data
			elseif versionNum >= 3.19 then
				maxZoom = data[0.3835] or data[1]
			else
				maxZoom = data[#data]
			end
			if maxZoom and maxZoom.filename then
				local file = maxZoom.filename:gsub("%?%x+$", "")
				if versionNum >= 3.16 then
					file = file:gsub(".*/", "")
				end
				local path = find(file)
				for name in pairs(maxZoom.coords or { }) do
					local sprite = tree.spriteMap[name] and tree.spriteMap[name][spriteType]
					if sprite and sprite.handle and not files[sprite.handle] then
						files[sprite.handle] = path
					end
					break
				end
			end
		end
		local ok, legion = pcall(require, "TreeData.legion.tree-legion")
		if ok and type(legion) == "table" then
			for _, data in ipairs(legion.treeAssets or { }) do
				for name in pairs(data.coords or { }) do
					local asset = tree.assets[name]
					if asset and asset.handle and not files[asset.handle] then
						files[asset.handle] = "TreeData/legion/" .. data.filename
					end
					break
				end
			end
			for spriteType, data in pairs(legion) do
				local maxZoom = spriteType ~= "treeAssets" and data[#data]
				if maxZoom and maxZoom.filename then
					for name in pairs(maxZoom.coords or { }) do
						local sprite = tree.spriteMap[name] and tree.spriteMap[name][spriteType]
						if sprite and sprite.handle and not files[sprite.handle] then
							files[sprite.handle] = "TreeData/legion/" .. maxZoom.filename
						end
						break
					end
				end
			end
		end
		return files
	end

	-- PoE2's socketed jewels' art (PassiveTreeView:Draw's overlay: a unique's title, else its base's name): the tree's
	-- `jewel-sockets` texture array. The trees from 1_0 come without one (POB finds no asset and draws no jewel), so
	-- theirs is that of the latest earlier tree of POB's that has it, read from its tree.lua. `{ file, names }`: the
	-- array's file (from TreeData/) and each picture's `ddsCoords` entry; nil without one. Once per tree version.
	local jewelSheets = { }
	local function jewelSheet(tree)
		local version = tree.treeVersion
		if jewelSheets[version] ~= nil then
			return jewelSheets[version] or nil
		end
		local found = false
		for file, names in pairs(tree.ddsCoords or { }) do
			if file:match("^jewel%-sockets") then
				found = { file = version .. "/" .. file, names = names }
			end
		end
		local num = treeVersions[version] and treeVersions[version].num or 0
		for i = #(treeVersionList or { }), 1, -1 do
			local v = treeVersionList[i]
			if found then
				break
			end
			if v ~= version and treeVersions[v] and treeVersions[v].num < num then
				local f = io.open("TreeData/" .. v .. "/tree.lua", "rb")
				local text = f and f:read("*a")
				if f then
					f:close()
				end
				-- only the `["jewel-sockets…"]={…}` entry of its ddsCoords: the whole tree is megabytes of Lua
				local at = text and text:find('%["jewel%-sockets[^"]*"%]%s*=%s*{')
				if at then
					local open = text:find("{", at, true)
					local depth, i2 = 0, open
					while i2 <= #text do
						local c = text:sub(i2, i2)
						if c == "{" then
							depth = depth + 1
						elseif c == "}" then
							depth = depth - 1
							if depth == 0 then
								break
							end
						end
						i2 = i2 + 1
					end
					local chunk = (loadstring or load)("return { " .. text:sub(at, i2) .. " }")
					local ok, t = pcall(chunk or error)
					if ok and type(t) == "table" then
						for file, names in pairs(t) do
							found = { file = v .. "/" .. file, names = names }
						end
					end
				end
			end
		end
		jewelSheets[version] = found
		return found or nil
	end

	-- The art of the active spec's tree, as PassiveTreeView:Draw picks it: the background, the class art, group
	-- backgrounds and each node's artwork in each state. Images are `{ path, w, h }` (relative to `root`, POB's folder);
	-- sprites `[image, u0, v0, u1, v1, w, h]` (the part of the image, as fractions, and its size in POB's art pixels:
	-- PassiveTreeView:DrawAsset draws it `w × 2.66` tree units wide). Nodes are columns of sprite numbers (0: none).
	-- PoE2's images also come with their `smaller` copies (a half, a quarter, an eighth), for a view that shows them small.
	function ops.art()
		local sp = spec()
		local tree = sp.tree
		local versionNum = treeVersions[tree.treeVersion] and treeVersions[tree.treeVersion].num or 0
		local files = imageFiles(tree)
		local uriOf = __sg and __sg.ImgUri
		local root = (GetScriptPath()):gsub("\\", "/"):gsub("/$", "")
		local images, imageIndex = { }, { }
		local sprites, spriteIndex = { }, { }
		-- an image handle (`layer`: a texture array's, 0-based) as a number; POB's own file where it is one the
		-- screens load, else the host's file for it (a DDS layer, converted)
		local function image(handle, layer)
			local byLayer = imageIndex[handle]
			if not byLayer then
				byLayer = { }
				imageIndex[handle] = byLayer
			end
			local k = layer or 0
			if byLayer[k] == nil then
				-- Prefer ImgUri: it points at the host's cache under ${homeDir}, which the canvas may read. PoB's own
				-- TreeData path (relative `files[handle]` → root/…) is outside capabilities.fs.read and is refused.
				local path, w, h, absolute = nil, 0, 0, nil
				if uriOf and handle.id then
					path, w, h = uriOf(handle.id, k)
					absolute = true
				else
					path = not layer and files[handle]
					if path and handle.ImageSize then
						w, h = handle:ImageSize()
					end
				end
				if path and (w or 0) > 0 then
					images[#images + 1] = { path = path, w = w, h = h, absolute = absolute }
					byLayer[k] = #images
				else
					byLayer[k] = false
				end
			end
			return byLayer[k]
		end
		-- a sprite (an asset of `tree.assets`, or an entry of `tree.spriteMap`) as a number
		local function sprite(data)
			if type(data) == "string" then
				data = tree.assets[data]
			end
			if not data or not data.handle then
				return 0
			end
			if spriteIndex[data] == nil then
				local img = image(data.handle)
				local w, h = data.width or 0, data.height or 0
				if img and w == 0 then
					w, h = images[img].w, images[img].h
				end
				if img and w > 0 then
					sprites[#sprites + 1] = { img, data[1] or 0, data[2] or 0, data[3] or 1, data[4] or 1, w, h }
					spriteIndex[data] = #sprites
				else
					spriteIndex[data] = 0
				end
			end
			return spriteIndex[data]
		end

		-- PoE2's tree (its PassiveTree has a `ddsMap`): its art is texture arrays (`ddsCoords`, a picture being a
		-- layer) or, from 1_0, sprite sheets (`spriteCoords`, in `spriteMap`), drawn at the size PassiveTreeView gives
		-- it (the node's `targetSize`, a class's background size), `width` each side of the centre: DrawAsset's scale
		-- is 1 (`scaleImage`), not 1.33. The icons of nodes not allocated are dimmed: a texture array's dimmed copy
		-- (skills-disabled), else the icon at POB's halfGray.
		local poe2 = tree.ddsMap ~= nil
		local art2
		-- the images whose smaller copies draw as they do: the host's pages, and a picture that is a file of its own. A
		-- sheet of POB's has its sprites side by side, which run into each other made smaller.
		local whole = { }
		if poe2 then
			local handles, byName = { }, { }
			for file, names in pairs(tree.ddsCoords) do
				local off = file:match("^skills%-disabled") and "off" or "on"
				for name, layer in pairs(names) do
					local e = byName[name] or { }
					byName[name] = e
					local path = tree.treeVersion .. "/" .. file
					if not e[off] or path < e[off][1] then
						e[off] = { path, layer }
					end
				end
			end
			-- the jewels' art, an earlier tree's where this one has none
			local sheet = jewelSheet(tree)
			for name, c in pairs(sheet and sheet.names or { }) do
				byName[name] = byName[name] or { on = { sheet.file, c } }
			end
			local function handle(file)
				if handles[file] == nil then
					local h = NewImageHandle()
					h:Load("TreeData/" .. file, "CLAMP")
					handles[file] = h
				end
				return handles[file]
			end
			for _, data in pairs(tree.assets) do
				if type(data[1]) == "string" and data.handle and not files[data.handle] then
					files[data.handle] = "TreeData/" .. tree.treeVersion .. "/" .. data[1]
				end
			end
			-- layer `index` (0-based) of a texture array: its image, its part (fractions) and size; a cell of the
			-- host's pages of the array's layers (ImgAtlas), so the canvas loads a few files rather than one a layer
			local atlasOf = __sg and __sg.ImgAtlas
			local atlases = { }
			local function layer(h, index)
				local a = atlases[h]
				if a == nil then
					local json = atlasOf and h.id and atlasOf(h.id)
					a = json and s.json.decode(json) or false
					if a then
						a.images = { }
					end
					atlases[h] = a
				end
				local c = a and a.cells[index + 1]
				if c then
					local p = a.pages[c[1]]
					if not a.images[c[1]] then
						images[#images + 1] = { path = p.uri, w = p.w, h = p.h, absolute = true }
						whole[#images] = true
						a.images[c[1]] = #images
					end
					return a.images[c[1]], c[2] / p.w, c[3] / p.h, (c[2] + c[4]) / p.w, (c[3] + c[5]) / p.h, c[4], c[5]
				end
				local img = image(h, index)
				if img then
					return img, 0, 0, 1, 1, images[img].w, images[img].h
				end
			end
			local made = { }
			-- the picture named `name` (a ddsMap, assets or spriteMap name), `w` × `h` each side of its centre (its own
			-- size when not given); `off`: dimmed, its dimmed copy where there is one, else marked to be drawn at
			-- halfGray (the sprite's 8th entry, 1). A sprite number, 0 for none.
			art2 = function(name, w, h, off)
				if not name then
					return 0
				end
				local key = name .. "|" .. tostring(w) .. "|" .. tostring(h) .. "|" .. tostring(off)
				if made[key] then
					return made[key]
				end
				local out = 0
				local e = byName[name]
				local asset = not e and (tree.assets[name] or tree.spriteMap and tree.spriteMap[name])
				if e then
					local at = off and e.off or e.on or e.off
					-- an entry is a layer's number (1-based), or `{ x, y, w, h, layer }`: a part of the layer, in pixels
					-- (applyDDSCoords)
					local c = type(at[2]) == "table" and at[2]
					local img, u0, v0, u1, v1, lw, lh = layer(handle(at[1]), (c and c[5] or at[2]) - 1)
					if img and c and (lw or 0) > 0 and (lh or 0) > 0 then
						-- parts of a layer side by side, but for a picture that has the layer to itself
						if c[3] * c[4] * 2 < lw * lh then
							whole[img] = false
						end
						local du, dv = (u1 - u0) / lw, (v1 - v0) / lh
						u0, v0, u1, v1 = u0 + c[1] * du, v0 + c[2] * dv, u0 + (c[1] + c[3]) * du, v0 + (c[2] + c[4]) * dv
						lw, lh = c[3], c[4]
					end
					if img then
						sprites[#sprites + 1] = { img, u0, v0, u1, v1, w or lw, h or lh }
						out = #sprites
					end
				elseif asset and asset.handle then
					local img = image(asset.handle)
					if img then
						local uv = type(asset[1]) == "number" and asset or { 0, 0, 1, 1 }
						if uv ~= asset and whole[img] == nil then
							whole[img] = true
						elseif uv == asset then
							whole[img] = false
						end
						sprites[#sprites + 1] = { img, uv[1], uv[2], uv[3], uv[4], w or asset.width or images[img].w, h or asset.height or images[img].h,
							off and 1 or nil }
						out = #sprites
					end
				end
				made[key] = out
				return out
			end
		end

		-- nodes: their artwork when allocated, when a click's path, unallocated, and hovered (PassiveTreeView:Draw)
		local cols = { id = { }, baseOn = { }, basePath = { }, baseOff = { }, baseHover = { }, frameOn = { }, framePath = { }, frameOff = { }, effect = { }, under = { } }
		local list = { }
		for _, node in pairs(sp.nodes) do
			if shown(node) then
				list[#list + 1] = node
			end
		end
		table.sort(list, function(a, b)
			return a.id < b.id
		end)
		local function frame(node, state)
			if node.type == "ClassStart" then
				return sprite(state == "alloc" and node.startArt or "PSStartNodeBackgroundInactive")
			elseif node.type == "AscendClassStart" then
				local name = versionNum >= 3.10 and "AscendancyMiddle" or "PassiveSkillScreenAscendancyMiddle"
				local prefix = node.ascendancyName and tree.bloodlineSpritePrefixes and tree.bloodlineSpritePrefixes[node.ascendancyName]
				return sprite(prefix and tree.assets[prefix .. name] and prefix .. name or name)
			elseif node.type == "Socket" or node.type == "Mastery" or not node.overlay then
				return 0
			end
			local name = node.overlay[state .. (node.ascendancyName and "Ascend" or "") .. (node.isBlighted and "Blighted" or "")]
			if name and node.ascendancyName then
				local prefix = node.bloodlineOverlayPrefix or (tree.bloodlineSpritePrefixes and tree.bloodlineSpritePrefixes[node.ascendancyName])
				if prefix and tree.assets[prefix .. name] then
					name = prefix .. name
				end
			end
			return name and sprite(name) or 0
		end
		local function base(node, state)
			if node.type == "Socket" then
				local key = node.overlay and node.overlay[state .. (node.expansionJewel and "Alt" or "")]
				return key and sprite((node.name == "Charm Socket" and "Azmeri" or "") .. key) or 0
			elseif node.type == "Mastery" then
				if node.masteryEffects then
					local m = node.masterySprites or { }
					if state == "alloc" then
						return sprite(m.activeIcon and m.activeIcon.masteryActiveSelected)
					elseif state == "hover" then
						return sprite(m.inactiveIcon and m.inactiveIcon.masteryConnected)
					end
					return sprite(m.inactiveIcon and m.inactiveIcon.masteryInactive)
				end
				return sprite(node.sprites and node.sprites.mastery)
			elseif node.type == "ClassStart" or node.type == "AscendClassStart" or not node.sprites then
				return 0
			end
			return sprite(node.sprites[node.type:lower() .. (state == "alloc" and "Active" or "Inactive")])
		end
		-- PoE2's nodes (PassiveTreeView:Draw): a socket's frame is its base; a node's icon (dimmed while not
		-- allocated, also hovered) under its frame (`overlay`); an ascendancy's start only its middle; a notable's
		-- effect art, lit when allocated. Group centre art (OnlyImage), drawn faintly by POB, is left out.
		local function node2(i, node)
			local ts = node.targetSize or { }
			local ov = ts.overlay or { }
			local fx = ts.effect or { }
			local function frame2(state)
				return art2(node.overlay and node.overlay[state], ov.width, ov.height)
			end
			cols.under[i] = 0
			cols.effect[i] = 0
			cols.baseOn[i], cols.basePath[i], cols.baseOff[i], cols.baseHover[i] = 0, 0, 0, 0
			cols.frameOn[i], cols.framePath[i], cols.frameOff[i] = 0, 0, 0
			if node.type == "ClassStart" or node.type == "OnlyImage" then
				return
			elseif node.type == "AscendClassStart" then
				local name = "AscendancyMiddle"
				if node.ascendancyName and tree.secondaryAscendNameMap and tree.secondaryAscendNameMap[node.ascendancyName] then
					name = "Azmeri" .. name
				end
				local s = art2(name, ov.width, ov.height)
				cols.frameOn[i], cols.framePath[i], cols.frameOff[i] = s, s, s
			elseif node.type == "Socket" or node.containJewelSocket then
				local function socket(state)
					return art2(node.overlay and node.overlay[state], ts.width, ts.height)
				end
				cols.baseOn[i], cols.basePath[i], cols.baseOff[i] = socket("alloc"), socket("path"), socket("unalloc")
				cols.baseHover[i] = cols.baseOn[i]
			else
				cols.baseOn[i] = art2(node.icon, ts.width, ts.height)
				cols.baseOff[i] = art2(node.icon, ts.width, ts.height, true)
				cols.basePath[i], cols.baseHover[i] = cols.baseOff[i], cols.baseOff[i]
				cols.frameOn[i], cols.framePath[i], cols.frameOff[i] = frame2("alloc"), frame2("path"), frame2("unalloc")
				if node.activeEffectImage then
					cols.effect[i] = -art2(node.activeEffectImage, fx.width, fx.height)
				end
			end
		end
		for _, node in ipairs(list) do
			local i = #cols.id + 1
			cols.id[i] = node.id
			if poe2 then
				node2(i, node)
			else
				cols.baseOn[i] = base(node, "alloc")
				cols.basePath[i] = base(node, "path")
				cols.baseOff[i] = base(node, "unalloc")
				-- hovered: POB draws the node as allocated, but a node's icon by its allocation; a mastery "connected"
				cols.baseHover[i] = (node.type == "Socket" and base(node, "alloc")) or (node.type == "Mastery" and base(node, "hover")) or base(node, "unalloc")
				-- masteries and effects are drawn on layer 15, under the connectors (20); other nodes on 25
				cols.under[i] = node.type == "Mastery" and 1 or 0
				cols.frameOn[i] = frame(node, "alloc")
				cols.framePath[i] = frame(node, "path")
				cols.frameOff[i] = frame(node, "unalloc")
				-- the effect art: a mastery's when allocated (negative: only then), a tattoo's always
				local effect = 0
				if node.type == "Mastery" and node.masteryEffects and node.masterySprites and node.masterySprites.activeEffectImage then
					effect = -sprite(node.masterySprites.activeEffectImage.masteryActiveEffect)
				elseif node.isTattoo and node.effectSprites then
					effect = sprite(node.effectSprites.tattooActiveEffect)
				end
				cols.effect[i] = effect
			end
		end

		-- group backgrounds (renderGroup): an ascendancy's art, or the group's by its largest orbit (3: a half,
		-- mirrored below); cluster jewel groups take the Alt art
		local groups = { }
		local asc, ascIndex = ascendancies(tree)
		local function group(g, expansion)
			local s, half = 0, false
			if g.ascendancyName then
				if g.isAscendancyStart then
					s = sprite("Classes" .. g.ascendancyName)
				end
			elseif g.oo and g.oo[3] then
				s, half = sprite(expansion and "GroupBackgroundLargeHalfAlt" or "PSGroupBackground3"), true
			elseif g.oo and g.oo[2] then
				s = sprite(expansion and "GroupBackgroundMediumAlt" or "PSGroupBackground2")
			elseif g.oo and g.oo[1] then
				s = sprite(expansion and "GroupBackgroundSmallAlt" or "PSGroupBackground1")
			end
			if s > 0 and g.x and g.y then
				groups[#groups + 1] = { round(g.x), round(g.y), s, half and 1 or 0, g.ascendancyName and ascIndex(g.ascendancyName) or 0 }
			end
		end
		local scale2 = tree.scaleImage or 1
		if poe2 then
			-- PoE2: the ascendancies' backgrounds (the one an alternate replaces only), then each group's own
			local names = { }
			for name, data in pairs(tree.ascendNameMap or { }) do
				local a = data.ascendClass
				if a and a.background and not a.replace then
					names[#names + 1] = name
				end
			end
			table.sort(names)
			for _, name in ipairs(names) do
				local bg = tree.ascendNameMap[name].ascendClass.background
				local sprite2 = art2(bg.image, bg.width, bg.height)
				if sprite2 > 0 then
					groups[#groups + 1] = { round(bg.x * scale2), round(bg.y * scale2), sprite2, 0, ascIndex(name) }
				end
			end
			for _, g in pairs(tree.groups) do
				local bg = g.background
				if not g.isProxy and bg and g.x and g.y then
					local x, y = g.x * scale2, g.y * scale2
					if bg.offsetX and bg.offsetY then
						x, y = g.x + bg.offsetX, g.y + bg.offsetY
					end
					local sprite2 = art2(bg.image)
					if sprite2 > 0 then
						groups[#groups + 1] = { round(x), round(y), sprite2, bg.isHalfImage ~= nil and 1 or 0, 0 }
					end
				end
			end
		else
			for _, g in pairs(tree.groups) do
				if not g.isProxy then
					group(g)
				end
			end
			for _, sub in pairs(sp.subGraphs or { }) do
				group(sub.group, true)
			end
		end

		-- the class background art, where PassiveTreeView:Draw places it for each class
		local classArt = { }
		-- PoE2: `[classId, sprite, x, y, ascendancy, angle]`: the class's background ("*": unless one of its
		-- ascendancies' is drawn), an ascendancy's in its place, the lit ring turned towards the class's start, and the
		-- tree centre over them
		for id, class in pairs(poe2 and tree.classes or { }) do
			local bg = class.background
			if bg then
				local x, y = bg.x * scale2, bg.y * scale2
				local function add(sprite2, ascendancy, px, py, angle)
					if sprite2 > 0 then
						classArt[#classArt + 1] = { id, sprite2, round(px or x, 10), round(py or y, 10), ascendancy or "", angle and round(angle, 10000) or nil }
					end
				end
				add(art2(bg.image, bg.width, bg.height), "*")
				for _, a in pairs(class.classes or { }) do
					if a.background and a.background.image then
						add(art2(a.background.image, bg.width, bg.height), a.id or a.name)
					end
				end
				local start = sp.nodes[class.startNodeId] or tree.nodes[class.startNodeId]
				if bg.active and start then
					-- DrawQuadAndRotate turns the quad about (y, y), then moves it back by (x, y)
					local angle = pi / 2 + math.atan2(start.y - y, start.x - x)
					local d = x - y
					add(art2("BGTreeActive", bg.active.width, bg.active.height), "", x + d * math.cos(angle), y + d * math.sin(angle), angle)
				end
				if bg.bg then
					add(art2("BGTree", bg.bg.width, bg.bg.height), "")
				end
			end
		end
		for id, at in pairs(poe2 and { } or { [1] = { "BackgroundStr", -2750, 1600 }, [2] = { "BackgroundDex", 2550, 1600 }, [3] = { "BackgroundInt", -250, -2200 },
			[4] = { "BackgroundStrDex", -150, 2350 }, [5] = { "BackgroundStrInt", -2100, -1500 }, [6] = { "BackgroundDexInt", 2350, -1950 } }) do
			local s = sprite(at[1])
			if s > 0 then
				classArt[#classArt + 1] = { id, s, at[2], at[3] }
			end
		end

		-- connectors, as PassiveTreeView's renderConnector draws them (DrawImageQuad of `connector.type .. state` on
		-- the quad of PassiveTree:BuildConnector / BuildArc). Each quad maps its texture affinely: texture (u, v) is at
		-- origin + u·U + v·V. A line repeats its texture `t` times along U; an arc shows the part of its texture
		-- inside the kite (centre, origin + V·t, origin, origin + U·t). `[a, b, kind, Normal…, Active…]`, kind 0 a
		-- line (one quad for every state), n an arc of orbit n (Normal and Intermediate share a quad, Active has its
		-- own: its art is larger); a quad is `ox, oy, ux, uy, vx, vy, t`.
		local function quad(c, v)
			local function r(x)
				return round(x, 10)
			end
			if c.type == "LineConnector" then
				local t = c.c[13]
				return { r(v[3]), r(v[4]), r((v[5] - v[3]) / t), r((v[6] - v[4]) / t), r(v[1] - v[3]), r(v[2] - v[4]), round(t, 10000) }
			end
			local p = c.c[15]
			return { r(v[5]), r(v[6]), r((v[7] - v[5]) / p), r((v[8] - v[6]) / p), r((v[3] - v[5]) / p), r((v[4] - v[6]) / p), round(p, 10000) }
		end
		local conn = { }
		-- PoE2's connector art sets (Character, CharacterAscendancy, CharacterPlanned…), 0-based in order seen
		local sets, setIndex = { }, { }
		local function artSet(prefix)
			if not setIndex[prefix] then
				sets[#sets + 1] = prefix
				setIndex[prefix] = #sets - 1
			end
			return setIndex[prefix]
		end
		local function connector(c)
			local n1, n2 = sp.nodes[c.nodeId1], sp.nodes[c.nodeId2]
			if not (n1 and n2 and shown(n1) and shown(n2) and c.vert and c.c) then
				return
			end
			local out = { c.nodeId1, c.nodeId2, c.type == "LineConnector" and 0 or tonumber(c.type:match("^Orbit(%d+)$")) or 0 }
			if out[3] == 0 and c.type ~= "LineConnector" then
				return
			end
			for _, v in ipairs(quad(c, c.vert.Normal)) do
				out[#out + 1] = v
			end
			if out[3] > 0 then
				for _, v in ipairs(quad(c, c.vert.Active)) do
					out[#out + 1] = v
				end
			end
			-- PoE2: the connector's art set (its connectionArt), after the quads
			if poe2 then
				out[#out + 1] = artSet(c.connectionArt or "")
			end
			conn[#conn + 1] = out
		end
		for _, c in pairs(tree.connectors) do
			connector(c)
		end
		for _, sub in pairs(sp.subGraphs or { }) do
			for _, c in pairs(sub.connectors or { }) do
				connector(c)
			end
		end
		table.sort(conn, function(a, b)
			return a[1] < b[1] or a[1] == b[1] and (a[2] < b[2] or a[2] == b[2] and a[4] < b[4])
		end)
		-- the connector art by kind (0: LineConnector, n: Orbit n) and state
		local connArt = { }
		-- PoE2: set k's kinds at k × 10 + kind, every one of them given
		for k, prefix in ipairs(sets) do
			for kind = 0, 9 do
				local name = prefix .. (kind == 0 and "LineConnector" or "Orbit" .. kind)
				connArt[(k - 1) * 10 + kind + 1] = { art2(name .. "Normal"), art2(name .. "Intermediate"), art2(name .. "Active") }
			end
		end
		for kind = 0, poe2 and -1 or 9 do
			local name = kind == 0 and "LineConnector" or "Orbit" .. kind
			if tree.assets[name .. "Normal"] then
				connArt[kind + 1] = { sprite(name .. "Normal"), sprite(name .. "Intermediate"), sprite(name .. "Active") }
			end
		end

		-- art drawn by what the build holds (`read` names it): the art of a socketed jewel
		-- (PassiveTreeView:GetJewelSocketOverlay) and a jewel's radius rings
		local named = { }
		for _, name in ipairs({ "JewelSocketActiveRed", "JewelSocketActiveGreen", "JewelSocketActiveBlue", "JewelSocketActivePrismatic",
			"JewelSocketActiveAbyss", "JewelSocketActiveLegion", "JewelSocketActiveBlightcore", "JewelSocketActiveAltPurple",
			"JewelSocketActiveAltBlue", "JewelSocketActiveAltRed", "CharmSocketActiveStr", "CharmSocketActiveInt", "CharmSocketActiveDex" }) do
			for _, n in ipairs({ name, name .. "Alt" }) do
				if tree.assets[n] then
					named[n] = sprite(n)
				end
			end
		end
		-- PoE2: a socketed jewel's art (its unique's title or its base), at the size a socket draws it
		if poe2 then
			local ov = tree.GetNodeTargetSize and (tree:GetNodeTargetSize({ type = "Socket" }) or { }).overlay or { }
			local sheet = jewelSheet(tree)
			for name in pairs(sheet and sheet.names or { }) do
				named[name] = art2(name, ov.width, ov.height)
			end
		end
		local viewer = s.build().treeTab.viewer
		local ringFiles = { ring = "Assets/ring.png", jewelShadedOuterRing = "Assets/ShadedOuterRing.png",
			jewelShadedOuterRingFlipped = "Assets/ShadedOuterRingFlipped.png", jewelShadedInnerRing = "Assets/ShadedInnerRing.png",
			jewelShadedInnerRingFlipped = "Assets/ShadedInnerRingFlipped.png" }
		for _, pair in ipairs({ { "eternal", "EternalEmpire" }, { "karui", "Karui" }, { "maraketh", "Maraketh" }, { "templar", "Templar" },
			{ "vaal", "Vaal" }, { "kalguur", "Kalguuran" } }) do
			ringFiles[pair[1] .. "1"] = "TreeData/PassiveSkillScreen" .. pair[2] .. "JewelCircle1.png"
			ringFiles[pair[1] .. "2"] = "TreeData/PassiveSkillScreen" .. pair[2] .. "JewelCircle2.png"
		end
		for key, path in pairs(ringFiles) do
			local handle = viewer[key]
			if handle then
				files[handle] = files[handle] or path
				named[key] = sprite({ handle = handle })
			end
		end
		-- the radii a socket shows when hovered (build.data.jewelRadius): `[outer, inner, colour]`, POB's colour code;
		-- PoE2's 1.2 × as far (PassiveTreeJewelDistanceMultiplier), and not its Time-Lost jewels' grown radii
		local radii = { }
		local mult = poe2 and data.gameConstants and data.gameConstants.PassiveTreeJewelDistanceMultiplier or 1
		for _, r in ipairs(s.build().data.jewelRadius or { }) do
			if not r.increased then
				radii[#radii + 1] = { r.outer * mult, r.inner * mult, r.col }
			end
		end

		local extra = { }
		for _, sub in pairs(sp.subGraphs or { }) do
			for _, node in ipairs(sub.nodes or { }) do
				extra[#extra + 1] = node.id
			end
		end
		table.sort(extra)
		if __sg and __sg.ImgSmaller then
			local list, at = { }, { }
			for i, img in ipairs(images) do
				if whole[i] and img.absolute then
					list[#list + 1] = { img.path, img.w, img.h }
					at[#at + 1] = i
				end
			end
			for k, uris in ipairs(#list > 0 and s.json.decode(__sg.ImgSmaller(s.json.encode(list))) or { }) do
				if #uris > 0 then
					images[at[k]].smaller = uris
				end
			end
		end
		return {
			connectors = conn,
			connArt = connArt,
			named = named,
			radii = radii,
			key = tostring(sp.treeVersion) .. ":" .. table.concat(extra, ","),
			root = root,
			images = images,
			sprites = sprites,
			background = poe2 and art2("Background2") or sprite(tree.assets.Background2 or tree.assets.Background1),
			-- DrawAsset's scale of a sprite's size (art pixels to tree units, each side of the centre): PoE2's 1
			artScale = poe2 and (tree.scaleImage or 1) or nil,
			classArt = classArt,
			classId = sp.curClassId,
			groups = groups,
			asc = asc,
			nodes = cols,
		}
	end

	-- PassiveTreeView's prepSearch: quoted phrases, then words, lower case.
	local function searchParams(text)
		local search = tostring(text or ""):lower()
		local words = { }
		for phrase in search:gmatch('"([^"]*)"') do
			words[#words + 1] = phrase
			search = search:gsub('"' .. phrase:gsub("([%(%)%%%.%[%]%*%+%-%?%^%$])", "%%%1") .. '"', "")
		end
		for word in search:gmatch("(%S*)") do
			if word:match("%S") then
				words[#words + 1] = word
			end
		end
		return words
	end

	local function matches(text)
		local viewer = s.build().treeTab.viewer
		local params = searchParams(text)
		local out = { }
		if #params == 0 then
			return out
		end
		local saved = viewer.searchParams
		viewer.searchParams = params
		-- PoE2's POB asks for the build first: DoesNodeMatchSearchParams(build, node)
		local withBuild = debug.getinfo(viewer.DoesNodeMatchSearchParams, "u").nparams >= 3
		local b = s.build()
		for id, node in pairs(spec().nodes) do
			local match
			if withBuild then
				match = shown(node) and viewer:DoesNodeMatchSearchParams(b, node)
			else
				match = shown(node) and viewer:DoesNodeMatchSearchParams(node)
			end
			if match then
				out[#out + 1] = id
			end
		end
		viewer.searchParams = saved
		table.sort(out)
		return out
	end

	-- The spec list as TreeTab:Draw fills its drop-down (without "Manage trees...").
	local function specControl()
		local tt = s.build().treeTab
		local c = tt.controls.specSelect
		c.selIndex = tt.activeSpec
		c:SetList(tt:GetSpecList())
		return s.control(c)
	end

	local function keys(t)
		local out = { }
		for id in pairs(t or { }) do
			out[#out + 1] = id
		end
		table.sort(out)
		return out
	end

	-- TreeTab's tree version line: shown (TreeTab's `showConvert`) when the active spec's tree is not the latest
	-- version, with POB's text and its two buttons' labels (POB's own, colour codes included).
	local function convertLine(b, sp)
		local tt = b.treeTab
		if not tt.showConvert then
			return nil
		end
		local c = tt.controls
		local function label(ctl)
			return ctl and ctl:GetProperty("label") or ""
		end
		return {
			text = label(c.specConvertText),
			button = label(c.specConvert),
			allButton = label(c.specConvertAll),
			current = treeVersions[sp.treeVersion] and treeVersions[sp.treeVersion].display or tostring(sp.treeVersion),
			latest = treeVersions[latestTreeVersion] and treeVersions[latestTreeVersion].display or tostring(latestTreeVersion),
		}
	end

	-- The jewels in the tree's sockets, as PassiveTreeView:Draw shows them: `[id, overlay, ring, outer, inner, x, y]`
	-- per socket with a jewel and allocated: the jewel's art (GetJewelSocketOverlay), and its radius rings where POB
	-- draws them (`ring`: "" for none, else which art; `x, y`: where, Impossible Escape's at its keystones, one entry each).
	local function jewels(b, sp, granted)
		local out = { }
		local viewer = b.treeTab.viewer
		for id, node in pairs(sp.nodes) do
			if node.type == "Socket" and shown(node) then
				local ok, _, jewel = pcall(b.itemsTab.GetSocketAndJewelForNodeID, b.itemsTab, id)
				local isAlloc = node.alloc or (granted and granted[id])
				if ok and jewel and isAlloc then
					local useAltArt = node.expansionJewel and not (jewel.base and jewel.base.subType == "Blightcore")
					local overlay
					local tree = sp.tree
					if tree.ddsMap ~= nil then
						-- PoE2's POB draws the jewel itself: a unique's own art where the tree has it, else its base's
						local sheet = jewelSheet(tree)
						local own = jewel.rarity == "UNIQUE" and jewel.title
							and (tree.ddsMap[jewel.title] or tree.assets[jewel.title] or tree.spriteMap and tree.spriteMap[jewel.title]
								or sheet and sheet.names[jewel.title])
						overlay = own and jewel.title or jewel.baseName or ""
					else
						overlay = viewer:GetJewelSocketOverlay(jewel, useAltArt) or ""
					end
					local conquered = jewel.jewelData and jewel.jewelData.conqueredBy and jewel.jewelData.conqueredBy.conqueror
						and jewel.jewelData.conqueredBy.conqueror.type and jewel.jewelData.conqueredBy.conqueror.type:match("^abyss_")
					-- PoE2's POB: the radius the spec gives the jewel (a Time-Lost jewel's grown), its rings 1.2 × as far
					-- (PassiveTreeJewelDistanceMultiplier), none round a socket of no radius
					local poe2 = tree.ddsMap ~= nil
					local index = poe2 and sp.GetJewelRadiusIndex and sp:GetJewelRadiusIndex(jewel) or jewel.jewelRadiusIndex
					local mult = poe2 and data.gameConstants and data.gameConstants.PassiveTreeJewelDistanceMultiplier or 1
					local radData = node.alloc and node.name ~= "Charm Socket" and (not node.expansionJewel or node.expansionJewel.size == 2)
						and not node.containJewelSocket and not node.noRadius
						and not conquered and index and b.data.jewelRadius[index]
					local outer = radData and radData.outer * mult or 0
					local title = jewel.title or ""
					-- the keystones' rings: Impossible Escape's (PoE1), From Nothing's (PoE2)
					local keystones = radData and jewel.jewelData and (title:match("Impossible Escape") and jewel.jewelData.impossibleEscapeKeystones
						or title == "From Nothing" and jewel.jewelData.fromNothingKeystones)
					if keystones then
						for name in pairs(keystones) do
							local k = sp.tree.keystoneMap[name]
							if k and k.x and k.y and (not poe2 or k.name == name) then
								out[#out + 1] = { id, overlay, poe2 and "shaded" or "impossible", outer, 150, round(k.x), round(k.y) }
							end
						end
						radData = nil
					end
					local ring = ""
					if radData then
						-- PoE2's trees from 1_0 have no conquerors' ring art: shaded there
						ring = not poe2 and ((title:match("^Brutal Restraint") and "maraketh") or (title:match("^Elegant Hubris") and "eternal")
							or (title:match("^Glorious Vanity") and "vaal") or (title:match("^Lethal Pride") and "karui")
							or (title:match("^Militant Faith") and "templar") or (title:match("^Heroic Tragedy") and "kalguur")) or "shaded"
					end
					out[#out + 1] = { id, overlay, ring, outer, radData and radData.inner * mult * 1.06 or 0, round(node.x), round(node.y) }
				end
			end
		end
		table.sort(out, function(a, c)
			return a[1] < c[1]
		end)
		return out
	end

	-- PoE2: where the game shows the build's ascendancy: in the class's portrait at the tree's centre, where POB draws
	-- only its background (its passives it lays out beside the tree, with the others'). An ascendancy's background is
	-- the class's size, so it is a shift: `{ id, dx, dy }` (POB's `ascendancyName`, tree units), nil without one.
	local function ascShift(sp)
		local tree = sp.tree
		if tree.ddsMap == nil or not sp.curAscendClassId or sp.curAscendClassId == 0 then
			return nil
		end
		local cb = sp.curClass and sp.curClass.background
		local ab = sp.curAscendClass and sp.curAscendClass.background
		if not (cb and ab and cb.x and ab.x and cb.y and ab.y) then
			return nil
		end
		local k = tree.scaleImage or 1
		return { id = sp.curAscendClassBaseName, dx = round((cb.x - ab.x) * k, 10), dy = round((cb.y - ab.y) * k, 10) }
	end

	-- PoE2's weapon set passives (POB's `allocMode`): the set the tree allocates for now (0: the main tree), how many
	-- sets the build can use, each set's colour (POB's WEAPONSET<n>), and the allocated nodes of a set as
	-- `{ id, set }`. Nil on a POB without them (PoE1's).
	local function weaponSets(b, sp)
		if sp.allocMode == nil then
			return nil
		end
		local nodes, most = { }, 0
		for id, node in pairs(sp.allocNodes) do
			local set = node.allocMode or 0
			if set > 0 then
				nodes[#nodes + 1] = { id, set }
				most = math.max(most, set)
			end
		end
		table.sort(nodes, function(x, y)
			return x[1] < y[1]
		end)
		local t = b.itemsTab
		local count = math.max(t and s.weaponSetCount and s.weaponSetCount(t) or 2, most)
		local colours = { }
		for set = 1, count do
			colours[set] = colorCodes["WEAPONSET" .. set] or colorCodes.NORMAL
		end
		return { mode = sp.allocMode, count = count, colours = colours, nodes = nodes }
	end

	-- The build's trees in POB's order: `{ title, class, ascendancy, points, version, latest }`.
	local function trees(b)
		local out = { }
		for i, tree in ipairs(b.treeTab.specList) do
			local used, asc = tree:CountAllocNodes()
			local version = treeVersions[tree.treeVersion]
			out[i] = {
				title = tree.title or "Default",
				class = tree.curClassName or "",
				ascendancy = (tree.curAscendClassId or 0) ~= 0 and tree.curAscendClassName or "",
				points = used,
				ascPoints = asc,
				version = version and version.display or tostring(tree.treeVersion),
				latest = tree.treeVersion:match("^" .. latestTreeVersion) ~= nil,
			}
		end
		return out
	end

	-- What the header's class drop-downs of POB offer: the classes with their ascendancies, and (PoE1) the secondary
	-- ascendancies, each `{ id, name }`; id 0 none.
	local function classes(b)
		local list, secondary = { }, { }
		for _, class in ipairs(b.controls.classDrop and b.controls.classDrop.list or { }) do
			local asc = { }
			for _, a in ipairs(class.ascendancies or { }) do
				asc[#asc + 1] = { id = a.ascendClassId, name = a.label }
			end
			list[#list + 1] = { id = class.classId, name = class.label, ascendancies = asc }
		end
		local drop = b.controls.secondaryAscendDrop
		if drop and b.UpdateSecondaryAscendancyDropdown then
			b:UpdateSecondaryAscendancyDropdown()
			for _, a in ipairs(drop.list or { }) do
				secondary[#secondary + 1] = { id = a.ascendClassId, name = a.label }
			end
		end
		return { list = list, secondary = #secondary > 1 and secondary or { } }
	end

	-- How many tattoos the tree holds; nil on a game without them.
	local function tattooCount(sp)
		if not (sp.tree.tattoo and sp.tree.tattoo.nodes) then
			return nil
		end
		local n = 0
		for _, node in pairs(sp.hashOverrides or { }) do
			if node.isTattoo then
				n = n + 1
			end
		end
		return n
	end

	-- What changes as the build changes: the allocation, class and ascendancy, points, the spec list, the search, and
	-- cluster jewel nodes (`extra`).
	function ops.read()
		local b = s.build()
		local sp = spec()
		local tree = sp.tree
		local asc, ascIndex = ascendancies(tree)
		local extraNodes, extraEdges, seen = { }, { }, { }
		for _, sub in pairs(sp.subGraphs or { }) do
			for _, node in ipairs(sub.nodes or { }) do
				if shown(node) then
					extraNodes[#extraNodes + 1] = node
				end
			end
			edges(sub.connectors or { }, sp.nodes, tree.orbitRadii, extraEdges, seen, sp.tree.scaleImage)
		end
		local env = b.calcsTab and b.calcsTab.mainEnv
		local display = b.controls.pointDisplay or { }
		return {
			key = tostring(sp.treeVersion),
			alloc = keys(sp.allocNodes),
			granted = keys(env and env.grantedPassives),
			className = sp.curClassName or "",
			classId = sp.curClassId,
			ascendancy = sp.curAscendClassBaseName or "",
			ascendancyName = sp.curAscendClassName or "",
			secondary = sp.curSecondaryAscendClass and sp.curSecondaryAscendClass.id or "",
			points = display.str or "",
			pointsDetail = display.req or "",
			specs = specControl(),
			trees = trees(b),
			activeTree = b.treeTab.activeSpec,
			classes = classes(b),
			secondaryId = sp.curSecondaryAscendClassId or 0,
			ascendId = sp.curAscendClassId or 0,
			tattoos = tattooCount(sp),
			search = b.treeTab.viewer.searchStr or "",
			matches = matches(b.treeTab.viewer.searchStr),
			extra = { nodes = nodeColumns(extraNodes, ascIndex), edges = extraEdges, asc = asc },
			jewels = jewels(b, sp, env and env.grantedPassives),
			weaponSets = weaponSets(b, sp),
			ascShift = ascShift(sp),
			convert = convertLine(b, sp),
			-- PassiveTreeView's view as the build saved it (zoomLevel, and the offset of the tree's centre in pixels)
			view = { level = b.treeTab.viewer.zoomLevel or 3, x = b.treeTab.viewer.zoomX or 0, y = b.treeTab.viewer.zoomY or 0 },
		}
	end

	local function nodeOf(id)
		return assert(spec().nodes[tonumber(id)], "no such passive")
	end

	local function ids(list)
		local out = { }
		for i, node in ipairs(list or { }) do
			out[i] = node.id
		end
		return out
	end

	-- A tooltip as POB fills it, as lines `{ text, size }` or `{ sep = true }` (as service/items.lua reads them).
	local function tooltipLines(fill)
		local tip = s.tooltip()
		local view = setmetatable({ }, {
			__index = tip,
			__newindex = function(_, k, v)
				if k ~= "maxWidth" then
					tip[k] = v
				end
			end,
		})
		fill(view)
		local lines = { }
		for _, line in ipairs(tip.lines) do
			if line.text then
				lines[#lines + 1] = { text = line.text, size = line.size }
			else
				lines[#lines + 1] = { sep = true }
			end
		end
		return lines
	end

	-- The mastery effects a mastery can take (TreeTab:OpenMasteryPopup's list): `{ id, label }`.
	local function masteryEffects(node)
		local out = { }
		if node.type ~= "Mastery" or not node.masteryEffects then
			return out
		end
		local selections = spec().masterySelections or { }
		for _, effect in pairs(node.masteryEffects) do
			local taken = isValueInTable(selections, effect.effect)
			if not taken or taken == node.id then
				out[#out + 1] = { id = effect.effect, label = table.concat(effect.stats, " / ") }
			end
		end
		table.sort(out, function(a, b)
			return a.id < b.id
		end)
		return out
	end

	-- Whether POB opens its tattoo popup on `node` (PassiveTreeView's right click).
	local function takesTattoo(sp, node)
		if not (sp.tree.tattoo and sp.tree.tattoo.nodes and s.build().treeTab.ModifyNodePopup) or node.expansionSkill then
			return false
		end
		local first = node.sd and node.sd[1] or ""
		return (node.isTattoo
			or node.type == "Normal" and (node.dn == "Strength" or node.dn == "Dexterity" or node.dn == "Intelligence")
			or node.type == "Notable" and (first:match("+30 to Dexterity") or first:match("+30 to Strength") or first:match("+30 to Intelligence"))
			or node.type == "Keystone"
			or node.type == "Mastery" and node.masteryEffects and not node.alloc) and true or false
	end

	-- The passives of a path traced by hand, as POB's `tracePath`: from the tree out to `node`, the last. Nil without one,
	-- or when it is not a way POB could have traced (each linked to the one before, the first to an allocated one).
	local function tracedTo(sp, node, path)
		if type(path) ~= "table" or #path == 0 or tonumber(path[#path]) ~= node.id then
			return nil
		end
		local out = { }
		for i, id in ipairs(path) do
			local n = sp.nodes[tonumber(id)]
			if not n or i > 1 and not isValueInArray(n.linked, out[i - 1]) then
				return nil
			end
			out[i] = n
		end
		local rooted = out[1].alloc
		for _, other in ipairs(out[1].linked) do
			rooted = rooted or other.alloc
		end
		return rooted and out or nil
	end

	-- PassiveTreeView's Shift: the pointer came to `{ id }` with `{ path }` traced so far (ids, from the tree out).
	-- Answers the path as it is then, and whether the node is its end.
	function ops.trace(a)
		local sp = spec()
		local node = nodeOf(a.id)
		local path = { }
		for i, id in ipairs(type(a.path) == "table" and a.path or { }) do
			path[i] = nodeOf(id)
		end
		if not node.path or node.type == "ClassStart" or node.type == "AscendClassStart" then
			return { path = ids(path), on = false }
		elseif #path == 0 then
			local way = sp.GetEffectiveAllocationPath and not node.alloc and sp:GetEffectiveAllocationPath(node) or node.path
			for _, n in ipairs(way) do
				table.insert(path, 1, n)
			end
			return { path = ids(path), on = true }
		end
		local last = path[#path]
		if node == last then
			return { path = ids(path), on = true }
		elseif not isValueInArray(node.linked, last) then
			return { path = ids(path), on = false }
		end
		local at = isValueInArray(path, node)
		if at then
			-- back along the path: it ends here again (POB keeps what was past it, no longer a line)
			for i = #path, at + 1, -1 do
				path[i] = nil
			end
		elseif last.type == "Mastery" then
			return { path = ids(path), on = false }
		else
			path[#path + 1] = node
		end
		return { path = ids(path), on = true }
	end

	-- A node under the pointer (`{ id }`; `path`: the one traced to it by hand): POB's tooltip for it, the path a click
	-- would allocate (PassiveTreeView's hover path) or the nodes a click would deallocate (its dependants).
	function ops.node(a)
		local b = s.build()
		local node = nodeOf(a.id)
		local viewer = b.treeTab.viewer
		-- PoE2's POB gives the tooltip the allocated nodes' "increased Effect of Small Passive Skills", as its Draw
		-- adds it up (PoE1's takes no such argument)
		local incSmall = 0
		for _, n in pairs(b.spec.allocNodes) do
			if n.modList then
				incSmall = incSmall + n.modList:Sum("INC", nil, "SmallPassiveSkillEffect")
			end
		end
		local traced = tracedTo(b.spec, node, a.path)
		local traceMode, tracePath = viewer.traceMode, viewer.tracePath
		viewer.traceMode, viewer.tracePath = traced and true or false, traced
		local ok, lines = pcall(tooltipLines, function(tip)
			viewer:AddNodeTooltip(tip, node, b, incSmall)
		end)
		viewer.traceMode, viewer.tracePath = traceMode, tracePath
		assert(ok, lines)
		local path = { }
		if traced then
			path = ids(traced)
		elseif not node.alloc and node.path and #(node.intuitiveLeapLikesAffecting or { }) == 0 then
			-- PoE2's: the path the weapon set allocated for takes (PassiveSpec:GetEffectiveAllocationPath)
			local sp = b.spec
			path = ids(sp.GetEffectiveAllocationPath and sp:GetEffectiveAllocationPath(node) or node.path)
		end
		return {
			id = node.id,
			alloc = node.alloc and true or false,
			reachable = node.path ~= nil,
			path = path,
			depends = node.alloc and ids(node.depends) or { },
			lines = lines,
			masteries = masteryEffects(node),
		}
	end

	local function changed()
		local b = s.build()
		b.spec:AddUndoState()
		b.buildFlag = true
	end

	-- The choices a PoE2 passive offers when it is allocated, as `{ id, label }` (the option's place, its name and
	-- stats joined by " / "): a multiple-choice passive's variants, an attribute passive's unlocked attributes. Nil for
	-- the others.
	local function choicesOf(sp, node)
		local tree = sp.tree.nodes[node.id]
		if not tree or not tree.options then
			return nil
		end
		local out = { }
		if tree.isMultipleChoiceVariant and sp.SwitchVariantNode then
			for i, option in ipairs(tree.options) do
				local parts = { option.name or "" }
				for _, line in ipairs(option.sd or option.stats or { }) do
					parts[#parts + 1] = line
				end
				out[#out + 1] = { id = i, label = table.concat(parts, " / ") }
			end
		elseif tree.isAttribute and sp.SwitchAttributeNode and sp.GetUnlockedAttributeListForNodeId then
			local unlocked = { }
			for _, name in ipairs(sp:GetUnlockedAttributeListForNodeId(node.id)) do
				unlocked[name] = true
			end
			for i, option in ipairs(tree.options) do
				if unlocked[option.dn] then
					local parts = { option.dn }
					for _, line in ipairs(option.sd or { }) do
						parts[#parts + 1] = line
					end
					out[#out + 1] = { id = i, label = table.concat(parts, " / ") }
				end
			end
		end
		return #out > 0 and out or nil
	end

	-- PassiveTreeView:IsConnectedToWeaponSetNodes: the path to `node`, or a neighbour, holds a weapon set's node.
	local function connectedToWeaponSet(node)
		for i = 2, #(node.path or { }) do
			if node.path[i].alloc and (node.path[i].allocMode or 0) > 0 then
				return true
			end
		end
		for _, other in ipairs(node.linked or { }) do
			if other.alloc and (other.allocMode or 0) > 0 then
				return true
			end
		end
		return false
	end

	-- What the node's menu offers beyond a click (`{ id }`): POB's text of it to copy, the effects, attributes or kinds it
	-- can be changed to while allocated, whether it takes a tattoo, and its jewel socket.
	function ops.menu(a)
		local sp = spec()
		local node = nodeOf(a.id)
		local text = { node.dn or node.name or "" }
		for _, line in ipairs(node.sd or { }) do
			text[#text + 1] = line
		end
		local out = {
			id = node.id,
			alloc = node.alloc and true or false,
			reachable = node.path ~= nil,
			text = table.concat(text, "\n"),
			tattoo = takesTattoo(sp, node),
			tattooed = node.isTattoo and true or false,
			depends = node.alloc and #(node.depends or { }) or 0,
		}
		if node.alloc then
			local options = choicesOf(sp, node)
			if options then
				out.choices, out.kind = options, node.isMultipleChoiceVariant and "variant" or "attribute"
			elseif node.type == "Mastery" and node.masteryEffects then
				out.choices, out.kind = masteryEffects(node), "mastery"
			end
			local slot = s.build().itemsTab.sockets[node.id]
			out.socket = slot ~= nil and (node.type == "Socket" or node.containJewelSocket and true or false)
		end
		return out
	end

	-- The jewels of the build that fit the socket `{ id }`, as POB's drop-down of it lists them: `{ index, label, detail }`
	-- (labels in POB's colours, "None" first), and the one chosen.
	function ops.socket(a)
		local t = s.build().itemsTab
		local slot = assert(t.sockets[nodeOf(a.id).id], "no such jewel socket")
		slot:Populate()
		slot:UpdateEquippedDetails()
		local out = { }
		for i, entry in ipairs(slot.list) do
			out[i] = {
				index = i,
				label = type(entry) == "table" and entry.label or tostring(entry),
				elsewhere = type(entry) == "table" and entry.detail and slot.items[i] ~= slot.selItemId and true or false,
			}
		end
		return { list = out, selected = slot.selIndex or 1 }
	end

	-- Puts jewel `{ index }` of that list in the socket `{ id }`, through its drop-down.
	function ops.equip(a)
		local t = s.build().itemsTab
		local slot = assert(t.sockets[nodeOf(a.id).id], "no such jewel socket")
		slot:Populate()
		local index = tonumber(a.index)
		assert(slot.items[index], "no such jewel")
		s.act(slot, index)
		return { done = true }
	end

	-- Runs `f(popup)` on the popup `open` opens, and closes what is left open; answers what `f` does.
	local function inPopup(open, f)
		local before = #main.popups
		local ok, res = pcall(function()
			open()
			assert(#main.popups > before, "Path of Building opened nothing")
			return f(main.popups[1])
		end)
		while #main.popups > before do
			main:ClosePopup()
		end
		assert(ok, res)
		return res
	end

	-- The tattoos node `{ id }` can take, as POB's popup lists them: `{ id, name, lines }`, how many the tree has, and
	-- whether this one is tattooed. POB's popup fails on a node with none: an empty list then.
	function ops.tattoos(a)
		local sp, tt = spec(), s.build().treeTab
		local node = nodeOf(a.id)
		assert(takesTattoo(sp, node), "this passive takes no tattoo")
		local before = #main.popups
		local out = { }
		local ok = pcall(tt.ModifyNodePopup, tt, node)
		if ok and #main.popups > before then
			for _, m in ipairs(main.popups[1].controls.modSelect.list) do
				local tattoo = sp.tree.tattoo.nodes[m.id]
				out[#out + 1] = { id = m.id, name = tattoo and tattoo.dn or m.label, lines = m.descriptions }
			end
		end
		while #main.popups > before do
			main:ClosePopup()
		end
		return { list = out, count = tattooCount(sp), tattooed = node.isTattoo and true or false }
	end

	-- Tattoos node `{ id }` with `{ tattoo }`, or without one takes its tattoo away, by the popup's own buttons.
	function ops.tattoo(a)
		local tt = s.build().treeTab
		local node = nodeOf(a.id)
		if not a.tattoo or a.tattoo == s.json.null then
			tt:RemoveTattooFromNode(node)
			tt.modFlag = true
			changed()
			return { done = true }
		end
		inPopup(function()
			tt:ModifyNodePopup(node)
		end, function(popup)
			local c = popup.controls
			for i, m in ipairs(c.modSelect.list) do
				if m.id == a.tattoo then
					c.modSelect.selIndex = i
					c.save.onClick()
					return
				end
			end
			error("no such tattoo")
		end)
		return { done = true }
	end

	-- PoE2: the weapon set the tree allocates for (`{ set }`, 0 the main tree), as PassiveTreeView's Alt+wheel sets it.
	function ops.allocMode(a)
		local b = s.build()
		local sp = spec()
		assert(sp.allocMode ~= nil, "this Path of Building has no weapon set passives")
		local set = math.floor(tonumber(a.set) or 0)
		local sets = weaponSets(b, sp)
		assert(set >= 0 and set <= sets.count, "the build has no weapon set " .. tostring(a.set))
		sp.allocMode = set
		return { mode = set }
	end

	-- PassiveTreeView's left click on node `id`: deallocate it (with what depends on it), or allocate the path to it (the one
	-- traced by hand, `path`);
	-- on another ascendancy's node, change to that ascendancy first (`{ confirm }` when that would reset the tree:
	-- call again with `choice` "continue" to reset or "connect" to connect a start node of the class).
	-- A mastery with effects answers `{ masteries }`: choose one with `tree.mastery`.
	function ops.click(a)
		local b = s.build()
		local sp = spec()
		local node = nodeOf(a.id)
		-- PoE2's weapon set passives (PassiveTreeView's rules): keystones and jewel sockets are the main tree's only
		local mode = sp.allocMode or 0
		local global = node.type == "Keystone" or node.type == "Socket" or node.containJewelSocket
		-- where a class or an ascendancy starts comes with it, and cannot be taken away
		if node.type == "ClassStart" or node.type == "AscendClassStart" then
			return { done = false }
		end
		if node.alloc then
			if global and mode > 0 and (node.allocMode or 0) == 0 then
				return { done = false }
			end
			-- an attribute node goes back to a plain Attribute
			if node.isAttribute and sp.hashOverrides then
				sp.hashOverrides[node.id] = nil
			end
			sp:DeallocNode(node)
			changed()
			return { done = true }
		end
		if global and node.path and (mode > 0 or connectedToWeaponSet(node)) then
			return { done = false }
		end
		if node.ascendancyName then
			if node.isBloodline and sp.tree.alternate_ascendancies then
				if not sp.curSecondaryAscendClass or node.ascendancyName ~= sp.curSecondaryAscendClass.id then
					for id, data in pairs(sp.tree.alternate_ascendancies) do
						if data.id == node.ascendancyName then
							sp:SelectSecondaryAscendClass(id)
							sp:SetWindowTitleWithBuildClass()
							changed()
							break
						end
					end
				end
			elseif (sp.curAscendClassId == 0 or node.ascendancyName ~= sp.curAscendClassBaseName)
				and not (sp.curSecondaryAscendClass and node.ascendancyName == sp.curSecondaryAscendClass.id) then
				local target
				for id, ascendClass in pairs(sp.curClass.classes) do
					if ascendClass.id == node.ascendancyName then
						target = id
						break
					end
				end
				if target then
					sp:SelectAscendClass(target)
					sp:SetWindowTitleWithBuildClass()
					changed()
				else
					local classId, class
					for cid, classData in pairs(sp.tree.classes) do
						for aid, ascendClass in pairs(classData.classes) do
							if ascendClass.id == node.ascendancyName then
								classId, class, target = cid, classData, aid
								break
							end
						end
						if classId then
							break
						end
					end
					if classId then
						local function switch()
							sp:SelectClass(classId)
							sp:SelectAscendClass(target)
							local clicked = sp.nodes[node.id]
							if clicked and not clicked.alloc then
								sp:AllocNode(clicked)
							end
							sp:SetWindowTitleWithBuildClass()
							changed()
							return { done = true }
						end
						if sp:CountAllocNodes() == 0 or sp:IsClassConnected(classId) or a.choice == "continue" then
							return switch()
						elseif a.choice == "connect" then
							if sp:ConnectToClass(classId) then
								return switch()
							end
							return { done = false }
						end
						return { confirm = {
							title = "Class Change",
							text = "Changing class to " .. class.name .. " will reset your passive tree.\nThis can be avoided by connecting one of the " .. class.name .. " starting nodes to your tree.",
							continue = "Continue",
							connect = "Connect Path",
						} }
					end
				end
			end
		end
		node = sp.nodes[node.id] or node
		local traced = tracedTo(sp, node, a.path)
		if node.path and not node.alloc then
			if node.type == "Mastery" and node.masteryEffects then
				return { masteries = masteryEffects(node) }
			end
			-- PoE2: a passive of several kinds asks which (TreeTab:ModifyVariantPopup), an attribute passive which
			-- attribute (TreeTab:ModifyAttributePopup); `tree.mastery` with its `kind` takes the answer
			local options = choicesOf(sp, node)
			if options then
				return { masteries = options, kind = node.isMultipleChoiceVariant and "variant" or "attribute" }
			end
			sp:AllocNode(node, traced)
			changed()
		end
		return { done = true }
	end

	-- Chooses mastery effect `effect` for mastery `id`, allocating it (by the path traced to it, `path`), as TreeTab's
	-- mastery popup saves it.
	function ops.mastery(a)
		local tt = s.build().treeTab
		local node = nodeOf(a.id)
		local sp = spec()
		local traced = tracedTo(sp, node, a.path)
		if a.kind == "variant" then
			local option = assert(node.options and node.options[tonumber(a.effect)], "no such choice")
			assert(sp:SwitchVariantNode(node.id, option.effectId), "Path of Building did not take that choice")
			node = sp.nodes[node.id] or node
			if node.alloc then
				sp:BuildAllDependsAndPaths()
			else
				sp:AllocNode(node, traced)
			end
			changed()
			return { done = true }
		elseif a.kind == "attribute" then
			local index = tonumber(a.effect)
			assert(node.isAttribute and node.options and node.options[index], "no such attribute")
			sp:SwitchAttributeNode(node.id, index)
			sp.attributeIndex = index
			node = sp.nodes[node.id] or node
			if not node.alloc then
				sp:AllocNode(node, traced)
			end
			changed()
			return { done = true }
		end
		assert(node.type == "Mastery" and node.masteryEffects, "not a mastery")
		-- it takes the traced path from the viewer, and closes the popup it is called from: there is none here
		local viewer, closePopup = tt.viewer, main.ClosePopup
		local tracePath = viewer.tracePath
		viewer.tracePath, main.ClosePopup = traced, function() end
		local ok, err = pcall(tt.SaveMasteryPopup, tt, node, { selValue = { id = tonumber(a.effect) } })
		viewer.tracePath, main.ClosePopup = tracePath, closePopup
		assert(ok, err)
		return { done = true }
	end

	-- Searches the tree as its search box does (the text is kept with the build, as POB keeps it): `{ text }`.
	function ops.search(a)
		local text = tostring(a.text or "")
		s.act(s.build().treeTab.controls.treeSearch, text)
		return { search = text, matches = matches(text) }
	end

	-- Makes spec `index` (1-based) the active one, through the spec drop-down.
	-- A popup POB opened (main:OpenPopup): its title, its text (the labels, in order) and its buttons.
	local function popupOf(popup)
		local text, buttons = { }, { }
		local function label(c)
			local l = c.GetProperty and c:GetProperty("label") or c.label
			return type(l) == "string" and l or nil
		end
		for _, c in ipairs(popup.controls or { }) do
			text[#text + 1] = label(c)
		end
		for name, c in pairs(popup.controls or { }) do
			if type(name) == "string" then
				if c.onClick then
					buttons[#buttons + 1] = { id = name, label = label(c) or name }
				elseif label(c) then
					text[#text + 1] = label(c)
				end
			end
		end
		table.sort(buttons, function(a, b)
			return (popup.controls[a.id].x or 0) < (popup.controls[b.id].x or 0)
		end)
		return { title = popup.title or "", text = table.concat(text, "\n"), buttons = buttons }
	end

	-- TreeTab's convert buttons, by their own onClick. "Convert to …" (ConvertToVersion: the converted tree becomes
	-- a new spec after the current one) answers POB's message popup `{ message }`. "Convert all trees to …" first
	-- answers its confirmation `{ confirm }` (the popup closed again); called with `button` (the id of the popup's
	-- button chosen), it opens it once more and presses that button.
	function ops.convert(a)
		local b = s.build()
		local c = b.treeTab.controls
		local before = #main.popups
		if a.all then
			c.specConvertAll.onClick()
			local popup = #main.popups > before and main.popups[1]
			assert(popup, "Path of Building opened no confirmation")
			if not a.button then
				local ask = popupOf(popup)
				main:ClosePopup()
				return { confirm = ask }
			end
			local button = assert(popup.controls[a.button], "no such button")
			button.onClick()
			while #main.popups > before do
				main:ClosePopup()
			end
			b.buildFlag = true
			return { done = true }
		end
		c.specConvert.onClick()
		local message
		if #main.popups > before then
			message = popupOf(main.popups[1])
			while #main.popups > before do
				main:ClosePopup()
			end
		end
		b.buildFlag = true
		return { done = true, message = message }
	end

	function ops.spec(a)
		specControl()
		s.act(s.build().treeTab.controls.specSelect, tonumber(a.index))
		return { done = true }
	end

	-- The build's trees as a whole, for the history: which there are, their names and the one in use. No undo state of
	-- POB's holds them.
	local function treesNow()
		local tt = s.build().treeTab
		local now = { list = { }, titles = { }, active = tt.activeSpec }
		for i, tree in ipairs(tt.specList) do
			now.list[i], now.titles[i] = tree, tree.title or false
		end
		return now
	end

	-- After the list of trees changed, as PassiveSpecListControl does: the item tab's drop-down of them, the loadouts.
	local function treesChanged()
		local b = s.build()
		local tt = b.treeTab
		tt.modFlag = true
		b.modFlag = true
		local names = { }
		for i, tree in ipairs(tt.specList) do
			names[i] = tree.title or "Default"
		end
		local drop = b.itemsTab.controls.specSelect
		if drop then
			drop:SetList(names)
			drop.selIndex = tt.activeSpec
		end
		tt.activeCompareSpec = math.min(tt.activeCompareSpec or 1, #tt.specList)
		if b.SyncLoadouts then
			b:SyncLoadouts()
		end
	end

	local function putTrees(state)
		local b = s.build()
		local tt = b.treeTab
		for i = #tt.specList, 1, -1 do
			tt.specList[i] = nil
		end
		for i, tree in ipairs(state.list) do
			tt.specList[i] = tree
			tree.title = state.titles[i] or nil
		end
		if b.spec ~= state.list[state.active] then
			tt:SetActiveSpec(state.active)
		else
			tt.activeSpec = state.active
		end
		treesChanged()
	end

	-- Runs `f`, which changes the list of trees: one change of the build's history.
	local function changeTrees(f)
		local before = treesNow()
		local ok, res = pcall(f, s.build().treeTab)
		if not ok then
			putTrees(before)
			error(res, 0)
		end
		treesChanged()
		local after = treesNow()
		s.history.record(function()
			putTrees(before)
		end, function()
			putTrees(after)
		end)
		return res or { done = true }
	end

	local function titleOf(text)
		local title = tostring(text or ""):gsub("^%s+", ""):gsub("%s+$", "")
		assert(title ~= "", "a tree needs a name")
		return title
	end

	local function treeAt(tt, index)
		return assert(tt.specList[tonumber(index)], "no such tree")
	end

	-- POB's classes are made with new("Class"):Class(...) in newer POBs, and new("Class", ...) in older ones.
	local function newTree(b, version)
		local class = common.classes and common.classes.PassiveSpec
		if class and rawget(class, "PassiveSpec") then
			return new("PassiveSpec"):PassiveSpec(b, version)
		end
		return new("PassiveSpec", b, version)
	end

	-- A new, empty tree `{ name }` of the class in use (PassiveSpecListControl's "New"), then in use.
	function ops.specNew(a)
		local title = titleOf(a.name)
		return changeTrees(function(tt)
			local b = s.build()
			local tree = newTree(b, latestTreeVersion)
			tree.title = title
			tree:SelectClass(b.spec.curClassId)
			tree:SelectAscendClass(b.spec.curAscendClassId)
			if tree.SelectSecondaryAscendClass and b.spec.curSecondaryAscendClassId then
				tree:SelectSecondaryAscendClass(b.spec.curSecondaryAscendClassId)
			end
			table.insert(tt.specList, tree)
			tt:SetActiveSpec(#tt.specList)
		end)
	end

	-- A copy `{ name }` of tree `{ index }` ("Copy"), then in use.
	function ops.specCopy(a)
		local title = titleOf(a.name)
		return changeTrees(function(tt)
			local from = treeAt(tt, a.index)
			local tree = newTree(s.build(), from.treeVersion)
			tree.title = title
			tree.jewels = copyTable(from.jewels)
			local state = from:CreateUndoState()
			-- POB's undo state leaves the secondary ascendancy out (service.lua `stateOf`)
			state.secondaryAscendClassId = state.secondaryAscendClassId or from.curSecondaryAscendClassId
			tree:RestoreUndoState(state)
			if tree.BuildClusterJewelGraphs then
				tree:BuildClusterJewelGraphs()
			end
			table.insert(tt.specList, tonumber(a.index) + 1, tree)
			-- the tree in use may have moved down
			tt.activeSpec = isValueInArray(tt.specList, s.build().spec) or tt.activeSpec
			tt:SetActiveSpec(tonumber(a.index) + 1)
		end)
	end

	function ops.specRename(a)
		local title = titleOf(a.name)
		return changeTrees(function(tt)
			treeAt(tt, a.index).title = title
		end)
	end

	-- Deletes tree `{ index }`; POB keeps the last one.
	function ops.specDelete(a)
		return changeTrees(function(tt)
			local index = tonumber(a.index)
			treeAt(tt, index)
			assert(#tt.specList > 1, "the build's last tree stays")
			table.remove(tt.specList, index)
			if index == tt.activeSpec then
				tt:SetActiveSpec(math.max(1, index - 1))
			else
				tt.activeSpec = isValueInArray(tt.specList, s.build().spec)
			end
		end)
	end

	-- Moves tree `{ index }` to place `{ to }`.
	function ops.specMove(a)
		return changeTrees(function(tt)
			local tree = treeAt(tt, a.index)
			treeAt(tt, a.to)
			table.remove(tt.specList, tonumber(a.index))
			table.insert(tt.specList, tonumber(a.to), tree)
			tt.activeSpec = isValueInArray(tt.specList, s.build().spec)
		end)
	end

	-- Frees every passive of the tree in use, or (`{ tattoos = true }`) takes its tattoos away (TreeTab's reset popup).
	function ops.reset(a)
		local b = s.build()
		local sp, tt = b.spec, b.treeTab
		if a.tattoos then
			for id, node in pairs(copyTable(sp.hashOverrides, true)) do
				if node.isTattoo then
					tt:RemoveTattooFromNode(sp.nodes[id])
				end
			end
			tt.modFlag = true
		else
			sp:ResetNodes()
			sp:BuildAllDependsAndPaths()
		end
		changed()
		return { done = true }
	end

	-- The class drop-down of POB's header: class `{ id }`; `{ confirm }` when that would reset the tree: call again with
	-- `choice` "continue" or "connect".
	function ops.class(a)
		local b = s.build()
		local sp = b.spec
		local id = tonumber(a.id)
		local class = assert(sp.tree.classes[id], "no such class")
		if id == sp.curClassId then
			return { done = true }
		end
		if sp:CountAllocNodes() ~= 0 and not sp:IsClassConnected(id) and a.choice ~= "continue" then
			if a.choice ~= "connect" then
				return { confirm = {
					title = "Class Change",
					text = "Changing class to " .. class.name .. " will reset your passive tree.\nThis can be avoided by connecting one of the " .. class.name .. " starting nodes to your tree.",
					continue = "Continue",
					connect = "Connect Path",
				} }
			elseif not sp:ConnectToClass(id) then
				return { done = false }
			end
		end
		sp:SelectClass(id)
		sp:SetWindowTitleWithBuildClass()
		changed()
		return { done = true }
	end

	-- The ascendancy drop-downs: `{ id }`, 0 for none; `secondary`: PoE1's second one.
	function ops.ascend(a)
		local sp = spec()
		local id = tonumber(a.id)
		if a.secondary then
			sp:SelectSecondaryAscendClass(id)
		else
			assert(sp.curClass.classes[id], "no such ascendancy")
			sp:SelectAscendClass(id)
		end
		sp:SetWindowTitleWithBuildClass()
		changed()
		return { done = true }
	end

	-- The tree in use as a link (TreeTab's "Export Tree"): `official` when it opens on the game's own site.
	function ops.link()
		local sp = spec()
		local url = treeVersions[sp.treeVersion] and treeVersions[sp.treeVersion].url
		return { url = sp:EncodeURL(url), official = type(url) == "string" and url ~= "" }
	end

	-- The tree of a link (`{ link, name }`) as a new one, then in use: TreeTab's "Import Tree" popup, filled in and
	-- pressed, with its own message when it cannot read the link. A PoEURL link leads to the tree's own only through the
	-- network, by a script POB runs in its window: refused.
	function ops.linkImport(a)
		local title = titleOf(a.name)
		local link = tostring(a.link or ""):gsub("%s", "")
		assert(link ~= "", "a tree link is needed")
		assert(not link:match("poeurl%.com/"), "PoEURL links are not read here: open it in a browser and copy the address it leads to")
		return changeTrees(function(tt)
			local count = #tt.specList
			inPopup(function()
				tt:OpenImportPopup()
			end, function(popup)
				local c = popup.controls
				c.name.buf, c.edit.buf = title, link
				local before = #main.popups
				c.import.onClick()
				if #tt.specList == count then
					local message = c.msg.label or ""
					error((message:gsub("%^x%x%x%x%x%x%x", ""):gsub("%^%d", "")), 0)
				end
				return before
			end)
		end)
	end

	return ops
end
