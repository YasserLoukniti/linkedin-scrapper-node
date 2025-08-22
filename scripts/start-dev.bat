@echo off
echo 🚀 Starting Lonksin Profile Importer in development mode...
echo.

echo 🔍 Checking required services...
node scripts/check-services.js
if errorlevel 1 (
    echo.
    echo ❌ Services check failed. Please start required services first.
    exit /b 1
)

echo ⚙️  Setting environment variables...
set NODE_ENV=development
set PORT=3100
set BASE_URL=http://localhost:3100
set FRONTEND_URL=http://localhost:3101
set API_BASE_URL=http://localhost:3100/api/v1
set LONKSIN_BASE_URL=https://lonksin.com
set CORS_ORIGIN=http://localhost:3101,http://localhost:3100

echo.
echo 🌟 Starting application on port 3100...
echo 📡 API will be available at: http://localhost:3100/api/v1
echo 🏥 Health check: http://localhost:3100/health
echo 📊 Bull Dashboard: http://localhost:3101/admin/queues
echo.

npm run dev