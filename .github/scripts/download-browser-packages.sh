#!/usr/bin/env bash
# Downloads the Ubuntu packages a Playwright browser needs, and gives a slow download one more try from another mirror.
#
#   bash .github/scripts/download-browser-packages.sh chromium|firefox|webkit
#
# Every install step in e2e.yml runs this first, then `npx playwright install --with-deps`, which finds the packages already on the machine.
#
# Why: WebKit needs 140 MB of packages, and two WebKit installs hit the step's limit on 2026-12-24 (jobs 159778516847 of #354 and 159795655870
# of #358). The download never stood still, so apt's own timeout did not help. In the installs read that day, only GitHub's machines in the
# region westcentralus were slow: 10 of 13 finished downloads there ran at 21 to 599 kB a second, and every other region got at least 2,000.
# Machines in the other Azure regions use the same server name. Why that region is slow is not known. docs/TESTING.md has the figures.
#
# How:
# - Only the download has a time limit here. Nothing is unpacked, so stopping apt cannot leave a half-installed package, and apt keeps what it has.
# - The second try skips the first mirror in the machine's own list and uses the next, which is Ubuntu's main server. Nobody has seen yet how
#   fast that server is from the slow region.
# - Only a try that ran out of time gets a second one. An error, such as a package that does not exist, fails the step at once.
# - The two limits add up to 8 minutes, inside the 9 or 10 of the step, so a machine that cannot download fails with the message below.
set -euo pipefail

browser="${1:?name the browser: chromium, firefox or webkit}"
mirrors=/etc/apt/apt-mirrors.txt
download_only=/etc/apt/apt.conf.d/99-download-only

# download <seconds>: sets status, and out_of_time to yes when the try failed because its time was up. timeout ends with 124 then, or with 137
# when it had to kill the command 10 seconds later. The clock is checked too, because 137 can also mean that the machine killed the command
# early, for example because its memory was full.
# timeout runs as root, because a normal user may not stop the apt that Playwright starts as root.
download() {
  local began=$SECONDS
  status=0
  out_of_time=no
  sudo timeout -k 10 "$1" "$(command -v node)" node_modules/playwright/cli.js install-deps "$browser" || status=$?
  if { [ "$status" -eq 124 ] || [ "$status" -eq 137 ]; } && [ $((SECONDS - began)) -ge "$1" ]; then out_of_time=yes; fi
}

# With this setting apt-get install fetches the packages and stops there. It must be gone before the real install.
trap 'sudo rm -f "$download_only"' EXIT
echo 'APT::Get::Download-Only "true";' | sudo tee "$download_only" > /dev/null

# The machine may hold settings of its own that win over the ones the step wrote, so the log says which are used.
apt-config dump Acquire::Retries Acquire::http::Timeout

download 180

if [ "$out_of_time" = yes ]; then
  echo "::warning title=Slow package mirror::The system packages for $browser were not here after 3 minutes. Trying once more."
  # Take the first mirror off the list, but only when another one is left.
  if [ -f "$mirrors" ] && grep -q 'priority:1$' "$mirrors" && grep -v 'priority:1$' "$mirrors" | grep -q '^http'; then
    sudo sed -i '/priority:1$/d' "$mirrors"
    echo "Mirrors for the second try:"
    cat "$mirrors"
  else
    echo "There is no other mirror to change to in $mirrors, so the second try uses the same one."
  fi
  download 300
  if [ "$out_of_time" = yes ]; then
    echo "::error title=Browser install gave up::The system packages for $browser did not arrive in two tries (3 and 5 minutes). Most likely the package mirrors are slow or down. The change under test has not been tried. Run the failed job again."
  fi
fi

if [ "$status" -ne 0 ] && [ "$out_of_time" = no ]; then
  echo "::error title=Browser install failed::The system packages for $browser could not be downloaded (exit code $status). The lines above say why."
fi
exit "$status"
