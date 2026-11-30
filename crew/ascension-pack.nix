{ pkgs, ... }:
let
  # Кнопка «Зібрати пак Ascension» у лаунчері: перезбирає ~/Projects/ascension-pack/ascension-pack.mrpack
  # з поточного коду мода (tools/space/build-pack у ~/Projects/ascension-1211), щоб імпортувати в Prism.
  # build-pack ховає помилку gradle (`|| true`) і тоді мовчки кладе в пак старий jar, тому тут
  # шукаємо в лозі слід падіння gradle.
  ascension-pack-build = pkgs.writeShellScriptBin "ascension-pack-build" ''
    export PATH=${
      pkgs.lib.makeBinPath [
        pkgs.coreutils
        pkgs.findutils
        pkgs.gnugrep
        pkgs.git
        pkgs.python3
        pkgs.libnotify
        pkgs.util-linux
      ]
    }:$PATH
    repo="$HOME/Projects/ascension-1211"
    log="$HOME/.cache/ascension-pack-build.log"
    pack="$HOME/Projects/ascension-pack/ascension-pack.mrpack"
    mkdir -p "$HOME/.cache"

    exec 9>"$HOME/.cache/ascension-pack-build.lock"
    if ! flock -n 9; then
      notify-send -a "Ascension" "Пак уже збирається" "Зачекай на сповіщення про кінець."
      exit 0
    fi

    notify-send -a "Ascension" "Збираю пак Ascension…" "Зазвичай 1–3 хвилини."
    if "$repo/tools/space/build-pack" >"$log" 2>&1 \
      && ! grep -q -E 'FAILURE:|BUILD FAILED|error:' "$log"; then
      ver="$(git -C "$repo" rev-parse --short HEAD)"
      notify-send -a "Ascension" "Пак готовий ($ver)" \
        "$pack
    Prism: Add Instance → Import → цей файл."
    else
      notify-send -u critical -a "Ascension" "Пак не зібрався" "Лог: $log"
    fi
  '';
in
{
  home.packages = [ ascension-pack-build ];

  xdg.desktopEntries.ascension-pack-build = {
    name = "Зібрати пак Ascension";
    comment = "Перезібрати ascension-pack.mrpack з поточного коду мода для Prism";
    exec = "ascension-pack-build";
    icon = "org.prismlauncher.PrismLauncher";
    terminal = false;
    categories = [ "Game" ];
  };
}
