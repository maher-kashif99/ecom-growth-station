# Push the current branch to both GitHub repositories.
#
#   origin  -> public repo (maher-kashif99/ecom-growth-station)
#   deploy  -> private deployment repo watched by Cloudflare
#
# The two repos belong to different GitHub accounts, so this script
# switches the active gh account for each push and restores the original
# account when it finishes.
#
# Usage:
#   git pushboth
#   git pushboth -Branch main
#
# Run it after committing your changes.

[CmdletBinding()]
param(
    [string]$Branch = "main",
    [string]$PublicAccount = "maher-kashif99",
    [string]$DeployAccount = "ecomgrowthstation00547-netizen"
)

$ErrorActionPreference = "Stop"

function Get-ActiveGhAccount {
    $json = gh auth status --json hosts 2>$null | Out-String
    if ($LASTEXITCODE -ne 0) { throw "gh auth status failed." }

    $data = $json | ConvertFrom-Json
    $accounts = $data.hosts.'github.com'
    $active = $accounts | Where-Object { $_.active } | Select-Object -First 1
    if (-not $active) { throw "No active GitHub account found." }
    return $active.login
}

function Use-GhAccount([string]$Login) {
    gh auth switch --user $Login | Out-Null
    if ($LASTEXITCODE -ne 0) { throw "Could not switch to GitHub account '$Login'." }

    gh auth setup-git | Out-Null
    if ($LASTEXITCODE -ne 0) { throw "Could not configure git credentials for '$Login'." }
}

function Invoke-Push([string]$Remote) {
    Write-Host "Pushing $Branch to $Remote..."
    git push $Remote $Branch
    if ($LASTEXITCODE -ne 0) { throw "Push to '$Remote' failed." }
}

$remotes = git remote
foreach ($name in @("origin", "deploy")) {
    if ($remotes -notcontains $name) {
        throw "Git remote '$name' was not found. Add it before using pushboth."
    }
}

$original = Get-ActiveGhAccount
Write-Host "Current GitHub account: $original"

try {
    Use-GhAccount $PublicAccount
    Invoke-Push "origin"

    Use-GhAccount $DeployAccount
    Invoke-Push "deploy"
}
finally {
    Use-GhAccount $original
    Write-Host "Restored GitHub account: $original"
}

Write-Host "Done. Cloudflare will deploy from the private repository."
