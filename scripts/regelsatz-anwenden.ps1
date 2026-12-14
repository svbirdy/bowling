<#
  Überträgt den Regelsatz aus .github/rulesets/main.json auf GitHub (Schutz von main: Pull Request, Pflichtprüfungen,
  kein Force-Push/Löschen; Admins dürfen umgehen). GitHub liest die Datei nicht selbst: Nach jeder Änderung an ihr
  dieses Skript ausführen. Gibt es den Regelsatz (gleicher Name) schon, wird er ersetzt, sonst angelegt.

  Voraussetzung: GitHub CLI, angemeldet mit Admin-Rechten am Repo (gh auth login).

    .\scripts\regelsatz-anwenden.ps1            # übertragen
    .\scripts\regelsatz-anwenden.ps1 -Pruefen   # nur vergleichen: Weicht GitHub von der Datei ab?
#>
param(
    [switch] $Pruefen
)

$ErrorActionPreference = 'Stop'
# gh gibt UTF-8 aus; Windows PowerShell 5.1 läse es sonst als ANSI („schützen“ käme verstümmelt an).
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

$gh = (Get-Command gh -ErrorAction SilentlyContinue).Source
if (-not $gh) { $gh = Join-Path $env:ProgramFiles 'GitHub CLI\gh.exe' }
if (-not (Test-Path $gh)) { throw 'GitHub CLI nicht gefunden. Installieren: winget install GitHub.cli' }

$datei = Join-Path $PSScriptRoot '..\.github\rulesets\main.json'
$soll = Get-Content $datei -Raw -Encoding utf8 | ConvertFrom-Json
$repo = & $gh repo view --json nameWithOwner --jq .nameWithOwner
if ($LASTEXITCODE -ne 0) { throw 'Repo nicht ermittelbar (gh auth login ausgeführt?)' }

# Klammern: PowerShell 5.1 gäbe das Array sonst als ein Objekt weiter, und Where-Object fände nichts.
$vorhanden = (& $gh api "repos/$repo/rulesets" | ConvertFrom-Json) | Where-Object name -eq $soll.name

# Nur die Felder, die die Datei festlegt, in gleicher Form vergleichen.
function ConvertTo-Vergleich($r) {
    [ordered]@{
        name = $r.name; target = $r.target; enforcement = $r.enforcement
        conditions = $r.conditions; bypass_actors = $r.bypass_actors; rules = $r.rules
    } | ConvertTo-Json -Depth 20 -Compress
}

if ($Pruefen) {
    if (-not $vorhanden) { Write-Warning "Regelsatz '$($soll.name)' fehlt auf GitHub ($repo)."; exit 1 }
    $ist = & $gh api "repos/$repo/rulesets/$($vorhanden.id)" | ConvertFrom-Json
    if ((ConvertTo-Vergleich $ist) -eq (ConvertTo-Vergleich $soll)) {
        Write-Host "Regelsatz '$($soll.name)' auf GitHub entspricht der Datei."
        exit 0
    }
    Write-Warning "Regelsatz '$($soll.name)' auf GitHub weicht von der Datei ab. Übertragen: .\scripts\regelsatz-anwenden.ps1"
    exit 1
}

$resolved = (Resolve-Path $datei).Path
if ($vorhanden) {
    $antwort = & $gh api -X PUT "repos/$repo/rulesets/$($vorhanden.id)" --input $resolved
    $aktion = 'Aktualisiert'
} else {
    $antwort = & $gh api -X POST "repos/$repo/rulesets" --input $resolved
    $aktion = 'Angelegt'
}
if ($LASTEXITCODE -ne 0) { throw 'Übertragen fehlgeschlagen.' }
$ergebnis = $antwort | ConvertFrom-Json
Write-Host "${aktion}: $($ergebnis.name) (ID $($ergebnis.id), $($ergebnis._links.html.href))"
