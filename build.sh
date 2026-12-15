#!/usr/bin/env bash
set -euo pipefail

dotnet_dir="${HOME}/.dotnet"
curl -fsSL https://dot.net/v1/dotnet-install.sh | bash -s -- --channel 10.0 --install-dir "${dotnet_dir}"
export PATH="${dotnet_dir}:${PATH}"

dotnet --version
dotnet publish ElDriving.csproj --configuration Release --output output
