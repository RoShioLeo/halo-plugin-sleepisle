# Start node scripts/mock-vision.mjs first. This checks transport, not pixel recognition.
$ErrorActionPreference='Stop'
$pluginRoot=Split-Path -Parent $PSScriptRoot
$workspace=(Resolve-Path (Join-Path $pluginRoot '../..')).Path
$runtime=Join-Path $workspace '.runtime/sleepisle'
$baseUrl='http://127.0.0.1:8093'
. (Join-Path $workspace 'scripts/halo-session.ps1')
$connection=Connect-LocalHalo -BaseUrl $baseUrl -CredentialPath (Join-Path $runtime 'admin.credential.xml')
if($connection.User.user.metadata.name -ne 'sleepisle-admin'){throw 'This script only configures the isolated SleepIsle QA runtime.'}
$configUrl="$baseUrl/api/v1alpha1/configmaps/lemonslice-sleepisle-config"
$before=Invoke-RestMethod $configUrl -WebSession $connection.Session
$original=$before.data | ConvertTo-Json -Depth 20 -Compress
try {
    $vision=@{enabled=$true;baseUrl='http://127.0.0.1:8095/v1';model='sleepisle-transport-fixture';apiKey='sleepisle-local-transport-only';jsonMode=$true;allowAuthenticated=$false;hourlyLimit=10} | ConvertTo-Json -Compress
    $before.data | Add-Member -NotePropertyName vision -NotePropertyValue $vision -Force
    Invoke-RestMethod $configUrl -Method Put -WebSession $connection.Session -ContentType 'application/json' -Body ($before | ConvertTo-Json -Depth 30 -Compress) | Out-Null
    $csrf=Invoke-RestMethod "$baseUrl/tools/sleepisle/api/csrf" -WebSession $connection.Session
    $headers=@{};$headers[$csrf.headerName]=$csrf.token
    # Checked-in ingredient artwork is just a valid image payload; the mock returns a manual fixture.
    $dataUrl='data:image/png;base64,'+[Convert]::ToBase64String([IO.File]::ReadAllBytes((Join-Path $pluginRoot 'web/img/ingredient/tail.png')))
    $results=@()
    foreach($kind in @('pokemon','inventory')){
        $body=@{kind=$kind;images=@(@{dataUrl=$dataUrl})} | ConvertTo-Json -Depth 6 -Compress
        $response=Invoke-RestMethod "$baseUrl/tools/sleepisle/api/recognize" -Method Post -WebSession $connection.Session -Headers $headers -ContentType 'application/json' -Body $body -TimeoutSec 30
        if($kind -eq 'pokemon' -and ($response.pokemon.level -ne 40 -or $response.pokemon.ingredients.Count -ne 3)){throw 'Pokemon fixture response differs.'}
        if($kind -eq 'inventory' -and ($response.reportedUsed -ne 245 -or $response.items.Count -ne 11)){throw 'Bag fixture response differs.'}
        $results+=$kind
    }
    [pscustomobject]@{checkedAt=[DateTimeOffset]::Now.ToString('o');provider='local fixture';pixelRecognitionTested=$false;transportKinds=$results} | ConvertTo-Json -Depth 5 | Tee-Object -FilePath (Join-Path $runtime 'vision-verification.json')
} finally {
    $current=Invoke-RestMethod $configUrl -WebSession $connection.Session
    $current.data=$original | ConvertFrom-Json
    Invoke-RestMethod $configUrl -Method Put -WebSession $connection.Session -ContentType 'application/json' -Body ($current | ConvertTo-Json -Depth 30 -Compress) | Out-Null
}
