#!/bin/bash

echo "🚀 Starting Lonksin Profile Importer in development mode..."
echo ""

echo "🔍 Checking required services..."
if ! node scripts/check-services.js; then
    echo ""
    echo "❌ Services check failed. Please start required services first."
    exit 1
fi

echo "⚙️  Setting environment variables..."
export NODE_ENV=development
export PORT=3100
export BASE_URL=http://localhost:3100
export FRONTEND_URL=http://localhost:3101
export API_BASE_URL=http://localhost:3100/api/v1
export LONKSIN_BASE_URL=https://lonksin.com
export CORS_ORIGIN=http://localhost:3101,http://localhost:3100

echo ""
echo "🌟 Starting application on port 3100..."
echo "📡 API will be available at: http://localhost:3100/api/v1"
echo "🏥 Health check: http://localhost:3100/health"
echo "📊 Bull Dashboard: http://localhost:3101/admin/queues"
echo ""

npm run dev