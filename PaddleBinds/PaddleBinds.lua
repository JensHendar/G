-- PaddleBinds: hitta och binda de extra bakknapparna på en handkontroll.
-- Kommandon: /pb (eller /paddle) – se /pb help

local ADDON = ...
local PREFIX = "|cff33ccffPaddleBinds:|r "

local function Print(msg)
    DEFAULT_CHAT_FRAME:AddMessage(PREFIX .. tostring(msg))
end

PaddleBindsDB = PaddleBindsDB or {}

----------------------------------------------------------------------
-- Detektering: tryck på en knapp och få se vad WoW kallar den
----------------------------------------------------------------------
local detector = CreateFrame("Frame", "PaddleBindsDetector", UIParent)
detector:Hide()

local pendingAction -- om satt: binda direkt till knappen som trycks

local IGNORED_KEYS = {
    LSHIFT = true, RSHIFT = true, LCTRL = true, RCTRL = true,
    LALT = true, RALT = true, LMETA = true, RMETA = true,
}

local function WithModifiers(key)
    local mods = ""
    if IsAltKeyDown() then mods = mods .. "ALT-" end
    if IsControlKeyDown() then mods = mods .. "CTRL-" end
    if IsShiftKeyDown() then mods = mods .. "SHIFT-" end
    return mods .. key
end

local ApplyBinding -- framåtdeklaration

local function StopDetect()
    detector:Hide()
    if detector.EnableGamePadButton then detector:EnableGamePadButton(false) end
    detector:EnableKeyboard(false)
    pendingAction = nil
end

local function OnButton(key)
    if IGNORED_KEYS[key] then return end
    if key == "ESCAPE" then
        Print("Avbrutet.")
        StopDetect()
        return
    end
    local full = WithModifiers(key)
    local current = GetBindingAction(full)
    Print(("Knapp: |cffffff00%s|r  (nuvarande bindning: %s)"):format(
        full, current ~= "" and current or "ingen"))

    if pendingAction then
        local action = pendingAction
        StopDetect()
        ApplyBinding(full, action)
    else
        StopDetect()
        if key:find("^PAD") then
            Print(("Bind den med t.ex.: /pb bind %s spell Fireball"):format(full))
        end
    end
end

detector:SetScript("OnKeyDown", function(self, key)
    if self.SetPropagateKeyboardInput then self:SetPropagateKeyboardInput(false) end
    OnButton(key)
end)
detector:SetScript("OnGamePadButtonDown", function(self, button)
    OnButton(button)
end)

local function StartDetect(action)
    if InCombatLockdown() then
        Print("Kan inte göra detta i strid.")
        return
    end
    pendingAction = action
    detector:Show()
    detector:EnableKeyboard(true)
    if detector.EnableGamePadButton then
        detector:EnableGamePadButton(true)
    end
    if action then
        Print("Tryck nu på bakknappen du vill binda till: |cffffff00" .. action.desc .. "|r (ESC avbryter)")
    else
        Print("Tryck på en knapp på kontrollen/tangentbordet (ESC avbryter)...")
    end
end

----------------------------------------------------------------------
-- Bindningar
----------------------------------------------------------------------
local function Save()
    SaveBindings(GetCurrentBindingSet())
end

-- action = { kind = "spell"|"macro"|"item"|"command"|"click", value = "...", desc = "..." }
ApplyBinding = function(key, action)
    if InCombatLockdown() then
        Print("Kan inte ändra bindningar i strid.")
        return
    end
    local ok
    if action.kind == "spell" then
        ok = SetBindingSpell(key, action.value)
    elseif action.kind == "macro" then
        ok = SetBindingMacro(key, action.value)
    elseif action.kind == "item" then
        ok = SetBindingItem(key, action.value)
    elseif action.kind == "click" then
        ok = SetBindingClick(key, action.value)
    else -- command, t.ex. JUMP, ACTIONBUTTON1, TARGETNEARESTENEMY
        ok = SetBinding(key, action.value:upper())
    end
    if ok then
        Save()
        PaddleBindsDB[key] = action
        Print(("|cffffff00%s|r -> %s"):format(key, action.desc))
    else
        Print(("Misslyckades att binda %s till %s. Kontrollera stavningen."):format(key, action.desc))
    end
end

local KINDS = { spell = true, macro = true, item = true, command = true, cmd = true, click = true }

local function ParseAction(kind, value)
    kind = kind and kind:lower()
    if not kind or not KINDS[kind] or not value or value == "" then return nil end
    if kind == "cmd" then kind = "command" end
    return { kind = kind, value = value, desc = kind .. ": " .. value }
end

local function Unbind(key)
    if InCombatLockdown() then Print("Kan inte ändra bindningar i strid.") return end
    SetBinding(key, nil)
    Save()
    PaddleBindsDB[key] = nil
    Print(key .. " är nu obunden.")
end

local function List()
    local any = false
    for key, action in pairs(PaddleBindsDB) do
        any = true
        Print(("%s -> %s  (WoW: %s)"):format(key, action.desc, GetBindingAction(key)))
    end
    if not any then Print("Inga bindningar gjorda via PaddleBinds ännu.") end
end

local function GamePadStatus()
    local enabled = GetCVar and GetCVar("GamePadEnable")
    Print("Handkontroll i WoW (GamePadEnable): " .. tostring(enabled))
    if C_GamePad and C_GamePad.GetActiveDeviceID then
        local id = C_GamePad.GetActiveDeviceID()
        if id and C_GamePad.GetDeviceRawState then
            local raw = C_GamePad.GetDeviceRawState(id)
            if raw then
                Print(("Aktiv enhet: %s (%d knappar)"):format(
                    tostring(raw.name), raw.buttons and #raw.buttons or 0))
            end
        elseif not id then
            Print("Ingen aktiv handkontroll hittad. Tryck på en knapp på kontrollen och försök igen.")
        end
    end
end

----------------------------------------------------------------------
-- Slash-kommandon
----------------------------------------------------------------------
local function Help()
    Print("Kommandon:")
    Print("  /pb enable  – slå på handkontrollstöd i WoW (kräver /reload)")
    Print("  /pb status  – visa om kontrollen syns")
    Print("  /pb detect  – tryck en knapp, se vad den heter")
    Print("  /pb set <typ> <namn> – tryck sen på knappen som ska bindas")
    Print("  /pb bind <KNAPP> <typ> <namn> – bind direkt")
    Print("  /pb unbind <KNAPP>   /pb list")
    Print("  typ = spell | macro | item | command | click")
    Print("  Ex: /pb set spell Frost Nova   |   /pb set macro Mount   |   /pb set command JUMP")
end

SLASH_PADDLEBINDS1 = "/pb"
SLASH_PADDLEBINDS2 = "/paddle"
SlashCmdList.PADDLEBINDS = function(msg)
    msg = strtrim(msg or "")
    local cmd, rest = msg:match("^(%S*)%s*(.-)$")
    cmd = (cmd or ""):lower()

    if cmd == "" or cmd == "help" then
        Help()
    elseif cmd == "enable" then
        SetCVar("GamePadEnable", "1")
        Print("Handkontrollstöd påslaget. Skriv /reload.")
    elseif cmd == "status" then
        GamePadStatus()
    elseif cmd == "detect" then
        StartDetect(nil)
    elseif cmd == "set" then
        local kind, value = rest:match("^(%S+)%s+(.+)$")
        local action = ParseAction(kind, value)
        if not action then Print("Användning: /pb set <spell|macro|item|command|click> <namn>") return end
        StartDetect(action)
    elseif cmd == "bind" then
        local key, kind, value = rest:match("^(%S+)%s+(%S+)%s+(.+)$")
        local action = ParseAction(kind, value)
        if not key or not action then Print("Användning: /pb bind <KNAPP> <typ> <namn>") return end
        ApplyBinding(key:upper(), action)
    elseif cmd == "unbind" then
        if rest == "" then Print("Användning: /pb unbind <KNAPP>") return end
        Unbind(rest:upper())
    elseif cmd == "list" then
        List()
    else
        Help()
    end
end

local loader = CreateFrame("Frame")
loader:RegisterEvent("PLAYER_LOGIN")
loader:SetScript("OnEvent", function()
    if GetCVar and GetCVar("GamePadEnable") ~= "1" then
        Print("Handkontrollstöd är avstängt i WoW. Skriv |cffffff00/pb enable|r och sedan /reload.")
    end
end)
