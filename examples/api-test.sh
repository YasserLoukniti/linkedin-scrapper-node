#!/bin/bash

# Script de test de l'API Lonksin Profile Importer
# Utilise les nouveaux ports 3100 et 3101

BASE_URL="http://localhost:3100"
API_URL="${BASE_URL}/api/v1"

echo "🚀 Test de l'API Lonksin Profile Importer"
echo "========================================"
echo ""

# Test du health check
echo "1. Test du health check..."
curl -s "${BASE_URL}/health" | jq '.' 2>/dev/null || echo "Health check failed or jq not installed"
echo ""

# Test des informations API
echo "2. Test des informations API..."
curl -s "${API_URL}/info" | jq '.' 2>/dev/null || echo "API info failed or jq not installed"
echo ""

# Test des informations RGPD
echo "3. Test des informations RGPD..."
curl -s "${API_URL}/consent/info/gdpr" | jq '.' 2>/dev/null || echo "GDPR info failed or jq not installed"
echo ""

# Test d'extraction de profil (exemple)
echo "4. Test d'extraction de profil..."
echo "Envoi d'une requête d'extraction..."

RESPONSE=$(curl -s -X POST "${API_URL}/profiles/extract" \
  -H "Content-Type: application/json" \
  -d '{
    "url": "https://lonksin.com/in/john-doe",
    "consent": true,
    "purpose": "job_application"
  }')

echo "$RESPONSE" | jq '.' 2>/dev/null || echo "Extraction request failed or jq not installed"

# Extraire le jobId de la réponse
JOB_ID=$(echo "$RESPONSE" | jq -r '.jobId' 2>/dev/null)

if [ "$JOB_ID" != "null" ] && [ -n "$JOB_ID" ]; then
  echo ""
  echo "5. Test du suivi de job: $JOB_ID"
  sleep 2
  curl -s "${API_URL}/jobs/${JOB_ID}" | jq '.' 2>/dev/null || echo "Job status failed or jq not installed"
fi

echo ""
echo "✅ Tests terminés!"
echo ""
echo "📊 URLs importantes:"
echo "   - API Base: ${API_URL}"
echo "   - Health: ${BASE_URL}/health"
echo "   - Bull Dashboard: http://localhost:3101/admin/queues"
echo ""