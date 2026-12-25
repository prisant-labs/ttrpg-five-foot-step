#!/usr/bin/env bash
# Downloads the Ubuntu packages a Playwright browser needs, and gives a slow download one more try from another mirror.
#
#   bash .github/scripts/download-browser-packages.sh chromium|firefox|webkit
#
# Every install step in e2e.yml runs this first, then `npx playwright install --with-deps`, which finds the packages already on the machine.
#
# Why: GitHub's machines get Ubuntu's packages from a mirror near them, and now and then one machine gets them at 20 to 250 kB a second while
# another machine gets 5,000 from the same mirror. WebKit needs 140 MB of packages, so two WebKit installs hit the step's limit on 2026-12-24
# (jobs 159778516847 of #354 and 159795655870 of #358). The download never stood still, so apt's own timeout did not help.
#
# How:
# - Only the download has a time limit here. Nothing is unpacked, so stopping apt cannot leave a half-installed package, and apt keeps what it has.
# - The second try skips the first mirror in the machine's own list and uses the next, which is Ubuntu's main server.
# - Only a try that ran out of time gets a second one. An error, such as a package that does not exist, fails the step at once.
# - The two limits add up to 8 minutes, inside the 9 or 10 of the step, so a machine that cannot download fails with the message below.
set -euo pipefail

browser="${1:?name the browser: chromium, firefox or webkit}"
mirrors=/etc/apt/apt-mirrors.txt
download_only=/etc/apt/apt.conf.d/99-download-only

# timeout runs as root, because a normal user may not stop the apt that Playwright starts as root. It ends with 124 when the time is up,
# and with 137 when the command had to be killed 10 seconds later.
download() {
  sudo timeout -k 10 "$1" "$(command -v node)" node_modules/playwright/cli.js install-deps "$browser"
}
out_of_time() { [ "$1" -eq 124 ] || [ "$1" -eq 137 ]; }

# With this setting apt-get install fetches the packages and stops there. It must be gone before the real install.
trap 'sudo rm -f "$download_only"' EXIT
echo 'APT::Get::Download-Only "true";' | sudo tee "$download_only" > /dev/null

# The machine may hold settings of its own that win over the ones the step wrote, so the log says which are used.
apt-config dump Acquire::Retries Acquire::http::Timeout

status=0
download 3m || status=$?

if out_of_time "$status"; then
  echo "::warning title=Slow package mirror::The system packages for $browser were not here after 3 minutes. Trying once more, from another mirror."
  # Take the first mirror off the list, but only when another one is left.
  if [ -f "$mirrors" ] && grep -v 'priority:1$' "$mirrors" | grep -q '^http'; then
    sudo sed -i '/priority:1$/d' "$mirrors"
    echo "Mirrors for the second try:"
    cat "$mirrors"
  else
    echo "There is no second mirror in $mirrors, so the second try uses the same one."
  fi
  status=0
  download 5m || status=$?
  if out_of_time "$status"; then
    echo "::error title=Browser install gave up::The system packages for $browser did not arrive in two tries (3 and 5 minutes). Most likely the package mirrors are slow or down. The change under test has not been tried. Run the failed job again."
  fi
fi

if [ "$status" -ne 0 ] && ! out_of_time "$status"; then
  echo "::error title=Browser install failed::The system packages for $browser could not be downloaded (exit code $status). The lines above say why."
fi
exit "$status"
