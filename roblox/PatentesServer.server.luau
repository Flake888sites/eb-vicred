--!strict
-- Script (servidor) em ServerScriptService. NUNCA coloque este arquivo em um LocalScript.
-- Antes de usar:
--   1) Game Settings > Security > "Allow HTTP Requests".
--   2) Creator Hub > sua experiência > Secrets: crie "EB_API_KEY" com o valor de ROBLOX_API_KEY,
--      restrito ao domínio do seu site.
--
-- Os outros scripts do jogo leem a patente assim (no servidor):
--   if (player:GetAttribute("RankLevel") or 0) >= 7 then -- 1º Sargento ou acima

local HttpService = game:GetService("HttpService")
local Players = game:GetService("Players")

local BASE_URL = "https://SEU-SITE.onrender.com" -- troque, sem barra no final
local REFRESH_SECONDS = 60

local okSecret, apiKey = pcall(function()
	return HttpService:GetSecret("EB_API_KEY")
end)
if not okSecret then
	warn("[patentes] secret EB_API_KEY não encontrado")
end

local function request(method: string, path: string, body: any?): any?
	if not okSecret then
		return nil
	end
	local ok, response = pcall(function()
		return HttpService:RequestAsync({
			Url = BASE_URL .. path,
			Method = method,
			Headers = { ["X-API-KEY"] = apiKey, ["Content-Type"] = "application/json" },
			Body = if body then HttpService:JSONEncode(body) else nil,
		})
	end)
	if not ok or not response.Success then
		warn("[patentes] falha em " .. path .. (if ok then " status " .. response.StatusCode else ""))
		return nil
	end
	local decodedOk, decoded = pcall(function()
		return HttpService:JSONDecode(response.Body)
	end)
	return if decodedOk then decoded else nil
end

local function apply(player: Player, data: any)
	player:SetAttribute("RankLevel", data.rankLevel)
	player:SetAttribute("RankName", data.rankName)
	player:SetAttribute("RankTag", data.rankTag)
	player:SetAttribute("RankLinked", data.linked)
end

local function onPlayerAdded(player: Player)
	-- Começa como Civil: se a API falhar, ninguém ganha acesso restrito.
	apply(player, { rankLevel = 0, rankName = "Civil", rankTag = "[CIVIL]", linked = false })
	local data = request("GET", "/api/roblox/player/" .. player.UserId)
	if data and player.Parent then
		apply(player, data)
	end
end

Players.PlayerAdded:Connect(onPlayerAdded)
for _, player in Players:GetPlayers() do
	task.spawn(onPlayerAdded, player)
end

-- Atualização em lote (até 50 por chamada). Falha mantém a última patente conhecida.
while true do
	task.wait(REFRESH_SECONDS)
	local ids = {}
	for _, player in Players:GetPlayers() do
		if player.UserId > 0 then
			table.insert(ids, player.UserId)
		end
	end
	for start = 1, #ids, 50 do
		local batch = table.move(ids, start, math.min(start + 49, #ids), 1, {})
		local result = request("POST", "/api/roblox/players/batch", { robloxUserIds = batch })
		if result then
			for _, data in result.players do
				local player = Players:GetPlayerByUserId(data.robloxUserId)
				if player then
					apply(player, data)
				end
			end
		end
	end
end
