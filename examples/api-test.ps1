# Script de test de l'API Lonksin Profile Importer - PowerShell
# Utilise les nouveaux ports 3100 et 3101

$BaseUrl = "http://localhost:3100"
$ApiUrl = "$BaseUrl/api/v1"

Write-Host "🚀 Test de l'API Lonksin Profile Importer" -ForegroundColor Green
Write-Host "========================================" -ForegroundColor Green
Write-Host ""

try {
    # Test du health check
    Write-Host "1. Test du health check..." -ForegroundColor Yellow
    $healthResponse = Invoke-RestMethod -Uri "$BaseUrl/health" -Method GET
    $healthResponse | ConvertTo-Json -Depth 3
    Write-Host ""

    # Test des informations API
    Write-Host "2. Test des informations API..." -ForegroundColor Yellow
    $infoResponse = Invoke-RestMethod -Uri "$ApiUrl/info" -Method GET
    $infoResponse | ConvertTo-Json -Depth 3
    Write-Host ""

    # Test des informations RGPD
    Write-Host "3. Test des informations RGPD..." -ForegroundColor Yellow
    $gdprResponse = Invoke-RestMethod -Uri "$ApiUrl/consent/info/gdpr" -Method GET
    $gdprResponse | ConvertTo-Json -Depth 3
    Write-Host ""

    # Test d'extraction de profil (exemple)
    Write-Host "4. Test d'extraction de profil..." -ForegroundColor Yellow
    Write-Host "Envoi d'une requête d'extraction..."

    $extractBody = @{
        url = "https://lonksin.com/in/john-doe"
        consent = $true
        purpose = "job_application"
    } | ConvertTo-Json

    $extractResponse = Invoke-RestMethod -Uri "$ApiUrl/profiles/extract" -Method POST -Body $extractBody -ContentType "application/json"
    $extractResponse | ConvertTo-Json -Depth 3

    if ($extractResponse.jobId) {
        Write-Host ""
        Write-Host "5. Test du suivi de job: $($extractResponse.jobId)" -ForegroundColor Yellow
        Start-Sleep -Seconds 2
        $jobResponse = Invoke-RestMethod -Uri "$ApiUrl/jobs/$($extractResponse.jobId)" -Method GET
        $jobResponse | ConvertTo-Json -Depth 3
    }

} catch {
    Write-Host "❌ Erreur lors du test: $($_.Exception.Message)" -ForegroundColor Red
    Write-Host "Vérifiez que le serveur est démarré sur le port 3100" -ForegroundColor Red
}

Write-Host ""
Write-Host "✅ Tests terminés!" -ForegroundColor Green
Write-Host ""
Write-Host "📊 URLs importantes:" -ForegroundColor Cyan
Write-Host "   - API Base: $ApiUrl" -ForegroundColor White
Write-Host "   - Health: $BaseUrl/health" -ForegroundColor White
Write-Host "   - Bull Dashboard: http://localhost:3101/admin/queues" -ForegroundColor White
Write-Host ""