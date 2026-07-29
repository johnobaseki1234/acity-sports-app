# Fenrix Sports - production deploy.
# Deploys to Vercel AND re-points the fenrix-sports.vercel.app alias to the new
# build. Vercel manual aliases do NOT auto-follow new deployments, so this
# script keeps the public URL current on every deploy.
#
# Usage:  ./deploy.ps1
#
# Note: no $ErrorActionPreference = "Stop" here — Vercel writes normal status
# (including the deployment URL) to stderr, and in PowerShell 5.1 that would be
# wrapped as a terminating error and abort the script.

Write-Host "Deploying to production..." -ForegroundColor Cyan
$out = npx vercel --prod 2>&1 | Out-String
Write-Host $out

# The production deployment URL is printed in the CLI output.
$match = [regex]::Match($out, "https://fenrix-[a-z0-9]+-obasekijohn3-6710s-projects\.vercel\.app")
if (-not $match.Success) {
  Write-Host "Could not find the new deployment URL in the output. Alias NOT updated." -ForegroundColor Red
  exit 1
}
$deployUrl = $match.Value.Replace("https://", "")

Write-Host "Pointing fenrix-sports.vercel.app to $deployUrl" -ForegroundColor Cyan
npx vercel alias set $deployUrl fenrix-sports.vercel.app

Write-Host "Live at https://fenrix-sports.vercel.app" -ForegroundColor Green
