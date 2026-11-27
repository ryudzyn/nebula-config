{ pkgs, ... }:
# Січ -- голосовий асистент (план: ~/Brain/notes/асистент-план.md). Мозок, слух і голос живуть у
# Nebula Hub (~/Projects/nebula-hub, nebula_hub/assistant.py + voice.py); тут лише клієнт `sich`,
# який записує мікрофон поки тримаєш SUPER+Z (біндінги -- crew/hyprland/hyprland.lua) і показує
# відповідь сповіщенням та голосом. SUPER+X -- диктування: те саме записане, але текст (Whisper +
# Gemini причісує, nebula_hub/dictate.py) вставляється в активне поле.
let
  sich = pkgs.writeShellApplication {
    name = "sich";
    runtimeInputs = with pkgs; [
      pipewire # pw-record / pw-play
      curl
      jq
      libnotify
      tailscale # логін власника для заголовка, як у tailscale serve (nebula_hub/auth.py)
      zenity
      wl-clipboard # диктування: текст у буфер і назад
      wtype # диктування: Ctrl+V в активне вікно
      coreutils
    ];
    text = builtins.readFile ./sich.sh;
  };
in
{
  home.packages = [ sich ];
}
