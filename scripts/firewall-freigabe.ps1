#Requires -RunAsAdministrator
<#
  Gibt die Ports der Bowling-App in der Windows-Firewall frei, damit sie im internen Netz
  unter http://<rechnername>:<port> erreichbar ist.
    5080 = ASP.NET Core (Produktiv)
    5081 = ASP.NET Core (Debug-Backend/API)
    5173 = Vite-Dev-Server (nur Debug)
  Standard: nur Profile "Privat" und "Domäne". Für ein als "Öffentlich" eingestuftes Netz
  entweder das Netzwerk auf "Privat" umstellen (empfohlen) oder -Profiles Private,Domain,Public angeben.
#>
param(
    [int[]] $Ports = @(5080, 5081, 5173),
    [string[]] $Profiles = @('Private', 'Domain')
)

foreach ($port in $Ports) {
    $name = "Bowling App (TCP $port)"
    Get-NetFirewallRule -DisplayName $name -ErrorAction SilentlyContinue | Remove-NetFirewallRule
    New-NetFirewallRule -DisplayName $name -Direction Inbound -Protocol TCP -LocalPort $port `
        -Action Allow -Profile $Profiles | Out-Null
    Write-Host "Regel angelegt: $name (Profile: $($Profiles -join ', '))"
}

$publicNets = Get-NetConnectionProfile | Where-Object NetworkCategory -eq 'Public'
if ($publicNets -and $Profiles -notcontains 'Public') {
    Write-Warning ("Netzwerk(e) als 'Öffentlich' eingestuft: {0}. Die Regeln greifen dort nicht." -f ($publicNets.InterfaceAlias -join ', '))
    Write-Host   "  Umstellen auf Privat:  Set-NetConnectionProfile -InterfaceAlias '<Name>' -NetworkCategory Private"
}

$hostName = [System.Net.Dns]::GetHostName().ToLowerInvariant()
Write-Host ""
Write-Host "Erreichbar unter: http://${hostName}:5080 (Produktiv) bzw. http://${hostName}:5173 (Debug, API auf 5081)"
Read-Host "Enter zum Schließen"
