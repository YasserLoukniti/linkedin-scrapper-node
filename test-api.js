// Script de test rapide pour l'API
const https = require('https');
const http = require('http');

const BASE_URL = 'http://localhost:3100';

console.log('🧪 Test rapide de l\'API Lonksin Profile Importer\n');

// Function helper pour faire des requêtes
function makeRequest(url, options = {}) {
  return new Promise((resolve, reject) => {
    const client = url.startsWith('https') ? https : http;
    const req = client.request(url, options, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try {
          const parsed = JSON.parse(data);
          resolve({ status: res.statusCode, data: parsed });
        } catch (e) {
          resolve({ status: res.statusCode, data: data });
        }
      });
    });
    
    req.on('error', reject);
    
    if (options.method === 'POST' && options.body) {
      req.write(JSON.stringify(options.body));
    }
    
    req.end();
  });
}

async function testAPI() {
  try {
    // Test 1: Health check
    console.log('1️⃣  Testing health check...');
    const health = await makeRequest(`${BASE_URL}/health`);
    if (health.status === 200) {
      console.log('✅ Health check OK');
      console.log(`   Status: ${health.data.status}, Uptime: ${health.data.uptime}s`);
    } else {
      console.log('❌ Health check failed');
      return;
    }

    // Test 2: API Info
    console.log('\n2️⃣  Testing API info...');
    const info = await makeRequest(`${BASE_URL}/api/v1/info`);
    if (info.status === 200) {
      console.log('✅ API info OK');
      console.log(`   Name: ${info.data.name}`);
      console.log(`   Version: ${info.data.version}`);
    } else {
      console.log('❌ API info failed');
    }

    // Test 3: GDPR Info
    console.log('\n3️⃣  Testing GDPR info...');
    const gdpr = await makeRequest(`${BASE_URL}/api/v1/consent/info/gdpr`);
    if (gdpr.status === 200) {
      console.log('✅ GDPR info OK');
      console.log(`   Data Controller: ${gdpr.data.gdprInfo.dataController}`);
      console.log(`   User Rights: ${gdpr.data.gdprInfo.userRights.length} droits disponibles`);
    } else {
      console.log('❌ GDPR info failed');
    }

    // Test 4: Profile extraction (should fail without proper data)
    console.log('\n4️⃣  Testing profile extraction (expected to fail with validation error)...');
    const extraction = await makeRequest(`${BASE_URL}/api/v1/profiles/extract`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: {
        url: 'invalid-url',
        consent: false,
        purpose: 'test'
      }
    });
    
    if (extraction.status === 400) {
      console.log('✅ Validation working correctly (400 error as expected)');
      console.log(`   Error: ${extraction.data.message || extraction.data.error}`);
    } else {
      console.log('❓ Unexpected response from extraction endpoint');
    }

    console.log('\n🎉 Tests terminés !');
    console.log('\n📋 Résumé:');
    console.log(`   🌐 API Base: ${BASE_URL}/api/v1`);
    console.log(`   🏥 Health: ${BASE_URL}/health`);
    console.log(`   📖 Swagger Docs: ${BASE_URL}/api/docs`);
    console.log(`   📊 Bull Dashboard: http://localhost:3101/admin/queues`);
    console.log(`   📚 API Info: ${BASE_URL}/api/v1/info`);

  } catch (error) {
    console.log(`❌ Erreur: ${error.message}`);
    console.log('\n💡 Vérifiez que le serveur est démarré avec: npm run dev');
  }
}

testAPI();