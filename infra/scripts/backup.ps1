# Assessment 14 — Backup Script (PostgreSQL pg_dump or embedded data snapshot)
param(
  [string]$BackupDir = ".\backups"
)

New-Item -ItemType Directory -Force -Path $BackupDir | Out-Null
$Timestamp = Get-Date -Format "yyyyMMdd_HHmmss"

if ($env:DATABASE_URL -and $env:USE_EMBEDDED_PG -eq "false") {
  $OutFile = Join-Path $BackupDir "insurecore_$Timestamp.sql"
  pg_dump $env:DATABASE_URL > $OutFile
  Write-Host "Created PostgreSQL dump: $OutFile"
} else {
  $ArchivePath = Join-Path $BackupDir "insurecore_embedded_$Timestamp.zip"
  if (Test-Path ".\data") {
    Compress-Archive -Path ".\data\*" -DestinationPath $ArchivePath -Force
    Write-Host "Created embedded data archive: $ArchivePath"
  } else {
    Write-Host "No data directory found yet. Run migrations/seed first."
  }
}
