param([string]$BaseUrl='http://127.0.0.1:8093')
$ErrorActionPreference='Stop'
$siteUri=[uri]$BaseUrl
if($siteUri.Scheme -ne 'http' -or $siteUri.Host -ne '127.0.0.1' -or $siteUri.Port -ne 8093 -or $siteUri.AbsolutePath -ne '/') { throw 'This test only accepts the isolated http://127.0.0.1:8093 instance.' }
$pluginRoot=Split-Path -Parent $PSScriptRoot
$workspace=(Resolve-Path (Join-Path $pluginRoot '../..')).Path
$runtime=Join-Path $workspace '.runtime/sleepisle'
. (Join-Path $workspace 'scripts/halo-session.ps1')
$admin=Connect-LocalHalo -BaseUrl $BaseUrl -CredentialPath (Join-Path $runtime 'admin.credential.xml')
if($admin.User.user.metadata.name -ne 'sleepisle-admin'){throw 'Refusing to provision QA users outside the isolated SleepIsle runtime.'}
function Assert-Equal($actual,$expected,$label){if($actual -ne $expected){throw "$label expected $expected, got $actual"}}
function Get-TestUser([string]$name){
    $credentialFile=Join-Path $runtime ($name+'.credential.xml')
    $existing=Invoke-WebRequest "$BaseUrl/api/v1alpha1/users/$name" -WebSession $admin.Session -SkipHttpErrorCheck
    if($existing.StatusCode -eq 404){
        $password=[Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(18))+'!aA'
        $credential=[pscredential]::new($name,(ConvertTo-SecureString $password -AsPlainText -Force))
        $credential | Export-Clixml -LiteralPath $credentialFile
        $body=@{name=$name;displayName=$name;email=($name+'@example.invalid');password=$password} | ConvertTo-Json
        Invoke-RestMethod "$BaseUrl/apis/api.console.halo.run/v1alpha1/users" -Method Post -WebSession $admin.Session -ContentType 'application/json' -Body $body | Out-Null
        $password=$null;$body=$null
    }elseif($existing.StatusCode -ne 200){throw "Unable to inspect local QA user: $($existing.StatusCode)"}
    Connect-LocalHalo -BaseUrl $BaseUrl -CredentialPath $credentialFile
}
function Archive-Request($connection,$view,$state,[switch]$NoCsrf){
    $headers=@{Accept='application/json'}
    if(!$NoCsrf){$csrf=Invoke-RestMethod "$BaseUrl/tools/sleepisle/api/csrf" -WebSession $connection.Session;$headers[$csrf.headerName]=$csrf.token}
    $body=@{accountId=$view.accountId;expectedRevision=$view.revision;state=$state} | ConvertTo-Json -Depth 100 -Compress
    Invoke-WebRequest "$BaseUrl/tools/sleepisle/api/archive" -Method Put -WebSession $connection.Session -Headers $headers -ContentType 'application/json' -Body $body -SkipHttpErrorCheck
}
$checks=[ordered]@{}
$one=Get-TestUser 'sleepisle-qa-one';$two=Get-TestUser 'sleepisle-qa-two'
$viewOne=Invoke-RestMethod "$BaseUrl/tools/sleepisle/api/archive" -WebSession $one.Session
$viewTwo=Invoke-RestMethod "$BaseUrl/tools/sleepisle/api/archive" -WebSession $two.Session
Assert-Equal ($viewOne.accountId -ne $viewTwo.accountId) $true 'Account selectors'
$state=Get-Content (Join-Path $pluginRoot 'tests/account-state.json') -Raw | ConvertFrom-Json
$state.inventory | Add-Member -NotePropertyName tail -NotePropertyValue 4 -Force
$sample=Get-Content (Join-Path $pluginRoot 'web/data/example.json') -Raw | ConvertFrom-Json
$sample | Add-Member -NotePropertyName id -NotePropertyValue 'qa-blastoise' -Force
$state.profiles=@($sample)
$withoutToken=Archive-Request $one $viewOne $state -NoCsrf
Assert-Equal $withoutToken.StatusCode 403 'Missing CSRF'
$checks.csrf=$true
$saved=Archive-Request $one $viewOne $state
Assert-Equal $saved.StatusCode 200 'Account save'
$newView=$saved.Content | ConvertFrom-Json
$reloaded=Invoke-RestMethod "$BaseUrl/tools/sleepisle/api/archive" -WebSession $one.Session
Assert-Equal $reloaded.state.inventory.tail 4 'Reload saved inventory'
Assert-Equal $reloaded.state.profiles[0].speciesId '9' 'Reload saved Pokemon'
$checks.persistedAndReloaded=$true
$other=Invoke-RestMethod "$BaseUrl/tools/sleepisle/api/archive?user=sleepisle-qa-one" -WebSession $two.Session
Assert-Equal $other.accountId $viewTwo.accountId 'User query cannot select another owner'
Assert-Equal $other.revision $viewTwo.revision 'Other account not modified'
$forged=Archive-Request $two $viewOne $state
Assert-Equal $forged.StatusCode 409 'Cross-account write rejected'
$checks.accountIsolation=$true
$stale=Archive-Request $one $viewOne $state
Assert-Equal $stale.StatusCode 409 'Stale revision rejected'
$checks.concurrentEditProtection=$true
$state.inventory.tail=-1
$invalid=Archive-Request $one $newView $state
Assert-Equal $invalid.StatusCode 400 'Negative inventory rejected'
$checks.invalidArchivePreserved=$true
$rawName='lemonslice-sleepisle-u-'+$viewOne.accountId
$raw=Invoke-WebRequest "$BaseUrl/api/v1alpha1/configmaps/$rawName" -WebSession $two.Session -SkipHttpErrorCheck
Assert-Equal $raw.StatusCode 403 'Private backend resource inaccessible to another ordinary user'
Assert-Equal (Invoke-WebRequest "$BaseUrl/tools/sleepisle/api/archive" -SkipHttpErrorCheck).StatusCode 401 'Anonymous archive'
$checks.privateResource=$true
$status=Invoke-RestMethod "$BaseUrl/tools/sleepisle/api/status" -WebSession $one.Session
Assert-Equal $status.canRecognize $false 'Vision disabled for ordinary users by default'
Assert-Equal ($null -eq $status.apiKey) $true 'No public AI credential'
$checks.visionDefaults=$true
$islandState=Get-Content (Join-Path $pluginRoot 'tests/account-state.json') -Raw | ConvertFrom-Json
$islandState.profiles=@($sample)
$islandState.currentTeam=@('qa-blastoise')
$islandState.favorites=@('oran','pamtre','pecha')
$islandState.dishType='salad'
$islandState.settings.areaBonus=35
$islandState.settings | Add-Member -NotePropertyName teamMode -NotePropertyValue 'ingredients'
$islandState.settings.recipeLevels | Add-Member -NotePropertyName FANCY_APPLE_CURRY -NotePropertyValue 23
$islandState | Add-Member -NotePropertyName islandId -NotePropertyValue 'cyan'
$islandState | Add-Member -NotePropertyName islands -NotePropertyValue @{
    cyan=@{areaBonus=35;favorites=@('oran','pamtre','pecha');currentTeam=@('qa-blastoise')}
    greengrass=@{areaBonus=10;favorites=@('grepa','rawst');currentTeam=@('qa-blastoise')}
}
$islandState | Add-Member -NotePropertyName week -NotePropertyValue @{key='2026-11-23';expertBonus='ingredient'}
$islandSaved=Archive-Request $one $newView $islandState
Assert-Equal $islandSaved.StatusCode 200 'Island archive save'
$islandView=Invoke-RestMethod "$BaseUrl/tools/sleepisle/api/archive" -WebSession $one.Session
Assert-Equal $islandView.state.islandId 'cyan' 'Active island persisted'
Assert-Equal $islandView.state.islands.greengrass.areaBonus 10 'Inactive island bonus persisted'
Assert-Equal $islandView.state.islands.cyan.currentTeam[0] 'qa-blastoise' 'Island team persisted'
Assert-Equal $islandView.state.settings.recipeLevels.FANCY_APPLE_CURRY 23 'Recipe level persisted'
Assert-Equal $islandView.state.settings.teamMode 'ingredients' 'Recommendation mode persisted'
Assert-Equal $islandView.state.dishType 'salad' 'Weekly dish persisted'
$islandState.islands.cyan.areaBonus=34
$mismatch=Archive-Request $one $islandView $islandState
Assert-Equal $mismatch.StatusCode 400 'Conflicting active island rejected'
$preserved=Invoke-RestMethod "$BaseUrl/tools/sleepisle/api/archive" -WebSession $one.Session
Assert-Equal $preserved.revision $islandView.revision 'Invalid island does not overwrite archive'
$checks.islandsRecipeLevelsAndMode=$true
foreach($file in @('app.js','core/account.js','core/week.js','week-view.js','data/catalog.json','data/game-details.json','img/ingredient/tail.png','img/recipe/grilledtailcurry.png','img/recipe/mixedcurry.png','img/island/cyan.png','img/misc/box.png','img/misc/camp.png','img/sunday.svg','img/sleepisle.svg')){
    Assert-Equal (Invoke-WebRequest "$BaseUrl/tools/sleepisle/$file").StatusCode 200 "Public asset $file"
}
Assert-Equal (Invoke-WebRequest "$BaseUrl/tools/sleepisle/").StatusCode 200 'Public page'
$checks.publicPageAndAssets=$true
[pscustomobject]@{checkedAt=[DateTimeOffset]::Now.ToString('o');runtime=$BaseUrl;halo='2.27.2';checks=$checks} | ConvertTo-Json -Depth 8 | Tee-Object -FilePath (Join-Path $runtime 'verification.json')
