param([string]$BaseUrl='http://127.0.0.1:8093')
$ErrorActionPreference='Stop'
if($BaseUrl -ne 'http://127.0.0.1:8093'){throw 'Calendar verification only accepts the isolated local Halo preview.'}
$workspace=(Resolve-Path (Join-Path $PSScriptRoot '../../..')).Path
$runtime=Join-Path $workspace '.runtime/sleepisle'
. (Join-Path $workspace 'scripts/halo-session.ps1')
$admin=Connect-LocalHalo -BaseUrl $BaseUrl -CredentialPath (Join-Path $runtime 'admin.credential.xml')
if($admin.User.user.metadata.name -ne 'sleepisle-admin'){throw 'Expected the isolated SleepIsle administrator.'}
$ordinary=Connect-LocalHalo -BaseUrl $BaseUrl -CredentialPath (Join-Path $runtime 'sleepisle-qa-one.credential.xml')
function Assert-Calendar($condition,[string]$message){if(!$condition){throw $message}}
function Refresh-Calendar($connection,[switch]$WithoutCsrf){
    $headers=@{Accept='application/json'}
    if(!$WithoutCsrf){$csrf=Invoke-RestMethod "$BaseUrl/tools/sleepisle/api/csrf" -WebSession $connection.Session;$headers[$csrf.headerName]=$csrf.token}
    Invoke-WebRequest "$BaseUrl/tools/sleepisle/api/calendar/refresh" -Method Post -WebSession $connection.Session -Headers $headers -SkipHttpErrorCheck -TimeoutSec 60
}
$feed=Invoke-RestMethod "$BaseUrl/tools/sleepisle/api/calendar" -TimeoutSec 35
Assert-Calendar ($feed.schemaVersion -eq 1 -and $null -ne $feed.events) 'Public calendar schema'
foreach($event in $feed.events){
    Assert-Calendar ($event.source.url -match '^https://www\.pokemonsleep\.net/zh/news/[0-9]{8,80}/$') 'Official article URL'
    foreach($field in @('body','originalBody','times','aiSignature','apiKey','baseUrl')){Assert-Calendar ($null -eq $event.$field) ('Private field exposed: '+$field)}
    foreach($bonus in $event.bonuses){Assert-Calendar ($bonus.support -eq 'display_only') 'Unsupported event bonus must remain display only'}
}
$details=@{}
foreach($event in @($feed.events | Where-Object { @($_.periods).Count -gt 0 } | Select-Object -First 2)){
    $detail=Invoke-RestMethod "$BaseUrl/tools/sleepisle/api/calendar/$($event.id)" -TimeoutSec 15
    Assert-Calendar ($detail.id -eq $event.id -and ![string]::IsNullOrWhiteSpace($detail.body) -and $detail.source.url -eq $event.source.url) 'Original official article body'
    Assert-Calendar ($null -eq $detail.aiSignature -and $null -eq $detail.times -and $null -eq $detail.apiKey) 'Article metadata allowlist'
    $details[$event.id]=$detail
}
$details | ConvertTo-Json -Depth 20 | Set-Content (Join-Path $runtime 'calendar-article-fixture.json') -Encoding utf8NoBOM
$adminStatus=Invoke-RestMethod "$BaseUrl/tools/sleepisle/api/status" -WebSession $admin.Session
$ordinaryStatus=Invoke-RestMethod "$BaseUrl/tools/sleepisle/api/status" -WebSession $ordinary.Session
Assert-Calendar ($adminStatus.administrator -eq $true -and $ordinaryStatus.administrator -eq $false) 'Administrator entry identity'
$setting=Invoke-RestMethod "$BaseUrl/api/v1alpha1/settings/lemonslice-sleepisle-settings" -WebSession $admin.Session
Assert-Calendar (@($setting.spec.forms | Where-Object group -eq 'calendar').Count -eq 1) 'Native Halo calendar settings group'
$private=Invoke-WebRequest "$BaseUrl/api/v1alpha1/configmaps/lemonslice-sleepisle-calendar" -WebSession $ordinary.Session -SkipHttpErrorCheck
Assert-Calendar ($private.StatusCode -eq 403) 'Calendar cache must be private'
Assert-Calendar ((Refresh-Calendar $ordinary).StatusCode -eq 403) 'Ordinary user refresh rejected'
Assert-Calendar ((Refresh-Calendar $admin -WithoutCsrf).StatusCode -eq 403) 'Refresh requires CSRF'
$refresh=Refresh-Calendar $admin
Assert-Calendar ($refresh.StatusCode -eq 200 -and ($refresh.Content | ConvertFrom-Json).schemaVersion -eq 1) 'Administrator refresh'
$feed=Invoke-RestMethod "$BaseUrl/tools/sleepisle/api/calendar" -TimeoutSec 35
$feed | ConvertTo-Json -Depth 50 | Set-Content (Join-Path $runtime 'calendar-response.json') -Encoding utf8NoBOM
$evidence=[ordered]@{CheckedAt=(Get-Date).ToString('o');PublicCalendar=$true;OfficialArticles=@($feed.events).Count;PublicPrivateFieldsExcluded=$true;OriginalOfficialBody=$true;OriginalBodyIsolatedFromInternalAiData=$true;UnknownBonusesDisplayOnly=$true;AdministratorIdentity=$true;NativeCalendarSettings=$true;PrivateCacheRejected=$true;OrdinaryRefreshRejected=$true;RefreshRequiresCsrf=$true;AdministratorRefresh=$true;LiveAiConfigured=$adminStatus.configured;Status=$feed.status;UserArchivesModified=$false}
$evidence | ConvertTo-Json -Depth 5 | Set-Content (Join-Path $runtime 'calendar-verification.json') -Encoding utf8
$evidence | ConvertTo-Json -Depth 5
