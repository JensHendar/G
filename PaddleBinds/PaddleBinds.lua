-- PaddleBinds: hitta och binda de extra bakknapparna på en handkontroll.
-- Skriven för att fungera både på gamla klienter (1.12, Lua 5.0) och nya.
-- Kommandon: /pb (eller /paddle) – se /pb help

local PREFIX = "|cff33ccffPaddleBinds:|r "

local function Print(msg)
    DEFAULT_CHAT_FRAME:AddMessage(PREFIX .. tostring(msg))
end

local function Trim(s)
    s = string.gsub(s or "", "^%s+", "")
    s = string.gsub(s, "%s+$", "")
    return s
end

local function InCombat()
    return InCombatLockdown and InCombatLockdown()
end

----------------------------------------------------------------------
-- Detektering: tryck på en knapp och få se vad WoW kallar den
----------------------------------------------------------------------
local detector = CreateFrame("Frame", "PaddleBindsDetector", UIParent)
detector:SetWidth(1)
detector:SetHeight(1)
detector:SetPoint("CENTER", UIParent, "CENTER", 0, 0)
detector:Hide()

local pendingAction
local ApplyBinding

local IGNORED_KEYS = {
    LSHIFT = true, RSHIFT = true, LCTRL = true, RCTRL = true,
    LALT = true, RALT = true, LMETA = true, RMETA = true,
    SHIFT = true, CTRL = true, ALT = true, UNKNOWN = true,
}

local function WithModifiers(key)
    local mods = ""
    if IsAltKeyDown() then mods = mods .. "ALT-" end
    if IsControlKeyDown() then mods = mods .. "CTRL-" end
    if IsShiftKeyDown() then mods = mods .. "SHIFT-" end
    return mods .. key
end

local function StopDetect()
    detector:EnableKeyboard(false)
    if detector.EnableGamePadButton then detector:EnableGamePadButton(false) end
    detector:Hide()
    pendingAction = nil
end

local function OnButton(key)
    if not key or IGNORED_KEYS[key] then return end
    if key == "ESCAPE" then
        Print("Avbrutet.")
        StopDetect()
        return
    end
    local full = WithModifiers(key)
    local current = GetBindingAction(full)
    if not current or current == "" then current = "ingen" end
    Print(string.format("Knapp: |cffffff00%s|r  (nuvarande bindning: %s)", full, current))

    local action = pendingAction
    StopDetect()
    if action then
        ApplyBinding(full, action)
    else
        Print("Bind den med t.ex.: /pb bind " .. full .. " spell Fireball")
    end
end

-- Nya klienter skickar (self, key); 1.12 använder globala arg1.
detector:SetScript("OnKeyDown", function(self, key)
    OnButton(key or arg1)
end)
if detector.EnableGamePadButton then
    detector:SetScript("OnGamePadButtonDown", function(self, button)
        OnButton(button)
    end)
end

local function StartDetect(action)
    if InCombat() then Print("Kan inte göra detta i strid.") return end
    pendingAction = action
    detector:Show()
    detector:EnableKeyboard(true)
    if detector.EnableGamePadButton then detector:EnableGamePadButton(true) end
    if action then
        Print("Tryck nu på knappen du vill binda till: |cffffff00" .. action.desc .. "|r (ESC avbryter)")
    else
        Print("Tryck på en knapp (kontroll eller tangentbord). ESC avbryter.")
    end
end

----------------------------------------------------------------------
-- Bindningar
----------------------------------------------------------------------
local function Save()
    if GetCurrentBindingSet then
        SaveBindings(GetCurrentBindingSet())
    else
        SaveBindings(1)
    end
end

ApplyBinding = function(key, action)
    if InCombat() then Print("Kan inte ändra bindningar i strid.") return end
    local fn, value = nil, action.value
    if action.kind == "spell" then fn = SetBindingSpell
    elseif action.kind == "macro" then fn = SetBindingMacro
    elseif action.kind == "item" then fn = SetBindingItem
    elseif action.kind == "click" then fn = SetBindingClick
    else fn = SetBinding; value = string.upper(value) end

    if not fn then
        Print("Din WoW-version stöder inte typen '" .. action.kind .. "'. Använd ett makro i stället: /pb set macro <namn>")
        return
    end
    local ok = fn(key, value)
    if ok == nil then ok = (GetBindingAction(key) or "") ~= "" end
    if ok then
        Save()
        PaddleBindsDB[key] = action
        Print("|cffffff00" .. key .. "|r -> " .. action.desc)
    else
        Print("Misslyckades att binda " .. key .. " till " .. action.desc .. ". Kontrollera stavningen.")
    end
end

local KINDS = { spell = "spell", macro = "macro", item = "item", command = "command", cmd = "command", click = "click" }

local function ParseAction(kind, value)
    if not kind or not value or value == "" then return nil end
    kind = KINDS[string.lower(kind)]
    if not kind then return nil end
    return { kind = kind, value = value, desc = kind .. ": " .. value }
end

local function Unbind(key)
    if InCombat() then Print("Kan inte ändra bindningar i strid.") return end
    SetBinding(key)
    Save()
    PaddleBindsDB[key] = nil
    Print(key .. " är nu obunden.")
end

local function List()
    local any = false
    for key, action in pairs(PaddleBindsDB) do
        any = true
        Print(key .. " -> " .. action.desc .. "  (WoW: " .. tostring(GetBindingAction(key)) .. ")")
    end
    if not any then Print("Inga bindningar gjorda via PaddleBinds ännu.") end
end

local function Status()
    local version, build, _, toc = GetBuildInfo()
    Print("WoW-version: " .. tostring(version) .. " build " .. tostring(build) .. " (toc " .. tostring(toc) .. ")")
    if detector.EnableGamePadButton then
        Print("Klienten har handkontrollstöd. GamePadEnable = " .. tostring(GetCVar("GamePadEnable")))
    else
        Print("Klienten har INGET eget handkontrollstöd. Mappa bakknapparna till tangenter i Steam Input/JoyToKey och använd /pb set.")
    end
end

----------------------------------------------------------------------
-- Slash-kommandon
----------------------------------------------------------------------
local function Help()
    Print("Kommandon:")
    Print("  /pb status  – visa version och om handkontroll stöds")
    Print("  /pb enable  – slå på handkontrollstöd (nya klienter, kräver /reload)")
    Print("  /pb detect  – tryck en knapp, se vad den heter")
    Print("  /pb set <typ> <namn> – tryck sen på knappen som ska bindas")
    Print("  /pb bind <KNAPP> <typ> <namn>   /pb unbind <KNAPP>   /pb list")
    Print("  typ = spell | macro | item | command | click")
    Print("  Ex: /pb set spell Frost Nova   |   /pb set command JUMP")
end

SLASH_PADDLEBINDS1 = "/pb"
SLASH_PADDLEBINDS2 = "/paddle"
SlashCmdList["PADDLEBINDS"] = function(msg)
    msg = Trim(msg)
    local _, _, cmd, rest = string.find(msg, "^(%S*)%s*(.-)$")
    cmd = string.lower(cmd or "")
    rest = rest or ""

    if cmd == "" or cmd == "help" then
        Help()
    elseif cmd == "status" then
        Status()
    elseif cmd == "enable" then
        if not detector.EnableGamePadButton then
            Print("Din WoW-version har inget handkontrollstöd. Se /pb status.")
            return
        end
        SetCVar("GamePadEnable", "1")
        Print("Handkontrollstöd påslaget. Skriv /reload.")
    elseif cmd == "detect" then
        StartDetect(nil)
    elseif cmd == "set" then
        local _, _, kind, value = string.find(rest, "^(%S+)%s+(.+)$")
        local action = ParseAction(kind, value)
        if not action then Print("Användning: /pb set <spell|macro|item|command|click> <namn>") return end
        StartDetect(action)
    elseif cmd == "bind" then
        local _, _, key, kind, value = string.find(rest, "^(%S+)%s+(%S+)%s+(.+)$")
        local action = ParseAction(kind, value)
        if not key or not action then Print("Användning: /pb bind <KNAPP> <typ> <namn>") return end
        ApplyBinding(string.upper(key), action)
    elseif cmd == "unbind" then
        if rest == "" then Print("Användning: /pb unbind <KNAPP>") return end
        Unbind(string.upper(rest))
    elseif cmd == "list" then
        List()
    else
        Help()
    end
end

----------------------------------------------------------------------
-- Start
----------------------------------------------------------------------
PaddleBindsDB = PaddleBindsDB or {}

local loader = CreateFrame("Frame")
loader:RegisterEvent("PLAYER_LOGIN")
loader:SetScript("OnEvent", function()
    if not PaddleBindsDB then PaddleBindsDB = {} end
    Print("laddad. Skriv |cffffff00/pb|r för hjälp.")
    if detector.EnableGamePadButton and GetCVar("GamePadEnable") ~= "1" then
        Print("Handkontrollstöd är avstängt i WoW. Skriv /pb enable och sedan /reload.")
    end
end)
