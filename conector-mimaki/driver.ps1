# Baixa o driver USB oficial da Mimaki, confere o arquivo e abre a instalacao.
# So roda se o driver ainda nao estiver neste computador. Funciona do PowerShell 2 (Windows 7) em diante.
$ErrorActionPreference = 'Stop'
$nt = 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion'
$win11 = [int](Get-ItemProperty $nt).CurrentBuild -ge 22000
$site = 'https://brasil.mimaki.com/archives/032/'
if ($win11) {
    $nome = 'MimakiDriver-v5.13.3-64bit.exe'; $mega = 170
    $sha = '4C34875C406231CAF712A774CF18BE481B3511AD3B012FB3ACDD9CE77AD53A6D'
} else {
    $nome = 'mkdriver_v340.exe'; $mega = 6
    $sha = '1D6D52AF87DC5C070682CA5C137536514989997801486213E01FB8F152EC0DD6'
}

if ($win11) {
    $hvci = Get-ItemProperty 'HKLM:\SYSTEM\CurrentControlSet\Control\DeviceGuard\Scenarios\HypervisorEnforcedCodeIntegrity' -ErrorAction SilentlyContinue
    if ($hvci -and $hvci.Enabled -eq 1) {
        Write-Host ''
        Write-Host '  ATENCAO: a "Integridade da memoria" do Windows esta ligada.'
        Write-Host '  A Mimaki pede para desligar, senao o driver pode nao funcionar.'
        Write-Host '  Fica em: Seguranca do Windows - Seguranca do dispositivo - Isolamento de nucleo.'
        Write-Host '  Se quiser desligar, feche esta janela, desligue, reinicie e instale de novo.'
        [void](Read-Host '  Para continuar assim mesmo, aperte Enter')
    }
}

$pasta = Join-Path $env:TEMP 'driver-mimaki'
try {
    if (Test-Path $pasta) { Remove-Item $pasta -Recurse -Force }
    [void](New-Item $pasta -ItemType Directory)
    $exe = Join-Path $pasta $nome
    Write-Host "  Baixando o driver do site da Mimaki ($mega MB). Espere..."
    [Net.ServicePointManager]::SecurityProtocol = [Enum]::ToObject([Net.SecurityProtocolType], 3072)
    $rede = New-Object Net.WebClient
    $rede.DownloadFile($site + $nome, $exe)

    $f = [IO.File]::OpenRead($exe)
    try { $soma = [BitConverter]::ToString((New-Object Security.Cryptography.SHA256Managed).ComputeHash($f)) -replace '-', '' }
    finally { $f.Close() }
    if ($soma -ne $sha) { throw 'O arquivo baixado nao e o esperado.' }

    $dentro = Join-Path $pasta 'aberto'
    [void](New-Item $dentro -ItemType Directory)
    if ($win11) { & "$env:SystemRoot\System32\tar.exe" -xf $exe -C $dentro }
    else { Start-Process $exe -ArgumentList "/Q /C /T:`"$dentro`"" -Wait }
    $setup = Join-Path $dentro 'setup.exe'
    if (-not (Test-Path $setup)) { throw 'Nao consegui abrir o arquivo do driver.' }

    Write-Host '  Abrindo a instalacao da Mimaki. Clique em Sim e va avancando ate o fim.'
    Start-Process $setup -Wait
    exit 0
} catch {
    Write-Host ''
    Write-Host "  Nao deu para instalar o driver sozinho: $($_.Exception.Message)"
    Write-Host '  Vou abrir o download no navegador. Instale o driver por la e abra o instalar.bat de novo.'
    Start-Process ($site + $nome)
    exit 1
}
